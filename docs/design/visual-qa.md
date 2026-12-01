# Visual, accessibility and performance baseline

## PRD v2 review candidate

The subsequent release adds phone and desktop captures for waitlists, consultation receipts, practice reporting, retention reviews, messaging preferences, staff security and printable booking links. The current verification report includes five viewport widths, browser journeys and cold mobile timings. [Candidate results](candidate-checks.md) · [Candidate screenshots](evidence/candidate) · [Earlier practice calendar](evidence/practice/calendar-week-390.png)

## Stage 3D candidate

The release sweep adds full-page tablet captures and measures reflow and automated accessibility across the public marketplace, verified checkout, patient appointments, practitioner, receptionist, owner and operator workspaces. Earlier phone and desktop before-and-after captures remain available in each package guide. The current release assessment distinguishes emulated journeys from observed use on clinic devices. [Current assessment](release-qa.md) · [Current tablet images and browser results](evidence/release)

## Initial capture

Review the same fictional journeys at the same capture widths in the local UX-1 build. The original measurements below remain the comparison baseline. [Interactive before-and-after gallery](evidence/compare.html) · [UX-1 results and limitations](ux1-foundations.md)

The original set contains **25 states, 75 full-page screenshots, eight layout widths and 50 axe runs** from b70eba8. The release sweep and individual package guides contain the later application captures. The brand proposal records the design direction approved between those rounds. [Brand proposal](proposal/index.html)

### Contact sheets

[Public and patient, desktop](evidence/checks/contact-desktop-patient.png) · [Public and patient, phone](evidence/checks/contact-mobile-patient.png) · [Clinic and demo, desktop](evidence/checks/contact-desktop-staff.png) · [Clinic and demo, phone](evidence/checks/contact-mobile-staff.png). These reviewed sheets emphasize the first viewport. The table links to full pages.

### Conditions and evidence

Chrome 158.0.8127.37, Windows, Africa/Harare. Regular 390×844, 768×1024 and 1440×900 CSS-pixel browser viewports, full-page PNG at each capture. Extra layout reads at 320, 360, 1024, 1280 and 1920 px. Reduced motion enabled. Representations are resized desktop browser windows, not physical devices. A fresh local PostgreSQL clinic had three named synthetic accounts and one persisted pay-at-clinic booking. Preview-only sample pages were opened after the real role checks, using a separate local demo identity. External URLs and remote image fetches were blocked. [Capture harness](evidence/capture.cjs) · [Main per-viewport measurements](evidence/checks/before-browser.json) · [Return-link measurements](evidence/checks/before-return-links.json)

The “small” column is visible interactive elements with a measured bounding box under 44 CSS px in either dimension at 390 px, divided by visible controls. It is a triage count. Individual links, adjacent labels, native controls, effective hit areas and WCAG spacing exceptions need manual assessment. Overflow shows viewport→document width in pixels.

