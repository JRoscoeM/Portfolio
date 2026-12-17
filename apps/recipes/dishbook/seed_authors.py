"""Accounts for the cooks the seed recipes were collected from.

The seed fixture credits each recipe to one of these accounts by username, so
they must exist before ``loaddata`` runs. They have no usable password and no
Google account, so nobody can sign in as them; they exist only to own and be
credited for the seed recipes.
"""

from django.contrib.auth.models import User
from django.db import transaction

from .models import Profile

# (username, first name, last name, profile bio)
SOURCE_AUTHORS = [
    ("kenjilopezalt", "J. Kenji", "López-Alt", "Recipes adapted from The Food Lab and Serious Eats."),
    ("altonbrown", "Alton", "Brown", "Recipes adapted from Good Eats."),
    ("jacquestorres", "Jacques", "Torres", "Recipes adapted from The New York Times."),
    ("sallymckenney", "Sally", "McKenney", "Recipes adapted from Sally's Baking Addiction."),
    ("joshuaweissman", "Joshua", "Weissman", "Recipes adapted from Joshua Weissman."),
    ("jameshoffmann", "James", "Hoffmann", "Brewing methods adapted from James Hoffmann."),
    ("danielgritzer", "Daniel", "Gritzer", "Recipes adapted from Serious Eats."),
    ("chrisscheuer", "Chris", "Scheuer", "Recipes adapted from The Café Sucre Farine."),
    ("lisabryan", "Lisa", "Bryan", "Recipes adapted from Downshiftology."),
    ("lisaleake", "Lisa", "Leake", "Recipes adapted from 100 Days of Real Food."),
]


@transaction.atomic
def ensure_source_authors():
    """Create or refresh the source-author accounts and their profiles. Safe to re-run."""
    users = []
    for username, first_name, last_name, bio in SOURCE_AUTHORS:
        user, _ = User.objects.get_or_create(username=username)
        user.first_name, user.last_name = first_name, last_name
        user.set_unusable_password()
        user.save()
        Profile.objects.update_or_create(user=user, defaults={"bio": bio})
        users.append(user)
    return users
