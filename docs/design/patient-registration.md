# Patient registration from a booking

A new patient can verify an email address and return to the doctor they chose, even when they open the message in a different browser. Their appointment enters the clinic diary when they select a time and submit the booking. The existing service settings determine whether the clinic confirms it immediately or reviews a request.

## Try it locally

1. Open the booking page while signed out and choose **Create a patient account**. [Acacia Family Clinic · Dr. Tendai Moyo](http://localhost:3476/clinics/acacia-family-clinic/dr-tendai-moyo/book)
2. Enter a fresh fictional email ending in `@example.test`. Open the most recently updated `patient-signup-*.json` file in the private preview folder and follow its `link`. The local review writes email to this folder. [Local email previews](../../.medbook/design-review/account-mail/)
3. Enter the patient’s name and a password, then choose **Verify and return to booking**. Choose a time, review the fee and confirm the appointment.
4. From **Find a doctor**, choose **Search all MedBook clinics**. Pick another doctor and continue with the same patient login. **My appointments** now offers **Appointments at** so you can switch between practices. [Borrowdale Dental Practice · Dr. Farai Mutasa](http://localhost:3476/clinics/borrowdale-dental-practice/dr-farai-mutasa/book)

Run `npm run review:discovery` to start the review server after building locally. The local launcher enables patient registration and private email previews. The deployment setting for registration defaults to off.

## What the tests cover

- Two independent practices use identical internal doctor and branch IDs and the same public provider slug. Two patients register from their selected clinic and complete pay-at-clinic checkout. One of them then books at the other clinic. The doctor, receptionist and admin at each practice can see their own references. The patient’s appointment details and calendar downloads follow the active clinic and appointment owner. [Browser journey](evidence/patient-registration/journey.json)
- Registration creates the patient record and password only after verification. Links last 30 minutes, can be consumed once and have resend limits. The server rechecks the clinic, practitioner and service before issuing a session. The database tests also cover concurrent claims, withdrawn listings, separate notification preferences, password recovery and session revocation across clinics. [Database tests](../../tests/patient-registration.test.ts)
- The tagged pilot diary survives migration to schema 018 and a repeated migration, including its original appointments, payment records and notices. [Upgrade check](evidence/patient-registration/pilot-upgrade.json)
- All 35 automated accessibility and layout checks passed across seven screens at widths from 320 to 1920 pixels. The new patient’s checkout reached Largest Contentful Paint in 2.08, 1.82 and 1.80 seconds on three cold mobile runs with CPU and network throttling. [Mobile measurements](evidence/patient-registration/mobile.json)

Run `npm test` for the database regressions. After `npm run build`, run `npm run test:patient-registration` for the phone journey, staff views and accessibility checks against a disposable local database.

[Before registration](evidence/patient-registration/before-booking-entry-390.png) · [Booking entry](evidence/patient-registration/booking-entry-390.png) · [Verification](evidence/patient-registration/verify-390.png) · [Clinic switcher](evidence/patient-registration/my-appointments-390.png)
