# HotelOps dashboard and backend roadmap — December 18, 2026

Scope: two properties, approximately 100 individual staff accounts, GM → supervisor →
employee workflow, free self-hosted application dependencies, built-in calendar/library,
no email inbox, no deployment in this phase. Transactional email notifications remain
a separate future integration. Vendor APIs and hosting are not assumed to be free.

## Desktop review: what was actually observed

Synotel was inspected through its signed-in desktop app, read-only. No form was submitted,
no live records were changed, and no messages were sent. These notes describe product
behavior, not private staff, guest, revenue, document or conversation content.

| Workspace | Observed behavior | Further inspection needed |
| --- | --- | --- |
| Pages | Property favorites, portfolio channels, threaded replies, attachments, mentions, catch-up/activity and operational cards embedded in conversations | Channel permissions, retention, edit rules, attachment access, structured request forms |
| Boards | Collapsible category navigation (Daily, Inboxes, Sales, Accounting, Property, Maintenance, Compliance); related section tabs, search, rounded shared frame and back navigation | Full record deep-link and history behavior |
| Employees | Team, onboarding and paperwork views; directory/hiring/offboarded tabs; department grouping; training/checklist follow-up and packet indicators | Required onboarding data, approval and document visibility rules; do not replicate payroll/identity data without a requirement |
| Logs | Packages, vendors, parking, lost-and-found, passdown, wake-up calls, keys, cash drops, OOO, attendance and evacuation drills | Individual record forms and state transitions beyond packages |
| Packages | Recipient, room/department, carrier, tracking number and description; expected/waiting/released-returned states; monthly PDF | Release identity check evidence, retention and corrections |
| Shift checklists | Per-shift progress, not started/in progress/finished totals, started-by information, setup access | Exact setup recurrence/assignment rules and template differences |
| Orders | Approval/order/shipped/partial/received/on-hold/denied/cancelled stages, overdue promises, invoice follow-up, activity timeline and repeat-order entry | Full receiving/invoice exceptions and role transitions |
| Order request | Vendor, line items, needed-by date, cart URL or attachment, amount and approver note; approval → procurement → arrival summary | Organization-specific approval thresholds; HotelOps uses the owner's GM hierarchy |
| Sales | Portfolio performance, weighted pipeline, room nights, market segments and property comparison; Leads & Pipeline, Actuals, Tasks, Prospecting, Rates, Reports, Insights and Contracts tabs | Lead fields, stage transitions, actuals attribution and contract lifecycle |
| Night Porter | Property/date selection, occupancy/ADR/RevPAR/revenue, Day/MTD/YTD, source drilldowns, data-health gaps, on-books forecast and labor/budget/MPCR comparisons, CSV | Guest folio exceptions, source mappings and integration access |
| Card authorizations | Property selector; authorized, waiting, expired-unused and card-expires-before-stay categories; request action and lead-document link | Provider contract, tokenized request and webhook lifecycle; never store PAN/CVV in generic forms |
| Quality | Brand QA, self-assessment and PIP tracking; failed/at-risk/passed categories | Brand-specific scoring, improvement-project budgets and inspections |
| Maintenance | Open/attention/OOO totals; property room map, preventive work, safety checks, rounds, equipment, next-due schedule; issue and housekeeping request actions | Asset/recurrence rules, ticket form details and room-map interactions |
| Playbook | Assigned/reference course collections, lessons, progress, overdue status, continue learning, estimated time, forms, bookmarks and certificates | Quiz scoring, certificate rules, authoring/publishing, recurring recertification |

This is a substantial navigation and workflow review, not an exhaustive review of every
record, submenu or business rule. Calendar and Drive were visible in navigation; their
full Synotel workflows were not inspected. HotelOps already has native implementations.

## Dashboard/navigation increment

- Desktop sidebar is 190 px wide. Related pages live under six expandable categories,
  with one category open at a time and the active category restored on navigation.
- Small screens use a grouped MUI section selector so navigation does not consume a
  full screen before the content begins.
