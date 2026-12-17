from django import forms
from django.db import transaction

from .ingredient_text import format_ingredient, parse_ingredient_line
from .models import Ingredient, Recipe, RecipeList, Step, Tag

MAX_TAGS = 10


class RecipeForm(forms.ModelForm):
    prep_time_minutes = forms.IntegerField(label="Prep time (minutes)", min_value=0, initial=0)
    cook_time_minutes = forms.IntegerField(label="Cook time (minutes)", min_value=0, initial=0)
    serves = forms.IntegerField(min_value=1, initial=1)
    tags = forms.CharField(
        required=False,
        help_text="Separate tags with commas, e.g. dinner, make ahead.",
    )

    class Meta:
        model = Recipe
        fields = [
            "title", "description", "original_author",
            "prep_time_minutes", "cook_time_minutes", "serves", "is_public",
        ]
        labels = {"original_author": "Original recipe by", "is_public": "Share this recipe with everyone"}
        help_texts = {
            "original_author": "Who you adapted it from, if anyone. Leave blank if it's your own recipe.",
            "is_public": "Private recipes are only visible to you.",
        }
        widgets = {
            "description": forms.Textarea(attrs={"rows": 3}),
            "original_author": forms.TextInput(attrs={"placeholder": "e.g. J. Kenji López-Alt (Serious Eats)"}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance.pk:
            self.initial["tags"] = ", ".join(tag.name for tag in self.instance.tags.all())

    def clean_tags(self):
        names = []
        for raw in self.cleaned_data["tags"].split(","):
            name = " ".join(raw.split()).lower()
            if name and name not in names:
                names.append(name)
        if len(names) > MAX_TAGS:
            raise forms.ValidationError(f"Use at most {MAX_TAGS} tags.")
        too_long = [name for name in names if len(name) > Tag._meta.get_field("name").max_length]
        if too_long:
            raise forms.ValidationError(f"Tags must be 40 characters or fewer: {', '.join(too_long)}")
        return names


class StepForm(forms.Form):
    description = forms.CharField(
        label="Instructions", required=False, widget=forms.Textarea(attrs={"rows": 3})
    )
    ingredients = forms.CharField(
        label="Ingredients used in this step",
        required=False,
        widget=forms.Textarea(attrs={"rows": 3, "placeholder": "1 1/2 cups flour\n2 large eggs\nsalt, to taste"}),
        help_text="One per line, amount first.",
    )

    def clean(self):
        cleaned = super().clean()
        description = cleaned.get("description", "").strip()
        lines = [line for line in cleaned.get("ingredients", "").splitlines() if line.strip()]
        if lines and not description:
            self.add_error("description", "Describe this step, or clear its ingredients to remove it.")

        parts = [parse_ingredient_line(line) for line in lines]
        for amount, unit, name in parts:
            line = format_ingredient(amount, unit, name)
            if not name:
                self.add_error("ingredients", f"“{line}” needs an ingredient name after the amount.")
            elif len(name) > Ingredient._meta.get_field("name").max_length:
                self.add_error("ingredients", f"Ingredient names must be 100 characters or fewer: “{name[:40]}…”")
            elif len(amount) > 40:
                self.add_error("ingredients", f"That amount is too long: “{amount}”")

        cleaned["description"] = description
        cleaned["ingredient_parts"] = parts
        return cleaned

    @property
    def is_blank(self):
        return not self.cleaned_data.get("description") and not self.cleaned_data.get("ingredient_parts")


class BaseStepFormSet(forms.BaseFormSet):
    """Steps are optional individually (a blank one is dropped), but a recipe needs at least one."""

    def clean(self):
        if any(self.errors):
            return
        if not self.filled_forms():
            raise forms.ValidationError("Add at least one step.")

    def filled_forms(self):
        return [form for form in self.forms if not form.is_blank]


StepFormSet = forms.formset_factory(StepForm, formset=BaseStepFormSet, extra=0, max_num=60, validate_max=True)


class RecipeEditor:
    """The recipe form and its steps, validated and saved together.

    Each step is a block of instructions plus the ingredients it uses, typed one per line. Saving
    replaces a recipe's steps and ingredients wholesale; they belong to the recipe and nothing else
    refers to them, so there is nothing to preserve by updating rows in place.
    """

    BLANK_STEPS_FOR_NEW_RECIPE = 3

    def __init__(self, data=None, instance=None):
        self.recipe = instance or Recipe()
        self.recipe_form = RecipeForm(data, instance=self.recipe)
        if self.recipe.pk:
            initial = [
                {
                    "description": step.description,
                    "ingredients": "\n".join(
                        format_ingredient(i.amount, i.unit, i.name) for i in step.ingredients.all()
                    ),
                }
                for step in self.recipe.steps.all()
            ] + [{}]  # A spare blank step, for adding one without JavaScript.
        else:
            initial = [{}] * self.BLANK_STEPS_FOR_NEW_RECIPE
        self.step_formset = StepFormSet(data, initial=initial, prefix="steps")

    def is_valid(self):
        # Validate both, so every error shows at once.
        recipe_ok = self.recipe_form.is_valid()
        steps_ok = self.step_formset.is_valid()
        return recipe_ok and steps_ok

    @transaction.atomic
    def save(self, author):
        recipe = self.recipe_form.save(commit=False)
        if not recipe.pk:
            recipe.author = author
        recipe.save()
        recipe.tags.set([self._tag(name) for name in self.recipe_form.cleaned_data["tags"]])

        recipe.steps.all().delete()  # Ingredients go with their steps.
        for order, form in enumerate(self.step_formset.filled_forms(), start=1):
            step = Step.objects.create(recipe=recipe, order=order, description=form.cleaned_data["description"])
            Ingredient.objects.bulk_create(
                Ingredient(step=step, amount=amount, unit=unit, name=name)
                for amount, unit, name in form.cleaned_data["ingredient_parts"]
            )
        return recipe

    @staticmethod
    def _tag(name):
        # Reuse an existing tag whatever its case, so "Dinner" and "dinner" stay one tag.
        tag = Tag.objects.filter(name__iexact=name).order_by("id").first()
        return tag or Tag.objects.create(name=name)


class RecipeListForm(forms.ModelForm):
    class Meta:
        model = RecipeList
        fields = ["name", "is_public"]
        labels = {"is_public": "Show this list on my profile"}
        help_texts = {"is_public": ""}

    def __init__(self, *args, owner, **kwargs):
        super().__init__(*args, **kwargs)
        self.instance.owner = owner

    def clean_name(self):
        name = " ".join(self.cleaned_data["name"].split())
        if not name:
            raise forms.ValidationError("Give the list a name.")
        duplicate = RecipeList.objects.filter(owner=self.instance.owner, name__iexact=name).exclude(pk=self.instance.pk)
        if duplicate.exists():
            raise forms.ValidationError("You already have a list with that name.")
        return name


class ListMembershipForm(forms.Form):
    """Which of the user's lists hold one recipe, plus an optional new list to put it in."""

    lists = forms.ModelMultipleChoiceField(
        queryset=RecipeList.objects.none(),
        required=False,
        widget=forms.CheckboxSelectMultiple,
        label="Your lists",
    )
    new_list_name = forms.CharField(
        required=False,
        max_length=RecipeList._meta.get_field("name").max_length,
        label="New list",
        widget=forms.TextInput(attrs={"placeholder": "New list name"}),
    )

    def __init__(self, *args, user, recipe, **kwargs):
        super().__init__(*args, **kwargs)
        self.user, self.recipe = user, recipe
        self.fields["lists"].queryset = user.recipe_lists.all()
        if not self.is_bound:
            self.initial["lists"] = list(recipe.lists.filter(owner=user).values_list("pk", flat=True))

    def clean_new_list_name(self):
        name = " ".join(self.cleaned_data["new_list_name"].split())
        if name and self.user.recipe_lists.filter(name__iexact=name).exists():
            raise forms.ValidationError("You already have a list with that name; tick it above instead.")
        return name

    @transaction.atomic
    def save(self):
        chosen = list(self.cleaned_data["lists"])
        if self.cleaned_data["new_list_name"]:
            chosen.append(RecipeList.objects.create(owner=self.user, name=self.cleaned_data["new_list_name"]))
        # Only the user's own lists are touched; other people's lists holding this recipe are theirs.
        for recipe_list in self.user.recipe_lists.all():
            if recipe_list in chosen:
                recipe_list.recipes.add(self.recipe)
            else:
                recipe_list.recipes.remove(self.recipe)
        return chosen
