"""Isolated browser-test server. Scanner double is deliberately limited to this harness."""

import os
from pathlib import Path
import sys
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "apps" / "api"))
os.environ["DJANGO_SETTINGS_MODULE"] = "config.e2e_settings"
os.environ.setdefault("ACCEPTANCE_PASSWORD", "Synthetic-browser-test-123!")
(ROOT / ".tools").mkdir(exist_ok=True)
import django  # noqa: E402

django.setup()
from django.core.management import call_command  # noqa: E402

call_command("migrate", verbosity=0)
call_command("seed_acceptance", verbosity=0)
# File-type checks, private file storage and permission checks are real. Malware detection
# is a test double here; production scanner fail-closed behavior has separate API tests.
with patch("operations.evidence.scan", return_value=None):
    call_command("runserver", f"127.0.0.1:{os.environ.get('E2E_API_PORT', '8000')}", use_reloader=False)
