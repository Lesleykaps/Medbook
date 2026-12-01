# MedBook Modern Care handoff

The local implementation follows the 1 December 2026 frontend handoff. Review the populated marketplace at [localhost:3486](http://localhost:3486/) and the public prelaunch experience at [localhost:3487](http://localhost:3487/). The first environment uses an isolated fictional clinic directory. The second renders the application with publication disabled. Both bind to loopback.

## Review the four compositions

| Page | Desktop before and after | Phone before and after | Main change |
| --- | --- | --- | --- |
| Homepage | [Before](before-home-1440.jpg) · [After](after-home-1440.jpg) | [Before](before-home-390.jpg) · [After](after-home-390.jpg) | Editorial headline, curved consultation photograph, overlapping search panel, speciality tiles, city discovery and a product preview |
| Find a doctor | [Before](before-find-care-1440.jpg) · [After](after-find-care-1440.jpg) | [Before](before-find-care-390.jpg) · [After](after-find-care-390.jpg) | Compact search hero, visible search label, filterable fee and availability cards, separate profile and booking actions |
| Clinics | [Before](before-clinics-1440.jpg) · [After](after-clinics-1440.jpg) | [Before](before-clinics-390.jpg) · [After](after-clinics-390.jpg) | Architectural hero, combined clinic/service and city search, scoped facility cards with disciplines |
| MedBook Pro | [Before](before-for-providers-1440.jpg) · [After](after-for-providers-1440.jpg) | [Before](before-for-providers-390.jpg) · [After](after-for-providers-390.jpg) | Dark product hero, labelled fictional calendar, capabilities, plans, practice onboarding and FAQ |

The same pairs at 768 and 1024 pixels are alongside these images. Before images were captured from the running preceding release with fictional records. After images are candidate references for owner review. Approved visual baselines can be selected from these after sign-off.

## Routes and components

| Surface | Implementation and data contract |
| --- | --- |
| Marketplace | PatientFrame owns the patient/public navigation and session state. MobileNavigation uses a native modal dialog with focus restoration, Escape dismissal and page scroll lock. CareFooter links to the public care, practice and policy routes. |
| Home and discovery | DirectorySearch submits a GET request. DoctorResults and DoctorFilters preserve supported URL filters and resolve data through the existing publication or clinic scope. Names, locations, fees, policy and next availability come from the offering. Choose a time opens the existing booking entry so the server rechecks the slot. |
| Clinics | The clinic index filters the published projection by clinic, discipline or visit name and city. The city list comes from the current projection. ClinicList shows the fee and next available time. Clinic profile and provider links retain the existing scoped routing. |
| Pro and pricing | The public Pro layout shares navigation primitives. SetupLink follows the existing signup gate. PublicPlans renders the actual configured pricing state. Its calendar preview is an illustration of the product using fictional appointments. |
| Related screens | The profiles, booking, patient account, clinic, receptionist and administration shells inherit the shared UI type, identity, colors, controls and status treatments. Authentication uses an ivory surface and white form panel. Existing checkout steps, private menus, credential review and diary mutations remain in their original components. See the [route inventory](../route-inventory.md). |

[Profile](profile.jpg) · [Checkout](checkout.jpg) · [Sign in](sign-in.jpg) · [My appointments](patient-appointments.jpg) · [Doctor schedule](doctor-schedule.jpg) · [Reception](receptionist-reception.jpg) · [Clinic register](admin-appointments.jpg) · [Practice calendar](admin-calendar.jpg) · [Platform verification](platform-verification.jpg)

## Foundations and assets

- The semantic palette and sizes live in [tokens.css](../../../app/tokens.css). Forest is the primary action, ivory the editorial canvas, sage the supporting surface and lime the accent on dark panels. The effective control border is slightly darker than the reference swatch to meet the existing 3:1 contrast check against the workspace canvas.
- [Modern Care styles](../../../app/modern-care.css) define editorial composition, the directory cards, header and footer, typography, mobile layout and focus surfaces. Instrument Serif regular and italic are self-hosted Latin WOFF2 files from Fontsource under the bundled SIL Open Font License. Inter handles UI and numbers. Semantic status treatments retain text labels.
- The four-piece vector is constructed from rotated leaf forms around open central space. SVG mark, lockups, monochrome version, app icons and social preview are in the app assets. Final brand rights review belongs to the owner.
- The existing consultation photographs illustrate the marketplace. The generated clinic exterior illustrates the directory category. Cropped desktop and mobile WebP variants are decorative. Facility cards use an architectural icon for practices without approved images. The Pro calendar uses the repository's fictional diary screenshot with a visible demo caption.
- Search fields, filters and sorting use native form controls. Links and buttons retain distinct focus and hover treatments. The mobile navigation switches below 768px. Clinic and doctor results, search and the booking CTA stack on narrow screens. The existing reduced-motion rules remain active.

## Content and integration limits

There is no enabled public demo-request endpoint or verified public demo contact in this checkout. The Pro CTA therefore follows the signup configuration or opens practice sign-in. Documented help and invitation routes remain available. Public results require approved listings. New practices and unpublished records stay out of discovery. Public views show the next available time and hand off to the live picker. The directory projection does not supply a set of independently reservable slots. Location tiles use verified city text. Published facility photography, geocoding, authoritative opening status, live demo enquiries, paid-plan approval and consented testimonials require their own data or approvals.

[Prelaunch home](empty-home.jpg) · [Empty doctor directory](empty-find-care.jpg) · [Empty clinics](empty-clinics.jpg) · [Directory error](directory-error.jpg) · [Offline](offline.jpg)

## Verification and rollback

The [browser matrix](checks.json) records widths, horizontal overflow, automated accessibility rules and public interactions. [Journey evidence](journeys.json) records signed-in roles, failure states and cold mobile lab samples. The scripts are [visual checks](../evidence/modern-care.cjs) and [journey checks](../evidence/modern-care-journeys.cjs). They use Playwright, axe-core, local fictional accounts and three loopback origins. The error origin uses an intentionally unreachable local directory service. Production traffic, real patients, live payment transactions and outbound communications are outside this rehearsal.

### Cold mobile measurements

Three fresh Chrome contexts per route used a 390-pixel viewport, disabled browser cache, 4× CPU slowdown, 150 ms network latency and a 1.6 Mbps download limit. The local review database contained published fictional offerings. The clinic page streams its hero before the directory query completes.

| Page | Largest Contentful Paint, range across three runs | Largest observed layout shift score (CLS) |
| --- | ---: | ---: |
| Home | 2,096–2,256 ms | 0 |
| Find a doctor | 1,564–1,612 ms | 0 |
| Clinics | 1,608–1,760 ms | 0 |
| MedBook Pro | 1,916–2,140 ms | 0 |

All twelve lab measurements met the 2.5-second LCP and 0.1 CLS targets. Field p75 LCP, INP and CLS require representative traffic. The browser runs also checked reflow at the viewport equivalent of 200% zoom, forced colors, and reduced motion. Physical iOS and Android devices and a manual screen-reader walkthrough remain owner-review items.

### Change and regression summary

Public page changes are in the home, clinic index, doctor results and public Pro routes. Shared components cover the navigation drawer, patient header, Pro header and footer. Brand files include the mark, wordmarks, install icons, social preview, locally served editorial font and responsive clinic photograph. Public-home and provider-onboarding expectations refer to the new composition. Browser checks and screenshots accompany the implementation.

Chrome, Firefox and WebKit passed 48 route/viewport checks and three navigation and search journeys. No horizontal overflow was detected. Sixteen axe scans reported zero violations within the configured WCAG rules. Keyboard checks exercised forward and reverse navigation, Escape and focus restoration.

The optimized build, ESLint, 107 domain tests, guest homepage protection and both public discovery tests passed. The two-clinic registration rehearsal verified email, return to the chosen doctor, booking at both clinics, switching visits and restricting each clinic's diary exports to its own records. Its 35 screen checks passed. The three cold mobile checkout LCP samples were 1,716, 1,640 and 1,640 ms.

The provider-onboarding rehearsal passed from the mobile navigation through pricing, email verification, private practice setup, independent credential review and the first bookable listing. The signup entry was also exercised in Firefox and iPhone WebKit emulation.

Use the normal project build, lint, typecheck, domain, public-home, discovery, provider-onboarding and patient-registration commands to reproduce functional checks. To return to the previous design, use a separate checkout of release bd09cc1 and rebuild it. The frontend package has no database migration or production settings changes. Preserve the review branch when comparing builds.
