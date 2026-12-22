from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from dishbook.models import Ingredient, Recipe, Step


class ExtremeScalingInputTests(TestCase):
    def setUp(self):
        cook = User.objects.create_user(username="cook")
        recipe = Recipe.objects.create(title="Toast", description="Crunchy.", author=cook, serves=2)
        step = Step.objects.create(recipe=recipe, order=1, description="Toast it.")
        self.bread = Ingredient.objects.create(step=step, amount="2", unit="slices", name="bread")
        self.urls = [reverse("recipe", args=[recipe.id]), reverse("cooking", args=[recipe.id])]

    def test_bad_values_show_the_page_instead_of_crashing(self):
        queries = [
            {"scale_mode": "servings", "servings": "9" * 32},
            *(
                {"scale_mode": "ingredient", "ingredient_id": self.bread.id, "target_amount": amount}
                for amount in ["nan", "inf", "-inf", "1e999999999", "9" * 40, "1/1e-999999999", "nan 1/2"]
            ),
        ]
        for url in self.urls:
            for query in queries:
                with self.subTest(url=url, query=query):
                    response = self.client.get(url, query)
                    self.assertEqual(response.status_code, 200)
                    self.assertIsNone(response.context["scale_context"])
                    self.assertTrue(response.context["scale_error"])

    def test_large_but_reasonable_scaling_still_works(self):
        response = self.client.get(self.urls[0], {"scale_mode": "servings", "servings": "200"})
        self.assertEqual(response.context["scaled_recipe"]["factor"], 100)


class IndivisibleIngredientTests(TestCase):
    def setUp(self):
        cook = User.objects.create_user(username="cook")
        self.recipe = Recipe.objects.create(title="Cookies", description="Chewy.", author=cook, serves=24)
        step = Step.objects.create(recipe=self.recipe, order=1, description="Mix.")
        Ingredient.objects.create(step=step, amount="2", unit="large", name="eggs")
        Ingredient.objects.create(step=step, amount="2", unit="cups", name="egg whites")
        Ingredient.objects.create(step=step, amount="2", unit="", name="eggplants")
        self.url = reverse("recipe", args=[self.recipe.id])

    def get(self, servings):
        return self.client.get(self.url, {"scale_mode": "servings", "servings": servings})

    def test_a_fraction_of_an_egg_is_refused(self):
        response = self.get(4)
        self.assertIsNone(response.context["scale_context"])
        self.assertIn("eggs", response.context["too_small"])
        self.assertIn("at least 12 servings", response.context["too_small"])

    def test_one_whole_egg_is_allowed(self):
        self.assertIsNone(self.get(12).context["too_small"])
