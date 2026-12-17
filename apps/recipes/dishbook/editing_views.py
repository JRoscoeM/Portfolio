"""Creating, editing and deleting recipes. Only a recipe's author may edit or delete it."""

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404, redirect, render

from .forms import RecipeEditor
from .models import Recipe


def _render_editor(request, editor):
    return render(request, "recipe-form.html", {"editor": editor, "recipe": editor.recipe})


@login_required
def new_recipe(request):
    editor = RecipeEditor(request.POST or None, user=request.user)
    if request.method == "POST" and editor.is_valid():
        recipe = editor.save(author=request.user)
        messages.success(request, f"Added “{recipe.title}”.")
        return redirect("recipe", recipe_id=recipe.id)
    return _render_editor(request, editor)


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
