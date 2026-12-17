# HotelOps

Hotel team workspace for two properties and 100 staff. This repository contains the
development application, not a deployed production release. See [implementation status](docs/IMPLEMENTATION_STATUS.md)
and [owner decisions](docs/DECISIONS.md).

Recent additions: property discussions with follow-up tasks, scored quality walks,
My Work and private time-off approvals. See the [operations feature review](docs/SYNOTEL_REVIEW.md)
for instructions and scope.

## Stack

React + TypeScript + Vite + MUI; Django 5.2 LTS + DRF; PostgreSQL; Redis/Celery.
Simple JWT, Django groups, django-guardian and django-axes provide free, self-hosted
authentication/authorization building blocks. No paid identity service is required.

## Local development

Requires Python 3.13, Node 24 LTS, and PostgreSQL 17 (or Docker Compose).
Dependencies are locked in apps/api/requirements.txt and apps/web/package-lock.json.

1. Create a virtual environment and install `apps/api/requirements.txt`.
2. Set the variables from `.env.example` in your shell. Generate a random Django secret;
   choose a database password. The application does not automatically load `.env` files.
3. Start local services: `docker compose -f infra/compose.yaml up -d`.
4. Run `python apps/api/manage.py migrate`.
5. Run `python apps/api/manage.py bootstrap_demo` and enter a new demo ID, email and password
   at the local prompts. This creates only synthetic demo properties; it does not read the legacy roster.
6. Run `python apps/api/manage.py runserver 127.0.0.1:8000`.
7. In apps/web, run `npm ci`, then `npm run dev`. Open the Vite localhost URL.

The Vite proxy serves the API on the same browser origin. Use DEBUG only locally.
There is no built-in password, public registration, production seed or active employee list.
Staff use IDs/passwords without MFA per the owner's current direction.

## Checks

From the repository root: `python -m pytest` (SQLite fast checks by default),
`ruff check apps/api`, and `python apps/api/manage.py makemigrations --check --dry-run --settings=config.test_settings`.
Set `TEST_POSTGRES=1` and database variables to test PostgreSQL; GitHub CI does this.
In apps/web: `npm test`, `npm run lint`, `npm run build`.

Browser acceptance: install browsers with `npx playwright install` in apps/web, then
`npm run test:e2e`. The harness starts isolated synthetic API/web servers and never
activates real staff. Linux CI also uses PostgreSQL and tests Chromium, Firefox, WebKit
and mobile viewports. See [validation](docs/VALIDATION.md) for limits and measured results.

Evidence requires configured private S3 storage and ClamAV; uploads deliberately fail
when these are unavailable. See [development operations](docs/OPERATIONS.md),
[staff guide](docs/USER_GUIDE.md) and [vendor requirements](docs/VENDOR_CONNECTIONS.md).

Generate contracts with `python apps/api/manage.py spectacular --settings=config.test_settings --file packages/contracts/openapi.yaml`,
then `npm run generate:api` in apps/web. Review dependency updates monthly, test on both
platforms and scan before releases; security updates take priority. Refresh container image
digests during deployment design. Current Compose is local services only.

## Data and repository hygiene

Never commit employee rosters, guest/payment information, credentials, local reference
archives or databases. Local internal requirements and reference files are intentionally
ignored. All development tests use synthetic data. Work is on main and CI runs on pushes.
Production hosting, recovery, email and vendor access are later milestones.
