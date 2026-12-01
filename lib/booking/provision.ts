import { randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { tokenDigest } from "./identity";
import { invitationFeature, requireExpansion } from "../billing/entitlements";

const name = z.string().trim().min(1).max(200);
const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(100);
const clinicSchema = z.object({
  workspace: z.guid(),
  clinic: name,
  city: name,
  patientChanges: z
    .object({
      moveNoticeMinutes: z.number().int().min(0).max(10080).nullable(),
      cancelNoticeMinutes: z.number().int().min(0).max(10080),
    })
    .optional(),
  allowWhatsAppIntake: z.boolean().optional(),
  ownerAccountId: slug.optional(),
  doctor: z.object({
    slug,
    title: name,
    discipline: name,
    biography: z.string().trim().min(1).max(2000),
    qualifications: name,
    languages: z.array(name).min(1),
    visit: name,
    feeCents: z.number().int().min(0).max(10000000),
    weekdays: z.array(z.number().int().min(1).max(7)).min(1),
    times: z.array(z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|30)$/)).min(1),
  }),
  members: z
    .array(
      z.object({
        id: slug,
        role: z.enum(["patient", "doctor", "admin", "receptionist"]),
        name,
        email: z
          .string()
          .trim()
          .email()
          .max(254)
          .transform((value) => value.toLowerCase()),
      }),
    )
    .min(3),
});