| State and actor | Before images by width | Small / controls | Page overflow | Visual review and disposition |
|---|---|---:|---|---|
| 01-home · guest | [390](evidence/before/01-home-mobile.png) · [768](evidence/before/01-home-tablet.png) · [1440](evidence/before/01-home-desktop.png) | 4/17 | None | Search and follow-on location message below the photographic hero. Signed-out specialty choices lack verified inventory. |
| 02-sign-in · guest | [390](evidence/before/02-sign-in-mobile.png) · [768](evidence/before/02-sign-in-tablet.png) · [1440](evidence/before/02-sign-in-desktop.png) | 2/5 | None | Visible labels and a straightforward form. Recovery, verified patient registration and privileged MFA are absent. |
| 03-activation · guest | [390](evidence/before/03-activation-mobile.png) · [768](evidence/before/03-activation-tablet.png) · [1440](evidence/before/03-activation-desktop.png) | 2/5 | None | Invitation activation works. Narrow desktop form leaves large unused right column. Clarify an expired invite’s next step. |
| 04-not-found · guest | [390](evidence/before/04-not-found-mobile.png) · [768](evidence/before/04-not-found-tablet.png) · [1440](evidence/before/04-not-found-desktop.png) | 2/2 | None | Branded recovery link. Access denied, offline and session expiry need their own safe outcomes. |
| 05-patient-home · patient | [390](evidence/before/05-patient-home-mobile.png) · [768](evidence/before/05-patient-home-tablet.png) · [1440](evidence/before/05-patient-home-desktop.png) | 8/17 | None | Signed-in patient lands on the discovery hero again. Give upcoming care and messages a distinct overview. |
| 06-empty-visits · patient | [390](evidence/before/06-empty-visits-mobile.png) · [768](evidence/before/06-empty-visits-tablet.png) · [1440](evidence/before/06-empty-visits-desktop.png) | 3/8 | None | Honest first-booking empty state with a working Find a doctor action. Retain. |
| 07-directory · patient | [390](evidence/before/07-directory-mobile.png) · [768](evidence/before/07-directory-tablet.png) · [1440](evidence/before/07-directory-desktop.png) | 6/19 | None | Desktop filters and result list are legible. Phone shows the full filter form before any result. |
| 08-empty-search · patient | [390](evidence/before/08-empty-search-mobile.png) · [768](evidence/before/08-empty-search-tablet.png) · [1440](evidence/before/08-empty-search-desktop.png) | 5/17 | None | Zero doctors and reset action are truthful. On phone the filter form pushes the recovery message down. |
| 09-profile · patient | [390](evidence/before/09-profile-mobile.png) · [768](evidence/before/09-profile-tablet.png) · [1440](evidence/before/09-profile-desktop.png) | 19/24 | None | Initials and clinic details work without a photo. Missing verification provenance and prior-to-submit policy. |
| 10-booking-review · patient | [390](evidence/before/10-booking-review-mobile.png) · [768](evidence/before/10-booking-review-tablet.png) · [1440](evidence/before/10-booking-review-desktop.png) | 19/24 | None | Review shares the profile page. On phone date/time options and summary are separated by scrolling. |
| 11-confirmation · patient | [390](evidence/before/11-confirmation-mobile.png) · [768](evidence/before/11-confirmation-tablet.png) · [1440](evidence/before/11-confirmation-desktop.png) | 5/10 | None | Confirmation has persisted reference, amount and due-at-clinic state. Add explicit next steps and private calendar export. |
| 12-patient-visits · patient | [390](evidence/before/12-patient-visits-mobile.png) · [768](evidence/before/12-patient-visits-tablet.png) · [1440](evidence/before/12-patient-visits-desktop.png) | 5/10 | None | Reference and status present. Patient can cancel, cannot self-reschedule. No account-level preferences. |
| 13-cancel-dialog · patient | [390](evidence/before/13-cancel-dialog-mobile.png) · [768](evidence/before/13-cancel-dialog-tablet.png) · [1440](evidence/before/13-cancel-dialog-desktop.png) | 5/12 | None | Cancellation names visit and consequence. Escape/focus restoration worked. Retain safe default and explicit final action. |
| 14-practitioner-schedule · doctor | [390](evidence/before/14-practitioner-schedule-mobile.png) · [768](evidence/before/14-practitioner-schedule-tablet.png) · [1440](evidence/before/14-practitioner-schedule-desktop.png) | 12/21 | None | Day and selected detail agree with patient record. Small block/open controls and crowded phone date strip deserve larger targets. |
| 15-reception-register · clinic admin | [390](evidence/before/15-reception-register-mobile.png) · [768](evidence/before/15-reception-register-tablet.png) · [1440](evidence/before/15-reception-register-desktop.png) | 4/9 | None | Clinic register shows the shared reference and balance. Phone metric wrapping crowds value and label. No assisted booking/check-in. |
| 16-doctor-hours · doctor | [390](evidence/before/16-doctor-hours-mobile.png) · [768](evidence/before/16-doctor-hours-tablet.png) · [1440](evidence/before/16-doctor-hours-desktop.png) | 41/45 | None | Weekly editor is functional. A phone user encounters many small select/remove/add controls before completing a schedule. |
| 17-clinic-hours · clinic admin | [390](evidence/before/17-clinic-hours-mobile.png) · [768](evidence/before/17-clinic-hours-tablet.png) · [1440](evidence/before/17-clinic-hours-desktop.png) | 41/45 | None | Similar mobile overload for clinic admins. Show branch/clinician context and split-shift changes more clearly. |
| 18-cancelled · patient | [390](evidence/before/18-cancelled-mobile.png) · [768](evidence/before/18-cancelled-tablet.png) · [1440](evidence/before/18-cancelled-desktop.png) | 4/9 | None | Persisted cancelled visit moves to history, with voided payment distinguished from appointment status. |
| 19-demo-switch · loopback demo | [390](evidence/before/19-demo-switch-mobile.png) · [768](evidence/before/19-demo-switch-tablet.png) · [1440](evidence/before/19-demo-switch-desktop.png) | 2/3 | None | Explicit switch works only in loopback demo. Named clinic users cannot use it to become another role. |
| 20-demo-earnings · loopback demo doctor | [390](evidence/before/20-demo-earnings-mobile.png) · [768](evidence/before/20-demo-earnings-tablet.png) · [1440](evidence/before/20-demo-earnings-desktop.png) | 7/11 | 320→369, 360→369, 390→394 | Illustrative earnings and CSV marked sample. Phone overflows. No audited ledger behind the figures. |
| 21-demo-settings · loopback demo doctor | [390](evidence/before/21-demo-settings-mobile.png) · [768](evidence/before/21-demo-settings-tablet.png) · [1440](evidence/before/21-demo-settings-desktop.png) | 8/26 | 320→369, 360→369, 390→394 | Settings shown as local sample and edits are transient. Phone overflows. Cannot count as a saved clinic profile. |
| 22-demo-roster · loopback demo admin | [390](evidence/before/22-demo-roster-mobile.png) · [768](evidence/before/22-demo-roster-tablet.png) · [1440](evidence/before/22-demo-roster-desktop.png) | 18/35 | 320→405, 360→405, 390→430 | Fixture roster and local edits. Navigation/table overflow on phones. Replace only alongside real membership authorizations. |
| 23-demo-analytics · loopback demo admin | [390](evidence/before/23-demo-analytics-mobile.png) · [768](evidence/before/23-demo-analytics-tablet.png) · [1440](evidence/before/23-demo-analytics-desktop.png) | 3/8 | 320→405, 360→405, 390→430 | Illustrative trends with a chart period picker. Table colored text fails contrast. Phone overflows. |
| 24-cancelled-link · patient | [390](evidence/before/24-cancelled-link-mobile.png) · [768](evidence/before/24-cancelled-link-tablet.png) · [1440](evidence/before/24-cancelled-link-desktop.png) | 4/9 | None | A saved link to the cancelled visit incorrectly labels a voided pay-at-clinic balance as a test payment. |
| 25-register-bookmark · clinic admin | [390](evidence/before/25-register-bookmark-mobile.png) · [768](evidence/before/25-register-bookmark-tablet.png) · [1440](evidence/before/25-register-bookmark-desktop.png) | 4/9 | None | Stale saved reference silently opens the first authorized appointment in the filtered register. Require an explicit user selection. |

