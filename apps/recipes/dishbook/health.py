"""What /healthz/ checks: that the database is reachable and has every migration applied.

Deploying code whose migrations haven't been run against the production database breaks only the
pages that use the new tables or columns. Reporting it here makes the cause obvious.
"""

from django.db import DatabaseError, connection
from django.db.migrations.executor import MigrationExecutor


def pending_migrations():
    """Names of migrations the code has that the database doesn't, like "dishbook.0006_…"."""
    executor = MigrationExecutor(connection)
    plan = executor.migration_plan(executor.loader.graph.leaf_nodes())
    return [f"{migration.app_label}.{migration.name}" for migration, _backwards in plan]


def check():
    """Return (healthy, details) for the health endpoint."""
    try:
        pending = pending_migrations()
    except DatabaseError:
        return False, {"database": "unreachable"}
    if pending:
        return False, {"pending_migrations": pending}
    return True, {}


def describe_database():
    """A one-line, password-free description of the database Django is connected to."""
    settings = connection.settings_dict
    if connection.vendor == "sqlite":
        return f"local SQLite file {settings['NAME']} (DATABASE_URL is not set)"
    return f"{connection.vendor} database {settings['NAME']!r} on {settings['HOST']}"
