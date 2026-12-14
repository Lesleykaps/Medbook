import type { PoolClient } from "pg";
import { z } from "zod";
import { sessionUser } from "./auth";
import { requireAdmin } from "./verification";

export class PlatformError extends Error { constructor(public code: "denied" | "invalid" | "conflict") { super(code); } }
const uuid = z.uuid();
const reason = z.string().trim().min(10).max(1000);

export async function platformOverview(c: PoolClient, token: string) {
  const adminId = await requireAdmin(c,token,null);
  const metrics = (await c.query<Record<string,number>>(`SELECT
    (SELECT count(*)::int FROM medbook_v2.patient_profiles) AS patients,
    (SELECT count(*)::int FROM medbook_v2.practitioner_workspaces) AS practitioners,
    (SELECT count(*)::int FROM medbook_v2.verification_applications WHERE status='submitted') AS pending_verification,
    (SELECT count(*)::int FROM medbook_v2.practitioner_workspaces WHERE verification_status='approved') AS approved,
    (SELECT count(*)::int FROM medbook_v2.practitioner_workspaces w
      JOIN medbook_v2.users u ON u.id=w.owner_user_id JOIN medbook_v2.professions f ON f.id=w.profession_id
      JOIN medbook_v2.subscriptions s ON s.practitioner_id=w.id
      WHERE w.publication_enabled AND w.verification_status='approved' AND w.suspended_at IS NULL
        AND u.suspended_at IS NULL AND f.active AND length(trim(COALESCE(w.biography,'')))>=40
        AND EXISTS(SELECT 1 FROM medbook_v2.services x WHERE x.practitioner_id=w.id AND x.active)
        AND EXISTS(SELECT 1 FROM medbook_v2.availability_rules r WHERE r.practitioner_id=w.id)
        AND ((s.status='trial_active' AND s.trial_ends_at>now()) OR (s.status='active' AND s.period_ends_at>now()))) AS published,
    (SELECT count(*)::int FROM medbook_v2.practitioner_workspaces WHERE suspended_at IS NOT NULL) AS suspended_practitioners,
    (SELECT count(*)::int FROM medbook_v2.subscriptions WHERE status='trial_active' AND trial_ends_at>now()) AS active_trials,
    (SELECT count(*)::int FROM medbook_v2.subscriptions WHERE status='active' AND period_ends_at>now()) AS active_paid,
    (SELECT count(*)::int FROM medbook_v2.subscriptions WHERE status IN ('expired','past_due','cancelled') OR
      (status='trial_active' AND trial_ends_at<=now()) OR (status='active' AND period_ends_at<=now())) AS ended_entitlements,
    (SELECT count(*)::int FROM medbook_v2.appointments) AS appointments,
    (SELECT count(*)::int FROM medbook_v2.appointments WHERE status IN ('pending','confirmed') AND starts_at>now()) AS upcoming,
    (SELECT count(*)::int FROM medbook_v2.support_cases WHERE status<>'resolved') AS open_support,
    (SELECT count(*)::int FROM medbook_v2.payment_submissions WHERE status='submitted') AS pending_payments,
    (SELECT COALESCE(sum(amount_minor),0)::int FROM medbook_v2.subscription_receipts) AS actual_received_minor`)).rows[0];
  const grants = (await c.query<{ permission: string }>("SELECT permission FROM medbook_v2.platform_grants WHERE user_id=$1 ORDER BY permission",[adminId])).rows.map(x=>x.permission);
  return { metrics, grants, projectedMrrMinor:metrics.active_paid*4000 };
}