## Accessibility and interaction checks

- Chrome axe-core scanned WCAG 2/2.1 A/AA and 2.2 AA tags at 390 and 1440 for each captured state. Only the demo analytics screen returned an automated violation rule: color-contrast, 14 nodes at 390 and 20 at 1440, including the third column in the first table row. See the JSON for examples, tool help URLs and incomplete checks. Fix or retire the sample surface before any reuse. Zero reported violations on the other sampled states do not establish conformance.
- Across eight widths, the 21 regular/role-switch states fit their layout viewport. Four local demo workspaces exceeded the document width at 320, 360 and 390. Named-role clinic screens still have tap-area issues. The doctor and clinic hours editors each had 41 measured controls below the preferred target at 390. Inspect the actual input, label and adjacent remove actions and retest a user editing two split shifts with touch.
- The keyboard first Tab reached Skip to content. Enter moved to its target. Escape dismissed the cancellation alert dialog and restored focus to its trigger. Genuine patient sign-in, confirmed appointment, clinician/register detail, cancellation, sign-out and guest/wrong-role recovery worked. Dedicated error/expired/offline states, the complete keyboard order, screen-reader announcements, drag alternatives and actual 200% browser zoom need UX-1/6 evidence.
- Visual review identified other issues that axe cannot determine: repeated discovery hero for the signed-in patient, phone filters pushing down results, one long profile/checkout surface, and wrapped register metrics. The help, pricing, practice owner, platform verification, SaaS billing, public approved profile, manual request and reception check-in screens do not exist. Capture them after the corresponding packages. Local demo earnings and the clinic register cannot substitute for billing or platform governance.
- Target 4.5:1 normal text, 3:1 large text/essential components, 44–48 px phone controls and visible unobscured focus. The proposed muted-text pairing fails on two tinted surfaces, including a pair that rounds to 4.50. The [brand guide](brand-guidelines.md) records unrounded decisions and safe substitutions. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Slow mobile navigation

