"""Group cookbooks: a shared recipe collection for a family or friend group, joined by invitation.

Who may do what:
- Only members can see a group. To anyone else it is a 404, so a group doesn't reveal it exists.
- Any member can share recipes and invite people.
- Only the group's owner (its creator) can rename or delete it and remove members.
- An invitation can be revoked by whoever sent it, or by the owner.
"""

from urllib.parse import quote, urlencode

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from .forms import CookbookGroupForm, GroupShareForm, InvitationForm
from .models import CookbookGroup, GroupInvitation, GroupRecipe, Membership, Recipe
from .navigation import flash_form_errors, public_url, redirect_back

MAX_PENDING_INVITATIONS = 50


def _member_group(request, group_id):
    return get_object_or_404(CookbookGroup.objects.for_member(request.user).select_related("owner"), id=group_id)


def _owned_group(request, group_id):
    group = _member_group(request, group_id)
    if group.owner_id != request.user.id:
        messages.error(request, "Only the group's owner can do that.")
        return None
    return group


@login_required
def group_index(request):
    groups = CookbookGroup.objects.for_member(request.user).select_related("owner")
    form = CookbookGroupForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        with transaction.atomic():
            group = form.save(commit=False)
            group.owner = request.user
            group.save()
            Membership.objects.create(group=group, user=request.user)
        messages.success(request, f"Created “{group.name}”. Now invite people to join.")
        return redirect("group", group_id=group.id)
    return render(request, "groups.html", {"groups": groups, "form": form})


def _share_links(request, invitation):
    """The invitation's link, plus mailto: and sms: links that open the inviter's own apps with a
    message ready to send. The site itself sends nothing."""
    link = public_url(request, reverse("accept_invitation", args=[invitation.token]))
    inviter = request.user.get_full_name() or request.user.username
    subject = f"Join “{invitation.group.name}” on Group Cookbook"
    # Plain text is all mailto: and sms: can carry, so the recipient's app decides whether the link
    # is clickable. Apps turn a URL into a link most reliably when it stands alone on its own line.
    body = (
        f"{inviter} invited you to the “{invitation.group.name}” cookbook on Group Cookbook.\n\n"
        f"Join here:\n{link}\n\n"
        "The link works once and expires in 14 days."
    )
    contact = invitation.contact
    return {
        "link": link,
        "email": f"mailto:{quote(contact) if invitation.is_email else ''}?{urlencode({'subject': subject, 'body': body}, quote_via=quote)}",
        # "?&body=" is the form both iOS and Android Messages understand.
        "text": f"sms:{'' if invitation.is_email else quote(contact)}?&body={quote(body)}",
    }


@login_required
def group(request, group_id):
    selected = _member_group(request, group_id)
    is_owner = selected.owner_id == request.user.id
    recipes = (
        Recipe.objects.filter(group_entries__group=selected)
        .select_related("author")
        .prefetch_related("tags")
        .order_by("-group_entries__added_at")
    )
    pending = [
        {"invitation": invitation, "links": _share_links(request, invitation),
         "can_revoke": is_owner or invitation.invited_by_id == request.user.id}
        for invitation in selected.invitations.filter(accepted_at__isnull=True, expires_at__gt=timezone.now())
        .select_related("invited_by")
    ]
    return render(
        request,
        "group.html",
        {
            "group": selected,
            "is_owner": is_owner,
            "recipes": recipes,
            "memberships": selected.memberships.select_related("user"),
            "pending_invitations": pending,
            "invitation_form": InvitationForm(),
            "edit_form": CookbookGroupForm(instance=selected) if is_owner else None,
        },
    )


@login_required
@require_POST
def invite(request, group_id):
    selected = _member_group(request, group_id)
    form = InvitationForm(request.POST)
    pending = selected.invitations.filter(accepted_at__isnull=True, expires_at__gt=timezone.now())
    if pending.count() >= MAX_PENDING_INVITATIONS:
        messages.error(request, "This group has too many unused invitations. Revoke some first.")
    elif form.is_valid():
        invitation = GroupInvitation.objects.create(
            group=selected, invited_by=request.user, contact=form.cleaned_data["contact"]
        )
        messages.success(
            request,
            f"Invitation ready{' for ' + invitation.contact if invitation.contact else ''}. "
            "Send it with the buttons below; the link works once and expires in 14 days.",
        )
        return redirect(f"{reverse('group', args=[selected.id])}#invitation-{invitation.id}")
    else:
        flash_form_errors(request, form)
    return redirect("group", group_id=selected.id)


