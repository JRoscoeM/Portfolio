from django.contrib.auth.models import User
from django.core.management import call_command
from django.test import TestCase

from dishbook.models import Profile, Recipe
from dishbook.seed_authors import ensure_seed_author


class SeedFixtureTests(TestCase):
    def test_seed_loads_and_credits_every_recipe_to_the_seed_author(self):
        ensure_seed_author()
        call_command("loaddata", "seed.json", verbosity=0)

        self.assertEqual(Recipe.objects.count(), 16)
        self.assertEqual(set(Recipe.objects.values_list("author__username", flat=True)), {"roscoe"})
        author = User.objects.get(username="roscoe")
        self.assertEqual(author.get_full_name(), "Roscoe Moedl")
        self.assertFalse(author.has_usable_password())
        self.assertTrue(Profile.objects.filter(user=author).exists())
        # Each recipe credits its source in its own field, not in the description.
        potatoes = Recipe.objects.get(title="Crispy Roast Potatoes")
        self.assertEqual(potatoes.original_author, "J. Kenji López-Alt (Serious Eats)")
        for recipe in Recipe.objects.all():
            self.assertTrue(recipe.original_author, recipe.title)
            self.assertNotIn("Adapted from", recipe.description)
            self.assertNotIn("in the style of", recipe.description)

    def test_seed_author_is_created_once_and_an_existing_account_is_left_alone(self):
        existing = User.objects.create_user(username="roscoe", first_name="Ros", password="pw")
        self.assertEqual(ensure_seed_author(), existing)
        ensure_seed_author()
        existing.refresh_from_db()
        self.assertEqual((User.objects.count(), existing.first_name), (1, "Ros"))
        self.assertTrue(existing.has_usable_password())
