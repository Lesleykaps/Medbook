# MedBook implementation roadmap

The [PRD v2 release candidate](prd-v2-candidate.md) records subsequent engineering work across stages 1–4, review instructions and the still-open launch and expansion decisions. The historical slices below retain their original baseline and proposed owners.

Patient registration from a published booking link is available for local review under PRD §4.3. A verified patient can book with another practice using a separate clinic record and the same login. [Walkthrough and two-clinic checks](design/patient-registration.md)

Request-to-book is available for local review. A practice can set a service to practitioner approval and choose the branch review window. The patient, practitioner, admin and reception diaries share the reference and payment status. [Request-to-book walkthrough](design/request-to-book.md)

The local candidate now covers provider acquisition and private, resumable onboarding in PRD sections 5.1, 8 and 22.9. Individual practitioners and clinic teams share the existing calendar, credential-review and plan systems. Proposed pricing, the clinic-observed rehearsal and release decisions remain with their named owners. [Provider onboarding and evidence](design/provider-onboarding.md)

The owner approved the identity for local UX-1. Package 1D now has an implemented local candidate and screenshot comparisons. The tenant, provider verification, publication and release gates retain their original owners. [UX-1 acceptance report](design/ux1-foundations.md)

The UX-2 doctor search, profile and mobile booking handoff now have a local clinic-scoped candidate. [Local review, screenshots and regression results](design/ux2-doctor-discovery.md)

Package 2B also has a local candidate for the homepage, speciality navigation, clinic pages and the guest-to-patient booking handoff. The publication tables require a current clinic decision and a matching decision for the doctor’s offering. The review uses fictional practices. Package 1C still owns credential review, source evidence and operating the approval process before any real listing is published. [UX-2 discovery walkthrough](design/ux2-home-discovery.md)

**Start with tenant permissions, publishable provider identity and booking correctness.** Introduce the approved UI foundations alongside this work. Open guest discovery only once the product can tell a published provider from a private clinic roster entry and can remove expired credentials. A patient, practitioner and receptionist should then be able to act on one appointment without gaining each other’s permissions.

Package 2C (UX-3) now has a local candidate for the named patient account, verified checkout, appointment detail, calendar download and policy-based changes. A patient, assigned doctor and clinic admin rehearsed a move and cancellation on one reference. Package 2D now builds on that transaction with clinic-scoped reception, check-in and reminder exceptions. [Patient walkthrough and evidence](design/ux3-patient-portal.md)

Package 2D has a local reception workspace for phone and walk-in appointments, scoped contact lookup, daily attendance and supervised message follow-up. Package 3A adds branch calendars, practitioner availability, staff invitations and revocation, services and audited daily exports. [Practice walkthrough](design/practice-operations.md) · [Reception walkthrough](design/reception-and-messaging.md)

Package **3B, practice subscriptions and invoicing**, provides owner enrollment, manual invoices, independent transfer reconciliation, printable receipts and plan limits. Package **3C** adds a local, MFA-protected operator workspace for verification, appointments, support, finance and audit. Package **3D (UX-6)** follows with clinic-observed usability, device and assistive technology testing, independent security review and release sign-off. [Billing walkthrough](design/practice-billing.md) · [Governance rehearsal and evidence](design/platform-governance.md)

This roadmap uses the PRD v2 phase numbers. Earlier pilot “Phase 3” wallet and “Phase 4” reminder work are baseline capabilities. These package numbers refer to the new marketplace/SaaS program. The sizing unit is a reversible release slice with named evidence. Calendar dates, clinic commitments, provider pricing and paid infrastructure have not been assumed.

## How the future platform connects

```mermaid
flowchart TD
    Review[Privileged credential review] -->|Approved public fields only| Directory[Guest directory and profile]
    Directory --> Select[Select offering and available time]
    Select -->|Verified patient| Engine[Booking transaction]
    Reception[Receptionist at active branch] -->|Authorized assisted booking| Engine
    Hours[Practitioner hours and branch exceptions] --> Engine
    Engine --> Diary[One appointment reference and revision history]
    Engine --> Outbox[Transactional notification outbox]
    Diary --> Patient[Patient's own appointments]
    Diary --> Doctor[Assigned practitioner agenda]
    Diary --> Desk[Branch reception queue]
    Diary --> ClinicPay[Consultation payment state]
    Outbox -->|Approved channel and preference| Patient
    Owner[Practice owner] --> Invoice[Practice subscription invoice]
    Invoice --> Access[Server-side entitlements and grace]
    Access --> Reception
    Review --> Audit[Restricted governance audit]
    Invoice --> Audit
```