export async function practitionerDirectory(c: PoolClient, token: string, search = "", filter = "", page = 1) {
  await requireAdmin(c,token,"operations");
  return (await c.query<{ id: string; owner_user_id: string; public_name: string | null; email: string; title: string | null;
    biography: string | null; verification_status: string; publication_enabled: boolean; suspended_at: Date | null;
    user_suspended_at: Date | null; subscription_status: string | null; created_at: Date; appointment_count: number }>(`
    SELECT w.id,w.owner_user_id,w.public_name,u.email,w.title,w.biography,w.verification_status,w.publication_enabled,
      w.suspended_at,u.suspended_at AS user_suspended_at,s.status AS subscription_status,w.created_at,
      (SELECT count(*)::int FROM medbook_v2.appointments a WHERE a.practitioner_id=w.id) AS appointment_count
    FROM medbook_v2.practitioner_workspaces w JOIN medbook_v2.users u ON u.id=w.owner_user_id
    LEFT JOIN medbook_v2.subscriptions s ON s.practitioner_id=w.id
    WHERE ($1='' OR u.email ILIKE '%'||$1||'%' OR w.public_name ILIKE '%'||$1||'%')
      AND ($2='' OR ($2='suspended' AND w.suspended_at IS NOT NULL) OR w.verification_status=$2 OR s.status=$2)
    ORDER BY w.created_at DESC,w.id DESC LIMIT 101 OFFSET $3`,[search.trim().slice(0,100),filter.slice(0,40),(Math.min(Math.max(Math.trunc(page) || 1,1),10000)-1)*100])).rows;
}

export async function patientDirectory(c: PoolClient, token: string, search = "", filter = "", page = 1) {
  await requireAdmin(c,token,"support");
  return (await c.query<{ id: string; name: string; email: string; created_at: Date; suspended_at: Date | null; appointment_count: number }>(`
    SELECT u.id,u.name,u.email,u.created_at,u.suspended_at,
      (SELECT count(*)::int FROM medbook_v2.appointments a WHERE a.patient_user_id=u.id) AS appointment_count
    FROM medbook_v2.users u JOIN medbook_v2.patient_profiles p ON p.user_id=u.id
    WHERE ($1='' OR u.name ILIKE '%'||$1||'%' OR u.email ILIKE '%'||$1||'%')
      AND ($2='' OR ($2='suspended' AND u.suspended_at IS NOT NULL) OR ($2='active' AND u.suspended_at IS NULL))
    ORDER BY u.created_at DESC,u.id DESC LIMIT 101 OFFSET $3`,[search.trim().slice(0,100),filter.slice(0,40),(Math.min(Math.max(Math.trunc(page) || 1,1),10000)-1)*100])).rows;
}

export async function practitionerAccountDetails(c: PoolClient, token: string, id: string) {
  await requireAdmin(c,token,"operations");
  const workspace = uuid.parse(id);
  const profile = (await c.query<{ id: string; public_name: string | null; title: string | null; biography: string | null;
    email: string; verification_status: string; publication_enabled: boolean; suspended_at: Date | null;
    subscription_status: string | null; trial_ends_at: Date | null; period_ends_at: Date | null }>(`
    SELECT w.id,w.public_name,w.title,w.biography,u.email,w.verification_status,w.publication_enabled,w.suspended_at,
      s.status AS subscription_status,s.trial_ends_at,s.period_ends_at FROM medbook_v2.practitioner_workspaces w
    JOIN medbook_v2.users u ON u.id=w.owner_user_id LEFT JOIN medbook_v2.subscriptions s ON s.practitioner_id=w.id WHERE w.id=$1`,[workspace])).rows[0];
  if (!profile) throw new PlatformError("denied");
  const applications = (await c.query<{ id: string; version: number; status: string; submitted_at: Date | null; decided_at: Date | null; decision_note: string | null }>(
    "SELECT id,version,status,submitted_at,decided_at,decision_note FROM medbook_v2.verification_applications WHERE practitioner_id=$1 ORDER BY version DESC LIMIT 20",[workspace])).rows;
  const actions = (await c.query<{ action: string; note: string; created_at: Date }>(
    "SELECT action,note,created_at FROM medbook_v2.account_action_history WHERE practitioner_id=$1 ORDER BY id DESC LIMIT 50",[workspace])).rows;
  const billing = (await c.query<{ kind: string; created_at: Date }>(
    "SELECT kind,created_at FROM medbook_v2.subscription_events WHERE practitioner_id=$1 ORDER BY id DESC LIMIT 50",[workspace])).rows;
  return { profile,applications,actions,billing };
}

