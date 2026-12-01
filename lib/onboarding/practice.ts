import { z } from "zod";
import { ownerAccess } from "@/lib/billing/access";
import { requireExpansion } from "@/lib/billing/entitlements";
import { db, transaction } from "@/lib/booking/clinic-database";
import { BookingError } from "@/lib/booking/operations";
import type { Actor } from "@/lib/booking/types";
import { audit, type Queryable } from "@/lib/practice/access";
import { createOffering } from "@/lib/practice/settings";

type Setup = {
  kind: "individual" | "clinic" | null;
  clinic_id: string | null;
  doctor_id: string | null;
  name: string | null;
  city: string | null;
};
export type ProfileFacts = {
  doctor: string;
  discipline: string;
  qualifications: string;
  biography: string;
  languages: string[];
  visit: string;
  fee_cents: number;
  currency: string;
  minutes: number;
};
type Review = {
  id: string;
  kind: "facility" | "provider";
  status: string;
  public_reason: string | null;
};
const line = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);
const practiceDraft = z.object({
  kind: z.enum(["individual", "clinic"]),
  name: line,
  city: line,
});
const practitionerDraft = z.object({
  practitioner: z.string().max(80),
  name: z.string().trim().max(120),
  discipline: line,
  qualifications: line,
  service: line,
  fee: z.number().int().min(0).max(10000000),
  minutes: z.number().int().min(15).max(180).multipleOf(15),
  languages: z.string().max(180),
  biography: z.string().trim().max(1200),
});
async function setupFor(c: Queryable, actor: Actor, lock = false) {
  await ownerAccess(c, actor, lock);
  const {
    rows: [row],
  } = await c.query<Setup>(
    `SELECT o.kind,o.clinic_id,o.doctor_id,b.name,b.city FROM provider_onboarding o
    LEFT JOIN clinics b ON (b.workspace_id,b.id)=(o.workspace_id,o.clinic_id) WHERE o.workspace_id=$1`,
    [actor.workspace],
  );
  if (!row)
    throw new BookingError("This account does not have a practice setup.");
  return row;
}
export async function savePractice(
  actor: Actor,
  input: z.input<typeof practiceDraft>,
) {
  const data = practiceDraft.safeParse(input);
  if (!data.success)
    throw new BookingError(
      "Choose a practice type and enter a practice name and city of 2–120 characters.",
    );
  const { name, city, kind } = data.data;
  return transaction(async (c) => {
    const setup = await setupFor(c, actor, true);
    if (setup.kind) {
      if (setup.kind === kind && setup.name === name && setup.city === city)
        return;
      throw new BookingError(
        "Practice details were already saved. Open Practice settings to edit this branch.",
      );
    }
    const {
      rows: [existing],
    } = await c.query<{ id: string; city: string }>(
      "SELECT id,city FROM clinics WHERE workspace_id=$1 AND lower(name)=lower($2) ORDER BY id LIMIT 1",
      [actor.workspace, name],
    );
    if (existing && existing.city.toLowerCase() !== city.toLowerCase())
      throw new BookingError(
        "This branch already exists. Enter its saved city or edit it in Practice settings.",
      );
    const id = existing?.id ?? "main";
    if (!existing) {
      await requireExpansion(c, actor.workspace, "branch");
      await c.query(
        "INSERT INTO clinics(workspace_id,id,name,city) VALUES($1,$2,$3,$4)",
        [actor.workspace, id, name, city],
      );
    }
    await c.query(
      "UPDATE provider_onboarding SET kind=$2,clinic_id=$3 WHERE workspace_id=$1",
      [actor.workspace, kind, id],
    );
    await audit(
      c,
      actor,
      existing ? "onboarding_branch_selected" : "onboarding_branch_created",
      id,
      id,
      "setup",
    );
  });
}
const invitedDoctors = `SELECT a.id,a.name FROM doctors d JOIN accounts a ON (a.workspace_id,a.id)=(d.workspace_id,d.practitioner_id)
  JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(a.workspace_id,a.id)
  WHERE d.workspace_id=$1 AND d.clinic_id=$2 AND d.id=a.id AND a.role='doctor' AND a.disabled_at IS NULL
    AND (medbook_staff_activated(l.workspace_id,l.account_id) OR l.invite_expires_at>statement_timestamp())`;
