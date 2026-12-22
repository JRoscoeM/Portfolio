#!/usr/bin/env python3
"""Copy theme.css into each project. With --check, only report copies that are out of date."""

import sys
from pathlib import Path

APPS = Path(__file__).resolve().parent.parent
TARGETS = [
    "portfolio/static/theme.css",
    "recipes/static/theme.css",
    "tracker/tracker/css/theme.css",
    "rentals/src/Rentals.Web/wwwroot/theme.css",
]

source = (APPS / "theme/theme.css").read_text()
stale = [t for t in TARGETS if not (APPS / t).exists() or (APPS / t).read_text() != source]
if "--check" in sys.argv:
    print("Out of date: " + ", ".join(stale) if stale else "All copies match theme.css.")
    sys.exit(1 if stale else 0)
for target in stale:
    (APPS / target).parent.mkdir(parents=True, exist_ok=True)
    (APPS / target).write_text(source)
    print("Updated", target)
