# Next implementation plan

Created: December 14, 2026. Status: planned, not implemented.

## Goal and baseline

Complete the staff-access foundation, then deliver one usable checklist workflow from
assignment through GM approval before expanding into the remaining hotel modules.

The current foundation provides JWT cookie authentication, property-scoped permissions,
bilingual sign-in/property switching and generated API contracts. Its 15 backend tests
and four interface tests passed; GitHub Actions also passed against PostgreSQL on commit
`a39555f9db88d8da473b9a5e3d14c9e145ce5572`.

Keep the owner's decisions: two properties, 100 staff, individual IDs/passwords, no MFA,
free authentication/authorization libraries, English/Spanish, and commits on main.
DigitalOcean hosting and email notifications remain later work. No paid service is
required to build these increments. Do not activate real staff without roster approval.

## 1. GM team administration — next development increment

Deliver a Team screen for the GM with search, pagination and filters for property,
department, role and account status. Show all assigned hotels for an employee while
keeping permission changes scoped to the GM's authorized properties.

Implement:

- Create one identity with user ID, name, email and preferred language; assign one or
  both hotels without duplicate logins. Normalize IDs/emails and reject duplicates.
- Separate authority level (GM, supervisor, employee) from department (front desk,
  night audit, housekeeping, maintenance, breakfast, laundry and accounting).
- Add transactional provisioning services using Django groups and guardian object
  permissions. Reuse these services for UI, imports and support commands; prevent
  bulk-write paths from bypassing permission synchronization.
- Allow the GM to change assignments, deactivate/reactivate accounts, revoke sessions
  and issue single-use temporary credentials that expire after 24 hours. Force a
  password change before operational access. Never send or log plaintext passwords.
- Restrict temporary credentials to a single reveal to the issuing authorized GM;
  subsequent recovery issues a new credential. Delivery is outside ordinary email
  until the recovery channel is implemented and verified.
- Provide a Change password screen and explicit logout. Reject expired invitations,
  repeated activation, disabled users and unauthorized role escalation.
- Add an audit viewer for provisioning, membership changes and session revocation,
  with actor, target, property and time. Audit data is read-only to staff and redacted.
- Prevent accidental removal of the last active GM for a property. Keep Django support
  administrator access distinct from hotel GM authority.

Acceptance demo: GM creates a synthetic supervisor for one hotel and an employee for
both; each changes their temporary password and sees only permitted properties/actions.
Deactivating a membership immediately removes that hotel's access, including in an
already-open tab. Deactivating the identity revokes all access. A GM cannot grant rights
to a hotel they do not manage, and supervisors/employees cannot grant privileges.

## 2. Foundation browser and capacity checks

Complete before declaring the identity foundation finished:

- Playwright workflows for sign-in, temporary-password expiry/change, logout,
  cross-tab refresh/property switching, team changes and permission revocation.
- Chromium, Firefox and WebKit checks; keyboard navigation, labels, focus, error
  messages, contrast and both languages. Keep layouts responsive despite desktop use.
- PostgreSQL tests for concurrent role changes, duplicate identities, last-GM
  protection, token rotation and transactional rollback.
- Add dependency/secret scans and explicit critical-authorization coverage gates to
  CI. Keep lint, types, migrations, contract generation, tests and builds on main pushes.
- Use synthetic load tests at 100 concurrent users as a conservative provisional
  target: sign-in bursts, property reads, team pagination and later checklist writes.
  Measure on documented hardware; count queries and test workers separately.
- Proposed targets: p95 normal API reads under 500 ms, writes under 1 second, and
  fewer than 1% unexpected errors during a 15-minute steady test. Record exclusions
  such as password hashing, report generation and deliberate permission denials.
  These are engineering acceptance targets, not a current capacity guarantee.

Acceptance: a reproducible test report states environment, workload and results;
permission isolation still holds under load. Hosting sizing follows measurements.

## 3. Versioned checklist engine and first end-to-end workflow

Start with front desk AM/PM/night audit; build shared capabilities once for subsequent
departments. Inspect the supplied reference without executing or modifying it. Import
checklist text as draft templates for review, not automatically approved brand policy.

Implement:

- Draft/published template versions by property, department, shift and weekday, with
  English/Spanish text. Published historical versions remain immutable.
- Assignments by employee and shift-start business date in America/Los_Angeles.
  Preserve Sunday-start night audit after midnight and handle DST explicitly.
- My Checklists: save progress, answer items, give N/A/exception reasons, attach
  required evidence, submit and view review status.
