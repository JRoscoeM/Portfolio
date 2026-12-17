"""Bring a database loaded from older seed data in line with the current seed.json.

Older seed data credited every recipe to three placeholder accounts (alovelace, aturing, ghopper)
and included placeholder recipes; an interim version credited recipes to accounts named after each
recipe's source cook. This command:

1. credits each seed recipe owned by one of those accounts to --author (your own account),
2. gives those recipes their "original recipe by" credit and seed.json's description, which no
   longer names the source (only for recipes that have no credit yet, so later edits are kept),
3. deletes every other recipe the placeholder accounts own, then the placeholder accounts,
4. deletes the source-cook accounts, unless something else now depends on them,
5. deletes seed tags that are no longer used.

It only ever touches recipes owned by those retired accounts, so recipes real users added are safe.
It is a dry run unless --apply is given, and it is safe to run more than once.

    python manage.py clean_seed_data --author you@example.com
    python manage.py clean_seed_data --author you@example.com --apply
"""

import json
from pathlib import Path

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.models import Q

from dishbook.health import describe_database
from dishbook.models import Recipe, Tag

PLACEHOLDER_USERNAMES = ["alovelace", "aturing", "ghopper"]
SOURCE_COOK_USERNAMES = [
    "kenjilopezalt", "altonbrown", "jacquestorres", "sallymckenney", "joshuaweissman",
    "jameshoffmann", "danielgritzer", "chrisscheuer", "lisabryan", "lisaleake",
]
RETIRED_TAGS = ["high protein"]
SEED = Path(__file__).resolve().parents[2] / "fixtures" / "seed.json"


class DryRun(Exception):
    """Raised to roll back the transaction after a dry run."""


class Command(BaseCommand):
    help = "Credit the seed recipes to your account and remove the placeholder recipes and accounts."

    def add_arguments(self, parser):
        parser.add_argument(
            "--author", required=True,
            help="Username or email of the account to credit the seed recipes to (yours).",
        )
        parser.add_argument("--apply", action="store_true", help="Make the changes (default is a dry run).")

    def handle(self, *args, author, apply=False, **options):
        self.stdout.write(f"Database: {describe_database()}")
        author = self.find_author(author)
        self.stdout.write(f"Seed recipes will belong to {author.get_full_name() or '(no name)'} ({author.username})")
        try:
            with transaction.atomic():
                self.clean(author)
                if not apply:
                    raise DryRun
        except DryRun:
            self.stdout.write(self.style.WARNING("Dry run: nothing was changed. Re-run with --apply to make these changes."))
        else:
            self.stdout.write(self.style.SUCCESS("Done."))

    def find_author(self, username_or_email):
        matches = list(User.objects.filter(Q(username=username_or_email) | Q(email__iexact=username_or_email)))
        if len(matches) != 1:
            problem = "No account matches" if not matches else "More than one account matches"
            raise CommandError(
                f"{problem} {username_or_email!r} in the {connection.vendor} database. Check the "
                "Database line above, then sign in to the site once to create your account and pass "
                "its username or email."
            )
        if matches[0].username in PLACEHOLDER_USERNAMES + SOURCE_COOK_USERNAMES:
            raise CommandError(f"{matches[0].username!r} is one of the accounts this command removes.")
        return matches[0]

    def clean(self, author):
        seed = {
            x["fields"]["title"]: x["fields"]
            for x in json.loads(SEED.read_text())
            if x["model"] == "dishbook.recipe"
        }
        seed_titles = set(seed)
        retired = User.objects.filter(username__in=PLACEHOLDER_USERNAMES + SOURCE_COOK_USERNAMES)

        for recipe in Recipe.objects.filter(author__in=retired, title__in=seed_titles).order_by("id"):
            self.stdout.write(f"Owner   #{recipe.id} {recipe.title} (was {recipe.author.username})")
        Recipe.objects.filter(author__in=retired, title__in=seed_titles).update(author=author)

        for recipe in Recipe.objects.filter(author=author, title__in=seed_titles, original_author="").order_by("id"):
            fields = seed[recipe.title]
            recipe.original_author, recipe.description = fields["original_author"], fields["description"]
            recipe.save(update_fields=["original_author", "description"])
            self.stdout.write(f"Credit  #{recipe.id} {recipe.title}: original recipe by {recipe.original_author}")

        placeholders = User.objects.filter(username__in=PLACEHOLDER_USERNAMES)
        for recipe in Recipe.objects.filter(author__in=placeholders).order_by("id"):
            self.stdout.write(f"Delete  #{recipe.id} {recipe.title}")
        Recipe.objects.filter(author__in=placeholders).delete()

        # A source-cook account is kept if it still owns a recipe or has somehow been signed in to.
        unused_source_cooks = User.objects.filter(
            username__in=SOURCE_COOK_USERNAMES, recipe__isnull=True, google_account__isnull=True
        )
        for user in list(placeholders) + list(unused_source_cooks):
            self.stdout.write(f"Delete  user {user.username}")
        placeholders.delete()
        unused_source_cooks.delete()

        for tag in Tag.objects.filter(name__in=RETIRED_TAGS, recipe__isnull=True):
            self.stdout.write(f"Delete  tag {tag.name}")
            tag.delete()
