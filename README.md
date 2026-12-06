# MedBook Zimbabwe

MedBook connects patients in Zimbabwe with participating healthcare practices. Patients can compare published providers and fees, find a time and book or request an appointment. MedBook Pro gives the practice a shared appointment diary, reception, availability, collections and billing. The patient, assigned practitioner and clinic see the same appointment reference and authorized payment information.

## Review the PRD v2 candidate

Use Node.js 22.13+ or 24 LTS. Run the following commands from the checkout.

```sh
npm ci
npm run build
npm run review:discovery
```

Open [the local review app](http://localhost:3476). Search for a provider, open their fee and next available appointment, then book using a fictional patient account. The launcher creates separate staff and patient accounts in the ignored `.medbook/design-review/` folder. In the practice calendar, **Share booking links** provides a printable QR for an approved service. [Release handover and open launch gates](docs/prd-v2-candidate.md) · [Browser, mobile and recovery evidence](docs/design/candidate-checks.md) · [Review walkthrough](docs/design/ux2-home-discovery.md)

## Run the original single-workspace demo

Use Node.js 22.13+ or 24 LTS and npm. From this checkout run:

```sh
npm ci
npm run dev
```

Open the printed loopback URL. Choose a doctor, time and payment method. For a wallet, select a test outcome and book the visit. In **My appointments**, use **Preview this booking** to open the treating doctor's schedule or admin register with the same reference selected. Pay at clinic confirms immediately. A new wallet booking holds the slot for up to 10 minutes, capped at the visit start. A failed attempt can retry under the same reference until that deadline. Cancelling a future visit reopens the time and voids a pay-at-clinic balance. Wallet payments keep their recorded status.

The launcher runs local PostgreSQL on a private loopback port and keeps its data and generated password in the ignored `.medbook/` directory. Keep the browser cookie to revisit the workspace after restarting the app. Run one launcher per checkout. To serve the optimized application, run `npm run build` and then `npm run preview`.

## Application and access

| Entry | Purpose |
| --- | --- |
| `/`, `/find-care`, `/clinics` | Public homepage and directory of approved listings, with filters, fees and next available times |
| `/clinics/[clinic]/[slug]` | Public practitioner profile, consultation fee, booking policy and entry to registration or sign-in |
| `/doctors`, `/doctors/[slug]/book` | The patient’s active clinic directory and authenticated checkout |
| `/appointments` | View or cancel the signed-in patient’s visits |
| `/doctor/schedule` | View the current doctor's visits and open or block unbooked hours |
| `/admin/appointments` | Search the workspace’s records by reference or name |
| `/reception`, `/practice/calendar` | Assigned staff manage visits, arrivals, scheduling and branch-scoped booking links |
| `/practice/billing`, `/admin/analytics` | Authorized staff review practice subscription invoices and consultation collections in their separate ledgers |
| `/platform` | Separate operator workspace for verification, governance and support |

Public search reads a separate projection of approved clinic and practitioner listings. An authenticated patient books through the selected clinic’s catalogue. The original loopback demo includes fictional profiles and illustrative staff pages. Named clinic staff use the practice calendar and appointment register.

The migration in `db/001-booking.sql` defines workspaces, accounts, sessions, doctors, clinics, visit types, working slots, appointments, and payment records. Times are stored as instants and displayed in Africa/Harare. The server locks the chosen slot and creates its booking and payment in one transaction. A database uniqueness constraint prevents double booking.

The server resolves each account from an HTTP-only cookie with an opaque, randomly generated token. PostgreSQL stores its hash. Patients see their own bookings, doctors see their own schedule, and administrators see their clinic’s register. Switching roles is confined to the loopback demo. The pilot uses named accounts and separate sessions.

## Single-clinic pilot

Open `/access` to sign in. The clinic operator gives each participant a private seven-day activation link. The participant sets a password and can sign in again with their email. The browser receives a secure cookie on HTTPS. Signing out revokes that session. A new invitation redeemed for an existing member replaces their password and revokes their other sessions.

1. On an approved isolated database, run `npm run db:migrate` with its migration owner. Configure the web app and workers with the separate restricted logins documented in the [database setup](docs/design/clinic-isolation.md).
2. Use `scripts/pilot-clinic.example.json` for a fictional rehearsal. For clinic onboarding, copy it into the ignored `.medbook/` folder and supply the clinic details, a new workspace UUID, one clinician, the patient and admin roster, USD fee, and working hours. The weekdays use Monday = 1 and the times are in Harare.
3. Run `npm run pilot:provision -- --roster scripts/pilot-clinic.example.json --origin https://your-pilot.example` with that database in the environment. The command writes new activation links to an operator-only file in `.medbook/invitations/`. Give each person only their own link. To replace a lost invitation or password, add `--reissue member@example.org`.
4. Use separate browser profiles for the patient, clinician and admin. Book in the patient profile, move the visit in the doctor schedule, then search the original reference in Admin appointments. All three display the same time, fee and payment status.

The roster sets the initial weekly hours. Doctors can edit their own calendar under **Availability**. Clinic admins can manage a doctor's calendar from the same tab in their workspace. Add weekly time periods (including split shifts) and individual days off, then choose **Save availability**. The example roster offers 30-minute visits up to 28 days ahead in Harare time. The practice can configure service duration, booking horizon and lead time. The booking window advances automatically. Single-slot blocks are retained. If a new closure overlaps an existing appointment or active payment hold, the editor links to it for staff review. Re-running roster provisioning preserves staff changes.

The Vercel staging project runs the web app and a queue-triggered booking worker against one Neon database. Set `MEDBOOK_WORKER_MODE=queue` and a random `CRON_SECRET` in that project. Booking changes wake the worker, which reads its next deadline from PostgreSQL and schedules a delayed wake. A daily authenticated recovery job picks up interrupted work. The queue messages contain no patient or booking details. The standalone `booking:worker` command remains available for a long-running host. [Vercel Queues](https://vercel.com/docs/queues) The [release runbook](docs/production-release-runbook.md#independent-booking-worker-monitor) covers the separate opt-in monitor and operator alerts. It is not enabled by deploying the code.

Set `MEDBOOK_EMAIL_MODE=preview` for a rehearsal. The delivery log records opted-in email previews and the patient receives in-app reminders. To enable actual delivery, configure the verified sender described below. A staging database needs its own matching HTTPS callback configuration before enabling Paynow.

For a real inbox test before you own a domain, set `MEDBOOK_EMAIL_MODE=resend-test`, `MEDBOOK_EMAIL_FROM="MedBook Pilot <onboarding@resend.dev>"`, `RESEND_API_KEY` and `MEDBOOK_TEST_INBOX` on the staging web app and worker. Use the email address registered to your Resend account. Only that inbox receives email. Other opted-in addresses retain previews, and messages originally recorded as previews keep that status. [Resend test sender](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)

## Checks

```sh
npm test
npm run lint
npm run build
npm run typecheck
```

Tests use a temporary PostgreSQL cluster, a local wallet simulator and a fixture Paynow transport. They cover shared references, access boundaries, competing bookings, status transitions, signed gateway responses, replayed notifications, cancellation and retries. Merchant credentials are excluded from the test process.

## Wallet test payments

A verified payment received within the hold confirms the visit. Expiry releases the slot, even between worker cycles. A payment received after release is recorded and flagged in **Admin appointments → Needs payment review**. Staff can see its provider reference and mark it reviewed. Refunds are a separate financial action. Appointments confirmed before the introduction of holds keep their booking status.

**Local simulation** works without credentials in a loopback demo workspace. Choose a test outcome at checkout. Success settles after about five seconds, delayed success or cancellation after about thirty, and insufficient balance fails immediately. A pending payment updates while the appointment is open. **Check payment status** requests an immediate check.

**Paynow test mode** sends Express Checkout requests to Paynow using its published test numbers. MedBook prices visits in USD. Use the registered merchant email and a USD cart in test mode. Paynow controls each cart's currency and active methods. [Integration setup](https://developers.paynow.co.zw/docs/paynow/integration_generation/) · [Mobile payments](https://developers.paynow.co.zw/docs/paynow/initiate_mobile_transaction/) · [Test outcomes](https://developers.paynow.co.zw/docs/paynow/test_mode/)

Copy the Paynow settings from `.env.example` to `.env.local`, uncomment and fill them in, then restart the app. Set `PAYNOW_USD_WALLETS=ecocash` when EcoCash is the only enabled USD wallet. Existing installations that omit the wallet list offer both supported wallets. Set `PAYNOW_PUBLIC_BASE_URL` to the HTTPS origin that delivers `POST /api/payments/paynow/result` to this app. Incomplete merchant credentials disable wallet checkout and leave pay at clinic available.

### Connect a local preview to Paynow

1. In Paynow, open **Other Ways To Get Paid → Create/Manage Shopping Carts** and select your USD test integration. Keep **EcoCash USD** selected. If the only **OneMoney** row has a **ZWG** badge, leave that row unchecked and save the USD cart. Use **Email Key To Company Address** to retrieve the integration key. Leave the dashboard notification URL blank. MedBook sends its result URL with each checkout. [Paynow merchant setup](https://developers.paynow.co.zw/docs/paynow/integration_generation/)
2. Start the app with `npm run dev -- --port 3100`. In a second terminal run `npm run paynow:callback`. This starts a loopback relay on port 3101 that forwards the result POST to the same app. Its browser return page links back to My appointments on the test computer.
3. With an authenticated ngrok agent, run `ngrok http http://127.0.0.1:3101 --inspect=false` in a third terminal. Put the resulting HTTPS origin in `PAYNOW_PUBLIC_BASE_URL` in the Git-ignored `.env.local` file. MedBook appends `/api/payments/paynow/result`. Keep the app, relay and tunnel running through delivery. If the tunnel address changes, update the origin before starting new test bookings. [ngrok HTTP endpoints](https://ngrok.com/docs/gateway/agent/cli)
4. Open a doctor profile in the local browser, select a time and choose **EcoCash**. Confirm that the checkout shows **Paynow test mode**, choose **Successful payment**, and book. Leave My appointments open while Paynow sends its update. The relay prints the time and HTTP status of the callback. A successful delivery returns `200`.
5. Under the booking, use **Doctor schedule** and **Admin appointments** to compare the reference, amount, wallet and **Paid** status. Automatic status checks read the shared database. The **Check payment status** button can also ask Paynow directly if a notification is delayed.

To add OneMoney for these USD visits, request **OneMoney USD** from Paynow merchant support. Once Paynow activates it and you save the USD option on this cart, set `PAYNOW_USD_WALLETS=ecocash,onemoney` and restart MedBook. For a confirmed upcoming visit with a failed OneMoney payment, choose **Retry test payment** on the original booking. For local troubleshooting, setting `MEDBOOK_PAYNOW_DIAGNOSTICS=1` on the preview process enables redacted initiation errors in its server console. [Paynow's OneMoney USD activation guidance](https://paynow.co.zw/blog/onemoney-is-back-on-paynow-now-supporting-both-usd-and-zig-payments/)

Each wallet attempt has its own merchant trace, linked to the appointment reference. The server calculates the USD fee from the selected service, verifies Paynow signatures, and checks the amount and transaction identifiers before updating the shared payment. A return to the appointments page cannot mark a visit paid. If initiation is interrupted, **Check payment status** can recover the outcome using the original trace. An unconfirmed attempt stays pending to avoid a second wallet request. [Paynow notifications](https://developers.paynow.co.zw/docs/paynow/status_update/) · [Polling and merchant trace](https://developers.paynow.co.zw/docs/paynow/polling_status/)

The homepage clinic photograph and doctor portraits are AI-generated illustrations of fictional people.

## Rescheduling and appointment messages

In **Doctor schedule**, open a future confirmed visit, select an available time for the same doctor and service, and choose **Move appointment**. The patient, doctor and admin see the new time under the original reference and payment. **Appointment updates** in the patient view and **Message delivery** on staff records show confirmations, time changes, cancellations and reminders.

Confirmed visits more than 24 hours away get a reminder 24 hours before the visit. A booking inside that window gets its confirmation. Moving a visit replaces any outstanding reminders. Cancelling suppresses outstanding reminders and records a cancellation notice. Existing bookings receive future in-app reminders where applicable.

Patients can opt into email per booking. The local preview records these as **Email preview** and delivers in-app messages to **My appointments**. To send email, use a verified Resend sender, a server-side API key with sending and message-status access, and the email settings in `.env.example`. Set `MEDBOOK_EMAIL_MODE=resend`, `MEDBOOK_EMAIL_FROM` and `RESEND_API_KEY` before starting the app and worker. New opt-ins use the configured sender. Preview messages stay local. [Resend sending API](https://resend.com/docs/api-reference/emails/send-email) · [Provider delivery status](https://resend.com/docs/api-reference/emails/retrieve-email)

The local launcher runs the booking worker automatically. For a hosted install, run `npm run db:migrate`, then keep `npm run booking:worker` running alongside the web app against the same database. The worker processes holds and due messages with the browser closed. Each outbound email gets a persistent idempotency key. The delivery log distinguishes provider acceptance, delivery, suppression and failures. [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)
