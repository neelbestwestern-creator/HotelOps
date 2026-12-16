# Requirement traceability

The private local PRD and handoff remain authoritative, subject to owner decisions.
This public index records implementation locations and open release dependencies.

| Requirement | Implementation | Verification / remaining boundary |
| --- | --- | --- |
| FR-01 Identity | `core` models, permissions, team/auth APIs; Team and App screens | Identity/team/security tests; browser enrollment/switch/revocation. MFA removed by owner; roster activation awaits approval. |
| FR-02 Checklist engine | `operations/checklists.py`, template/revision/evidence models; Checklists | Checklist API scenarios, scoped employee/property completion reports with exports, and browser required-photo submission. Owner text/Spanish approval pending. |
| FR-03 Front desk | Reference draft import, shift templates, handover | Read-only reference audit and draft import tests; no unreviewed template is automatically published. |
| FR-04 Night audit | Weekday/overnight assignments, photo requirements, Sunday linkage | Shift-start/DST/evidence tests; actual PMS rollover remains external and source status must be verified. |
| FR-05 Market | Inventory/count/purchase/receipt models, Celery Monday job, Inventory screen | Shelf/storage/expired/damaged counts, pack rounding, idempotency, missing counts, receiving/export tests; browser count/order/receipt. No automatic order placement. |
| FR-06 Housekeeping | Rooms/jobs/inspections, linen counts, breakfast/laundry starters | Work/dashboard tests; browser safety acknowledgement and inspected readiness. Standards/template rollout needs GM review. |
| FR-07 Work/compliance | Work queues, recurrence, notes/costs, verification and private documents | Work/attachment/security tests; actual permits and due dates require owner entry. |
| FR-08 Accounting/labor | Expense/payment workflows, manual labor/performance imports and source history | Finance/import reconciliation tests. Authorized payroll/vendor connectors deferred; no money movement. |
| FR-09 Revenue | Rate input/calendar, group/corporate rates, bounds, stale-data suppression, reviewed recommendations | Reporting/policy/import tests. Real comp feeds and approved rates need authorization; no publishing API. |
| FR-10 Events/scores | Verified event links/deduplication, STR and brand-score datasets | Event/import/reporting tests. Automated feeds require vendor rights; manual entry/CSV works. |
| FR-11 Reports | Calendar snapshots, weighted portfolio metrics, lineage/approval, PDF/XLSX | Calculation/export tests and browser downloads. Ownership's preferred format and UAT remain open. |
| FR-12 Chargebacks | Evidence requirements, private packet assembly/freeze, manual submission/outcomes | Finance/evidence/security tests and packet browser workflow. Actual processor portal remains external. |
| FR-13 Integrations | Provider registry, schemas/mappings, manual opt-in, previews/checksums/corrections, freshness | Import tests and CSV browser confirmation. Automatic adapters/schedules need real vendor contracts. |
| FR-14 Privacy/availability | Scoped cookie auth/CSRF, revocation, audit, file validation/private storage, scans and CI | Security/browser/load evidence in VALIDATION. Deployment, real storage/scanner validation, retention, backup restore, independent security review and UAT deferred. |

Property-specific tax/fee values are source-backed, effective-dated policy revisions,
not built-in legal assumptions. Missing source data is displayed as missing, never fabricated.

The supplied archive contained configuration but no historical SQLite database. Historical
ETL cannot be validated without that source. Read-only inspection reconciled configuration
counts; migration/activation requires the approved roster and actual data.

See [master handoff reconciliation](MASTER_HANDOFF_REVIEW.md) for the December 16 source comparison and follow-up changes.
