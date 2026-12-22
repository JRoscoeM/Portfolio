import logging
import secrets
from decimal import Decimal
from urllib.parse import urlencode

from django.contrib.auth import login, logout
from django.contrib.auth.models import User
from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils.crypto import constant_time_compare

from . import google_oauth
from .navigation import public_url, safe_next_path
from .forms import GroupShareForm, ListMembershipForm
from .models import CookbookGroup, Profile, Recipe
from .scaling import (
    build_scale_context_for_ingredient,
    build_scale_context_for_servings,
    build_scaled_recipe,
    parse_amount_string,
    too_small_message,
)

logger = logging.getLogger(__name__)
GOOGLE_SESSION_KEY = "google_oauth_pending"
RECIPES_PER_PAGE = 24


def index(request):
    # Everyone, signed in or not, sees every public recipe here, newest first. A signed-in user's
    # own and saved recipes live on their "My recipes" page instead.
    # select_related("author") fetches each recipe's author in the same query, and
    # prefetch_related("tags") fetches all their tags in one more, rather than one query per card.
    recipes = Recipe.objects.public().select_related("author").prefetch_related("tags").order_by("-id")
    page = Paginator(recipes, RECIPES_PER_PAGE).get_page(request.GET.get("page"))
    return render(request, "index.html", {"recipes": page.object_list, "page": page})


def _get_recipe_with_related_data(recipe_id, user):
    # Load a recipe and all related data the recipe and cooking views need.
    recipes = Recipe.objects.visible_to(user).select_related("author").prefetch_related(
        "tags",
        "steps__ingredients__structured_amount",
    )
    return get_object_or_404(recipes, id=recipe_id)


def _get_recipe_ingredient(recipe, ingredient_id):
    # Find one ingredient within the already-loaded recipe graph.
    for step in recipe.steps.all():
        for ingredient in step.ingredients.all():
            if ingredient.id == ingredient_id:
                return ingredient
    return None


def _build_scaling_context(request, recipe):
    # Read query-string scaling options and build a template-ready context.
    scale_mode = request.GET.get("scale_mode", "").strip()
    scale_context = None
    scaled_recipe = None
    scale_error = None
    too_small = None

    if scale_mode == "servings":
        servings_value = request.GET.get("servings", "").strip()
        try:
            target_serves = int(servings_value)
            scale_context = build_scale_context_for_servings(recipe, target_serves)
        except (TypeError, ValueError):
            scale_error = "Enter a valid serving count greater than zero."

    elif scale_mode == "ingredient":
        ingredient_value = request.GET.get("ingredient_id", "").strip()
        target_amount_raw = request.GET.get("target_amount", "").strip()

        try:
            ingredient_id = int(ingredient_value)
            ingredient = _get_recipe_ingredient(recipe, ingredient_id)
            target_quantity = parse_amount_string(target_amount_raw)

            if ingredient is None:
                scale_error = "Choose an ingredient from this recipe."
            elif target_quantity is None:
                scale_error = "Enter a numeric target amount, like 14 or 1 1/2."
            else:
                scale_context = build_scale_context_for_ingredient(ingredient, target_quantity)
        except ValueError:
            scale_error = "Choose a valid ingredient and target amount."

    if scale_context is not None:
        too_small = too_small_message(recipe, scale_context.factor)
        if too_small:
            scale_error, scale_context = too_small, None

    if scale_context is not None:
        scaled_recipe = build_scaled_recipe(recipe, scale_context.factor)

    return {
        "scale_context": scale_context,
        "scaled_recipe": scaled_recipe,
        "scale_error": scale_error,
        "too_small": too_small,
    }


def _build_recipe_page_context(recipe):
    # Provide an always-unscaled payload for client-side scaling updates.
    return {
        "base_recipe_payload": build_scaled_recipe(recipe, Decimal("1")),
    }


def recipe(request, recipe_id):
    # Look up one recipe by its id and build optional scaling data.
    selected_recipe = _get_recipe_with_related_data(recipe_id, request.user)
    context = {"recipe": selected_recipe}
    context.update(_build_recipe_page_context(selected_recipe))
    context.update(_build_scaling_context(request, selected_recipe))
    context.update(_build_library_context(request.user, selected_recipe))

    # Send the selected recipe to the recipe detail template.
    return render(request, "recipe.html", context)


def _build_library_context(user, recipe):
    # What the signed-in viewer can do with this recipe: edit their own, save someone else's,
    # and file either in their lists.
    if not user.is_authenticated:
        return {}
    is_own = recipe.author_id == user.id
    group_form = GroupShareForm(user=user, recipe=recipe)
    return {
        "is_own_recipe": is_own,
        "is_saved": not is_own and recipe.saves.filter(user=user).exists(),
        "list_form": ListMembershipForm(user=user, recipe=recipe),
        "group_form": group_form if group_form.fields["groups"].queryset.exists() else None,
        # The viewer's groups this recipe is shared with, to explain who can see a private recipe.
        "shared_groups": CookbookGroup.objects.for_member(user).filter(entries__recipe=recipe),
    }


