import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { db, closePool, transaction } from "../lib/booking/database";
import type { Actor } from "../lib/booking/types";
import {
  generateTotpSecret,
  newRecoveryCodes,
  provisionOperator,
  currentTotp,
  startOperatorLogin,
  completeOperatorLogin,
  operatorForToken,
  platformAudit,
  type PlatformRole,
} from "../lib/platform/identity";
import {
  mySupportCases,
  openSupportCase,
  progressCase,
  supportQueue,
  overview,
} from "../lib/platform/operations";
import {
  auditRows,
  securityChange,
  securitySettings,
  appointmentOps,
  directory,
} from "../lib/platform/registers";
import {
  draftFaq,
  publishFaq,
  contentDesk,
  publishedFaq,
} from "../lib/platform/content";
import {
  financeRegister,
  reconcile,
  changeAccountStanding,
} from "../lib/platform/finance";
import { enroll } from "../lib/billing/subscriptions";
import { requestInvoice, submitProof } from "../lib/billing/ledger";
import { invoiceDocument } from "../lib/billing/read";
after(closePool);
process.env.MEDBOOK_MANUAL_INVOICES = "1";
async function practice() {
  const ws = randomUUID(),
    owner: Actor = {
      workspace: ws,
      account: "owner",
      role: "admin",
      name: "Practice owner",
      demo: false,
    },
    patient: Actor = {
      ...owner,
      account: "patient",
      role: "patient",
      name: "Private patient name",
    };
  await transaction(async (c) => {
    await c.query("INSERT INTO workspaces(id) VALUES($1)", [ws]);
    await c.query(
      "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,'owner','admin','Practice owner'),($1,'patient','patient',$2)",
      [ws, patient.name],
    );
    await c.query("INSERT INTO practice_owners VALUES($1,'owner')", [ws]);
    await c.query(
      "INSERT INTO clinics(workspace_id,id,name,city) VALUES($1,'branch','Fictional Rooms','Harare')",
      [ws],
    );
  });
  return { ws, owner, patient };
}
async function login(ws: string, roles: PlatformRole[], other?: string) {
  const secret = generateTotpSecret(),
    password = "Operator-" + randomUUID(),
    email = randomUUID() + "@example.test";
  const id = await provisionOperator({
    name: "Fictional operator",
    email,
    password,
    totpSecret: secret,
    recoveryCodes: newRecoveryCodes(),
    grants: [
      ...roles.map((role) => ({ workspace: ws, role })),
      ...(other ? [{ workspace: other, role: roles[0] }] : []),
    ],
  });
  const ticket = await startOperatorLogin(email, password);
  assert.ok(ticket);
  const token = await completeOperatorLogin(ticket, currentTotp(secret));
  assert.ok(token);
  const actor = await operatorForToken(token);
  assert.ok(actor);
  return { actor, token, id };
}
test("clinical complaints, repeated reports and simultaneous assignments stay scoped to their case", async () => {
  const a = await practice(),
    b = await practice(),
    s = await login(a.ws, ["support"]),
    t = await login(a.ws, ["support"]);
  const key = randomUUID(),
    [id, again] = await Promise.all([
      openSupportCase(a.patient, "clinical_complaint", key),
      openSupportCase(a.patient, "clinical_complaint", key),
    ]);
  assert.equal(id, again);
  await assert.rejects(openSupportCase(a.patient, "privacy_incident", key));
  assert.equal((await mySupportCases(a.owner)).length, 0);
  assert.equal((await mySupportCases(a.patient))[0].id, id);
  assert.equal((await supportQueue(s.actor, a.ws)).cases[0].id, id);
  await assert.rejects(supportQueue(s.actor, b.ws));
  const claims = await Promise.allSettled(
    [s, t].map((x) => progressCase(x.actor, a.ws, id, 1, "claim", "")),
  );
  assert.equal(claims.filter((v) => v.status === "fulfilled").length, 1);
  const assigned = claims[0].status === "fulfilled" ? s : t;
  await assert.rejects(
    progressCase(assigned.actor, a.ws, id, 2, "resolve", "service_restored"),
  );
  await progressCase(assigned.actor, a.ws, id, 2, "escalate", "practice_lead");
  await progressCase(
    assigned.actor,
    a.ws,
    id,
    3,
    "resolve",
    "referred_to_clinic",
  );
  assert.equal(
    (await mySupportCases(a.patient))[0].resolution,
    "referred_to_clinic",
  );
  assert.equal(
    JSON.stringify(
      (await supportQueue(s.actor, a.ws, "resolved")).cases,
    ).includes(a.patient.name),
    false,
  );
});
test("security role changes revoke sessions and preserve denials without revealing other practices", async () => {
  const a = await practice(),
    b = await practice();
  const lead = await login(a.ws, ["security", "audit"]),
    member = await login(a.ws, ["operations"]),
    shared = await login(a.ws, ["operations"], b.ws);
  await assert.rejects(
    securityChange(
      lead.actor,
      a.ws,
      shared.id,
      "operator_signout",
      "",
      "access_review",
    ),
  );
  assert.ok(await operatorForToken(shared.token));
  await assert.rejects(
    securityChange(
      lead.actor,
      a.ws,
      member.id,
      "grant",
      "security",
      "access_review",
    ),
  );
  const allow = await securityChange(
    lead.actor,
    a.ws,
    member.id,
    "grant",
    "support",
    "staff_change",
  );
  assert.equal(await operatorForToken(member.token), null);
  const denied = await auditRows(lead.actor, a.ws, "denied", "security", 1);
  assert.ok(denied.rows.some((r) => r.reason === "target_outside_scope"));
  const exported = await auditRows(lead.actor, a.ws, "allowed", allow, 1, true);
  assert.equal(exported.rows[0].id, allow);
  assert.ok(exported.auditId);
  await platformAudit(db(), {
    operatorId: shared.id,
    workspace: b.ws,
    action: "security.external_fixture",
    reason: "scope_test",
  });
  assert.equal(
    (await auditRows(lead.actor, a.ws, "all", "external_fixture", 1)).rows
      .length,
    0,
  );
  await assert.rejects(auditRows(lead.actor, b.ws, "all", "", 1, true));
  const ownFailure = await platformAudit(db(), {
    operatorId: member.id,
    action: "login.password",
    outcome: "denied",
    reason: "invalid_credentials",
  });
  const sharedFailure = await platformAudit(db(), {
    operatorId: shared.id,
    action: "login.password",
    outcome: "denied",
    reason: "invalid_credentials",
  });
  const handled = (await securitySettings(lead.actor, a.ws)).failures;
  assert.ok(handled.some((r) => r.id === ownFailure));
  assert.ok(!handled.some((r) => r.id === sharedFailure));
  assert.equal(
    (await securitySettings(lead.actor, a.ws)).operators.find(
      (o) => o.id === shared.id,
    )?.manageable,
    false,
  );
});
test("public clinic answers require a second operator and an eligible public clinic; historical answers survive replacement", async () => {
  const a = await practice(),
    b = await practice(),
    first = await login(a.ws, ["operations"]),
    second = await login(a.ws, ["operations"]);
  await draftFaq(
    first.actor,
    a.ws,
    "branch",
    "arrival",
    "Bring the fictional booking reference to reception.",
  );
  const desk = await contentDesk(second.actor, a.ws),
    initial = desk.rows[0];
  assert.equal(initial.state, "submitted");
  await assert.rejects(publishFaq(first.actor, a.ws, initial.id, true));
  await assert.rejects(contentDesk(first.actor, b.ws));
  await publishFaq(second.actor, a.ws, initial.id, true);
  assert.deepEqual(
    await publishedFaq("review", "ineligible-fictional-clinic"),
    [],
  );
  await draftFaq(
    second.actor,
    a.ws,
    "branch",
    "arrival",
    "Check in with the fictional reception team on arrival.",
  );
  const next = (await contentDesk(first.actor, a.ws)).rows.find(
    (r) => r.state === "submitted",
  )!;
  await publishFaq(first.actor, a.ws, next.id, true);
  const final = await contentDesk(first.actor, a.ws);
  assert.equal(final.rows.filter((r) => r.state === "published").length, 1);
  assert.equal(final.rows.find((r) => r.id === initial.id)?.state, "retired");
  assert.equal(
    (await directory(first.actor, "practices", a.ws)).rows[0].published,
    false,
  );
  assert.equal((await appointmentOps(first.actor, a.ws)).rows.length, 0);
  assert.ok(
    (await overview(first.actor)).some(
      (c) => c.title === "Patient accounts" && c.value === 1,
    ),
  );
});
test("platform finance requires both a workspace grant and an independent ledger assignment, and writes one receipt", async () => {
  const a = await practice(),
    other = await practice(),
    review = await practice(),
    finance = await login(a.ws, ["finance"]),
    observer = await login(a.ws, ["finance"]);
  await db().query("INSERT INTO billing_reviewers VALUES($1,'owner',$2,true)", [
    review.ws,
    a.ws,
  ]);
  await db().query("INSERT INTO platform_finance_links VALUES($1,$2,'owner')", [
    finance.id,
    review.ws,
  ]);
  await enroll(a.owner);
  const n = await requestInvoice(a.owner, "clinic-1", randomUUID()),
    key = randomUUID(),
    input = {
      reference: "FIC-" + randomUUID(),
      method: "bank",
      amount: "60.00",
      currency: "USD",
    };
  await submitProof(a.owner, n, "bank", input, key);
  const proof = (await financeRegister(finance.actor, a.ws)).proofs[0];
  assert.deepEqual((await financeRegister(observer.actor, a.ws)).proofs, []);
  await assert.rejects(reconcile(observer.actor, a.ws, n, proof.id, input));
  await assert.rejects(financeRegister(finance.actor, other.ws));
  const results = await Promise.all(
    [1, 2].map(() => reconcile(finance.actor, a.ws, n, proof.id, input)),
  );
  assert.ok(results.every((r) => r.status === "verified" && r.auditId));
  const ownerInvoice = await invoiceDocument(a.owner, n);
  assert.equal(ownerInvoice?.receipt?.amount_cents, 6000);
  const data = await financeRegister(finance.actor, a.ws);
  assert.equal(data.totals.collected, "6000");
  assert.equal(data.totals.outstanding, "0");
  assert.ok(data.status);
  await changeAccountStanding(
    finance.actor,
    a.ws,
    true,
    data.status.revision,
    "account_review",
  );
  assert.equal(
    (await financeRegister(finance.actor, a.ws)).status?.status,
    "suspended",
  );
});
