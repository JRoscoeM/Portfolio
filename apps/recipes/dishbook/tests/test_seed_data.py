from io import StringIO

from django.contrib.auth.models import User
from django.core.management import call_command
from django.test import TestCase

from dishbook.models import Profile, Recipe, Tag
from dishbook.seed_authors import SOURCE_AUTHORS, ensure_source_authors


class SeedFixtureTests(TestCase):
    def test_seed_loads_and_credits_each_recipe_to_its_source(self):
        ensure_source_authors()
        call_command("loaddata", "seed.json", verbosity=0)

        self.assertEqual(Recipe.objects.count(), 16)
        kenji = Recipe.objects.get(title="Crispy Roast Potatoes").author
        self.assertEqual(kenji.get_full_name(), "J. Kenji López-Alt")
        self.assertFalse(kenji.has_usable_password())
        self.assertTrue(Profile.objects.filter(user=kenji).exists())
        self.assertEqual(
            set(Recipe.objects.values_list("author__username", flat=True)),
            {username for username, *_ in SOURCE_AUTHORS},
        )

    def test_source_authors_can_be_refreshed(self):
        ensure_source_authors()
        ensure_source_authors()
        self.assertEqual(User.objects.count(), len(SOURCE_AUTHORS))


class CleanSeedDataTests(TestCase):
    """The command that fixes a database loaded from the old seed data."""

    def setUp(self):
        self.placeholders = [User.objects.create(username=name) for name in ("alovelace", "aturing", "ghopper")]
        ada, alan, grace = self.placeholders
        self.seed_recipe = Recipe.objects.create(title="Crispy Roast Potatoes", description="", author=alan)
        Recipe.objects.create(title="Avocado Toast", description="", author=ada)
        Recipe.objects.create(title="Lean Beef and Potato Stew", description="", author=grace)
        self.real_user = User.objects.create(username="realcook")
        # A real user's recipe is left alone, even one sharing a placeholder's or seed recipe's title.
        self.real_recipes = [
            Recipe.objects.create(title="Avocado Toast", description="", author=self.real_user),
            Recipe.objects.create(title="Crispy Roast Potatoes", description="", author=self.real_user),
        ]
        Tag.objects.create(name="high protein")

    def run_command(self, *args):
        out = StringIO()
        call_command("clean_seed_data", *args, stdout=out)
        return out.getvalue()

    def test_dry_run_changes_nothing(self):
        output = self.run_command()
        self.assertIn("Delete  #", output)
        self.assertIn("Dry run", output)
        self.assertEqual(Recipe.objects.count(), 5)
        self.assertEqual(User.objects.filter(username="alovelace").count(), 1)

    def test_apply_credits_sources_and_removes_placeholders(self):
        self.run_command("--apply")

        self.seed_recipe.refresh_from_db()
        self.assertEqual(self.seed_recipe.author.username, "kenjilopezalt")
        self.assertEqual(
            sorted(Recipe.objects.values_list("id", flat=True)),
            sorted([self.seed_recipe.id] + [r.id for r in self.real_recipes]),
        )
        self.assertEqual(set(Recipe.objects.filter(author=self.real_user)), set(self.real_recipes))
        self.assertFalse(User.objects.filter(username__in=["alovelace", "aturing", "ghopper"]).exists())
        self.assertFalse(Tag.objects.filter(name="high protein").exists())

        self.run_command("--apply")  # Safe to repeat.
        self.assertEqual(Recipe.objects.count(), 3)
