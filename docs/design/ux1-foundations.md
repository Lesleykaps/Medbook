# Local UX-1 foundations

On 30 November 2026 the product owner approved the calendar mark, teal identity, Plus Jakarta Sans, Inter and MedBook Pro naming for local implementation. The implementation candidate is `6a4412c` on `codex/ux1-foundations`. The UX-0 baseline application is `b70eba8` and the audit and proposal are preserved at `fcacaee`. The next marketplace package depends on a publishable provider record and clinic approval. Staging and production each require a separate release decision. [Screen comparison](evidence/compare.html) · [Implementation roadmap](../medbook-implementation-roadmap.md)

## What changed in the booking journey

- A visitor can search from the homepage, sign in to their clinic, activate an invitation or return to their appointments. The search term survives sign-in. Signed-in patients see specialities from their clinic roster. Anonymous visitors see the sign-in requirement before submitting a search. [Homepage](../../app/page.tsx) · [Search](../../components/booking/directory-search.tsx)
- An invited patient, practitioner and clinic administrator sign in independently. One fictional clinic booking was created through the patient flow and opened by reference in the practitioner agenda and clinic register. All three showed the same reference and pay-at-clinic state. After cancellation the original patient link showed “No payment is due at the clinic.” The database recorded the appointment as cancelled and the payment as void. [Browser journey](evidence/checks/after-browser.json) · [Return-link evidence](evidence/checks/after-return-links.json)
- Previously, a stale clinic register link selected the first available patient's record. The original build reproduced this in a failing assertion. Each staff view now shows an unavailable state for a missing reference. Choosing a valid row opens its own appointment. The original patient link to a cancelled clinic booking also previously described a test payment. [Before return-link evidence](evidence/checks/before-return-links.json) · [Staff selection](../../components/booking/staff.tsx) · [Payment copy](../../lib/booking/types.ts)

## Routes and access

| Entry | UX-1 behavior | Access and data source |
|---|---|---|
| `/` | Public masthead, visible sign-in, search before imagery on mobile, invitation and appointment entry points | Guest homepage needs no database connection. Signed-in directory and category data are scoped to the patient’s clinic workspace. |
| `/access`, `/access/activate`, unavailable page | Shared access form, associated hints, error notices, keyboard and recovery actions | Uses existing authentication endpoints, signed session, single-use invitation and allowed return destination. |
| `/doctors`, `/doctors/[slug]`, `/appointments` | Patient navigation, native search filters, real bookable times, shared appointment/payment states and corrected cancellation message | Existing patient role and workspace checks, server booking actions, persisted appointment references and payment rows. |
| `/doctor/schedule`, `/doctor/availability` | MedBook Pro rail or mobile drawer, practitioner and clinic context, agenda and managed hours | Existing practitioner role and permissions. A new read-only query obtains the assigned clinic's display name. |
| `/admin/appointments`, `/admin/availability` | MedBook Pro clinic register and hours, current clinic context, scoped navigation | This pilot role is a clinic administrator. It retains existing workspace checks. If a single clinic name cannot be determined, the heading reads “Clinic workspace”. |
| `/workspace` and illustrative staff pages | The role picker, sample roster, settings, earnings and analytics keep their loopback restrictions. The sample heatmap and touch controls use the shared palette and target sizes. | Named clinic accounts are redirected to their authorized work area. Fixture data is labeled in the local preview. |
| `/preview/foundations` | MedBook Admin shell with a functional component gallery, validation, saved state, reset and mobile navigation | Loopback host and `MEDBOOK_LOCAL_PREVIEW=1` are required. Vercel deployments are excluded. The gallery uses page-local state, has no account mutation and is marked noindex. Privileged operational queues belong to UX-5. |
| `/manifest.webmanifest`, `/opengraph-image.png`, `/brand/*`, `/fonts/*` | Public brand assets and share image. Installed fonts include their OFL notices. | Static, public, and free of appointment details. The manifest uses browser display. |

The clinic name query reads after role validation. The web reuses existing booking, payment, email and availability services. This package has no schema migration. Production records, integrations, domains and deployment settings were outside the local change. [Clinic context lookup](../../lib/booking/store.ts) · [Session and role guards](../../lib/booking/session.ts)

