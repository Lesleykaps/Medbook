# MedBook identity and design system

The owner approved the calendar mark, teal palette, Plus Jakarta Sans, Inter and MedBook Pro identity for local UX-1 on 30 November 2026. The proposal below records the original review. [Runtime tokens](../../app/tokens.css) · [Approved assets](../../public/brand) · [Screen comparisons](evidence/compare.html)

**Owner review · UX-0.** Proposed direction **Calm Clinical Modernism**. Open the [local identity sheet](proposal/index.html) for the calendar mark, typography, colors and appointment labels. Its components use [semantic tokens](proposal/tokens.css). Approval covers identity and scope. Production use, health claims, provider photography and release have their own evidence requirements.

## Identity and voice

MedBook helps a patient find appropriate care and helps a practice run the appointment diary. Use **MedBook Zimbabwe** in public metadata, **MedBook Pro** for practitioners, reception and owners, and **MedBook Admin** for distinct platform governance. Proposed patient headline “Find the right healthcare provider for you.” Proposed practice headline “A simpler way to run your practice.” Link company details in the legal footer once the operating entity is confirmed.

The proposed [compact calendar mark](proposal/mark.svg) uses an open corner for a small plus. The [text lockup](proposal/wordmark.svg) and [one-color master](proposal/monochrome.svg) are editable vectors created for this review. The feature belongs inside a scheduling mark. Avoid a free-standing red cross, a regulator seal or a verification badge in the logo. Allow at least one binding-ring width of space. Check 16/24/32 px before finalizing. Review proposed [32 px favicon](proposal/icon-32.png), [192 px icon](proposal/icon-192.png) and [512 px icon](proposal/icon-512.png). Validate maskable safe zones and print legibility before UX-1 adoption. Trademark clearance and approval of the final letterforms remain open.

Use one primary action per decision. “Confirm appointment” commits an instant slot. “Request appointment” submits for approval. “Due at clinic” describes payment only. “Provider accepted” refers to an email service acknowledging the message. Explicitly say when an appointment is awaiting approval, a time is no longer available or an attempt needs review. Give a next action in each case. Naming a provider, outcome or clock estimate requires a current source. Use English initially. Plan human translation and wording review for Shona/Ndebele.

## Central token contract

| Semantic name | CSS value | Intended use |
|---|---|---|
| brand-900 | #103B3D | Wordmark, dark surface |
| brand-700 | #0F766E | Primary link, primary action |
| brand-800 | #115E59 | Hover or visited link |
| brand-50 | #EAF7F4 | Selected row or slot |
| canvas | #F7F9F8 | Page background |
| surface | #FFFFFF | Form, card or table |
| surface-muted | #F0F4F3 | Secondary panel |
| text-primary | #142C31 | Headings, active work |
| text-secondary | #475B63 | Labels and body copy |
| text-muted | #61737B | Metadata on approved backgrounds |
| border | #DCE5E4 | Decorative separators only |
| control-border | #788D90 | Essential visible input boundary |
| focus | #0F766E | Focus on a light surface |
| success | #166534 | Successful/verified state |
| success-bg | #ECFDF3 | Success surface |
| warning | #92400E | Action required |
| warning-bg | #FFFBEB | Pending surface |
| danger | #B42318 | Destructive/failed/cancelled |
| danger-bg | #FEF3F2 | Danger surface |
| info | #1D4ED8 | Informational notice |
| info-bg | #EFF6FF | Information surface |

Components consume role aliases for actions, selected rows, visited links, invalid form borders, disabled states, focus and statuses. The [reference CSS](proposal/tokens.css) contains the proposed values. Migrate existing care-, pf- and staff- styles through aliases in UX-1. Apply semantic text and an icon or accessible name where state is important. Appointment, payment, verification and delivery each have their own label map. Use light mode for P0.

### Contrast measured on proposed flat colors

Values below use relative luminance and the unrounded ratio for pass/fail. 4.5 is the normal-text threshold. Essential graphical controls need 3. This is a palette check. Component states, photography overlays and actual focus indicators need computed measurements. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

| Foreground / background | Ratio | Decision |
|---|---:|---|
| text-primary / canvas | 13.8462:1 | Meets normal text threshold. |
| text-secondary / surface | 7.1319:1 | Meets normal text threshold. |
| text-muted / surface | 4.9452:1 | Meets normal text threshold. |
| text-muted / canvas | 4.6768:1 | Meets normal text threshold. |
| text-muted / surface-muted | 4.4599:1 | Fails normal text. Use text-secondary on this background. |
| text-muted / brand-50 | 4.4999:1 | Fails normal text. Use text-secondary on this background. |
| surface / brand-700 | 5.4733:1 | Meets normal text threshold. |
| surface / brand-800 | 7.5835:1 | Meets normal text threshold. |
| brand-700 / surface | 5.4733:1 | Meets normal text threshold. |
| control-border / surface | 3.4934:1 | Meets 3:1 essential UI contrast. |
| control-border / canvas | 3.3039:1 | Meets 3:1 essential UI contrast. |
| control-border / surface-muted | 3.1507:1 | Meets 3:1 essential UI contrast. |
| border / surface | 1.2827:1 | Decorative only. Never the sole boundary of an input. |
| focus / canvas | 5.1763:1 | Meets 3:1 essential UI contrast. |
| success / success-bg | 6.7605:1 | Meets normal text threshold. |
| warning / warning-bg | 6.8370:1 | Meets normal text threshold. |
| danger / danger-bg | 6.0473:1 | Meets normal text threshold. |
| info / info-bg | 6.1580:1 | Meets normal text threshold. |