- Home remains directly accessible. The content frame has matching right-hand corners.
- Thin, rounded scrollbars retain native scrolling and keyboard behavior.
- Property and workspace are URL parameters. Refresh and browser Back/Forward restore
  them; unauthorized/unknown sections fall back to the user's landing page.
- Each non-home workspace has a Back to home action. Existing dialog Close and local
  thread Back actions remain separate. Individual record URLs are still future work.
- Text, date and selection forms continue to use the existing MUI controls. Native file
  inputs inside MUI upload buttons are intentional; they are not unstyled text fields.
- Removed the fixed housekeeping schedule from the linen page. It must come from a
  future property scheduling/policy API before being presented as actual staff hours.
- Home no longer reports an empty day while its API request is loading or failed.

## Existing API wiring audit

All paths below are under `/api/v1/properties/{property_id}/` unless stated otherwise.
Operational values come from API records; labels, navigation metadata, form defaults and
calendar grid dates are UI configuration. Local demo records are synthetic database
records, not production data and not frontend hard-coded operational totals.

| UI | Existing API connection | Remaining gap |
| --- | --- | --- |
| Identity/property switch/team | `/me/`, property detail, `team/`, sessions and audit | Real roster activation; email recovery later |
| Home / My Work | `dashboard/`, `my-work/` | Record deep links; truly global record search; integrated shift calendar |
| Checklists/quality | `templates/`, `checklists/`, submissions/reviews/waivers, completion report, private evidence | Brand score imports/PIP projects; recurrence expansion if required |
| Discussions/handover | `discussions/`, replies/task conversion, `handover/` | Named channels, mentions, unread state, attachments, searchable record cards |
| Calendar/time off | `calendar/`, `time-off/` and decisions | Recurrence, staffing roster, coverage/conflict checks; leave balance/payroll intentionally absent |
| Library/policies | `library/folders/`, `library/documents/`, private download/archive, `policies/` | Document versioning and acknowledgments; scanner/storage runtime setup |
| Housekeeping/maintenance | `rooms/`, `housekeeping/`, `work/`, evidence and actions | Asset register, preventive schedules, rounds, room map and vendor service history |
| Inventory/linen/orders | `inventory/`, `linen/` | Supplier directory, promised delivery, shipped/on-hold, invoice matching and richer order timeline |
| Finance/chargebacks | `expenses/`, `payments/`, `chargebacks/`, private evidence/packet | Provider-connected card authorization, actual processor delivery and reconciliation |
| Events/revenue/reports | `events/`, `metrics/`, `revenue/`, `reports/` | Sales CRM; unified Night Porter report; actual vendor feeds |
| Integrations/jobs/reminders | `integrations/`, CSV preview/confirm, `jobs/`, `notifications/` | Runtime workers/scheduler; authorized automated feed adapters; notification delivery |
| Playbook | `playbook/courses/`, course detail, archive, assignments and lesson acknowledgment APIs; staff/manager UI, bilingual authoring, status filters and My Work integration | Approved course content, quizzes/certificates, reassignment/recertification and controlled rescheduling |

The Playbook backend publishes immutable bilingual courses (up to 30 lessons), records
individual assignments/due dates and timestamped acknowledgments, and computes progress
and overdue status. GM publishing/archive, supervisor current-department scope, employee
own progress, property isolation and retry safety are tested. Archive prevents new
assignments but preserves existing training records and completion. No completion is
claimed to be professional certification. Staff and manager screens are now integrated;
the course library is shared reference content for property staff. Course lists carry
summaries and load lesson bodies only when a reader is opened.

## Prioritized implementation list

