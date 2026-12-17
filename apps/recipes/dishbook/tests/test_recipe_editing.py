from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from dishbook.ingredient_text import format_ingredient, parse_ingredient_line
from dishbook.models import Recipe, SavedRecipe, Step, Tag


def recipe_post(steps, **fields):
    """Form data for the recipe editor: recipe fields plus a list of (instructions, ingredients)."""
    data = {
        "title": "Weeknight Chili",
        "description": "Beans and beef.",
        "prep_time_minutes": "10",
        "cook_time_minutes": "40",
        "serves": "4",
        "tags": "",
        "is_public": "on",
        "steps-TOTAL_FORMS": str(len(steps)),
        "steps-INITIAL_FORMS": "0",
        "steps-MIN_NUM_FORMS": "0",
        "steps-MAX_NUM_FORMS": "1000",
    }
    for index, (description, ingredients) in enumerate(steps):
        data[f"steps-{index}-description"] = description
        data[f"steps-{index}-ingredients"] = ingredients
    data.update(fields)
    if data.get("is_public") is None:
        del data["is_public"]
    return data


class IngredientTextTests(SimpleTestCase):
    def test_parses_amount_unit_and_name(self):
        cases = {
            "1 1/2 cups flour": ("1 1/2", "cups", "flour"),
            "2 large eggs": ("2", "large", "eggs"),
            "1/4 tsp salt": ("1/4", "tsp", "salt"),
            "3 fl oz cream": ("3", "fl oz", "cream"),
            "1.5 lb chuck roast": ("1.5", "lb", "chuck roast"),
            "1½ cups milk": ("1 1/2", "cups", "milk"),
            "4 cloves garlic, minced": ("4", "cloves", "garlic, minced"),
            "2 onions": ("2", "", "onions"),
            "salt, to taste": ("", "", "salt, to taste"),
            "large onion": ("", "", "large onion"),
            "  2   Tbsp   butter ": ("2", "Tbsp", "butter"),
        }
        for line, expected in cases.items():
            self.assertEqual(parse_ingredient_line(line), expected, line)

    def test_format_round_trips(self):
        for parts in [("1 1/2", "cups", "flour"), ("", "", "salt, to taste"), ("2", "", "onions")]:
            self.assertEqual(parse_ingredient_line(format_ingredient(*parts)), parts)


class CreateRecipeTests(TestCase):
    def setUp(self):
        self.cook = User.objects.create_user(username="cook")
        self.client.force_login(self.cook)

    def test_signed_out_visitors_are_sent_to_sign_in(self):
        self.client.logout()
        response = self.client.get(reverse("new_recipe"))
        self.assertRedirects(response, f"{reverse('signin')}?next={reverse('new_recipe')}", fetch_redirect_response=False)

    def test_form_offers_blank_steps(self):
        response = self.client.get(reverse("new_recipe"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.context["editor"].step_formset.forms), 3)

    def test_creates_a_recipe_with_steps_ingredients_and_tags(self):
        Tag.objects.create(name="dinner")
        data = recipe_post(
            [
                ("Brown the beef.", "1 lb ground beef\n1 onion, chopped\n"),
                ("", ""),  # A blank step is dropped.
                ("Add beans and simmer.", "2 cans kidney beans\nsalt, to taste"),
            ],
            tags="Dinner, make ahead, dinner",
            original_author="  Grandma Jo  ",
        )

        response = self.client.post(reverse("new_recipe"), data)

        recipe = Recipe.objects.get(title="Weeknight Chili")
        self.assertRedirects(response, reverse("recipe", args=[recipe.id]), fetch_redirect_response=False)
        self.assertEqual(recipe.author, self.cook)
        self.assertTrue(recipe.is_public)
        self.assertEqual((recipe.prep_time_minutes, recipe.cook_time_minutes, recipe.serves), (10, 40, 4))
        self.assertEqual(recipe.original_author, "Grandma Jo")
        self.assertEqual(sorted(t.name for t in recipe.tags.all()), ["dinner", "make ahead"])
        self.assertEqual(Tag.objects.filter(name__iexact="dinner").count(), 1)

        steps = list(recipe.steps.all())
        self.assertEqual([(s.order, s.description) for s in steps], [(1, "Brown the beef."), (2, "Add beans and simmer.")])
        self.assertEqual(
            [(i.amount, i.unit, i.name) for i in steps[1].ingredients.order_by("id")],
            [("2", "cans", "kidney beans"), ("", "", "salt, to taste")],
        )
        # The new recipe opens and scales like any other, and credits its original author.
        page = self.client.get(reverse("recipe", args=[recipe.id]), {"scale_mode": "servings", "servings": "8"})
        self.assertContains(page, "2 lb ground beef")
        self.assertContains(page, 'Original recipe by <span class="recipe-credit-name">Grandma Jo</span>', html=True)
        self.assertContains(self.client.get(reverse("index")), "Original recipe by Grandma Jo")

    def test_original_author_is_optional(self):
        self.client.post(reverse("new_recipe"), recipe_post([("Cook.", "")]))
        recipe = Recipe.objects.get()
        self.assertEqual(recipe.original_author, "")
        self.assertNotContains(self.client.get(reverse("recipe", args=[recipe.id])), "Original recipe by")

    def test_private_recipe(self):
        self.client.post(reverse("new_recipe"), recipe_post([("Cook.", "")], is_public=None))
        recipe = Recipe.objects.get()
        self.assertFalse(recipe.is_public)
        self.client.logout()
        self.assertEqual(self.client.get(reverse("recipe", args=[recipe.id])).status_code, 404)

    def test_needs_at_least_one_step(self):
        response = self.client.post(reverse("new_recipe"), recipe_post([("", ""), ("", "")]))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Add at least one step.")
        self.assertFalse(Recipe.objects.exists())

    def test_reports_field_and_ingredient_errors(self):
        data = recipe_post(
            [("", "1 cup rice"), ("Boil.", "2 cups\n")],
            title="",
            serves="0",
        )
        response = self.client.post(reverse("new_recipe"), data)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "This field is required.")
        self.assertContains(response, "Describe this step")
        self.assertContains(response, "needs an ingredient name")
        self.assertContains(response, "greater than or equal to 1")
        self.assertFalse(Recipe.objects.exists())


