# Unified HotelOps workspace

Owner direction: cover Synotel's operational workflows in one HotelOps app, excluding
email. Use a built-in calendar and document library first. Keep the two-property,
100-person team, GM/supervisor/employee model and existing free self-hosted identity stack.

Evidence now includes read-only inspection of the signed-in desktop app on December
17–18, 2026. See SYNOTEL_REVIEW.md and DASHBOARD_AND_BACKEND_ROADMAP.md for observed
workflows, remaining inspection limits, API coverage and the implementation sequence.
This is not a claim of complete feature parity or verified hidden business rules.

| Area | Current position / next work |
| --- | --- |
| Home, My Work | Implemented; home search, due-date preview, property switch and review queues |
| Pages / channels | Discussions and replies/task conversion exist; attachments, mentions and structured requests need follow-up |
| Calendar | Native shared events implemented: Day/Week/Month views, Pacific time, department editing, cancellation and bounded paginated date queries; no external calendar sync or invitations |
| Drive | Native property folders and private scanned PDF/image uploads implemented, including GM-only folders, title search, downloads and archiving; no external Drive account or Office-file editing |
| Night Porter | Observed daily/MTD/YTD PMS metrics, source drilldowns, data health and labor comparisons; existing CSV metrics need a unified UI and authorized automated feeds |
| Sales | Observed portfolio, lead pipeline, actuals, tasks, rates, reports, prospecting and contracts navigation; detailed forms/stage rules still need review |
| Card authorizations | Disputes/evidence exist; authorization workflow and payment provider are unverified. Do not collect card numbers or CVV in generic forms |
| Quality | Scored walks, photos, corrective tasks and review flow implemented |
| Maintenance | Work queues, assignment, verification and room OOO implemented; inspect extra board/asset workflows |
| Playbook / guides | Native bilingual authoring, immutable publication, scoped assignment, learner reader/acknowledgment, progress/status filters, archive/history and My Work integration implemented; quizzes/certificates/recertification remain separate |
| Search | Workspace search exists; permission-aware record/document search is a further increment |
| Time off / approvals | Implemented; payroll, accrual and staff rosters are separate requirements |
| Calls, SMS, video | Public listing mentions them; provider/service costs and account access remain unresolved |
| AI assistant | Screenshot shows an assistant; supported actions, model/hosting and operating costs are unresolved |
| Email | Excluded by owner |

Implementation order: native calendar and library; richer channels and shared records;
playbook/search; sales and authorization workflows after inspection; external services
only when their requirements and access are known. Do not present placeholders as working
features or claim a complete Synotel replica based on the Home screen.

Each increment needs property/role isolation, auditability, retry safety, accessible
English/Spanish UI, useful empty/error states, testing and a separate commit. Production
deployment, storage/scanner setup and recovery readiness remain separate work.

Calendar/library local checks: 151 API tests passed, one PostgreSQL-only test skipped,
93.12% overall coverage; 17 frontend unit tests passed. Both new workflows passed compiled
Chromium acceptance tests, including employee read-only access, upload/download and archive.
Scanner success is simulated only by the isolated browser harness; normal runtime uploads
still require the real scanner and private storage. Starter folders (Operations, Training,
GM documents) were created for both local demo properties without uploading real documents.
The complete local compiled Chromium suite also passed all 19 workflows. PostgreSQL CI
identified a streaming-response test cleanup inside a wrapping transaction; that download
test now uses real transaction behavior and consumes the response before closing it.