The transaction acquires the reservation and commits its event, financial snapshot and outbox record together. Patient and staff screens authorize separate projections of the same reference. A practice invoice governs purchased capabilities. Existing appointments retain safe access through subscription expiry. Platform support sees only the redacted operational metadata needed for its case.

## Delivery slices

| Phase / slice and accountable owner | Working deliverable and schema or API delta | Acceptance, dependency and rollback |
|---|---|---|
| 0A · Engineering and design | Route/handler/component graph, baseline screenshots, operating model, fit/gap, brand assets and token proposal. No runtime schema change. | **Delivered for review.** See [release matrix](design/release-report.md). Archive baselines with commit ID. Approve identity and scope before asset replacement. |
| 0B · Product, clinic and counsel | Interview about 20 providers, identify 3–5 candidate practices, validate diary burden, support, pricing and legal constraints. Pilot terms and explicit role/data responsibilities. | Open external work. Record interview denominator, segments, willingness-to-pay and real friction. Use the [discussion draft](pilot-agreement-draft.md). Owner/counsel decide and sign. No production data required. |
| 1 preflight · Booking and frontend engineers | Correct stale register deep links so an explicit missing reference opens no other appointment. Correct the focused cancellation message for a void pay-at-clinic visit. Two local UI changes, no schema migration. | Write failing tests against the [two observed cases](design/evidence/checks/before-return-links.json) first. Check a valid ref still resolves to the same booking. Run both roles and all payment methods/states. Revert each view independently. |
| 1A · Security and database | Regression tests first. Add organizations, locations, membership permissions, cross-location practitioner identity and scoped DB policies/roles. Backfill pilot workspace/clinic and add explicit named owner separately. | T02–04/T14. Test two tenants, multiple branches, revocation during active session, last-owner transfer, worker/export scope and DB role. Dual-read legacy mapping until parity. Roll back the consuming code, keep new records. |
| 1B · Identity and operations | Verified contact, bounded recovery/resend, privileged MFA and recovery codes. Add redacted append-only audit/security events and revocation. Establish dependency remediation, incident ownership, lawful retention, backups and first recovery drill. | T14/T16/T17/T19/T20/T25. Restore rehearsal and high dependency disposition. No public admin before MFA. Keep existing clinic sessions/invites supported throughout cutover. Do not enable backups or paid services without owner decision. |
| 1C · Verification and trust | Private object quarantine/scanner, signed read, credential case + decision + expiry, facility and practitioner provenance, published provider/slot projections. Start with one discipline and clinic approved by verification lead. | T05/T06/T15/T20. Verify denied/private access, renewal/suspension and affected appointments. Roll back publication switch, keep evidence and audit records. |
| 1D · Design, UX-1 | Implement approved tokens, rights-cleared assets, typed status map, presentation formatters, accessible primitives and four permission-aware shells. Local component gallery and error/loading states. No private data changes. | UX01–04/12/13/15. Demonstrate focus, touch, dark-on-light pairs and 320 px reflow. Preserve old shell through opt-in flag. Rollback presentation alone. |
| 2A · Scheduling engine | Add immutable visit/offering/policy snapshot, appointment event and operation-key ledger. Model active time ranges with DB concurrency guard keyed by practitioner including buffer. Keep price/currency in minor units. Add explicit hold/request/confirmed/check-in/no-show/completion transitions and actor matrix. | T01/T07–09/T22/T24. Repeated concurrent moves, failure rollback, different durations/two locations, clock and policy edges. Stage shadow constraint observation/backfill before enforcement. Keep fixed 30 min path while validating. |
| 2B · Directory, UX-2 | Public approved search, facets and pagination, profile and facility pages, homepage, specialties, practice entry and accurate pricing/help/legal/SEO. Approved public data only. | T05/T06/T21, UX04/05/13/14. Suspended credentials disappear. Guest search survives deep links/back, filtering and errors. Disable public projection if safety issue, retain public landing. |
| 2C · Patient, UX-3 | Verified patient reviews service, location, mode, time, fee and terms. Submit with idempotency, retain reference. Patient can see upcoming/history, self-reschedule/cancel under policy, calendar link, preferences and data request. | T01/T07/T08/T16–18/T22/T24, UX06/07/12/15. Same persisted appointment in three independently signed-in views, visit history and payment survive change. Turn off new mode independently. Existing appointments stay readable. |
| 2D · Reception and messaging | P0 assisted booking (phone, walk-in or authorized channel), scoped patient contact/matching, creation source, actor and check-in. Configurable reminder times, versioned consent, redacted delivery/failed queue and escalation. | T03/T10/T22, UX08. Clerk edits diary and clinician sees same reference. Confirm crash/retry cannot duplicate notice, old reminder suppressed. Keep consultation provider adapters test-only. |
| 3A · Practice operations, UX-4 | Calendar/list, multi-practitioner filtered reception queue, day/week/month views, publish revision-safe availability, staff invitations/revoke, branch services/fees and policies. Scoped print/export with audit. | T03/T09/T14/T20, UX08/09/15. Check last-owner rule, branch switch, print minimization, calendar/agenda parity. Keep /doctor and /admin compatibility routes. |
| 3B · Commercial, UX-4 | Version plans/allowances. Organization subscription and seat counters, invoice/items/manual proof, verified transaction/receipt, trial, active, past due, grace, cancellation and expiry. | T12/T13/T23, UX11. Paid practice can receive a real invoice, manual settlement once, read/cancel/export after expiry. Reconcile with finance. Feature flag manual issuance. Retain historical ledger and access to visits. |
| 3C · Platform governance, UX-5 | Distinct MFA operator namespace. Verification queue, evidence viewer/decision, organizations, real health counters, billing reconciliation, complaints/support/audit with redaction. | T05/T06/T15/T20/T25, UX10/11/17. Every document view/adjustment/export authorized with an event. Roll back shell or disable action, preserve case history. |
| 3D · QA and controlled release, UX-6 | Run full matrices, device/AT/browser checks, network and pilot-volume load, independent security review and timed restore. Conduct observed patient/staff sessions and clinic sign-off. | Close §19 and UX01–20. Agree 3–5 pilots and nominate operational owners. Owner approves staging release, reviews evidence and then separately authorizes any production deployment. Use prior compatible artifact for rollback. |
| 4 · P1 growth | Prioritize observed demand: opt-in waitlist, approved WhatsApp/SMS cost controls, follow-ups, dependents only with guardian/consent rules, reviewed translations, calendar integrations, analytics, P1 SEO and supported subscription collection. | Each gets a separate feature flag, actual adapter evidence and a unit-economics/retention decision. P0 essential discoverability/metadata already ships in 2B. |
| 5 · P2 gated expansion | Clinical records, telemedicine, claims, enterprise integrations, health-data sharing and permitted marketplace monetization each need a separate business case, threat model, retention/clinical governance and regulatory/merchant approvals. | Default disabled on the server. No implicit cross-practice access, funds custody, commissions or advertising. No program release can waive a gate. |