export async function patientAccountDetails(c: PoolClient, token: string, id: string) {
  await requireAdmin(c,token,"support");
  const userId=uuid.parse(id);
  const profile=(await c.query<{ id: string; name: string; email: string; created_at: Date; suspended_at: Date | null;
    appointment_count: number }>(`SELECT u.id,u.name,u.email,u.created_at,u.suspended_at,
      (SELECT count(*)::int FROM medbook_v2.appointments a WHERE a.patient_user_id=u.id) AS appointment_count
    FROM medbook_v2.users u JOIN medbook_v2.patient_profiles p ON p.user_id=u.id WHERE u.id=$1`,[userId])).rows[0];
  if (!profile) throw new PlatformError("denied");
  const actions=(await c.query<{ action: string; note: string; created_at: Date }>(
    "SELECT action,note,created_at FROM medbook_v2.account_action_history WHERE target_user_id=$1 ORDER BY id DESC LIMIT 50",[userId])).rows;
  const cases=(await c.query<{ subject: string; status: string; created_at: Date }>(
    "SELECT subject,status,created_at FROM medbook_v2.support_cases WHERE reporter_user_id=$1 ORDER BY created_at DESC LIMIT 50",[userId])).rows;
  return { profile,actions,cases };
}

export async function appointmentOperations(c: PoolClient, token: string) {
  await requireAdmin(c,token,"operations");
  const statuses = (await c.query<{ status: string; count: number }>(
    "SELECT status,count(*)::int AS count FROM medbook_v2.appointments GROUP BY status ORDER BY status")).rows;
  const recent = (await c.query<{ day: string; status: string; count: number }>(`
    SELECT (created_at AT TIME ZONE 'Africa/Harare')::date::text AS day,status,count(*)::int AS count
    FROM medbook_v2.appointments WHERE created_at>now()-interval '30 days'
    GROUP BY day,status ORDER BY day DESC,status LIMIT 100`)).rows;
  const failures = (await c.query<{ expired_requests: number; pending_overdue: number }>(`
    SELECT count(*) FILTER(WHERE status='expired')::int AS expired_requests,
      count(*) FILTER(WHERE status='pending' AND request_expires_at<=now())::int AS pending_overdue
    FROM medbook_v2.appointments`)).rows[0];
  return { statuses,recent,failures };
}

export async function marketplaceConfiguration(c: PoolClient, token: string) {
  await requireAdmin(c,token,"operations");
  const categories = (await c.query<{ id: string; slug: string; name: string; active: boolean; required_clean_credentials: number }>(`
    SELECT p.id,p.slug,p.name,p.active,COALESCE(r.required_clean_credentials,1) AS required_clean_credentials
    FROM medbook_v2.professions p LEFT JOIN medbook_v2.verification_requirements r ON r.profession_id=p.id ORDER BY p.name`)).rows;
  const specialties = (await c.query<{ id: string; profession_id: string; slug: string; name: string; active: boolean }>(
    "SELECT id,profession_id,slug,name,active FROM medbook_v2.specialties ORDER BY name")).rows;
  return { categories,specialties };
}

