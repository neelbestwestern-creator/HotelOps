# Foundation progress

Implemented in this first development increment:

- Django/DRF schema, migrations, company/property/user memberships and audit events.
- Free library-based JWT authentication and property-scoped group permissions.
- Protected login, refresh, logout, current-user and property APIs.
- React/MUI sign-in and property workspace, English/Spanish, light/dark modes.
- Explicit no-data state while operational checklists are being configured.
- Synthetic-only interactive bootstrap; no default password and no real staff activation.
- Generated OpenAPI and TypeScript contracts; locked dependencies; CI foundation checks.

Next foundation work: GM team provisioning UI, expiring invitations/temporary passwords,
email verification and recovery, finer department capabilities, audit browsing, browser E2E
and 100-user capacity tests. Then build versioned checklists and evidence workflows from
the supplied reference and owner checklist updates. No claim that Milestone A or the product is complete.

Legacy review: read README, RELEASE-STATUS, CHECKLISTS-0991, UNIFIED-0981 and
configuration guidance. Local config contains 82 + 57 room entries and 17 + 13 property
staff entries; these are not confirmed active identities. Preserve for reviewed migration.
Legacy test claims have not been independently certified. Old code has not been run or modified.

The original local PRD and handoff remain authoritative for functionality except for the
owner changes recorded in DECISIONS.md. Operational modules, live integrations, email,
production infrastructure, uploads and production data migration are not yet implemented.