## Schema and release safety

The next Stage 3D activity is the observed clinic session. Its dated local practice has five patient accounts and individual reception, practitioner, owner and verification cards. A technical rehearsal verified one appointment through all four diary views and a repeat check preserved the participant diaries. The smaller checkout response met the write target in two local runs. Record unaided task success, physical-device and screen-reader results, then use the §19 decisions to review clinic-volume capacity, security, operations and release approval. [Session guide](design/clinic-session.md) · [Decision and evidence](design/release-qa.md) · [Clinic worksheet](../output/pdf/clinic-release-rehearsal.pdf)

1. Record migration IDs and row counts in a disposable copy or synthetic equivalent. Establish performance/concurrency baseline and signed-in route parity.
2. Expand with nullable references, linked tables, constraints/indexes introduced safely and one-time versioned backfills. Map each existing workspace, clinician, service, appointment reference, payment and reminder without changing identity. An unknown historical policy is explicitly **unknown**. Never fabricate a past agreement.
3. Compare old/new reads on representative visits and branches. Check foreign keys, money totals by currency, slot occupancy, notice revisions, approval and role boundaries. Keep published projection allowlisted, scoped and empty by default until approved.
4. Switch one path behind a server flag and monitor booking collisions, late payment exceptions, delivery backlog, p95, auth denials and wrong-branch reports. Use redacted identifiers with restricted access. Rehearse both flag positions and rollback of presentation and backend independently.
5. Retire old writes only after reconciliation, compatible backups, owner acceptance and a tested restoration procedure. Do not delete historical records or roll back a shared production DB simply to revert a UI. Test known migration failures before requesting release.

