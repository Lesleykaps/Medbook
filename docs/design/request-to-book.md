# Request-to-book

A clinic can offer instant booking for one service and practitioner review for another. Patients see the policy on search results, the practitioner profile and checkout. An unanswered request holds the chosen time across the practitioner’s branches and services, including any travel buffer.

## Local walkthrough

Use the fictional Milton Park Medical Rooms accounts in the local review’s `.medbook/design-review/practice-accounts.json`. The `requestBooking` entry contains the example reference. Start the review with `npm run review:discovery` after an optimized build.

1. Open Dr. Nyasha Gondo’s fictional profile and choose **Request appointment**. Sign in as **Tawanda Moyo**, select a time, review the fee and terms, and send the request. My appointments shows the reference, the decision deadline in Central Africa Time, and **No payment due**. A pending request can be withdrawn here. [Open the local profile](http://localhost:3476/clinics/milton-park-medical-rooms/dr-nyasha-gondo)
2. Sign in as **Dr. Nyasha Gondo** in another browser profile. Open **My schedule → Requests to review** and select that reference. **Approve request** confirms the same visit. **Decline request** requires a reason that the patient can read.
3. In the patient window, open the original reference. Approval unlocks the calendar download, makes the fee payable at the clinic, and schedules the clinic’s applicable reminders. A decline releases the time and offers a route back to doctor search.
4. Sign in as **Tariro Manyika** and find the reference under **Admin appointments**. **Rudo Nyoni** sees the same request in the **Awaiting review** section of reception’s queue for the visit date. Reception can also submit a request on a patient’s behalf using **New appointment**. The practitioner makes the decision in either case.
5. To configure another service, the practice manager opens **Practice settings → Services and fees → Edit** and chooses the booking mode. **Edit branch and booking policies** sets the review window for new requests at that branch. The default is 24 hours and the supported range is 1–72 hours. The visit start is always the latest possible deadline.

## What the diary records

| Event | Time slot | Clinic payment | Patient update |
|---|---|---|---|
| Request submitted | Held until the recorded deadline | No payment due | Request received and deadline |
| Practitioner approves | Reserved for the same reference | Due at clinic | Confirmation and eligible future reminders |
| Practitioner declines | Released | Voided | Decline and practitioner’s selected reason |
| Patient withdraws | Released | Voided | Request withdrawn |
| Deadline passes | Released | Voided | Request expired |

The request records the agreed fee, duration, branch, service, change rules and decision deadline. Later edits apply to new requests. Approval checks current credentials, practitioner access and whether the full original visit still fits the calendar. The audit records the practitioner and time for a decision. Automatic expiry is attributed to the system.

Instant booking remains the default for existing services. Request-based visits use pay at clinic after approval. Only instant checkout offers configured test wallets. Email follows the patient’s existing consent and delivery settings.

## Mobile screenshots

| Interface | Before | With request-to-book |
|---|---|---|
| Service settings | [Original editor](evidence/request-booking/before-service-settings-390.png) | [Booking mode](evidence/request-booking/service-settings-390.png) and [branch deadline](evidence/request-booking/branch-policy-390.png) |
| Checkout | [Original checkout](evidence/request-booking/before-checkout-390.png) | [Request checkout](evidence/request-booking/checkout-390.png) |
| Final review | [Instant confirmation](evidence/request-booking/before-checkout-review-390.png) | [Request submission](evidence/request-booking/checkout-review-390.png) |
| Practitioner schedule | [Original schedule](evidence/request-booking/before-doctor-schedule-390.png) | [Review queue and decision](evidence/request-booking/doctor-schedule-390.png) |

The browser rehearsal followed one reference from submission through approval. [Pending patient record](evidence/request-booking/patient-pending-390.png) · [Approved patient record](evidence/request-booking/patient-approved-390.png) · [Admin register](evidence/request-booking/admin-register-390.png) · [Reception queue](evidence/request-booking/reception-queue-390.png)

## Verification

- `npm test` exercises overlapping requests across branches, assisted booking, concurrent decisions, idempotent retry, expiry, payment, notice delivery, calendar changes and practitioner authority. [Request lifecycle coverage](../../tests/practice.test.ts)
- `npm run test:requests` exercises the workflow on an optimized build with four independent fictional sessions. Its screenshots cover branch settings, service settings, search, profile, checkout, the patient record and the staff views. [Before screenshots](evidence/request-booking/before.json) · [Browser and accessibility results](evidence/request-booking/journey.json)
- Cold mobile measurements use a 390-pixel viewport with network and CPU throttling. An upgrade from the tagged pilot checks that existing appointments, notifications and reservations survive a repeated migration. [Mobile measurements](evidence/request-booking/mobile.json) · [Upgrade results](evidence/request-booking/pilot-upgrade.json)

The local build, type check, lint, 90 regression tests, both discovery route tests and the four-role browser rehearsal passed. Across 13 screens at five widths, the automated checks found zero accessibility violations, horizontal overflows or undersized controls. Chromium covered the full workflow and date paging. Firefox and iPhone WebKit emulation covered request review and the confirmed patient record. [Browser evidence](evidence/request-booking/journey.json)

## Cold mobile checkout

The acceptance limit is **under 2.5 seconds of Largest Contentful Paint (LCP) in each of three consecutive checkout loads**. The rehearsal uses a fresh signed-in Chromium context for each load at 390 × 844 pixels, with HTTP caching disabled, service workers blocked, 4× CPU slowdown, 150 ms latency, 1.6 Mbps download and 0.75 Mbps upload. Run `npm run build` followed by `npm run test:requests` to repeat it against the disposable local clinic.

| Local measurement | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| Previous review | 2.740 s | 2.156 s | 2.116 s |
| Same-session control before these changes | 1.752 s | 1.556 s | 1.496 s |
| Final checkout | **1.684 s** | **1.548 s** | **1.572 s** |
| Final checkout with the review clinic’s 896 published times | **2.144 s** | **1.772 s** | **1.740 s** |

Checkout fetches the selected offering and its branch policy together. It refreshes that doctor’s calendar, skips staff-only slot editing checks, and sends the times grouped by Harare date. Signed-in patients downloaded **154,141 bytes of gzipped JavaScript**, down from 182,538 bytes after the earlier checkout split. The demo role switcher loads when someone enters the fictional demo workspace. [Earlier checkout split](evidence/request-booking/mobile-before-optimization.json) · [Previous review](evidence/request-booking/mobile-before-checkout-tuning.json) · [Same-session control](evidence/request-booking/mobile-checkout-control.json)

The slowest final checkout had 816 ms to spare in the rehearsal and 356 ms in the larger clinic. Checkout layout shift stayed at 0.0042 in the rehearsal and 0.0229 or less in the larger clinic. These timings come from local mobile emulation. [Rehearsal measurements](evidence/request-booking/mobile.json) · [Larger clinic measurements](evidence/request-booking/mobile-clinic-calendar.json)
