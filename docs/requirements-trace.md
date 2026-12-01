# Product and technical gap register

Use the [PRD v2 candidate handover](prd-v2-candidate.md) and [candidate checks](design/candidate-checks.md) together with this dated audit baseline.

## Current provider onboarding evidence

| PRD reference | Local candidate | Outstanding acceptance |
| --- | --- | --- |
| `5.1 and `22.9 · signup and setup | Email-verified owner signup, individual and clinic paths, staff invitations, saved progress, private profile preview and credential decisions share the practice database. | Clinic participants rehearse the flow with their roles. Operations approves registry checks, staffing, sender and live evidence handling. |
| `8.1 and `22.9 · acquisition and pricing | The public Pro overview and price comparison read the plan catalogue. Basic is the default, and the owner can explicitly choose the configured 14-day Clinic trial. | Finance validates prices, paid capacity, taxes, messaging allowances and commercial terms. |
| T05 and UX01 · publication and routes | New practices require both current approvals and a matching published snapshot before offering a slot. | Separate staging and production decisions remain open. |

[Provider onboarding implementation and checks](design/provider-onboarding.md) · [Current release matrix](design/release-qa.md)

## Original audit findings

PRD version 2.0, 29 November 2026. The line numbers refer to the supplied Markdown. Each row inherits the priority, dependency and linked evidence directly above it. “Implemented” applies to the described pilot scope. “Gated” identifies a deliberate product restriction. Deferred P1 features still need a business case and tests. “Unsafe” in the [audit](medbook-audit.md) identifies a proposed rollout that would cross an unimplemented control, not an observed breach. For acceptance evidence also use the [T01–T25 and UX01–UX20 matrix](design/release-report.md).

### 4.1 · Public discovery

Priority **P0**. Dependency and owner package **UX-2 · publication projection and reviewed content**. Evidence [home](../app/page.tsx), [directory](../app/doctors/page.tsx), [filters](../lib/booking/search.ts).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 54 · Public homepage and scope | Partial | Public responsive hero/search and Sign in exist. Verification, scope and service limits need approved copy. |
| 55 · Care categories, clinic, location and entry points | Partial | Specialty shortcuts exist. Clinic/location indexes, provider sales entry and signed-out results are missing. |
| 56 · Search by provider, specialty and location | Partial | Authenticated search indexes name, discipline, clinic and city. No approved public index or suburb field. |
| 57 · Evidence-backed filters | Partial | City and specialty work. No verified medical-aid, price-band, availability, mode or language filters. |
| 58 · Ranking and sort disclosure | Partial | Fee and soonest sorting work on private roster. Document ranking and deterministic tie-breaks on public index. |
| 59 · Paging, URL state and honest no-results | Partial | URL filters and honest empty/reset work. In-memory full roster lacks bounded pagination and loading boundary. |
| 60 · Taxonomy and public policy pages | Missing | No routed specialty/city pages or reviewed legal, contact, FAQ, complaint or accessibility center. |
| 61 · Locally reviewed emergency notice | Missing | No reviewed emergency notice in public footer. Do not invent a Zimbabwe contact number. |
| 62 · Reviewed educational material | Gated | P1 educational content needs a qualified editor. No diagnostic experience is in scope. |
| 63 · Public SEO and private indexing | Partial | Root and some page titles exist. Published-only canonical metadata, sitemap, schemas and private indexing policy are absent. |

### 4.2 · Profiles

Priority **P0**. Dependency and owner package **UX-2 · verified publication and facility declarations**. Evidence [profile](<../app/doctors/[slug]/page.tsx>), [directory schema](../db/002-directory.sql).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 66 · Approved provider identity and service information | Partial | Roster identity, discipline, location, languages and visit fees render. Credential provenance and approved affiliations missing. |
| 67 · Separate verification, completeness and availability | Missing | No regulator decision, completeness record and dated availability freshness presented separately. |
| 68 · Dated location declarations and facilities | Partial | Current service fee exists. Per-location policy, accessibility and dated provider-declared medical aid absent. |
| 69 · Instant versus request mode | Partial | Current flow instant-confirms pay at clinic. No practice booking-mode policy or approved response windows. |
| 70 · Permitted directions and contact | Missing | No generally available public facility directions/contact workflow with publication permission. |
| 71 · Shareable profile and moderated updates | Partial | Private deep link exists. Public profile projection, edit-review-publish history missing. |
| 72 · Reviews, badges and promotional claims | Gated | P1 reviews and rankings need professional review. Legacy fabricated reviews exist in unrouted code. Quarantine fixtures. |

