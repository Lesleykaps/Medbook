# UX-2 public discovery and clinic booking

The local review connects speciality and city searches to clinic pages, doctor profiles and the existing booking diary. Four fictional practices in Harare and Bulawayo let reviewers compare fees and available times without publishing a real clinic. [Open the local homepage](http://localhost:3476/)

## Try it as a visitor

1. Open the homepage in a private browser window. Choose **Browse by speciality → Dentistry**, then open **Borrowdale Dental Practice** from the result. The clinic card shows the visit, its duration, the consultation fee and the next available appointment.
2. Open **Dr. Farai Mutasa**. Use **Back to clinic** and **Back to results** to return to the dentistry filter. Try **All clinics** and filter by **Bulawayo** to see how a city changes the list.
3. Return to Dr. Mutasa and choose **Book appointment**. Use the **patient** account under **Borrowdale Dental Practice** and the password at the top of the private review account file. The clinic and visit selection survive sign-in. [Fictional accounts on this computer](../../.medbook/design-review/fictional-accounts.json)
4. Pick an open time, choose **Pay at clinic**, review the US$40 fee and confirm. Keep the reference shown in **My appointments**. In separate browser sessions sign in with the same clinic’s **doctor** and **admin** accounts to see that reference on their schedules. [My appointments](http://localhost:3476/appointments) · [Doctor schedule](http://localhost:3476/doctor/schedule) · [Clinic appointments](http://localhost:3476/admin/appointments)
5. Reopen the dentistry result as a guest. Booking the earliest time advances the availability shown to other visitors. A patient from another clinic who follows the original booking link is prompted to use an account for the selected clinic.

For a repeat review, run `npm run build` and then `npm run review:discovery` from this checkout. The launcher uses the embedded PostgreSQL database and generated accounts in the ignored `.medbook/design-review` folder on this computer. USB port forwarding supports review on an Android handset. [Phone setup](ux2-doctor-discovery.md#use-an-android-phone-over-usb)

## Which records can appear

A signed-out visitor sees only clinic and offering records with current, matching publication decisions. Each decision has an approval reference, start and expiry, and can be withdrawn. A change to the approved identity, offering, fee or profile takes the listing out of discovery until reviewed. An unavailable doctor can remain listed with an explicit availability message. Public pages use the next unreserved, published diary time. Private account identifiers, appointment references and patient details stay in the authenticated booking system.

| Environment | Public directory behavior |
| --- | --- |
| Default | The homepage, speciality index and search open to visitors. Without approved publication enabled, they show an empty directory and a clinic sign-in path. |
| Local review | The launcher selects only the four fictional publication records on loopback. Review pages ask search engines to exclude them. |
| Future clinic rollout | The separate published mode selects only current non-fixture approvals. Real listings need credential verification, a named clinic decision and authorization to release. The approval tables support that process. The operational verification workspace remains a separate package. |

Patients with a clinic account can browse that clinic’s private roster. The public booking link resolves the clinic and doctor again after sign-in and checks workspace membership before entering the existing checkout. [Publication query](../../lib/discovery/publications.ts) · [Migration](../../db/007-directory-publications.sql)

## Visual review

| Interface | Before | Local candidate |
| --- | --- | --- |
| Visitor homepage | [Phone](evidence/ux2-home/before-guest-390.png) · [Desktop](evidence/ux2-home/before-guest-1440.png) | [Phone](evidence/ux2-home/guest-390.png) · [Tablet](evidence/ux2-home/guest-768.png) · [Desktop](evidence/ux2-home/guest-1440.png) |
| Signed-in patient homepage | [Phone](evidence/ux2-home/before-patient-390.png) · [Desktop](evidence/ux2-home/before-patient-1440.png) | [Phone](evidence/ux2-home/patient-390.png) · [Desktop](evidence/ux2-home/patient-1440.png) |
| Speciality and search | New guest routes | [Specialities](evidence/ux2-home/specialities-390.png) · [Filtered results](evidence/ux2-home/guest-results-390.png) |
| Clinic and doctor | New guest routes | [Clinics by city](evidence/ux2-home/clinics-390.png) · [Clinic](evidence/ux2-home/clinic-390.png) · [Doctor](evidence/ux2-home/guest-profile-390.png) · [Account at another clinic](evidence/ux2-home/different-clinic-390.png) |
| Same fictional booking | Existing private diary | [My appointments](evidence/ux2-home/booking-patient-390.png) · [Doctor schedule](evidence/ux2-home/booking-doctor-390.png) · [Clinic admin](evidence/ux2-home/booking-admin-390.png) |

The homepage baseline used the preceding local directory build. The original patient screenshot used its per-browser demo workspace. The candidate screenshot uses a named fictional patient attached to one practice. The guest path begins with a clean browser in both captures.

## Verification

Chrome completed the mobile booking through three separately authenticated accounts. Reference **MB-30AFD7A6B122** appeared for **1 December 2026 at 09:30 CAT** with **US$40 due at clinic**. The directory then advanced to the next open time. Firefox and iPhone 13 WebKit emulation also reached sign-in through the guest clinic and doctor pages. [Recorded checks](evidence/ux2-home/verification.json)

Across eight discovery states, 28 viewport checks at widths between 320 and 1440 px found zero horizontal overflow. All measured phone and tablet controls had at least a 44 × 44 px target or associated label. Fifteen automated axe scans found zero violations under the selected WCAG A/AA rules. The earlier private-directory browser suite also passed the filter, fee, booking conflict and closed-diary scenarios. Physical handset testing, screen-reader sessions and clinic usability observation remain open. [Browser harness](evidence/ux2-home.cjs) · [Private directory coverage](ux2-doctor-discovery.md#acceptance-checks)

The optimized build, ESLint, TypeScript, 36 isolated database and application tests, the guest-access smoke test and the published-route integration test passed. In a disposable database, withdrawing the doctor’s offering removed it from the homepage, clinic index, speciality index and search. Subsequent clinic, profile and booking requests all returned HTTP 404. The route test runs with `npm run test:discovery` after building. Database tests also exercised expiry, stale approved fields and identically named provider links in different clinics. [Publication tests](../../tests/publications.test.ts) · [Published-route test](../../tests/published-routes.test.mjs) · [Guest access smoke](../../tests/public-home.test.mjs)

| Mobile route | Median LCP | Median layout shift | Median first-load JS, gzip |
| --- | ---: | ---: | ---: |
| Homepage | 2.08 s | 0.0004 | 176.7 KB |
| Dentistry search | 1.52 s | 0 | 176.6 KB |
| Clinic page | 1.43 s | 0 | 176.7 KB |

Three cold Chrome runs per route used 150 ms latency, 1.6 Mbps download and 4× CPU slowdown. These are lab measurements. Field p75 and interaction latency need representative users and devices. [Raw measurements](evidence/ux2-home/performance.json)
