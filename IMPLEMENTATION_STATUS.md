# MedBook V2 implementation status

Updated: 2026-12-13. Branch: `codex/medbook-v2`; draft PR [#4](https://github.com/Lesleykaps/Medbook/pull/4). This is the authoritative progress record. Inspect it and the actual code before each development session. Keep V2 work isolated from production and legacy tables.

## Completed implementation

- Phase 0 preservation: remote tags `pre-v2-production-2026-12-13` (`01b2ab9`) and `pre-v2-main-2026-12-13` (`2be308a`) exist. V2 development uses its own branch, schema and local database. The 99-page Visual Page Guide was reviewed for legacy workflows; clinic, reception, operator and booking-dependent account creation are excluded from the independent V2 model.
- Phase 1: `db/v2/001`–`002` establish independent identities, practitioner-owned workspaces, appointments, audit, forced row security, token-hashed sessions, email challenges, restricted auth/web roles and owner-scoped writes. Shared layout, validation, database transactions and security tests are in place. Architecture remains in the existing documents; do not restart planning.
- Phase 2 local identity: direct patient and independent practitioner registration, email verification/resend, sign-in, password recovery, secure revocable HttpOnly sessions, role-aware account landing and functional desktop/mobile screens. Passwords use scrypt. Local email preview works. Production email delivery has not been configured or verified.
- Phase 3 local practitioner journey: resumable onboarding with a five-step progress view; profile, profession, specialties, booking policy, services and consultation fees, weekly hours and time-away blocks; private profile preview; versioned verification submission/status/correction history. Credential files are type and size checked, AES-GCM encrypted in private storage and quarantined until clean. The only automatic clean decision is for one exact fictional fixture hash in nonproduction. An administrator with a verification grant and time-limited TOTP step-up can access audited clean evidence, request corrections, reject or approve an application. Approval requires evidence access. Publication remains a separate owner action.
- Phase 4 local marketplace: new V2 homepage, category and specialty browsing, search/filter, practitioner cards and detail pages, responsive navigation with Sign in/Create account. The public database role is read-limited; row policies hide unapproved, unpublished, suspended and unentitled practitioners. Service queries also require an active service, hours and a complete biography. One MedBook Pro plan is US$40/month with a one-time 14-day trial from first eligible publication. No paid collection or renewal is implemented.
- Persistent local preview: `scripts/v2-local.mjs` starts isolated embedded PostgreSQL and Next.js on `127.0.0.1:3478`. It keeps data in ignored `.medbook/v2-preview`, applies incremental V2 migrations and has restricted auth/web/public logins. The preview was restored after the earlier connection refusal and remains running. `MEDBOOK_V2_BUILD_DIR=.next-build` permits a production build without stopping the preview.
- Local fictional fixtures: one patient, approved practitioner, pending practitioner, corrections practitioner and administrator. The development credentials and TOTP seed are stored only in ignored `.medbook/v2-preview/test-accounts.json`. Seed data and credential PDF never touch production.

## Verification evidence

- `npm run test:v2-foundation`: passed on disposable PostgreSQL through migration 014, including forced RLS, owner isolation, default-deny public access, password hash denial, subscription/publication restrictions, constraints and identity controls.
- `node tests/v2-http.mjs`: passed patient and practitioner registration, email verification, sign-in, recovery and sign-out, including negative flows.
- `node --import tsx tests/v2-journey.mjs`: passed registration through onboarding, quarantined upload denial, clean fictional evidence, submission, MFA denial/wrong code, correction, resubmission, audited evidence access, approval, hidden unpublished profile, trial publication, unpublish/republish, service pause and entitlement expiry.
- `node tests/v2-discovery.mjs`: passed category/specialty filtering, public profiles, pending/corrections exclusion and public-role evidence-column denial.
- `MEDBOOK_V2_BUILD_DIR=.next-build node --test tests/legacy-route-guards.test.mjs`: passed the retained legacy clinic route sign-in regression after the homepage became V2.
- Browser inspection: marketplace and onboarding at desktop and 390 px mobile. Navigation and inputs are visible and there is no horizontal overflow. The pages remain available in the local preview.
- `npm run lint`, `npm run typecheck`, `git diff --check` and `MEDBOOK_V2_BUILD_DIR=.next-build npm run build`: passed. The build used a separate output directory and the development preview stayed available.

## Architectural and security decisions

- One Next.js/TypeScript/PostgreSQL application; independent practitioner ownership and platform-wide patient identity. No V2 domain imports from the legacy clinic module.
- Public discovery requires approval, publication, non-suspension, an active entitlement and a usable listing. These conditions are enforced in the database/public role and application queries, not just the UI. Bookings have no V2 flow yet.
- Identity, practitioner writes and public reads use separate database roles/URLs. All V2 roles are separate from the legacy database. Production has no local fixture scanner bypass.
- Evidence remains quarantined in production until a real scanner integration is deployed. Admin TOTP factors are encrypted; authorization and recent MFA are checked server-side, with persisted attempt limits and review/audit history.
- The subscription trial starts once, on first eligible publication. Re-publication does not reset it. No entitlement bypass or temporary public listing path is allowed.

## Outstanding requirements and blockers

- Phase 0 production operations: confirm deployment-to-Neon mapping; configure independent encrypted production backup and test a timed restore to an isolated database; confirm tag protection/artifact retention; classify historic appointment and related rows. These block cutover, not isolated V2 development.
- Phase 2 production operations: configure and prove live email delivery and sender domain. Administrator enrollment and factor recovery need a controlled production procedure. Local identity acceptance is complete; production acceptance is open.
- Phase 3 production operations: integrate a credential malware scanner and private durable evidence store, then test real clean/quarantine/rejection paths. Until then, production submission cannot pass the clean-evidence gate. Human verification criteria and administrator operational ownership require acceptance. Service/hour removal may be needed once V2 booking exists; current edit/pause and time-away controls are functional.
- Phase 4 production operations: billing and renewal of the single plan, payment failure/expiry handling and real subscription reconciliation are not implemented. Public marketplace is locally functional, but the full production publication flow depends on scanner, administrator enrollment and billing operations.
- Subsequent phases: V2 availability-based booking, payments, patient/practitioner portals, communications, observability, accessibility and pilot acceptance. Do not merge/deploy this incomplete branch to production or modify legacy production tables.