function profileLanguages(input: string) {
  const languages = [
    ...new Set(
      input
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  if (languages.length > 8 || languages.some((s) => !line.safeParse(s).success))
    throw new BookingError("Enter up to eight languages, separated by commas.");
  return languages;
}
export async function savePractitioner(
  actor: Actor,
  input: z.input<typeof practitionerDraft>,
) {
  const parsed = practitionerDraft.safeParse(input);
  if (!parsed.success)
    throw new BookingError(
      "Check the discipline, qualifications, service, USD fee and visit length. Use 15-minute increments from 15 to 180 minutes.",
    );
  const p = parsed.data;
  const languages = profileLanguages(p.languages);
  return transaction(async (c) => {
    const setup = await setupFor(c, actor, true);
    if (!setup.clinic_id || !setup.kind)
      throw new BookingError("Save the practice details first.");
    if (setup.doctor_id)
      throw new BookingError(
        "This profile has already been saved. Reload your practice setup.",
      );
    const ws = actor.workspace,
      branch = setup.clinic_id;
    let id = p.practitioner;
    if (setup.kind === "individual") {
      if (id || !line.safeParse(p.name).success)
        throw new BookingError(
          "Enter the professional name to display on your profile.",
        );
      await requireExpansion(c, ws, "doctor");
      id = "practitioner";
      await c.query(
        "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'doctor',$3)",
        [ws, id, p.name],
      );
      await createOffering(
        c,
        ws,
        branch,
        id,
        {
          service: p.service,
          fee: p.fee,
          minutes: p.minutes,
          buffer: 0,
          lead: 0,
          horizon: 28,
        },
        p.discipline,
      );
    } else {
      if (
        !(
          await c.query(invitedDoctors + " AND a.id=$3 FOR SHARE OF a,l", [
            ws,
            branch,
            id,
          ])
        ).rowCount
      )
        throw new BookingError(
          "Choose a practitioner with an active account or invitation at this branch.",
        );
      const existing = await c.query(
        `SELECT FROM appointments ap JOIN schedule_slots s ON (s.workspace_id,s.id)=(ap.workspace_id,ap.slot_id)
        WHERE s.workspace_id=$1 AND s.doctor_id=$2 LIMIT 1`,
        [ws, id],
      );
      if (existing.rowCount)
        throw new BookingError(
          "Choose a new practitioner for initial setup. Manage existing services in Practice settings.",
        );
      await c.query(
        "UPDATE doctors SET speciality=$3 WHERE workspace_id=$1 AND id=$2",
        [ws, id, p.discipline],
      );
      await c.query(
        `UPDATE visit_types v SET name=$3,minutes=$4,fee_cents=$5 FROM doctor_profiles f
        WHERE f.workspace_id=$1 AND f.doctor_id=$2 AND (v.workspace_id,v.id)=(f.workspace_id,f.visit_type_id)`,
        [ws, id, p.service, p.minutes, p.fee],
      );
      await c.query(
        "UPDATE doctor_calendars SET revision=revision+1 WHERE workspace_id=$1 AND doctor_id=$2",
        [ws, id],
      );
      await c.query("SELECT medbook_publish_calendar($1,$2,true)", [ws, id]);
    }
    await c.query(
      "UPDATE doctor_profiles SET discipline=$3,qualifications=$4,languages=$5,biography=$6 WHERE workspace_id=$1 AND doctor_id=$2",
      [ws, id, p.discipline, p.qualifications, languages, p.biography],
    );
    await c.query(
      "UPDATE provider_onboarding SET doctor_id=$2 WHERE workspace_id=$1",
      [ws, id],
    );
    await audit(c, actor, "onboarding_profile_created", id, branch, "setup");
  });
}

export async function editProfile(
  actor: Actor,
  input: {
    discipline: string;
    qualifications: string;
    languages: string;
    biography: string;
    revision: number;
  },
) {
  const data = practitionerDraft
    .pick({
      discipline: true,
      qualifications: true,
      languages: true,
      biography: true,
    })
    .safeParse(input);
  if (!data.success)
    throw new BookingError(
      "Enter a discipline and qualifications of 2–120 characters and a biography of up to 1,200 characters.",
    );
  const languages = profileLanguages(data.data.languages);
  return transaction(async (c) => {
    const s = await setupFor(c, actor, true);
    if (!s.doctor_id || !s.clinic_id)
      throw new BookingError(
        "Save your first practitioner before editing the profile.",
      );
    const key = [actor.workspace, s.doctor_id],
      p = data.data;
    const updated = await c.query(
      "UPDATE doctor_calendars SET revision=revision+1 WHERE workspace_id=$1 AND doctor_id=$2 AND revision=$3",
      [...key, input.revision],
    );
    if (!updated.rowCount)
      throw new BookingError(
        "This profile or diary changed. Reload to see the latest version.",
      );
    await c.query(
      "UPDATE doctor_profiles SET discipline=$3,qualifications=$4,languages=$5,biography=$6 WHERE workspace_id=$1 AND doctor_id=$2",
      [...key, p.discipline, p.qualifications, languages, p.biography],
    );
    await c.query(
      "UPDATE doctors SET speciality=$3 WHERE workspace_id=$1 AND id=$2",
      [...key, p.discipline],
    );
    await audit(
      c,
      actor,
      "onboarding_profile_updated",
      s.doctor_id,
      s.clinic_id,
      "setup",
    );
  });
}

export async function onboardingFor(actor: Actor) {
  const c = db(),
    setup = await setupFor(c, actor);
  const args = [actor.workspace, setup.clinic_id, setup.doctor_id];
  const [facts, team, hours, review, visibility] = await Promise.all([
    c.query<{ fields: ProfileFacts; revision: number }>(
      "SELECT f.fields,k.revision FROM directory_publication_facts f JOIN doctor_calendars k USING(workspace_id,doctor_id) WHERE f.workspace_id=$1 AND f.clinic_id=$2 AND f.doctor_id=$3",
      args,
    ),
    c.query<{ id: string; name: string }>(
      invitedDoctors + " ORDER BY a.name",
      args.slice(0, 2),
    ),
    c.query<{ weekday: number; start_minute: number; end_minute: number }>(
      "SELECT weekday,start_minute,end_minute FROM weekly_hours WHERE workspace_id=$1 AND doctor_id=$2 ORDER BY weekday,start_minute",
      [args[0], args[2]],
    ),
    c.query<Review>(
      "SELECT id,kind,status,public_reason FROM platform_case_register WHERE workspace_id=$1 AND clinic_id=$2 AND (doctor_id IS NULL OR doctor_id=$3) ORDER BY kind",
      args,
    ),
    c.query<{ published: boolean; assigned: boolean }>(
      `SELECT EXISTS(SELECT FROM published_directory_offerings p WHERE p.workspace_id=$1 AND p.doctor_id=$2) AS published,
      medbook_has_verification_reviewer($1) AS assigned`,
      [args[0], args[2]],
    ),
  ]);
  return {
    ...setup,
    profile: facts.rows[0]?.fields ?? null,
    revision: facts.rows[0]?.revision ?? 0,
    team: team.rows,
    hours: hours.rows,
    cases: review.rows,
    published: visibility.rows[0].published,
    reviewerAssigned: visibility.rows[0].assigned,
  };
}
