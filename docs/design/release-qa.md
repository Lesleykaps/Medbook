# Stage 3D · Release decision and clinic handover

The [December candidate checks](candidate-checks.md) add database-enforced administrative MFA, retention holds and scoped exports, growth workflows and upgrade evidence. Earlier measurements below apply to the builds on which they were taken.

**Fictional local rehearsal is available. Hold real-patient onboarding and production release.** The candidate joins public discovery, a verified checkout, the practice diary and an independently authorized platform operator. The commercial flow uses a separate practice invoice. The clinic, independent reviewer and product owner have outstanding decisions below.

## Rehearsal with the clinic

Use the fillable three-page worksheet. An observer keeps the task prompts on page 1, makes a copy of page 2 per participant, and records accountable owners, open issues and the decision on page 3. Ask five patients, three staff members covering reception, practitioner and ownership, and a credential reviewer to use fictional accounts. Include a physical low-end Android and an iPhone, one mobile screen reader and a desktop screen reader. Record the device, browser, task outcome, elapsed seconds and any assistance. Use the first attempt as the baseline for each participant, then retest material problems. Target at least 80% unaided per task and zero unresolved critical issues. [Clinic worksheet](../../output/pdf/clinic-release-rehearsal.pdf)

- On the clinic day, start `npm run rehearsal:clinic`. Its private index provides nine individual role cards and the worksheet. A later Harare date starts a fresh fictional practice. A same-day restart preserves the participants’ records. [Facilitator guide](clinic-session.md)
- Run `npm run rehearsal:check` before handing out the cards. The automated check uses a separate patient to book through public discovery, then follows the same visit in reception, the practitioner’s schedule and the owner’s calendar. Reception records arrival and completion. The check also opens the owner’s subscription receipt and the verification reviewer’s case. [Observed technical results](evidence/clinic-session/verification.json)
- Give each participant their own card. A patient books Dr. Gondo at Milton Park and shares the visit reference, Harare date and fee with the three staff roles. Use a separate reference for the receptionist’s phone booking and its source check. The guide includes USB access for Android. Human observations belong on the blank worksheet. [Facilitator guide](clinic-session.md) · [Operator walkthrough](platform-governance.md)
- The clinic lead collects an issue log and signed decisions. A product owner can authorize a bounded staging rehearsal, then review its evidence and separately decide on production. A completed worksheet records an observation or recommendation. [Clinic privacy and diary checklist](../../output/pdf/clinic-privacy-and-appointment-diary-sign-off.pdf)

## §17 functional acceptance

### What ran on 30 November 2026

The local production build, lint and type checking passed, along with 88 automated regression tests. The database and application suite exercised booking, calendars, notices, wallet handling, membership, billing and operator permissions. Isolated browser suites exercised protected entry, discovery, patient self-service, practice, independent finance and governance. The candidate record identifies the working tree and optimized build, lists the tests separately and preserves earlier latency observations. [Candidate and regression counts](evidence/release/candidate.json)

The initial runtime dependency audit reported four high and three moderate findings, including transitive findings. Updating Zod, the form resolver and affected dependencies under Vercel's queue and identity packages cleared all seven in `npm audit --omit=dev`. The pilot provisioner and reception boundary retain support for previously accepted GUIDs. Review of these changes included the form build, existing application records and the queue and identity entry points. A separate independent application security review remains open. [Zod migration](https://zod.dev/v4/changelog) · [Zod advisory](https://github.com/colinhacks/zod/security/advisories/GHSA-mrhx-c7xc-m3w5) · [minimatch advisory](https://github.com/isaacs/minimatch/security/advisories/GHSA-g3hv-75wg-m249)

Public listings now have a canonical sitemap and structured profile data. The local review and deployment previews deny crawling. Withdrawing a practitioner removes their profile URL on the next public request. The application now finds the next appointment in calendar order and asks the existing availability view about each candidate slot, retaining credential and reservation checks. [Public routes regression](../../tests/published-routes.test.mjs) · [Next available time query](../../lib/booking/next-opening.ts)

### Initial six-patient workload and recovery

