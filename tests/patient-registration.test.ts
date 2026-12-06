import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, db } from "../lib/booking/database";
import {
  activateAccount,
  endSession,
  resetAccountPassword,
  signInAccount,
  tokenDigest,
} from "../lib/booking/identity";
import { guestRecoveryMail, issueGuestRecovery, openGuestBooking, guestBookingFor, closeGuestBooking, sendGuestRecovery } from "../lib/booking/guest-recovery";
import { mkdtemp, readFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { issueIdentityLink } from "../lib/booking/identity-mail";
import {
  endOtherSessions,
  preferencesFor,
  savePreferences,
} from "../lib/booking/patient-account";
import {
  patientClinics,
  selectPatientClinic,
} from "../lib/booking/patient-clinics";
import {
  beginGuestBooking,
  claimPatientSignup,
  issuePatientSignup,
} from "../lib/booking/patient-registration";
import {
  actorFor,
  book,
  checkoutOfferingFor,
  directoryFor,
  slotsFor,
  visitsFor,
} from "../lib/booking/store";
import { deskVisits, findReceptionPatients } from "../lib/booking/reception";
import { publicBookingChoice } from "../lib/discovery/publications";
import { registrationClinic } from "./fixtures/registration-clinic";

after(closePool);
const email = () => randomUUID() + "@example.test";
const password = "Fictional patient " + randomUUID();

test("registration only accepts a published booking, protects existing logins and rejects expired, withdrawn and replayed links", async () => {
  const clinic = await registrationClinic("First Test Clinic", "Dr. First");
  for (const path of [
    "//other.test/clinics/a/b/book",
    "https://other.test/",
    "/doctors/selected-doctor/book",
    "/clinics/workspace/b/book",
    "/admin/appointments",
  ])
    assert.equal(publicBookingChoice(path), null);
  assert.equal(
    await issuePatientSignup(email(), clinic.path, "published"),
    null,
  );
  assert.equal(
    await issuePatientSignup(clinic.members[0].email, clinic.path, "review"),
    null,
  );
  const address = email();
  const issue = () => issuePatientSignup(address, clinic.path, "review");
  const expired = (await issue())!;
  assert.ok(expired);
  assert.equal(await issue(), null);
  assert.equal(
    (await db().query("SELECT FROM pilot_logins WHERE email=$1", [address]))
      .rowCount,
    0,
  );
  await db().query(
    "UPDATE patient_signup_links SET expires_at=now()-interval '1 second' WHERE digest=$1",
    [tokenDigest(expired.code)],
  );
  assert.equal(
    await claimPatientSignup(expired.code, "Test Patient", password, "review"),
    null,
  );
  const withdrawn = (await issue())!;
  await db().query(
    "UPDATE provider_publications SET withdrawn_at=now() WHERE workspace_id=$1",
    [clinic.workspace],
  );
  assert.equal(
    await claimPatientSignup(
      withdrawn.code,
      "Test Patient",
      password,
      "review",
    ),
    null,
  );
  assert.equal(
    (await db().query("SELECT FROM pilot_logins WHERE email=$1", [address]))
      .rowCount,
    0,
  );
  await db().query(
    "UPDATE provider_publications SET withdrawn_at=NULL WHERE workspace_id=$1",
    [clinic.workspace],
  );
  const fresh = (await issue())!;
  await assert.rejects(
    claimPatientSignup(fresh.code, "x", password, "review"),
    /full name/,
  );
  await assert.rejects(
    claimPatientSignup(fresh.code, "Test Patient", "short", "review"),
    /password/,
  );
  const claims = await Promise.all(
    [1, 2].map(() =>
      claimPatientSignup(fresh.code, "Test Patient", password, "review"),
    ),
  );
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal(claims.find(Boolean)?.next, clinic.path);
  assert.equal(await issue(), null);
  const staff = await activateAccount(
    clinic.invites.find((i) => i.role === "doctor")!.code,
    password,
  );
  assert.equal(
    await selectPatientClinic(staff!.token, {
      booking: clinic.path,
      mode: "review",
    }),
    null,
  );
  const unverified = await activateAccount(
    clinic.invites.find((i) => i.role === "patient")!.code,
    password,
  );
  assert.equal(
    await selectPatientClinic(unverified!.token, {
      booking: clinic.path,
      mode: "review",
    }),
    null,
  );
});

test("a guest has a fresh clinic-only identity and contact details are not a login", async () => {
  const clinic = await registrationClinic("Guest First Clinic", "Dr. Guest First");
  const address = email();
  const session = await beginGuestBooking({
    next: clinic.path,
    name: "Guest Patient",
    email: address,
    phone: "0771234567",
  }, "review");
  assert.ok(session);
  const actor = await actorFor(session.token);
  assert.ok(actor);
  assert.equal(actor.workspace, clinic.workspace);
  const login = await db().query(
    "SELECT email,password_hash,email_verified_at FROM pilot_logins WHERE (workspace_id,account_id)=($1,$2)",
    [actor.workspace, actor.account],
  );
  assert.match(login.rows[0].email, /^guest-[a-f0-9-]+@guest\.medbook\.invalid$/);
  assert.equal(login.rows[0].password_hash, null);
  assert.equal(login.rows[0].email_verified_at, null);
  assert.equal(await signInAccount(address, password), null);
  const preferences = await preferencesFor(actor);
  assert.equal(preferences.email, address);
  assert.equal(preferences.phone, "+263771234567");
  assert.equal(preferences.email_by_default, false);
  assert.equal(preferences.guest, true);
  assert.deepEqual((await patientClinics(actor)).map(({ name }) => name), [clinic.clinic]);
  assert.deepEqual(await visitsFor(actor), []);
});

test("one verified login books independently in two workspaces and credential revocation reaches both", async () => {
  const [a, b] = await Promise.all([
    registrationClinic("North Test Rooms", "Dr. North"),
    registrationClinic("South Test Rooms", "Dr. South"),
  ]);
  const address = email();
  const issued = (await issuePatientSignup(
    address.toUpperCase(),
    a.path,
    "review",
  ))!;
  const registered = (await claimPatientSignup(
    issued.code,
    "Fictional New Patient",
    password,
    "review",
  ))!;
  const first = (await actorFor(registered.token))!;
  assert.equal(first.workspace, a.workspace);
  assert.equal((await preferencesFor(first)).verified, true);
  const slotA = (await slotsFor(first, "clinician"))[0];
  // Removing a marketplace listing also closes a previously opened private checkout.
  // The clinic-invited patient's established private roster still works.
  await db().query(
    "UPDATE clinic_publications SET withdrawn_at=now() WHERE workspace_id=$1",
    [a.workspace],
  );
  assert.deepEqual(await directoryFor(first), []);
  assert.equal(await checkoutOfferingFor(first, "selected-doctor"), null);
  assert.deepEqual(await slotsFor(first, "clinician"), []);
  await assert.rejects(book(first, slotA.id, "selected-doctor"));
  const invited = (await activateAccount(
    a.invites.find((i) => i.role === "patient")!.code,
    password,
  ))!;
  assert.ok(
    await checkoutOfferingFor(
      (await actorFor(invited.token))!,
      "selected-doctor",
    ),
  );
  await db().query(
    "UPDATE clinic_publications SET withdrawn_at=NULL WHERE workspace_id=$1",
    [a.workspace],
  );
  const refA = await book(first, slotA.id, "selected-doctor");
  await savePreferences(first, {
    phone: "0771234567",
    language: "English",
    email: true,
    revision: 0,
  });
  assert.equal(
    await selectPatientClinic(registered.token, { workspace: b.workspace }),
    null,
  );
  const join = () =>
    selectPatientClinic(registered.token, { booking: b.path, mode: "review" });
  const joins = await Promise.all([join(), join()]);
  assert.equal(joins.filter(Boolean).length, 1);
  const joined = joins.find((j) => j !== null)!;
  const second = (await actorFor(joined.token))!;
  assert.equal(second.workspace, b.workspace);
  assert.notEqual(first.account, second.account);
  assert.equal(await actorFor(registered.token), null);
  const prefs = await preferencesFor(second);
  assert.equal(prefs.email, address);
  assert.equal(prefs.phone, "");
  assert.equal(prefs.email_by_default, false);
  assert.deepEqual(await visitsFor(second, refA), []);
  const slotB = (await slotsFor(second, "clinician"))[0];
  await assert.rejects(book(second, slotA.id, "selected-doctor"));
  const refB = await book(second, slotB.id, "selected-doctor");
  assert.notEqual(refA, refB);
  assert.deepEqual(await visitsFor(first, refB), []);
  for (const [clinic, own, other, account] of [
    [a, refA, refB, first.account],
    [b, refB, refA, second.account],
  ] as const) {
    for (const role of ["doctor", "receptionist", "admin"] as const) {
      const signed = (await activateAccount(
        clinic.invites.find((i) => i.role === role)!.code,
        password,
      ))!;
      const actor = (await actorFor(signed.token))!;
      if (role === "receptionist") {
        assert.deepEqual(
          (await findReceptionPatients(actor, "Fictional New Patient")).map(
            (p) => p.id,
          ),
          [account],
        );
        assert.equal((await deskVisits(actor, { reference: own })).length, 1);
        assert.deepEqual(await deskVisits(actor, { reference: other }), []);
      } else {
        assert.deepEqual(
          (await visitsFor(actor)).map((v) => v.reference),
          [own],
        );
        assert.deepEqual(await visitsFor(actor, other), []);
      }
    }
  }
  assert.deepEqual(
    (await patientClinics(second)).map((c) => c.name),
    [a.clinic, b.clinic],
  );
  const home = (await signInAccount(address, password))!;
  await endOtherSessions(second, joined.token);
  assert.equal(await actorFor(home.token), null);
  assert.ok(await actorFor(joined.token));
  const back = (await selectPatientClinic(joined.token, {
    workspace: a.workspace,
  }))!;
  assert.equal((await actorFor(back.token))?.account, first.account);
  const another = (await signInAccount(address, password))!;
  const again = (await selectPatientClinic(another.token, {
    workspace: b.workspace,
  }))!;
  assert.equal((await actorFor(again.token))?.account, second.account);
  await db().query(
    "UPDATE accounts SET disabled_at=now() WHERE workspace_id=$1 AND id=$2",
    [b.workspace, second.account],
  );
  assert.equal(await actorFor(again.token), null);
  assert.equal(
    await selectPatientClinic(back.token, { booking: b.path, mode: "review" }),
    null,
  );
  await db().query(
    "UPDATE accounts SET disabled_at=NULL WHERE workspace_id=$1 AND id=$2",
    [b.workspace, second.account],
  );
  const recovery = (await issueIdentityLink("reset", address))!;
  assert.equal(
    await resetAccountPassword(recovery.code, "Replacement " + password),
    true,
  );
  assert.equal(await actorFor(back.token), null);
  assert.equal(await actorFor(again.token), null);
});

test("guest recovery after logout verifies the original mailbox and is read-only and single-booking", async () => {
  const [first, second] = await Promise.all([
    registrationClinic("Guest Recovery First", "Dr. Recovery One"),
    registrationClinic("Guest Recovery Second", "Dr. Recovery Two"),
  ]);
  const address = email();
  async function booking(clinic: typeof first, contact: string) {
    const session = (await beginGuestBooking({
      next: clinic.path,
      name: "Guest Recovery Fixture",
      email: contact,
      phone: "0771234567",
    }, "review"))!;
    const actor = (await actorFor(session.token))!;
    const slots = await slotsFor(actor, "clinician");
    const ref = await book(actor, slots[0].id, "selected-doctor");
    return { session, actor, slots, ref };
  }
  const own = await booking(first, address);
  const other = await booking(second, email());
  const secondRef = await book(own.actor, own.slots[1].id, "selected-doctor");
  await endSession(own.session.token);
  assert.equal(await actorFor(own.session.token), null);
  assert.equal(await issueGuestRecovery(address, other.ref), null);
  assert.equal(await issueGuestRecovery(email(), own.ref), null);
  assert.equal(await guestBookingFor(), null);

  // Same restricted-service mail path as the form, with no real email.
  const mailbox = await mkdtemp(join(tmpdir(), "medbook-guest-test-"));
  const oldDir = process.env.MEDBOOK_ACCOUNT_PREVIEW_DIR;
  process.env.MEDBOOK_ACCOUNT_PREVIEW_DIR = mailbox;
  let code: string;
  try {
    await sendGuestRecovery(address, own.ref, { mode: "preview", origin: "http://localhost:3476" });
    const files = await readdir(mailbox);
    assert.equal(files.length, 1);
    const message = JSON.parse(await readFile(join(mailbox, files[0]), "utf8"));
    assert.equal(message.to, address);
    const url = new URL(message.link);
    assert.equal(url.pathname, "/access/guest-booking/open");
    assert.equal(url.search, "");
    code = new URLSearchParams(url.hash.slice(1)).get("code")!;
  } finally {
    if (oldDir === undefined) delete process.env.MEDBOOK_ACCOUNT_PREVIEW_DIR;
    else process.env.MEDBOOK_ACCOUNT_PREVIEW_DIR = oldDir;
    await rm(mailbox, { recursive: true, force: true });
  }
  assert.equal(await guestBookingFor(code), null, "email token is not a view session");
  const claims = await Promise.all([openGuestBooking(code), openGuestBooking(code)]);
  assert.equal(claims.filter(Boolean).length, 1);
  const token = claims.find(Boolean)!;
  const view = (await guestBookingFor(token))!;
  assert.equal(view.reference, own.ref);
  assert.equal(view.clinic, first.clinic);
  assert.deepEqual(Object.keys(view).sort(), ["clinic", "reference", "starts_at", "status"]);
  assert.notEqual(view.reference, secondRef);
  assert.equal(await actorFor(token), null, "grant cannot become a patient session");
  assert.equal(await issueIdentityLink("reset", address), null);
  assert.equal(await openGuestBooking(code), null);
  await closeGuestBooking(token);
  assert.equal(await guestBookingFor(token), null);

  const expired = (await issueGuestRecovery(address, own.ref))!;
  await db().query("UPDATE guest_booking_access SET expires_at=clock_timestamp() WHERE digest=$1", [tokenDigest(expired.code)]);
  assert.equal(await openGuestBooking(expired.code), null);
  const fresh = (await issueGuestRecovery(address, own.ref))!;
  await db().query("UPDATE patient_preferences SET guest_contact_email=$3 WHERE (workspace_id,account_id)=($1,$2)", [own.actor.workspace, own.actor.account, email()]);
  assert.equal(await openGuestBooking(fresh.code), null);
});

test("Vercel preview guest recovery is limited to the canonical staging deployment and configured pilot inbox", () => {
  const hostname = "medbook-pilot-staging-fictional-project.vercel.app";
  const env = {
    MEDBOOK_GUEST_RECOVERY: "1",
    VERCEL: "1",
    VERCEL_ENV: "preview",
    VERCEL_URL: hostname,
    MEDBOOK_EMAIL_MODE: "resend-test",
    MEDBOOK_EMAIL_FROM: "onboarding@resend.dev",
    MEDBOOK_TEST_INBOX: "fictional-pilot@example.test",
    RESEND_API_KEY: "fixture-never-sent",
  };
  const old = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  try {
    Object.assign(process.env, env);
    const mail = guestRecoveryMail(hostname);
    assert.deepEqual(mail, {
      mode: "resend",
      origin: "https://" + hostname,
      pilotInbox: env.MEDBOOK_TEST_INBOX,
    });
    assert.equal(guestRecoveryMail("medbookzw.vercel.app"), null);
    assert.equal(guestRecoveryMail("other-preview.vercel.app"), null);
    process.env.MEDBOOK_TEST_INBOX = "";
    assert.equal(guestRecoveryMail(hostname), null);
    process.env.MEDBOOK_TEST_INBOX = env.MEDBOOK_TEST_INBOX;
    process.env.MEDBOOK_EMAIL_MODE = "resend";
    assert.equal(guestRecoveryMail(hostname), null);
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
