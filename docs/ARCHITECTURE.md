# Application architecture

```mermaid
flowchart LR
  Browser[React / MUI staff workspace] --> API[Django / DRF API]
  API --> Auth[SimpleJWT cookies + CSRF\nDjango groups / guardian]
  API --> DB[(PostgreSQL)]
  API --> Scan[ClamAV]
  API --> Files[(Private S3 evidence)]
  Beat[Celery Beat] --> Queue[Redis]
  Queue --> Worker[Celery worker]
  Worker --> DB
  Vendor[Authorized CSV exports] --> API
```

Each membership links one identity to one company-owned property, role and department.
Every protected operation resolves current membership; tokens carry identity rather than
trusted role claims. URLs carry property context so simultaneous tabs remain independent.
JWT cookies are HttpOnly, Secure outside development, SameSite Strict and CSRF-protected.
Five-minute access tokens rotate through an eight-hour absolute refresh family. A server
login-session record supports immediate revocation. No browser token storage is used.

Operational tables link to a property. Optimistic versions detect stale edits; transaction
locks protect last-GM changes, inventory approval, evidence submission and other critical
transitions. Published templates, submitted revisions, import sources, policy revisions and
report snapshots preserve history. Idempotency keys protect replay-sensitive transactions.

CSV imports validate before confirmation and keep raw-source checksum, mappings, totals
and lineage. Source corrections produce new history; reports retain their original snapshot.
Rate recommendations are transparent and review-only. Vendor credentials/adapters are
not simulated. No second Node business backend exists.

Scheduled reminders and purchase drafts use Celery. Current bounded CSV/report/scanning
requests execute synchronously; larger bulk workflows need durable background execution
before raising limits. Import preview/archive and report lists use bounded pages.

The diagram describes application components, not deployed infrastructure. The later
hosting phase must add the private gateway, same-origin HTTPS proxy, service isolation,
secrets, monitoring, backups and verified recovery. See OPERATIONS.md.
