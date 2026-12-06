import { activateAccount } from "../lib/booking/identity";
import { withClinicSession } from "../lib/booking/clinic-database";
import { beginGuestBooking } from "../lib/booking/patient-registration";
import { actorFor } from "../lib/booking/store";
import { decidePilot, practicePilot, reviewerPilots, submitPilot } from "../lib/platform/pilot-approval";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import test, { after } from "node:test";
import { closePool, db, transaction } from "../lib/booking/database";
import { provisionClinic } from "../lib/booking/provision";
import {
  book,
  cancel,
  checkoutOfferingFor,
  directoryFor,
  slotsFor,
  visitsFor,
} from "../lib/booking/store";
import {
  publishedBookingTarget,
  publishedProfiles,
} from "../lib/discovery/publications";
import type { Actor } from "../lib/booking/types";
import { addOffering, saveBranch } from "../lib/practice/settings";
import {
  completeOperatorLogin,
  currentTotp,
  generateTotpSecret,
  newRecoveryCodes,
  operatorForToken,
  provisionOperator,
  startOperatorLogin,
  type Operator,
  type PlatformRole,
} from "../lib/platform/identity";
import { fixtureEvidenceText } from "../lib/platform/evidence";
import { professionalCheck } from "../lib/discovery/professional-check";
import {
  issueEvidenceTicket,
  practiceVerification,
  readEvidenceTicket,
  reviewVerification,
  saveVerification,
  verificationDetail,
  verificationQueue,
  type CaseInput,
  type CredentialKind,
} from "../lib/platform/verification";
import roster from "../scripts/pilot-clinic.example.json";

after(closePool);
process.env.MEDBOOK_PLATFORM_ENABLED = "1";
process.env.MEDBOOK_PLATFORM_KEY = randomBytes(32).toString("hex");
process.env.MEDBOOK_EVIDENCE_SCANNER = "fixture";
const now = () => new Date().toISOString().slice(0, 10);
const later = () =>
  new Date(Date.now() + 86400000 * 90).toISOString().slice(0, 10);
