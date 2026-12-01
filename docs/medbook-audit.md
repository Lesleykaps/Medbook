# MedBook Zimbabwe · Product and engineering audit

The [PRD v2 candidate handover](prd-v2-candidate.md) and [release checks](design/candidate-checks.md) update the findings below. The original audit describes the earlier pilot build.

The UX-0 findings below describe the audited pilot release. The Stage 3D assessment records the current local candidate, full functional and redesign matrices, recovery drill, operational owners and remaining clinic decisions. [Current Stage 3D assessment](design/release-qa.md) · [UX-1 acceptance report](design/ux1-foundations.md)

**Verdict, 29 November 2026.** MedBook has a working invitation-only, single-clinic scheduling pilot. It can keep one booking, fee, payment status and appointment reference consistent across patient, practitioner and clinic staff views. It is **not ready for a public healthcare marketplace, paid practice plans or real-patient onboarding under PRD v2**. First establish who may act for each practice and which provider data may be published. Harden the booking invariant in parallel. Then build guest discovery, patient self-service and reception around those controls.

## What this audit covers

Baseline Git commit **b70eba860fc2815f5435e34a7c717c35bdf2a9fc** on main. The pilot tag predates the public homepage change. Specification **MedBook Zimbabwe Product Requirements v2.0**, dated 29 November 2026, SHA-256 **D3242052D01D0BE347BA40E6B57B9425D24E9996E3497DC0246238D029B377C2**. All 752 lines, §§1–22, including §22.1–22.16, are in scope. The product target includes Harare/Chitungwiza, free patient discovery, paid administrative value for providers and tightly bounded identity, booking and directory services.

Source review covered the App Router, three layouts, page/handler imports, all 68 component modules, styling/branding, identity, scheduling, payment/communication workers, six ordered SQL migrations, configuration templates, CI and tests. A clean, loopback, synthetic clinic was provisioned to exercise three independently authenticated roles. Browser captures and automated tests used local data. External provider, clinic agreements, legal approval, actual patient demand, production SLOs and real-world access settings require separate evidence. The browser test made no external email, patient, merchant or production database request.

| Deliverable | Contents |
|---|---|
| [Functional and technical requirement trace](requirements-trace.md) | Requirement-by-requirement status, concrete evidence, priority, dependencies and missing capabilities for §§4–16. |
| [Route inventory](design/route-inventory.md) and [component inventory](design/component-inventory.md) | Every current page/handler/fallback/layout, normal vs local demo access, component exports/callers, interactive elements, dependencies, planned destinations. |
| [Brand and design system](design/brand-guidelines.md), [visual proposal](design/proposal/index.html) and [component contracts](design/component-catalog.md) | Original owner-reviewable identity, centralized semantic tokens, measured contrast, responsive typography, UI states and reuse. |
| [Rebrand plan](design/ui-rebrand-plan.md) and [implementation roadmap](medbook-implementation-roadmap.md) | UX-0–6, PRD phases 0–5, data migration, authorization boundaries, owner decision log, risk and rollback. |
| [Visual and accessibility evidence](design/visual-qa.md) and [release report](design/release-report.md) | 75 before screenshots, real browser results, budgets, all T01–25 and UX01–20, known limitations and launch decision. |
| [Pilot agreement discussion draft](pilot-agreement-draft.md) | Clinic roles, synthetic trial scope, diary ownership, consent/contacts and sign-off requirements for review. |

### Two reproducible defects to fix first

1. A clinic administrator opening a saved link for an appointment that no longer resolves is silently shown a different visit from the same clinic. The register falls back to its first result. A staff member could act on the wrong appointment. An explicit unavailable reference must clear the detail pane and require selection. [Browser evidence](design/evidence/checks/before-return-links.json) · [Register screenshot](design/evidence/before/25-register-bookmark-desktop.png) · [Register implementation](../components/booking/staff.tsx)
2. After a patient cancels a pay-at-clinic visit, reopening its original confirmation link calls it a “Pay at clinic test payment”. The database correctly records cancelled/void. Branch on actual payment method and visit status, and say “Cancelled. No payment is due at the clinic.” Add regression cases for all appointment/payment combinations. [Phone screenshot](design/evidence/before/24-cancelled-link-mobile.png) · [Patient implementation](../components/booking/patient.tsx)

## The product that exists

The public homepage renders a clinic photo, search and sign-in. A guest trying to see search results or a provider profile must sign in. A named patient sees their workspace’s roster, server-provided times and the agreed consultation fee. They can book and cancel. An assigned practitioner can move a confirmed appointment, block/reopen slots and publish weekly hours/days off. A clinic administrator can see the workspace’s register, payment reviews and availability. The clinic staff account lacks front-desk create/check-in and owner/branch controls.