### 4.3 · Patient identity

Priority **P0**. Dependency and owner package **UX-1/3 · verified identities, consent and scope**. Evidence [identity](../lib/booking/identity.ts), [access](../app/access/session/route.ts), [visits](../app/appointments/page.tsx).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 75 · Verified contact and secure recovery | Partial | Named invitations and credential protection work. Public verified registration, OTP and self-service recovery are absent. |
| 76 · Minimum identity and contact fields | Partial | Pilot roster uses minimal account/contact fields. Document purpose, field ownership and retention before adding DOB. |
| 77 · Profile, preferences and consent history | Missing | No patient profile, language/channel preferences or versioned consent history. Checkout email opt-in is narrower. |
| 78 · Discover first and verify before confirmation | Partial | Landing page public, directory guarded. Named invitation is not a verified public patient onboarding journey. |
| 79 · Upcoming, history, statuses and receipts | Partial | Real appointment history and balances exist. Distinct account overview/details and qualifying receipts incomplete. |
| 80 · Data access, correction, export and erasure | Missing | No request intake, verified identity check, assigned handling, retention decision or export/deletion tracking. |
| 81 · Authorized guardian and dependent access | Gated | P1 guardian relationship, legal authority, revocation and audit required before exposing dependents. |

### 4.4 · Patient booking

Priority **P0**. Dependency and owner package **UX-3 · authoritative engine and policy**. Evidence [patient flow](../components/booking/patient.tsx), [store](../lib/booking/store.ts), [booking tests](../tests/booking.test.ts).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 84 · Provider, service, facility, fee, duration and terms | Partial | Clinician, service, date, time, duration and fee exist. Facility/mode choice and cancellation terms need contracts. |
| 85 · Optional restricted visit reason | Implemented | Pilot does not require a clinical reason or history. Keep the optional field absent unless an approved purpose and restricted access exist. |
| 86 · Authoritative schedule and booking mode | Partial | Persisted slots drive instant bookings and wallet holds. Manual approval and request expiry are missing. |
| 87 · Expiring holds and atomic reservation | Partial | Slot identity locking and expiring wallet holds exist. Variable intervals and cross-facility collision invariant missing. |
| 88 · Reference, confirmation and private calendar link | Partial | Unique MB reference and transactional notices exist. No live privacy-minimized calendar download or link. |
| 89 · Policy-aware move, cancellation and no-show | Partial | Patient can cancel a future visit and doctor can move it. No patient self-reschedule, staff cancellation policy, no-show or full history. |
| 90 · Opt-in waitlist and one acceptance | Gated | P1 waitlist needs consent, expiring offer and single winner. No enrollment or worker. |
| 91 · Reception-assisted, repeat and follow-up booking | Missing | P0 assisted booking absent. P1 repeat/follow-up and preparation instructions deferred. |
| 92 · Truthful pending, conflict and failure states | Partial | Wallet/confirmed labels differ and errors surface. Request state, idempotent recovery and alternatives need UI and server proof. |

### 5.1 · Provider onboarding

Priority **P0**. Dependency and owner package **UX-4/5 · private evidence, scoped operator and legal criteria**. Evidence [CLI provisioning](../lib/booking/provision.ts), [roster](../scripts/provision-pilot.ts).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 97 · Resumable provider and organization signup | Missing | Operator CLI provisions named invitees. No individual/business self-onboarding or resumable checklist. |
| 98 · Regulator, registration, scope and license collection | Missing | Roster data has no regulator, registration, evidence provenance, scope or licensing-review model. |
| 99 · Private upload, quarantine and scoped access | Missing | No private credential store, file validation, quarantine/scanning or expiring reviewer access. |
| 100 · Credential review lifecycle | Missing | No draft/submitted/review/needs-information/approved/rejected/suspended/expired case machine. |
| 101 · Human registry check, reviewer and renewal | Missing | No registry-check date, source, assigned reviewer, decision reason or renewal schedule. |
| 102 · Owner membership and facility licensing checks | Missing | No owner membership approval, location license evidence or last-owner transfer. |
| 103 · Private setup versus approved public listing | Partial | Guests currently see no roster. Private sandbox roster exists. A governed public publication predicate is missing. |
| 104 · Expiry, suspension, appeal and continuity of care | Missing | No re-verification, suspend/reinstate, appeal or affected-upcoming-appointment recovery workflow. |

