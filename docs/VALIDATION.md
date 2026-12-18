# Validation — December 15, 2026

Only synthetic accounts, hotels, files and financial records were used. No staff were
activated and no real orders, payments or processor submissions occurred.

## Verified checks

- PostgreSQL 17 CI: **120 backend tests passed**, including simultaneous GM demotions,
  transaction/permission checks and policy history. Overall coverage **91.72%**; the
  separate authorization/critical-calculation gate requires at least 90%.
- Frontend: **17 frontend unit/component tests**, strict TypeScript, ESLint and production Vite build.
- Browser CI: Chromium, Firefox, WebKit, Pixel 7 and iPhone 14 viewport configurations.
  [Run 49634665262](https://github.com/neelbestwestern-creator/HotelOps/actions/runs/49634665262)
  passed all checks, including **60 browser scenarios against compiled application assets**
  across those five configurations, including purchase receiving and chargeback packets.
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
change/revocation, required-photo checklist submission with lost-response recovery, sourced rate charts,
source-backed property policies,
CSV preview/reconciliation/confirmation, housekeeping safety/inspection and ownership
PDF/XLSX downloads. Axe checks cover English/Spanish sign-in and the GM dashboard.
Receiving and chargeback packet assembly/download/manual outcome scenarios passed all
five browser configurations. No external processor or vendor was contacted.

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
requires a successful write before marking a user ready. The second run
[49628018310](https://github.com/neelbestwestern-creator/HotelOps/actions/runs/49628018310)
recorded p95 room/summary reads of 27/26 ms, GM team reads of 57 ms and checklist writes
of 34 ms, but a dropped refresh connection removed one user and failed the strict
100-user duration gate. This is not a passing capacity claim. The server keep-alive
was extended from its default two seconds to 30 seconds, beyond the client's 1–3 second
pauses. The corrected run
[49631889767](https://github.com/neelbestwestern-creator/HotelOps/actions/runs/49631889767)
**passed all capacity gates** on December 15, 2026:

- 100 authenticated users sustained for more than 15 minutes; 82,440 measured requests,
  zero unexpected failures, approximately 82.4 requests/second.
- p95 room reads **17 ms**, summary reads **16 ms**, GM team reads **34 ms**,
  checklist writes **26 ms**; 400 successful token refreshes.
- All 6,154 unauthorized-property probes were denied. These probes use a nonexistent
  property UUID; actual cross-property/company isolation is covered by backend tests.
- GitHub Ubuntu runner: 4 logical CPUs (AMD EPYC 9V74), 15,983 MiB RAM, PostgreSQL 17,
  Python 3.13, four gunicorn workers with four threads each and 30-second keep-alive.
  The application, database and load generator shared the runner.
- Capacity run commit: `4c2efba0693332d690fe4593bdce507e48877855`.
  Later changes affected frontend behavior/bundling and documentation, not the measured API.

The measured total includes end-of-run logout requests; startup authentication and
write preflight are excluded. CSV statistics, hardware inventory and server logs are
available in the run's `capacity-results` artifact (subject to GitHub artifact retention).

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


## December 16 master handoff follow-up

[CI run 49932264097](https://github.com/neelbestwestern-creator/HotelOps/actions/runs/49932264097)
passed 130 PostgreSQL backend tests (92.02% coverage), 17 frontend tests and 65 compiled-app
browser scenarios across the five configurations. Lint/types/build, migrations, generated
contracts, repository hygiene and dependency scans passed. The browser tests now include
shelf/storage/expired/damaged counting and checklist completion PDF/XLSX downloads.

Earlier follow-up browser runs failed because required-field test selectors did not account
for label markers. Investigation also caught and fixed an inventory translation-key collision.
The corrected full run above passed. The December 15 capacity measurement has not been rerun
for these additions; it does not benchmark completion report/export workloads.

See [master handoff review](MASTER_HANDOFF_REVIEW.md) for source comparisons, changes and
remaining boundaries. No real staff or vendor data was used or activated.

## December 17 operations additions

The [Synotel operations review](SYNOTEL_REVIEW.md) documents the public research source,
native feature scope and boundaries. Added property discussions/task conversion, scored
quality walks, My Work and private time-off review/approval.

At code commit `634c1dbb585d99ad233d8074015b715ac060bfa7`,
[CI run 50165388547](https://github.com/neelbestwestern-creator/HotelOps/actions/runs/50165388547)
passed 143 PostgreSQL API tests with 92.68% coverage and 17 frontend unit tests.
Lint, types/build, migration consistency, generated contracts and dependency scans passed.
The local compiled Chromium suite passed all 16 scenarios. CI also passed all 80
compiled-app browser scenarios across Chromium, Firefox, WebKit and both mobile viewports.

The first full local browser run exposed insufficient contrast for populated dashboard
warning counts. The colors were corrected and all 16 scenarios passed on rerun. An earlier
CI run caught a database-dependent integer bound in the time-off output schema; the
explicit bound now generates the same contract with SQLite and PostgreSQL.

No new production capacity test was performed. All previously documented deployment,
real-service, backup/restore, independent security and staff UAT limits still apply.
# December 18 dashboard and Playbook follow-up

The prior native-calendar/library CI run 50179617680 completed successfully. The new
Playbook backend commit adds immutable bilingual course publishing/archive, individual
assignment and lesson acknowledgment APIs; its UI is not integrated yet. Local API
checks passed 156 tests with one PostgreSQL-only test skipped, 93.38% overall coverage;
the new training module has 99% coverage. The corresponding PostgreSQL backend and web
jobs in run 50398601316 passed; its browser job was still running when checked.

The dashboard redesign uses a 190 px grouped desktop navigation, a mobile section
selector, URL-backed property/page navigation and a matching rounded content frame.
The complete compiled Chromium suite passed all 20 workflows, including the added
Back/Forward/refresh and sidebar-width checks. Earlier development runs exposed duplicate
React sibling keys and a test helper racing initial navigation loading; both were fixed.
The navigation helper now waits for the workspace and expands the requested category.

The final redesign also passed all 17 frontend unit tests, lint and production build.
Four focused mobile Chromium workflows passed: grouped navigation/history, calendar,
home property reset and the GM screen/accessibility checks. The full five-configuration
CI matrix is triggered by the subsequent main-branch commits. No new production load
benchmark or deployment was performed.
# Playbook UI integration and browser follow-up

The Playbook now has bilingual authoring, course reference reading, manager assignment,
employee lesson acknowledgments, progress/status filters, archive/history and My Work
integration. Course-list payloads use summaries; lesson bodies load in the reader.
Local validation passed 157 API tests with one PostgreSQL-only skip (93.45% coverage),
17 frontend unit tests, lint, production build, the complete Playbook Chromium workflow
and three focused mobile Chromium workflows. Both local demo properties' Playbook and
My Work endpoints were verified through normal authenticated HTTP after restarting the API.

The earlier dashboard CI run 50399428198 passed backend/web and 99/100 browser scenarios;
one desktop WebKit navigation action did not reach Reminders. Its trace shows a click
during the category's expanding/collapsing layout. Navigation groups now switch visibility
immediately instead of animating height, removing the moving/clipped hit area. This is a
UI correction, not a retry or timeout increase in the test. The new CI run rechecks all
five browser configurations; the earlier run is not described as fully green.

After that correction, Playbook and GM navigation/accessibility each passed three
consecutive desktop WebKit runs (six scenarios total). All 17 frontend unit tests
and lint passed again. These focused results do not replace the pending full CI matrix.