The patient, practitioner and register read the same database appointment using an MB reference. A patient cancellation voided the clinic balance in the captured run. A doctor move uses a revision check and a transaction. The worker handles reminders, notice retries and delayed sandbox payment outcomes. Preserve these paths while extending the domain. The existing reschedule permission belongs only to the doctor. The cancel permission belongs only to the patient. [Source](../lib/booking/store.ts) · [Browser observations](design/evidence/checks/before-browser.json)

Pay at clinic is usable without online collection. EcoCash and OneMoney are implemented as configurable **test** integrations, with a loopback simulator and matched signed provider notifications. The merchant cart reported in the pilot accepts EcoCash USD. OneMoney in the disclosed merchant UI is ZWG. A simulated or separately configured OneMoney pass cannot establish support on that USD cart. Use only approved currency/method pairs. Real patient consultation funds, provider settlements and platform subscription billing are separate financial obligations and require separate records and approvals. [Payment adapter](../lib/payments/paynow.ts) · [Integration tests](../tests/paynow-integration.test.ts)

### Access model in the PRD

| Desired identity | Current state | First enforceable change |
|---|---|---|
| Guest | Partial. Public landing and access pages. | Approved, field-limited provider and available-time projection. |
| Patient | Partial. Named clinic login owns bookings. | Verified reusable identity and scoped contact, preferences, self-service move and data rights. |
| Practitioner | Partial. Own clinic calendar and appointments. | Person-to-practice/location assignment and shared practitioner overlap constraint. |
| Receptionist | Missing as separate role. Existing clinic admin can view register. | Branch-scoped assisted booking, check-in, minimum contact fields and audited actions. |
| Practice manager | Missing. | Organization-scoped staff, services, branch policies and reports. |
| Practice owner | Missing. | Ownership transfer, last-owner guard, subscription and permissions. |
| Finance officer (P1) | Missing. | Finance-only scope and minimum patient identifiers. |
| Verification officer | Missing. | Private case evidence, MFA, reasoned decisions, audit and no patient chart access. |
| Platform support | Missing. | Assigned support purpose, restricted operational metadata and redaction. |
| Platform administrator | Missing. Existing /admin belongs to a clinic. | Separate namespace, privileged MFA, named permissions and audited changes. |
| Security auditor (P1) | Missing. | Read-only redacted event access with authorization and audit of exports. |

No initial-release clinical chart, diagnosis, prescribing, emergency dispatch, native app, claims adjudication or hospital ERP is required. Telemedicine and clinical records need distinct business/legal/clinical gates. The verified directory, appointment diary, authorized clinic operations and subscription safety are the P0 product.

## Prioritized findings

Severity describes impact on the proposed launch. “Unsafe” identifies an action that would expose the system beyond an existing boundary. No intrusion or unauthorized disclosure was observed.