| Order | Work package | Backend and integration work | Acceptance target |
| --- | --- | --- | --- |
| 1 | Dashboard shell and navigation | Existing API wiring; URL state, empty/error states and role-aware navigation | Compact desktop/mobile layout, Back/Forward/refresh/property switch, accessible inputs and no fabricated operational data |
| 2 | Playbook | Core authoring/reader/assignment/progress/history and My Work integration delivered; follow up with revisions/bookmarks/recertification and assignment corrections as agreed | GM publishes, supervisor assigns, employee completes their own lessons, audit/progress survive reload |
| 3 | Structured operational logs | Typed schemas per log; private property-scoped records; transitions, corrections, evidence, retention and monthly export | Package receive/release, lost-found custody, keys, parking, wake-up, cash drops, attendance, drills; existing handover/OOO reused |
| 4 | Maintenance planning | Assets, room locations, recurring preventive schedules, check results and task generation; indexes and idempotent scheduler jobs | No duplicate scheduled work; due/overdue and room readiness visible; safety checks route to supervisors |
| 5 | Compliance and quality | Permit register/expiry/renewal evidence, inspections, brand result imports, PIP projects and corrective action ownership | Expiry reminders, immutable assessment history and tracked remediation |
| 6 | Sales CRM | Companies/contacts, property-scoped leads, stage history, ownership, stay dates/room nights/value, tasks, conversion/actuals and reporting | Pipeline totals reconcile with records; stage permissions and cross-property access tested |
| 7 | Procurement/vendor expansion | Vendor records, delivery promises, shipped/hold states, partial lines, receipt/invoice links and reconciliation | GM approval remains enforced; every status has actor/time; no automatic purchases |
| 8 | Team/onboarding | Role/department-specific onboarding plans, due items, document restrictions, transfer/offboard access handling | Staff only see permitted records; account disable revokes access; avoid unnecessary HR-sensitive fields |
| 9 | Channels and global search | Channels/membership, mentions/read receipts, safe attachments and permission-filtered record search; record deep links | No cross-property or restricted-document leakage; bounded pagination and query limits |
| 10 | Native calendar expansion | Recurrence, shift assignment, coverage, conflict detection, cancellations and time-off linkage | Correct Pacific/DST behavior and auditable assignment changes |
| 11 | Night Porter | Aggregate PMS/labor/forecast views, source lineage, freshness/errors and reconciliation; authorized read-only adapters | Missing/stale data stays explicit; metrics match approved source exports |
| 12 | Card authorizations | Provider-hosted/tokenized requests, expiration, signatures/provider references and authenticated webhook processing | No card-number/CVV storage; webhook replay/retry safety; sandbox verified before real use |
| 13 | Notifications | Transactional email provider, templates, queue/outbox, retries, delivery/bounce status and preferences | No duplicate messages; delivery failures visible; no email inbox module |
| 14 | Later server readiness | PostgreSQL/Redis/worker/Beat, private object storage/scanner, TLS, monitoring, backup/restore and rollback | Staging UAT, restore exercise and 100-person workload test on intended server before go-live |

Calls, SMS, video meetings and AI remain optional separate work: their actual need,
provider, data access and ongoing cost must be established. No paid account is assumed.

## Information needed from the owner

No additional data is required for the dashboard changes. For the next modules:

1. Approved training/SOP text in English and Spanish, who must take each course, and
   due/recertification rules. Blank configuration is preferable to invented hotel policy.
2. Current log/checklist templates and retention rules for packages, lost-found, keys,
   cash drops, parking, attendance and drills. Existing supplied files remain the first source.
3. Room/asset list and preventive/safety frequencies for both properties; permits and
   renewal ownership; authorized brand QA/PIP templates.
4. Sales stages, approval rules, fields and sanitized lead examples; supplier list,
   purchasing thresholds and invoice workflow.
5. Confirm each property's PMS and labor/reporting system, plus authorized read-only
   sample exports and eventual vendor API documentation/access. See VENDOR_CONNECTIONS.md.
6. Approved staff/department/property roster and onboarding checklist before activating
   real accounts. No passwords or private staff/guest records in GitHub.

These inputs gate their relevant feature packages, not the current UX work. Hosting,
recovery objectives and any paid-provider choices remain deferred as requested.
