import { z } from "zod";
import { db, transaction } from "../booking/service-database";
import { tokenDigest } from "../booking/identity";
import { BookingError } from "../booking/operations";
import { assertOperator, platformAudit, platformEnabled, type Operator } from "./identity";

export const pilotProposal = z.object({
  scope: z.tuple([z.string().min(1).max(160), z.string().min(1).max(160), z.string().min(1).max(160)]),
  agreement: z.string().trim().regex(/^[a-z0-9][a-z0-9 ./_-]{2,79}$/i),
  notice: z.string().trim().regex(/^[a-z0-9][a-z0-9 ./_-]{2,79}$/i),
  backupRegion: z.string().trim().regex(/^[a-z0-9][a-z0-9 ,._-]{1,79}$/i),
  backupDays: z.number().int().min(1).max(365),
  confirmed: z.literal(true),
});
type Proposal = z.infer<typeof pilotProposal>;
type Snapshot = { clinic: string; doctor: string; service: string; feeCents: number; currency: string; minutes: number; bookingMode: string };
export type PilotRecord = {
  id: string;
  workspace_id: string;
  clinic_id: string;
  doctor_id: string;
  visit_type_id: string;
  submitted_by: string;
  submitted_at: Date;
  reviewed_at: Date | null;
  status: "submitted" | "approved" | "declined" | "revoked";
  proposal: Omit<Proposal, "scope" | "confirmed">;
  offering_snapshot: Snapshot;
  booking_open: boolean;
};

async function owner(c: Pick<ReturnType<typeof db>, "query">, token?: string) {
  if (!platformEnabled() || !token || !/^[a-f0-9]{64}$/.test(token))
    throw new BookingError("Sign in as the designated practice owner.");
  const { rows: [actor] } = await c.query<{ workspace: string; account: string }>(
    `SELECT s.workspace_id AS workspace,s.account_id AS account
     FROM sessions s JOIN practice_owners o ON (o.workspace_id,o.account_id)=(s.workspace_id,s.account_id)
     JOIN accounts a ON (a.workspace_id,a.id)=(o.workspace_id,o.account_id) JOIN workspaces w ON w.id=s.workspace_id
     WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND a.role='admin' AND a.disabled_at IS NULL AND NOT w.demo
     FOR SHARE OF s,o,a`, [tokenDigest(token)],
  );
  if (!actor) throw new BookingError("Sign in as the designated practice owner.");
  return actor;
}

const visibleRows = `SELECT p.*, medbook_pilot_open(p.workspace_id,p.clinic_id,p.doctor_id,p.visit_type_id) AND p.status='approved' AS booking_open FROM pilot_clinic_approvals p`;

export async function practicePilot(token?: string) {
  return transaction(async (c) => {
    const actor = await owner(c, token);
    const offers = (await c.query<{ clinic_id: string; doctor_id: string; visit_type_id: string; snapshot: Snapshot }>(
      `SELECT cp.clinic_id,p.doctor_id,p.visit_type_id,medbook_pilot_snapshot(p.workspace_id,cp.clinic_id,p.doctor_id,p.visit_type_id) AS snapshot
       FROM published_directory_offerings p JOIN clinic_publications cp ON (cp.workspace_id,cp.slug)=(p.workspace_id,p.clinic_key)
       WHERE p.workspace_id=$1 AND NOT p.review_fixture ORDER BY p.clinic,p.slug LIMIT 100`, [actor.workspace],
    )).rows.filter(r=>r.snapshot);
    const history = (await c.query<PilotRecord>(visibleRows + " WHERE p.workspace_id=$1 ORDER BY p.submitted_at DESC LIMIT 20", [actor.workspace])).rows;
    return { offers, history };
  });
}

type Client = Pick<ReturnType<typeof db>, "query">;
const lockPilot = (c: Client, workspace:string) =>
  c.query("SELECT pg_advisory_xact_lock(hashtextextended('medbook-pilot:' || $1::text,0))",[workspace]);