### 5.2 · Practitioner

Priority **P0**. Dependency and owner package **UX-4 · branch memberships and booking events**. Evidence [schedule](../components/booking/staff.tsx), [editor](../components/booking/availability-editor.tsx), [calendars](../db/006-clinic-availability.sql).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 107 · Today, pending and operational alerts | Partial | Day agenda, actual open slots, booking count and linked detail exist. Pending queue and operational alert ownership absent. |
| 108 · Day, week, month and mobile agenda | Partial | Clinician day/list exists. Week/month views, branch context and accessible calendar alternatives incomplete. |
| 109 · Reasoned attendance, approval and change actions | Partial | Doctor can move a confirmed assigned visit. Staff cancellation, request decisions, check-in, completion, no-show and append-only reasons missing. |
| 110 · Search assigned visits and authorized contacts | Partial | Reference/date selection works. Assigned contacts and location/service/status search incomplete. |
| 111 · Shift rules, exceptions, buffers, lead and horizon | Partial | Weekly split shifts, date closures, revision conflict and rolling publication exist. Per-service horizon, lead/buffer, exceptional hours missing. |
| 112 · Location-specific service, fee and modality | Partial | Directory links service, clinician, fee and clinic. No scoped location-by-service editor or approved virtual mode. |
| 113 · Cross-site exclusion and travel time | Missing | No shared practitioner identity across tenants or database interval constraint covering travel and overlapping lengths. |
| 114 · Booking link, QR and external calendars | Gated | P1 safe QR/booking links and external calendar feeds require privacy scope, revocation and provider approval. |

### 5.3 · Reception and clinic

Priority **P0**. Dependency and owner package **UX-4 · receptionist role, branch, contact and source records**. Evidence [clinic register](../app/admin/appointments/page.tsx), [staff controls](../components/booking/staff.tsx), [identity roles](../lib/booking/types.ts).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 117 · Branch-scoped multi-practitioner calendar | Partial | Workspace register spans roster and filters existing visits. Separate branch-scoped receptionist and calendar missing. |
| 118 · Phone, WhatsApp and walk-in booking source | Missing | No staff intake for call/WhatsApp/walk-in or saved booking source and creating receptionist. |
| 119 · Minimal contact creation and reviewed merge | Missing | No minimal front-desk patient registration, duplicate review and audited manual merge. |
| 120 · Check-in, waiting, late and complete | Missing | No daily waiting/late/check-in/completion queue. Existing register is a list of booked visits. |
| 121 · Audited practitioner reassignment and notice | Missing | No audited authorized reassignment with patient notification and revision history. |
| 122 · Staff, branch, policy and service administration | Partial | CLI invitations and admin hours exist. No appropriate staff administration UI, booking policies or service catalog editing. |
| 123 · Scoped minimal diary export | Missing | No authorized minimal daily print/export action and event for download. |
| 124 · Reminder templates and operational reports | Gated | P1 template administration and real operational reports deferred. Demo charts are not clinic evidence. |

### 5.4–5.5 · Practice data and finance

Priority **P0 unless specified**. Dependency and owner package **UX-4 · authorized relationships, finance definitions**. Evidence [scoped reads](../lib/booking/store.ts), [payment state](../lib/payments/service.ts), [schema](../db/001-booking.sql).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 127 · Care-linked patient administration | Partial | Care-linked pilot reads only. No cross-practice contact directory or purpose-scoped receptionist model. |
| 129 · Clinical records and controlled sharing | Gated | P2 clinical records, notes, history, sharing, amendments and emergency access require independent clinical/legal design. Keep disabled. |
| 132 · Consultation price and cash status | Partial | Server fee, pay-at-clinic due/void and consultation sandbox records exist. Manual cash collection and separate subscription ledger need scope. |
| 133 · Practice invoices, adjustments and fiscal records | Gated | P1 practice invoices, partials, audited adjustments and fiscal status require tax review. |
| 134 · Operational metrics and denominators | Gated | P1 denominators, attendance/no-show events, occupancy and reporting definitions are missing. |
| 135 · Invoiced, collected, refunded and outstanding | Gated | P1 revenue needs actual ledger, date range and separate invoiced/collected/refunded/due amounts. Demo earnings cannot support a claim. |
| 136 · Medical aid claims and remittance | Gated | P2 aid claim/remittance and coverage rules require payer agreements and vetted formats. |

