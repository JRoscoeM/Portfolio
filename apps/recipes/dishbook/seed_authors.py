"""The account the seed recipes are credited to in a fresh database.

The seed fixture names its author by username, so this account must exist before ``loaddata``
runs. It stands in for Roscoe Moedl, who collected the recipes; each recipe's description credits
the cook it was adapted from. In production the recipes belong to Roscoe's real (Google sign-in)
account instead: see the clean_seed_data command.
"""

from django.contrib.auth.models import User
from django.db import transaction

from .models import Profile

SEED_AUTHOR_USERNAME = "roscoe"
SEED_AUTHOR_NAME = ("Roscoe", "Moedl")


@transaction.atomic
def ensure_seed_author():
    """Create the seed author's account and profile if missing. Safe to re-run.

    An existing account with this username is left as it is, since it may be a real one.
    """
    first_name, last_name = SEED_AUTHOR_NAME
    user, created = User.objects.get_or_create(
        username=SEED_AUTHOR_USERNAME,
        defaults={"first_name": first_name, "last_name": last_name},
    )
    if created:
        # No password and no Google account: nobody can sign in as this stand-in.
        user.set_unusable_password()
        user.save()
    Profile.objects.get_or_create(user=user)
    return user
