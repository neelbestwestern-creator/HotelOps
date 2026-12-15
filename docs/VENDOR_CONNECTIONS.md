# Vendor connection requirements

Automatic feeds remain blocked pending owner authorization and supported vendor contracts.
Manual CSV works now. Do not put credentials or guest/staff exports in this public repository.

| Source | Requested read-only data | Required access | Working fallback |
| --- | --- | --- | --- |
| HotelKey / AutoClerk | Room nights, revenue, approved forecast/rates | Authorized API/export, property IDs, timezone/field definitions, sanitized sample | Performance/rates CSV |
| STR / CoStar | Period MPI/ARI/RGI | License/redistribution rights, comp-set IDs, period definitions, supported API/export | STR CSV |
| IHG / Best Western | Brand and guest-experience scores | Account permission, scale/period definitions, supported API/export | Scores CSV |
| N2Pricing / authorized rate provider | Comparable rates, occupancy/pickup/pace, room/tax/cancellation basis | Approved comp set and data rights, timestamp/currency conventions, vendor documentation | Rates CSV and GM bounds |
| Inn-Flow | Worked/scheduled/forecast hours, labor cost/budget | Authorized aggregate export/API and field definitions | Property-total labor CSV |
| Canary / payment processor | Approved dispute evidence/case status | Explicit permission, PCI-safe redacted data, sandbox/API contract | Manual cases, private evidence and recorded outcomes |
| Official venues | Event dates, venue and source verification | Approved sources/reuse rights for automation | GM-entered verified HTTPS source |
| Email provider | Transactional delivery and bounce handling | Owner-selected provider, verified sender/domain, scoped credential | In-app reminders and GM-issued temporary credentials |

API availability and fees have not been verified with vendors. This is an access request
matrix, not a claim that these services offer free APIs. Libraries are free; hosting and
vendor access can have separate costs. No automated buying, payments or rate publication
is requested.

Each connection needs authorized hotels, scope, secret owner/rotation, cadence, freshness,
timezone, mapping version, rate limits, retries, deduplication, reconciliation and outage
procedures. Secrets belong in runtime secret storage, never browser settings/import history.