Three cold Chrome samples per route on loopback using network emulation of 1.6 Mbps down, 0.75 Mbps up, 150 ms latency, 4× CPU slowdown, mobile viewport 390×844. Cache disabled. CDP response bodies were gzip-compressed for comparable JavaScript totals, including fetched script chunks through network idle. These values are a lab loading proxy. Hosting compression, prefetch, device performance and field distributions may differ. 1 KB here is 1,000 bytes.

| Route | LCP trials, ms | CLS min–max | HTML TTFB range, ms | JS gzip | PRD check |
|---|---|---|---|---|---|
| / | 2188 / 2136 / 2156 | 0.02218–0.02218 | 155.9–157.8 | 232.3 KB | Exceeds 200 KB by 32.3 KB. Reduce public client code/prefetch and remeasure. |
| /access | 912 / 952 / 968 | 0.00000–0.00005 | 155.7–157.8 | 136.5 KB | Within 200 KB in this test. |

The unoptimized current homepage hero file is 68,390 bytes, within the proposed 180 KB mobile ceiling. Add responsive candidates and measure actual transfer and layout on an entry-level phone. Median LCP and CLS fit navigation targets in this run. INP, field p75, authenticated API p95, production availability and pilot concurrent load were not established by these tests. Record interaction latencies separately and sample approved aggregate field data only. [Core Web Vitals](https://web.dev/articles/vitals)

## Cross-browser and usability

Chrome exercised the full synthetic journey. Firefox 159.0, Edge 158.0.4370.45 and WebKit 27.2 each opened the homepage, signed in a named patient and verified the saved visit. WebKit on Windows is an engine check. Physical Safari/iOS, Android Chrome, low-end handset, VoiceOver, TalkBack, NVDA, zoom/text scaling, complete keyboard calendars and the observed 5-patient/3-staff pilot remain open.

## Repeating and comparing

The billing rehearsal compares the earlier practice settings and missing billing route with the owner’s dashboard, invoices, receipt and independent finance queue. [Billing screens and acceptance evidence](practice-billing.md)

The governance rehearsal compares the former clinic-only finance access and missing operator and submission screens with the MFA-protected operator workspace and practice credential flow. It follows a credential across both workspaces and the public profile. [Governance screens and acceptance evidence](platform-governance.md)

The practice operations review pairs the earlier practitioner diary, availability editor and reception screens with the branch calendar, staff and service screens. Its isolated browser rehearsal follows a new service from exceptional opening hours through a patient booking to both staff diaries. [Screenshots and practice regression results](practice-operations.md#screens-and-regression-evidence)

The reception rehearsal compares the prior appointment register with the daily queue, captures booking and attendance under four sign-ins, and records the message follow-up and timing screens. [Reception evidence](reception-and-messaging.md#screenshots)

The UX-3 guide pairs the preceding signed-in landing page, sign-in, booking and appointment register with their local replacements. It includes the patient receipt, mobile change flow and the same revised booking in the practitioner and clinic views. [Screenshots and patient regression results](ux3-patient-portal.md#screenshots)

The UX-2 discovery walkthrough pairs guest and patient homepage baselines with the new captures and indexes the new clinic and speciality screens. The local browser checks cover phone, tablet and desktop widths, clinic sign-in and booking through to the staff views. [UX-2 discovery evidence](ux2-home-discovery.md#visual-review)

Build the baseline first, then run **node --import tsx docs/design/evidence/capture.cjs** from the checkout with matching Chrome and Playwright browser binaries available. Set MEDBOOK_AUDIT_PLAYWRIGHT to an installed playwright-core module if the local audit tool cache is absent. Set MEDBOOK_AUDIT_RETURN_LINKS=1 for the two supplementary deep-link scenarios, which write a separate JSON result and preserve the primary capture. The recorded local harness uses playwright-core 1.65.1 and axe-core 4.11.3. It creates its own loopback database, rejects external browser requests and ends its processes. An exit-zero run has a finished timestamp and an empty warnings list. Retain the baseline and source commit when upgrading browser engines.

For implemented packages run the same harness against that checkout with **MEDBOOK_AUDIT_SET=after**, updating route selectors intentionally if the UI changes. Record new flows per real role and missing state, including billing/verification. Pair filenames by scenario/width. Stabilize synthetic time and normalize changing references/dates for pixel diff only, preserving original PNGs and functional assertions. Inspect every material difference, log route/viewport/state/owner/fix and get human approval. A proposal image or blank placeholder cannot satisfy UX16.