A primary button uses white text across normal, hover and pressed. Links have an underline in running prose. Selected navigation also has a bar or weight signal. Use a 3 px ring with 3 px offset on light surfaces, and a white ring with a dark separator on dark surfaces. Provide hover, pressed, selected, visited, focus-visible, disabled, invalid and pending. Disable a native control during a single in-flight submit and announce progress. Use persistent inline errors, field association and a retry path. Disabled-only tooltips cannot explain why a critical action is unavailable.

## Typography, spacing and surfaces

The self-hosted Inter and Plus Jakarta Sans faces use optional font loading. On a slow first visit the browser can display the system fallback immediately and use the brand fonts when available on a later navigation. The mobile homepage also serves a 15,642-byte version of the clinic photograph at the same aspect ratio as the original. [Font definitions](../../app/foundations.css) · [Responsive photograph](../../public/clinic-editorial-small.webp)

| Role | Desktop / phone | Weight and leading |
|---|---|---|
| Public H1 | 52–56 / 32–36 px | 650–700, 1.12–1.2 |
| Public H2 | 32–36 / 25–28 px | 600–650, 1.2–1.3 |
| Workspace H1 | 28–32 / 24–26 px | 600–650, 1.25 |
| Card H3 | 18–20 / 18 px | 600, 1.4 |
| Public body | 16–18 / 16 px | 400–500, 1.5–1.65 |
| Workspace body | 14–16 / 15–16 px | 400–500, 1.45–1.6 |
| Metadata | 12–13 / 13 px | 400–500, 1.5 |

Use Plus Jakarta Sans for public headings, Inter for body, inputs and workspace headings. Use tabular numerals for slots, fees, invoice numbers and clocks. Phone form controls use at least 16 px input text. Test zoom and long names. Local Latin variable WOFF2 subsets accompany the review sheet, with [Inter's license](proposal/inter-OFL.txt) and the [Plus Jakarta Sans license](proposal/jakarta-OFL.txt). The official font families and distribution licenses are recorded by Google Fonts. [Inter](https://fonts.google.com/specimen/Inter) · [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans)

Use a 4 px spacing base with 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80 and 96. Public sections use 64–96 px desktop, 40–56 px phone. Card padding 20–24 desktop, 16 phone. Radius 8 controls, 12 cards, 16 major editorial panels. Reserve pill geometry for concise status and removable filters. Use border-led separation, shadow on menus/overlays only. Lucide outline icons 18–20 px controls and 24 px navigation. Give icon-only controls an accessible name. Use 120–200 ms functional transitions and respect reduced motion.

Public reading width 60–75 characters, max container 1280, 24–32 px desktop gutters and 16 px on phones. Twelve desktop columns and four on phones. Workspace desktop rail 240–256 px (optional collapsed 64–72 px), 64 px top bar. Switch to explicit drawer and agenda on phones. Protect focused fields from sticky headers/actions and system keyboards. Target 44–48 px on touch, 36–40 px in dense desktop views. Test 320–1920 px and 200% zoom.

## Asset and content clearance

| Existing surface | Finding | Action and release evidence |
|---|---|---|
| [Brand component](../../components/booking/brand.tsx), [root fonts/title](../../app/layout.tsx) | Petal mark, DM Sans/Spectral and “Care workspace” conventions. | Inventory recognized assets, compare lockups, obtain written approval before switching. Sweep all shared shells and page-specific titles. |
| [Editorial and clinician image assets](../../public/), [demo portrait map](../../lib/booking/demo-portraits.ts) | Three editorial WebPs and seven named demo portraits. Named user screenshot uses initials. Provenance/consent to represent a provider cannot be established from a filename. | Maintain usage/rightsholder, date, license/release, consent scope and expiry register. Keep practice profile photos separate from stock editorial. Use initials when unknown. |
| [Image configuration](../../next.config.mjs) and older template components | Legacy remote hosts and illustrative data remain in source. | Confirm actual route imports. Limit remote sources as part of cleanup, remove orphaned mock datasets only after dependency proof. |
| [Email templates](../../scripts/booking-worker.mjs), calendar downloads, metadata and icons | Plain-text pilot templates are live code. No implemented approved calendar asset, manifest, rich public metadata or receipt identity. | Brand operational email from an authorized MedBook sender. Preserve minimal content. Generate factual document metadata and test offline/print. Keep older legal/invoice records historically accurate. |

Image direction favors consented Zimbabwean practice settings, natural light, eye-level composition and space for patients' search. Keep meaningful information in HTML when images fail or are disabled. Operational screens use agenda and table density, never background photos of providers. No real patient data, financial claims, testimonials, fabricated counts or unverified endorsements in samples. The proposal sheet contains examples of labels only.