## Architecture and product decisions

| Decision | Proposed position / evidence | Final authority and condition |
|---|---|---|
| Stack and host | Retain Next/TypeScript/PostgreSQL modular monolith, existing sessions/worker. Scope public directory, identity, practice, booking, subscriptions, notification and audit services within it. | Engineering after compatibility/security review. Separate staging/production. Any cost or region change needs owner approval. |
| Initial paying customer and specialties | Recruit both solo and multi-doctor practices in Harare/Chitungwiza for discovery. Choose the primary paying segment based on time saved, diary handoff and willingness to pay. | Owner + pilot leads after interviews. No practice or participating specialty assumed. |
| Book/request and cancellation | Local services support instant or practitioner-reviewed visits, branch review windows and snapshotted change rules. Configurable no-show grace remains open. | Clinic operations explicitly approves times, contact rules, exceptions and escalation. |
| Prices, seats and marginal costs | Test Basic USD 0, Professional 20/month, Clinic 60/month, Enterprise 150+/month and optional training 50–200. Proposed included seats: 1, 1, up to 5, contract. Define quotas, overages, taxes, cancellation/refund/proration and grandfathering. | Product + finance after interviews/paid pilot. No public unapproved price, guarantee or fabricated revenue. No safety feature paywall. |
| Payments and communication | Manual subscription invoices first, consultation pay-at-clinic. Paynow remains test-only and wallet/currency-specific. In-app and approved email only. | Finance/merchant + clinic privacy lead. No OneMoney on the reported EcoCash USD cart. Sender must belong to MedBook or approved practice. |
| Legal, clinical and hosting | Verify each regulator, licensing, lawful basis, data retention, residency/transfers, minors and clinic agreement. Clinical records remain a separately gated future decision. | Zimbabwe-qualified legal/clinical leads + owner before processing real patient data. |
| Support and recoverability | Define staffed support hours/escalation. Proposed RPO ≤24 h/RTO ≤8 h, approve storage and test routine recovery. Separate job wake-up from database backup. | Clinic and operations must accept responsibility/cost. Current recurring backups paused. |
| Identity and platform naming | Proposed Calm Clinical Modernism, original calendar mark, Plus Jakarta Sans/Inter, light-first, MedBook Pro and MedBook Admin. | Owner reviews [design proposal](design/proposal/index.html) and [brand rules](design/brand-guidelines.md) before replacements. Independently approve launch copy, images and releases. |

## Clinic research and rehearsal

Invite about 20 providers through a clinic-approved channel, sampling solo practitioners, receptionists and multi-doctor managers. Record segment, current diary, appointment volume range, how conflicts/no-shows are handled, time spent double-entering a booking, willingness to pay and preferred support. No clinical histories are needed. Name 3–5 consenting pilot practices only after contact and agreement. No interviews, new agreements or paid conversions were performed by this audit.

For redesigned workflows observe at least five representative patients and three practice staff without developer coaching. Add an authorized verification reviewer. Measure task success, time, recovery and barriers using fictional bookings. Aim for at least 80% unaided task completion and zero unresolved critical blockers. Compare medians to the baseline instead of promising a time saving. Record outcome and named owner for each issue. Earlier passage of a three-account rehearsal cannot establish readiness for the new roles or public release.
