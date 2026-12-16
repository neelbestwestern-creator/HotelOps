# Implementation decisions — 2026-12-14

Owner directions supersede the original local PRD/handoff where they differ.

- Initial audience: 100 staff, two properties. Design/load-test target is provisionally 100 concurrent users; it is not yet a measured capacity claim.
- Work directly on main. CI runs on every push as well as PRs.
- Individual user IDs and passwords, no MFA at the owner's direction. Email is required for accounts; email recovery and notifications are later work. Do not activate the reference roster yet.
- GM → supervisor → employee. Membership and roles are property-specific; operational department permissions will be added with each module. No assumption that every supervisor can approve every GM action.
- Owner requested free token authentication and established permission libraries. Use Simple JWT (MIT), Django groups and django-guardian (BSD) object permissions; django-axes (MIT) for login throttling. No paid auth provider or per-seat license. Infrastructure still has its own costs.
- This replaces the original browser-session authentication requirement. Browser JWTs are HttpOnly, Secure in production, SameSite=Strict cookies; CSRF is enforced on writes. Access tokens last five minutes; refresh families have an absolute eight-hour lifetime. Refresh rotates and blacklists the old token. A small server-side login-session record provides immediate logout/revocation; no tokens in local/session storage.
- Check database user state and property membership on every protected request. JWTs carry identity, not trusted role claims. Groups are scoped to a single property; guardian enforces object permissions.
- Property context is explicit in API paths and the browser URL. A global server-side current-property variable would make simultaneous tabs unsafe.
- DigitalOcean Droplets are the intended later hosting target. No resources, domain changes, costs or deployment authorized or performed in this foundation step.
- Email notifications later; no SMS integration planned now. Vendor API/export requirements will be listed before integration work.
- Reference ZIP/extraction are read-only local reference material. Do not commit them, employee lists, internal source documents, databases or secrets. The provided repository is currently public.

## Library sources

- https://github.com/jazzband/djangorestframework-simplejwt
- https://github.com/django-guardian/django-guardian
- https://github.com/jazzband/django-axes
- Supported Django LTS: https://www.djangoproject.com/download/
- Node support: https://nodejs.org/en/about/previous-releases

## Security and implementation boundaries

Account-only django-axes lockouts intentionally avoid locking all staff behind the same hotel NAT after five failures. The development proxy is not an abuse-control boundary; production requires independent edge IP throttling and a private gateway. No public deployment is included here. Bulk membership updates bypass Django signals: use individual model saves within transactions, never queryset update/bulk_create for provisioning.

Local SQLite tests are fast functional checks, not proof of PostgreSQL transaction correctness. CI runs PostgreSQL tests, including concurrent last-GM protection, plus browser acceptance and dependency checks. See VALIDATION.md for measured results. Full release security review, backup restoration, real roster approval, vendor validation and production UAT remain release gates.

## December 15 implementation decisions

- Property policy revisions store verified sources, applicability and effective dates;
  corrections retain history. No uncertain tax values are seeded and no charges are posted.
- Group/corporate and comparable-source rate fields are optional: missing observations
  remain missing. Rate suggestions remain review-only.
- Import archives fetch one run at a time and preview tables show 50 rows per page;
  report archives fetch five snapshots per page. API exports retain complete validated data.
- Browser evidence tests use an isolated scanner double. Production scanning fails closed.
- All hosting, email, SMS, paid services and real vendor connections remain deferred.
- Import previews use the MIT-licensed [MUI X Community Data Grid](https://mui.com/x/introduction/licensing/),
  not a commercial package. [Recharts](https://github.com/recharts/recharts) renders
  source-only rate comparisons, and [date-fns](https://github.com/date-fns/date-fns)
  builds complete calendar-day sequences. Both packages are MIT-licensed. Missing
  observations stay null, and comparisons never combine room types or currencies.
