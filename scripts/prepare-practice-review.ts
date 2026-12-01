import { writeFile } from "node:fs/promises";
import path from "node:path";
import { db, transaction } from "../lib/booking/database";
import { activateAccount, endSession } from "../lib/booking/identity";
import { inviteStaff } from "../lib/practice/staff";
import { createOffering } from "../lib/practice/settings";
import { appointmentOperation } from "../lib/booking/operations";
import { book, reserveVisit, reschedule } from "../lib/booking/store";
import type { Actor } from "../lib/booking/types";
import { prepareBillingReview } from "./prepare-billing-review";
import { reviewFolderMatches } from "./review-location";
import { preparePlatformReview } from "./prepare-platform-review";
export async function preparePracticeReview(
  folder: string,
  password: string,
  manager: Actor,
) {
  if (
    !reviewFolderMatches(folder) ||
    !process.env.DATABASE_URL ||
    new URL(process.env.DATABASE_URL).hostname !== "127.0.0.1"
  )
    throw new Error(
      "Practice fixtures require the isolated loopback database.",
    );
  const ws = manager.workspace,
    second = "ridgeway",
    clinic = "pilot-clinic";
  await transaction(async (c) => {
    await c.query(
      "INSERT INTO clinics(workspace_id,id,name,city) VALUES($1,$2,'Ridgeway Consulting Rooms','Harare') ON CONFLICT DO NOTHING",
      [ws, second],
    );
  });
  const staff = [
    { role: "doctor", name: "Dr. Farai Dube", branch: clinic, user: "farai" },
    { role: "receptionist", name: "Tino Banda", branch: second, user: "tino" },
    { role: "admin", name: "Lindiwe Zulu", branch: "", user: "lindiwe" },
  ] as const;
  const accounts = [
    {
      name: "Tariro Manyika",
      role: "Practice owner",
      email: "manager.milton-rehearsal@example.test",
    },
    {
      name: "Dr. Nyasha Gondo",
      role: "Practitioner at both branches",
      email: "practitioner.milton-rehearsal@example.test",
    },
    {
      name: "Rudo Nyoni",
      role: "Reception at Milton Park",
      email: "clerk.milton-rehearsal@example.test",
    },
    {
      name: "Tawanda Moyo",
      role: "Patient",
      email: "patient.milton-rehearsal@example.test",
    },
  ];
  for (const member of staff) {
    const email = member.user + ".practice-review@example.test";
    const existing = await db().query(
      "SELECT account_id FROM pilot_logins WHERE workspace_id=$1 AND email=$2",
      [ws, email],
    );
    if (!existing.rowCount) {
      const invite = await inviteStaff(
        manager,
        { ...member, email, discipline: "General practice" },
        "setup",
      );
      const session = await activateAccount(invite.code, password);
      if (!session)
        throw new Error("Could not activate the fictional staff member.");
      await endSession(session.token);
    }
    accounts.push({ name: member.name, role: member.role, email });
  }
  const practices = await transaction(async (c) => {
    let offering = (
      await c.query(
        "SELECT id FROM doctors WHERE workspace_id=$1 AND clinic_id=$2 AND practitioner_id='practitioner' ORDER BY id LIMIT 1",
        [ws, second],
      )
    ).rows[0]?.id;
    if (!offering)
      offering = await createOffering(c, ws, second, "practitioner", {
        service: "Branch consultation",
        fee: 4500,
        minutes: 45,
        buffer: 15,
        lead: 0,
        horizon: 35,
      });
    const farai = (
      await c.query(
        "SELECT account_id FROM pilot_logins WHERE workspace_id=$1 AND email='farai.practice-review@example.test'",
        [ws],
      )
    ).rows[0].account_id;
    for (const id of [offering, farai]) {
      const first = await c.query(
        "UPDATE doctor_calendars SET revision=revision+1 WHERE workspace_id=$1 AND doctor_id=$2 AND revision=1 RETURNING doctor_id",
        [ws, id],
      );
      if (!first.rowCount) continue;
      await c.query(
        "INSERT INTO weekly_hours SELECT $1,$2,d,start_at,end_at FROM generate_series(1,7)d CROSS JOIN (VALUES(480,720),(780,1020)) hours(start_at,end_at)",
        [ws, id],
      );
      if (id === farai)
        await c.query(
          "UPDATE visit_types SET fee_cents=3000 WHERE workspace_id=$1 AND doctor_id=$2",
          [ws, id],
        );
      await c.query("SELECT medbook_publish_calendar($1,$2,true)", [ws, id]);
    }
    return [offering, farai];
  });
  const patient: Actor = {
    ...manager,
    role: "patient",
    account: "patient",
    name: "Tawanda Moyo",
  };
  const samples = [];
  for (const [index, id] of practices.entries()) {
    const key = [
      "0b64035c-3145-4c73-b93c-6e379741103a",
      "dc8d69a0-c41a-4168-96bf-7b2421f915a6",
    ][index];
    let reference = (
      await db().query(
        "SELECT reference FROM appointment_operations WHERE workspace_id=$1 AND account_id='patient' AND operation_key=$2",
        [ws, key],
      )
    ).rows[0]?.reference;
    if (!reference) {
      const {
        rows: [slot],
      } = await db().query(
        `SELECT s.id,p.slug FROM practice_slot_options s JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id)=(s.workspace_id,s.doctor_id)
 WHERE s.workspace_id=$1 AND s.doctor_id=$2 AND s.offered AND s.free AND (s.starts_at AT TIME ZONE 'Africa/Harare')::date>(now() AT TIME ZONE 'Africa/Harare')::date
 AND (s.starts_at AT TIME ZONE 'Africa/Harare')::time>=$3::time ORDER BY s.starts_at LIMIT 1`,
        [ws, id, index === 0 ? "09:00" : "11:00"],
      );
      if (slot)
        reference = await book(
          patient,
          slot.id,
          slot.slug,
          undefined,
          undefined,
          undefined,
          key,
        );
    }
    if (reference && index === 1 && samples[0]) {
      const duplicate = await db().query(
        "SELECT a.revision FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id WHERE a.workspace_id=$1 AND a.reference=$2 AND a.revision=1 AND a.status='confirmed' AND s.starts_at=$3 AND s.starts_at>now()",
        [ws, reference, samples[0].at],
      );
      if (duplicate.rowCount) {
        const next = await db().query(
          "SELECT id FROM practice_slot_options WHERE workspace_id=$1 AND doctor_id=$2 AND free AND offered AND starts_at >= $3::timestamptz+interval '2 hours' ORDER BY starts_at LIMIT 1",
          [ws, id, samples[0].at],
        );
        if (next.rowCount)
          await reschedule(
            patient,
            reference,
            next.rows[0].id,
            1,
            "790be55b-bcd9-4fe9-9ab8-fd20c062dd90",
          );
      }
    }
    if (reference) {
      const {
        rows: [v],
      } = await db().query(
        "SELECT s.starts_at,d.clinic_id FROM appointments a JOIN schedule_slots s ON s.id=a.slot_id JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id) WHERE a.workspace_id=$1 AND a.reference=$2",
        [ws, reference],
      );
      samples.push({
        reference,
        at: v.starts_at.toISOString(),
        branch: v.clinic_id,
      });
    }
  }
  // Give the ordinary design preview one request service, once. Clinic rehearsals keep their own policies.
  let requestBooking: { reference: string; slug: string } | undefined;
  if (process.env.MEDBOOK_FIXTURE_SETUP === "discovery-review") {
    const key = "9d31055c-409d-43b9-bb54-cff650772401";
    const existing = await db().query(
      "SELECT reference FROM appointment_operations WHERE workspace_id=$1 AND account_id=$2 AND operation_key=$3",
      [ws, patient.account, key],
    );
    const slug = "dr-nyasha-gondo";
    if (existing.rowCount)
      requestBooking = { reference: existing.rows[0].reference, slug };
    else {
      const slot = (
        await db().query(
          `SELECT s.id FROM practice_slot_options s JOIN doctor_profiles p ON (p.workspace_id,p.doctor_id)=(s.workspace_id,s.doctor_id)
        WHERE s.workspace_id=$1 AND p.slug=$2 AND s.offered AND s.free AND s.starts_at>now()+interval '2 days' ORDER BY s.starts_at LIMIT 1`,
          [ws, slug],
        )
      ).rows[0];
      if (slot) {
        const reference = await appointmentOperation(
          patient,
          key,
          ["request_review_fixture", slug],
          async (c) => {
            await c.query(
              "UPDATE doctor_calendars SET booking_mode='request',revision=revision+1 WHERE workspace_id=$1 AND doctor_id='practitioner' AND booking_mode='instant'",
              [ws],
            );
            return reserveVisit(c, {
              workspace: ws,
              patient: patient.account,
              slot: slot.id,
              profileSlug: slug,
              address: "",
              emailMode: null,
            });
          },
        );
        requestBooking = { reference, slug };
      }
    }
  }
  await writeFile(
    path.join(folder, "practice-accounts.json"),
    JSON.stringify({ password, accounts, samples, requestBooking }, null, 2) +
      "\n",
    { mode: 0o600 },
  );
  await prepareBillingReview(folder, password, manager);
  if (process.env.MEDBOOK_PLATFORM_ENABLED === "1")
    await preparePlatformReview(folder, manager);
}
