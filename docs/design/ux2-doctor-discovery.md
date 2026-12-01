# UX-2 doctor discovery and mobile booking

This local review covers the patient directory, clinician profile and booking handoff. It uses the approved MedBook identity, a narrow desktop filter rail, phone-sized comparison cards and a booking action that stays in reach on the profile. The clinic directory still uses the patient’s authenticated workspace. Guest publication depends on the provider verification and publication work in package 1C. [Design conversation](https://chatgpt.com/share/6b0d11c9-5ed4-83ea-9646-059b22d5d7fb) · [Implementation roadmap](../medbook-implementation-roadmap.md)

## Try a visit

The following steps exercise the original private directory. The next local candidate adds a signed-out homepage, speciality search and a clinic-scoped handoff to the same booking engine. [Try the guest discovery journey](ux2-home-discovery.md)

Open the local directory. It creates a fictional patient workspace for that browser. The review server uses a separate PostgreSQL database on this computer. Email uses previews and the fictional wallet options use the local simulator. [Open doctor search](http://localhost:3476/doctors)

1. Sort by **Lowest fee** and compare the amounts beside **Next available**. Try a city or speciality under **Filters**. Returning from a profile brings you back to the doctor you opened on the same results page.
2. Search for **Dental** and open **Dr. Farai Mutasa**. The example is a US$40 visit at Borrowdale Dental Practice. The next time comes from the clinic diary and changes as bookings are made.
3. Choose **Book appointment**, pick a time and select **Pay at clinic**. Use **Review appointment** to check the clinician, clinic, time, payment and fee. **Edit appointment details** keeps your selections. **Confirm appointment** writes the booking.
4. In **My appointments**, use **Doctor schedule** and **Admin appointments** on the fictional visit to follow its reference through the two dashboards.

To restart the review from the repository, run `npm run build`, then `npm run review:discovery`. The preview listens on the loopback interface at port 3476.

### Use an Android phone over USB

Connect the phone to this computer and enable USB debugging. In desktop Chrome, open `chrome://inspect/#devices`, select **Port forwarding** and map device port `3476` to `localhost:3476`. Once forwarding is enabled, open `http://localhost:3476/doctors` in Chrome on the phone. [Chrome’s USB port forwarding guide](https://developer.chrome.com/docs/devtools/remote-debugging/local-server)

## Before and after

The baseline is commit `808222a`. Both captures use the same eight fictional clinicians and the same dental profile. The baseline placed the appointment form inside the profile. The candidate gives booking and review their own screen states.

| Interface | Before | Local candidate |
| --- | --- | --- |
| Doctor search | [Phone](evidence/ux2/before-search-390.png) · [Desktop](evidence/ux2/before-search-1440.png) | [Phone](evidence/ux2/search-390.png) · [Tablet](evidence/ux2/search-768.png) · [Desktop](evidence/ux2/search-1440.png) |
| Doctor profile | [Phone](evidence/ux2/before-profile-390.png) · [Desktop](evidence/ux2/before-profile-1440.png) | [Phone](evidence/ux2/profile-390.png) · [Desktop](evidence/ux2/profile-1440.png) |
| Time selection | [Phone](evidence/ux2/before-choose-390.png) | [Phone](evidence/ux2/choose-390.png) |
| Appointment review | [Phone](evidence/ux2/before-review-390.png) | [Phone](evidence/ux2/review-390.png) · [Desktop](evidence/ux2/review-1440.png) |

The phone captures also cover the filter drawer, an empty search, a clinician with no available times and a confirmed visit. [Filters](evidence/ux2/filters-390.png) · [Empty search](evidence/ux2/empty-390.png) · [No availability](evidence/ux2/no-times-390.png) · [Confirmation](evidence/ux2/confirmation-390.png)

## Acceptance checks

| Area | Local evidence |
| --- | --- |
| Booking integrity | A browser-created US$40 visit showed the same reference and clinic payment status in all three views. A competing submission for the same time was rejected. The directory and profile then offered the next open time. The database suite also exercised a changed fee, double-booking protection and workspace isolation. |
| Availability | Removing the fictional clinician’s weekly hours made the list, profile and direct booking URL show no availability. The previously confirmed visit remained in the clinic diary. Patient profile hours are read from a workspace-scoped projection of weekdays and time ranges. |
| Accessibility and layout | 23 layout checks across eight states at widths from 320 to 1440 px. All measured phone and tablet controls had a target or an associated label of at least 44 × 44 px. Twelve axe scans reported zero violations. Keyboard tests checked Escape, focus restoration and review-step focus. [Measurements](evidence/ux2/verification.json) |
| Browser coverage | Chrome, Firefox, Edge and WebKit with iPhone 13 emulation completed a pay-at-clinic booking. Physical handset and assistive-technology sessions remain open for clinic review. [Browser results](evidence/ux2/browsers.json) |
| Build and access | Optimized local build, type check, lint, 32 database and application tests, and the separate anonymous-access smoke test passed. A signed-out visitor reaching a booking deep link is sent to sign in with the destination preserved. |

### Mobile performance

Three cold Chromium runs per route used 150 ms simulated latency, 1.6 Mbps download and 4× CPU slowdown. LCP measures when the largest content element was painted. JS sizes are median gzip bytes converted to decimal KB. The baseline profile also contained checkout.

| Route | Baseline median LCP | Candidate median LCP | Baseline JS | Candidate JS |
| --- | ---: | ---: | ---: | ---: |
| Doctor search | 1.52 s | 1.75 s | 175.8 KB | 176.5 KB |
| Doctor profile | 1.78 s | 1.82 s | 185.8 KB | 175.0 KB |
| Dedicated booking | — | 1.65 s | — | 179.7 KB |

Search took 0.23 s longer in the median local run. All three candidate medians were below the PRD’s 2.5 s target and all recorded layout shift scores were zero. Field performance and interaction latency need representative traffic and hardware. [Baseline trials](evidence/ux2/before-performance.json) · [Candidate trials](evidence/ux2/performance.json)

With the review server running, `node docs/design/evidence/ux2.cjs` reruns functional, layout and accessibility checks. Add `--browsers` for the other engines or `--performance` for the cold mobile measurements. The runner uses the existing audit Playwright installation or the package path in `MEDBOOK_AUDIT_PLAYWRIGHT`.
