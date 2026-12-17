"""Safeguards for running the site: the health check and the production database setting."""

import os
import subprocess
import sys
from pathlib import Path
from unittest import mock

from django.db import OperationalError
from django.test import TestCase
from django.urls import reverse

APP_DIR = Path(__file__).resolve().parents[2]


class HealthCheckTests(TestCase):
    def test_healthy_when_every_migration_is_applied(self):
        response = self.client.get(reverse("health"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "service": "dishbook"})

    def test_reports_migrations_the_database_is_missing(self):
        with mock.patch("dishbook.health.pending_migrations", return_value=["dishbook.0006_recipe_original_author"]):
            response = self.client.get(reverse("health"))
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["pending_migrations"], ["dishbook.0006_recipe_original_author"])

    def test_reports_an_unreachable_database(self):
        with mock.patch("dishbook.health.pending_migrations", side_effect=OperationalError("down")):
            response = self.client.get(reverse("health"))
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["database"], "unreachable")


class DatabaseSettingTests(TestCase):
    def load_settings(self, **env):
        # Settings are read once per process, so load them fresh in a child process.
        environment = {k: v for k, v in os.environ.items() if k not in ("DATABASE_URL", "VERCEL")}
        environment.update(env, DJANGO_SECRET_KEY="test-secret", DJANGO_DEBUG="false")
        return subprocess.run(
            [sys.executable, "-c", "import project.settings as s; print(s.DATABASES['default']['ENGINE'])"],
            cwd=APP_DIR, env=environment, capture_output=True, text=True,
        )

    def test_vercel_refuses_to_start_without_database_url(self):
        result = self.load_settings(VERCEL="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("DATABASE_URL must be set on Vercel", result.stderr)

    def test_local_development_falls_back_to_sqlite(self):
        result = self.load_settings()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("sqlite3", result.stdout)