export async function updateCatalog(c: PoolClient, token: string, input: {
  action: string; id?: string; professionId?: string; name?: string; slug?: string; active?: boolean; count?: string; note?: string }) {
  const adminId = await requireAdmin(c,token,input.action==="requirement" ? "verification" : "operations");
  const note = reason.parse(input.note);
  let subject: string;
  if (input.action === "category-create" || input.action === "specialty-create") {
    const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80).parse(input.slug);
    const name = z.string().trim().min(2).max(120).parse(input.name);
    if (input.action === "category-create") {
      const row = await c.query<{ id: string }>("INSERT INTO medbook_v2.professions(slug,name) VALUES($1,$2) RETURNING id",[slug,name]);
      subject=row.rows[0].id;
      await c.query("INSERT INTO medbook_v2.verification_requirements(profession_id,updated_by) VALUES($1,$2)",[subject,adminId]);
    } else {
      const professionId = uuid.parse(input.professionId);
      const row = await c.query<{ id: string }>("INSERT INTO medbook_v2.specialties(profession_id,slug,name) VALUES($1,$2,$3) RETURNING id",[professionId,slug,name]);
      subject=row.rows[0].id;
    }
  } else if (input.action === "category-status" || input.action === "specialty-status") {
    subject=uuid.parse(input.id);
    const table = input.action === "category-status" ? "professions" : "specialties";
    const result = await c.query(`UPDATE medbook_v2.${table} SET active=$2 WHERE id=$1`,[subject,Boolean(input.active)]);
    if (!result.rowCount) throw new PlatformError("conflict");
  } else if (input.action === "requirement") {
    subject=uuid.parse(input.id);
    const count = z.coerce.number().int().min(1).max(3).parse(input.count);
    await c.query(`INSERT INTO medbook_v2.verification_requirements(profession_id,required_clean_credentials,updated_by)
      VALUES($1,$2,$3) ON CONFLICT(profession_id) DO UPDATE SET required_clean_credentials=$2,updated_by=$3,updated_at=now()`,
      [subject,count,adminId]);
  } else throw new PlatformError("invalid");
  await c.query("INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type,subject_id,detail) VALUES($1,$2,'marketplace',$3,$4)",
    [adminId,`marketplace.${input.action}`,subject,note]);
}

export async function manageAccount(c: PoolClient, token: string, input: { kind: "patient" | "practitioner" | "moderate";
  id: string; suspended?: boolean; note: string; publicName?: string }) {
  z.enum(["patient","practitioner","moderate"]).parse(input.kind);
  const adminId = await requireAdmin(c,token,input.kind==="moderate" ? "operations" : "security");
  const id = uuid.parse(input.id);
  const note = reason.parse(input.note);
  if (input.kind === "patient") {
    const result = await c.query(`UPDATE medbook_v2.users u SET suspended_at=CASE WHEN $2 THEN now() ELSE NULL END
      WHERE u.id=$1 AND EXISTS(SELECT 1 FROM medbook_v2.patient_profiles p WHERE p.user_id=u.id)`,[id,Boolean(input.suspended)]);
    if (!result.rowCount) throw new PlatformError("conflict");
    if (input.suspended) await c.query("UPDATE medbook_v2.sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",[id]);
    await c.query("INSERT INTO medbook_v2.account_action_history(actor_user_id,target_user_id,action,note) VALUES($1,$2,$3,$4)",
      [adminId,id,input.suspended ? "patient.suspended" : "patient.restored",note]);
  } else {
    const row = await c.query<{ owner_user_id: string }>("SELECT owner_user_id FROM medbook_v2.practitioner_workspaces WHERE id=$1 FOR UPDATE",[id]);
    if (!row.rowCount) throw new PlatformError("conflict");
    if (input.kind === "moderate") {
      const name = z.string().trim().min(2).max(160).parse(input.publicName);
      await c.query("UPDATE medbook_v2.practitioner_workspaces SET public_name=$2 WHERE id=$1",[id,name]);
    } else {
      await c.query("UPDATE medbook_v2.practitioner_workspaces SET suspended_at=CASE WHEN $2 THEN now() ELSE NULL END WHERE id=$1",[id,Boolean(input.suspended)]);
      if (input.suspended) await c.query("UPDATE medbook_v2.sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",[row.rows[0].owner_user_id]);
    }
    await c.query("INSERT INTO medbook_v2.account_action_history(actor_user_id,practitioner_id,action,note) VALUES($1,$2,$3,$4)",
      [adminId,id,input.kind==="moderate" ? "practitioner.moderated" : input.suspended ? "practitioner.suspended" : "practitioner.restored",note]);
  }
  await c.query("INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type,subject_id) VALUES($1,$2,$3,$4)",
    [adminId,`${input.kind}.${input.kind==="moderate" ? "moderated" : input.suspended ? "suspended" : "restored"}`,input.kind,id]);
}