Three independent fictional practices enrolled two patients each. Each signed-in patient booked one visit before the measured reads. After two initial waves, 30 waves of six simultaneous requests produced 90 reads per route. Four waves of bookings produced 24 distinct receipts. Dropping the acknowledgement of a 25th committed booking showed the patient the retry control and returned the existing receipt. The database held exactly 25 appointments, 25 payments and 25 logical in-app confirmations. [Workload and recovery results](evidence/release/load-and-restore.json)

| Full response measured locally | Samples | Median | p95 | PRD target |
| --- | ---: | ---: | ---: | --- |
| Signed-in doctor directory | 90 | 98 ms | 118 ms | Under 500 ms, met |
| My appointments with a booked visit | 90 | 157 ms | 202 ms | Under 500 ms, met |
| Booking confirmation POST | 24 | 372 ms | **1,171 ms** | **Under 1,000 ms, missed** |

The booking time measures receipt of the POST through response completion. Earlier 36-read-per-route runs used empty diaries and a different warm-up pattern. The first 1,171 ms result prompted the following checkout change. [Earlier samples](evidence/release/candidate.json) · [Repeatable workload](evidence/release-drill.cjs)

### Clinic-session checkout follow-up

A repeat of the original checkout returned 336 calendar slots and 50,967–51,132 bytes for each of 24 successful confirmations. The application now uses the booking reference to open the patient’s receipt directly from the server action. Both follow-up runs returned zero picker slots and 11,938–15,583 bytes. The same key recovered an interrupted confirmation exactly once in each run. Each database ended with 25 appointments, 25 payments and 25 in-app confirmations. [Run comparison](evidence/clinic-session/verification.json) · [Next.js redirect](https://nextjs.org/docs/app/api-reference/functions/redirect)

| Local p95, six simultaneous patients | Original checkout repeat | Revised checkout, first run | Revised checkout, second run |
| --- | ---: | ---: | ---: |
| Signed-in directory, 90 reads | 144 ms | 170 ms | 154 ms |
| My appointments, 90 reads | 166 ms | 177 ms | 191 ms |
| Successful booking POST, 24 writes | 521 ms | 513 ms | 755 ms |

The two revised runs met the local targets of 500 ms for reads and one second for writes. The slot and byte counts demonstrate a smaller confirmation response. Latency varied across runs, including the original checkout. Clinic-volume performance, real devices and observed usability remain open gates. [Clinic-session evidence](evidence/clinic-session/verification.json)

### Recovery measurements

Both revised workload runs restored all 25 appointments to a separate local PostgreSQL cluster. Restoring and reading through the scoped role views took 13.85 and 13.69 seconds. [Clinic-session evidence](evidence/clinic-session/verification.json)

In the original release drill, PostgreSQL 18.7 wrote a 257,394-byte custom archive in 0.72 seconds. A newly initialized cluster restored it and completed scoped application reads in **12.92 seconds**. All 67 tables, eight sequence values and 714 constraints matched. The 15 migrations, appointments, payments, 50 notification records, one subscription invoice and proof, and five platform audit records survived. An authorized reviewer recovered the fictional evidence using the separate key. A subsequent booking existed only on the source. The snapshot was disposable; production's recurring backups, storage approval and achievable recovery point remain open. [Restore evidence](evidence/release/load-and-restore.json) · [PostgreSQL backup and restore](https://www.postgresql.org/docs/18/backup-dump.html)

### Upgrade of the tagged pilot

On a separate clean database, the six migrations from the actual `v0.1.0-pilot.1` tag created the old schema. One confirmed and one cancelled fictional visit were inserted there before upgrading to migration 019. The upgraded patient, doctor and admin each read the diary using the restricted clinic database login. Both original slot IDs, references, timestamps, USD amounts, payment states and all five notification records survived. The upgrade reserved only the confirmed visit, marked inherited policy terms accurately, and returned both original outcomes to all three clinic roles. Running the migrator again preserved the same diary. [Tagged pilot upgrade evidence](evidence/release/pilot-upgrade.json)

### Cold mobile measurements

Chrome loaded each route three times in a fresh 390 × 844 context with a fourfold CPU slowdown, 150 ms simulated latency and a 1.6 Mbps download. The nearest-rank laboratory p75 LCP was 2.22 seconds for the homepage, 2.07 seconds for public search and 1.86 seconds for checkout. The highest p75 layout shift was 0.0021. Initial JavaScript across these routes was 178–189 kB gzipped. The directory filter recorded an interaction of 344 ms and checkout recorded one of 208 ms. The 200 ms field INP target needs representative device measurements. Include opening and dismissing the filter sheet in the clinic session. [Per-navigation measurements](evidence/release/mobile.json)

### Responsive, browser and accessibility results

Sixteen distinct interfaces passed 64 checks at 320, 768, 1440 and 1920 CSS pixels. The automated axe WCAG A/AA scans found zero violations under those checks, and no page exceeded the viewport width. At real 200% Chromium tab zoom, nine public and protected routes fitted a 632 CSS-pixel viewport. Each guest journey used the keyboard from a filtered result through the profile to the correctly scoped sign-in, disconnected networking, observed the offline message, reconnected and saw it clear. It passed in Chrome 158, Edge 158, Firefox 159, WebKit 27.2 with an emulated iPhone and Chrome 158 with an emulated Android. Sixteen tablet screenshots were visually reviewed alongside earlier phone and desktop captures. Physical devices, assistive-technology use and patient/staff observations await the clinic. [Tablet contact sheet](evidence/release/tablet-overview.png) · [Per-screen and browser results](evidence/release/browsers.json) · [Native zoom](evidence/release/zoom.json)

### Repeating the checks

1. From the repository root, run `npm ci`, `npm run build`, `npm run typecheck`, `npm run lint` and `npm test`. Run `node --test tests/public-home.test.mjs` and `npm run test:discovery` against that build.
2. For isolated PostgreSQL and browser flows run `node scripts/local.mjs test-practice-ui`, `test-billing-ui` and `test-platform-ui` using the same command prefix. Set `MEDBOOK_QA_OUTPUT` to a separate local folder to retain earlier package evidence. The browser harness uses the configured `MEDBOOK_AUDIT_PLAYWRIGHT` module or the ignored local browser tool cache.
3. For the timed drill provide PostgreSQL 18's `pg_dump` and `pg_restore` on PATH, or point `MEDBOOK_PG_BIN` to their directory with supporting libraries available. Run `node scripts/local.mjs test-release`. It creates two disposable loopback clusters, validates their paths and refuses a non-test source. [PostgreSQL binaries](https://www.enterprisedb.com/download-postgresql-binaries)
4. Start `npm run review:discovery`. Run `node --import tsx docs/design/evidence/release-browsers.cjs` and `node --import tsx docs/design/evidence/release-mobile.cjs`. For native zoom set `MEDBOOK_RELEASE_ZOOM=1` and `MEDBOOK_AUDIT_ORIGIN=http://localhost:3476` and run `node --import tsx docs/design/evidence/zoom.cjs`. Mobile and load runs should have dedicated machine time. Browser actions and all credentials in these rehearsals are fictional.
5. With the local pilot tag available, run `node --import tsx --test --test-isolation=none docs/design/evidence/release-upgrade.cjs` for the populated historical schema and idempotent migration check. The harness creates and closes a fresh temporary database.

### Functional disposition by scenario

“Local pass” means the named check ran with fictional records. “Partial” identifies the outstanding part of that requirement. A release decision also depends on the operational gates below.

| ID | Current evidence | Disposition |
| --- | --- | --- |
| T01 | Concurrent checkout, time-range and same-practitioner collisions produce at most one conflicting reservation. [Booking](../../tests/booking.test.ts) · [Cross-branch test](../../tests/practice.test.ts) | Local pass |
| T02 | A second patient cannot open the visit, calendar, or change the first patient’s appointment. [Patient rehearsal](ux3-patient-portal.md#verification) | Local pass |
| T03 | The local clinic login enforces workspace row security on private records. Two practices with overlapping staff IDs exercised reads, mutations, exports and a patient switching between them. Branch and practitioner checks continue in the application. [Isolation review](clinic-isolation.md) · [Reception tests](../../tests/reception.test.ts) | Local verification complete. Independent review and environment verification remain open. |
| T04 | The released appointment workspace has no clinical-note store or clinical-note route. The receptionist has administrative intake and diary access. [Route inventory](route-inventory.md) | Gated |
| T05 | Independent practice and practitioner decisions control publication. Synthetic fixtures stay out of published mode. Existing pilot publication records require human reconciliation before launch. [Verification](platform-governance.md) | Local pass |
| T06 | Suspension and expiry remove new availability, keep the confirmed booking and show the clinic’s follow-up list. [Browser decisions](evidence/governance/journey.json) | Local pass |
| T07 | Repeated confirmation returns a single receipt, charge and logical confirmation. [Operation tests](../../tests/patient-portal.test.ts) | Local pass |
| T08 | A contested move rolls back and preserves the original slot, terms, history and payment. [Move tests](../../tests/patient-portal.test.ts) | Local pass |
| T09 | The practitioner-level reservation includes duration and travel buffer across two branches. [Practice tests](../../tests/practice.test.ts) | Local pass |
| T10 | Failed delivery preserves the appointment, appears at the correct desk and supports bounded retry. A staffed alerting route and approved delivery channel need a live operational test. [Messaging rehearsal](reception-and-messaging.md) | Partial |
| T11 | The test gateway validates notifications and handles repeated and late outcomes. Consultation wallet collection remains merchant-, environment- and currency-specific. [Gateway tests](../../tests/paynow-integration.test.ts) | Local sandbox pass |
| T12 | Mismatched currency, amount or channel keeps the invoice open for finance review. [Billing](practice-billing.md#observed-results) | Local pass |
| T13 | An expired plan limits new capacity while allowing access to earlier visits, cancellation and exports. [Entitlements](../../tests/billing-entitlements.test.ts) | Local pass |
| T14 | Revoking staff or operator access affects subsequent requests under an existing session. [Practice](../../tests/practice.test.ts) · [Operators](../../tests/platform-operations.test.ts) | Local pass |
| T15 | Encrypted private evidence, bounded file types, quarantine and single-use reads work with the fictional scanner. Real scanning and key custody require operational validation. [Evidence rehearsal](platform-governance.md) | Partial |
| T16 | Patients can request deletion and track the case. Staff can record receipt, review and closure while preserving the diary. A formal retention hold, approved schedule and documented fulfillment remain open. [Privacy requests](../../tests/patient-portal.test.ts) | Partial |
| T17 | Private responses use no-store, and the signed-out operator’s Back navigation requires a new sign-in. Shared-device history and real mobile assistive technology remain field checks. [Browser checks](evidence/governance/verification.json) | Partial |
| T18 | The network rehearsal drops the acknowledgement after the booking has committed and retries the same confirmation through the patient interface. [Network and integrity drill](evidence/release/load-and-restore.json) | Local pass |
| T19 | A fictional archive is restored to a newly initialized cluster and reconciled at table, constraint and application levels. The production backup cadence is paused and a production RPO is unmeasured. [Recovery drill](evidence/release/load-and-restore.json) | Partial |
| T20 | Verification, support, invoice disposition, roles and exports record actors, reasons and outcomes. [Operator tests](../../tests/platform-operations.test.ts) | Local pass |
| T21 | Empty search and withdrawn inventory lead to a truthful empty state and recovery controls. [Publication route tests](../../tests/published-routes.test.mjs) | Local pass |
| T22 | Cancellation releases the slot, voids pay-at-clinic and updates notices across the diary. Approved real delivery and clinic escalation need sign-off. [Lifecycle](../../tests/appointment-lifecycle.test.ts) | Local pass for in-app and preview |
| T23 | A downgrade retains existing staff and appointments while blocking an additional seat. [Rehearsal](practice-billing.md#observed-results) | Local pass |
| T24 | Catalog edits preserve the booked fee and duration through subsequent changes. [Snapshot tests](../../tests/practice.test.ts) | Local pass |
| T25 | Operator password, authenticator or recovery challenge, fresh MFA and session invalidation were exercised. [Identity tests](../../tests/platform-identity.test.ts) | Local pass |

## §22.15 frontend acceptance

| ID | Evidence and remaining work |
| --- | --- |
| UX01 | Public, patient, reception, practitioner, owner and operator routes are inventoried. The local candidate includes MedBook Pro acquisition, pricing and self-service practice setup. Standalone approved legal/help/contact and dedicated city pages remain open. [Routes and original dispositions](route-inventory.md) · [Provider walkthrough](provider-onboarding.md) |
| UX02 | Phone, tablet and desktop reflow is tested across packages. The current visual sweep covers 320–1920 CSS pixels. [Responsive evidence](evidence/release/browsers.json) |
| UX03 | Keyboard flows and automated accessibility checks cover the major interfaces. Actual NVDA, VoiceOver or TalkBack task results and operator feedback await the clinic session. [Worksheet](../../output/pdf/clinic-release-rehearsal.pdf) |
| UX04 | Empty discovery, closed slots, offline guidance, payment failures and the retry state have working next steps. [Patient evidence](ux3-patient-portal.md) · [Recovery after a lost acknowledgement](evidence/release/load-and-restore.json) |
| UX05 | URL filters, clinic and profile links survive the guest-to-sign-in handoff. [Discovery evidence](ux2-home-discovery.md#verification) |
| UX06 | An unavailable time prompts a new choice. A repeated submission after transport interruption confirms the already stored visit. [Discovery](ux2-doctor-discovery.md) · [Network drill](evidence/release/load-and-restore.json) |
| UX07 | Local tests cover instant booking, wallet holds and clinic-configured practitioner review. The same reference carries the patient request, decision, expiry or withdrawal across the diaries. [Request-to-book rehearsal and evidence](request-to-book.md) |
| UX08 | Reception books, moves, checks in and completes appointments within branch scope. [Reception evidence](reception-and-messaging.md) |
| UX09 | Calendars use a named branch, with week/month/agenda and shared practitioner collision protection. [Practice evidence](practice-operations.md) |
| UX10 | Credential decisions and evidence access are authorized and audited. [Governance](platform-governance.md) |
| UX11 | Independent finance reconciliation produces a practice receipt and preserves safe access on expiry. [Billing](practice-billing.md) |
| UX12 | Role gates, callback origin, sign-out, expiration and redacted access failures are tested. Human shared-device checks remain. [Identity](../../tests/platform-identity.test.ts) |
| UX13 | Approved identity, metadata and favicon are used on the candidate. Public search metadata uses the authorized listing projection. Approved legal footer text, support identity and final asset/copy approval remain outstanding. [Brand guidance](brand-guidelines.md) |
| UX14 | Cold mobile laboratory data exists for public, patient, staff and admin screens. Representative field p75 LCP, INP and CLS are outstanding. [Discovery metrics](ux2-home-discovery.md#verification) · [Operator metrics](platform-governance.md#observed-results) |
| UX15 | Client and server handle invalid entries, stale slots, repeat confirmation and uncertain responses. Human review of spoken form errors remains. [Patient checks](../../tests/patient-portal.test.ts) |
| UX16 | Package guides hold phone and desktop comparisons. The current sweep adds tablet captures for the core clinical, patient and commercial roles. [Tablet captures](evidence/release) · [Earlier screenshot index](visual-qa.md) |
| UX17 | Sample workspaces, rehearsal wallets, private cases, paid capacity and reconciliation are gated on the server. [Publications](../../tests/publications.test.ts) · [Entitlements](../../tests/billing-entitlements.test.ts) |
| UX18 | Local browser and emulated mobile journeys are recorded with engine versions. Safari on a physical iPhone and a physical low-end Android remain open. [Browser results](evidence/release/browsers.json) |
| UX19 | The named commands and observed regression/restore results below cover the current candidate. Financial, access and operational gates have their own dispositions above. |
| UX20 | Current redesign needs an observed uncoached clinic trial. Collect counts, timing, issues and rechecks on the attached worksheet. Earlier pilot participation is historical evidence. |

## §19 launch gates and accountable decisions

| Gate | Evidence on this candidate | Closure before real use |
| --- | --- | --- |
| Privacy, provider contracts and registration | The rehearsal has a clinic privacy and diary worksheet. | The clinic lead and Zimbabwe-qualified advisers approve the actual notices, agreements, applicable registrations, safeguards, retention periods and patient contact route. |
| Listing accuracy and verification | Publication requires current approval. Withdrawal removes the public profile and eligibility for new bookings. Fictional records are segregated. | A named verification lead reconciles legacy approvals, checks the real practice and practitioner, authorizes any portrait and public claim, and confirms expiry follow-up. |
| Identity, tenant isolation, continuity and incidents | The local app applies PostgreSQL row security using a restricted clinic login, with separate service and worker credentials. Two-clinic checks cover reads, changes, exports and a shared patient. [Database review](clinic-isolation.md) | An independent reviewer verifies runtime grants, branch access, alerts, keys, scanning and shared-device behaviour. Operations and the clinic agree on backup storage, restoration access, retention holds and incident responsibilities. |
| Patient, practitioner, reception, owner and platform journeys | The functional suites cover the actors using distinct identities. | Observe the redesigned journeys with the participants and physical devices on the worksheet. Capture and retest material problems. |
| Diary, cancellation, message and billing failures | Concurrent reservations, retries, suspension, expiry, changing visits and billing exceptions have local evidence. | Clinic lead checks the manual diary fallback, missed reminders, callback/escalation contacts and explicit choice of instant booking. Request-to-book acceptance and decline still need implementation if offered. |
| Consultation payment and receipts | Pay-at-clinic and the practice subscription ledger have independent read paths and reconciliation tests. Wallet tests use the simulator or test fixtures. | Start with the clinic-approved collection method. Finance independently reconciles each real gateway, currency and receipt before enabling it. The reported USD cart supports EcoCash; OneMoney would require an eligible separate ZWG arrangement. |
| Mobile, accessibility, performance and alerting | Responsive, keyboard, automated accessibility and local performance results accompany the release. | Operations demonstrate alert delivery and escalation. Include low-end Android, iPhone Safari, desktop and mobile screen readers; collect representative privacy-preserving field performance when approved. |
| Brand, routes and UI acceptance | Public and protected inventories, approved local identity, components, before/after images, metadata and the UX matrix are available. The local provider entry includes pricing, signup and private onboarding. | Product and clinic approve copy and image rights, pricing and verification operations. Provide legal, help/contact and approved urgent-care guidance. Resolve or explicitly defer city pages and request-based scheduling against the pilot scope. |
| Support, training and onboarding | Role walkthroughs and the printable session worksheet use fictional accounts. | Name the support lead and backup, publish staffed contact hours and the escalation pathway, and train clinic staff on outage/manual follow-up and diary reconciliation. |
| Configuration, rollback and restore | A PostgreSQL archive seeded with a booking, an invoice and private evidence was restored locally. | Operations review staging isolation, secrets, release identity and compatibility. Currently recurring production backups are **paused**. Approve a destination and demonstrate automatic backups, recovery with separately held keys, and the proposed RPO of 24 hours and RTO of eight hours against an approved environment. |
| Pilot feedback and deployment | Local checks and historical pilot results are recorded separately. | Name consenting pilot practices and accountable owners, record observed task outcomes and remaining risks, then obtain distinct staging and production decisions. External delivery needs a clinic-approved sender, inbox and domain. |

## Rollback rehearsal and recovery boundary

1. Preserve the current release identity, diary, both payment ledgers, reminder queues and audit records. The clinic coordinator records the last confirmed reference and starts the agreed manual diary if booking is interrupted. Reconcile manual entries before retrying any disputed charge or reminder.
2. For a listing issue, withdraw the affected publication or suspend it through the authorized verification workflow. Test that a guest loses the listing and that authorized clinic staff can still see the existing visit and follow up. For a billing rollout issue, disabling new manual invoice issuance via `MEDBOOK_MANUAL_INVOICES` preserves historical invoices and receipts. Keep privileged access controls enabled.
3. Use an identified application artifact compatible with the active schema. Compare its patient, practitioner and admin view of the same reference, the fee and the next available slot on an isolated copy. The historical pilot tag predates the current schema and requires that compatibility check.
4. For data recovery, restore into a separate database and verify the recovery point and the separately held evidence key. The drill compares table data, sequence values and constraints, confirms a post-snapshot booking is absent, and reopens the same visit for three roles. Reconcile later diary activity and obtain the clinic and operations leads’ authorization before switching traffic. [Recovery harness](evidence/release-restore.cjs) · [PostgreSQL archive backups](https://www.postgresql.org/docs/18/backup-dump.html)
