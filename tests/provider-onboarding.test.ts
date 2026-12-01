import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db, closePool } from "../lib/booking/database";
import { actorFor, directoryFor } from "../lib/booking/store";
import { signInAccount, resetAccountPassword } from "../lib/booking/identity";
import { issueIdentityLink } from "../lib/booking/identity-mail";
import { availabilityFor, saveAvailability } from "../lib/booking/availability";
import { book } from "../lib/booking/store";
import { billingUsage } from "../lib/billing/entitlements";
import { currentSubscription } from "../lib/billing/subscriptions";
import { inviteStaff } from "../lib/practice/staff";
import { saveBranch } from "../lib/practice/settings";
import {
  issueProviderLink,
  claimProviderSignup,
} from "../lib/onboarding/signup";
import {
  savePractice,
  savePractitioner,
  editProfile,
  onboardingFor,
} from "../lib/onboarding/practice";
import type { Actor } from "../lib/booking/types";

const password = "Fictional setup " + randomUUID();
const details = {
  kind: "individual" as const,
  name: "Mango Test Rooms",
  city: "Gweru",
};
const profile = {
  practitioner: "",
  name: "Dr. Test Moyo",
  discipline: "General practice",
  qualifications: "MBChB",
  service: "General consultation",
  fee: 3500,
  minutes: 30,
  languages: "English, Shona",
  biography: "",
};
async function newOwner(trial = false) {
  const email = randomUUID() + "@example.test";
  const issued = await issueProviderLink(email);
  assert.ok(issued);
  const claim = await claimProviderSignup(
    issued.code,
    "Test Owner",
    password,
    trial,
  );
  assert.ok(claim);
  const actor = await actorFor(claim.token);
  assert.ok(actor);
  return { actor, email };
}
test.after(closePool);
test("one verified address creates one private Basic practice; repeated claims cannot reopen or overwrite it", async () => {
  const email = randomUUID() + "@example.test";
  const issued = await issueProviderLink(email);
  assert.ok(issued);
  assert.equal(await issueProviderLink(email.toUpperCase()), null);
  assert.equal(
    (await db().query("SELECT FROM pilot_logins WHERE email=$1", [email]))
      .rowCount,
    0,
  );
  const [a, b] = await Promise.all([
    claimProviderSignup(issued.code, "Fictional Owner", password, false),
    claimProviderSignup(issued.code, "Fictional Owner", password, false),
  ]);
  assert.equal([a, b].filter(Boolean).length, 1);
  const owner = await actorFor((a ?? b)!.token);
  assert.ok(owner);
  assert.equal(owner.role, "admin");
  const bill = await currentSubscription(db(), owner.workspace);
  assert.equal(bill?.status, "active");
  assert.equal(bill?.code, "basic");
  assert.ok(await signInAccount(email, password));
  assert.equal(await issueProviderLink(email), null);
  assert.equal(
    (
      await db().query(
        "SELECT FROM pilot_logins WHERE email=$1 AND email_verified_at IS NOT NULL",
        [email],
      )
    ).rowCount,
    1,
  );
  assert.equal((await onboardingFor(owner)).kind, null);
  await savePractice(owner, details);
  await savePractitioner(owner, profile);
  const summary = await onboardingFor(owner);
  assert.equal(summary.profile?.fee_cents, 3500);
  assert.equal(summary.published, false);
  assert.equal((await billingUsage(db(), owner.workspace)).seats, 1);
  await assert.rejects(
    inviteStaff(
      owner,
      {
        name: "Other Doctor",
        email: randomUUID() + "@example.test",
        role: "doctor",
        branch: summary.clinic_id!,
        discipline: "Dentistry",
      },
      "setup",
    ),
    /seat/i,
  );
  const patient: Actor = {
    workspace: owner.workspace,
    account: "local-patient",
    name: "Fictional patient",
    role: "patient",
    demo: false,
  };
  await db().query(
    "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'patient',$3)",
    [patient.workspace, patient.account, patient.name],
  );
  assert.deepEqual(await directoryFor(patient), []);
  const calendar = (await availabilityFor(owner, summary.doctor_id!)).calendar!;
  await saveAvailability(owner, summary.doctor_id!, calendar.revision, {
    weekly: [{ weekday: 1, start: 480, end: 600 }],
    daysOff: [],
  });
  const candidate = (
    await db().query(
      "SELECT id::text FROM schedule_slots WHERE workspace_id=$1 AND starts_at>now() ORDER BY starts_at LIMIT 1",
      [owner.workspace],
    )
  ).rows[0];
  assert.ok(candidate);
  await assert.rejects(
    book(patient, candidate.id, summary.doctor_id!),
    /unavailable/i,
  );
  const current = await onboardingFor(owner);
  await editProfile(owner, {
    ...profile,
    revision: current.revision,
    biography: "Updated practitioner biography.",
  });
  await assert.rejects(
    editProfile(owner, { ...profile, revision: current.revision }),
    /changed/i,
  );
  assert.equal(
    (
      await db().query("SELECT medbook_credential_eligible($1,$2,$3) ok", [
        owner.workspace,
        summary.clinic_id,
        summary.doctor_id,
      ])
    ).rows[0].ok,
    false,
  );
  await assert.rejects(onboardingFor({ ...owner, role: "patient" } as Actor));
  await assert.rejects(
    savePractice(owner, { ...details, name: "A conflicting browser tab" }),
  );
});
test("expired links create no practice and verified owner recovery revokes the old session", async () => {
  const unused = randomUUID() + "@example.test",
    issued = await issueProviderLink(unused);
  assert.ok(issued);
  await db().query(
    "UPDATE provider_signup_links SET expires_at=now()-interval '1 second' WHERE email=$1",
    [unused],
  );
  assert.equal(
    await claimProviderSignup(issued.code, "Fictional Owner", password, false),
    null,
  );
  assert.equal(
    (await db().query("SELECT FROM pilot_logins WHERE email=$1", [unused]))
      .rowCount,
    0,
  );
  const { email, actor } = await newOwner();
  const old = await signInAccount(email, password);
  assert.ok(old);
  const link = await issueIdentityLink("reset", email);
  assert.ok(link);
  const changed = "Fictional recovery " + randomUUID();
  assert.equal(await resetAccountPassword(link.code, changed), true);
  assert.equal(await actorFor(old.token), null);
  assert.equal(await resetAccountPassword(link.code, password), false);
  const session = await signInAccount(email, changed);
  assert.ok(session);
  assert.equal((await actorFor(session.token))?.workspace, actor.workspace);
});
test("a clinic uses an invited practitioner, an explicit trial and source data for the private profile", async () => {
  const previous = process.env.MEDBOOK_MANUAL_INVOICES;
  process.env.MEDBOOK_MANUAL_INVOICES = "1";
  try {
    const { actor } = await newOwner(true);
    const other = (await newOwner()).actor;
    assert.equal(
      (await currentSubscription(db(), actor.workspace))?.status,
      "trial",
    );
    await savePractice(actor, { ...details, kind: "clinic" });
    const setup = await onboardingFor(actor);
    assert.ok(setup.clinic_id);
    const invite = await inviteStaff(
      actor,
      {
        name: "Dr. Fictional Ncube",
        role: "doctor",
        email: randomUUID() + "@example.test",
        branch: setup.clinic_id,
        discipline: "Dentistry",
      },
      "setup",
    );
    const configuredBranch = await saveBranch(
      other,
      {
        revision: 0,
        name: details.name,
        city: details.city,
        move: null,
        cancel: 0,
      },
      "setup",
    );
    await savePractice(other, { ...details, kind: "clinic" });
    assert.equal((await onboardingFor(other)).clinic_id, configuredBranch);
    await assert.rejects(
      savePractitioner(other, { ...profile, practitioner: invite.id }),
    );
    await savePractitioner(actor, {
      ...profile,
      practitioner: invite.id,
      discipline: "Dentistry",
    });
    assert.equal(
      (await onboardingFor(actor)).profile?.doctor,
      "Dr. Fictional Ncube",
    );
    assert.equal((await billingUsage(db(), actor.workspace)).seats, 1);
    assert.equal(
      (
        await db().query("SELECT FROM billing_invoices WHERE workspace_id=$1", [
          actor.workspace,
        ])
      ).rowCount,
      0,
    );
  } finally {
    if (previous === undefined) delete process.env.MEDBOOK_MANUAL_INVOICES;
    else process.env.MEDBOOK_MANUAL_INVOICES = previous;
  }
});
