// Called only by the isolated, loopback discovery-review launcher.
import { preparePracticeReview } from "./prepare-practice-review";
import { reviewFolderMatches } from "./review-location";
import type { SessionMember } from "./prepare-clinic-session";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { db, transaction } from "../lib/booking/database";
import { provisionClinic } from "../lib/booking/provision";
import { activateAccount, endSession } from "../lib/booking/identity";
import { assistedBooking, receptionTimes } from "../lib/booking/reception";
import type { Actor } from "../lib/booking/types";

export async function prepareReceptionReview(
  folder: string,
  password: string,
  sessionRoster: SessionMember[] = [],
) {
  if (
    !reviewFolderMatches(folder) ||
    !process.env.DATABASE_URL ||
    new URL(process.env.DATABASE_URL).hostname !== "127.0.0.1"
  )
    throw new Error("Reception fixtures require the local review database.");
  const workspace = "a76e13ab-2d32-4564-9b85-13000000002d",
    clinic = "Milton Park Medical Rooms",
    slug = "dr-nyasha-gondo";
  const members = [
    { id: "clerk", role: "receptionist", name: "Rudo Nyoni" },
    { id: "practitioner", role: "doctor", name: "Dr. Nyasha Gondo" },
    { id: "manager", role: "admin", name: "Tariro Manyika" },
    { id: "patient", role: "patient", name: "Tawanda Moyo" },
    { id: "message-patient", role: "patient", name: "Nyasha Sibanda" },
  ].map((m) => ({ ...m, email: m.id + ".milton-rehearsal@example.test" }));
  for (const { id, role, name, email } of sessionRoster.filter(
    (m) => m.role === "patient",
  ))
    members.push({ id, role, name, email });
  const roster = {
    workspace,
    clinic,
    city: "Harare",
    members,
    allowWhatsAppIntake: false,
    ownerAccountId: "manager",
    patientChanges: { moveNoticeMinutes: 120, cancelNoticeMinutes: 0 },
    doctor: {
      slug,
      title: "General practitioner",
      discipline: "General practice",
      biography: "Fictional practitioner for the reception rehearsal.",
      qualifications: "MBChB",
      languages: ["English", "Shona"],
      visit: "General consultation",
      feeCents: 3500,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      times: Array.from(
        { length: 32 },
        (_, i) =>
          String(7 + Math.floor(i / 2)).padStart(2, "0") +
          ":" +
          (i % 2 ? "30" : "00"),
      ),
    },
  };
  const invites = await transaction(async (c) => {
    const pending = sessionRoster.length
      ? (
          await c.query<{ email: string }>(
            "SELECT email FROM pilot_logins WHERE workspace_id=$1 AND email=ANY($2::text[]) AND password_hash IS NULL",
            [workspace, members.map((m) => m.email)],
          )
        ).rows.map((row) => row.email)
      : [];
    return provisionClinic(c, roster, pending);
  });
  await db().query("SELECT medbook_publish_calendar($1,'practitioner',true)", [
    workspace,
  ]);
  for (const i of invites) {
    const session = await activateAccount(
      i.code,
      sessionRoster.find((m) => m.email === i.email)?.password ?? password,
    );
    if (!session) throw new Error("Reception review activation failed.");
    await endSession(session.token);
  }
  await db().query(
    "UPDATE pilot_logins SET email_verified_at=COALESCE(email_verified_at,now()) WHERE workspace_id=$1 AND account_id=ANY($2::text[])",
    [workspace, members.filter((m) => m.role === "patient").map((m) => m.id)],
  );
  const messageExamples: string[] = [];
  for (const key of [
    "d5746099-6b24-4609-a1c7-a32051ddca0f",
    "13629278-2313-4c34-afb3-65b2a19d7744",
  ]) {
    const already = await db().query(
      "SELECT reference FROM appointment_operations WHERE workspace_id=$1 AND account_id='clerk' AND operation_key=$2",
      [workspace, key],
    );
    if (already.rowCount) {
      messageExamples.push(already.rows[0].reference);
      continue;
    }
    {
      const clerk: Actor = {
        workspace,
        account: "clerk",
        role: "receptionist",
        name: "Rudo Nyoni",
        demo: false,
      };
      const slot = (await receptionTimes(clerk, slug)).find(
        (s) => Date.parse(s.at) > Date.now() + 3 * 86400000,
      );
      if (!slot) throw new Error("The review needs a future diary time.");
      const prior = process.env.MEDBOOK_EMAIL_MODE;
      let ref: string;
      try {
        process.env.MEDBOOK_EMAIL_MODE = "preview";
        ref = await assistedBooking(clerk, {
          key,
          patient: "message-patient",
          name: "",
          phone: "",
          distinct: false,
          service: slug,
          slot: slot.id,
          fee: 3500,
          source: "phone",
          email: true,
        });
      } finally {
        if (prior === undefined) delete process.env.MEDBOOK_EMAIL_MODE;
        else process.env.MEDBOOK_EMAIL_MODE = prior;
      }
      messageExamples.push(ref);
      // Isolated exceptions for the browser rehearsal and hands-on review.
      await db().query(
        "UPDATE appointment_notifications SET status='failed',first_attempt_at=now(),attempts=5 WHERE workspace_id=$1 AND reference=$2 AND channel='email' AND kind='confirmation'",
        [workspace, ref],
      );
    }
  }
  await preparePracticeReview(folder, password, {
    workspace,
    role: "admin",
    account: "manager",
    name: "Tariro Manyika",
    demo: false,
  });
  await writeFile(
    path.join(folder, "reception-accounts.json"),
    JSON.stringify(
      {
        clinic,
        messageExamples,
        password,
        accounts: members.map(({ id, role, name, email }) => ({
          id,
          role,
          name,
          email,
        })),
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
}
