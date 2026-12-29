import re

from django import forms
from django.core.validators import validate_email
from django.db import transaction

from .ingredient_text import format_ingredient, parse_ingredient_line
from .models import CookbookGroup, GroupRecipe, Ingredient, Recipe, RecipeList, Step, Tag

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
            "is_public": "Private recipes are only visible to you and the groups you share them with.",
        }
        widgets = {
            "description": forms.Textarea(attrs={"rows": 3}),
            "original_author": forms.TextInput(attrs={"placeholder": "e.g. J. Kenji López-Alt (Serious Eats)"}),
        }

    groups = forms.ModelMultipleChoiceField(
        queryset=CookbookGroup.objects.none(),
        required=False,
        widget=forms.CheckboxSelectMultiple,
        label="Share with your groups",
        help_text="Group members can see it even if it's private.",
    )

    def __init__(self, *args, user, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["groups"].queryset = CookbookGroup.objects.for_member(user)
        if self.instance.pk:
            self.initial["tags"] = ", ".join(tag.name for tag in self.instance.tags.all())
            self.initial["groups"] = list(
                self.instance.groups.filter(memberships__user=user).values_list("pk", flat=True)
            )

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

    def get_form_kwargs(self, index):
        # Always clean every step. Django would otherwise skip "extra" forms whose text matches their
        # initial value, and an unchanged step would then look blank. Blank steps are handled here.
        return {**super().get_form_kwargs(index), "empty_permitted": False}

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

    def __init__(self, data=None, instance=None, *, user, imported=None):
        self.recipe = instance or Recipe()
        self.recipe_form = RecipeForm(
            data, instance=self.recipe, user=user, initial=imported["recipe"] if imported else None
        )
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
        elif imported:
            initial = imported["steps"] + [{}]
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
        self._share_with_groups(recipe, author)

        recipe.steps.all().delete()  # Ingredients go with their steps.
        for order, form in enumerate(self.step_formset.filled_forms(), start=1):
            step = Step.objects.create(recipe=recipe, order=order, description=form.cleaned_data["description"])
            Ingredient.objects.bulk_create(
                Ingredient(step=step, amount=amount, unit=unit, name=name)
                for amount, unit, name in form.cleaned_data["ingredient_parts"]
            )
        return recipe

    def _share_with_groups(self, recipe, author):
        # The author may add their recipe to, or take it out of, any group they belong to.
        chosen = set(self.recipe_form.cleaned_data["groups"])
        for group in self.recipe_form.fields["groups"].queryset:
            if group in chosen:
                GroupRecipe.objects.get_or_create(group=group, recipe=recipe, defaults={"added_by": author})
            else:
                GroupRecipe.objects.filter(group=group, recipe=recipe).delete()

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


class CookbookGroupForm(forms.ModelForm):
    class Meta:
        model = CookbookGroup
        fields = ["name", "description"]
        widgets = {"description": forms.TextInput(attrs={"placeholder": "e.g. The Moedl family's favorites"})}

    def clean_name(self):
        name = " ".join(self.cleaned_data["name"].split())
        if not name:
            raise forms.ValidationError("Give the group a name.")
        return name


PHONE_PUNCTUATION = re.compile(r"[\s().\-]")


class InvitationForm(forms.Form):
    contact = forms.CharField(
        label="Email or phone number",
        required=False,
        max_length=254,
        help_text="Who it's for, so you can see who hasn't joined. Leave blank for a link to share anywhere.",
    )

    def clean_contact(self):
        """Accept an email address or a phone number, and store it in one consistent form."""
        contact = self.cleaned_data["contact"].strip()
        if not contact:
            return ""
        if "@" in contact:
            validate_email(contact)
            return contact.lower()
        phone = PHONE_PUNCTUATION.sub("", contact)
        digits = phone[1:] if phone.startswith("+") else phone
        if not digits.isdigit() or not 7 <= len(digits) <= 15:
            raise forms.ValidationError("Enter an email address or a phone number.")
        return phone


class GroupShareForm(forms.Form):
    """Which of the user's groups a recipe is shared with.

    A user may share their own recipes and public ones. They may take a recipe out of a group only
    if they added it, wrote it, or own the group; other groups holding it are shown but locked.
    """

    groups = forms.ModelMultipleChoiceField(
        queryset=CookbookGroup.objects.none(), required=False, widget=forms.CheckboxSelectMultiple
    )

    def __init__(self, *args, user, recipe, **kwargs):
        super().__init__(*args, **kwargs)
        self.user, self.recipe = user, recipe
        self.fields["groups"].queryset = CookbookGroup.objects.for_member(user)
        self.entries = {entry.group_id: entry for entry in recipe.group_entries.select_related("recipe")}
        if not self.is_bound:
            self.initial["groups"] = list(self.fields["groups"].queryset.filter(pk__in=self.entries).values_list("pk", flat=True))

    @property
    def can_share(self):
        return self.recipe.is_public or self.recipe.author_id == self.user.id

    def locked_group_ids(self):
        """Groups holding this recipe that the user may not take it out of."""
        return {
            group.id for group in self.fields["groups"].queryset
            if group.id in self.entries and not group.can_remove_recipe(self.user, self.entries[group.id])
        }

    def clean(self):
        cleaned = super().clean()
        if not self.can_share:
            raise forms.ValidationError("Only the author can share a private recipe.")
        return cleaned

    @transaction.atomic
    def save(self):
        chosen = set(self.cleaned_data["groups"])
        locked = self.locked_group_ids()
        for group in self.fields["groups"].queryset:
            if group in chosen and group.id not in self.entries:
                GroupRecipe.objects.create(group=group, recipe=self.recipe, added_by=self.user)
            elif group not in chosen and group.id in self.entries and group.id not in locked:
                self.entries[group.id].delete()
        return [group for group in self.fields["groups"].queryset if group in chosen or group.id in locked]
