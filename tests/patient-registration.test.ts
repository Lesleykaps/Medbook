import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, db } from "../lib/booking/database";
import {
  activateAccount,
  resetAccountPassword,
  signInAccount,
  tokenDigest,
} from "../lib/booking/identity";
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

test("a guest can start booking without an account and return at another clinic", async () => {
  const [firstClinic, secondClinic] = await Promise.all([
    registrationClinic("Guest First Clinic", "Dr. Guest First"),
    registrationClinic("Guest Second Clinic", "Dr. Guest Second"),
  ]);
  const address = email();
  const firstSession = (await beginGuestBooking(
    {
      next: firstClinic.path,
      name: "Guest Patient",
      email: address,
      phone: "0771234567",
    },
    "review",
  ))!;
  const firstActor = (await actorFor(firstSession.token))!;
  assert.equal(firstActor.workspace, firstClinic.workspace);
  const guestLogin = await db().query(
    "SELECT password_hash,email_verified_at IS NOT NULL AS verified FROM pilot_logins WHERE email=$1",
    [address],
  );
  assert.equal(guestLogin.rows[0].password_hash, null);
  assert.equal(guestLogin.rows[0].verified, false);
  assert.equal(await signInAccount(address, password), null);

  const secondSession = (await beginGuestBooking(
    {
      next: secondClinic.path,
      name: "Guest Patient",
      email: address,
      phone: "0771234567",
    },
    "review",
  ))!;
  const secondActor = (await actorFor(secondSession.token))!;
  assert.equal(secondActor.workspace, secondClinic.workspace);
  assert.deepEqual(
    (await patientClinics(secondActor)).map((clinic) => clinic.name),
    [firstClinic.clinic, secondClinic.clinic],
  );
  assert.equal((await preferencesFor(secondActor)).phone, "+263771234567");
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