export async function submitSupportCase(c: PoolClient, token: string, input: { category: string; subject: string; detail: string }) {
  const user = await sessionUser(c,token);
  if (!user || (!user.patient && !user.practitioner)) throw new PlatformError("denied");
  const data = z.object({category:z.enum(["support","complaint"]),subject:z.string().trim().min(5).max(160),
    detail:z.string().trim().min(10).max(3000)}).parse(input);
  const row = await c.query<{ id: string }>("INSERT INTO medbook_v2.support_cases(reporter_user_id,category,subject,detail) VALUES($1,$2,$3,$4) RETURNING id",
    [user.id,data.category,data.subject,data.detail]);
  return row.rows[0].id;
}
export async function userSupportCases(c: PoolClient, token: string) {
  const user = await sessionUser(c,token);
  if (!user) throw new PlatformError("denied");
  return (await c.query<{ id: string; category: string; subject: string; status: string; created_at: Date; admin_note: string | null }>(
    "SELECT id,category,subject,status,created_at,admin_note FROM medbook_v2.support_cases WHERE reporter_user_id=$1 ORDER BY created_at DESC LIMIT 50",[user.id])).rows;
}
export async function platformSupportCases(c: PoolClient, token: string) {
  await requireAdmin(c,token,"support");
  return (await c.query<{ id: string; category: string; subject: string; detail: string; status: string; admin_note: string | null;
    created_at: Date; email: string }>(`SELECT s.id,s.category,s.subject,s.detail,s.status,s.admin_note,s.created_at,u.email
    FROM medbook_v2.support_cases s JOIN medbook_v2.users u ON u.id=s.reporter_user_id
    ORDER BY CASE WHEN s.status='resolved' THEN 1 ELSE 0 END,s.created_at DESC LIMIT 100`)).rows;
}
export async function resolveSupportCase(c: PoolClient, token: string, id: string, status: "in_progress" | "resolved", note: string) {
  const adminId = await requireAdmin(c,token,"support");
  z.enum(["in_progress","resolved"]).parse(status);
  const result = await c.query(`UPDATE medbook_v2.support_cases SET status=$2,admin_note=$3,handled_by=$4,updated_at=now()
    WHERE id=$1 AND status<>'resolved'`,[uuid.parse(id),status,reason.parse(note),adminId]);
  if (!result.rowCount) throw new PlatformError("conflict");
  await c.query("INSERT INTO medbook_v2.audit_events(actor_user_id,action,subject_type,subject_id) VALUES($1,$2,'support_case',$3)",
    [adminId,`support.${status}`,id]);
}

export async function platformAudit(c: PoolClient, token: string) {
  await requireAdmin(c,token,"security");
  const events = (await c.query<{ id: number; action: string; subject_type: string; subject_id: string | null; detail: string | null; occurred_at: Date; actor_email: string | null }>(`
    SELECT a.id,a.action,a.subject_type,a.subject_id,a.detail,a.occurred_at,u.email AS actor_email
    FROM medbook_v2.audit_events a LEFT JOIN medbook_v2.users u ON u.id=a.actor_user_id ORDER BY a.id DESC LIMIT 200`)).rows;
  const accounts = (await c.query<{ id: number; action: string; note: string; created_at: Date }>(
    "SELECT id,action,note,created_at FROM medbook_v2.account_action_history ORDER BY id DESC LIMIT 100")).rows;
  const subscriptions = (await c.query<{ kind: string; created_at: Date; practitioner_id: string }>(
    "SELECT kind,created_at,practitioner_id FROM medbook_v2.subscription_events ORDER BY id DESC LIMIT 100")).rows;
  return { events,accounts,subscriptions };
}
