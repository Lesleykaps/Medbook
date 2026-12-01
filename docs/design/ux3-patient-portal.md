# UX-3 patient portal and appointment lifecycle

The local patient portal connects a booking to its clinic diary, payment and appointment updates under one reference. The review uses fictional accounts and an embedded PostgreSQL database on this computer. A patient who signs in lands on their care overview. Someone following an appointment or checkout link returns to that destination after signing in. [Open the local patient portal](http://localhost:3476/patient)

## Try one appointment in three roles

The rehearsal left **MB-5C31A06EE708** confirmed for **1 December 2026 at 10:00 CAT**. It was visible to all three named accounts at handoff. Once that time has passed, use any future time to repeat the exercise. [Open this appointment](http://localhost:3476/appointments/MB-5C31A06EE708)

1. Open the patient portal in a private window. Sign in as **Ruva Dube** using the email and password in the local patient file. Select **View appointment** to see Dr. Farai Mutasa, Borrowdale Dental Practice and the US$40 due at clinic. [Fictional patient sign-in details](../../.medbook/design-review/portal-patient.json)
2. Select **Add to calendar** and open the downloaded file. The calendar entry is titled **Appointment** and contains the time. If you move the visit, download the revised file to update your calendar. The portal always shows the current booking.
3. Select **Reschedule**, pick an available date and time, review the old and new times, then confirm. Check the receipt and visit history. Use separate browser profiles for the Borrowdale **doctor** and **admin** accounts. Find the same reference in each schedule and compare the time and payment. [Staff sign-in details](../../.medbook/design-review/fictional-accounts.json) · [Doctor schedule](http://localhost:3476/doctor/schedule) · [Clinic appointments](http://localhost:3476/admin/appointments)
4. In the patient window, select **Cancel appointment**. Try **Keep visit** first. Confirm cancellation when ready and refresh the staff views. Each view should show **Cancelled** and the outstanding pay-at-clinic payment should show **Voided**. To repeat later, book a new time with the same doctor.
5. In **Account**, change the optional phone number, preferred language for clinic contact, or default for appointment email. Start a new booking to check its default. Under **Privacy**, submit a request, then use the admin window to start its review. Refresh the patient page to see **Under review**. [Patient account](http://localhost:3476/account) · [Clinic request queue](http://localhost:3476/admin/data-requests)

For a quick look without typing credentials, use the per-browser fictional preview. It creates a separate sample diary. The named accounts above share the Borrowdale appointment. To restart the review server from this checkout, run `npm run build` followed by `npm run review:discovery`. [Quick preview](http://localhost:3476/preview/start?next=%2Fpatient)

## What the clinic controls

- **Booking terms.** The review clinic allows self-rescheduling with two hours’ notice and cancellation until the visit begins. These are rehearsal settings. Each new booking records the clinic, city, doctor, service, duration and change terms. The payment carries the original amount and currency. If a time disappears during a move, the patient keeps their existing reservation.
- **Older visits.** The receipt identifies visits created before agreements were recorded. Their cancellation access is preserved. A patient can move a legacy visit only if its clinic permits it. For an existing clinic without a move policy, the receipt directs the patient to contact the clinic.
- **Appointments and calendars.** This release supports the existing thirty-minute, in-person diary. The private calendar file contains a generic title and a stable event identifier. A reschedule advances the event sequence. Patients see the clinic and city in the portal. Street directions need an approved clinic address. [Calendar format](https://www.rfc-editor.org/rfc/rfc5545)
- **Account and contact.** Named patients activate their clinic invitation. The local review requires verification of the enrolled email for checkout. The saved phone and contact-language preference are available to the assigned practitioner and clinic admin on appointment details. The booking email preference applies to future bookings and can be changed during checkout. The interface is in English.
- **Privacy and recovery.** Patients can request access, correction, export or deletion and track the clinic’s response. A deletion request enters a review queue. The clinic must decide what it can lawfully retain and communicate the outcome. Patient email verification and password recovery use expiring, single-use links. Resetting a password revokes previous sessions. Local identity mail is written to the private preview directory.

## Screenshots

| Interface | Before | Local candidate |
| --- | --- | --- |
| Sign-in | [Phone](evidence/ux3/before-sign-in-390.png) · [Desktop](evidence/ux3/before-sign-in-1440.png) | [Phone](evidence/ux3/sign-in-390.png) · [Desktop](evidence/ux3/sign-in-1440.png) |
| Signed-in landing | [Previous patient homepage](evidence/ux3/before-overview-390.png) · [Desktop](evidence/ux3/before-overview-1440.png) | [Patient overview](evidence/ux3/overview-390.png) · [Desktop](evidence/ux3/overview-1440.png) |
| Booking | [Phone](evidence/ux3/before-booking-390.png) · [Desktop](evidence/ux3/before-booking-1440.png) | [Booking](evidence/ux3/booking-390.png) · [Review before confirming](evidence/ux3/review-390.png) · [Desktop](evidence/ux3/booking-1440.png) |
| My appointments | [Phone](evidence/ux3/before-appointments-390.png) · [Desktop](evidence/ux3/before-appointments-1440.png) | [Register](evidence/ux3/appointments-390.png) · [Receipt](evidence/ux3/details-390.png) · [Desktop receipt](evidence/ux3/details-1440.png) |
| Change a visit | Previously staff-managed | [Select a time](evidence/ux3/reschedule-390.png) · [Review the change](evidence/ux3/review-move-390.png) · [Confirm cancellation](evidence/ux3/confirm-cancel-390.png) · [Doctor receipt](evidence/ux3/moved-doctor-390.png) · [Clinic receipt](evidence/ux3/moved-admin-390.png) |
| Account and privacy | New patient destinations | [Account](evidence/ux3/account-390.png) · [Desktop](evidence/ux3/account-1440.png) · [Privacy request](evidence/ux3/privacy-390.png) · [Recover access](evidence/ux3/recover-390.png) |
| Account access and operations | Existing invitation and new recovery routes | [Activation](evidence/ux3/activate-390.png) · [Verification](evidence/ux3/verify-390.png) · [Password reset](evidence/ux3/reset-390.png) · [Clinic privacy queue](evidence/ux3/clinic-privacy-390.png) |

The baseline was captured on the preceding UX-2 build. The old signed-in landing screen was the homepage. The new dedicated destination is `/patient`. [Reproducible browser rehearsal](evidence/ux3.cjs)

## Verification

The optimized build, TypeScript and ESLint passed. Forty-three isolated application and database tests, two running-app integration tests and the guest-access smoke test passed. The suites cover repeated confirmation, concurrent changes, a lost slot, recorded fees and rules, patient ownership, consent, privacy requests, session revocation and recovery. The running-app tests also exercised an unverified invited patient returning to the original checkout after verification. [Patient and appointment tests](../../tests/patient-portal.test.ts) · [Identity and deep-link test](../../tests/patient-routes.test.mjs) · [Browser checks](evidence/ux3/verification.json)

In Chrome, Ruva booked **MB-1B8EC51C84C1** for 14:00 CAT on 1 December, moved it to **14:30 CAT**, then cancelled it. The patient, assigned doctor and clinic admin saw the same reference and fee through both changes. The US$40 due-at-clinic payment changed to **Voided** on cancellation. A second patient at the same practice could read neither the appointment nor its calendar file. Firefox and iPhone WebKit emulation also opened the protected receipt after sign-in. A reset completed through private local email. The earlier public and private discovery regressions passed, including the guest clinic handoff and a taken time. [Recorded scenarios](evidence/ux3/verification.json)

The browser harness ran 31 axe and horizontal-overflow checks across 16 interface states at widths from 320 to 1440 px. It found zero violations of the selected WCAG A/AA rules or horizontal overflows. All 24 phone and tablet checks met the 44 px target on the measured controls or their labels. The resulting images include eight baseline and 25 candidate screenshots. [Measurements by screen and width](evidence/ux3/verification.json)

| Mobile route | Median largest contentful paint | Median layout shift | Median JavaScript, gzip |
| --- | ---: | ---: | ---: |
| Patient overview | 0.89 s | 0.0013 | 180.6 KB |
| My appointments | 1.28 s | 0.0004 | 190.0 KB |
| Account | 0.94 s | 0.0078 | 180.3 KB |

Three cold Chrome navigations per route used 1.6 Mbps download, 150 ms latency and 4× CPU slowdown. All three medians fit the 2.5 s LCP, 0.1 layout shift and 200 KB JavaScript budgets in this local run. Field performance and interaction latency still need measurement on representative devices. [Raw mobile measurements](evidence/ux3/performance.json)

## Release decisions

This candidate is available for local review. A clinic can opt into patient moves through the `patientChanges` setting in its roster. `moveNoticeMinutes` accepts a minimum notice or `null` for staff-managed moves. `cancelNoticeMinutes` sets the cancellation notice. The global `MEDBOOK_DISABLE_PATIENT_RESCHEDULE=1` switch closes online moves while preserving access to receipts. The additive migration records terms from the time it is installed. [Roster provisioning](../../lib/booking/provision.ts) · [Patient migration](../../db/008-patient-portal.sql)

Before a clinic release, the clinic needs to approve its change rules, data-request handling, contact details and identity-email templates. External account mail requires a MedBook or clinic-approved sender and a fixed HTTPS origin. Physical-phone, screen-reader and observed patient usability sessions are still open. Practice-assisted reception and check-in follow in package 2D. [Roadmap](../medbook-implementation-roadmap.md)
