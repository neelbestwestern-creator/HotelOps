import os

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-key-not-for-deployment-1234567890")
os.environ["DJANGO_DEBUG"] = "1"
from .settings import *  # noqa: E402,F403

# Fast local checks only. CI explicitly uses PostgreSQL via TEST_POSTGRES=1.
if os.getenv("TEST_POSTGRES") != "1":
    DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