export async function submitPilot(token: string | undefined, proposal: unknown) {
  const parsed = pilotProposal.safeParse(proposal);
  if (!parsed.success) throw new BookingError("Choose an offering and enter the agreed reference, notice version, backup location and retention.");
  const { scope: [branch, doctor, service], confirmed, ...details } = parsed.data;
  if (!confirmed) throw new BookingError("Confirm the agreement before submitting.");
  return transaction(async (c) => {
    const actor = await owner(c, token);
    await lockPilot(c, actor.workspace);
    const existing = await c.query("SELECT 1 FROM pilot_clinic_approvals WHERE workspace_id=$1 AND status IN ('submitted','approved')", [actor.workspace]);
    if (existing.rowCount) throw new BookingError("A current submission already exists. A MedBook reviewer must close it before you resubmit.");
    const { rows: [row] } = await c.query<{ id: string }>(
      `INSERT INTO pilot_clinic_approvals(workspace_id,clinic_id,doctor_id,visit_type_id,submitted_by,proposal,offering_snapshot)
       SELECT $1,$2,$3,$4,$5,$6,snapshot FROM medbook_pilot_snapshot($1,$2,$3,$4) snapshot
       WHERE snapshot IS NOT NULL RETURNING id`, [actor.workspace,branch,doctor,service,actor.account,JSON.stringify(details)],
    );
    if (!row) throw new BookingError("That offering is not verified and published. Reopen the form and choose a current offering.");
    await c.query(`INSERT INTO practice_audit(workspace_id,actor_id,event,target,clinic_id,reason,outcome)
      VALUES($1,$2,'pilot.submitted',$3,$4,'operational_signoff','completed')`,[actor.workspace,actor.account,row.id,branch]);
    return row.id;
  });
}

export async function reviewerPilots(operator: Operator) {
  return transaction(async (c) => {
    const scopes = await assertOperator(c,operator,"verification");
    return (await c.query<PilotRecord>(visibleRows + " WHERE p.workspace_id=ANY($1::uuid[]) ORDER BY (p.status='submitted') DESC,p.submitted_at DESC LIMIT 100",[scopes])).rows;
  });
}

export async function decidePilot(operator: Operator, id: string, decision: "approved" | "declined" | "revoked") {
  if (!z.uuid().safeParse(id).success || !["approved","declined","revoked"].includes(decision))
    throw new BookingError("Choose a valid pilot decision.");
  return transaction(async (c) => {
    const scopes = await assertOperator(c,operator,"verification",undefined,true);
    const { rows: [scope] } = await c.query<{ workspace_id: string }>(
      "SELECT workspace_id FROM pilot_clinic_approvals WHERE id=$1 AND workspace_id=ANY($2::uuid[])", [id,scopes],
    );
    if (!scope) throw new BookingError("This approval is not available.");
    await lockPilot(c,scope.workspace_id);
    const { rows: [record] } = await c.query<PilotRecord>(
      "SELECT * FROM pilot_clinic_approvals WHERE id=$1 FOR UPDATE", [id],
    );
    if (!record || record.status !== (decision === "revoked" ? "approved" : "submitted"))
      throw new BookingError("This decision has already changed. Reload and try again.");
    if (decision === "approved") {
      const { rows: [valid] } = await c.query<{ terms: boolean; owner: boolean; separate: boolean }>(
        `SELECT p.offering_snapshot=medbook_pilot_snapshot(p.workspace_id,p.clinic_id,p.doctor_id,p.visit_type_id) AS terms,
          EXISTS(SELECT FROM practice_owners o JOIN accounts a ON (a.workspace_id,a.id)=(o.workspace_id,o.account_id)
            WHERE (o.workspace_id,o.account_id)=(p.workspace_id,p.submitted_by) AND a.role='admin' AND a.disabled_at IS NULL) AS owner,
          NOT EXISTS(SELECT FROM pilot_logins l JOIN platform_operators op ON lower(op.email)=lower(l.email)
            WHERE (l.workspace_id,l.account_id)=(p.workspace_id,p.submitted_by) AND op.id=$2) AS separate
         FROM pilot_clinic_approvals p WHERE p.id=$1`, [id,operator.id],
      );
      if (!valid?.separate) throw new BookingError("A different reviewer must check the practice owner’s submission.");
      if (!valid.terms || !valid.owner) throw new BookingError("The owner or published terms changed. Decline this record and ask the practice owner to resubmit.");
    }
    await c.query(decision === "revoked"
      ? "UPDATE pilot_clinic_approvals SET status='revoked',revoked_by=$2,revoked_at=clock_timestamp() WHERE id=$1"
      : "UPDATE pilot_clinic_approvals SET status=$3,reviewed_by=$2,reviewed_at=clock_timestamp() WHERE id=$1",
      decision === "revoked" ? [id,operator.id] : [id,operator.id,decision]);
    await platformAudit(c,{operatorId:operator.id,workspace:scope.workspace_id,action:"pilot." + decision,target:id,reason:"operational_signoff"});
  });
}
