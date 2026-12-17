from io import StringIO

from django.contrib.auth.models import User
from django.core.management import CommandError, call_command
from django.test import TestCase

from dishbook.models import GoogleAccount, Profile, Recipe, Tag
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


class CleanSeedDataTests(TestCase):
    """The command that fixes a database loaded from older seed data."""

    def setUp(self):
        self.me = User.objects.create(username="roscoemoedl", email="Me@Example.com", first_name="Roscoe", last_name="Moedl")
        ada, alan, grace = (User.objects.create(username=name) for name in ("alovelace", "aturing", "ghopper"))
        kenji = User.objects.create(username="kenjilopezalt")  # From the interim version of the seed.
        User.objects.create(username="altonbrown")
        self.seed_recipes = [
            Recipe.objects.create(
                title="Crispy Roast Potatoes", author=alan,
                description="Parboiled and roughed up. Adapted from J. Kenji López-Alt at Serious Eats.",
            ),
            Recipe.objects.create(title="All-American Beef Stew", description="", author=kenji),
        ]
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
        output = self.run_command("--author", "roscoemoedl")
        self.assertIn("Seed recipes will belong to Roscoe Moedl (roscoemoedl)", output)
        self.assertIn("Delete  #", output)
        self.assertIn("Dry run", output)
        self.assertEqual(Recipe.objects.count(), 6)
        self.assertEqual(Recipe.objects.filter(author=self.me).count(), 0)

    def test_apply_credits_the_author_and_removes_placeholders(self):
        self.run_command("--author", "me@example.com", "--apply")  # Email works too, ignoring case.

        self.assertEqual(set(Recipe.objects.filter(author=self.me)), set(self.seed_recipes))
        potatoes = self.seed_recipes[0]
        potatoes.refresh_from_db()
        self.assertEqual(potatoes.original_author, "J. Kenji López-Alt (Serious Eats)")
        self.assertEqual(potatoes.description, "Parboiled in alkaline water and roughed up so they roast up glass-crisp with fluffy centers.")
        real_potatoes = self.real_recipes[1]
        real_potatoes.refresh_from_db()
        self.assertEqual(real_potatoes.original_author, "")  # Other people's recipes are untouched.
        self.assertEqual(set(Recipe.objects.filter(author=self.real_user)), set(self.real_recipes))
        self.assertEqual(Recipe.objects.count(), 4)
        self.assertEqual(
            set(User.objects.values_list("username", flat=True)), {"roscoemoedl", "realcook"}
        )
        self.assertFalse(Tag.objects.filter(name="high protein").exists())

        self.run_command("--author", "roscoemoedl", "--apply")  # Safe to repeat.
        self.assertEqual(Recipe.objects.count(), 4)

    def test_keeps_a_source_cook_account_that_has_been_signed_in_to(self):
        alton = User.objects.get(username="altonbrown")
        GoogleAccount.objects.create(user=alton, subject="123")
        self.run_command("--author", "roscoemoedl", "--apply")
        self.assertTrue(User.objects.filter(username="altonbrown").exists())

    def test_author_must_be_one_real_account(self):
        with self.assertRaisesMessage(CommandError, "No account matches"):
            self.run_command("--author", "nobody")
        with self.assertRaisesMessage(CommandError, "one of the accounts this command removes"):
            self.run_command("--author", "aturing")
        User.objects.create(username="other", email="me@example.com")
        with self.assertRaisesMessage(CommandError, "More than one account matches"):
            self.run_command("--author", "me@example.com")

    def test_a_credit_set_later_is_not_overwritten(self):
        self.run_command("--author", "roscoemoedl", "--apply")
        potatoes = self.seed_recipes[0]
        potatoes.refresh_from_db()
        potatoes.original_author, potatoes.description = "Kenji", "My own words."
        potatoes.save()

        self.run_command("--author", "roscoemoedl", "--apply")

        potatoes.refresh_from_db()
        self.assertEqual((potatoes.original_author, potatoes.description), ("Kenji", "My own words."))
