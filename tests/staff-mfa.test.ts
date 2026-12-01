import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomBytes } from "node:crypto";
import { closePool, transaction } from "../lib/booking/database";
import { actorFor } from "../lib/booking/store";
import { newSession } from "../lib/booking/identity";
import {
  beginStaffFactor,
  needsStaffChallenge,
  readStaffMfa,
  requireAdminMfa,
  verifyStaffFactor,
} from "../lib/booking/staff-mfa";
import { currentTotp } from "../lib/platform/identity-factors";
import { registrationClinic } from "./fixtures/registration-clinic";
after(closePool);
test("clinic MFA rotates sessions, protects an owner at PostgreSQL, consumes recovery codes once and stays in its practice", async (t) => {
  const old = process.env.MEDBOOK_STAFF_MFA_KEY;
  process.env.MEDBOOK_STAFF_MFA_KEY = randomBytes(32).toString("hex");
  t.after(() => {
    if (old === undefined) delete process.env.MEDBOOK_STAFF_MFA_KEY;
    else process.env.MEDBOOK_STAFF_MFA_KEY = old;
  });
  const [north, south] = await Promise.all([
    registrationClinic("Fictional MFA North", "Dr N"),
    registrationClinic("Fictional MFA South", "Dr S"),
  ]);
  const sign = (
    w: string,
    id = "coordinator",
    role: "admin" | "doctor" = "admin",
  ) =>
    transaction(
      async (c) =>
        (await newSession(c, { workspace_id: w, account_id: id, role })).token,
    );
  const first = await sign(north.workspace),
    oldSession = await sign(north.workspace),
    other = await sign(south.workspace);
  const secret = await beginStaffFactor(first);
  assert.equal(secret.length, 32);
  assert.equal(await verifyStaffFactor(oldSession, currentTotp(secret)), null);
  const enabled = (await verifyStaffFactor(first, currentTotp(secret)))!;
  assert.equal(enabled.codes.length, 8);
  assert.ok(await actorFor(enabled.token));
  assert.equal(await actorFor(first), null);
  assert.equal(await actorFor(oldSession), null);
  const next = await sign(north.workspace);
  assert.equal(await actorFor(next), null);
  assert.ok(needsStaffChallenge(await readStaffMfa(next)));
  assert.equal(await verifyStaffFactor(next, currentTotp(secret)), null);
  const recovered = (await verifyStaffFactor(next, enabled.codes[0]))!;
  assert.ok(await actorFor(recovered.token));
  assert.equal(await actorFor(next), null);
  const retry = await sign(north.workspace);
  assert.equal(await verifyStaffFactor(retry, enabled.codes[0]), null);
  await assert.rejects(requireAdminMfa(retry));
  await transaction((c) =>
    c.query(
      "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,'second-admin','admin','Fictional manager')",
      [north.workspace],
    ),
  );
  const manager = await sign(north.workspace, "second-admin");
  assert.ok(await actorFor(manager));
  await requireAdminMfa(recovered.token);
  assert.equal(await actorFor(manager), null);
  assert.ok(await actorFor(other));
  const draft = await beginStaffFactor(manager);
  const checked = await verifyStaffFactor(manager, currentTotp(draft));
  assert.ok(checked && (await actorFor(checked.token)));
  const doc = await sign(north.workspace, "clinician", "doctor");
  assert.ok(await actorFor(doc));
  const providerKey = await beginStaffFactor(doc);
  assert.ok(await verifyStaffFactor(doc, currentTotp(providerKey)));
  assert.equal(
    await actorFor(await sign(north.workspace, "clinician", "doctor")),
    null,
  );
});
