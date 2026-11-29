import { randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { tokenDigest } from "./identity";

const name = z.string().trim().min(1).max(200);
const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(100);
const clinicSchema = z.object({
  workspace: z.string().uuid(),
  clinic: name,
  city: name,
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
        role: z.enum(["patient", "doctor", "admin"]),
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
    "SELECT 1 FROM workspaces WHERE id=$1 AND NOT demo",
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
      "SELECT email FROM pilot_logins WHERE workspace_id=$1 AND account_id=$2 FOR UPDATE",
      args,
    );
    if (login.rows[0].email !== member.email)
      throw new Error("An existing member's email differs from the roster.");
    const code = randomBytes(32).toString("hex");
    const issued = await client.query(
      `UPDATE pilot_logins SET invite_hash=$3,invite_expires_at=now()+interval '7 days'
      WHERE workspace_id=$1 AND account_id=$2 AND ($4 OR (password_hash IS NULL AND
        (invite_hash IS NULL OR invite_expires_at<=now())))`,
      [...args, tokenDigest(code), reissue.includes(member.email)],
    );
    if (issued.rowCount)
      invitations.push({ role: member.role, email: member.email, code });
  }
  const clinician = doctors[0].id;
  await client.query(
    `INSERT INTO clinics VALUES ($1,'pilot-clinic',$2,$3)
    ON CONFLICT (workspace_id,id) DO UPDATE SET name=excluded.name,city=excluded.city`,
    [workspace, config.clinic, config.city],
  );
  await client.query(
    `INSERT INTO doctors VALUES ($1,$2,'pilot-clinic',$3)
    ON CONFLICT (workspace_id,id) DO UPDATE SET speciality=excluded.speciality`,
    [workspace, clinician, doctor.title],
  );
  await client.query(
    `INSERT INTO visit_types VALUES ($1,'pilot-visit',$2,$3,30,$4,'USD')
    ON CONFLICT (workspace_id,id) DO UPDATE SET name=excluded.name,fee_cents=excluded.fee_cents`,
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
    FROM (SELECT (now() AT TIME ZONE 'Africa/Harare')::date + i AS day FROM generate_series(1,28) i) days
    CROSS JOIN unnest($3::time[]) t WHERE extract(isodow FROM day)::integer=ANY($4::integer[])
    AND NOT EXISTS(SELECT 1 FROM doctor_calendars WHERE workspace_id=$1 AND doctor_id=$2)
    ON CONFLICT (workspace_id,doctor_id,starts_at) DO NOTHING`,
    [workspace, clinician, doctor.times, doctor.weekdays],
  );
  await client.query("SELECT medbook_import_calendar($1,$2)", [workspace, clinician]);
  await client.query("SELECT medbook_publish_calendar($1,$2)", [workspace, clinician]);
  return invitations;
}
