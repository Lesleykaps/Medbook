// Called only by the loopback review launcher with its embedded PostgreSQL URL.
import { randomBytes } from "node:crypto";
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { closePool, db, transaction } from "../lib/booking/database";
import {
  activateAccount,
  endSession,
  tokenDigest,
} from "../lib/booking/identity";
import { prepareReceptionReview } from "./prepare-reception-review";
import { assertReviewDatabase } from "./review-location";
import { prepareProviderReview } from "./prepare-provider-review";
import {
  loadSessionRoster,
  publishMiltonReviewClinic,
  writeSessionCards,
} from "./prepare-clinic-session";
import { provisionClinic } from "../lib/booking/provision";

const clinics = [
  {
    id: "01",
    slug: "acacia-family-clinic",
    name: "Acacia Family Clinic",
    city: "Harare",
    doctor: "Dr. Tendai Moyo",
    provider: "dr-tendai-moyo",
    discipline: "General practice",
    title: "General practitioner",
    visit: "General consultation",
    fee: 3500,
    qualifications: "MBChB, MRCGP",
    languages: ["English", "Shona"],
  },
  {
    id: "02",
    slug: "borrowdale-dental-practice",
    name: "Borrowdale Dental Practice",
    city: "Harare",
    doctor: "Dr. Farai Mutasa",
    provider: "dr-farai-mutasa",
    discipline: "Dentistry",
    title: "Dentist",
    visit: "Dental consultation",
    fee: 4000,
    qualifications: "BDS, MFDS RCS",
    languages: ["English", "Shona"],
  },
  {
    id: "03",
    slug: "eye-centre",
    name: "Eye Centre",
    city: "Bulawayo",
    doctor: "Dr. Simba Dube",
    provider: "dr-simba-dube",
    discipline: "Ophthalmology",
    title: "Ophthalmologist",
    visit: "Eye consultation",
    fee: 5000,
    qualifications: "MBChB, FCOphth",
    languages: ["English", "Ndebele", "Shona"],
  },
  {
    id: "04",
    slug: "avondale-skin-clinic",
    name: "Avondale Skin Clinic",
    city: "Harare",
    doctor: "Dr. Nyasha Mlambo",
    provider: "dr-nyasha-mlambo",
    discipline: "Dermatology",
    title: "Dermatologist",
    visit: "Skin consultation",
    fee: 4500,
    qualifications: "MBChB, MMed Dermatology",
    languages: ["English", "Shona"],
  },
];
async function prepare() {
  const folder = path.resolve(process.argv[2] ?? ".");
  await assertReviewDatabase(folder);
  const sessionRoster =
    process.env.MEDBOOK_FIXTURE_SETUP === "clinic-session"
      ? await loadSessionRoster(folder)
      : undefined;
  const facilitatorIndex = path.join(folder, "start-here.html");
  const sessionMessage =
    "Clinic rehearsal for " +
    path.basename(folder) +
    " CAT. Private facilitator index: " +
    facilitatorIndex;
  if (sessionRoster) {
    const alreadyPrepared = await access(facilitatorIndex).then(
      () => true,
      (err: NodeJS.ErrnoException) => {
        if (err.code !== "ENOENT") throw err;
        return false;
      },
    );
    if (alreadyPrepared) {
      const ready = await db().query(
        "SELECT 1 FROM pilot_logins WHERE workspace_id=$1 AND account_id='technical-patient' AND password_hash IS NOT NULL",
        ["a76e13ab-2d32-4564-9b85-13000000002d"],
      );
      if (!ready.rowCount)
        throw new Error(
          "The facilitator index and local clinic database do not match.",
        );
      // Reprint the private cards without altering a participant's diary, permissions or practice settings.
      await writeSessionCards(folder, sessionRoster);
      console.log(sessionMessage);
      return;
    }
  }
  const file = path.join(folder, "fictional-accounts.json");
  function members(c: (typeof clinics)[number]) {
    return [
      { id: "patient", role: "patient", name: "Review Patient" },
      { id: "clinician", role: "doctor", name: c.doctor },
      { id: "reception", role: "admin", name: "Review Receptionist" },
    ].map((m) => ({ ...m, email: m.id + "." + c.slug + "@example.test" }));
  }
  const credentials = {
    password: randomBytes(20).toString("hex"),
    clinics: clinics.map((c) => ({
      clinic: c.name,
      slug: c.slug,
      accounts: members(c).map((m) => ({ role: m.role, email: m.email })),
    })),
  };
  try {
    await writeFile(file, JSON.stringify(credentials, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
  const { password } = JSON.parse(await readFile(file, "utf8"));
  for (const c of clinics) {
    const ws = "10f0c235-5599-4eee-8cc8-0000000000" + c.id;
    const roster = {
      workspace: ws,
      clinic: c.name,
      city: c.city,
      members: members(c),
      doctor: {
        slug: c.provider,
        title: c.title,
        discipline: c.discipline,
        biography:
          c.doctor +
          " offers " +
          c.visit.toLowerCase() +
          " visits at " +
          c.name +
          ".",
        qualifications: c.qualifications,
        languages: c.languages,
        visit: c.visit,
        feeCents: c.fee,
        weekdays: [1, 2, 3, 4, 5],
        times: ["09:00", "09:30", "10:00", "11:00", "14:00", "14:30"],
      },
    };
    const invites = await transaction(async (client) => {
      const exists = await client.query(
        "SELECT 1 FROM workspaces WHERE id=$1",
        [ws],
      );
      if (exists.rowCount) {
        const pending = await client.query(
          "SELECT email FROM pilot_logins WHERE workspace_id=$1 AND password_hash IS NULL",
          [ws],
        );
        return pending.rowCount
          ? provisionClinic(
              client,
              roster,
              pending.rows.map((r) => r.email),
            )
          : [];
      }
      const invitations = await provisionClinic(client, roster);
      const photo = "/doctors/" + c.provider.replace("dr-", "") + ".webp";
      if (c.id !== "01")
        await client.query(
          "UPDATE doctor_profiles SET portrait=$2 WHERE workspace_id=$1",
          [ws, photo],
        );
      await client.query(
        `INSERT INTO clinic_publications(workspace_id,clinic_id,slug,approved_name,approved_city,approval_reference,approved_at,expires_at,review_fixture)
        SELECT workspace_id,id,$2,name,city,'local fictional review',now(),now()+interval '1 year',true FROM clinics WHERE workspace_id=$1`,
        [ws, c.slug],
      );
      await client.query(
        `INSERT INTO provider_publications(workspace_id,clinic_id,doctor_id,slug,approved_fields,approval_reference,approved_at,expires_at)
        SELECT workspace_id,clinic_id,doctor_id,private_slug,fields,'local fictional review',now(),now()+interval '1 year' FROM directory_publication_facts WHERE workspace_id=$1`,
        [ws],
      );
      return invitations;
    });
    // Explicit fictional policy for these local named clinics, including earlier review databases.
    await transaction(async (client) => {
      await client.query(
        `INSERT INTO clinic_change_policies SELECT workspace_id,clinic_id,120,0 FROM clinic_publications WHERE workspace_id=$1 AND review_fixture ON CONFLICT DO NOTHING`,
        [ws],
      );
      await client.query(
        `UPDATE pilot_logins l SET email_verified_at=COALESCE(email_verified_at,now()) FROM accounts a WHERE (l.workspace_id,l.account_id)=(a.workspace_id,a.id) AND l.workspace_id=$1 AND a.role='patient' AND l.email LIKE '%@example.test' AND EXISTS (SELECT 1 FROM clinic_publications WHERE workspace_id=$1 AND review_fixture)`,
        [ws],
      );
    });
    if (c.slug === "borrowdale-dental-practice") {
      // A dedicated patient lets the rehearsal exercise account recovery without affecting the primary review accounts.
      const account = "portal-review",
        email = "portal-review." + c.slug + "@example.test";
      const activation = await transaction(async (client) => {
        const clinic = await client.query(
          "SELECT 1 FROM clinic_publications WHERE workspace_id=$1 AND review_fixture",
          [ws],
        );
        if (!clinic.rowCount)
          throw new Error(
            "The patient rehearsal requires its fictional clinic.",
          );
        await client.query(
          "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'patient','Ruva Dube') ON CONFLICT DO NOTHING",
          [ws, account],
        );
        const code = randomBytes(32).toString("hex");
        const { rowCount } = await client.query(
          `INSERT INTO pilot_logins(workspace_id,account_id,email,invite_hash,invite_expires_at,email_verified_at) VALUES($1,$2,$3,$4,now()+interval '1 hour',now())
          ON CONFLICT(workspace_id,account_id) DO UPDATE SET invite_hash=excluded.invite_hash,invite_expires_at=excluded.invite_expires_at WHERE pilot_logins.password_hash IS NULL`,
          [ws, account, email, tokenDigest(code)],
        );
        return rowCount ? code : null;
      });
      if (activation) {
        const session = await activateAccount(activation, password);
        if (!session) throw new Error("Patient rehearsal activation failed.");
        await endSession(session.token);
      }
      await writeFile(
        path.join(folder, "portal-patient.json"),
        JSON.stringify({ clinic: c.name, email, password }, null, 2) + "\n",
        { mode: 0o600 },
      );
    }
    for (const invitation of invites) {
      const session = await activateAccount(invitation.code, password);
      if (!session)
        throw new Error("Could not prepare a fictional clinic sign-in.");
      await endSession(session.token);
    }
  }
  await prepareReceptionReview(folder, password, sessionRoster);
  await publishMiltonReviewClinic(folder);
  if (sessionRoster) {
    await writeSessionCards(folder, sessionRoster);
    console.log(sessionMessage);
  } else {
    await prepareProviderReview(folder);
    console.log(
      "Fictional review accounts are available in .medbook/design-review/fictional-accounts.json",
    );
  }
}
prepare()
  .finally(closePool)
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