### 6 · Scheduling invariants

Priority **P0**. Dependency and owner package **Engine before UX-3/4 · normalized associations and durable events**. Evidence [schema](../db/001-booking.sql), [store](../lib/booking/store.ts), [calendar](../db/006-clinic-availability.sql), [types](../lib/booking/types.ts).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 141 · Zoned instants and local recurring rules | Implemented | Local weekly rules and zoned timestamps project to Africa/Harare. Re-test past midnight and date boundaries on each migration. |
| 142 · Authoritative availability with buffers | Partial | Weekly shifts, closures, booked/held and blocked slots work. Lacks independent room/provider/service buffers and exceptions. |
| 143 · Server-derived price, duration and scope | Partial | Store checks actor and server price/slot. Future multi-location duration/policy must also resolve on server. |
| 144 · Prevent overlapping intervals in the database | Partial | Unique reserved slot prevents a second fixed slot claim. No shared exclusion on overlapping appointment time ranges. |
| 145 · Immutable agreement and location snapshots | Partial | Amount/currency retained. Name/location/service duration and policy need visit-time versioned snapshots. |
| 146 · Operation keys for retry-safe changes | Missing | No general per-actor create/move/cancel operation key with durable result and safe replay. |
| 147 · Atomic move and original booking protection | Partial | Move uses transaction. Existing race test passed locally, earlier CI intermittent. Close retry race before certifying. |
| 148 · Distinct visit, payment and delivery transitions | Partial | Appointment, payment and notice status separated. Only confirmed, awaiting_payment, expired and cancelled appointment states. |
| 167 · Full state machine and immutable revisions | Missing | No full held/request/check-in/complete/no-show transition graph or append-only correction, practice expiry and no-show grace. |

### 7 · Communication

Priority **P0 unless specified**. Dependency and owner package **UX-3/4/5 · consent, reviewed templates, worker monitoring**. Evidence [lifecycle migration](../db/004-appointment-lifecycle.sql), [worker](../scripts/booking-worker.mjs), [email rules](../lib/booking/email.mjs).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 171 · Appointment and account communications | Partial | Booking confirmation/change/cancel and reminders exist. Verification/account templates and production sender acceptance outstanding. |
| 172 · Reminder timing and consent | Partial | Current reminder timing and checkout opt-in are limited. No practice timing editor or patient preference history. |
| 173 · SMS and WhatsApp Business | Gated | P1 SMS/WhatsApp require contracted provider, approved templates, consent and cost limits. |
| 174 · Durable outbox, retry, deduplication and visibility | Partial | Durable notices, provider key, retries/backoff and failed/suppressed states exist. Dedicated ops failure queue, alerts and playbook missing. |
| 175 · Safe subjects, content and private detail links | Partial | Booking templates exclude diagnosis and reason fields. Verify all subject/body/deep-link variants and privacy approval for real delivery. |
| 176 · Reception communications and linked support | Gated | P1 appointment-linked reception inbox/support needs scoped threads, triage and retention. |
| 177 · Private clinical messaging and attachments | Gated | P2 secure clinical messaging needs separate oversight, attachments, retention and escalation. |
| 178 · Operational versus marketing consent | Partial | No ad platform seen in reachable code. Missing explicit communications preference/marketing consent separation and vendor review. |

### 8 · Subscriptions and pricing

