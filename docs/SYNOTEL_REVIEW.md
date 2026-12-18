# Synotel operations review — December 17, 2026

**December 18 update:** signed-in desktop access now works. Pages, operational Boards,
Employees, Logs, Shift checklists, Orders (including its blank request form), Sales,
Night Porter, Card authorizations, Quality, Maintenance and Playbook were reviewed at
the levels described in [the dashboard and backend roadmap](DASHBOARD_AND_BACKEND_ROADMAP.md).
That document supersedes the earlier access limitations below. Inspection was read-only;
no private operational data or proprietary course content is copied into this repository.

The owner confirmed Synotel for Mehr Consultancy and requested relevant hotel operations
features for HotelOps. The research source was the public [official App Store listing](https://apps.apple.com/us/app/synotel/id6807909765).
The initial research did not include signed-in screens. A subsequent authorized desktop
review on December 17–18 is recorded below; internal APIs were not inspected.
HotelOps uses its own implementation and existing authentication/permissions. No paid
service, external integration, copied branding or Synotel account is required.

## Delivered workflows

| Workflow | HotelOps behavior |
| --- | --- |
| Property discussions | Property-wide operational updates and one-level reply threads, paginated at 50. Department supervisors and GMs can turn a message into one unassigned corrective task, then assign it in Work queues. Repeat conversion does not duplicate the task. |
| Quality walks | Versioned bilingual templates with section labels; pass/fail/N/A responses, existing evidence and waiver controls, and the existing supervisor/GM review flow. Each submission permanently stores its score. Failed items produce corrective work with linked evidence. An open finding is reused; a repeat failure after closure creates new work. |
| My Work | Selected-property checklist/walk assignments, tasks, rooms, chargebacks, expenses to finish and time off. Managers also see relevant review/assignment queues. Counts are complete; previews stop at 25 per group and link to the full workspace. |
| Time off | Full calendar days or hours for a single day. Employees see their own requests; supervisors see their department; GMs see the selected property. Supervisors recommend, GMs approve/decline, and no requester can approve their own request. Decisions retain actor, time and reason. In-app reminders are created. |

Existing maintenance, room readiness/OOO, purchasing, chargebacks and shift handovers
continue to provide the corresponding operational coverage.

## Using the additions

- Use **Property discussions** for non-confidential operational updates. Guest/payment
  details and confidential personnel matters belong outside this shared channel.
- Open **Quality walks → Add quality walk draft** to create the generic six-item starter
  once per property. It remains unpublished until reviewed by the GM. Customize sections,
  language, department and photo requirements, publish, then assign it. The local synthetic
  demo has this draft for both properties. Existing shift-checklist templates remain available.
- The quality score is `pass / (pass + fail)`. N/A and waived items are excluded. If all
  items are excluded, the score is unscored. A waiver excludes an item from scoring but
  does not suppress corrective work for a recorded failure. Scores are internal observations,
  not brand certification or a substitute for required professional inspections.
- Use **My Work** to reach the workspace for an item, using the displayed record ID.
- Use **Time off → Request time off**. End dates are inclusive for full-day requests.
  Hourly requests are quantities for one date, not a scheduled start/end time. Active
  overlapping dates are rejected, including hourly requests; cancel and replace to revise.
  Employees can cancel pending/reviewed requests; a GM must cancel approved time off.
  A GM's own request needs another GM's decision. If there is only one GM, use the existing
  organizational approval process rather than self-approval.

## Boundaries

Time off does not maintain accrual balances, change payroll, schedule shifts, guarantee
coverage or automatically synchronize another property. A staff member working at both
properties needs the appropriate request/coverage arrangements at each.

Discussions do not yet include attachments, mentions, reactions, push alerts or message
editing/deletion. Existing checklist/work evidence remains available for operational photos.
My Work links to existing workspaces rather than opening a specific record automatically.
The quality starter is generic and needs property-owner review; it is not a vendor checklist.

Email delivery/recovery, SMS, phone/video, PMS/vendor API connections, MFA/biometrics and
production deployment remain outside this increment, consistent with owner direction.
No live employees were activated and no external messages were sent.

## Verification and operations

API tests cover repeat requests, overlapping dates, cross-property denial, departmental
privacy, self-approval denial, GM decisions, task conversion, score immutability, findings,
photo links and starter drafts. Browser scenarios cover discussion-to-task, time-off
approval and quality-walk failure, alongside the existing workflows.

Local final API run: 142 passed, one PostgreSQL-only test skipped, 92.68% coverage.
CI run 50165388547 passed 143 PostgreSQL API tests, 17 frontend unit tests and 80 browser
scenarios across five configurations. See VALIDATION.md for the recorded run and limits.

Apply migrations 0010 and 0011 before serving the new version and restart API workers.
No new secrets or service subscriptions are required. Browser tests can use E2E_API_PORT
and E2E_WEB_PORT (for example 8001/5174) to avoid disrupting the local app at 8000/5173.
These test settings are only for synthetic test data and must never serve staff traffic.

The prior 100-user benchmark was not rerun for these new workflows. Database pagination,
property indexes and bounded previews support the intended team size, but production
capacity still depends on the eventual server and workload. Existing deployment, backup
restore, real-service validation, security review and staff UAT gates remain open.

## Screenshot-based home UX follow-up

The owner subsequently supplied a signed-in Synotel home screenshot. It shows persistent
dark navigation, a prominent entry panel, a weekly schedule and a side agenda. Live
browser inspection remained unavailable because the computer-use helper could not start.
Only this supplied screen was visually reviewed; no other signed-in workflow is claimed.

HotelOps adapts the navigation contrast, wider workspace, searchable quick-access panel,
weekly due-date preview and adjacent management review counts. The GM Overview retains
the existing operational metrics below the new panel. Employees keep My checklists as
their landing page and can open Home from navigation. The property switch remains visible;
home state and queries reset to the selected property.

The weekly panel uses authorized My Work due dates, converted to Pacific dates for timed
deadlines. It is explicitly a bounded preview, not an employee shift calendar or an
external meeting feed. The search filters workspace destinations, not records or documents.
Events, time off and discussions link to existing working screens. No AI chat, email,
Drive, sales integration or external calendar is simulated. HotelOps branding is retained.

Local follow-up verification: production build and lint passed; 17 frontend unit tests,
17 compiled Chromium workflows and two focused mobile Chromium workflows passed. The
mobile/desktop checks include navigation, property switching and the dashboard's automated
accessibility checks. The initial unit-test mock needed the new My Work response shape;
one run under concurrent browser load timed out, then the full unit suite passed without
changing its timeout. The new CI run will repeat the five-browser matrix.