def cooking(request, recipe_id):
    # Render the distraction-free cooking view with the same scaling logic.
    selected_recipe = _get_recipe_with_related_data(recipe_id, request.user)
    context = {"recipe": selected_recipe}
    context.update(_build_scaling_context(request, selected_recipe))
    return render(request, "cooking.html", context)


def search(request):
    # Read the search query from the URL, like /s?q=toast. An empty query lists every recipe.
    query = request.GET.get("q", "").strip()
    recipes = Recipe.objects.visible_to(request.user).search(query).select_related("author").prefetch_related("tags")
    page = Paginator(recipes, RECIPES_PER_PAGE).get_page(request.GET.get("page"))

    # The query goes back to the template so the search box and page links keep it.
    return render(
        request,
        "search.html",
        {
            "recipes": page.object_list,
            "page": page,
            "query": query,
            "page_query": urlencode({"q": query}) if query else "",
        },
    )


def profile(request, username):
    # Find the user whose profile page we want to show.
    # If the username does not exist, return a 404 page.
    author = get_object_or_404(User, username=username)

    # Find that user's associated profile object.
    profile_data = get_object_or_404(Profile, user=author)

    # Show that user's public recipes and the lists they have chosen to share.
    recipes = Recipe.objects.public().filter(author=author).select_related("author").prefetch_related("tags")
    public_lists = author.recipe_lists.filter(is_public=True).with_recipe_counts(request.user)

    # Render the profile page with the user, profile, recipes, and lists.
    return render(
        request,
        "profile.html",
        {
            "author": author,
            "profile": profile_data,
            "recipes": recipes,
            "public_lists": public_lists,
        },
    )


SIGN_IN_ERRORS = {
    "cancelled": "Sign-in was cancelled.",
    "expired": "That sign-in attempt expired. Please try again.",
    "failed": "Google sign-in could not be completed. Please try again.",
    "unavailable": "Sign-in is not set up on this site yet.",
    "not_admin": "Your account does not have access to the admin.",
}


def _safe_next(value):
    return safe_next_path(value, reverse("index"))


def signin(request):
    next_path = _safe_next(request.GET.get("next"))
    error_code = request.GET.get("error", "")
    start = f"{reverse('google_login')}?{urlencode({'next': next_path})}"
    return render(
        request,
        "login.html",
        {
            "error": SIGN_IN_ERRORS.get(error_code, SIGN_IN_ERRORS["failed"]) if error_code else "",
            "google_login_url": public_url(request, start),
            "sign_in_available": google_oauth.is_configured(),
        },
    )


def _sign_in_failed(code, next_path=None):
    query = {"error": code}
    if next_path:
        query["next"] = next_path
    return redirect(f"{reverse('signin')}?{urlencode(query)}")


def google_login(request):
    if not google_oauth.is_configured():
        return _sign_in_failed("unavailable")
    verifier, challenge = google_oauth.new_pkce_pair()
    state = secrets.token_urlsafe(32)
    # Kept in the visitor's session so only the browser that started sign-in can finish it.
    request.session[GOOGLE_SESSION_KEY] = {
        "state": state,
        "verifier": verifier,
        "next": _safe_next(request.GET.get("next")),
    }
    redirect_uri = public_url(request, reverse("google_callback"))
    return redirect(google_oauth.authorize_url(redirect_uri, state, challenge))


def google_callback(request):
    pending = request.session.pop(GOOGLE_SESSION_KEY, None)
    supplied_state = request.GET.get("state", "")
    if not isinstance(pending, dict) or not constant_time_compare(supplied_state, pending.get("state", "")):
        return _sign_in_failed("expired")
    next_path = _safe_next(pending.get("next"))
    if request.GET.get("error"):
        return _sign_in_failed("cancelled", next_path)
    code = request.GET.get("code", "")
    if not code or len(code) > 2048:
        return _sign_in_failed("failed", next_path)

    try:
        profile = google_oauth.fetch_profile(
            code, public_url(request, reverse("google_callback")), pending["verifier"]
        )
    except google_oauth.GoogleSignInError:
        logger.exception("Google sign-in failed")
        return _sign_in_failed("failed", next_path)

    user = google_oauth.user_for_profile(profile)
    login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    return redirect(next_path)


def admin_login(request):
    """Replaces the admin's username/password form: admins sign in with Google like everyone else."""
    next_path = _safe_next(request.GET.get("next") or reverse("admin:index"))
    if request.user.is_authenticated:
        if request.user.is_staff:
            return redirect(next_path)
        return _sign_in_failed("not_admin")
    return redirect(f"{reverse('signin')}?{urlencode({'next': next_path})}")


def signout(request):
    # Log out the current user.
    logout(request)

    # Send them back to the login page.
    return redirect("signin")