Priority **P0**. Dependency and owner package **UX-4/5 · validate plans and manual collection policy**. Evidence [existing schema](../db/), [consultation-only types](../lib/booking/types.ts).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 194 · Proposed plan matrix, safety, allowances and setup charges | Unverified | Basic free, Professional USD 20, Clinic USD 60, Enterprise USD 150+ and setup USD 50–200 are research hypotheses. Verify all eight entitlement rows, quotas, seats and service costs. |
| 197 · Versioned plans, prices and quotas | Missing | No versioned plan/price/entitlement tables, quotas or grandfathering. |
| 198 · Organization subscription, seats and authorization | Missing | No organization subscription, seat counter or server entitlement evaluation. |
| 199 · Trial, active, arrears, grace and expiry | Missing | No trial/active/past-due/grace/cancelled/expired/suspended subscription state. |
| 200 · Plan changes, renewal, proration and refunds | Missing | No plan change, renewal, proration/refund policy, cancellation or invoice history. |
| 201 · Manual invoice and verified payment | Missing | No manual platform invoice/verified settlement record. Start here before promising automated renewals. |
| 202 · Safety and data access after expiry | Missing | No expiry/grace/read-only matrix preserving cancellations, existing visit access and export. |
| 203 · Audited overrides, discounts and receipts | Missing | No audited plan overrides/discounts, platform receipts or customer payment references. |
| 204 · Seats, usage warnings and extra charges | Missing | No messaging/seat/branch counters, warnings or opt-in extra charges. |
| 205 · Recurring revenue and retention measures | Missing | No recurring revenue, churn, ARPA, conversion or collection metrics sourced from platform contracts. |
| 208 · Commission, sponsorship and health-data monetization | Gated | P2 sponsorship, commissions, fee-sharing, corporate/aid partnerships or consultation facilitation require explicit approval. No paid ranking or sale of patient data. |

### 9 · Payment architecture

Priority **P0 manual, P1 collection, P2 consultation**. Dependency and owner package **UX-4/5 · independent platform invoices and merchant approval**. Evidence [gateway](../lib/payments/paynow.ts), [adapter](../lib/payments/service.ts), [Paynow tests](../tests/paynow-integration.test.ts).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 213 · Manual collection for platform invoices | Missing | MVP platform invoices + manual bank/mobile money reconciliation absent. Existing patient pay-at-clinic is a different obligation. |
| 214 · Supported subscription payment integration | Gated | P1 verified subscription merchant/currency/settlements/fees and delivery capabilities pending. |
| 215 · Server intent and independent confirmation | Partial | Consultation sandbox signs server requests and confirms gateway status. No subscription checkout intent. |
| 216 · Transaction IDs, matching, replay and settlement | Partial | Test attempts record IDs/amounts. Signed status, review and replay handling tested. Invoice currency/settlement reconciliation missing. |
| 217 · Sensitive payment credentials and redirect handling | Partial | Sandbox does not take card details or PIN and no redirect-only payment trust. Verify key controls/rotation operationally. |
| 218 · Disputes, refunds, expiry and verified receipts | Partial | Several consultation payment states exist. Subscription disputes, refunds, expiry, fiscal receipts and reconciliation absent. |
| 221 · Consultation collection and merchant responsibilities | Gated | P2 consultation funds/fees need approved merchant, refund, dispute and settlement model. Pay-at-clinic baseline remains available. |

### 10 · Platform governance

Priority **P0 unless specified**. Dependency and owner package **UX-5 · privileged identities, audit and scoped projections**. Evidence [clinic layout](../app/admin/layout.tsx), [role enum](../lib/booking/types.ts), [schema](../db/).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 225 · Distinct privileged portal, MFA and session control | Missing | No separate platform portal, privileged MFA or privileged session-management model. |
| 226 · Real operations totals and service health | Missing | No trusted cross-practice operational totals/backlog/health dashboard. Loopback analytics is illustrative. |
| 227 · Credential review, suspension and expiry | Missing | No provider review, suspend, expiry notification or reinstatement actions. |
| 228 · Redacted organization and account support | Missing | No organization or platform support tools with purpose-bound redacted views. |
| 229 · Billing reconciliation and audited changes | Missing | No scoped reconciliation/adjustment queue for platform invoices. |
| 230 · Controlled public content and publishing | Missing | No governed taxonomy, FAQ, location and content staging/publishing history. |
| 231 · Incident, software and clinical complaint triage | Missing | No intake, assignment, urgency or split escalation for clinical complaints and software incidents. |
| 232 · Access monitoring, alerts and revocation | Partial | Failed-login threshold and revocation primitives exist. No platform security audit/monitoring UI or alerting evidence. |
| 233 · Moderation, cohorts, campaigns and templates | Gated | P1 reviews, campaigns, cohort/flag reporting and configurable notices deferred. |
| 234 · Customer success with minimized identifiers | Gated | P1 customer success needs aggregate activation/utilization/delivery/renewal events. |
| 235 · Purpose-bound and auditable support access | Partial | Named live roles cannot switch to other users. Existing loopback switch must remain isolated. No authority to introduce unrestricted impersonation. |

### 11 · Security, privacy and trust

