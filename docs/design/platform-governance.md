# Stage 3C · Platform governance and verification

MedBook Admin is a separate operator workspace. In this local rehearsal, a practice submits separate facility and practitioner credentials. A reviewer checks a private registry extract, records a reason and sets the validity period. The same decision controls the directory, available times and new bookings. The clinic retains responsibility for following up existing appointments.

## Rehearse a decision

1. Open the operator sign-in and use **Noor Dhlamini**, the fictional credential reviewer. The private rehearsal file contains a shared test password at the top and a separate entry for each operator. Enter Noor’s email and the password. At **Verify your identity**, use one unused recovery code from Noor’s entry. You can also use a registered authenticator or generate a current test code in the project directory with `node --import tsx lib/platform/identity-code.ts noor.platform@example.test`. [Local operator sign-in](http://localhost:3476/platform/access) · [Fictional operator credentials](../../.medbook/design-review/platform-accounts.json)
2. In **Verification**, open **Dr. Nyasha Gondo** at **Ridgeway Consulting Rooms**, then **Claim case**. Open the registry extract. For this exercise the reference is **FICTIONAL-RDG-202**. Use today’s date for the check, a future date for **Valid through**, and record the approval only after reviewing the material. Ridgeway’s separate facility decision is already recorded. [Verification queue](http://localhost:3476/platform/verification)
3. Open a separate browser session as **Tariro Manyika**, the practice owner. In **Credential submissions**, check the status and expiry. After both approvals, search for the same offering at Ridgeway as a guest. For registration corrections or a renewal, save a draft or submit a new extract. The review fixture accepts the supplied fictional text file. [Practice submissions](http://localhost:3476/practice/verification) · [Practice sign-ins](../../.medbook/design-review/practice-accounts.json) · [Fictional extract for upload](../../.medbook/design-review/fictional-registry-extract.txt) · [Doctor search](http://localhost:3476/find-care)
4. Reopen the approved case as Noor, read the upcoming visit count and select **Suspend credential**. Review the clinic’s follow-up list and the patient’s existing appointment. Reinstatement requires an independently checked registry reference and validity period. These actions change only the retained fictional practice. The repeatable browser rehearsal exercises the same transitions in a separate disposable database.
5. Other sign-ins exercise narrower duties. **Tendai Maseko** handles submitted reports. **Simba Ncube** reconciles practice subscriptions. **Chiedza Moyo** reviews access, recent denials and audit exports. **Renee Banda** can review registry cases and a colleague’s proposed clinic information. [Support](http://localhost:3476/platform/support) · [Subscriptions](http://localhost:3476/platform/subscriptions) · [Audit log](http://localhost:3476/platform/audit) · [Access settings](http://localhost:3476/platform/settings)

## Acceptance and boundaries

| PRD area | Implemented local behavior |
| --- | --- |
| T05, UX10 · Human review | Private draft, submission, claim, request for information, rejection, approval, suspension, expiry and reinstatement. The case binds the reviewer’s decision to the submitted listing fields. An independent facility approval and a current provider decision govern publication. |
| T06 · Continuity of care | A suspension or expiry prevents a new reservation. Professional restrictions follow the named practitioner across their offerings. Booking history, patient cancellation and the clinic’s follow-up list remain available. Operator impact previews show counts. |
| T15 · Evidence | Text registry extracts up to 32 KiB are validated, quarantined and encrypted. The local scanner accepts a narrowly specified fictional extract. Other environments can use a loopback ClamAV scanner; unavailability leaves files in quarantine. A fresh, authorized operator requests a signed, single-use 120-second ticket bound to the case and session. The viewer uses sandboxed plain text and private, no-store responses. [Evidence service](../../lib/platform/evidence.ts) · [ClamAV daemon protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html) |
| T20, T25 · Privileged identity | Clinic and operator sessions have separate cookies and credentials. Password and TOTP or single-use recovery are required. Sessions expire after 30 minutes of inactivity or 8 hours total. Sensitive actions require a factor verified within 10 minutes. A new challenge rotates the session. Assigned roles, workspace scope and freshness are checked again on the server. [Identity tests](../../tests/platform-identity.test.ts) · [RFC 6238](https://datatracker.ietf.org/doc/html/rfc6238) |
| UX10, UX17 · Operations | Overview counts come from scoped records. The appointment screen exposes reference, branch, time, status and failed-notice count. The support queue uses categories, ownership, status and resolution. Reporters see their own reports. Clinic information is reviewed by a second operator and appears only on an eligible clinic’s public page. |
| UX11 · Finance | The former finance URL opens the operator workspace when governance is enabled. The platform grant and independent ledger assignment control transfer review. The Stage 3B ledger still records amounts, exceptions and receipts. Subscription access adjustments require fresh MFA and a reason. |
| Audit and access | Private case views, evidence reads, decisions, access changes, finance dispositions and audit CSV exports produce events. Only appropriately scoped leads can change another operator’s assignments and end their sessions. CSV export repeats the access and MFA checks, limits its fields, and records its audit reference. [Audit export](../../app/platform/audit/export/route.ts) · [Authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) |

A credential check covers the recorded registration and professional scope. A real registry check, approval to process real evidence, clinical escalation arrangements, a named finance authority, privileged-account enrollment and secret rotation, and validation with a maintained antivirus service require operational sign-off. Support tracks the handoff recorded by the operator. Human outreach stays with the responsible clinic. The local issuer and all regulator records in this rehearsal are fictional.

The migration preserves earlier private clinic diaries and approved publication records. Before admitting real patients, reconcile each intended public practice and practitioner with current regulator evidence, record the two decisions and rehearse the clinic’s response to an expiry or suspension. The public profile shows the recorded check date and approved professional scope only when both credential decisions match the published listing.

## Run locally

Build with `npm run build` and launch the protected preview with `npm run review:discovery`. The review launcher uses loopback PostgreSQL and enables `MEDBOOK_PLATFORM_ENABLED` with a local encryption key. The default application keeps privileged administration closed until it is configured. The three additive migrations introduce the operator identity, verification and operational records. Turning off the operator portal retains the credential history and existing booking safety checks. A production deployment and any use of real credentials require separate approval.

Use `npm test` for the database and application regressions and `node scripts/local.mjs test-platform-ui` for the browser workflow. The latter provisions a new fictional database and sign-ins. The visual and mobile lab harness uses the retained review server. [Identity migration](../../db/013-platform-identity.sql) · [Verification migration](../../db/014-platform-verification.sql) · [Operational migration](../../db/015-platform-operations.sql) · [Route inventory](route-inventory.md#package-3c-platform-routes)

With the local review server running and the project’s audit browser tools installed, run `node --import tsx docs/design/evidence/governance.cjs` for the responsive checks. Add `--performance` to run the cold mobile measurements separately. [Visual harness](evidence/governance.cjs) · [Disposable clinic rehearsal](evidence/governance-journey.cjs)

## Screenshots

| Interface | Phone | Desktop |
| --- | --- | --- |
| Before · platform entry | [390 px](evidence/governance/before-platform-390.png) | [1440 px](evidence/governance/before-platform-1440.png) |
| Before · clinic submission route | [390 px](evidence/governance/before-practice-verification-390.png) | [1440 px](evidence/governance/before-practice-verification-1440.png) |
| Before · finance review | [390 px](evidence/governance/before-finance-review-390.png) | [1440 px](evidence/governance/before-finance-review-1440.png) |
| Operator sign-in | [390 px](evidence/governance/operator-sign-in-390.png) | [1440 px](evidence/governance/operator-sign-in-1440.png) |
| Authenticator challenge | [390 px](evidence/governance/operator-challenge-390.png) | [1440 px](evidence/governance/operator-challenge-1440.png) |
| Work queues and practice activity | [390 px](evidence/governance/operator-overview-390.png) | [1440 px](evidence/governance/operator-overview-1440.png) |
| Clinic credential submissions | [390 px](evidence/governance/practice-verification-390.png) | [1440 px](evidence/governance/practice-verification-1440.png) |
| Verification queue | [390 px](evidence/governance/verification-queue-390.png) | [1440 px](evidence/governance/verification-queue-1440.png) |
| Credential review | [390 px](evidence/governance/verification-case-390.png) | [1440 px](evidence/governance/verification-case-1440.png) |
| Private evidence viewer | [390 px](evidence/governance/protected-extract-390.png) | [1440 px](evidence/governance/protected-extract-1440.png) |
| Finance workspace | [390 px](evidence/governance/subscriptions-390.png) | [1440 px](evidence/governance/subscriptions-1440.png) |
| Support workspace | [390 px](evidence/governance/support-390.png) | [1440 px](evidence/governance/support-1440.png) |
| Audit timeline | [390 px](evidence/governance/audit-trail-390.png) | [1440 px](evidence/governance/audit-trail-1440.png) |

Additional captures cover the practice and practitioner directories, operational appointments, patient reports, public clinic information and security settings. [Complete screenshot set](evidence/governance)

## Observed results

On 30 November 2026 the disposable clinic saved an incomplete facility draft, corrected a practitioner submission and obtained separate approvals. The guest directory published the practitioner after the second decision. Suspension left zero available slots. The patient could see the confirmed visit, payment state, follow-up message and cancellation control. The practice owner could find that same visit in the follow-up list. Reinstatement restored the listing. Moving the fictional credential past its expiry also removed the listing. [Browser rehearsal](evidence/governance/journey.json) · [Booking and credential tests](../../tests/platform-verification.test.ts)

The assigned finance operator reconciled a fictional USD 60.00 transfer and the practice owner opened the resulting receipt. A patient saw their complaint marked resolved after a support operator escalated it to the clinic. An auditor completed a fresh identity check before exporting the filtered record. The file omitted patient identity and visit references. Revoking a reviewer’s role ended their access to the private case. [Operations tests](../../tests/platform-operations.test.ts) · [Recorded decisions and audit events](evidence/governance/journey.json)

The browser suite checks 17 entry and workspace screens and five additional states in the credential workflow at 320, 390, 768, 1440 and 1920 CSS pixels. The screenshot set includes 10 baseline images and 46 updated images. The interaction checks cover keyboard navigation, sign-out and browser Back, an A4 print view, Firefox and emulated iPhone WebKit. [Baseline](evidence/governance/before.json) · [Workspace checks](evidence/governance/verification.json) · [Credential workflow screens](evidence/governance/workflow-screens.json)

All 110 screen and width combinations passed the automated accessibility, horizontal overflow and measured control-size checks. Visible controls or their associated labels had to measure at least 44 CSS pixels in each dimension on phones and tablets and 36 on desktop. Visual review also led to full-width phone filters, single-line status badges, and a follow-up notice that stays legible alongside the existing appointment. The optimized build, lint, TypeScript, 80 application/database tests and six additional built-app tests passed. [Phone support view](evidence/governance/support-390.png) · [Patient follow-up on a phone](evidence/governance/affected-appointment-390.png)

| Signed-in mobile screen | Median largest contentful paint | Median cumulative layout shift | JavaScript, estimated gzip |
| --- | ---: | ---: | ---: |
| Operator overview | 1.372 s | 0.01989 | 180.1 KB |
| Credential review | 1.528 s | 0.00088 | 180.9 KB |
| Practice credential submissions | 1.576 s | 0.00981 | 228.6 KB |
| Support queue | 1.420 s | 0.00024 | 180.9 KB |

Each median uses three cold Chromium navigations at 390 × 844 with 150 ms latency, a 1.6 Mbps download and 4× CPU slowdown. The slowest observed paint was 1.616 seconds. The practice submission screen sent the most JavaScript. Stage 3D covers physical phones, screen readers, interaction latency, pilot-volume load and observed clinic tasks. [Twelve mobile lab measurements](evidence/governance/performance.json) · [Release roadmap](../medbook-implementation-roadmap.md)