async function reviewer(
  ws: string,
  role: PlatformRole = "verification",
  email = "reviewer-" + randomUUID() + "@example.test",
) {
  const secret = generateTotpSecret(),
    password = "Fictional review " + randomUUID();
  await provisionOperator({
    email,
    name: "Test verifier",
    password,
    totpSecret: secret,
    recoveryCodes: newRecoveryCodes(),
    grants: [{ role, workspace: ws }],
  });
  const ticket = await startOperatorLogin(email, password);
  assert.ok(ticket);
  const token = await completeOperatorLogin(ticket, currentTotp(secret));
  assert.ok(token);
  const actor = await operatorForToken(token);
  assert.ok(actor);
  return actor;
}
async function setup() {
  const ws = randomUUID();
  const user = (account: string, role: Actor["role"]): Actor => ({
    workspace: ws,
    account,
    role,
    name: account,
    demo: false,
  });
  const members = roster.members.map((m) => ({
    ...m,
    email: m.id + "." + ws + "@example.test",
  }));
  const invites = await transaction((c) =>
    provisionClinic(c, {
      ...roster,
      workspace: ws,
      members,
      ownerAccountId: "coordinator",
    }),
  );
  const owner = user("coordinator", "admin"),
    doctor = user("clinician", "doctor"),
    patient = user("patient", "patient");
  const operator = await reviewer(ws);
  return { ws, owner, doctor, patient, operator, invites, members };
}
const evidence = (ref = "FICTIONAL-TEST-102") => ({
  name: "registry.txt",
  type: "text/plain",
  bytes: Buffer.from(fixtureEvidenceText(ref)),
});
const item = (kind: CredentialKind): CaseInput => ({
  kind,
  clinicId: "pilot-clinic",
  doctorId: kind === "provider" ? "clinician" : null,
  regulator: "Fictional rehearsal register",
  registration: "REG-123",
  scope: "Practice booking demonstration",
  submit: true,
  file: evidence(),
});
async function decide(op: Operator, id: string, version: number) {
  const claimed = await reviewVerification(op, id, {
    version,
    decision: "claim",
    reason: "assigned_review",
  });
  return reviewVerification(op, id, {
    version: claimed.version,
    decision: "approve",
    reason: "registry_confirmed",
    registryRef: "FICTIONAL-REGISTER-12",
    checkedOn: now(),
    expiresOn: later(),
  });
}
test("independent facility and provider decisions publish one listing and retain private, one-use document access", async () => {
  const f = await setup();
  const org = await saveVerification(f.owner, item("facility"));
  const provider = await saveVerification(f.doctor, item("provider"));
  assert.equal(
    (await verificationQueue(f.operator, { status: "submitted" })).length,
    2,
  );
  assert.equal((await practiceVerification(f.doctor)).cases.length, 1);
  await assert.rejects(
    saveVerification(f.doctor, item("facility")),
    /unavailable/,
  );
  await assert.rejects(practiceVerification(f.patient), /Sign in/);
  const p = await reviewVerification(f.operator, provider.id, {
    version: provider.version,
    decision: "claim",
    reason: "assigned_review",
  });
  const approve = {
    version: p.version,
    decision: "approve" as const,
    reason: "registry_confirmed",
    registryRef: "FICTIONAL-CHECK",
    checkedOn: now(),
    expiresOn: later(),
  };
  await assert.rejects(
    reviewVerification(f.operator, provider.id, approve),
    /facility approval/,
  );
  const doc = await verificationDetail(f.operator, provider.id);
  assert.equal(doc.evidence.length, 1);
  const file = doc.evidence[0];
  assert.equal(file.status, "clean");
  const raw = (
    await db().query("SELECT encrypted FROM platform_evidence WHERE id=$1", [
      file.id,
    ])
  ).rows[0].encrypted as Buffer;
  assert.equal(raw.includes(Buffer.from("FICTIONAL-TEST")), false);
  const token = await issueEvidenceTicket(f.operator, provider.id, file.id);
  await assert.rejects(
    readEvidenceTicket(f.operator, token, org.id),
    /unavailable/,
  );
  const otherReviewer = await reviewer(f.ws);
  await assert.rejects(
    readEvidenceTicket(otherReviewer, token, provider.id),
    /unavailable/,
  );
  assert.equal(
    (await readEvidenceTicket(f.operator, token, provider.id)).bytes.toString(
      "utf8",
    ),
    fixtureEvidenceText("FICTIONAL-TEST-102"),
  );
  await assert.rejects(
    readEvidenceTicket(f.operator, token, provider.id),
    /unavailable/,
  );
  const expired = await issueEvidenceTicket(f.operator, provider.id, file.id);
  await db().query(
    "UPDATE platform_evidence_tickets SET valid_until=clock_timestamp()-interval '1 second' WHERE operator_id=$1",
    [f.operator.id],
  );
  await assert.rejects(
    readEvidenceTicket(f.operator, expired, provider.id),
    /unavailable/,
  );
  await decide(f.operator, org.id, org.version);
  await reviewVerification(f.operator, provider.id, approve);
  const final = await verificationDetail(f.operator, provider.id);
  assert.equal(final.item.status, "approved");
  assert.ok(final.item.clinic_slug && final.item.provider_slug);
  const publicTarget = {
    clinic: final.item.clinic_slug,
    slug: final.item.provider_slug,
  };
  const privateTarget = { patient: f.patient, slug: roster.doctor.slug };
  const disclosure = {
    scope: item("provider").scope,
    checkedOn: now(),
    fictional: true,
  };
  assert.deepEqual(await professionalCheck("review", publicTarget), disclosure);
  assert.deepEqual(
    await professionalCheck("review", privateTarget),
    disclosure,
  );
  assert.equal(await professionalCheck("published", publicTarget), null);
  assert.equal(await professionalCheck("off", publicTarget), null);
  assert.equal(
    await professionalCheck("review", {
      patient: { ...f.patient, workspace: randomUUID() },
      slug: roster.doctor.slug,
    }),
    null,
  );
  assert.equal(
    (await publishedProfiles("review", final.item.clinic_slug)).length,
    1,
  );
  assert.equal(
    (await publishedProfiles("published", final.item.clinic_slug)).length,
    0,
  );
  assert.ok(
    await publishedBookingTarget(
      "review",
      final.item.clinic_slug,
      final.item.provider_slug,
      f.ws,
    ),
  );
  const owned = (await practiceVerification(f.owner)).cases.find(
    (x) => x.id === provider.id,
  )!;
  assert.equal(owned.registry_reference, null);
  assert.equal(owned.assigned_id, null);
  // A replaced publication signature and a changed offering each hide the public verification note.
  await db().query(
    "UPDATE clinic_publications SET approval_reference='earlier independent publication' WHERE workspace_id=$1",
    [f.ws],
  );
  assert.equal(await professionalCheck("review", publicTarget), null);
  await db().query(
    "UPDATE clinic_publications SET approval_reference=$2 WHERE workspace_id=$1",
    [f.ws, org.id],
  );
  await db().query(
    "UPDATE visit_types SET fee_cents=fee_cents+100 WHERE workspace_id=$1",
    [f.ws],
  );
  assert.equal(await professionalCheck("review", privateTarget), null);
  await db().query(
    "UPDATE visit_types SET fee_cents=fee_cents-100 WHERE workspace_id=$1",
    [f.ws],
  );
  await db().query(
    "UPDATE platform_verification_cases SET scope='Contact clerk@example.test' WHERE id=$1",
    [provider.id],
  );
  assert.equal(await professionalCheck("review", publicTarget), null);
  const audit = await db().query(
    "SELECT action FROM platform_audit_events WHERE workspace_id=$1 ORDER BY occurred_at",
    [f.ws],
  );
  assert.equal(
    audit.rows.filter((x) => x.action === "verification.evidence_read").length,
    1,
  );
  await assert.rejects(
    db().query(
      "UPDATE platform_verification_history SET reason='test' WHERE case_id=$1",
      [provider.id],
    ),
    /append-only/,
  );
});
test("suspending, appealing and expiring credentials protects new bookings across branches while existing patients see private follow-up", async () => {
  const f = await setup();
  const second = await saveBranch(
    f.owner,
    {
      name: "Second fictional branch",
      city: "Harare",
      revision: 0,
      move: 30,
      cancel: 0,
    },
    "setup",
  );
  const alias = await addOffering(
    f.owner,
    second,
    "clinician",
    {
      service: "Other branch",
      fee: 2000,
      minutes: 30,
      buffer: 0,
      lead: 0,
      horizon: 30,
    },
    "setup",
  );
  const all = await directoryFor(f.patient);
  const profile = all.find((x) => x.doctor_id === "clinician")!;
  const branchProfile = all.find((x) => x.doctor_id === alias)!;
  const checkout = await checkoutOfferingFor(f.patient, branchProfile.slug);
  assert.equal(checkout?.serviceId, branchProfile.visit_type_id);
  assert.equal(checkout?.service.fee_cents, 2000);
  assert.deepEqual(checkout?.policy, { move_notice_minutes: 30, cancel_notice_minutes: 0 });
  assert.equal(await checkoutOfferingFor({ ...f.patient, workspace: randomUUID() }, branchProfile.slug), null);
  await assert.rejects(checkoutOfferingFor(f.owner, branchProfile.slug), /Patient access/);
  const slots = (
    await slotsFor(f.patient, profile.doctor_id, profile.visit_type_id)
  ).filter((s) => s.state === "open");
  const ref = await book(f.patient, slots[0].id, profile.slug);
  const org = await saveVerification(f.owner, item("facility"));
  await decide(f.operator, org.id, org.version);
  const provider = await saveVerification(f.doctor, item("provider"));
  const ok = await decide(f.operator, provider.id, provider.version);
  const doc = (await verificationDetail(f.operator, provider.id)).item;
  assert.equal((await visitsFor(f.patient, ref))[0].credential_followup, false);
  assert.equal(doc.affected_count, 1);
  const publicTarget = { clinic: doc.clinic_slug!, slug: doc.provider_slug! };
  assert.ok(await professionalCheck("review", publicTarget));
  const held = await reviewVerification(f.operator, provider.id, {
    version: ok.version,
    decision: "suspend",
    reason: "registration_on_hold",
    confirm: true,
  });
  assert.equal((await visitsFor(f.patient, ref))[0].credential_followup, true);
  assert.deepEqual(
    (await practiceVerification(f.owner)).followups.map((x) => x.reference),
    [ref],
  );
  assert.deepEqual(await publishedProfiles("review", doc.clinic_slug!), []);
  assert.equal(await professionalCheck("review", publicTarget), null);
  assert.equal(await checkoutOfferingFor(f.patient, branchProfile.slug), null);
  assert.equal(
    (await directoryFor(f.patient)).some((x) => x.doctor_id === alias),
    false,
  );
  await assert.rejects(
    book(f.patient, slots[1].id, profile.slug),
    /unavailable/,
  );
  const restored = await reviewVerification(f.operator, provider.id, {
    version: held.version,
    decision: "reinstate",
    reason: "registry_restored",
    checkedOn: now(),
    expiresOn: later(),
    registryRef: "FICTIONAL-RESTORED",
    confirm: true,
  });
  assert.equal((await publishedProfiles("review", doc.clinic_slug!)).length, 1);
  assert.equal((await checkoutOfferingFor(f.patient, branchProfile.slug))?.doctorId, alias);
  assert.equal(
    (await directoryFor(f.patient)).some((x) => x.doctor_id === alias),
    true,
  );
  await db().query(
    "UPDATE platform_verification_cases SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
    [provider.id],
  );
  assert.equal(
    (await verificationDetail(f.operator, provider.id)).item.status,
    "expired",
  );
  assert.equal(
    (await directoryFor(f.patient)).some((x) => x.doctor_id === alias),
    false,
  );
  assert.equal(
    await publishedBookingTarget(
      "review",
      doc.clinic_slug!,
      doc.provider_slug!,
      f.ws,
    ),
    null,
  );
  assert.equal((await visitsFor(f.patient, ref))[0].credential_followup, true);
  await assert.rejects(
    book(f.patient, slots[1].id, profile.slug),
    /unavailable/,
  );
  await saveVerification(f.doctor, {
    ...item("provider"),
    caseId: provider.id,
    version: restored.version,
  });
  assert.equal(
    (await directoryFor(f.patient)).some((x) => x.doctor_id === alias),
    false,
  );
  await cancel(f.patient, ref);
  assert.equal((await visitsFor(f.patient, ref))[0].status, "cancelled");
});
test("scanner outages keep evidence quarantined, stale assignments cannot override a decision, and corrections survive resubmission", async () => {
  const f = await setup(),
    second = await reviewer(f.ws);
  const wrong = await setup();
  await assert.rejects(
    saveVerification(f.owner, {
      ...item("facility"),
      file: { ...evidence(), name: "registry.png" },
    }),
    /plain-text/,
  );
  await assert.rejects(
    saveVerification(f.owner, {
      ...item("facility"),
      file: { ...evidence(), bytes: Buffer.alloc(32769, 65) },
    }),
    /32 KB/,
  );
  process.env.MEDBOOK_EVIDENCE_SCANNER = "unavailable";
  const raw = await saveVerification(f.owner, item("facility"));
  const races = await Promise.allSettled(
    [f.operator, second].map((op) =>
      reviewVerification(op, raw.id, {
        version: raw.version,
        decision: "claim",
        reason: "assigned_review",
      }),
    ),
  );
  assert.equal(races.filter((x) => x.status === "fulfilled").length, 1);
  const active = races[0].status === "fulfilled" ? f.operator : second;
  const detail = await verificationDetail(active, raw.id);
  assert.equal(detail.evidence[0].status, "quarantined");
  await assert.rejects(
    reviewVerification(active, raw.id, {
      version: detail.item.version,
      decision: "approve",
      reason: "registry_confirmed",
      checkedOn: now(),
      expiresOn: later(),
      registryRef: "TEST",
    }),
    /clean/,
  );
  await assert.rejects(
    issueEvidenceTicket(active, raw.id, detail.evidence[0].id),
    /unavailable/,
  );
  await assert.rejects(
    verificationDetail(wrong.operator, raw.id),
    /unavailable/,
  );
  process.env.MEDBOOK_EVIDENCE_SCANNER = "fixture";
  const t = await issueEvidenceTicket(active, raw.id, detail.evidence[0].id);
  assert.ok(await readEvidenceTicket(active, t, raw.id));
  const requested = await reviewVerification(active, raw.id, {
    version: detail.item.version,
    decision: "request_information",
    reason: "details_incomplete",
  });
  const updated = await saveVerification(f.owner, {
    ...item("facility"),
    registration: "REG-CORRECTED",
    caseId: raw.id,
    version: requested.version,
  });
  const allowed = await decide(active, raw.id, updated.version);
  assert.equal(
    (await verificationDetail(active, raw.id)).item.registration,
    "REG-CORRECTED",
  );
  await assert.rejects(
    reviewVerification(active, raw.id, {
      version: allowed.version - 1,
      decision: "suspend",
      reason: "registration_on_hold",
      confirm: true,
    }),
    /changed/,
  );
});

