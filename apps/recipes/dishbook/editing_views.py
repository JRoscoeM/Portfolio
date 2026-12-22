"""Creating, editing and deleting recipes. Only a recipe's author may edit or delete it."""

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone

from .forms import RecipeEditor
from .models import Recipe
from .recipe_import import ImportFailed, import_recipe

IMPORT_LIMIT, IMPORT_WINDOW_SECONDS = 10, 600


def _render_editor(request, editor, imported=False):
    return render(request, "recipe-form.html", {"editor": editor, "recipe": editor.recipe, "imported": imported})


@login_required
def new_recipe(request):
    editor = RecipeEditor(request.POST or None, user=request.user)
    if request.method == "POST" and editor.is_valid():
        recipe = editor.save(author=request.user)
        messages.success(request, f"Added “{recipe.title}”.")
        return redirect("recipe", recipe_id=recipe.id)
    return _render_editor(request, editor)


def _too_many_imports(request):
    # Kept in the session, which lives in the database, so it holds across serverless instances.
    now = timezone.now().timestamp()
    recent = [at for at in request.session.get("recent_imports", []) if now - at < IMPORT_WINDOW_SECONDS]
    if len(recent) >= IMPORT_LIMIT:
        return True
    request.session["recent_imports"] = recent + [now]
    return False


@login_required
def import_from_url(request):
    """Fetch a recipe page and show it in the new-recipe form. Nothing is saved until that is submitted."""
    url = request.POST.get("url", "").strip()[:2000]
    error = None
    if request.method == "POST" and url:
        if _too_many_imports(request):
            error = "That's a lot of imports at once. Try again in a few minutes."
        else:
            try:
                imported = import_recipe(url)
            except ImportFailed as failure:
                error = str(failure)
            else:
                return _render_editor(request, RecipeEditor(user=request.user, imported=imported), imported=True)
    return render(request, "recipe-import.html", {"url": url, "error": error})


def _own_recipe(request, recipe_id):
    # Someone else's recipe is a 404 rather than a 403, so private recipes don't reveal they exist.
    recipes = Recipe.objects.prefetch_related("tags", "steps__ingredients")
    return get_object_or_404(recipes, id=recipe_id, author=request.user)


@login_required
def edit_recipe(request, recipe_id):
    editor = RecipeEditor(request.POST or None, instance=_own_recipe(request, recipe_id), user=request.user)
    if request.method == "POST" and editor.is_valid():
        recipe = editor.save(author=request.user)
        messages.success(request, "Recipe updated.")
        return redirect("recipe", recipe_id=recipe.id)
    return _render_editor(request, editor)


@login_required
def delete_recipe(request, recipe_id):
    recipe = _own_recipe(request, recipe_id)
    if request.method == "POST":
        recipe.delete()  # Also removes it from everyone's saved recipes and lists.
        messages.success(request, f"Deleted “{recipe.title}”.")
        return redirect("my_recipes")
    return render(request, "recipe-confirm-delete.html", {"recipe": recipe})
