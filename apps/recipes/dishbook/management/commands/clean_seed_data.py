"""Bring a database loaded from the old seed data in line with the current seed.json.

The old seed credited every recipe to three placeholder accounts (alovelace, aturing, ghopper) and
included placeholder recipes. This command:

1. creates the source-author accounts (see dishbook/seed_authors.py),
2. re-credits each seed recipe still owned by a placeholder account to the author seed.json names,
3. deletes every other recipe the placeholder accounts own, then the accounts themselves,
4. deletes seed tags that are no longer used.

It only ever touches recipes owned by the placeholder accounts, so recipes real users added are safe.
It is a dry run unless --apply is given, and it is safe to run more than once.
"""

import json
from pathlib import Path

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.db import transaction

from dishbook.models import Recipe, Tag
from dishbook.seed_authors import ensure_source_authors

PLACEHOLDER_USERNAMES = ["alovelace", "aturing", "ghopper"]
RETIRED_TAGS = ["high protein"]
SEED = Path(__file__).resolve().parents[2] / "fixtures" / "seed.json"


class DryRun(Exception):
    """Raised to roll back the transaction after a dry run."""


class Command(BaseCommand):
    help = "Re-credit seed recipes to their source authors and remove the placeholder recipes and accounts."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Make the changes (default is a dry run).")

    def handle(self, *args, apply=False, **options):
        try:
            with transaction.atomic():
                self.clean()
                if not apply:
                    raise DryRun
        except DryRun:
            self.stdout.write(self.style.WARNING("Dry run: nothing was changed. Re-run with --apply to make these changes."))
        else:
            self.stdout.write(self.style.SUCCESS("Done."))

    def clean(self):
        authors_by_title = {
            x["fields"]["title"]: x["fields"]["author"][0]
            for x in json.loads(SEED.read_text())
            if x["model"] == "dishbook.recipe"
        }
        authors = {user.username: user for user in ensure_source_authors()}
        placeholders = User.objects.filter(username__in=PLACEHOLDER_USERNAMES)

        for recipe in Recipe.objects.filter(author__in=placeholders, title__in=authors_by_title).order_by("id"):
            recipe.author = authors[authors_by_title[recipe.title]]
            recipe.save(update_fields=["author"])
            self.stdout.write(f"Credit  #{recipe.id} {recipe.title} -> {recipe.author.get_full_name()}")

        for recipe in Recipe.objects.filter(author__in=placeholders).order_by("id"):
            self.stdout.write(f"Delete  #{recipe.id} {recipe.title}")
        Recipe.objects.filter(author__in=placeholders).delete()

        for user in placeholders:
            self.stdout.write(f"Delete  user {user.username}")
        placeholders.delete()

        for tag in Tag.objects.filter(name__in=RETIRED_TAGS, recipe__isnull=True):
            self.stdout.write(f"Delete  tag {tag.name}")
            tag.delete()
