# MedBook Pro acquisition and provider onboarding

The local candidate covers the provider entry specified in PRD ``5.1, 8 and 22.9. A solo practitioner can create a private workspace, describe a service and prepare a listing. A clinic owner can invite a named practitioner and attach that practitioner’s first service to the chosen branch.

## Try it locally

1. Open the public MedBook Pro page from **For providers** on the patient homepage. Compare the four plans and open **Set up your practice**. [Local MedBook Pro](http://localhost:3476/for-providers) · [Plan comparison](http://localhost:3476/pricing)
2. To try a new account, enter an unused fictional address ending in `@example.test`. The review launcher writes a private JSON email preview under `.medbook/design-review/account-mail`. Open the `link` field on this PC within 30 minutes. Choose a full name and password. Basic is the default. The 14-day Clinic trial requires an explicit selection.
3. To review an existing private practice, use the fictional owner sign-in card at `.medbook/design-review/provider-setup-owner.json`. The local review launcher prepares this example with a branch and a US$35 service. Its weekly hours and credentials are left for the reviewer to enter. [Practice setup](http://localhost:3476/practice/onboarding)
4. From the checklist, save weekly hours, preview the patient-facing details, and open **Manage credential submissions**. The facility licence and practitioner registration have separate forms, evidence and decisions. For a submitted item, open its detail to see the decision, public reason and actions available to the owner.
5. Sign out, then sign in again through the ordinary MedBook sign-in screen. The same owner returns to their saved checklist. Staff invited to a clinic use their own activation link and role-specific workspace.

To restart the review after stopping it, run `npm run build` and `npm run review:discovery`. The review uses a loopback PostgreSQL database, a local mail preview and a fictional evidence scanner.

## Data and access

- Claiming a valid, single-use email link creates the workspace, verified owner record, subscription and session in one transaction. The link carries a random code in its URL fragment. Issuance is rate-limited, and a registered email cannot create another owner account.
- The first branch, named practitioner and visit type go into the practice’s regular tables. The owner dashboard, availability editor, billing seat count and profile preview all read those records. A solo owner’s practitioner consumes one seat. A team chooses a practitioner invited to the same branch.
- New self-service practices require a current facility approval, a current approval for the specific practitioner offering, and the matching published details. The same database rule gates public and patient discovery, available slots and booking writes. Changing approved details, a suspension or an expired credential can remove availability immediately. Existing pilot practices retain their established credential rules.
- Account recovery supports patients and verified self-service owners. Successful recovery revokes open sessions. A different staff or operator account cannot use this owner recovery mechanism.
- The installation may assign one existing verification officer through `MEDBOOK_PROVIDER_REVIEWER_EMAIL`. The database records a verification-only grant and an audit event. Without an assignment, submissions stay private pending allocation. The existing independent verification and operator MFA rules apply.

## Commercial and release decisions

The plan comparison uses the public versions of the billing catalogue. The local pilot shows Basic free, Professional US$20/month, Clinic US$60/month, and Enterprise by agreement. Basic and Professional allow one practitioner and one branch. Clinic allows five practitioners and two branches. Reception is enabled on Professional, Clinic and Enterprise. Subscription terms and consultation fees are separate.

The review uses the proposed prices. Publication of paid amounts requires `MEDBOOK_PUBLIC_PRICING_APPROVED=1`. New owner signup requires `MEDBOOK_PROVIDER_SIGNUP=1` and a functioning account mail transport. Live sender approval, credential review staffing, commercial terms, clinical and privacy sign-off, and staging and production authorization remain open. The clinic rehearsal can proceed later with fictional participants.

## Evidence

The optimized build, TypeScript check, lint, 83 database and workflow tests, guest access test, two discovery and patient route regressions, and the provider browser journey passed locally. Upgrading a populated copy of the tagged pilot database from six to sixteen migrations preserved the two historical visits, their payment states and five notification records across all three roles. Running the migrations again preserved the result.

Chromium exercised two independent owner accounts through the normal signup screens. The solo owner verified an address, saved a US$35 visit and weekly hours, submitted both credentials and signed back into the same workspace. A separately authenticated verification officer approved the two submissions. The practice had zero bookable slots before both approvals. An edit to an approved profile withdrew its listing and availability until the new details could be reviewed. The clinic owner opted into a trial, invited a practitioner and saved that person’s service. Firefox and emulated iPhone WebKit also navigated from the Pro overview through pricing to signup.

Nine interfaces were measured at 320, 390, 768, 1440 and 1920 CSS pixels. The 45 combinations produced zero detected axe violations, page-width overflows or undersized controls under the project’s target-size checks. The screenshot folder contains six before captures and eighteen after captures. The new private checklist and profile preview have after captures only. Physical-device and assistive-technology user testing still belongs to the clinic rehearsal.

Three cold phone-width navigations per public route used 150 ms of latency, a 1.6 Mbps download and fourfold CPU slowdown. The laboratory p75 largest contentful paint was 1.88 seconds on the Pro overview, 1.78 seconds on pricing and 1.57 seconds on signup. The highest route p75 cumulative layout shift was 0.0066. These figures describe the local test environment. [Mobile measurements and browser version](evidence/provider-onboarding/mobile.json)

[Before screenshots and HTTP results](evidence/provider-onboarding/before.json) · [Phone and desktop captures](evidence/provider-onboarding/) · [Browser journey, accessibility and timings](evidence/provider-onboarding/journey.json) · [Tagged pilot migration](evidence/provider-onboarding/pilot-upgrade.json) · [Provider regression tests](../../tests/provider-onboarding.test.ts)

Reproduce the browser journey with `npm run build` followed by `npm run test:onboarding`. The harness starts a disposable PostgreSQL database and local Next.js server. It captures fictional interfaces and stores capability links and passwords only in its temporary private dataset.

With the local review running, set `MEDBOOK_MOBILE_SCOPE=provider-onboarding` and run `node --import tsx docs/design/evidence/release-mobile.cjs` to repeat the throttled measurements.
