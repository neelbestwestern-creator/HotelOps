# Data protection implementation and remaining server work

Owner requirement: protect sensitive operational data without adding paid authentication
services. Use individual accounts on shared computers and enforce property/role access
in the API. A hidden UI control is not an authorization boundary.

| Data | Current application protection | Required before real staff use |
| --- | --- | --- |
| Passwords | Django salted password hashing; passwords are not reversibly encrypted or returned by ordinary APIs | Production secret handling, temporary-password process and operational access review |
| Sessions | Short-lived access tokens, rotating refresh tokens, HttpOnly cookies, CSRF checks, revocation and per-property authorization | Same-origin HTTPS proxy and correct production cookie/host configuration; JWT signatures are not payload encryption |
| Uploaded evidence/documents | Private S3-compatible storage requests AES-256 server-side encryption; API-authorized downloads; malware scanning; private folder access | Verify actual provider encryption, TLS, bucket isolation, credentials and scanner behavior. Local/test storage is not evidence of production encryption |
| Staff identity and learning records | Role/property-scoped API access; employees access their own assignment progress; supervisors access current department; audit events | Encrypted database volumes and encrypted off-server backups with separately protected keys; local SQLite is not claimed to be encrypted |
| Course content | GM publication, immutable lesson snapshots, plain-text rendering, property-scoped reference access | Publish approved operational content only. Courses are visible to property staff; do not include confidential HR, guest or payment data |
| Future guest/operational logs | Not yet delivered | Identify sensitive fields per log. Implement authenticated field encryption with a supported library and runtime key management where application-level encryption is warranted. Do not place keys in the database, browser bundle, logs or Git |
| Payment card information | Generic forms must not collect PAN/CVV; provider integration remains pending | Provider-hosted tokenized authorization, scoped references and verified callbacks; do not build a card vault |

Encryption does not replace authorization, audit, retention, private downloads or
incident recovery. Course acknowledgments record reading/understanding, not professional
certification. Audit events store record references and actions rather than lesson bodies
or private payloads. No automatic deletion or retention policy is enabled without the
owner's applicable retention requirements.

During the deferred server phase, verify database/object/backup encryption and key access,
test a restore, and document key rotation and recovery ownership. Any later field-key
rotation must retain decryption of existing records while new records use the active key,
and must include a tested migration/rollback procedure. Never invent custom cryptography.

No production encryption certification, deployment or backup restore is claimed by this
document. It distinguishes code/configuration already present from infrastructure that
still has to be installed and verified.
