# Route, layout and workflow inventory

## PRD v2 candidate additions

| Route | Access | Connected action |
| --- | --- | --- |
| `/locations/[city]` | Public | Published practices in the selected city. Withdrawal removes an empty city from the sitemap. |
| `/help`, `/contact`, `/complaints`, `/accessibility`, `/privacy`, `/terms`, `/verification` | Public | Booking guidance, clinic contact and account support, approved policy-document links when configured. Unknown URLs return 404. |
| `/doctors/[slug]/book`, `/appointments` | Signed-in patient | Opt-in waitlist, openings, withdrawal and booking the selected slot. |
| `/practice/calendar`, `/clinics/[clinic]/[slug]/booking-qr` | Assigned staff share an approved offering. Anyone with the link can download its QR. | The QR opens that provider’s existing booking and sign-in flow. Withdrawing the listing also withdraws the download and booking destination. |
| `/account/privacy/[id]/export` | Patient that owns the request | Download a private, clinic-specific JSON diary and record the download. |
| `/admin/data-requests`, `/account/privacy` | Clinic admin or patient | Place, track and release retention holds and record outcomes. |
| `/admin/analytics`, `/admin/analytics/[reference]` | Clinic admin | Diary and fee totals by reporting period, reference lookup and practice payment receipts. |
| `/reception/visits/[reference]`, `/appointments/[reference]` | Assigned receptionist or owning patient | Shared collections and refunds, reviewed preparation instructions and repeat-booking link for completed visits. |
| `/account/channels`, `/admin/reminders/channels` | Patient or clinic admin | Separate opt-ins, phone verification, withdrawal and delivery counts. |
| `/access/security` | Named clinic staff | Authenticator enrollment, challenge, single-use recovery and owner enforcement. |

## Patient registration from a booking

| Route | Who uses it | Connected workflow |
| --- | --- | --- |
| `/clinics/[clinic]/[slug]/book`, `/access?next=…` | Visitor choosing a published offering | Shows the chosen doctor and clinic with registration and sign-in. A verified patient visiting a second practice can open a separate patient record there. |
| `/access/register`, `/access/register/verify` | New patient with a public booking selection | A single-use email link carries the selection across browsers. The patient sets a name and password, returns to checkout and chooses a time. |
| `/doctors`, `/find-care` | Signed-in patient | The clinic directory links to search across participating clinics. Marketplace accounts can book currently published offerings. |
| `/appointments` | Patient with appointments in multiple practices | Switching clinics opens that practice’s appointment history. The server checks membership and rotates the session. |

[Local registration walkthrough and evidence](patient-registration.md)

## Provider acquisition and practice setup

| Route | Who uses it | Connected workflow |
| --- | --- | --- |
| `/for-providers` | Guest or existing account | MedBook Pro overview, a fictional example of the working calendar, plan summary, FAQs and signup. The public marketplace links here. |
| `/pricing` | Guest or existing account | Current plan catalogue, practitioner seats, branches, reception access and manual billing terms. Local pilot amounts are labelled as proposals. |
| `/for-providers/signup`, `/for-providers/signup/verify` | Guest when contact verification is configured | One-time email challenge, owner account and optional trial. Both pages discourage indexing. |
| `/practice/onboarding` | Signed-in owner of a self-service practice | Saved practice type, branch, practitioner, service, weekly hours, staff invitations and status of each credential. |
| `/practice/onboarding/preview` | Same owner after saving a practitioner | Profile assembled from the same fields used for publication. Approved-field edits trigger the existing requirement for a fresh review. |

[Provider setup walkthrough](provider-onboarding.md)

## Stage 3D public indexing

| Entry | Audience and contract |
| --- | --- |
| [`/robots.txt`](../../app/robots.ts) | Search crawlers receive the canonical sitemap for an approved public site. Local review and Vercel preview disallow crawling. Private appointment and staff routes remain protected by their session and role checks. |
| [`/sitemap.xml`](../../app/sitemap.ts) | The canonical home, public Pro overview, pricing and indexable directory pages are eligible. Clinic and practitioner URLs come from the approved publication projection. Withdrawal removes a profile from the sitemap. Review environments return an empty set. |
| [`/clinics/[clinic]`](<../../app/clinics/[clinic]/page.tsx>) and [`/clinics/[clinic]/[slug]`](<../../app/clinics/[clinic]/[slug]/page.tsx>) | Indexable clinic and practitioner profiles carry structured metadata derived from their public fields. The review screens with fictional records carry a no-index directive. |

