# Validation — December 15, 2026

Only synthetic accounts, hotels, files and financial records were used. No staff were
activated and no real orders, payments or processor submissions occurred.

## Verified checks

- PostgreSQL 17 CI: **120 backend tests passed**, including simultaneous GM demotions,
  transaction/permission checks and policy history. Overall coverage **91.72%**; the
  separate authorization/critical-calculation gate requires at least 90%.
- Frontend: **16 component tests**, strict TypeScript, ESLint and production Vite build.
- Browser CI: Chromium, Firefox, WebKit, Pixel 7 and iPhone 14 viewport configurations.
  [Run 49629220705](https://github.com/neelbestwestern-creator/HotelOps/actions/runs/49629220705)
  passed all checks, including 45 browser scenarios across those five configurations.
  Later packet/receiving scenarios are tracked by subsequent main-branch runs.
- Django checks, migration consistency, Ruff, generated OpenAPI validation and
  TypeScript contract-diff gates passed.
- `npm audit` and `pip-audit` reported no known vulnerabilities at validation time.
  A tracked-file hygiene gate detects selected credential formats and private runtime
  files without printing suspected secret values. It is not a comprehensive secret audit.

Backend scenarios include property/company isolation, CSRF, token replay/revocation,
account lockout, temporary-password expiry, last-GM protection, immutable revisions,
overnight/DST dates, required photo evidence, Sunday counts/pack rounding, idempotent
receipts, inspection/reclean, approval chains, safe PDF handling, private file access,
packet freeze, recovery amounts, import reconciliation/corrections, stale recommendations,
weighted portfolio denominators, report lineage and job retry/dead-letter behavior.

Browser scenarios cover identity/property switching and cross-tab logout, forced password
change/revocation, required-photo checklist submission, source-backed property policies,
CSV preview/reconciliation/confirmation, housekeeping safety/inspection and ownership
PDF/XLSX downloads. Axe checks cover English/Spanish sign-in and the GM dashboard.
Receiving and chargeback packet scenarios also passed focused local Chromium checks.

## Capacity test

The benchmark provisions 100 distinct synthetic identities over two properties, runs
production password hashing and gunicorn (4 workers, 4 threads) against PostgreSQL 17,
then measures at least 15 minutes after all users have authenticated and passed a write
preflight. The workload includes room/summary reads, GM team pagination, checklist
writes, token refresh and expected authorization denials, with 1–3 seconds think time.

Gates: unexpected errors below 1%; p95 reads below 500 ms; p95 checklist writes below
1 second. Startup password hashing and initial setup are excluded from steady-state
percentiles. Reports/imports/scanning/background workers are not capacity-tested by this
workload. Runner hardware and CSV/HTML/server logs are retained as workflow artifacts.

The first run failed because its harness reused pre-login CSRF tokens. The server correctly
rejected writes/refreshes. The harness now retrieves the rotated token after login and
requires a successful write before marking a user ready. The corrected run is
[49628018310](https://github.com/neelbestwestern-creator/HotelOps/actions/runs/49628018310);
do not treat an in-progress run as a capacity result. Final results will be recorded here.

## Reproduction and limitations

Use README commands for unit/build checks. Browser tests start their own isolated API
and web servers; set `E2E_BUILD=1` to exercise compiled assets. Linux CI uses PostgreSQL;
local SQLite skips the PostgreSQL row-lock concurrency test. Firefox installation on the
current Windows machine encountered a file-permission error; Linux Firefox CI passed.

Browser uploads use a scanner test double and isolated local private file storage.
Real ClamAV/private-S3 runtime validation, independent security review/ZAP, backup restore,
physical Android/iPhone testing, full WCAG 2.2 AA review, staff UAT, real vendor tests and
production hosting have not been completed. Browser viewport emulation is not a physical
device test. Spanish operational text requires owner/staff review.

Dependency findings can change after this date; CI reruns scans on each push. Synthetic
benchmark results on a GitHub runner cannot guarantee performance on a future Droplet.