test("private drafts preserve availability, keep replacement evidence withheld, and respect the platform switch", async () => {
  const f = await setup();
  const input = item("provider");
  const initial = await saveVerification(f.doctor, {
    ...input,
    submit: false,
    regulator: "",
    registration: "",
    scope: "",
  });
  assert.equal((await verificationQueue(f.operator)).length, 0);
  await assert.rejects(
    verificationDetail(f.operator, initial.id),
    /unavailable/,
  );
  assert.equal(
    (await directoryFor(f.patient)).some((v) => v.doctor_id === "clinician"),
    true,
  );
  const org = await saveVerification(f.owner, item("facility"));
  await decide(f.operator, org.id, org.version);
  const submitted = await saveVerification(f.doctor, {
    ...input,
    caseId: initial.id,
    version: initial.version,
    file: undefined,
  });
  const valid = await decide(f.operator, submitted.id, submitted.version);
  const { item: published, evidence: before } = await verificationDetail(
    f.operator,
    valid.id,
  );
  const draft = await saveVerification(f.doctor, {
    ...input,
    caseId: valid.id,
    version: valid.version,
    submit: false,
    registration: "NEXT-REGISTRATION",
    file: evidence("FICTIONAL-RENEWAL"),
  });
  assert.equal(
    (await publishedProfiles("review", published.clinic_slug!)).length,
    1,
  );
  const owner = (await practiceVerification(f.owner)).cases.find(
    (c) => c.id === valid.id,
  )!;
  assert.equal(owner.has_draft, true);
  assert.equal(owner.registration, "NEXT-REGISTRATION");
  const verifier = await verificationDetail(f.operator, valid.id);
  assert.equal(verifier.item.registration, published.registration);
  assert.equal(verifier.evidence.length, before.length);
  const newFile = (
    await db().query(
      "SELECT draft_evidence id FROM platform_verification_cases WHERE id=$1",
      [valid.id],
    )
  ).rows[0].id;
  await assert.rejects(
    issueEvidenceTicket(f.operator, valid.id, newFile),
    /unavailable/,
  );
  const expirySoon = new Date(Date.now() + 86400000 * 4);
  await db().query(
    "UPDATE platform_verification_cases SET expires_at=$2 WHERE id=$1",
    [valid.id, expirySoon],
  );
  assert.deepEqual(
    (await verificationQueue(f.operator, { due: "soon" })).map((c) => c.id),
    [valid.id],
  );
  const changed = await saveVerification(f.doctor, {
    ...input,
    caseId: valid.id,
    version: draft.version,
    registration: "NEXT-REGISTRATION",
    file: undefined,
  });
  assert.equal(
    (await verificationDetail(f.operator, changed.id)).evidence.length,
    before.length + 1,
  );
  assert.equal(
    (await publishedProfiles("review", published.clinic_slug!)).length,
    0,
  );
  process.env.MEDBOOK_PLATFORM_ENABLED = "0";
  try {
    await assert.rejects(practiceVerification(f.owner), /paused/);
    await assert.rejects(
      saveVerification(f.doctor, { ...input, submit: false }),
      /paused/,
    );
  } finally {
    process.env.MEDBOOK_PLATFORM_ENABLED = "1";
  }
});

