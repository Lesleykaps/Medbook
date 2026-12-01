import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { transaction as clinicTransaction } from "../booking/clinic-database";
import { transaction } from "../booking/service-database";
import type { Actor } from "../booking/types";
import {
  assertOperator,
  durableDenial,
  platformEnabled,
  platformAudit,
  type Operator,
} from "./identity";
import { storeEvidence } from "./evidence";
import {
  caseStatuses,
  decisionReasons,
  VerificationError,
  type CredentialSubject,
  type CaseItem,
  type CaseInput,
  type EvidenceItem,
  type HistoryItem,
  type ReviewInput,
} from "./verification-types";
export * from "./verification-types";
export { issueEvidenceTicket, readEvidenceTicket } from "./evidence";

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
type RecordRow = CaseItem & {
  current_evidence: string | null;
  submitted_facts: object;
};
type SubjectRow = CredentialSubject & { facts: Record<string, unknown> };
const subjectSQL = `SELECT 'facility'::text kind,c.id clinic_id,NULL::text doctor_id,c.name label,
    jsonb_build_object('name',c.name,'city',c.city) facts FROM clinics c WHERE c.workspace_id=$1 AND $3='admin'
  UNION ALL
  SELECT 'provider',f.clinic_id,f.doctor_id,f.fields->>'doctor',f.fields FROM directory_publication_facts f
    JOIN doctors d ON (d.workspace_id,d.id)=(f.workspace_id,f.doctor_id)
    WHERE f.workspace_id=$1 AND ($3='admin' OR d.practitioner_id=$2)`;
