# Package 2D · Reception and messaging

The local review adds a separate receptionist account to **Milton Park Medical Rooms**, a fictional practice in Harare. Reception, the patient, the assigned doctor and the clinic admin use the same appointment reference, schedule and payment. The patient portal and existing diary links continue to work. [Open local reception](http://localhost:3476/access?next=%2Freception) · [Fictional review accounts on this computer](../../.medbook/design-review/reception-accounts.json)

## Rehearse one visit

For a quick check-in, sign in as receptionist **Rudo Nyoni** and open Tawanda Moyo’s confirmed visit, **MB-590CCB99320C**, for **30 November 2026 at 18:00 CAT** with Dr. Nyasha Gondo. All four accounts showed the same time and **US$35 due at clinic**. Check-in is available on the appointment date. On another day, use the steps below to book an open time in that day’s diary. [Open the prepared visit](http://localhost:3476/access?next=%2Freception%2Fvisits%2FMB-590CCB99320C)

1. In a private window, sign in as **Rudo Nyoni**, the receptionist. Open **New appointment**, search for **Tawanda Moyo**, verify the matching patient and choose an open time. Select **Phone** or **Walk-in**. The review shows the practitioner, time, US$35 pay-at-clinic fee and the patient’s email choice. Confirm once and copy the reference.
2. Open the same clinic in separate browser profiles as **Tawanda Moyo**, **Dr. Nyasha Gondo** and **Tariro Manyika**. The patient sees the booking in My appointments. The doctor and admin see its source and who entered it. [Patient appointments](http://localhost:3476/appointments) · [Doctor’s schedule](http://localhost:3476/doctor/schedule) · [Clinic appointments](http://localhost:3476/admin/appointments)
3. In reception, select **Reschedule**, choose another time with the same practitioner, give an operational reason and confirm. Check that the time changes across all accounts and the payment is still **Due at clinic**.
4. For a visit on today’s Harare diary, select **Check in patient** and confirm arrival. The visit moves from **Expected** to **Waiting**. Select **Complete visit** when the visit ends. It moves to **Finished**. Completion does not collect the consultation fee. Cancellation releases the reserved slot. A no-show can be recorded once the scheduled time has passed.
5. As clinic admin, open **Reminder timing**. Choose 24 hours, two hours, both, or neither, and save. The settings apply to new and rescheduled visits. A due time that has already passed is skipped. As receptionist, open **Message follow-up** to see email exceptions. A safe retry uses the same delivery identifier. A receptionist can record a manual follow-up or escalate to the clinic admin. The admin can mark a case followed up after handling it. [Reminder timing and escalations](http://localhost:3476/admin/reminders) · [Reception message queue](http://localhost:3476/reception/messages)

Use the clinic’s other fictional patient to try a second booking, or search and create a minimal contact with a fictional name and phone. A matching phone invites the receptionist to confirm the existing contact. Two people with the same name and distinct numbers can be recorded after explicit confirmation. A new contact is created in the booking transaction. If another user takes the time, that transaction leaves no unused contact or charge.

## Clinic and messaging rules

- The receptionist has one active facility assignment. Search, visits, slots and message exceptions are filtered by that assignment on the server. The storage layer verifies the staff/clinic relationship on assisted booking records. Removing the assignment also removes access to earlier operations.
- Phone and walk-in are available by default. A clinic can explicitly enable recording an incoming WhatsApp enquiry in its roster. The local rehearsal has that option switched off. Booking an enquiry sends no WhatsApp message.
- Each assisted booking records the source, staff identity, time, email choice and wording version. Patient email is optional, needs explicit permission for this visit and uses the verified account address. A contact without a login can be booked at the desk. Clinic invitations continue to govern portal access.
- The worker suppresses obsolete reminders after a move, cancellation or attendance change. The delivery queue omits names, message bodies, addresses, raw errors and provider IDs. A provider-accepted message is polled. An uncertain send can be retried only within its original delivery window. Failed delivery never cancels a visit.
- Completing a visit leaves its recorded payment alone. A no-show voids an unpaid pay-at-clinic charge. Any money already received retains its recorded state. The clinic must approve attendance and payment rules before release.

## Screenshots

| Interface | Evidence |
| --- | --- |
| Previous workflow used the clinic appointment register | [Phone](evidence/reception/before-register-390.png) · [Desktop](evidence/reception/before-register-1440.png) |
| Daily reception queue | [Phone](evidence/reception/daily-queue-390.png) · [Desktop](evidence/reception/daily-queue-1440.png) |
| Intake and booking review | [Select patient and time on phone](evidence/reception/new-appointment-390.png) · [Desktop](evidence/reception/new-appointment-1440.png) · [Review on phone](evidence/reception/booking-review-390.png) · [Review on desktop](evidence/reception/booking-review-1440.png) |
| Appointment receipt | [Phone](evidence/reception/appointment-390.png) · [Desktop](evidence/reception/appointment-1440.png) |
| One checked-in visit | [Patient](evidence/reception/checked-in-patient-390.png) · [Practitioner](evidence/reception/checked-in-doctor-390.png) · [Clinic admin](evidence/reception/checked-in-admin-390.png) |
| Messaging | [Reception on phone](evidence/reception/message-follow-up-390.png) · [Reception on desktop](evidence/reception/message-follow-up-1440.png) · [Admin reminder timing on phone](evidence/reception/reminder-timing-390.png) · [Admin reminder timing on desktop](evidence/reception/reminder-timing-1440.png) |

## Verification and rollout

Reception booked and moved **MB-C51A1416C79C**, checked the patient in and completed the visit. The patient, practitioner and clinic admin saw the status change on that reference. All four accounts agreed on its final time of **22:30 CAT** and the **US$35 due at clinic**. The clinic admin followed up a simulated delivery failure, and its resolution appeared at reception. Firefox and iPhone WebKit also opened the protected receipt. [Workflow results](evidence/reception/verification.json)

All 52 automated tests passed across the database and application suite, discovery integration and guest access. The earlier patient portal rehearsal also passed. Automated accessibility scans covered six reception and messaging screens across 18 screen sizes and states. The scans found zero WCAG A/AA violations or horizontal overflow. All measured controls or their labels met the 44-pixel target in the 12 phone and tablet checks. A keyboard-only pass covered patient search, time selection, review focus, confirmation and editing. [Screen results](evidence/reception/verification.json) · [Keyboard results](evidence/reception/keyboard.json)

| Signed-in mobile page | Largest contentful paint | Cumulative layout shift | JavaScript, gzip |
| --- | ---: | ---: | ---: |
| Daily queue | 0.80 s | 0.001 | 224.9 KB |
| New appointment | 0.93 s | 0.0004 | 229.7 KB |
| Message follow-up | 0.87 s | 0.051 | 231.5 KB |

These are medians of three cold Chromium navigations per page at 390 × 844, with a 1.6 Mbps download, 150 ms latency and 4× CPU slowdown. The measurements cover authenticated staff pages. Section 22’s suggested 200 KB JavaScript budget applies to public pages. The slowest measured staff paint was under one second. Field interaction latency and performance on a clinic handset still need measurement. [Nine mobile samples](evidence/reception/performance.json)

Rebuild with `npm run build`, then start the loopback review with `npm run review:discovery`. Run `npm test` for the isolated database suite, `npm run test:discovery` for live route integration and `node --test tests/public-home.test.mjs` for guest access. The reception browser harness uses the running local server. All fixtures and email previews stay local. Two deliberately failed local previews cover the escalation rehearsal and leave a separate exception for the reviewer. The provider-outage test uses a simulated sender. [Database coverage](../../tests/reception.test.ts) · [Browser harness](evidence/reception.cjs)

Newly provisioned practices publish the remaining times in today’s clinic hours as well as future days. The automated same-day check-in rehearsal uses the fictional practice’s open hours, 07:00–23:00 CAT. A clinician’s saved hours, closures and blocked times govern availability.

| PRD acceptance | Local evidence |
| --- | --- |
| UX08 · Carry out the reception workflow | The browser rehearsal booked, moved, checked in and completed a visit. Database tests also exercised cancellation, no-show and occupied times. |
| T03 and T14 · Protect clinic boundaries and revoked access | A second reception account in the same workspace could neither find the first facility’s patients nor change its bookings. Removing the original receptionist’s assignment also blocked reads and writes. |
| T07 and T08 · Handle duplicate requests and scheduling conflicts | Repeated booking requests return the original reference. An unavailable time rolls back the attempted booking and any new contact. A concurrent move keeps the appointment and payment consistent. |
| T10 · Handle a reminder outage | A simulated delivery failure appeared in the scoped follow-up queue. A retry reused its original delivery identifier. The clinic admin could resolve a separate escalation while the appointment stayed confirmed. |

The migration adds facility assignments, registered contacts, assisted-booking provenance, attendance states, reminder timing and follow-up records. Prior visits retain their references and fees. A clinic can grant access by adding a distinct receptionist to its roster. Patients with prior visits are matched to the clinic where those visits occurred. Reprovisioning the clinic roster also registers enrolled patients who have yet to book. [Database migration](../../db/009-reception.sql) · [Roster support](../../lib/booking/provision.ts)

Physical-device, screen-reader and observed clinic usability sessions remain open. Practice calendars, broader branch/staff administration and controlled contact merging belong to later practice operations work. This candidate is local and uses a fictional clinic. [Roadmap](../medbook-implementation-roadmap.md)