[Earlier route dispositions and remaining public pages](release-qa.md#2215-frontend-acceptance)

## Initial inventory

This is the pre-implementation route inventory. UX-1 adds the loopback-only component gallery and public metadata assets, and migrates the existing patient and staff layouts. The addendum identifies their guards and dependencies. [UX-1 route changes](ux1-foundations.md#routes-and-access)

Baseline b70eba8, 29 November 2026. Each entry is an existing App Router route or fallback. File references lead to its actual implementation. Screen numbers refer to the [screenshot atlas](visual-qa.md). “HTTP” and arrows are nonvisual contracts. All redesign statuses are **baseline documented, implementation pending** unless explicitly deferred below. Authenticated routes always require server authorization.

| Current entry / source | Shell and role | Observed behavior | Component → data/action dependency | Disposition and acceptance | Screen |
|---|---|---|---|---|---|
| [/](<../../app/page.tsx>) | Public / patient | Guest search, sign in and static specialty links. Signed-in patients receive their roster. Staff redirect to their role home. | PatientFrame, SearchForm, Specialities, DoctorFeature → sessionActor, directoryFor | UX-2 public search from the first screen. Only project approved listings and sourced categories. UX-3 patient overview on its own route. | 01,05 |
| [/access](<../../app/access/page.tsx>) | Access / guest | Password sign-in or invite activation. Safe patient next destination. | WorkspaceGate → POST /access/session | UX-3 preserve next, generic credential errors and password-manager support. Add recovery and MFA before privileged areas. | 02 |
| [/access/activate](<../../app/access/activate/page.tsx>) | Access / invitee | Invite code from URL fragment, set password and establish session. | InviteField → /access/session, pilot_logins | UX-3 retain one-use token and fragment cleanup. Provide expiry/resend resolution and proper field errors. | 03 |
| [/access/session](<../../app/access/session/route.ts>) | HTTP / guest or session holder | POST activate, sign in or sign out. Checks Origin and session cookie. Redirect response. | identity, session, pilot_logins, sessions | Keep form contract and cookie settings. Introduce verified contact, role-aware step-up and session lifecycle. Never cache. | HTTP |
| [/doctors](<../../app/doctors/page.tsx>) | Patient / clinic | Search real scoped roster by q, city, speciality and sort. Empty/reset works. Guest returns to sign-in with search. | PatientFrame, SearchForm, DoctorCard → directoryFor, searchDoctors | UX-2 introduce separate published read model, pagination, filter drawer and return scroll. Preserve existing query spelling. | 07,08 |
| [/doctors/\[slug\]](<../../app/doctors/[slug]/page.tsx>) | Patient / clinic | Profile and inline booking, lookup by slug within signed-in workspace. Date/visit selection uses current inventory. | PatientFrame, discovery, patient → directory/profile store, bookWithPayment | UX-2 public approved projection. UX-3 move protected commit to dedicated mobile flow. Preserve existing slug and directory return. Define new date/service deep links explicitly. | 09,10 |
| [/appointments](<../../app/appointments/page.tsx>) | Patient / own visits | Shows persisted booking, payment and notices. Reference focuses a visit. Patient can cancel or retry supported wallet payment. Only the doctor can move a visit. | patient, visit-updates, payment-refresh → visitsFor, booking-actions | UX-3 next visit, history, recovery, detail, policy and add-to-calendar. Keep ref and confirmation links. | 06,11–13,18 |
| [/doctor](<../../app/doctor/page.tsx>) | Pro / practitioner | Redirect to schedule. | role / schedule entry | UX-4 keep entry link and role guard. Land on actionable agenda. | →14 |
| [/doctor/appointments](<../../app/doctor/appointments/page.tsx>) | Pro / practitioner | Compatibility redirect to schedule. | schedule entry | UX-4 forward documented query keys if adding an appointments list. Test old bookmark and ref. | →14 |
| [/doctor/schedule](<../../app/doctor/schedule/page.tsx>) | Pro / assigned practitioner | Day schedule and date controls, real slots, block/reopen, appointment detail and authorized actions. | DoctorSchedule → workspaceFor, mutations | UX-4 retain day and ref after edits. Add branch context, alternative agenda, request/check-in states once supported. | 14 |
| [/doctor/availability](<../../app/doctor/availability/page.tsx>) | Pro / practitioner | Publish recurring split shifts and full dates off with optimistic revision check. | StaffAvailability, AvailabilityEditor → availabilityFor/saveAvailability | UX-4 keep conflict handling. Add exception hours, buffers and cross-location preview after engine changes. | 16 |
| [/doctor/earnings](<../../app/doctor/earnings/page.tsx>) | Loopback / demo doctor | Illustrative financial visuals. Real clinic users return to schedule. | requireDemoStaff → earnings client, fixtures | Retire from product navigation. P1 reporting only after ledger and approved definitions. Keep safe compatibility redirect. | 20 |
| [/doctor/settings](<../../app/doctor/settings/page.tsx>) | Loopback / demo doctor | Illustrative settings with local client controls. Real practitioner redirected. | requireDemoStaff → settings client | UX-4 replace by scoped, persisted settings per authorized field. No mock Save. | 21 |
| [/admin](<../../app/admin/page.tsx>) | Pro / clinic admin | Clinic role entry redirects to appointment register. | clinic role and register | UX-4 preserve clinic landing and historic links. Platform administration gets a separate namespace. | →15 |
| [/admin/appointments](<../../app/admin/appointments/page.tsx>) | Pro / clinic admin | Real clinic register, reference detail, status filtering and late-payment review. No front-desk creation or check-in. | AdminAppointments → visitsFor, updateBooking, acknowledgePayment | UX-4 label reception role accurately, branch scope, assisted booking and queue. Preserve ref. Never promote this role to platform admin. | 15 |
| [/admin/availability](<../../app/admin/availability/page.tsx>) | Pro / clinic admin | Choose scoped doctor and edit recurring hours/leave. | StaffAvailability, AvailabilityEditor → availabilityFor/saveAvailability | UX-4 keep doctor selector and revision. Add branch context and visible impacted appointments. | 17 |
| [/admin/doctors](<../../app/admin/doctors/page.tsx>) | Loopback / demo clinic admin | Illustrative roster and client-side edits. Real users return to register. | requireDemoStaff → DoctorsClient, mock roster | UX-4 staff membership invitations and revocation as new domain. UX-5 verification is separate. Preserve safe redirect. | 22 |
| [/admin/analytics](<../../app/admin/analytics/page.tsx>) | Loopback / demo clinic admin | Illustrative charts and local filters. Real users return to register. | requireDemoStaff → AnalyticsClient, mock datasets | Defer P1 clinic reports until defined real aggregates and audited export. Remove fixture routes from distributed build after redirect verification. | 23 |
| [/workspace](<../../app/workspace/page.tsx>) | Access / signed-in | Loopback demo may switch roles. Named clinic users get a return link. | WorkspaceGate → switchView, session | Retain preview-only guard. Future multi-membership switch must reauthorize practice and branch on every request. | 19 |
| [/preview/start](<../../app/preview/start/route.ts>) | HTTP / loopback demo | GET can create local fictional workspace and demo session only when explicit preview flag and loopback host match. | localPreview → actorFor/newPreview | Developer fixtures only. Verify disabled in deploy config and fail-closed in staging. No public route to demo identities. | HTTP |
| [/api/jobs/recover](<../../app/api/jobs/recover/route.ts>) | Worker / scheduler | GET recovery wake-up, secret-authenticated, limited by configured worker mode. | queue / recovery | Keep private worker contract. Add redacted run ID, oldest queued age and owner alert. | HTTP |
| [/api/queues/booking](<../../app/api/queues/booking/route.ts>) | Worker / Vercel queue | Authenticated callback handled by queue SDK. Worker reconciles holds, notices and recovery jobs. | queue SDK → booking-worker | Retain delivery semantics, add exhausted job visibility, repeat-safe handling and queue age alert. | HTTP |
| [/api/payments/paynow/result](<../../app/api/payments/paynow/result/route.ts>) | Provider / sandbox callback | POST signed indication with server reconciliation for matching test payment attempt. | notification, paynow, service → payment_attempts/payments | Keep isolated consultation sandbox and currency selection. New platform invoice collection has independent merchant/ledger contract. | HTTP |
| [Unmatched URL](<../../app/not-found.tsx>) | System / any | Branded 404 with public recovery link. | not-found, brand | UX-3 distinguish 403, expired, 404 and service outage safely. Leave unknown private IDs undisclosed. | 04 |

## Layouts, actions and state contracts

The following discovery routes were exercised in the local UX-2 candidate. The table above remains the audit baseline. [Candidate walkthrough and screenshots](ux2-home-discovery.md)

| Candidate route | Who can open it | Source and destination |
| --- | --- | --- |
| `/`, `/specialties` | Guest or patient | Guests see approved directory records. Patients see their own clinic roster. Specialities lead to results with the filter applied. |
| `/find-care` | Guest or patient | Public offerings only, with city, speciality, name, fee sorting, pagination and links to the clinic or doctor. |
| `/clinics` | Guest or patient | Groups the applicable directory by clinic. City filters use the same clinics as the results. |
| `/clinics/[clinic]`, `/clinics/[clinic]/[slug]` | Guest or patient | Current facility and offering approvals, fee and next bookable time. A return link restores the starting results. |
| `/clinics/[clinic]/[slug]/book` | Patient sign-in required to continue | Resolves the listing again after authentication and checks the clinic membership before opening the existing checkout. |
| `/clinics/workspace/[clinic]`, `/doctors`, `/doctors/[slug]`, `/doctors/[slug]/book` | Patient in that workspace | Private clinic roster, live bookable slots and existing booking action. A clinic can use its own diary before publishing a public listing. |

The local UX-3 candidate adds the following patient and clinic routes. Times, fees, change rules and status come from the shared appointment. [Patient walkthrough](ux3-patient-portal.md)

| Route | Who can use it | Behavior |
| --- | --- | --- |
| `/patient` | Signed-in patient | Default destination after patient sign-in. Shows next visit, recent history and delivered in-app updates. Explicit booking and appointment return links take priority. |
| `/doctors/[slug]/book` | Patient at that clinic | Date and time, notification choice and review of the fee and change terms. A clinic can require verification of the enrolled email before confirmation. |
| `/appointments`, `/appointments/[reference]` | Appointment owner | Register and durable private receipt. Existing confirmation links with `?ref=` continue to work. Unknown or other patients’ references expose no record. |
| `/appointments/[reference]/reschedule` | Appointment owner within the clinic’s policy | Same doctor and service, published free times, explicit review, revision-checked update. The previous time remains booked if the new time is taken. |
| `/appointments/[reference]/calendar` | Owner of a confirmed visit | Private, uncached calendar download. Signed-out requests get 401. Unavailable records get 404. |
| `/account`, `/account/privacy` | Signed-in patient | Contact and notification preferences, consent history, session revocation and data-request tracking. |
| `/access/activate`, `/access/recover`, `/access/reset`, `/account/verify` | Invited account or eligible patient | Activation and email-linked recovery or verification. A signed-out verification form exposes no account details. |
| `/admin/data-requests` | Clinic admin | Reviews and completes requests from patients in the same workspace. The patient can follow their own request. |

| Reception route | Who can open it | Contract |
| --- | --- | --- |
| `/reception` | Named receptionist assigned to one clinic | Daily groups and practitioner/date filters. Links open that clinic’s appointment. |
| `/reception/new` | Same receptionist | Search existing clinic contacts by POST, confirm a match or enter a minimal contact, choose a published time and review the pay-at-clinic fee. |
| `/reception/visits/[reference]` | Same receptionist, scoped reference | Check-in, attendance, move and cancellation use diary revision checks. The detail shows the intake source and staff member when recorded. |
| `/reception/messages` | Same receptionist | Current email exceptions, safe retry, manual follow-up and escalation. |
| `/admin/reminders` | Clinic administrator | Save clinic-specific reminder timing and resolve escalations. |

[Reception workflow, images and checks](reception-and-messaging.md)

| Source | Current contract | Migration check |
|---|---|---|
| [Root layout](../../app/layout.tsx) | English markup, font imports, three global stylesheet imports and default metadata. Public and private pages share this root. | Add neutral tokens and shared accessibility defaults. Set indexability by published scope and private no-store separately. |
| [Practitioner layout](../../app/doctor/layout.tsx) and [clinic admin layout](../../app/admin/layout.tsx) | Server role checks and role-specific staff shell, narrower links for non-demo actors. | Reuse server boundary and share Pro navigation. Workspace/branch identity fixed before rendering data. |
| [Booking actions](../../app/booking-actions.ts) | switchView is guarded demo role switching. moveVisit, acknowledgePayment, updateBooking (including create, cancel and slot block), refreshPayment and retryPayment resolve current identity and mutate the shared store. | Keep backwards-compatible form actions and persisted reference. Require typed result and idempotency on retries. Test all three views after every material mutation. |
| [Availability action](../../app/availability-actions.ts) | Scoped save with revision, validation and route revalidation. | Preserve concurrent edit feedback. Re-fetch before claiming a newly offered time. |
| [Patient shell](../../components/booking/patient-frame.tsx), [staff shell](../../components/booking/staff-layout.tsx), [access shell](../../components/booking/workspace-gate.tsx) | Navigation switches by signed-in state and demo access. Patient home and visit manager occupy separate surfaces. | Keep meaningful links, skip target, history/back and sign-out. Remove alternate shell duplication after comparing usages. |

## Required new destinations

Paths below are proposals. Each row identifies the principal action, access, failure/empty behavior and the package which must establish it before linking to it.

| Surface and proposed paths | Role and action | Data or policy prerequisite | Empty, pending or denied behavior | Package / tests |
|---|---|---|---|---|
| /specialties, /clinics, /locations and their detail pages | Guest explores an approved category or facility | Published public fields and location/service assignments | Honest empty area, reset to directory. Unpublished slug returns safe 404. | UX-2 / T05, T21, UX05 |
| /for-providers, /pricing, /help, /contact, /about, /policies/* | Guest researches the product, contacts support or starts onboarding | Approved terms, staffed inbox, evaluated plans and real capabilities | Show launch information until there is a real next step. Emergency notice links to reviewed guidance. | UX-2 / UX04, UX13 |
| /register, /recover, /verify, /mfa | Patient/provider establishes or recovers verified access | Rate-limited identity, contact delivery and privileged MFA | Pending/retry, generic failure, expiry, preserved safe return. | UX-1/3 / T14, T25 |
| /book/[provider], /patient, /appointments/[ref], /account/preferences and /account/privacy | Verified patient confirms or requests, checks history and manages consent/data requests | Identity, snapshot, booking modes, change policies and patient ownership | Taken slot preserves valid selections. Unknown/private ref gets indistinguishable safe recovery. | UX-3 / T01, T07, T08, T16 |
| /pro/onboarding, /pro/profile/preview | Unpublished practitioner/owner submits and fixes profile | Case lifecycle, private evidence and human decision | Save draft, show missing information, quarantine and appeal without reviewer notes. | UX-4/5 / T05, T06, T15 |
| /pro/calendar, /pro/reception, /pro/appointments/new, /pro/patients | Assigned practitioner or receptionist books/checks in on scoped branch | Staff permissions, contact matching, audit, event-state engine | Agenda fallback, queue empty, collision recovery, no duplicate submissions. | UX-4 / T03, T09, UX08 |
| /pro/staff, /pro/branches, /pro/services, /pro/settings | Manager/owner configures and revokes access | Memberships, last-owner guard, services and per-branch policy | Explain revoked/unsaved/expired invitation. Preview downstream effects. | UX-4 / T14, T20 |
| /pro/billing, /pro/invoices, /pro/reports | Authorized owner/finance reviews plan, entitlements and invoices | Distinct subscription ledger and role-filtered reporting | Empty invoice history, grace/read-only, no paid receipt until reconciled. | UX-4 / T12, T13, T23 |
| /platform, /platform/verification/*, /platform/providers, /platform/practices | MFA-protected authorized reviewer/operator resolves queue | Publication gate, expiring evidence, append-only audit | No-case state, same-case race, denied document, suspension impact and confirmation. | UX-5 / T05, T06, T15, T20, T25 |
| /platform/appointments, /platform/subscriptions, /platform/support, /platform/audit, /platform/settings | Restricted operations, finance and audit roles resolve issues | Minimum metadata projections, short-lived privileged access, redaction | No details beyond remit. Empty, filtered, interrupted and restricted states. | UX-5 / T03, T20, T25 |
| /403, expired session, /offline, maintenance, route error boundaries and loading fallbacks | Any actor recovers safely | Auth failure taxonomy, incident owner and retryable server results | Public-only offline page. Retain safe search context. Require server confirmation for mutations. | UX-1/3/6 / T17, T18, UX12 |

Fixture-only screens, inaccessible handlers and unauthenticated projections are distinct in the [component inventory](component-inventory.md). Each proposed screen inherits shell loading, no-results, validation, dependency failure, offline and permission handling from the [component contracts](component-catalog.md). Public browsing is a new disclosure boundary. Switching off the existing directory guard cannot safely deliver it.

## Package 3A practice routes

| Entry | Access and behavior |
| --- | --- |
| `/practice/calendar` | Named staff, validated branch and practitioner scope. Day, week, month and agenda use the same bookings. |
| `POST /practice/calendar/export` | Same facility and practitioner scope. Audited daily CSV or print projection with four fields. |
| `/practice/staff` | Practice managers. Invitation, revocation, receptionist reassignment, ownership transfer and audit. Ownership actions require the named owner or intended successor. |
| `/practice/settings` | Practice managers. Branch identity, change policies, services, fees, duration, buffers and booking horizon. |
| `/doctor/availability`, `/admin/availability` | Scope-checked branch offering, recurring hours, special dates and bookable-time preview. |

[Local practice walkthrough and evidence](practice-operations.md)

## Package 3B billing routes

| Route | Audience and behavior |
| --- | --- |
| `/practice/billing` | Named practice owner. Enroll, review plan and usage, request a manual invoice, schedule a downgrade or cancellation, and browse history. |
| `/practice/billing/invoices/[number]` | Owning practice only. Read the issued price, submit transfer details, review exceptions, withdraw an unpaid invoice or open a verified receipt. |
| `/practice/billing/invoices/[number]/receipt` | Owning practice only. Branded, printable receipt for an independently verified transfer. |
| `/finance/subscriptions` | Separately assigned finance reviewer. Validate payment details against an independent statement. Assigned supervisors can suspend and restore a subscription with a reason. |
| `GET /api/billing/subscription`, `POST /api/billing/checkout` | Named owner, private responses. Checkout uses an idempotency key and a server-derived price to return an invoice. |

[Subscription rehearsal and evidence](practice-billing.md)

## Package 3C platform routes

| Route | Scope and purpose |
| --- | --- |
| `/platform/access`, `/platform/access/challenge`, POST `/platform/access/session`, `/platform/account` | Separate operator password and authenticator, recovery code, expiry, step-up and session revocation. |
| `/platform` | Overview limited to assigned responsibilities and practices. |
| `/practice/verification` | Named owner or responsible clinician submits, resumes or renews credentials and follows up affected visits. |
| `/platform/verification`, `/platform/verification/[id]`, POST/GET `/platform/verification/[id]/evidence` | Verification reviewer filters cases, claims a submission, requests a restricted one-time evidence view and records a decision. |
| `/platform/practices`, `/platform/providers`, `/platform/appointments` | Operations staff review branch, practitioner and appointment metadata within their assignments. |
| `/platform/subscriptions` | Finance operator reviews subscription totals, independent statement entries and adjustments. The legacy finance URL redirects here when governance is enabled. |
| `/account/support`, `/practice/support`, `/platform/support` | Named patient or staff member files a categorized report. A support operator claims, escalates and resolves it. |
| `/platform/content` | An operations colleague reviews versioned clinic FAQs for publication. |
| `/platform/audit`, POST `/platform/audit/export`, `/platform/settings` | Scoped audit search and CSV, security oversight, operator assignments and session revocation. |

[Operator walkthrough and evidence](platform-governance.md)
