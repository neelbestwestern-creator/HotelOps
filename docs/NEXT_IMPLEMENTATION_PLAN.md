# Remaining implementation and release gates

Updated December 16, 2026. The original foundation and operational increments are
recorded in [implementation status](IMPLEMENTATION_STATUS.md). These remaining gates
must stay visible; synthetic checks do not constitute a production release.

## Development verification

- Keep PostgreSQL, contracts, lint/types/build, 90% overall/critical-code coverage,
  dependency scans, repository hygiene and browser CI green.
- The 100-user benchmark passed; environment/results are recorded in [validation](VALIDATION.md).
  Repeat on selected hosting hardware before assigning production capacity.
- Continue broadening browser regression coverage as workflows evolve; retain real
  uploads, CSV reconciliation, receiving, inspections and packet/export checks.
- Review keyboard/focus and English/Spanish wording with staff. Automated axe checks
  cover sign-in/dashboard; they are not full WCAG certification.
- Imports/reports/scanning currently run synchronously with bounded inputs. Move large
  workloads to durable Celery jobs before enabling larger datasets or bulk workloads.
  Scheduled purchase/reminder jobs already use Celery and durable job state.
- Populate the implemented effective-dated policy register with GM-verified sources,
  rates and applicability. No uncertain tax/fee values are seeded or calculated.

## Required before real data activation

- GM-approved active roster, role/department assignments and room inventory. Reference
  totals are reconciliation inputs, not authorization to activate accounts.
- Final owner checklists and approved Spanish text. Draft import is ready; missing
  translations intentionally prevent publication.
- Actual SQLite database/attachments if history is needed: none were in the supplied
  archive. Build historical ETL against its real schema with dry run/reconciliation/rollback.
- Approved evidence retention, comp set/rate bounds, report format and report access.

## Deferred by owner: services and deployment

- Authorized vendor access and sanitized samples per [connection matrix](VENDOR_CONNECTIONS.md).
  Implement adapters against actual contracts; retain manual import during outages.
- Owner-selected email provider and verified sender, then verified email recovery and
  notifications. No SMS or paid subscription is enabled.
- Approved DigitalOcean staging/production, private access, TLS and runtime secrets;
  validate PostgreSQL, Redis/Celery Beat, ClamAV and private S3 storage together.
- Staging security scan/independent review, physical Android/iPhone smoke tests and GM UAT.
- Encrypted off-server backup and clean-environment restore. Agree and measure RPO/RTO;
  proposed 24-hour/4-hour targets are not verified guarantees.
- Secure approved-GM onboarding, staff activation, launch approval, support and rollback.

No cloud resources, DNS changes, purchases or deployment have been performed.