Priority **P0**. Dependency and owner package **Phase 1/UX-5/6 · clinic, legal and operational ownership**. Evidence [identity](../lib/booking/identity.ts), [sessions](../lib/booking/session.ts), [migrations](../db/), [release gates](design/release-report.md).

| PRD line / requirement | Status | Finding and outstanding work |
|---|---|---|
| 240 · Zimbabwean legal and clinical sign-off | Unverified | Zimbabwe legal/clinical sign-off, obligations, controller/processor roles, contracts, lawful basis, transfers, minors and professional rules require qualified review. |
| 243 · Identity, session, rate limits and MFA | Partial | Hashed session tokens, expiry/revocation, credentials, same-origin POST and login cooldown exist. Verified self-service identities, recovery and privileged MFA incomplete. |
| 244 · Server RBAC, DB isolation and scoped exports | Partial | Application filters and composite keys protect pilot scopes. No RLS policies, branch enrollment or proof for future exports. Validate database-boundary denial. |
| 245 · Transport/storage encryption, credentials and environments | Unverified | Separate staging/production previously provisioned. Verify encryption, privilege, credential rotation, backup keys, vendors and residency operationally. No secrets inspected. |
| 246 · Validation, request security and dependency hygiene | Partial | Validation, same-origin forms and safe relative return present. Dependency advisories, headers and rate-limit coverage require review. |
| 247 · Private files and signed access | Missing | No access-scoped credential storage, signed viewer, type/size scanning or safe download disposition. |
| 248 · Tamper-evident governance and financial audit | Missing | No complete tamper-evident actor/tenant/target/action/reason/outcome event log for access, finance or exports. |
| 249 · Retention, holds, minimization and rights | Missing | No lifecycle/retention jobs, legal holds, consent versioning or verified data-rights workflow. |
| 250 · Backup, recovery and breach response | Partial | Prior isolated fictional restore was reported. Recurring backups paused by owner. No measured recurring recovery, incident duty or breach escalation acceptance. |
| 251 · Synthetic-only nonproduction and QA evidence | Partial | This audit uses only generated clinic accounts. Legacy portraits/fixtures in tracked assets. Production segregation and all subprocessor log settings need evidence. |
| 252 · Vendor due diligence, region and processors | Unverified | Vendor contracts, regional transfers, retention, subprocessor list and incident contacts need clinic/vendor review. |
| 253 · Independent security review and disposition | Unverified | Automated checks and dependency scan exist. Independent authorized security review and critical/high dispositions remain release gates. |
| 256 · Verified identity, fee source and freshness | Partial | Fee and provider fields exist. Verification scope, evidence date, approved claims and updated-by/date absent. |
| 257 · Versioned agreements and lawful basis | Missing | No versioned policy record, acceptance event, withdrawal or lawful-basis record. |
| 258 · Listing reports, abuse and complaints | Missing | No listing report, complaint case, abuse workflow or approved moderation policy. |
| 259 · Accessible care without outcome guarantees | Partial | Semantic controls and some focus flows work. Automated failures and manual AT gaps recorded in visual QA. No universal accessibility claim. |
| 260 · Reviewed public policies and contact routes | Missing | No routed reviewed privacy, acceptable use, provider, verification, cancellation/refund, terms and support policies. |

## §8.1 · Proposed entitlements to validate

All rows are **missing in software and unvalidated commercially**. Sample offerings below describe the target trial matrix. The owner and finance lead must agree exact limits after provider interviews. Prices, booking caps and support levels must be versioned and readable by the customer before onboarding. Patient discovery is free and safety-critical access must survive billing issues.

| Entitlement | Basic · USD 0 | Professional · USD 20/month | Clinic · USD 60/month | Enterprise · USD 150+/month | Evidence required |
|---|---|---|---|---|---|
| Verified listing | Included | Included | Included | Included | Independently approved credentials, never gained by purchase. |
| Booking requests | Basic, limit undecided | Unlimited under published fair use | Unlimited under published fair use | Contract | Count billable events, preserve active visits and enforce limits server-side. |
| Calendar/reminders | Limited | Included | Included | Included | Define basic access and metered delivery, consent, opt-out and safe ongoing appointment communication. |
| Practitioner seats | 1 | 1 | Up to 5 | Contract | Count active memberships, review invitations and downgrade safely. |
| Reception/staff | Excluded | Optional | Included | Included | Price optional seats and restrict branch data by role separately. |
| Reports | No clinic-wide reporting | Individual | Clinic-wide | Advanced | Define real attended/invoiced/collected metrics and allowed export. |
| Multiple branches | Excluded | Excluded | Optional | Included | Entitlement controls creating a branch. Authorization controls who can see its data. |
| Support | Standard | Standard | Assisted | Priority/SLA | Staff the channel and define hours and exclusions before promising service. |

