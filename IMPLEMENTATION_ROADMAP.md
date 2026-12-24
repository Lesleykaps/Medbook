# MedBook V2 implementation roadmap

Each phase ends with working code, tests, acceptance evidence and a commit. `IMPLEMENTATION_STATUS.md` is the only progress ledger.

0. Preserve and inspect: production commit and main recovery refs, data inventory, backup/restore evidence, reusable systems and cutover boundaries. A verified backup is required before live data changes.
1. Foundation: V2 schema and migrations in an isolated database, role boundaries, shared layout/tokens, configuration validation and transaction helpers. Verify constraints and a clean build.
2. Identity: direct patient and practitioner registration, verification, recovery, sessions, rate limits and role separation.
3. Practitioner onboarding and admin verification: resumable profile, services, availability, evidence quarantine and decisions. Demonstrate practitioner-to-admin loop.
4. Marketplace: approved public projection, search, filters, profile and publication gate.
5. Booking and patient workspace: single guest/registered engine, recovery, lifecycle, cancellation, rescheduling and concurrency.
6. Practitioner workspace: appointment, calendar, availability, services and profile operations on the shared engine.
7. Subscription: one 14-day trial and US$40 monthly entitlement with verified manual payments and expiry behavior.
8. Platform: scoped verification, account, appointment, subscription, support and audit operations.
9. Quality: negative flows, device/accessibility, performance, security review and restore rehearsal.
10. Cutover: reconcile legitimate data, retire clinic routes/code, run release checks, approve merge and verify the existing production alias.
