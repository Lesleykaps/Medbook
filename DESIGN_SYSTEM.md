# MedBook design system

MedBook uses its existing mark and green brand direction. Public pages use selective editorial headings and a compact search-first layout. Operational pages use Inter and task-oriented headings. The implementation lives in `app/v2-refinement.css` alongside the existing V2 form styles; the public card and profile components are in `components/v2/`.

## Foundations

| Token | Use |
| --- | --- |
| Ink `#173b32` | Primary text and headings |
| Muted `#4c6258` | Supporting text |
| Accent `#135447` | Primary actions and active navigation |
| Line `#d9e4dc` | Quiet borders and dividers |
| Canvas `#f6f8f5` | Application background |
| Pale green `#eaf3ec` | Active/featured surfaces |

Use white for working surfaces. Prefer borders and spacing to shadows; restrict elevation to focused marketing examples and authentication cards. Body copy uses Inter; editorial public headings use the existing Spectral family. Workspace headings, tables, cards and controls use Inter. Layout widths are 1180 px for public pages and up to 1290 px inside the workspace content area. At 900 px the workspace rail becomes a horizontally scrollable navigation row. At 700 px, public two-column sections and booking panels stack.

## Reusable patterns

- Public navigation has Find care, MedBook Pro, Sign in and Create account. Authenticated V2 navigation exposes the correct workspace and Account. The public footer exposes discovery, booking recovery and policy routes.
- `WorkspaceFrame` supplies patient, Pro and admin navigation without duplicating apps. The admin MFA challenge remains a focused authentication screen.
- `PractitionerCard` shows only public database fields. Initials are the fallback when no photo exists; no fabricated image, location, review or qualification is shown. `PractitionerProfileView` renders both the public profile and the private owner preview, with booking disabled in preview.
- Primary actions have a minimum 42–46 px target. Links and buttons have visible focus from the existing foundations. Form fields retain labels, native validation and server feedback.
- Appointment status stays textual; pending requests and confirmed visits have separate headings. The patient dashboard prioritises the next visit. Pro overview prioritises today and pending requests. Admin overview prioritises verification, payment and support queues.
- Onboarding uses a real five-step progress value, saved sections and prominent correction/review states. The calendar offers day and week views using existing appointment data. Booking shows service, time and review progress and the recorded policy before submission.
- Empty discovery and appointment states give the next useful action. Operational feedback remains in `AuthCard` notices and errors. Loading is handled by route navigation; richer in-place loading treatment remains unverified.

## Accessibility and content

Keep the skip link, semantic headings, labelled forms, text status and keyboard operation. Avoid horizontal document overflow at 390 px and 768 px; navigation itself may scroll horizontally. Use real production data only on production pages. The isolated local screenshots use explicitly fictional records. The visual guide records actual local renders, including before/after examples, and is not a substitute for screen-reader or pilot acceptance.
