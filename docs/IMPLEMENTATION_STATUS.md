# Implementation status — December 15, 2026

HotelOps has working development workflows for two properties and individual staff
accounts. Changes are committed incrementally to `main`. This is not a deployed or
owner-approved production release. See [validation](VALIDATION.md) and
[remaining work](NEXT_IMPLEMENTATION_PLAN.md).

| Area | Implemented behavior | Primary code / tests |
| --- | --- | --- |
| Identity/team | Free JWT cookie authentication, CSRF, rotation/revocation, temporary-password enrollment, language preferences, multi-property memberships, roles/departments, last-GM protection and audit viewer | `core/{views,authentication,team,permissions}.py`; identity/team/security tests |
| Checklists | Bilingual versioned templates, immutable publication, weekdays/overnight dates, required answers/reasons/photos, submission revisions, supervisor review, GM approval/waiver and handover | `operations/checklists.py`; checklist tests |
| Market inventory | Permanent SKUs, Sunday counts/corrections, pack-rounded Monday drafts, GM review, manual order reference, inbound and receiving discrepancies, PDF/XLSX | `operations/inventory.py`; inventory tests |
| Housekeeping | Room roster, checkout/stayover/cart timing, safety acknowledgement, assignment, inspection/reclean and readiness | `operations/work.py`; work tests |
| Breakfast/laundry | Bilingual starter checklist drafts, department restrictions, physical clean/soiled/damaged linen counts and par levels | `operations/{starters,dashboard}.py`; dashboard/reference tests |
| Work queues | Maintenance, compliance/service recovery, assignments, notes, costs/deadlines, recurrence, verification and attachments | `operations/work.py`; work tests |
| Finance | Receipt-backed expenses, supervisor/GM review, manual reconciliation, payment exceptions with last four digits only | `operations/finance.py`; finance tests |
| Chargebacks | Evidence requirements/deadlines, assigned preparation, GM waivers/packet freeze, merged PDF and hashes, manual submission/outcomes/recovery | `operations/chargebacks.py`; finance tests |
| Imports | Explicit manual-source opt-in, CSV preview/validation, source totals, mapping versions/checksums, correction reasons, deduplicated performance/labor/STR/scores/rates import | `operations/imports.py`; import tests |
| Revenue/events | Source-based bounded recommendations, stale/missing-data suppression, GM review, manually verified event sources/freshness | `operations/revenue.py`; reporting tests |
| Property policies | GM-recorded effective dates, numeric/text rules, verified sources, immutable corrections and read-only staff access; optional group/corporate/comparable-source rate observations | `operations/policies.py`; policy/import tests |
| Ownership reports | Calendar or labeled to-date snapshots, weighted portfolio metrics, missing data, immutable lineage, GM approval, PDF/XLSX and bounded archive pagination | `operations/reports.py`; reporting tests |
| Dashboard/jobs | Portfolio/property counts, private in-app reminders, scheduled Monday drafts, retry/dead-letter status and stale-job recovery | `operations/{dashboard,tasks}.py`; dashboard tests |
| Reference | Read-only AST inspection, configuration reconciliation, idempotent draft-template import; unresolved translations block publication | `operations/reference.py`, management commands; reference tests |

All modules have React screens. No automatic rates, supplier purchases, payments or
processor submissions occur. Vendor feeds stay visibly blocked until authorized;
manual CSV is the working fallback. Email is collected; delivery, verification and
email recovery remain deferred. Notifications currently stay inside the app.

Evidence uses authenticated access, file limits, content validation, malware scanning
and private storage. Uploads fail closed if scanning/storage is unavailable. Browser
tests use synthetic accounts, local private files and a scanner test double; they do
not certify a real ClamAV/S3 deployment.

The reference has 82 + 57 rooms and 19 distinct identities/30 memberships in configuration.
No SQLite database/history was supplied. No real staff was activated, history invented
or private source material committed. Hosting, real vendor connectivity, roster approval,
historical migration, recovery testing and staff UAT remain open.

The local ignored reference translation file contains 65 Spanish drafts for GM review;
both properties' template previews resolve all translation placeholders with that file.
