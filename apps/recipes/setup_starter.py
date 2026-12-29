"""Create the account the seed recipes are credited to.

Run before loading the seed data:
    python manage.py shell < setup_starter.py
    python manage.py loaddata dishbook/fixtures/seed.json
"""

from dishbook.seed_authors import ensure_seed_author

user = ensure_seed_author()
print(f"Seed recipe author ready: {user.username} ({user.get_full_name()})")
