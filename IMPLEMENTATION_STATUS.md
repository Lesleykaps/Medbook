# MedBook V2 implementation status

Updated: 2026-12-13. Branch: `codex/medbook-v2`, based on `2be308a`. This is the authoritative progress record. Inspect this file and the code before each new development session.

## Completed and verified

- Phase 0 source preservation: remote tags `pre-v2-production-2026-12-13` (`01b2ab9`) and `pre-v2-main-2026-12-13` (`2be308a`) exist. V2 worktree is isolated; the original checkout's recovery drafts remain untouched.
- Production inventory from connected services: Vercel `medbook` production deployment reports `01b2ab9`; connected Neon `medbook-production` project reports one workspace, one appointment, three accounts and migration 029. Exact deployment-to-database mapping remains unverified.
- Phase 1 architecture documents establish practitioner ownership, platform-wide patient identity, one booking engine, one plan and isolated development.
- The isolated `db/v2/001-foundation.sql` schema creates core identity, practitioner, service, scheduling, verification, subscription and appointment tables without changing legacy tables. All V2 tables start with forced, default-deny row security. It is a foundation only: authenticated policies, services and UI are not implemented.

## Current phase

Phase 0 remains open at backup/restore and data mapping. Phase 1 safe work proceeds on the isolated branch; no V2 user journey is complete yet.

## Architectural decisions

- One Next.js/TypeScript/PostgreSQL application; independent practitioners are tenants, locations are descriptive.
- No legacy clinic module imports into V2 domain code. New schema and routes are built separately until cutover.
- Consultation fees are informational; MedBook Pro has one US$40 monthly plan and a 14-day trial from first eligible publication.
- Public booking requires verified practitioner, complete listing, active entitlement and no suspension.

## Verified tests

- `npm run test:v2-foundation`: 1 pass in disposable PostgreSQL; validates schema creation, forced row security, overlapping appointment exclusion, adjacent appointments and duplicate idempotency rejection.
- `npm run lint`, `npm run typecheck`, and `git diff --check`: passed for this foundation change. A V2 production build and end-to-end journeys have not yet been run. Existing V1 tests are not evidence of V2 acceptance.

## Blockers and next work

- Confirm the production Vercel database mapping; verify independent backup and timed isolated restore before any live data change. Neon restore history is six hours and is not an independent backup.
- The Git recovery tags preserve source refs but are not known to be protected by a repository ruleset. Confirm tag protection and deployment artifact retention before relying on them for cutover.
- Classify the one historical appointment and related account/payment/verification/audit rows without exposing private data in this file.
- The referenced MedBook Visual Page Guide was not present among the supplied attachments; use the existing app and source as the old-system reference until it is supplied.
- Add authenticated session policies, transaction services and configuration validation to finish Phase 1; then implement the Phase 2 identity journeys. Do not merge to `main` or promote production while required gates are open.