test("a queued suspension is applied before a competing appointment can reserve a previously offered slot", async () => {
  const f = await setup(),
    org = await saveVerification(f.owner, item("facility"));
  await decide(f.operator, org.id, org.version);
  const submitted = await saveVerification(f.doctor, item("provider"));
  const v = await decide(f.operator, submitted.id, submitted.version);
  const [profile] = await directoryFor(f.patient);
  const [slot] = (
    await slotsFor(f.patient, profile.doctor_id, profile.visit_type_id)
  ).filter((s) => s.state === "open");
  const blocker = await db().connect();
  let changes: Promise<unknown>[] = [];
  async function awaitWaiters(pid: number, expected: number) {
    for (let i = 0; i < 160; i++) {
      const waiters = await db().query(
        `SELECT count(*)::int total FROM pg_locks held JOIN pg_locks waiting
        ON (held.locktype,held.database,held.classid,held.objid,held.objsubid)=(waiting.locktype,waiting.database,waiting.classid,waiting.objid,waiting.objsubid)
        WHERE held.pid=$1 AND held.locktype='advisory' AND held.granted AND NOT waiting.granted`,
        [pid],
      );
      if (waiters.rows[0].total >= expected) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(
      "The verification transaction did not reach the scheduling boundary.",
    );
  }
  try {
    await blocker.query("BEGIN");
    const {
      rows: [lock],
    } = await blocker.query(
      "SELECT pg_backend_pid() pid,pg_advisory_xact_lock(hashtextextended('medbook:credential:'||$1::text,0))",
      [f.ws],
    );
    const suspend = reviewVerification(f.operator, v.id, {
      version: v.version,
      decision: "suspend",
      reason: "registration_on_hold",
      confirm: true,
    });
    changes = [suspend];
    await awaitWaiters(lock.pid, 1);
    const booking = book(f.patient, slot.id, profile.slug);
    changes.push(booking);
    await awaitWaiters(lock.pid, 2);
    // The arriving patient and reviewer both have a view of the old available time.
    await blocker.query("COMMIT");
    const [held, attempt] = await Promise.allSettled(changes);
    assert.equal(held.status, "fulfilled");
    assert.equal(attempt.status, "rejected");
    assert.equal((await visitsFor(f.patient)).length, 0);
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
    await Promise.allSettled(changes);
  }
});

test("the local clam daemon adapter sends the bounded extract and only a complete clean verdict releases it", async () => {
  const f = await setup(),
    extract = Buffer.from("Fictional text for the scanner protocol rehearsal.");
  let reply = "stream: Rehearsal Finding FOUND",
    delivered = 0;
  const server = createServer((socket) => {
    let input = Buffer.alloc(0);
    socket.on("data", (part) => {
      input = Buffer.concat([input, part]);
      const prefix = Buffer.from("zINSTREAM\0");
      if (input.length < prefix.length + 8 + extract.length) return;
      if (
        input.subarray(0, prefix.length).equals(prefix) &&
        input.readUInt32BE(prefix.length) === extract.length &&
        input.subarray(prefix.length + 4, -4).equals(extract) &&
        input.readUInt32BE(input.length - 4) === 0
      )
        delivered++;
      socket.end(reply + "\0");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  const previous = process.env.MEDBOOK_CLAMD_PORT;
  process.env.MEDBOOK_EVIDENCE_SCANNER = "clamd";
  process.env.MEDBOOK_CLAMD_PORT = String(port);
  try {
    const submission = {
      ...item("facility"),
      file: { name: "record.txt", type: "text/plain", bytes: extract },
    };
    await assert.rejects(saveVerification(f.owner, submission), /rejected/);
    assert.equal((await practiceVerification(f.owner)).cases.length, 0);
    reply = "stream: scanner unavailable ERROR";
    const saved = await saveVerification(f.owner, submission);
    const row = (await verificationDetail(f.operator, saved.id)).evidence[0];
    assert.equal(row.status, "quarantined");
    await assert.rejects(
      issueEvidenceTicket(f.operator, saved.id, row.id),
      /unavailable/,
    );
    reply = "stream: OK";
    const ticket = await issueEvidenceTicket(f.operator, saved.id, row.id);
    assert.equal(
      (await readEvidenceTicket(f.operator, ticket, saved.id)).bytes.toString(),
      extract.toString(),
    );
    assert.equal(delivered, 4);
  } finally {
    process.env.MEDBOOK_EVIDENCE_SCANNER = "fixture";
    if (previous === undefined) delete process.env.MEDBOOK_CLAMD_PORT;
    else process.env.MEDBOOK_CLAMD_PORT = previous;
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});

test("pilot needs owner sign-off and an independent assigned reviewer; rule changes or revocation stop new public bookings", async () => {
  const f = await setup();
  const foreignWorkspace = await setup();
  const owner = (await activateAccount(f.invites.find(x=>x.role==="admin")!.code,"Fictional owner's password 34"))!;
  const clinician = (await activateAccount(f.invites.find(x=>x.role==="doctor")!.code,"Fictional clinician's password 77"))!;
  const facility = await saveVerification(f.owner, item("facility"));
  const provider = await saveVerification(f.doctor, item("provider"));
  await decide(f.operator,facility.id,facility.version);
  await decide(f.operator,provider.id,provider.version);
  const listing = (await verificationDetail(f.operator, provider.id)).item;
  await db().query("UPDATE clinic_publications SET review_fixture=false WHERE workspace_id=$1",[f.ws]);
  const dir = await practicePilot(owner.token);
  assert.equal(dir.offers.length,1);
  const offer=dir.offers[0];
  const proposal = { scope:[offer.clinic_id,offer.doctor_id,offer.visit_type_id], agreement:"QA-AGREEMENT-V1", notice:"NOTICE-V1", backupRegion:"Fictional jurisdiction", backupDays:14, confirmed:true };
  assert.ok(listing.clinic_slug && listing.provider_slug);
  const next="/clinics/"+listing.clinic_slug+"/"+listing.provider_slug+"/book";
  const target=()=>publishedBookingTarget("published",listing.clinic_slug!,listing.provider_slug!);
  const originalSwitch=process.env.MEDBOOK_PUBLIC_BOOKING;
  process.env.MEDBOOK_PUBLIC_BOOKING="1";
  try {
    const start = () => beginGuestBooking({next,name:"Fictional Guest",email:"guest-"+randomUUID()+"@example.test",phone:""},"published");
    assert.equal((await target())?.pilotOpen,false);
    assert.equal(await start(),null);
    await assert.rejects(submitPilot(clinician.token,proposal),/designated practice owner/);
    await assert.rejects(submitPilot(owner.token,{...proposal,confirmed:false}),/Choose an offering/);
    const id = await submitPilot(owner.token,proposal);
    assert.ok(id);
    await assert.rejects(submitPilot(owner.token,proposal),/current submission/);
    assert.equal((await target())?.pilotOpen,false);
    assert.equal(await start(),null);
    assert.ok(!(await reviewerPilots(foreignWorkspace.operator)).some(x=>x.id===id));
    await assert.rejects(decidePilot(foreignWorkspace.operator,id,"approved"),/not available/);
    const same = await reviewer(f.ws,"verification",f.members.find(x=>x.role==="admin")!.email);
    await assert.rejects(decidePilot(same,id,"approved"),/different reviewer/);

    await decidePilot(f.operator,id,"approved");
    assert.equal((await target())?.pilotOpen,true);
    const signed = await start();
    assert.ok(signed);
    const actor=(await actorFor(signed.token))!;
    const slots=await withClinicSession(signed.token,()=>slotsFor(actor,"clinician"));
    assert.ok(slots.length>=2);
    await db().query("UPDATE clinics SET request_hours=request_hours-1 WHERE workspace_id=$1",[f.ws]);
    assert.equal((await target())?.pilotOpen,false);
    await assert.rejects(withClinicSession(signed.token,()=>book(actor,slots[0].id,"pilot-clinician")),/booking isn’t open/);
    await db().query("UPDATE clinics SET request_hours=request_hours+1 WHERE workspace_id=$1",[f.ws]);
    assert.ok(await withClinicSession(signed.token,()=>book(actor,slots[0].id,"pilot-clinician")));
    await decidePilot(f.operator,id,"revoked");
    assert.equal((await target())?.pilotOpen,false);
    assert.equal(await start(),null);
    await assert.rejects(withClinicSession(signed.token,()=>book(actor,slots[1].id,"pilot-clinician")),/booking isn’t open/);
    assert.equal((await withClinicSession(signed.token,()=>visitsFor(actor))).length,1);
    const audit=await db().query("SELECT action FROM platform_audit_events WHERE target=$1 ORDER BY occurred_at",[id]);
    assert.deepEqual(audit.rows.map(r=>r.action),["pilot.approved","pilot.revoked"]);
  } finally {
    if(originalSwitch===undefined) delete process.env.MEDBOOK_PUBLIC_BOOKING;
    else process.env.MEDBOOK_PUBLIC_BOOKING=originalSwitch;
  }
});