async function practiceAccess(c: PoolClient, actor: Actor, lock = false) {
  if (!platformEnabled())
    throw new VerificationError("Credential submissions are paused.");
  if (lock && !actor.demo && actor.role === "admin") {
    await c.query("SELECT id FROM workspaces WHERE id=$1 FOR UPDATE", [
      actor.workspace,
    ]);
  }
  if (actor.demo || !["admin", "doctor"].includes(actor.role))
    throw new VerificationError(
      "Sign in as the owner or the practitioner responsible for these credentials.",
    );
  const { rowCount } = await c.query(
    `SELECT a.id FROM accounts a JOIN workspaces w ON w.id=a.workspace_id AND NOT w.demo
    WHERE a.workspace_id=$1 AND a.id=$2 AND a.role=$3 AND a.disabled_at IS NULL AND
    (a.role='doctor' OR EXISTS(SELECT FROM practice_owners o WHERE (o.workspace_id,o.account_id)=(a.workspace_id,a.id)))` +
      (lock ? " FOR SHARE OF a" : ""),
    [actor.workspace, actor.account, actor.role],
  );
  if (!rowCount)
    throw new VerificationError(
      "Verification is available to the named owner or practitioner.",
    );
}
async function credentialLock(c: PoolClient, ws: string) {
  await c.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('medbook:credential:'||$1::text,0))",
    [ws],
  );
}
export async function practiceVerification(actor: Actor) {
  return clinicTransaction(async (c) => {
    await practiceAccess(c, actor);
    const args = [actor.workspace, actor.account, actor.role];
    const subjects = await c.query<CredentialSubject>(
      "SELECT kind,clinic_id,doctor_id,label FROM (" +
        subjectSQL +
        ") subjects ORDER BY clinic_id,kind,label,doctor_id",
      args,
    );
    const cases = await c.query<CaseItem & { renewal_due: boolean }>(
      `SELECT v.id,v.workspace_id,v.kind,v.clinic_id,v.doctor_id,v.label,v.facility,v.status,v.version,
        COALESCE(c.draft_fields->>'regulator',v.regulator) regulator,COALESCE(c.draft_fields->>'registration',v.registration) registration,
        COALESCE(c.draft_fields->>'scope',v.scope) scope,c.draft_fields IS NOT NULL has_draft,
        v.checked_on,v.expires_at,v.submitted_at,v.updated_at,v.affected_count,v.public_reason,v.clinic_slug,v.provider_slug,
        (v.status='approved' AND v.expires_at<=statement_timestamp()+interval '30 days') AS renewal_due,
        NULL::text registry_reference,NULL::uuid assigned_id,NULL::text assigned_name
      FROM platform_case_register v JOIN platform_verification_cases c USING(id,workspace_id)
      WHERE v.workspace_id=$1 AND ($3='admin' OR EXISTS(SELECT FROM doctors d WHERE (d.workspace_id,d.id,d.practitioner_id)=(v.workspace_id,v.doctor_id,$2)))
      ORDER BY v.updated_at DESC,v.id`,
      args,
    );
    const followups = await c.query<{
      reference: string;
      clinic: string;
      doctor: string;
      starts_at: Date;
    }>(
      `SELECT ap.reference,cl.name clinic,a.name doctor,s.starts_at FROM appointments ap
      JOIN schedule_slots s ON s.id=ap.slot_id JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id)
      JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.practitioner_id) JOIN clinics cl ON (cl.workspace_id,cl.id)=(d.workspace_id,d.clinic_id)
      WHERE ap.workspace_id=$1 AND ($3='admin' OR d.practitioner_id=$2) AND ap.status IN ('confirmed','awaiting_payment','pending_review','checked_in')
      AND s.starts_at>=statement_timestamp() AND (ap.status NOT IN ('awaiting_payment','pending_review') OR ap.hold_until>statement_timestamp())
      AND NOT medbook_credential_eligible(s.workspace_id,d.clinic_id,d.id) ORDER BY s.starts_at,ap.reference`,
      args,
    );
    return {
      subjects: subjects.rows,
      cases: cases.rows,
      followups: followups.rows,
    };
  });
}
function field(input: string, max: number, required: boolean) {
  const value = typeof input === "string" ? input.trim() : "";
  if (
    (required && !value) ||
    value.length > max ||
    /[\p{Cc}\p{Cf}]/u.test(value)
  )
    throw new VerificationError(
      "Check the registration details and their lengths before submitting.",
    );
  return value;
}
async function withdraw(
  c: PoolClient,
  ws: string,
  kind: string,
  clinic: string,
  doctor: string | null,
) {
  if (kind === "facility")
    await c.query(
      "UPDATE clinic_publications SET withdrawn_at=COALESCE(withdrawn_at,clock_timestamp()) WHERE workspace_id=$1 AND clinic_id=$2",
      [ws, clinic],
    );
  else
    await c.query(
      "UPDATE provider_publications SET withdrawn_at=COALESCE(withdrawn_at,clock_timestamp()) WHERE workspace_id=$1 AND doctor_id=$2",
      [ws, doctor],
    );
}
export async function saveVerification(actor: Actor, input: CaseInput) {
  return clinicTransaction(async (c) => {
    await practiceAccess(c, actor, true);
    const regulator = field(input.regulator, 120, input.submit),
      registration = field(input.registration, 64, input.submit),
      scope = field(input.scope, 240, input.submit);
    if (
      !["facility", "provider"].includes(input.kind) ||
      (input.kind === "facility") !== !input.doctorId
    )
      throw new VerificationError(
        "Choose one facility or one practitioner at a branch.",
      );
    await credentialLock(c, actor.workspace);
    const {
      rows: [subject],
    } = await c.query<SubjectRow>(
      "SELECT * FROM (" +
        subjectSQL +
        ") x WHERE kind=$4 AND clinic_id=$5 AND doctor_id IS NOT DISTINCT FROM $6",
      [
        actor.workspace,
        actor.account,
        actor.role,
        input.kind,
        input.clinicId,
        input.doctorId || null,
      ],
    );
    if (!subject)
      throw new VerificationError("This credential subject is unavailable.");
    const {
      rows: [previous],
    } = await c.query(
      `SELECT id,state,version,current_evidence,draft_evidence,submitted_at FROM platform_verification_cases
      WHERE workspace_id=$1 AND clinic_id=$2 AND doctor_id IS NOT DISTINCT FROM $3 FOR UPDATE`,
      [actor.workspace, subject.clinic_id, subject.doctor_id],
    );
    if (
      previous &&
      (input.caseId !== previous.id || input.version !== previous.version)
    )
      throw new VerificationError(
        "This case has changed. Refresh it before saving.",
      );
    if (!previous && input.caseId)
      throw new VerificationError("This case is unavailable.");
    if (previous && ["submitted", "under_review"].includes(previous.state))
      throw new VerificationError(
        "The reviewer has this submission. Wait for its decision.",
      );
    const id = previous?.id ?? randomUUID();
    if (!previous)
      await c.query(
        `INSERT INTO platform_verification_cases(id,workspace_id,kind,clinic_id,doctor_id,regulator,registration,scope,submitted_facts,fixture)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          id,
          actor.workspace,
          subject.kind,
          subject.clinic_id,
          subject.doctor_id,
          regulator,
          registration,
          scope,
          subject.facts,
          process.env.MEDBOOK_LOCAL_PREVIEW === "1" && !process.env.VERCEL,
        ],
      );
    const evidenceId = input.file
      ? await storeEvidence(c, id, input.file)
      : (previous?.draft_evidence ?? previous?.current_evidence ?? null);
    if (input.submit && !evidenceId)
      throw new VerificationError(
        "Attach a plain-text registry extract before submitting.",
      );
    if (previous?.submitted_at && !input.submit) {
      const {
        rows: [draft],
      } = await c.query<{ id: string; version: number }>(
        "UPDATE platform_verification_cases SET draft_fields=$2,draft_evidence=$3,version=version+1,updated_at=clock_timestamp() WHERE id=$1 RETURNING id,version",
        [id, { regulator, registration, scope }, evidenceId],
      );
      return draft;
    }
    if (input.submit)
      await c.query(
        "UPDATE platform_evidence SET submitted_at=COALESCE(submitted_at,clock_timestamp()) WHERE case_id=$1 AND id=$2",
        [id, evidenceId],
      );
    const state = input.submit ? "submitted" : "draft";
    const {
      rows: [saved],
    } = await c.query<{ id: string; version: number }>(
      `UPDATE platform_verification_cases SET state=$2,version=version+$3,regulator=$4,registration=$5,scope=$6,
      submitted_facts=$7,current_evidence=$8,draft_fields=NULL,draft_evidence=NULL,assigned_id=NULL,public_reason=NULL,updated_at=clock_timestamp(),
      safety_hold=safety_hold OR (ever_approved AND (state IN ('suspended','rejected') OR expires_at<=clock_timestamp())),
      submitted_at=CASE WHEN $2='submitted' THEN clock_timestamp() ELSE submitted_at END WHERE id=$1 RETURNING id,version`,
      [
        id,
        state,
        previous ? 1 : 0,
        regulator,
        registration,
        scope,
        subject.facts,
        evidenceId,
      ],
    );
    if (input.submit)
      await withdraw(
        c,
        actor.workspace,
        subject.kind,
        subject.clinic_id,
        subject.doctor_id,
      );
    const action = input.submit
      ? previous?.submitted_at
        ? "resubmitted"
        : "submitted"
      : "draft_saved";
    await c.query(
      "INSERT INTO platform_verification_history(workspace_id,case_id,action,reason,applicant_id) VALUES($1,$2,$3,$4,$5)",
      [actor.workspace, id, action, "practice_submission", actor.account],
    );
    return saved;
  });
}
export async function verificationQueue(
  actor: Operator,
  filter: {
    status?: string;
    kind?: string;
    q?: string;
    page?: number;
    due?: "soon";
  } = {},
) {
  return transaction(async (c) => {
    const scopes = await assertOperator(c, actor, "verification");
    const status = caseStatuses.find((s) => s === filter.status) || null,
      kind = ["facility", "provider"].includes(filter.kind || "")
        ? filter.kind
        : null;
    const search = (filter.q || "").trim().slice(0, 100);
    return (
      await c.query<Pick<CaseItem,"id"|"kind"|"label"|"facility"|"status"|"assigned_name"|"submitted_at"|"expires_at">>(
        `SELECT id,kind,label,facility,status,assigned_name,submitted_at,expires_at FROM platform_case_register
      WHERE workspace_id=ANY($1::uuid[]) AND status<>'draft'
      AND ($2::text IS NULL OR status=$2) AND ($3::text IS NULL OR kind=$3) AND
      ($4='' OR position(lower($4) in lower(label||' '||facility))>0)
      AND (NOT $6::boolean OR (status='approved' AND expires_at<=statement_timestamp()+interval '30 days'))
      ORDER BY CASE status WHEN 'submitted' THEN 0 WHEN 'under_review' THEN 1 WHEN 'expired' THEN 2 ELSE 3 END,submitted_at,id
      LIMIT 101 OFFSET $5`,
        [
          scopes,
          status,
          kind,
          search,
          Math.min(100000, Math.max(0, Math.floor(filter.page || 1) - 1)) * 100,
          filter.due === "soon",
        ],
      )
    ).rows;
  });
}
async function unavailable(
  actor: Operator,
  id: string,
  reason = "case_scope",
  ws?: string,
): Promise<never> {
  await durableDenial({
    operatorId: actor.id,
    workspace: ws,
    action: "verification.case_denied",
    target: uuid.test(id) ? id : null,

    reason,
  });
  throw new VerificationError(
    "This case or action is unavailable for this review.",
  );
}
async function caseFor(
  c: PoolClient,
  actor: Operator,
  id: string,
  { fresh = false, lock = false } = {},
) {
  const scopes = await assertOperator(
    c,
    actor,
    "verification",
    undefined,
    fresh,
  );
  if (!uuid.test(id)) return unavailable(actor, id);
  const {
    rows: [found],
  } = await c.query<{ workspace_id: string }>(
    "SELECT workspace_id FROM platform_verification_cases WHERE id=$1 AND workspace_id=ANY($2::uuid[]) AND state<>'draft'",
    [id, scopes],
  );
  if (!found) return unavailable(actor, id);
  if (lock) await credentialLock(c, found.workspace_id);
  const {
    rows: [record],
  } = await c.query<RecordRow>(
    `SELECT v.*,c.current_evidence,c.submitted_facts FROM platform_case_register v
    JOIN platform_verification_cases c USING(id,workspace_id) WHERE v.id=$1 AND v.status<>'draft'` +
      (lock ? " FOR UPDATE OF c" : " FOR SHARE OF c"),
    [id],
  );
  if (!record) return unavailable(actor, id);
  return record;
}
export async function verificationDetail(actor: Operator, id: string) {
  return transaction(async (c) => {
    const row = await caseFor(c, actor, id);
    const { current_evidence, submitted_facts, ...item } = row;
    const evidence = (
      await c.query<EvidenceItem>(
        "SELECT id,name,status,bytes_count,added_at FROM platform_evidence WHERE case_id=$1 AND submitted_at IS NOT NULL ORDER BY added_at DESC,id",
        [id],
      )
    ).rows;
    const history = (
      await c.query<HistoryItem>(
        `SELECT h.id,h.action,h.reason,h.created_at,COALESCE(o.name,a.name) actor FROM platform_verification_history h
      LEFT JOIN platform_operators o ON o.id=h.operator_id LEFT JOIN accounts a ON (a.workspace_id,a.id)=(h.workspace_id,h.applicant_id)
      WHERE h.case_id=$1 ORDER BY h.created_at DESC,h.id`,
        [id],
      )
    ).rows;
    await platformAudit(c, {
      operatorId: actor.id,
      workspace: item.workspace_id,
      action: "verification.case_read",
      target: id,
      reason: "case_review",
    });
    return {
      item,
      evidence,
      history,
      currentEvidence: current_evidence,
      submittedFacts: submitted_facts,
    };
  });
}
const nextState = {
  claim: "under_review",
  request_information: "needs_information",
  reject: "rejected",
  approve: "approved",
  suspend: "suspended",
  reinstate: "approved",
} as const;
function checkDecision(input: ReviewInput, v: CaseItem, actor: Operator) {
  if (v.version !== input.version)
    throw new VerificationError(
      "Another reviewer changed this case. Refresh before deciding.",
    );
  const reasonList = Object.hasOwn(decisionReasons, input.decision)
    ? decisionReasons[input.decision]
    : null;
  if (!reasonList || !Object.hasOwn(reasonList, input.reason))
    throw new VerificationError("Choose a reason for the review decision.");
  if (input.decision === "claim" && v.status === "submitted") return;
  if (input.decision === "suspend" && v.status === "approved" && input.confirm)
    return;
  if (
    input.decision === "reinstate" &&
    v.status === "suspended" &&
    input.confirm
  )
    return;
  if (
    ["approve", "reject", "request_information"].includes(input.decision) &&
    v.status === "under_review" &&
    v.assigned_id === actor.id
  )
    return;
  throw new VerificationError(
    "Check the current status, assigned reviewer and confirmation before deciding.",
  );
}
function registryDate(value: string | undefined) {
  if (
    !value ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value < "1900-01-01" ||
    value > "9998-12-31"
  )
    throw new VerificationError(
      "Enter a valid registry check date and expiry date.",
    );
  const d = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value)
    throw new VerificationError(
      "Enter valid calendar dates for this credential.",
    );
  return value;
}
function publicSlug(label: string) {
  const stem = label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)
    .replace(/-$/, "");
  return (stem || "practice") + "-" + randomUUID().slice(0, 8);
}
async function publish(c: PoolClient, v: RecordRow, input: ReviewInput) {
  const registry = field(input.registryRef || "", 120, true);
  const checkedOn = registryDate(input.checkedOn),
    expiresOn = registryDate(input.expiresOn);
  const {
    rows: [period],
  } = await c.query<{ valid: boolean; until: Date }>(
    `SELECT $1::date<=(clock_timestamp() AT TIME ZONE 'Africa/Harare')::date AND $2::date>=(clock_timestamp() AT TIME ZONE 'Africa/Harare')::date AND $1::date<=$2::date valid,
    (($2::date+1)::timestamp AT TIME ZONE 'Africa/Harare') until`,
    [checkedOn, expiresOn],
  );
  if (!period.valid)
    throw new VerificationError(
      "Use a completed registry check and a credential that is still valid.",
    );
  const { rowCount } = await c.query(
    "SELECT 1 FROM platform_evidence WHERE id=$1 AND case_id=$2 AND submitted_at IS NOT NULL AND status='clean' FOR SHARE",
    [v.current_evidence, v.id],
  );
  if (!rowCount)
    throw new VerificationError(
      "This case needs a clean registry extract before approval.",
    );
  if (v.kind === "facility") {
    const { rowCount: updated } = await c.query(
      `INSERT INTO clinic_publications(workspace_id,clinic_id,slug,approved_name,approved_city,approval_reference,approved_at,expires_at,withdrawn_at,review_fixture)
      SELECT cl.workspace_id,cl.id,$2,cl.name,cl.city,vc.id::text,clock_timestamp(),$3,NULL,vc.fixture FROM platform_verification_cases vc
      JOIN clinics cl ON (cl.workspace_id,cl.id)=(vc.workspace_id,vc.clinic_id) WHERE vc.id=$1::uuid AND jsonb_build_object('name',cl.name,'city',cl.city)=vc.submitted_facts
      ON CONFLICT(workspace_id,clinic_id) DO UPDATE SET approved_name=excluded.approved_name,approved_city=excluded.approved_city,
        approval_reference=excluded.approval_reference,approved_at=excluded.approved_at,expires_at=excluded.expires_at,withdrawn_at=NULL
        WHERE clinic_publications.review_fixture=excluded.review_fixture`,
      [v.id, publicSlug(v.label), period.until],
    );
    if (!updated)
      throw new VerificationError(
        "The facility details changed. Request an updated submission.",
      );
  } else {
    const { rowCount: updated } = await c.query(
      `INSERT INTO provider_publications(workspace_id,clinic_id,doctor_id,slug,approved_fields,approval_reference,approved_at,expires_at,withdrawn_at)
      SELECT f.workspace_id,f.clinic_id,f.doctor_id,$2,f.fields,vc.id::text,clock_timestamp(),$3,NULL FROM platform_verification_cases vc
      JOIN directory_publication_facts f ON (f.workspace_id,f.clinic_id,f.doctor_id)=(vc.workspace_id,vc.clinic_id,vc.doctor_id) AND f.fields=vc.submitted_facts
      JOIN clinic_publications cp ON (cp.workspace_id,cp.clinic_id)=(f.workspace_id,f.clinic_id)
      JOIN clinics cl ON (cl.workspace_id,cl.id)=(cp.workspace_id,cp.clinic_id) AND (cl.name,cl.city)=(cp.approved_name,cp.approved_city)
      WHERE vc.id=$1 AND cp.review_fixture=vc.fixture AND cp.withdrawn_at IS NULL AND cp.approved_at<=clock_timestamp() AND cp.expires_at>clock_timestamp()
        AND NOT EXISTS(SELECT FROM platform_verification_cases facility WHERE facility.workspace_id=vc.workspace_id AND facility.clinic_id=vc.clinic_id AND facility.kind='facility' AND facility.submitted_at IS NOT NULL
          AND (facility.state<>'approved' OR facility.expires_at<=clock_timestamp()))
      ON CONFLICT(workspace_id,doctor_id) DO UPDATE SET approved_fields=excluded.approved_fields,approval_reference=excluded.approval_reference,
        approved_at=excluded.approved_at,expires_at=excluded.expires_at,withdrawn_at=NULL`,
      [v.id, publicSlug(v.label), period.until],
    );
    if (!updated)
      throw new VerificationError(
        "Confirm the facility approval and the submitted service details before publishing.",
      );
  }
  await c.query(
    "UPDATE platform_verification_cases SET registry_reference=$2,checked_on=$3,expires_at=$4,ever_approved=true,safety_hold=false WHERE id=$1",
    [v.id, registry, checkedOn, period.until],
  );
}
export async function reviewVerification(
  actor: Operator,
  id: string,
  input: ReviewInput,
) {
  let knownWorkspace: string | undefined;
  try {
    return await transaction(async (c) => {
      const v = await caseFor(c, actor, id, {
        lock: true,
        fresh: input.decision !== "claim",
      });
      knownWorkspace = v.workspace_id;
      checkDecision(input, v, actor);
      if (
        (
          await c.query(
            `SELECT 1 FROM pilot_logins l JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
      JOIN platform_operators o ON o.id=$2 AND lower(o.email)=lower(l.email)
      WHERE l.workspace_id=$1 AND a.disabled_at IS NULL`,
            [v.workspace_id, actor.id],
          )
        ).rowCount
      )
        throw new VerificationError(
          "An independent reviewer is required for this practice.",
        );
      if (input.decision === "approve" || input.decision === "reinstate")
        await publish(c, v, input);
      else if (input.decision !== "claim")
        await withdraw(c, v.workspace_id, v.kind, v.clinic_id, v.doctor_id);
      const {
        rows: [saved],
      } = await c.query<{ id: string; version: number }>(
        `UPDATE platform_verification_cases SET state=$2,assigned_id=$3,public_reason=$4,
      safety_hold=safety_hold OR (ever_approved AND $2 IN ('suspended','rejected')),version=version+1,updated_at=clock_timestamp()
      WHERE id=$1 RETURNING id,version`,
        [id, nextState[input.decision], actor.id, input.reason],
      );
      const auditId = await platformAudit(c, {
        operatorId: actor.id,
        workspace: v.workspace_id,
        action: "verification." + input.decision,
        target: id,
        reason: input.reason,
      });
      await c.query(
        "INSERT INTO platform_verification_history(workspace_id,case_id,action,reason,operator_id,audit_id) VALUES($1,$2,$3,$4,$5,$6)",
        [v.workspace_id, id, input.decision, input.reason, actor.id, auditId],
      );
      return { ...saved, auditId };
    });
  } catch (error) {
    if (knownWorkspace && error instanceof VerificationError)
      await durableDenial({
        operatorId: actor.id,
        workspace: knownWorkspace,
        action: "verification.decision_denied",
        target: id,
        reason: "review_precondition",
      });
    throw error;
  }
}
