"""Synthetic acceptance tests only. Never use this settings module for staff access."""

from pathlib import Path
from .test_settings import *  # noqa: F403

ACCEPTANCE_TEST_MODE = True
CSRF_TRUSTED_ORIGINS = [f"http://127.0.0.1:{os.getenv('E2E_WEB_PORT', '5173')}"]  # noqa: F405
ROOT = Path(__file__).resolve().parents[3]
if os.getenv("TEST_POSTGRES") != "1":  # noqa: F405
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": ROOT / ".tools" / "e2e.sqlite3",
            "OPTIONS": {"timeout": 30},
        }
    }
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
        "OPTIONS": {"location": ROOT / ".tools" / "e2e-private"},
    },
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
