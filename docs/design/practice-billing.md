# Stage 3B · Practice subscriptions and invoicing

The local candidate lets the named practice owner enroll, request a monthly invoice, record a transfer reference and retrieve a receipt. An independently assigned finance reviewer checks the transfer against a statement. Each subscription belongs to a workspace. Patient consultation payments and records stay in their existing ledger.

## Try the fictional practice

With the Stage 3C review launcher, the finance link now opens MedBook Admin and requires the independently enrolled finance operator’s authenticator. Use Simba’s **platform** credentials for that part of the rehearsal. The owner continues with the practice sign-in. [Operator sign-in and instructions](platform-governance.md#rehearse-a-decision)

1. Sign in as **Tariro Manyika**, owner of Milton Park Medical Rooms. The dashboard shows the Clinic plan, its term dates, practitioner seats, branches and subscription invoices. A practitioner working at two branches uses one seat. [Local billing dashboard](http://localhost:3476/practice/billing) · [Fictional owner and reviewer sign-ins](../../.medbook/design-review/billing-accounts.json)
2. Open **INV-1**. It has a verified **USD 60.00** bank transfer. **View receipt** shows the applied amount, transfer reference and covered period. **Print receipt** produces the MedBook Pro document. [Prepared invoice](http://localhost:3476/practice/billing/invoices/INV-1) · [Prepared receipt](http://localhost:3476/practice/billing/invoices/INV-1/receipt)
3. **INV-2** is prepared as an open renewal with payment details awaiting review. In a separate browser session, sign in as **Simba Ncube**, the assigned fictional reviewer. For this rehearsal the independent statement is a **bank** entry for **USD 60.00**, reference **FICTIONAL-MB-SUB-002**. Enter the statement fields and choose **Verify payment**. [Finance workspace](http://localhost:3476/finance/subscriptions)
4. Return to the owner’s invoice and choose **Refresh payment status**. The receipt shows the same reference. An early renewal starts when the current paid term ends. This action updates the local fixture. The automated rehearsal uses a fresh database for repeatable runs. [Prepared renewal](http://localhost:3476/practice/billing/invoices/INV-2)

The rehearsal uses invented transfer references. Live pricing, tax treatment, settlement account instructions, named finance authority and clinic acceptance require separate sign-off before issuing live invoices.

## Terms used in the rehearsal

| Decision | Implemented behavior |
| --- | --- |
| Enrollment | Practices without a subscription keep their existing access. Starting the 14-day Clinic trial is an explicit owner action. The owner confirms the billing name used on issued invoices. |
| Versioned plans | Pilot prices are USD 0 for Basic, USD 20 per month for Professional and USD 60 per month for Clinic. The paid plans include reception. Basic and Professional allow one practitioner and one branch. Clinic allows five practitioners and two branches. Enterprise terms require a separate agreement. New catalog versions preserve enrolled renewal prices and historical documents. |
| Start, renewal and plan change | Verification converts a trial or lapsed period to one paid calendar month. An early paid renewal or change starts at the existing paid term’s end. A scheduled Basic downgrade takes effect at the boundary. Harare dates and times appear on receipts. |
| Grace and expiry | The first two days after an unpaid term are past due, followed by five days of grace. Paid capacity then pauses. Staff can still manage and cancel existing visits or export the diary. A scheduled cancellation ends at the purchased term boundary. A separately authorized finance supervisor can suspend or restore a subscription, with a recorded reason. |
| Seat and branch limits | Seats count active named practitioners and live invitations. Branch offerings for the same clinician count once. Concurrent expansion requests serialize. A downgrade below current usage preserves existing staff, branch records and appointments. New invitations and branches follow the effective limits. |
| Amounts and extra charges | One invoice covers a full month at its selected USD price. No automatic collection, mid-term proration, tax calculation or automatic refund is configured. Booking emails carry no extra charge in the pilot. The email usage counter includes provider-accepted jobs first attempted in the current Harare calendar month. |
| Manual issuance | The server switch `MEDBOOK_MANUAL_INVOICES=1` enables enrollment and new invoices. Existing ledger reads and review of already-submitted transfers remain available when issuance pauses. Local test launchers enable the switch explicitly. |
| Independent review | A named reviewer receives an explicit grant for one practice from a separate workspace. Clinic staff cannot grant this permission. The issuer, amount, currency, plan, term and receipt all come from the server. |

## Reconciliation and acceptance

| Check | Case |
| --- | --- |
| T12 · Amount and currency | A mismatch produces an exception. The owner can submit corrected details. Only an exact, independently checked transfer source, reference, amount and currency can produce a receipt. |
| Retries and concurrency | A transfer reference can settle one invoice for its collection method. Two verifications produce one receipt and one paid term. Replaying an invoice request after settlement returns the original document. |
| T13 and UX11 · Billing issues | The owner sees trial, active, overdue, grace, cancelled, expired and suspended states from persisted terms. Existing patient and clinician appointment records, cancellation and scoped exports remain usable. |
| T23 · Downgrade | A practice can schedule a smaller plan after seeing its consequences. New capacity is enforced in the server, including staff invitation, activation and branch setup. |
| Access and audit | A regular manager, patient and practitioner have no billing authority. Another practice owner cannot retrieve the documents. Immutable receipt and invoice snapshots preserve the original price and payer. Finance events identify the acting account and disposition. |

Owners create invoices in the signed-in application or through the same-origin, owner-authorized checkout endpoint. The subscription endpoint returns the signed-in owner’s workspace only. Invoice, proof, independent check and receipt are distinct database records. Workspace locks serialize term changes and the unique transfer reference prevents duplicate credit across invoices. [Billing routes](route-inventory.md#package-3b-billing-routes) · [Subscription schema](../../db/012-practice-billing.sql) · [Ledger tests](../../tests/billing-ledger.test.ts) · [Entitlement tests](../../tests/billing-entitlements.test.ts) · [PostgreSQL row locking](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS)

## Reproduce locally

Build with `npm run build` and start the fictional preview with `npm run review:discovery`. Run `npm test` for database regressions and `node scripts/local.mjs test-billing-ui` for an isolated browser rehearsal. The simulated statement in that rehearsal is entered through the ordinary finance form. Package 3C covers broader platform governance, operator MFA and commercial administration. [Implementation roadmap](../medbook-implementation-roadmap.md)

## Screenshots

| Interface | Phone | Desktop |
| --- | --- | --- |
| Before · practice settings | [390 px](evidence/billing/before-settings-390.png) | [1440 px](evidence/billing/before-settings-1440.png) |
| Before · billing entry returned 404 | [390 px](evidence/billing/before-billing-390.png) | [1440 px](evidence/billing/before-billing-1440.png) |
| Practice billing | [390 px](evidence/billing/billing-overview-390.png) | [1440 px](evidence/billing/billing-overview-1440.png) |
| Invoice in review | [390 px](evidence/billing/open-invoice-390.png) | [1440 px](evidence/billing/open-invoice-1440.png) |
| Paid invoice | [390 px](evidence/billing/paid-invoice-390.png) | [1440 px](evidence/billing/paid-invoice-1440.png) |
| Verified receipt | [390 px](evidence/billing/payment-receipt-390.png) | [1440 px](evidence/billing/payment-receipt-1440.png) |
| Finance review | [390 px](evidence/billing/payment-reconciliation-390.png) | [1440 px](evidence/billing/payment-reconciliation-1440.png) |

The print view keeps the MedBook Pro identity, the invoice and receipt references, the amount and the term. [Printed receipt](evidence/billing/payment-receipt-print.png)

## Observed results

On 30 November 2026, eight fictional account holders across three workspaces and a signed-out visitor exercised the optimized local build. For the USD 60.00 Clinic invoice, a short payment, a ZWG payment and a payment from the wrong channel each left the balance outstanding. Two simultaneous submissions of the matching bank statement produced one verified receipt. A separate database test presented the same transfer to two practices and only one invoice could claim it. [Browser rehearsal results](evidence/billing/journey.json) · [Ledger regression tests](../../tests/billing-ledger.test.ts)

Both practitioners kept their access after the owner scheduled a downgrade to the one-seat Basic plan. A third invitation was blocked. In the expiry rehearsal, staff exported the existing diary and the patient cancelled a USD 35.00 pay-at-clinic visit. The cancellation voided the consultation balance and the owner could still open the paid subscription receipt. [Entitlement tests](../../tests/billing-entitlements.test.ts) · [Browser rehearsal](evidence/billing/journey.json)

The database and application suite passed all 66 tests. Five additional built-app tests passed across public entry, identity, discovery, practice operations and billing. Lint, TypeScript and the optimized build passed.

Six screens were checked at 320, 390, 768, 1440 and 1920 px. All 30 scans had zero automated accessibility findings, horizontal overflow or undersized controls under the measured thresholds (44 px on phone and tablet, 36 px on desktop). Twelve interaction checks covered keyboard navigation, access by role, sign-out, the pending invoice refresh, the printed receipt, Firefox and emulated iPhone WebKit. Four baseline and 13 updated screenshots are available. [Baseline observations](evidence/billing/before.json) · [Browser checks](evidence/billing/verification.json) · [Screenshots](evidence/billing)

| Signed-in mobile screen | Median largest contentful paint | Median cumulative layout shift | JavaScript, gzip |
| --- | ---: | ---: | ---: |
| Subscription and billing | 0.800 s | 0.00000 | 223.4 KB |
| Open invoice | 0.772 s | 0.00021 | 223.4 KB |
| Payment receipt | 0.756 s | 0.00024 | 223.4 KB |
| Finance reconciliation | 0.788 s | 0.01995 | 148.3 KB |

Each median covers three cold local Chromium navigations at 390 × 844, with 150 ms latency, a 1.6 Mbps download and 4× CPU slowdown. The slowest measured paint was 0.820 seconds. Field interaction latency, physical phones, screen readers and clinic-observed usability still need testing. [Twelve mobile measurements](evidence/billing/performance.json)
