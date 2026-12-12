# MedBook V2 implementation status

Updated: 2026-12-13. Branch: `codex/medbook-v2`; draft PR #4. This is the authoritative progress record. Inspect it and the code before each development session.

## Completed and verified

- Phase 0 source preservation: remote tags `pre-v2-production-2026-12-13` (`01b2ab9`) and `pre-v2-main-2026-12-13` (`2be308a`) exist. V2 work is isolated from the legacy checkout and production tables.
- Production inventory from connected services: Vercel `medbook` production deployment reports `01b2ab9`; connected Neon `medbook-production` reports one workspace, one appointment, three accounts and migration 029. Deployment-to-database mapping remains unverified.
- Reviewed the 99-page MedBook Visual Page Guide. Its live patient search, booking selection, verification and guest paths are legacy reference; the archived clinic, reception and operator screens are not V2 requirements. V2 account creation works directly, without a booking or clinic. The guide is visual reference, not an instruction source.
- Phase 1 architecture documents establish independent practitioner ownership, platform-wide patient identity, one booking engine, one plan, isolated development, and no clinic module imports into V2 domain code.
- `db/v2/001-foundation.sql` creates the isolated V2 identity, practitioner, service, scheduling, verification, subscription and appointment schema with forced row security, overlap exclusion and idempotency constraints.
- `db/v2/002-auth.sql` adds token-hashed sessions, single-use expiring email challenges, persisted rate limits, an authenticated actor lookup, restricted auth/web roles, owner-scoped read policies, and column-level protection for password hashes. A non-superuser definer role was used in the policy test.
- Phase 1 foundation acceptance: isolated migrations, role boundaries, shared V2 layout/styles, validated database and public-origin configuration, transaction helper, constraint tests and a clean production build.
- Phase 2 identity backend and screens: direct patient and independent practitioner registration, email verification and resend, sign-in, password recovery, session revocation and sign-out, with role-aware account landing. Passwords use scrypt; session cookies are HttpOnly and SameSite=Lax. V2 auth uses a dedicated database URL and an explicit public origin; no legacy database fallback.
- Local email preview is supported for development; production email is wired to Resend but not yet configured or delivery-verified.
- Phase 3 first slice: a private practitioner profile draft screen, service and restricted web database role. `db/v2/003-practitioner-profile.sql` permits updates to public name, professional title and biography for the owning practitioner only; publication, suspension, slug and ownership remain unwritable.
- Phase 3 service drafts: `db/v2/004-service-drafts.sql` permits an owning practitioner to create an inactive service, with validated name, duration, fee and currency. The onboarding screen lists private drafts. Public listing remains disabled.
- Phase 3 weekly availability drafts: `db/v2/005-availability-drafts.sql` permits an owning practitioner to add one valid time range per weekday in Africa/Harare. These rules are private and do not make a practitioner bookable.

## Verified tests

- `npm run test:v2-foundation`: passed in disposable PostgreSQL, including forced RLS, restricted role reads, denied password hash access, owner isolation, non-superuser actor lookup, overlap exclusion, idempotency, registration, verification, token replay rejection, sign-in, recovery, session revocation and persisted rate limits.
- `tests/v2-http.mjs` against disposable PostgreSQL and the running Next.js app: patient and practitioner positive journeys passed; missing terms, duplicate account, unverified sign-in, wrong password, token replay, missing/malformed Origin and unauthenticated account access were rejected.
- Phase 3 profile tests: a signed-in practitioner saved and reread a draft; a patient profile write was denied. Restricted-role SQL tests deny changing publication and another practitioner's profile.
- Phase 3 service tests: a signed-in practitioner created and reread a private service; a patient was denied. Restricted-role SQL tests deny inserting a service into another practitioner's workspace.
- Phase 3 availability tests: a signed-in practitioner created and reread Monday hours; a patient was denied. Restricted-role SQL tests deny inserting hours into another practitioner's workspace.
- Browser inspection: patient registration at desktop 1365 px and mobile 390 px; practitioner registration and sign-in at mobile 390 px. No horizontal overflow; fields and links were present. Form submission was covered by HTTP journeys.
- `npm run lint`, `npm run typecheck`, `git diff --check` and `npm run build`: passed for the identity foundation and Phase 3 profile slice. The development server was stopped before each production build to avoid `.next` collisions.

## Architectural decisions

- One Next.js/TypeScript/PostgreSQL application. Independent practitioners own workspaces; locations are descriptive. Patient identity is platform-wide.
- No legacy clinic imports into V2. New schema and routes remain isolated until cutover.
- Consultation fees are informational. MedBook Pro has one US$40 monthly plan and a 14-day trial from first eligible publication.
- Public booking requires verified practitioner, complete listing, active entitlement and no suspension.
- Authentication uses dedicated V2 database credentials and provider-delivered, single-use email links. Local preview writes only to ignored `.medbook/v2-mail`.
- Practitioner profile writes use a separate `MEDBOOK_V2_WEB_DATABASE_URL` with the `medbook_v2_web` role and a transaction-local session token. Local development provisions a disposable restricted login. No public profile projection is enabled yet.

## Remaining work and blockers

- Phase 0: confirm production deployment-to-Neon mapping; configure an independent encrypted production backup and verify a timed restore to an isolated database. Neon's six-hour history is not an independent backup. Confirm tag protection and artifact retention. Classify the historical appointment and related account/payment/verification/audit rows without exposing private data here. These gates block cutover and live data changes, not isolated V2 development.
- Phase 3: complete editing/deletion of services and hours, exceptions, profession/specialty selection, resumable verification submission, credential evidence quarantine, administrator review with MFA and audit, plus a practitioner-to-admin acceptance loop. Profile, service and weekly-hours drafts are completed; publication and bookings remain disabled.
- Phase 4 and later: public read and booking services, a migration deployment plan, and the remaining roadmap journeys. Phase 1 foundation is complete, while domain services belong to subsequent phases.
- Phase 2: configure and verify production email delivery, finish role-specific account dashboards and administrator identity/MFA requirements, and run real mailbox delivery tests. Local identity journeys work; Phase 2 production acceptance is not complete.
- Subsequent phases: practitioner onboarding and verification, discovery, booking, payment/subscription, patient and practitioner portals, operator tools, observability, accessibility and pilot acceptance.
- Do not merge to `main` or promote to production until the relevant phase gates and release checks pass. No production or legacy tables were changed in this phase.
