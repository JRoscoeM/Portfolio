"""Create the accounts the seed recipes are credited to.

Run before loading the seed data:
    python manage.py shell < setup_starter.py
    python manage.py loaddata dishbook/fixtures/seed.json
"""

from dishbook.seed_authors import ensure_source_authors

for user in ensure_source_authors():
    print(f"Ready: {user.username} ({user.get_full_name()})")

print("Seed recipe authors created or refreshed.")