## §12 · Data model reconciliation

| PRD entity group | Status and current representation | Gap, dependency and disposition |
|---|---|---|
| Users and profiles. Organizations and locations | Partial. accounts, pilot_logins, sessions, workspaces and clinics. | P0 add stable person identity, organization and explicit branch. Backfill existing workspace/clinic pairs without changing references. |
| Memberships, roles, permissions. Practitioners and location assignments | Partial. Single role/account per workspace and doctor/clinic relationships. | P0 many-to-many membership and practitioner assignments, permission scopes, revoke and last-owner guard. |
| Credentials and verification cases | Missing. Profile text and qualifications do not establish a credential decision. | P0 private evidence, renewal, reasoned human decisions and publication date. |
| Specialties, services and offerings | Partial. visit_types and doctor_profiles in scoped roster. | P0 stable taxonomy plus offering per location with versioned price, duration and policy. |
| Patients and practice contacts. Dependent authority | Partial. Patient account ID and appointment relationship. Dependent access gated. | P0 minimal scoped front-desk contact, provenance/manual merge. P1 consent, expiry and revocation. |
| Availability and exception rules | Partial. doctor_calendars, weekly_hours, doctor_days_off and published schedule_slots. | P0 add per-location exceptional hours, variable intervals, booking lead/horizon and travel buffers. |
| Holds, appointments and events | Partial. Appointment state/expiry, reserved_slots view, revision and persisted reference. | P0 idempotency ledger, exclusion across instants and branches, immutable visit snapshots/event history and atomic outbox. |
| Notifications | Partial. appointment_notifications includes channel, status, provider ID, retry timing and revision. | P0 versioned preference/lawful basis and separate attempts/alert visibility. |
| Plans, versions, entitlements, subscriptions and usage | Missing. | P0 organization-scoped billing, versioned seat/feature/quota policy, safety access on expiry. |
| Invoices, items, intents, transactions and refunds | Partial for consultation attempts/payments/reviews only. | P0 manual SaaS invoicing and proof of settlement in separate ledger. P1 online collection and P2 consultation gateway have independent gates. |
| Consent records, policies, data requests | Missing. | P0 version, purpose, effective date, owner and verified fulfillment with retention/hold handling. |
| Audit, security and support cases | Missing as durable governance domains. Login counters and payment reviews serve narrower purposes. | P0 append-only redacted actor/outcome/reason events, limited reviewer access and assigned support queue. |
| Reviews/moderation. Encounters/clinical documents | Gated. No production domain. | P1 reviewed testimonials policy and moderation. P2 separately reviewed clinical store and access model. |

Read the six [ordered migrations](../db/). Preserve existing keys, monetary minor units and historical links. Public endpoints need publication allowlists. Private records require tenant keys/joins, foreign keys, index plans, erasure/hold policy and scoped DB access. No schema reset is part of this audit.

## §13 · Architecture and contract coverage

Contract paths in the PRD are illustrative. A server action is acceptable if it enforces the same controls and semantics.

| Desired contract | Status and actual boundary | P0 change / acceptance |
|---|---|---|
| Public provider list and available slots | Missing public contracts. directoryFor and slotsFor return patient-scoped data. | Project approved data, bounded filters and cursor, publish only bookable instants. Never expose occupancy reasons or patient identity. T05/T06/T21. |
| Create, read own or assigned appointment | Partial. updateBooking→bookWithPayment, visitsFor, workspaceFor and a shared MB reference. | Add verified contact, operation key, branch invariants, scoped detail and typed conflict response. T01–03/T07. |
| Move and cancel | Partial. Assigned doctor moves, patient cancels, server transaction and outbox. | Extend permission matrix only after policy approval. Append immutable revision and safe repeat results. T08/T22. |
| Change availability. Invite practice staff | Partial. Scoped revision-aware save. Invitations through operator CLI. | Keep calendar action. Add scoped manager/owner API, expiring invite, revocation audit. T03/T14. |
| Submit verification. Decide case | Missing. | Private upload quarantine, authorized reviewer, reason, timestamps, signed access and publish/suspend projection. T05/T06/T15/T20. |
| Read subscription. Start or record collection | Missing. | Manual invoice, seat usage, verified reconciliation and independent idempotent ledger. T12/T13/T23. |
| Payment webhook | Partial. Signed sandbox consultation adapter and independent status matching. | Separate platform collection route only after merchant approval. Reconcile currency/amount against correct invoice. T11/T12. |
| Cross-cutting contracts | Partial. Next server components/actions, typed domain models, validation and SQL transactions. | Schema-validated request/results, bounded pagination, safe messages, request IDs, server permission check, redacted metrics and contract tests. |

