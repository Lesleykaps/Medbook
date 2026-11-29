import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { metadata as activationPage } from "../app/access/activate/page";
import { POST as submitClinicForm } from "../app/access/session/route";
import { after, test } from "node:test";
import roster from "../scripts/pilot-clinic.example.json";
import { closePool, db, transaction } from "../lib/booking/database";
import {
  activateAccount,
  endSession,
  signInAccount,
} from "../lib/booking/identity";
import { provisionClinic } from "../lib/booking/provision";
import {
  actorFor,
  changePreviewRole,
  directoryFor,
  reschedule,
  slotsFor,
  visitsFor,
} from "../lib/booking/store";
import { bookWithPayment } from "../lib/payments/service";
import { runBookingJobs } from "../scripts/booking-worker.mjs";

after(closePool);

test("the same-origin activation form establishes a secure session and sign-out revokes it", async () => {
  assert.equal(activationPage.referrer, "same-origin");
  const [invite] = await provision(clinic());
  const origin = "https://medbook.example";
  const form = (fields: Record<string, string>, cookie?: string) =>
    new NextRequest(origin + "/access/session", {
      method: "POST",
      headers: {
        origin,
        host: "medbook.example",
        ...(cookie ? { cookie } : {}),
      },
      body: new URLSearchParams(fields),
    });
  const response = await submitClinicForm(
    form({
      mode: "activate",
      invite: invite.code,
      password,
      next: "/appointments",
    }),
  );
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/appointments");
  const cookie = response.cookies.get("medbook_session");
  assert.ok(cookie?.secure && cookie.httpOnly && cookie.sameSite === "lax");
  assert.equal((await actorFor(cookie.value))?.role, "patient");
  const signedOut = await submitClinicForm(
    form({ mode: "logout" }, "medbook_session=" + cookie.value),
  );
  assert.equal(signedOut.headers.get("location"), "/access");
  assert.equal(await actorFor(cookie.value), null);
});
const password = "A rehearsal passphrase " + randomUUID();
function clinic() {
  const workspace = randomUUID();
  return {
    ...roster,
    workspace,
    members: roster.members.map((m) => ({
      ...m,
      email: m.id + "." + workspace + "@example.test",
    })),
  };
}
const provision = (input: ReturnType<typeof clinic>, reissue?: string) =>
  transaction((client) =>
    provisionClinic(client, input, reissue ? [reissue] : []),
  );

test("clinic invitations are private, expire, and can be used once; sign-in, lockout, reset and logout use separate sessions", async () => {
  const input = clinic();
  const [invite, second] = await provision(input);
  assert.deepEqual(await provision(input), []);
  assert.equal(await signInAccount(invite.email, password), null);
  assert.equal(await activateAccount(invite.code, "short"), null);
  const [a, b] = await Promise.all([
    activateAccount(invite.code, password),
    activateAccount(invite.code, password),
  ]);
  const session = a ?? b;
  assert.ok(session);
  assert.ok(!a || !b);
  assert.equal(await activateAccount(invite.code, password), null);
  assert.equal((await actorFor(session.token))?.demo, false);
  await assert.rejects(changePreviewRole(session.token, "admin"));
  assert.equal(await signInAccount(invite.email, "wrong"), null);
  const fresh = await signInAccount(invite.email.toUpperCase(), password);
  assert.ok(fresh && fresh.token !== session.token);
  await endSession(session.token);
  assert.equal(await actorFor(session.token), null);
  assert.equal((await actorFor(fresh.token))?.role, "patient");
  await db().query(
    "UPDATE pilot_logins SET invite_expires_at=now()-interval '1 second' WHERE email=$1",
    [second.email],
  );
  assert.equal(await activateAccount(second.code, password), null);
  const [renewed] = await provision(input);
  assert.equal(renewed.email, second.email);
  assert.ok(await activateAccount(renewed.code, password));
  await db().query(
    "UPDATE pilot_logins SET failed_attempts=7,attempt_window=now() WHERE email=$1",
    [invite.email],
  );
  assert.equal(await signInAccount(invite.email, "wrong"), null);
  assert.equal(await signInAccount(invite.email, password), null);
  const [reset] = await provision(input, invite.email);
  assert.ok(await activateAccount(reset.code, password + " changed"));
  assert.equal(await actorFor(fresh.token), null);
});

test("independently signed-in pilot roles share the moved visit, payment and due reminder within their clinic", async () => {
  process.env.MEDBOOK_EMAIL_MODE = "preview";
  const config = clinic();
  const outsider = clinic();
  const invites = await provision(config);
  const outsiders = await provision(outsider);
  const extra = {
    id: "second-patient",
    role: "patient",
    name: "Second patient",
    email: randomUUID() + "@example.test",
  };
  const [otherInvite] = await provision({
    ...config,
    members: [...config.members, extra],
  });
  async function member(invite: (typeof invites)[number]) {
    const session = await activateAccount(invite.code, password);
    assert.ok(session);
    const actor = await actorFor(session.token);
    assert.ok(actor && !actor.demo);
    return actor;
  }
  const [patient, doctor, admin] = await Promise.all(invites.map(member));
  const secondPatient = await member(otherInvite);
  const otherAdmin = await member(outsiders.find((i) => i.role === "admin")!);
  const [profile] = await directoryFor(patient);
  const [from, to] = (await slotsFor(patient, profile.doctor_id)).filter(
    (s) => Date.parse(s.starts_at) > Date.now() + 2 * 86400000,
  );
  const ref = await bookWithPayment(patient, from.id, profile.slug, {
    method: "clinic",
    email: "pilot@example.test",
  });
  const [original] = await visitsFor(doctor);
  assert.equal(original.reference, ref);
  await reschedule(doctor, ref, to.id, original.revision);
  await db().query(
    "UPDATE appointment_notifications SET due_at=now() WHERE workspace_id=$1 AND reference=$2 AND kind='reminder' AND status='scheduled'",
    [patient.workspace, ref],
  );
  await runBookingJobs(db(), { workspace: patient.workspace });
  const [visit] = await visitsFor(patient);
  assert.equal(visit.reference, ref);
  assert.equal(visit.starts_at, to.starts_at);
  assert.equal(visit.payment, "due");
  assert.ok(
    visit.notices.some(
      (n) =>
        n.kind === "reminder" &&
        n.channel === "in_app" &&
        n.status === "delivered",
    ),
  );
  assert.ok(
    visit.notices.some(
      (n) =>
        n.kind === "reminder" &&
        n.channel === "email" &&
        n.status === "preview",
    ),
  );
  for (const actor of [doctor, admin])
    assert.deepEqual(await visitsFor(actor), [visit]);
  for (const actor of [secondPatient, otherAdmin])
    assert.deepEqual(await visitsFor(actor), []);
});
