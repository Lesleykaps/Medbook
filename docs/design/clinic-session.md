# MedBook clinic rehearsal

Use this guide when the clinic is ready to try the redesigned appointment flow. The session takes place on the facilitator’s computer with fictional accounts, clinic fees in USD and pay at clinic. Allow about 45–60 minutes for each small group, or run the individual patient tasks in parallel on separate browser profiles. Keep the results with the clinic.

## Start on the session day

1. In the MedBook project, run `npm run rehearsal:clinic` and leave that terminal open. If this is a fresh checkout, run `npm ci` and `npm run build` first. Stop an earlier rehearsal server before starting a new day. The launcher uses the current **Harare date** and a separate local database for that day.
2. Open the **private facilitator index** printed in the terminal. It is the file `.medbook/clinic-sessions/YYYY-MM-DD/start-here.html`. The date on the index should match the session. It contains a card for each participant and a link to the worksheet. Restarting the same date reuses the cards and diary. Starting on a later date produces a fresh set.
3. In a second terminal, run `npm run rehearsal:check`. It checks the five patient sign-ins, uses the **Technical Check** account for a fictional pay-at-clinic visit, and saves four screenshots and a result in the day's `technical-check` folder. Repeating the check reopens the same visit. This PC has Chrome and Playwright. On a fresh checkout with Chrome installed, run `npm install --prefix .medbook/browser-tools --no-save --package-lock=false playwright-core@1.65.1` once for the browser check. [Technical check](evidence/clinic-session-check.cjs)
4. Give each participant one card in private. Use separate browser profiles or sign out fully between turns. Tabs in one profile share their sign-in. Use participant codes on the worksheet. [Open the local rehearsal](http://localhost:3477) · [Printable and fillable worksheet](../../output/pdf/clinic-release-rehearsal.pdf)

The rehearsal runs on this PC. For a clinic test Android phone with USB debugging authorized, the facilitator can use Chrome’s USB port forwarding. In desktop Chrome open `chrome://inspect/#devices`, enable port forwarding and map device port `3477` to `localhost:3477`. Open `http://localhost:3477` in Chrome on the phone. Turn port forwarding off after the session. Use an approved device-reachable rehearsal environment for iPhone Safari. Record the actual device, browser and assistive technology for each completed check. [Chrome’s USB port-forwarding guide](https://developer.chrome.com/docs/devtools/remote-debugging/local-server/)

## Run the appointment across roles

Use **Milton Park Medical Rooms**, **Dr. Nyasha Gondo** and **General consultation**. The fictional fee is **US$35**. To test arrival, choose a slot on today’s Harare date. Use a separate future appointment for the patient’s rescheduling and cancellation tasks. If today has no bookable time left, the date and payment comparisons can proceed on a future booking and the attendance task can be completed during business hours on another rehearsal day.

| Participant | Starting point | What the observer checks |
| --- | --- | --- |
| Patients P1–P5, individually | Open the public homepage, find Dr. Gondo, compare the fee and next time, choose **Book appointment**, sign in and confirm pay at clinic. | Record the new reference, clinic, time and amount due from My appointments. Choose **one** of these references for the shared exercise. Each patient has a separate diary. |
| Receptionist, Rudo | Open the reception diary for the reference’s visit date. Find that patient, open the entry and record arrival. | Match the reference, time, clinic and US$35 due. The visit moves to Waiting. After the clinician finishes their task, return to reception to complete the visit. |
| Practitioner, Dr. Gondo | Open My schedule for that date and select the same patient's visit. | Match the reference and payment. Verify the arrival state and tell reception when the fictional visit is finished. Use a separate unused day to test changes to hours. |
| Owner, Tariro | Open the Milton Park practice calendar in Day view on the same date. Open the patient’s entry. | Match the visit, amount and status. Open the previously settled **practice subscription** invoice and its receipt as a separate task. |
| Patient again | Reopen the same appointment in My appointments after each handoff. | Confirm the arrival and completion statuses. Completing attendance by itself leaves the consultation **due at clinic**. |
| Credential reviewer | Use the separate operator card and authenticator. Open the assigned fictional Ridgeway credential case. | Claim and inspect the case, record the reviewer’s decision and find it in case history. Perform this task after the shared diary exercise. |

Record the patient-initiated reference on the worksheet cover. For the patient change task, give the participant a future visit more than two hours away to move. Use another future visit for cancellation. Keep the shared reference available for all four roles.

For the reception task, the receptionist enters a separate phone appointment for a fictional patient, moves it to an eligible time on today’s diary, records arrival and shares that second reference with the doctor. Reception completes it after the doctor’s review. Verify the phone source and staff name on that entry. The reception detail currently shows “Source not recorded” for a patient’s online booking. Use the reference to reconcile it and note whether the missing label affects the handoff.

## Record the outcome

Observe five patients, three staff members covering reception, practitioner and owner, and a credential reviewer. Ask each person to try unaided first. Record elapsed seconds, help required, any barrier and its consequence. Calculate the unaided rate for each task as **unaided ÷ (unaided + assisted + blocked)**. Report skipped tasks separately. The target is at least 80% unaided per task, with every critical issue resolved and retested.

Keep the worksheet blank until a participant actually performs the task. The technical check records software behaviour separately. The clinic lead records its decision, evidence and accountable owner on page 3. A staging or production release requires a separate decision. [Release gates](release-qa.md#19-launch-gates-and-accountable-decisions)

## Facilitator’s worked example

On 30 November 2026 the technical patient booked fictional visit **MB-B17F040C26AA** at **20:30 CAT**. All four views showed **US$35 due at clinic** after reception completed attendance. Five participant diaries were still empty. Refer to these examples when briefing the observer. Let participants discover the screens themselves during timed tasks. [Patient](evidence/clinic-session/patient.png) · [Reception](evidence/clinic-session/reception.png) · [Practitioner](evidence/clinic-session/doctor.png) · [Practice owner](evidence/clinic-session/owner.png)