| ID / priority | Status and finding | Impact / remediation | Acceptance |
|---|---|---|---|
| G01 · P0 blocking | **Unsafe to open the current roster to guests.** directoryFor and slotsFor are scoped to authenticated workspace data. No verification/published projection. | Introducing a public caller here could publish unapproved clinic, schedule or profile fields. Build an allowlisted, approval/expiry-aware read model and anonymous slot-only projection. | T05, T06, T21, UX05 |
| G02 · P0 blocking | **Partial isolation, missing governance.** Three roles, one workspace association, composite keys and app-scoped reads. No branches/memberships/RLS or official privileged role/MFA. | Resolve actor/organization/branch on the server. Add least-privilege DB access, dual-layer isolation, revocation and last-owner transfer. | T02–04, T14, T20, T25 |
| G03 · P0 blocking | **Partial booking correctness.** Constraint works for published 30-minute slots. Missing interval exclusions across assignments, general operation keys and full immutable snapshots. | Varying duration, duplicate submission and travel constraints exceed current guarantee. Add concurrency tests first, repeat-safe transaction and snapshot. Earlier concurrent reschedule CI failure needs closure. | T01, T07–09, T24 |
| G04 · P0 blocking | **Missing verification and incident workflow.** No private evidence/scan, regulator review, expiry/suspension/appeal, clinic licensing review or governed publishing. | Introduce private case storage and minimal audited reviewer, rehearse effect on upcoming bookings before publishing. | T05, T06, T15, T20 |
| G05 · P0 blocking | **Missing legal/retention approvals and routine recovery.** Owner paused recurring backups. Previous synthetic restore was a point check. | Obtain qualified local sign-off, data processing and residency decisions, approved destination/key owner, retention and timed restore against objectives. | T16, T19, §19 |
| G06 · P0 high | **Partial patient and clinic UX.** No public verified discovery, contact verification, secure self-service recovery, patient move, staffed intake/check-in or doctor completion/no-show. | Build patient and reception flows as separate permissions on one appointment event history. Make branch, status, terms and actual next action explicit. | T08, T22, UX06–09 |
| G07 · P0 high | **Missing SaaS economics.** No subscription plans, billing/seat controls, reconciliation, grace safety or revenue measurement. | Validate price and seat assumptions. Deliver manual platform invoice first. Distinguish consultation balance, collected money and recurring platform revenue. | T12, T13, T23, UX11 |
| G08 · P0 high | **Partial communications and operations.** Transactional outbox works. Fixed 24 h reminder, limited preferences, unproven alerting/support. No owned MedBook sending domain on record. | Approve copy, sender/consent, failure queues, support ownership, queue-age and provider acceptance→delivery metrics. Respect pilot recipient restriction. | T10, T22, §19 |
| G09 · P0 high | **Dependency advisories open.** Four high and three moderate production dependency-tree findings at audit time. | Establish package reachability, supported updates, regression and documented mitigations. No evidence here of active exploitation. | Security review, T11, §19 |
| G10 · P0 high | **Incomplete product identity and mobile operation.** Multiple styling families, guest search wall, dense clinic controls, no public policies, owner/verification screens. | Implement tokens and real workflows across four shells. Keep systematic empty/error/offline states and durable action semantics. | UX01–06, UX12–16 |
| G11 · P0 high | **Partial performance/accessibility evidence.** Live pilot views fit sampled widths. 41 sub-44 px controls on phone hours editor. Homepage exceeds JS budget. No field or screen-reader sign-off. | Increase touch area, slim public hydration, declare low bandwidth fallback, measure real role journeys incl. zoom and assistive technology. | UX02/03/14/18 |
| G12 · P1/P2 gated | **Prototype contamination and misleading numbers.** Mock doctor roster, earnings, ratings, testimonials and charts remain in source. Fixture-only routes have local guards. | Keep synthetic assets outside the public projection and deployed surface. Remove unused templates after reference checks. Approve any metric denominator/period and image rights. | UX04, UX13, UX17 |

Four routes with illustrative figures are gated by named-role and loopback checks. There is a separate packaging concern. The seven named demo portraits are static files under the public directory, so route guards do not make those image assets private. The SQL seed checks the workspace demo flag and named pilot provisioning writes a null portrait. Move fixture imagery out of distributed public assets before broad release, retain an initials fallback, and verify the deployment asset manifest. The older unrouted footer also credits Kaps Media and points several different labels at the same destination. Confirm the operating company before publishing a replacement footer. [Static portraits](../public/doctors/) · [Demo seed](../db/002-directory.sql) · [Pilot provisioning](../lib/booking/provision.ts) · [Legacy footer](../components/layout/footer.tsx)

The two return-link defects above are P0 for the diary (wrong detail selected) and high priority for payment clarity (misleading cancellation copy). Both have local browser evidence and can be fixed with two narrow UI changes and tests before the larger scheduling migration.

## Technical architecture, environments and controls

This checkout resolves Next.js 16.4.6 App Router, React 19.3.1, TypeScript, PostgreSQL via pg, SQL migrations, queue-triggered jobs and optional Resend. Local tests use disposable embedded PostgreSQL. The supported Node engines are 22/24. The lockfile governs exact versions. Existing public, patient, clinic and legacy code mixes CSS namespaces, Tailwind, React Aria/Radix controls, Lucide, chart/motion packages. CI installs the lockfile, runs tests, lint, production build, public-home smoke and typecheck. Keep this modular monolith. [Package manifest](../package.json) · [CI](../.github/workflows/check.yml) · [Database migration runner](../scripts/migrate.mjs)

