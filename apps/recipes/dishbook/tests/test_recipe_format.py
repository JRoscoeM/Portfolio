from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from dishbook.models import Recipe
from dishbook.templatetags.recipe_format import duration


class DurationTests(SimpleTestCase):
    def test_hours_and_minutes(self):
        cases = {0: "0 min", 5: "5 min", 59: "59 min", 60: "1 hr", 120: "2 hr", 75: "1 hr 15 min", 485: "8 hr 5 min"}
        for minutes, expected in cases.items():
            self.assertEqual(duration(minutes), expected, minutes)

    def test_bad_values_show_nothing(self):
        self.assertEqual(duration(None), "")
        self.assertEqual(duration("soon"), "")


class DurationOnPagesTests(TestCase):
    def test_recipe_page_and_cards_use_hours_and_minutes(self):
        cook = User.objects.create_user(username="cook")
        recipe = Recipe.objects.create(
            title="Smoked Pork", description="Low and slow.", author=cook,
            prep_time_minutes=10, cook_time_minutes=720,
        )
        page = self.client.get(reverse("recipe", args=[recipe.id]))
        self.assertContains(page, "<dd>10 min</dd>", html=True)
        self.assertContains(page, "<dd>12 hr</dd>", html=True)
        self.assertContains(page, "<dd>12 hr 10 min</dd>", html=True)
        self.assertContains(self.client.get(reverse("index")), "· 12 hr 10 min")