export async function provisionClinic(
  client: PoolClient,
  input: unknown,
  reissue: string[] = [],
) {
  const config = clinicSchema.parse(input);
  const { workspace, members, doctor } = config;
  const doctors = members.filter((m) => m.role === "doctor");
  if (
    doctors.length !== 1 ||
    !members.some((m) => m.role === "admin") ||
    !members.some((m) => m.role === "patient") ||
    new Set(members.map((m) => m.id)).size !== members.length ||
    new Set(members.map((m) => m.email)).size !== members.length
  )
    throw new Error(
      "Provide one clinician, a patient and a clinic admin, each with a distinct ID and email.",
    );
  if (reissue.some((email) => !members.some((m) => m.email === email)))
    throw new Error("The member to re-invite is missing from the roster.");
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
    workspace,
  ]);
  await client.query(
    "INSERT INTO workspaces(id,demo) VALUES ($1,false) ON CONFLICT DO NOTHING",
    [workspace],
  );
  const allowed = await client.query(
    "SELECT 1 FROM workspaces WHERE id=$1 AND NOT demo FOR UPDATE",
    [workspace],
  );
  if (!allowed.rowCount)
    throw new Error("Choose a separate workspace for this clinic.");
  const invitations: { role: string; email: string; code: string }[] = [];
  for (const member of members) {
    const args = [workspace, member.id];
    const account = await client.query(
      `INSERT INTO accounts(workspace_id,id,role,name) VALUES ($1,$2,$3,$4)
      ON CONFLICT (workspace_id,id) DO UPDATE SET name=excluded.name WHERE accounts.role=excluded.role RETURNING id`,
      [...args, member.role, member.name],
    );
    if (!account.rowCount)
      throw new Error("An existing member's role differs from the roster.");
    await client.query(
      "INSERT INTO pilot_logins(workspace_id,account_id,email) VALUES ($1,$2,$3) ON CONFLICT (workspace_id,account_id) DO NOTHING",
      [...args, member.email],
    );
    const login = await client.query(
      `SELECT l.email, l.password_hash IS NOT NULL AS activated,
        coalesce(l.invite_expires_at>statement_timestamp(),false) AS reserved,
        a.disabled_at IS NULL AS enabled
       FROM pilot_logins l JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
       WHERE l.workspace_id=$1 AND l.account_id=$2 FOR UPDATE OF l`,
      args,
    );
    if (login.rows[0].email !== member.email)
      throw new Error("An existing member's email differs from the roster.");
    const current = login.rows[0];
    const feature = invitationFeature(member.role, current.reserved);
    if (
      current.enabled &&
      !current.activated &&
      (!current.reserved || reissue.includes(member.email)) &&
      feature
    ) {
      await requireExpansion(client, workspace, feature);
    }
    const code = randomBytes(32).toString("hex");
    const issued = await client.query(
      `UPDATE pilot_logins SET invite_hash=$3,invite_expires_at=statement_timestamp()+interval '7 days'
      WHERE workspace_id=$1 AND account_id=$2 AND EXISTS(SELECT FROM accounts WHERE workspace_id=$1 AND id=$2 AND disabled_at IS NULL) AND ($4 OR (password_hash IS NULL AND
        (invite_hash IS NULL OR invite_expires_at<=statement_timestamp())))`,
      [...args, tokenDigest(code), reissue.includes(member.email)],
    );
    if (issued.rowCount)
      invitations.push({ role: member.role, email: member.email, code });
  }
  if (config.ownerAccountId) {
    if (
      !members.some((m) => m.role === "admin" && m.id === config.ownerAccountId)
    )
      throw new Error("The designated owner must be a named practice manager.");
    await client.query(
      "INSERT INTO practice_owners(workspace_id,account_id) SELECT $1,$2 WHERE NOT EXISTS(SELECT FROM practice_owners WHERE workspace_id=$1) ON CONFLICT DO NOTHING",
      [workspace, config.ownerAccountId],
    );
  }
  const clinician = doctors[0].id;
  const existingBranch = await client.query(
    "SELECT 1 FROM clinics WHERE workspace_id=$1 AND id='pilot-clinic'",
    [workspace],
  );
  if (!existingBranch.rowCount)
    await requireExpansion(client, workspace, "branch");
  await client.query(
    `INSERT INTO clinics VALUES ($1,'pilot-clinic',$2,$3)
    ON CONFLICT (workspace_id,id) DO UPDATE SET name=excluded.name,city=excluded.city WHERE clinics.revision=1`,
    [workspace, config.clinic, config.city],
  );
  for (const m of members) {
    if (m.role === "receptionist")
      await client.query(
        "INSERT INTO reception_assignments SELECT $1,$2,'pilot-clinic' WHERE EXISTS(SELECT FROM accounts WHERE workspace_id=$1 AND id=$2 AND disabled_at IS NULL) ON CONFLICT DO NOTHING",
        [workspace, m.id],
      );
    if (m.role === "patient")
      await client.query(
        "INSERT INTO clinic_patients VALUES ($1,'pilot-clinic',$2) ON CONFLICT DO NOTHING",
        [workspace, m.id],
      );
  }
  if (config.allowWhatsAppIntake !== undefined)
    await client.query(
      "INSERT INTO clinic_intake_options VALUES ($1,'pilot-clinic',$2) ON CONFLICT(workspace_id,clinic_id) DO UPDATE SET whatsapp=excluded.whatsapp",
      [workspace, config.allowWhatsAppIntake],
    );
  if (config.patientChanges)
    await client.query(
      `INSERT INTO clinic_change_policies(workspace_id,clinic_id,move_notice_minutes,cancel_notice_minutes)
   VALUES($1,'pilot-clinic',$2,$3) ON CONFLICT(workspace_id,clinic_id) DO UPDATE SET move_notice_minutes=excluded.move_notice_minutes,cancel_notice_minutes=excluded.cancel_notice_minutes WHERE EXISTS(SELECT FROM clinics WHERE workspace_id=$1 AND id='pilot-clinic' AND revision=1)`,
      [
        workspace,
        config.patientChanges.moveNoticeMinutes,
        config.patientChanges.cancelNoticeMinutes,
      ],
    );
  await client.query(
    `INSERT INTO doctors VALUES ($1,$2,'pilot-clinic',$3)
    ON CONFLICT (workspace_id,id) DO UPDATE SET speciality=excluded.speciality`,
    [workspace, clinician, doctor.title],
  );
  await client.query(
    `INSERT INTO visit_types VALUES ($1,'pilot-visit',$2,$3,30,$4,'USD')
    ON CONFLICT (workspace_id,id) DO UPDATE SET name=excluded.name,fee_cents=excluded.fee_cents WHERE NOT EXISTS(SELECT FROM doctor_calendars WHERE workspace_id=$1 AND doctor_id=$2 AND revision>1)`,
    [workspace, clinician, doctor.visit, doctor.feeCents],
  );
  await client.query(
    `INSERT INTO doctor_profiles VALUES ($1,$2,$3,'pilot-visit',$4,$5,$6,$7,NULL)
    ON CONFLICT (workspace_id,doctor_id) DO UPDATE SET slug=excluded.slug,discipline=excluded.discipline,
      biography=excluded.biography,languages=excluded.languages,qualifications=excluded.qualifications`,
    [
      workspace,
      clinician,
      doctor.slug,
      doctor.discipline,
      doctor.biography,
      doctor.languages,
      doctor.qualifications,
    ],
  );
  await client.query(
    `INSERT INTO schedule_slots(workspace_id,doctor_id,visit_type_id,starts_at)
    SELECT $1,$2,'pilot-visit',(day+t) AT TIME ZONE 'Africa/Harare'
    FROM (SELECT (now() AT TIME ZONE 'Africa/Harare')::date + i AS day FROM generate_series(0,28) i) days
    CROSS JOIN unnest($3::time[]) t WHERE extract(isodow FROM day)::integer=ANY($4::integer[])
    AND (day+t) AT TIME ZONE 'Africa/Harare' > clock_timestamp()
    AND NOT EXISTS(SELECT 1 FROM doctor_calendars WHERE workspace_id=$1 AND doctor_id=$2)
    ON CONFLICT (workspace_id,doctor_id,starts_at) DO NOTHING`,
    [workspace, clinician, doctor.times, doctor.weekdays],
  );
  await client.query("SELECT medbook_import_calendar($1,$2)", [
    workspace,
    clinician,
  ]);
  await client.query("SELECT medbook_publish_calendar($1,$2)", [
    workspace,
    clinician,
  ]);
  return invitations;
}