## §14–16 · Experience, operations and commercial measures

| Requirement | Status / evidence | Target and owner |
|---|---|---|
| Public offline, private cache hygiene, PWA | Partial. Private visits returned no-store in local logout test. No public offline fallback or installability. | UX-3 private history/back audit. Offline public info only, installability P1. |
| Access, touch and reflow. Honest states | Partial. Baseline includes real empty/confirm/cancel paths and sampled axe/widths. | UX-1/6 keyboard, zoom, AT, invalid/expired/offline, touch target and label tests. |
| Low bandwidth, local formats and languages | Partial. English, CAT, integer USD fee. Homepage exceeds compressed JS budget. | UX-1/2 format +263, currency, dates, reduce hydration. Shona/Ndebele reviewed P1. |
| Few steps, time and policy | Partial. Brief signed-in slot/commit flow. Guest discovery guarded, cancellation terms and self-reschedule absent. | UX-2/3 test guest discovery through accessible review. |
| 99.9% monthly booking availability | Unverified. No measured live window, monitor or agreed exclusions. | Operations agree probe, ownership and monthly reporting. |
| p75 LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1 | Unverified in field. Local navigation samples for two routes in the [QA report](design/visual-qa.md). | UX-6 field measurement with privacy review, report mobile cohort/sample size. |
| p95 reads <500 ms, writes <1 s | Unverified. HTML navigation TTFB is not the booking transaction percentile. | Engineering agree pilot volume, burst mix, DB region and exclude provider wait. |
| No duplicate conflicting bookings/credits | Partial. Fixed-slot and sandbox tests green, cross-branch intervals and durable operation keys missing. | Engineering T01/T07/T09/T11 and repeated parallel retries. |
| RPO ≤24 h, RTO ≤8 h | Unverified. Previous single restore, recurring backups paused. | Owner approves location and operations rehearse fresh backup plus timed restore. |
| WCAG 2.2 AA and supports | Partial. Automated baseline and keyboard spot checks. | UX-6 manual desktop/mobile AT, focus, target and zoom acceptance. |
| Redacted logs, queue/webhook alerts. Capacity | Partial. Recoverable worker modes and CI exist. No evidenced on-call alert, pilot load profile or restore cadence. | Operations measure oldest job, errors, repeat rate, p95 and alert drill. |
| Acquisition and provider activation | Missing. | Product records leads→demos→approved→configured→first booked/attended by cohort. |
| Patient funnel and provider value | Missing. | Privacy owner approves first-party coarse events. Compare booking, attendance, manual time and no-show denominators against consented pilot baseline. |
| Revenue and cost | Missing. | Finance measures recurring contracts, paid conversion, churn, collections, support/messaging cost and gross margin. One-offs excluded from MRR. |
| Trust and safety | Missing as reportable metrics. | Ops measures case turnaround, complaints, conflicts, failed deliveries and security incidents with limited identifiers. |

No session replay, patient names, symptoms, contact strings, specific provider search URLs or clinical details belong in analytics. The PRD’s illustrative USD 1,000 monthly recurring revenue scenario is a planning example. There is no current revenue evidence.

## Remaining specification coverage

§§1–3 (purpose, exclusions, priorities and all 11 roles), technical risk and the register of critical decisions are in the [audit](medbook-audit.md). §§17 and 19 are individually reconciled in the [release matrix](design/release-report.md). §§18, 20 and 21 map to the [roadmap and owner decisions](medbook-implementation-roadmap.md). All 16 subsections of §22 are mapped in the [rebrand plan](design/ui-rebrand-plan.md), including the asset, component, route and test evidence. Their gates apply in addition to the rows above.