| Boundary | Current evidence | Missing verification / architectural decision |
|---|---|---|
| Identity and session | Random 32-byte tokens stored hashed with 14-day expiry. Password hashing and timing-safe verification. Expiring invite activation. 8-attempt/15-minute login guard, same-origin form and allowed patient return destinations. | Published reset/OTP abuse controls, MFA/step-up, branch revocation mid-session, per-IP abuse controls, secure cookie and headers in actual hosting. Do not replace working session model solely for visual work. [Identity](../lib/booking/identity.ts) · [Session form](../app/access/session/route.ts) |
| Tenancy and persistence | Workspace composite keys, scoped SQL parameters, DB transactions and reservation constraints. Current clinic geography, name/service details partly joined at read time. | Tenant-bound DB role/policies, shared practitioner across branches and immutable historical fields. All exported files and background workers must enforce scope. [Schema](../db/) · [Booking store](../lib/booking/store.ts) |
| Payment callbacks and work | Provider test gateway, validated signatures and independent reconciliation, queue callback and cron wake-up. Payment/review/outbox rows separate. | Explicit software bill vs clinic payment, settled currency, alert ownership and authorized receipt validity. Hosted job recovery schedule is **not a database backup**. [Vercel configuration](../vercel.json) |
| Configuration and release | Public production landing at medbookzw.vercel.app is distinct from earlier isolated free-tier staging/production DB setup. Read config templates and prior pilot evidence, without accessing live data or listing secret values. | Confirm actual production region, account rights, service contracts, storage, backup, alert and data residency in a separately authorized infrastructure review. No approval to incur costs. [Environment template](../.env.example) |
| Communications | DATABASE_URL, worker mode/CRON_SECRET, PAYNOW_MODE, USD wallet allowlist, callback origin, optional Resend sender/API key and pilot inbox are server config. Local demo requires explicit flag and loopback. | Keep sandbox and live credentials disjoint. MEDBOOK_EMAIL_MODE preview or allowlisted resend-test is suitable for rehearsal. Never select the user's separate Laver Sports sender for MedBook. Approve any real delivery. [Email restrictions](../lib/booking/email.mjs) |
| Runtime and telemetry | Browser captures use fictional data, private appointment response locally returned no-store, no public service-worker registration found. | CSP/security headers, secret rotation, encryption proofs, vendor DPAs, RUM redaction, on-call responses and recovery drills require named owners. Browser history/mobile tasks still need manual review. |

## Threat model and launch controls

| Asset and trust transition | Failure to guard against | Existing defense | Required evidence / owner |
|---|---|---|---|
| Guest directory → published provider/time | Unverified, suspended or internal-only records appear | Existing sign-in excludes guest roster | Positive public projection, expiry invalidation, registry review, no source identity leaks. Verification lead and engineering. |
| Web session → practice/branch/writes/exports | Stale or overly broad staff access | Application actor checks, workspace predicates, session revocation primitives | Membership/RLS tests and branch context on each mutation, export and cached read. Security lead. |
| Concurrent booking intents → shared diary | Duplicate overlap, changed price or reminder after retry | Transaction, fixed-slot uniqueness, revision and durable outbox | Operation ledger, time-range invariant, immutable snapshots, conflict recovery and repeated concurrency tests. Engineering. |
| Uploaded credential → reviewer → publication | Untrusted files, overbroad access or unjustified published claim | Upload feature absent | Private quarantine, validation/scanning, signed view, reviewer MFA/reason and immutable decision. Verification/security. |
| Gateway callback → financial state | Duplicate/incorrect application, unverified receipt or currency confusion | Signed test adapter, reference and amount checks, pending/exception paths | Independent subscription ledger, verified merchant currency, matching settlement, controlled overrides with audit. Finance. |
| Message/log/export/backup → external recipient | Inappropriate disclosure, unapproved vendor or unrecoverable diary | Minimal email content, pilot inbox restriction, private response cache | Approved recipients/sender, no clinical details in telemetry, backup permissions/encryption and observed restore. Clinic privacy/operations. |
| Platform support → privileged action | Unexplained staff/verification/billing override | No production platform portal | Purpose-bound access, no general impersonation, mandatory MFA, immutable events, incident escalation and review. Operator. |

The applicable regulator and checks vary by discipline. Counsel and a clinical adviser must confirm controller/processor responsibilities, lawful bases, minors, transfers, retention, advertising, registration/licensing and breach obligations in the intended pilot. Record the authority, reviewer, date and evidence reference per provider. The register and instrument are inputs to that work. [POTRAZ statutory instrument](https://www.potraz.gov.zw/wp-content/uploads/2025/02/sI-155-of-2024-Cyber-and-Data-Protection-Normal_240913_1250178.pdf) · [MDPCZ public register](https://www.mdpcz.co.zw/public_register)

## First delivery decision

Approve the identity direction in the [design sheet](design/proposal/index.html). The first engineering package is tenant membership, branch scope, privileged access and booking tests, paired with design foundations. Keep the working fictional booking as the cross-shell regression fixture. Publish provider discovery only after approval and expiry can be enforced. Paid plans follow a real invoice and verified reconciliation flow. Sections 18–21, including interviews, pilot terms, release approval and rollback, are assigned in the [implementation roadmap](medbook-implementation-roadmap.md).