## Runtime components

| Family | Implementation and contract |
|---|---|
| Identity and layout | Public and patient navigation share the calendar lockup and appropriate destinations. Clinic users see MedBook Pro. The separate MedBook Admin shell appears in the local gallery. The 240 px rail switches to a native modal drawer below 1024 px. Escape closes it and returns focus. [Brand](../../components/booking/brand.tsx) · [Patient shell](../../components/booking/patient-frame.tsx) · [Workspace shell](../../components/ui/workspace-chrome.tsx) |
| Tokens and type | Plus Jakarta Sans for public and editorial headings, Inter for body text and dense operational screens. Semantic CSS covers brand, surfaces, text, borders, focus, actions, text-labeled states and motion. The two lighter chart steps preserve legible numerals across the sample heatmap. [Tokens](../../app/tokens.css) · [Shared styles](../../app/foundations.css) · [Brand assets](../../public/brand) |
| Forms and navigation | Shared action button, action link, text field, switch and skip link. The text field associates hints and errors with its native input. Search and filtering use native controls and normal GET navigation. The switch supports keyboard operation. [Primitives](../../components/ui/foundations.tsx) · [Search controls](../../components/booking/directory-search.tsx) |
| Feedback and data | Shared chip and notice, form error and success examples, loading indicator, retry boundary and real browser offline notice. The app reads the saved booking outcome from the server. Offline copy directs patients to check the saved result when they reconnect. All roles use the same appointment and payment labels. The pilot retains CAT and US$ formatting. [Visit status](../../components/booking/visit-status.tsx) · [Offline notice](../../components/ui/offline-notice.tsx) · [Formatters](../../lib/booking/types.ts) |
| Component preview | Submit a blank label to focus the invalid field, save an example, reset it, and navigate the drawer or sections. The preview illustrates status text, loading, empty and success/error states using fictional content. [Gallery](../../app/preview/foundations/page.tsx) · [Form examples](../../components/ui/foundation-examples.tsx) |

## Regression evidence

The test fixture starts a fresh loopback PostgreSQL cluster and uses separate synthetic identities. Email runs in preview mode and the browser booking uses pay at clinic. The comparison viewer opens locally and loads two selected images at a time. [Before and after by screen and width](evidence/compare.html)

**27 states, 81 after screenshots, 216 layout checks and 54 automated accessibility scans.** All eight widths from 320 through 1920 px stayed within the page bounds. The baseline contained 12 page-width overflows in four local demo views. Axe reported zero violations in the candidate scans. Every measured interactive control had a target or associated label of at least 44 × 44 CSS px at 320, 360, 390 and 768 px. [Recorded measurements](evidence/checks/ux1-verification.json)

| Public route | Median mobile LCP before → after | Largest candidate layout shift (CLS) | Median gzip JavaScript before → after |
|---|---|---|---|
| `/` | 2.16 s → 1.86 s | 0.058 | 232.3 KB → 175.0 KB |
| `/access` | 0.95 s → 1.29 s | 0.000 | 136.5 KB → 138.9 KB |

Both public routes met the 200 KB initial JavaScript budget in the local runs. The homepage used 57.3 KB less JavaScript than the baseline. The sign-in page used 2.5 KB more. Compare the per-trial timings when interpreting the sign-in median. [Raw baseline](evidence/checks/before-browser.json) · [Raw candidate](evidence/checks/after-browser.json)

