import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { db, transaction } from "../lib/booking/database";
import {
  activateAccount,
  endSession,
  tokenDigest,
} from "../lib/booking/identity";
import type { Actor } from "../lib/booking/types";
import { enroll } from "../lib/billing/subscriptions";
import { reviewFolderMatches } from "./review-location";
import {
  requestInvoice,
  submitProof,
  verifyPayment,
} from "../lib/billing/ledger";

export async function prepareBillingReview(
  folder: string,
  password: string,
  owner: Actor,
) {
  if (
    !reviewFolderMatches(folder) ||
    new URL(process.env.DATABASE_URL ?? "about:blank").hostname !==
      "127.0.0.1" ||
    owner.workspace !== "a76e13ab-2d32-4564-9b85-13000000002d"
  )
    throw new Error(
      "Subscription rehearsal requires its fictional loopback practice.",
    );
  const reviewer: Actor = {
    workspace: "c875d3cc-ada7-48d3-b71e-17000000003b",
    account: "reviewer",
    name: "Simba Ncube",
    role: "admin",
    demo: false,
  };
  const email = "simba.finance-rehearsal@example.test";
  const invite = await transaction(async (c) => {
    await c.query(
      "INSERT INTO workspaces(id,demo) VALUES($1,false) ON CONFLICT DO NOTHING",
      [reviewer.workspace],
    );
    await c.query(
      "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'admin',$3) ON CONFLICT DO NOTHING",
      [reviewer.workspace, reviewer.account, reviewer.name],
    );
    await c.query(
      "INSERT INTO billing_reviewers(reviewer_workspace,reviewer_account,workspace_id,may_suspend) VALUES($1,$2,$3,true) ON CONFLICT DO NOTHING",
      [reviewer.workspace, reviewer.account, owner.workspace],
    );
    const code = randomBytes(32).toString("hex");
    const created = await c.query(
      `INSERT INTO pilot_logins(workspace_id,account_id,email,invite_hash,invite_expires_at)
      VALUES($1,$2,$3,$4,now()+interval '1 hour') ON CONFLICT(workspace_id,account_id) DO UPDATE SET invite_hash=EXCLUDED.invite_hash,
      invite_expires_at=EXCLUDED.invite_expires_at WHERE pilot_logins.password_hash IS NULL`,
      [reviewer.workspace, reviewer.account, email, tokenDigest(code)],
    );
    return created.rowCount ? code : null;
  });
  if (invite) {
    const session = await activateAccount(invite, password);
    if (!session) throw new Error("Finance rehearsal activation failed.");
    await endSession(session.token);
  }
  await enroll(owner);
  const paid = await requestInvoice(
    owner,
    "clinic-1",
    "19b37d79-4f7c-4a46-8f4a-7ec25d5b3b01",
  );
  const first = {
    reference: "FICTIONAL-MB-SUB-001",
    amount: "60.00",
    currency: "USD",
  };
  if (
    !(
      await db().query(
        "SELECT FROM billing_receipts WHERE workspace_id=$1 AND invoice_number=$2",
        [owner.workspace, paid],
      )
    ).rowCount
  ) {
    await submitProof(
      owner,
      paid,
      "bank",
      first,
      "19b37d79-4f7c-4a46-8f4a-7ec25d5b3b02",
    );
    const {
      rows: [proof],
    } = await db().query(
      "SELECT id FROM billing_proofs WHERE workspace_id=$1 AND request_key=$2",
      [owner.workspace, "19b37d79-4f7c-4a46-8f4a-7ec25d5b3b02"],
    );
    await verifyPayment(reviewer, owner.workspace, paid, proof.id, {
      ...first,
      method: "bank",
    });
  }
  const open = await requestInvoice(
    owner,
    "clinic-1",
    "19b37d79-4f7c-4a46-8f4a-7ec25d5b3b03",
  );
  const already = await db().query(
    "SELECT FROM billing_proofs WHERE workspace_id=$1 AND request_key=$2",
    [owner.workspace, "19b37d79-4f7c-4a46-8f4a-7ec25d5b3b04"],
  );
  if (!already.rowCount)
    await submitProof(
      owner,
      open,
      "bank",
      { reference: "FICTIONAL-MB-SUB-002", amount: "60.00", currency: "USD" },
      "19b37d79-4f7c-4a46-8f4a-7ec25d5b3b04",
    );
  await writeFile(
    path.join(folder, "billing-accounts.json"),
    JSON.stringify(
      {
        password,
        accounts: [
          {
            name: owner.name,
            role: "owner",
            email: "manager.milton-rehearsal@example.test",
          },
          { name: reviewer.name, role: "reviewer", email },
        ],
        paidInvoice: paid,
        openInvoice: open,
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
}