- Proposed review flow: employee submits → assigned supervisor reviews → GM finalizes.
  Where no supervisor is assigned, route directly to the GM. GM-only waivers and
  final approvals remain the initial default until review responsibilities are confirmed.
- Corrections/reopening create a new revision linked to the immutable submission;
  handover carries unresolved issues with a traceable resolution history.
- Use private object storage and established upload-validation/scanning libraries.
  Validate file signatures, type/size, scan status and authorization before allowing
  access. Required evidence is actual accepted uploads, not checkbox reminders.
- Guard writes with optimistic concurrency and idempotency to prevent duplicate
  submissions or one user's changes silently overwriting another's.
- GM dashboard shows real completion/exception counts and missing work explicitly;
  never infer completion from missing data or show invented operational metrics.

Acceptance demo: assign a bilingual synthetic night-audit checklist, save progress,
upload valid evidence, reject an invalid file, submit, return for correction, resubmit
and approve. Changing the template does not alter history. A second property cannot
read its answers, exports or files. Required evidence/N/A reasons block submission
unless the GM records an authorized waiver.

## 4. Sunday inventory and Monday purchase drafts

After checklist submission/review is reliable:

- Create a property-specific SKU catalog with target stock, pack size, vendor, cost
  and active status. Track sellable stock, confirmed inbound stock and discrepancies.
- Assign Sunday inventory by night-audit shift-start date; distinguish missing counts
  from zero stock. Keep nightly and Tuesday restocking separate.
- Calculate suggested units as max(0, target − sellable stock − confirmed inbound),
  rounding to case packs where configured.
- Create a Monday purchase draft for GM review and PDF/XLSX export; do not place orders.
  Include count source/version so later corrections cannot silently change an approved draft.
- Use Celery jobs with retries, deduplication and visible failures. Keep outbound email
  disabled until an approved sending channel is configured.

Acceptance: independent property counts reconcile to purchase suggestions; duplicate
requests/jobs cannot duplicate drafts. Missing counts are visible and require resolution
or GM waiver. Approved receiving updates reconcile inbound quantities.

## 5. Remaining product sequence

| Order | Deliverable | Exit condition |
| --- | --- | --- |
| 5A | Housekeeping assignments, readiness, inspections/recleans; breakfast/laundry checklists | Approved room roster; department-specific access; assignments and inspection history verified |
| 5B | Maintenance, preventive work, compliance and service recovery | Work orders reach verified closure; due items and evidence are traceable |
| 5C | Expense/receipt approvals and labor/import foundation | Source totals reconcile; corrected imports are idempotent; missing feeds are visible |
| 5D | Chargeback cases, deadlines, evidence and PDF packets | GM-approved packet with masked payment details and traceable source evidence; manual portal submission initially |
| 5E | Revenue/events/scores, vendor adapters and ownership PDF/XLSX | Authorized data, stale-input handling, correct weighted portfolio metrics and reproducible report snapshots |
| 5F | Staging, migration rehearsal and production readiness | Approved DigitalOcean design/spend, private HTTPS access, restore drill, security review, bilingual UAT and staff onboarding |

Build each slice with migrations, authorization tests, UI, audit events and a working
demo. Do not activate menu controls for functionality that is not implemented.

## Owner inputs, requested only when needed

| Needed before | Input |
| --- | --- |
| Real staff activation | Approved roster, user IDs/emails, department, role and hotel memberships |
| Checklist publication | Final checklist files, shift times, required photos and approved Spanish text |
| Review workflow rollout | Which supervisor reviews each department; whether GM final approval is needed on every submission or only exceptions |
| Evidence rollout | Retention/deletion periods and permitted evidence types |
| Housekeeping rollout | Verified room numbers/types and assignment responsibility |
| Email recovery/notifications | Approved sending account/domain and delivery mechanism; email addresses alone do not verify ownership |
| Integrations | Vendor API/export rights and credentials, requested from a concrete connector matrix later |
| Hosting/release | DigitalOcean budget/domain, backup objectives, private-access method and launch/UAT approval |

No blocking owner answer is needed to begin increment 1 with synthetic data and
conservative permissions. The existing extracted reference is sufficient for analysis;
new checklists can be added to the same local docs folder. Do not commit internal files
to the public repository.

## Commit and review approach

Use small commits on main with green CI, grouping changes around a working behavior:
membership services and tests; team APIs; team UI; temporary credentials; audit viewer;
browser/capacity checks; then checklist versions and assignments. Keep the working tree
synchronized and record verification and remaining limitations for every increment.

This plan does not authorize paid purchases, vendor writes, real employee activation
or production deployment. Dates will be estimated after the first team-management
slice and checklist review; no unsupported full-product delivery date is promised.