@login_required
@require_POST
def revoke_invitation(request, group_id, invitation_id):
    selected = _member_group(request, group_id)
    invitation = get_object_or_404(selected.invitations, id=invitation_id, accepted_at__isnull=True)
    if request.user.id not in (invitation.invited_by_id, selected.owner_id):
        messages.error(request, "Only the person who sent an invitation, or the group's owner, can revoke it.")
    else:
        invitation.delete()
        messages.success(request, "Invitation revoked; its link no longer works.")
    return redirect("group", group_id=selected.id)


def accept_invitation(request, token):
    """The page an invitation link opens. Signed-out visitors are asked to sign in first."""
    invitation = GroupInvitation.objects.select_related("group", "invited_by").filter(token=token).first()
    if invitation is None or not invitation.is_usable:
        return render(request, "group-invitation.html", {"invitation": invitation, "unusable": True}, status=404 if invitation is None else 410)

    group = invitation.group
    if request.user.is_authenticated and group.has_member(request.user):
        messages.info(request, f"You're already in “{group.name}”.")
        return redirect("group", group_id=group.id)

    if request.method == "POST" and request.user.is_authenticated:
        with transaction.atomic():
            # Lock the row so two people can't both use a single-use link at the same moment.
            invitation = GroupInvitation.objects.select_for_update().get(pk=invitation.pk)
            if not invitation.is_usable:
                return render(request, "group-invitation.html", {"invitation": invitation, "unusable": True}, status=410)
            Membership.objects.get_or_create(group=group, user=request.user)
            invitation.accepted_by, invitation.accepted_at = request.user, timezone.now()
            invitation.save(update_fields=["accepted_by", "accepted_at"])
        messages.success(request, f"Welcome to “{group.name}”!")
        return redirect("group", group_id=group.id)

    return render(
        request,
        "group-invitation.html",
        {"invitation": invitation, "sign_in_url": f"{reverse('signin')}?{urlencode({'next': request.path})}"},
    )


@login_required
@require_POST
def edit_group(request, group_id):
    selected = _owned_group(request, group_id)
    if selected:
        form = CookbookGroupForm(request.POST, instance=selected)
        if form.is_valid():
            form.save()
            messages.success(request, "Group updated.")
        else:
            flash_form_errors(request, form)
    return redirect("group", group_id=group_id)


@login_required
@require_POST
def delete_group(request, group_id):
    selected = _owned_group(request, group_id)
    if not selected:
        return redirect("group", group_id=group_id)
    selected.delete()  # Recipes stay with their authors; only the group and its sharing go.
    messages.success(request, f"Deleted the group “{selected.name}”.")
    return redirect("groups")


@login_required
@require_POST
def remove_member(request, group_id, user_id):
    selected = _owned_group(request, group_id)
    if selected:
        membership = get_object_or_404(selected.memberships.select_related("user"), user_id=user_id)
        if membership.user_id == selected.owner_id:
            messages.error(request, "The owner can't be removed. Delete the group instead.")
        else:
            selected.remove_member(membership.user)
            messages.success(request, f"Removed {membership.user.get_full_name() or membership.user.username}.")
    return redirect("group", group_id=group_id)


@login_required
@require_POST
def leave_group(request, group_id):
    selected = _member_group(request, group_id)
    if selected.owner_id == request.user.id:
        messages.error(request, "You own this group, so you can't leave it. Delete it instead.")
        return redirect("group", group_id=selected.id)
    selected.remove_member(request.user)
    messages.success(request, f"You left “{selected.name}”. Your recipes are no longer shared with it.")
    return redirect("groups")


@login_required
@require_POST
def remove_group_recipe(request, group_id, recipe_id):
    selected = _member_group(request, group_id)
    entry = get_object_or_404(GroupRecipe.objects.select_related("recipe"), group=selected, recipe_id=recipe_id)
    if selected.can_remove_recipe(request.user, entry):
        entry.delete()
        messages.success(request, f"Removed “{entry.recipe.title}” from “{selected.name}”.")
    else:
        messages.error(request, "Only whoever added a recipe, its author, or the group's owner can remove it.")
    return redirect_back(request, reverse("group", args=[selected.id]))


@login_required
@require_POST
def update_recipe_groups(request, recipe_id):
    recipe = get_object_or_404(Recipe.objects.visible_to(request.user), id=recipe_id)
    form = GroupShareForm(request.POST, user=request.user, recipe=recipe)
    if form.is_valid():
        groups = form.save()
        names = ", ".join(f"“{group.name}”" for group in groups)
        messages.success(request, f"Shared with {names}." if groups else "Not shared with any of your groups.")
    else:
        flash_form_errors(request, form)
    return redirect_back(request, reverse("recipe", args=[recipe.id]))
