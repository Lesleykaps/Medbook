# Package 3A · Practice operations

The local review uses Milton Park Medical Rooms and Ridgeway Consulting Rooms in Harare. The practice owner is Tariro Manyika. Dr. Nyasha Gondo works at both branches. Rudo Nyoni handles reception at Milton Park, and Tino Banda handles reception at Ridgeway. Each has a separate fictional sign-in. [Review accounts on this computer](../../.medbook/design-review/practice-accounts.json)

## Try the branch diary

1. Sign in as **Tariro Manyika**. The prepared visit at Ridgeway is **MB-C2EA85D4816D**, for **Tawanda Moyo on 1 December 2026 at 09:00 CAT**. The consultation is 45 minutes, costs **US$45 due at clinic**, and reserves a further 15 minutes of Dr. Gondo’s time. The link restores the selected branch, date and view after sign-in. Open the entry to see the existing appointment and payment. [Open the prepared calendar](http://localhost:3476/practice/calendar?branch=ridgeway&date=2026-12-01&view=week)
2. Switch between **Day**, **Week**, **Month** and **Agenda**. On a phone, Week and Month show a dated list covering the same period. Use **Switch branch** to see Milton Park. Dr. Farai Dube’s visit there is **MB-137538EFA41D**, at **11:00 CAT** on the same day. The practitioner filter narrows that branch’s diary.
3. In separate sessions, sign in as **Dr. Gondo**, **Tino Banda** and **Tawanda Moyo**. The practitioner can open both branch calendars. Tino can open Ridgeway reception. Tawanda sees the Ridgeway visit in My appointments. The appointment reference links to the familiar receipt for each role. [Patient receipt](http://localhost:3476/appointments/MB-C2EA85D4816D) · [Ridgeway reception receipt](http://localhost:3476/reception/visits/MB-C2EA85D4816D)
4. Choose **Print day** or **Export day**. Each produces that date’s scoped diary with CAT time, appointment reference, practitioner and appointment status. The audit records who exported, the branch, date, format and row count. Patient names, phone numbers, consultation fees and message content stay out of the export. [Calendar route](../../app/practice/calendar/page.tsx) · [Export handler](../../app/practice/calendar/export/route.ts)

## Manage a practice

| Task | Where and how |
| --- | --- |
| Assign staff | In **Staff and access**, invite a receptionist or practitioner to a branch. Use the private activation code within seven days. Practice managers have access to every branch. Only the named owner can invite or revoke another manager. [Staff and access](http://localhost:3476/practice/staff) |
| Revoke or transfer | Open the member’s **Manage** disclosure and record a reason. Revoking ends their sessions and invalidates invitations. To transfer ownership, the owner selects an activated manager and that manager accepts the offer under their own sign-in. |
| Set policies | Select a branch in **Practice settings**. Edit its name, city and cancellation or rescheduling notice. Leave rescheduling blank for staff-managed moves. Each new booking stores the terms presented at booking. [Practice settings](http://localhost:3476/practice/settings) |
| Configure services | Add a branch service for an existing practitioner, enter its USD fee, visit length, buffer, lead time and booking horizon, then choose **Manage hours**. New services start with an empty diary. They require a separate publication decision before appearing in public search. |
| Publish hours | A practitioner edits their own branch offering or a manager selects one. Add recurring periods, leave a break, close a date or publish exceptional hours. The bookable-times preview shows the result. A saved revision prevents a stale form overwriting another staff member’s changes. [Practitioner availability](http://localhost:3476/doctor/availability) |

## Acceptance and release scope

| PRD check | What was exercised locally |
| --- | --- |
| T03, UX08 · Facility access | Receptions at two branches see distinct diaries. A direct request to another branch and a patient diary export were denied. |
| T09, UX09 · A practitioner at two locations | Two concurrent bookings for overlapping branch intervals produced one reservation. Both branches account for its full duration and buffer. The old service duration and fee survive later changes and rescheduling. |
| T14, T20 · Staff authority and audit | Reissuing invalidates the previous code. Revoking ends the active session. A named manager must accept an ownership transfer. Staff and export audit events are append-only. |
| UX15 · Edits and retry | Duplicate and stale requests, fee and service changes during review, invalid hours and conflicting moves were exercised in the database and application tests. |

Existing accounts retain their roles. A named owner is supplied explicitly for the fictional practice. A clinic adopting the feature must designate its own owner. The work covers multiple branches within one practice. Recurring production backups remain paused by the owner. Commercial billing and subscriptions are package 3B. [Roadmap](../medbook-implementation-roadmap.md)

The database enforces overlapping time with a PostgreSQL exclusion constraint. The booking path, desk and public availability use the same slot rules. Package 3A requires the `btree_gist` extension. Historical visits keep their original references, fees and agreed terms. Revised public listing details require fresh approval. [Schema](../../db/010-practice-operations.sql) · [Diary and identity rules](../../db/011-practice-diary-rules.sql) · [PostgreSQL range constraints](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT)

## Screens and regression evidence

| Interface | Phone | Desktop |
| --- | --- | --- |
| Earlier practitioner schedule | [390 px](evidence/practice/before-doctor-schedule-390.png) | [1440 px](evidence/practice/before-doctor-schedule-1440.png) |
| Earlier availability | [390 px](evidence/practice/before-admin-availability-390.png) | [1440 px](evidence/practice/before-admin-availability-1440.png) |
| Earlier reception | [390 px](evidence/practice/before-reception-390.png) | [1440 px](evidence/practice/before-reception-1440.png) |
| Weekly calendar | [390 px](evidence/practice/calendar-week-390.png) | [1440 px](evidence/practice/calendar-week-1440.png) |
| Monthly calendar | [390 px](evidence/practice/calendar-month-390.png) | [1440 px](evidence/practice/calendar-month-1440.png) |
| Reception calendar | [390 px](evidence/practice/reception-calendar-390.png) | [1440 px](evidence/practice/reception-calendar-1440.png) |
| Staff | [390 px](evidence/practice/staff-390.png) | [1440 px](evidence/practice/staff-1440.png) |
| Service settings | [390 px](evidence/practice/service-editor-390.png) | [1440 px](evidence/practice/service-editor-1440.png) |
| Practitioner availability | [390 px](evidence/practice/doctor-special-hours-390.png) | [1440 px](evidence/practice/doctor-special-hours-1440.png) |

Use `npm run build` and `npm run review:discovery` for the local candidate. `npm test` uses a fresh disposable PostgreSQL database. The separate interaction rehearsal uses `node scripts/local.mjs test-practice-ui` with the existing local browser tools. Tests use fictional data and keep mail and payments local. Physical-handset, screen-reader and clinic-observed usability checks remain open. [Database tests](../../tests/practice.test.ts) · [Visual evidence](evidence/practice/verification.json) · [Browser rehearsal](evidence/practice-journey.cjs)

## Observed results

The four-role browser rehearsal followed the same visit under the owner, practitioner, patient and newly invited receptionist. A manager then created a second test service for US$48.50 and published special hours. The patient booked it at 13:00 CAT, and both staff dashboards displayed the agreed fee and reference. Revoking the receptionist ended their open session. The audit contained the expected invitation, revocation, branch, service, hours, print and CSV events. [Rehearsal results](evidence/practice/journey.json)

The database suite passed all 56 tests. Concurrent requests for the same practitioner's time at two branches produced one successful booking. A separate test changed a service after booking and verified that a reschedule still respected the visit's original length and buffer. Two built-app discovery and identity tests, the public-entry and sign-in guard test, and the four-account browser rehearsal also passed. Lint, TypeScript and the optimized build passed. [Practice regression cases](../../tests/practice.test.ts)

The browser review covered eight screens at 320, 390, 768, 1440 and 1920 px. All 40 scans returned zero automated accessibility violations and zero horizontal overflow. Every measured control in the main content had a target or associated label at least 44 × 44 px. Calendar entries and the current-time marker appeared in chronological order. The eight interaction checks included keyboard navigation, practitioner and receptionist permissions, Firefox and emulated iPhone WebKit. The screenshot set contains six earlier views and 21 captures of this candidate. [Browser results](evidence/practice/verification.json) · [All 27 screenshots](evidence/practice)

| Signed-in phone screen | Median largest contentful paint | Median cumulative layout shift | JavaScript, gzip |
| --- | ---: | ---: | ---: |
| Weekly calendar | 0.820 s | 0.0012 | 225.1 KB |
| Staff and access | 0.936 s | 0.0089 | 227.0 KB |
| Practice settings | 0.792 s | 0.00095 | 226.5 KB |

Each median covers three cold Chromium navigations at 390 × 844, with 150 ms latency, a 1.6 Mbps download and 4× CPU slowdown. The slowest paint across the nine runs was 0.992 seconds. Giving the staff heading and invitation action separate rows on phones reduced that page's layout shift from 0.222 to 0.009. These timings cover authenticated pages on loopback. Field interaction latency and performance on clinic devices still need measurement. [Nine mobile samples](evidence/practice/performance.json)
