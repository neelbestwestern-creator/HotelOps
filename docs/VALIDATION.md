# Foundation validation — 2026-12-14

Local checks completed:

- Backend: 15 tests passed against the isolated SQLite test database.
- Frontend: four component tests passed (login validation, property/role switching,
  unassigned user state and Spanish language labels).
- TypeScript check and production Vite build passed.
- ESLint and Ruff passed; Django system checks passed with the documented shared-IP
  lockout warning intentionally silenced.
- Migrations are current; OpenAPI schema generated and validated successfully.

The backend security tests cover CSRF on authentication writes, role isolation between
properties, cross-company denial, membership deactivation/deletion, immutable membership
identity, refresh-token rotation/replay, immediate logout, disabled accounts, password
changes, absolute session expiry, login lockout and anonymous rejection.

This is not a full release verification. PostgreSQL CI, browser E2E, load testing,
dependency/security scans, accessibility review, backups, production deployment and
staff UAT are separate gates. No real user or hotel data was used in these tests.
