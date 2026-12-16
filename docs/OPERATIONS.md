# Development operations and deployment boundary

Deployment is deferred by the owner. These are development procedures and production
requirements, not evidence that hosting or recovery has been installed.

## Runtime services

Use Python 3.13, Node 24, PostgreSQL 17, Redis, Celery worker/Beat, private S3-compatible
storage and ClamAV. Environment variables are listed in `.env.example`; the application
does not automatically read that file. Never use test/benchmark settings for real staff.

Run Django from the repository root as documented in README. From `apps/api`, workers
use `celery -A config worker --loglevel=INFO`; run one scheduler with
`celery -A config beat --loglevel=INFO`. Celery's Windows support is limited; use Linux
for the actual worker environment. No workers or infrastructure have been deployed.

Beat schedules hourly reminders and Monday 07:00 purchase drafts in
America/Los_Angeles. Missing counts block purchasing. Durable job attempts/statuses and
GM retry are visible in the app; failures do not silently create supplier orders.

Evidence configuration needs `EVIDENCE_BUCKET`, optional `S3_ENDPOINT_URL`, `AWS_REGION`
and least-privilege runtime credentials, plus `CLAMD_HOST`/`CLAMD_PORT`. Keep the bucket
private, block public access, enable encryption and restrict IAM to the intended prefix.
Downloads pass membership checks. Photos are re-encoded without metadata; active PDF
content is rejected. Scanner/storage failure rejects uploads. Do not disable scanning
to make production uploads work. The browser-test scanner double exists only in its harness.

## Reference import

Keep the supplied archive read-only and outside Git. Use `inspect_reference --help`
for the audit command. `import_reference_templates SOURCE --code HIE` (or SSP) is a
dry run by default; `--apply --property UUID --actor GM_ID` creates reviewed-property
drafts. The actor argument is the GM's username. Use `--help` for translation mapping. Missing Spanish remains visibly pending
and cannot publish. Never activate reference staff without roster approval.

This owner's local workspace also contains `docs/private/reference-es.draft.json`:
64 complete Spanish draft translations covering both reference properties. It is
intentionally ignored by Git and still needs GM review. After review, pass that file
to `--translations`; importing it still creates unpublished drafts only.

## Shared computers and recovery

Use individual accounts and explicit sign-out. GMs can revoke sessions, disable access
or issue expiring temporary credentials. No public registration, default production
password, MFA or email recovery is enabled. Preserve at least one active GM per hotel.
Support administrator access is separate from hotel role membership.

## Production gates for the later hosting phase

- Private gateway, same-origin HTTPS proxy, secure cookies, TLS/HSTS, explicit hosts/CSRF
  origins, edge abuse limits, non-debug settings and secret injection.
- Separate staging/production, least-privilege DB/object credentials and restricted
  support access. Run system deployment checks with the actual configuration.
- Monitor errors, queue backlog, source freshness, storage, certificates and backup jobs.
  Review failed jobs before retry. Preserve audit/source history during correction.
- Encrypt daily off-server DB/object/config backups and keep keys separately. Restore
  to a clean isolated environment, verify counts/files/hashes and record elapsed time.
  Proposed RPO 24 hours/RTO 4 hours require owner agreement and a successful exercise.
- Define retention and deletion with the owner. Preserve legal/evidence holds; no
  destructive automated retention policy is enabled without those decisions.
- Exercise upgrade/rollback on staging, independent security review and real staff UAT.

For an incident, restrict affected access, revoke sessions/credentials as appropriate,
preserve redacted logs and evidence, restore only from verified backups, and document
scope/corrections before reopening. Never paste secrets or guest evidence into GitHub.