class EditAndDeleteRecipeTests(TestCase):
    def setUp(self):
        self.cook = User.objects.create_user(username="cook")
        self.other = User.objects.create_user(username="other")
        self.client.force_login(self.cook)
        self.client.post(
            reverse("new_recipe"),
            recipe_post([("Brown the beef.", "1 lb ground beef"), ("Simmer.", "")], tags="dinner"),
        )
        self.recipe = Recipe.objects.get()

    def test_edit_form_shows_the_saved_recipe(self):
        response = self.client.get(reverse("edit_recipe", args=[self.recipe.id]))
        editor = response.context["editor"]
        self.assertEqual(editor.recipe_form.initial["tags"], "dinner")
        initial = [form.initial for form in editor.step_formset.forms]
        self.assertEqual(initial[0], {"description": "Brown the beef.", "ingredients": "1 lb ground beef"})
        self.assertEqual(initial[1]["description"], "Simmer.")
        self.assertEqual(initial[2], {})  # A spare blank step.

    def test_edit_replaces_steps_and_keeps_the_author(self):
        data = recipe_post([("Toast the spices.", "1 tbsp cumin")], title="Better Chili", tags="")
        response = self.client.post(reverse("edit_recipe", args=[self.recipe.id]), data)

        self.assertRedirects(response, reverse("recipe", args=[self.recipe.id]), fetch_redirect_response=False)
        self.recipe.refresh_from_db()
        self.assertEqual((self.recipe.title, self.recipe.author), ("Better Chili", self.cook))
        self.assertEqual(list(self.recipe.tags.all()), [])
        self.assertEqual([s.description for s in self.recipe.steps.all()], ["Toast the spices."])
        self.assertEqual(Step.objects.count(), 1)

    def test_only_the_author_can_edit_or_delete(self):
        self.client.force_login(self.other)
        for name in ("edit_recipe", "delete_recipe"):
            self.assertEqual(self.client.get(reverse(name, args=[self.recipe.id])).status_code, 404)
            self.assertEqual(self.client.post(reverse(name, args=[self.recipe.id]), recipe_post([("x", "")])).status_code, 404)
        self.recipe.refresh_from_db()
        self.assertEqual(self.recipe.title, "Weeknight Chili")

        # The recipe page offers Save rather than Edit to everyone else.
        page = self.client.get(reverse("recipe", args=[self.recipe.id]))
        self.assertNotContains(page, reverse("edit_recipe", args=[self.recipe.id]))
        self.assertContains(page, reverse("save_recipe", args=[self.recipe.id]))

    def test_author_sees_edit_and_delete(self):
        page = self.client.get(reverse("recipe", args=[self.recipe.id]))
        self.assertContains(page, reverse("edit_recipe", args=[self.recipe.id]))
        self.assertContains(page, reverse("delete_recipe", args=[self.recipe.id]))
        self.assertNotContains(page, reverse("save_recipe", args=[self.recipe.id]))

    def test_delete_asks_first_then_removes_the_recipe_everywhere(self):
        SavedRecipe.objects.create(user=self.other, recipe=self.recipe)

        confirm = self.client.get(reverse("delete_recipe", args=[self.recipe.id]))
        self.assertContains(confirm, "Delete “Weeknight Chili”?")
        self.assertTrue(Recipe.objects.exists())

        response = self.client.post(reverse("delete_recipe", args=[self.recipe.id]))
        self.assertRedirects(response, reverse("my_recipes"), fetch_redirect_response=False)
        self.assertFalse(Recipe.objects.exists())
        self.assertFalse(SavedRecipe.objects.exists())
