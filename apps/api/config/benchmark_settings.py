"""Isolated PostgreSQL capacity benchmark; retains production password hashing."""

import os
from .settings import *  # noqa: F403

if os.getenv("HOTEL_BENCHMARK") != "1":
    raise RuntimeError("Benchmark settings require HOTEL_BENCHMARK=1 and an isolated database.")
ACCEPTANCE_TEST_MODE = True
# Benchmark serves loopback HTTP only; deployment TLS remains a separate release gate.
DEBUG = False
ALLOWED_HOSTS = ["127.0.0.1", "localhost"]
SECURE_SSL_REDIRECT = False
CSRF_COOKIE_SECURE = False
SESSION_COOKIE_SECURE = False
SECURE_HSTS_SECONDS = 0
