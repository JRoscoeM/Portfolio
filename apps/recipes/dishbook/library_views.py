"""A signed-in user's own corner of the cookbook: the recipes they added, the ones they saved, and
their lists. Everything here acts only on the requesting user's own data."""

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.http import require_POST

from .forms import ListMembershipForm, RecipeListForm
from .models import Recipe, RecipeList, SavedRecipe
from .navigation import redirect_back


def _library_page(request, tab, context):
    # The three "My recipes" tabs share a header that shows how much is in each.
    user = request.user
    context.update(
        {
            "tab": tab,
            "added_count": user.recipe_set.count(),
            "saved_count": _saved_recipes(user).count(),
            "list_count": user.recipe_lists.count(),
        }
    )
    return render(request, "my-recipes.html", context)


def _flash_errors(request, form):
    # For small forms posted from another page: show their errors there as messages.
    for errors in form.errors.values():
        for error in errors:
            messages.error(request, error)


def _saved_recipes(user):
    # Most recently saved first. A saved recipe its author has since made private drops out of view.
    return (
        Recipe.objects.visible_to(user)
        .filter(saves__user=user)
        .select_related("author")
        .prefetch_related("tags")
        .order_by("-saves__saved_at")
    )


@login_required
def my_recipes(request):
    recipes = request.user.recipe_set.select_related("author").prefetch_related("tags").order_by("-id")
    return _library_page(request, "added", {"recipes": recipes})


@login_required
def saved_recipes(request):
    return _library_page(request, "saved", {"recipes": _saved_recipes(request.user)})


@login_required
def my_lists(request):
    lists = request.user.recipe_lists.with_recipe_counts(request.user)
    form = RecipeListForm(owner=request.user)
    return _library_page(request, "lists", {"recipe_lists": lists, "list_form": form})


@login_required
@require_POST
def save_recipe(request, recipe_id):
    recipe = get_object_or_404(Recipe.objects.visible_to(request.user), id=recipe_id)
    if recipe.author_id == request.user.id:
        messages.info(request, "This is your own recipe, so it's already under My recipes.")
    else:
        SavedRecipe.objects.get_or_create(user=request.user, recipe=recipe)
        messages.success(request, f"Saved “{recipe.title}”.")
    return redirect_back(request, reverse("recipe", args=[recipe.id]))


@login_required
@require_POST
def unsave_recipe(request, recipe_id):
    # Works even if the recipe has since gone private, so it can always be removed.
    deleted, _ = SavedRecipe.objects.filter(user=request.user, recipe_id=recipe_id).delete()
    if deleted:
        messages.success(request, "Removed from your saved recipes.")
    return redirect_back(request, reverse("saved_recipes"))


@login_required
@require_POST
def update_recipe_lists(request, recipe_id):
    recipe = get_object_or_404(Recipe.objects.visible_to(request.user), id=recipe_id)
    form = ListMembershipForm(request.POST, user=request.user, recipe=recipe)
    if form.is_valid():
        chosen = form.save()
        if chosen:
            names = ", ".join(f"“{recipe_list.name}”" for recipe_list in chosen)
            messages.success(request, f"“{recipe.title}” is in {names}.")
        else:
            messages.success(request, f"“{recipe.title}” isn't in any of your lists.")
    else:
        _flash_errors(request, form)
    return redirect_back(request, reverse("recipe", args=[recipe.id]))


@login_required
@require_POST
def create_list(request):
    form = RecipeListForm(request.POST, owner=request.user)
    if not form.is_valid():
        lists = request.user.recipe_lists.with_recipe_counts(request.user)
        return _library_page(request, "lists", {"recipe_lists": lists, "list_form": form})
    recipe_list = form.save()
    messages.success(request, f"Created “{recipe_list.name}”. Add recipes to it from any recipe page.")
    return redirect("recipe_list", list_id=recipe_list.id)


def recipe_list(request, list_id):
    # Public lists can be opened by anyone with the link; private ones only by their owner.
    # Either way it shows only the recipes the viewer could open on their own.
    selected = get_object_or_404(
        RecipeList.objects.visible_to(request.user).select_related("owner"), id=list_id
    )
    is_owner = request.user.is_authenticated and selected.owner_id == request.user.id
    recipes = (
        Recipe.objects.visible_to(request.user)
        .filter(list_entries__recipe_list=selected)
        .select_related("author")
        .prefetch_related("tags")
        .order_by("-list_entries__added_at")
    )
    return render(
        request,
        "recipe-list.html",
        {
            "recipe_list": selected,
            "recipes": recipes,
            "is_owner": is_owner,
            "edit_form": RecipeListForm(instance=selected, owner=request.user) if is_owner else None,
        },
    )


def _own_list(request, list_id):
    return get_object_or_404(RecipeList, id=list_id, owner=request.user)


@login_required
@require_POST
def edit_list(request, list_id):
    selected = _own_list(request, list_id)
    form = RecipeListForm(request.POST, instance=selected, owner=request.user)
    if form.is_valid():
        form.save()
        messages.success(request, "List updated.")
    else:
        _flash_errors(request, form)
    return redirect("recipe_list", list_id=selected.id)


@login_required
@require_POST
def delete_list(request, list_id):
    selected = _own_list(request, list_id)
    selected.delete()  # Removes the list only; its recipes are untouched.
    messages.success(request, f"Deleted the list “{selected.name}”.")
    return redirect("my_lists")


@login_required
@require_POST
def remove_from_list(request, list_id, recipe_id):
    selected = _own_list(request, list_id)
    selected.recipes.remove(recipe_id)
    messages.success(request, f"Removed from “{selected.name}”.")
    return redirect_back(request, reverse("recipe_list", args=[selected.id]))