| Check | Result and scope |
|---|---|
| Build and repository checks | The production-mode build, lint and TypeScript checks passed locally. The isolated suite passed all 30 tests, including booking concurrency, clinic scoping, weekly hours, payment and email state and the new token and payment-copy regression tests. The separate guest HTTP smoke test passed. |
| Browser workflows | Keyboard skip, sign-in return destination, native filters, booking, matching staff detail, cancellation and sign-out. The local gallery exercises validation, save/reset, focus return from the drawer and offline/online recovery. Both staff navigation configurations were exercised. The independently authenticated patient flow was also exercised in Firefox, Edge and WebKit. [Full results](evidence/checks/after-browser.json) |
| A11y scope | Automated WCAG A/AA scans ran at 390 and 1440 px. Token tests cover normal text at 4.5 to 1 and control/focus boundaries at 3 to 1. A fresh Chromium profile applied actual 200% browser zoom to ten public, patient and staff views, in addition to the gallery’s CSS zoom check. See the saved viewport measurements. Axe flagged contrast and focus inside aria-hidden regions for manual inspection in some states. Screen-reader task completion and physical-device testing still require manual acceptance. [Contrast minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [Target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) |
| Performance method | Three cold Chromium mobile runs per public route, 150 ms simulated latency, 1.6 Mbps down and 4× CPU slowdown. Reported JS is recompressed gzip for observed JavaScript; 1 KB is 1,000 bytes. Field p75, INP, hosted cache behavior and load-test p95 are open at UX-6. [Measurement guidance](https://web.dev/articles/vitals) |
| Visual comparison | Mobile, tablet and desktop images cover existing screens, including validation, no results, cancellation, the original return link, a stale staff link and the two local gallery states. Comparative images are independent synthetic runs. Identifiers and appointment dates can differ between the baseline and candidate. |

## Package acceptance and remaining work

| PRD area | Local UX-1 decision |
|---|---|
| UX01, UX13 · Routes and branding | Shared identity and navigation are implemented on existing routes. The hero, guest sign-in, favicon, public metadata and share card use the new identity. Legal/support, acquisition, approved listings and provider publication belong to UX-2. |
| UX02–04 · Reflow, keyboard and system states | Eight layout widths, browser zoom, native controls, focus restoration, offline notices and empty/error states were exercised locally. Manual assistive-technology and device checks remain open. |
| UX05–07, UX15 · Discovery, booking and forms | Scoped filters and URL parameters work. The same persisted appointment and payment are shown to all three roles. Unit/integration tests cover booking conflicts and idempotency. Later patient work includes interrupted multi-step recovery, booking by request, policies and new account flows. |
| UX08–11 · Reception, multi-location, verification and entitlements | Single-workspace register, assigned-doctor context and existing schedule controls work. Dedicated reception check-in, multi-location permissions, reviewer decisions, billing and subscription grace require their own server workflows. UX-4 and UX-5 own the corresponding screens. |
| UX12, UX17 · Access and gated features | Guest and wrong-role redirects, sign-out, named accounts' demo restrictions and gallery access were exercised. The full tenant, session-expiry, privileged MFA and entitlement matrices remain release gates. |
| UX14, UX16, UX18–19 · Speed, images and regression | Measured local public-page transfers, cross-browser smoke, screenshot comparisons and the pilot regression suite are recorded above. Hosted load, field metrics, physical iOS/Android and Safari on hardware remain open. |
| UX20 · Real clinic usability | The pre-rebrand clinic rehearsal remains useful pilot context. The new flows still require observed patient and clinic staff sessions before rollout. |

**Release decision.** Local UX-1 is available for product review. A public provider record, clinic-approved publication and consent rules, privacy sign-off, role/tenant hardening and operational recovery are prerequisites for broader access. Recurring backups remain paused by owner instruction. All writes and screenshots used isolated local fixtures. [Launch gates and owners](release-report.md) · [Product gaps](../medbook-audit.md)

## Local review and rollback

Open the comparison viewer for an offline review. To use the app with a local fixture, run `npm run dev` from the checkout, open the printed loopback address, then visit `/preview/foundations`. The patient, practitioner and clinic administrator routes retain their sign-in checks. The demo role switcher is available only in local preview.

On loopback the new staff rail is the default. Set `MEDBOOK_PRO_NAVIGATION=0` to use the previous header layout or `1` to opt into the rail. Either setting uses the same role checks and appointment store. To reproduce the complete pre-foundations presentation, use the prior release or a separate checkout of `b70eba8`. The visual rollback requires no database restore. [Flag implementation](../../lib/booking/presentation.ts) · [Capture harness](evidence/capture.cjs) · [Browser zoom check](evidence/zoom.cjs)
