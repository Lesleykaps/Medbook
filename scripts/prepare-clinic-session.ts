import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { transaction } from "../lib/booking/database";
import { assertReviewDatabase } from "./review-location";

export type SessionMember = {
  card: string;
  id: string;
  role: "patient" | "doctor" | "receptionist" | "admin";
  name: string;
  email: string;
  password: string;
};

const practice = "a76e13ab-2d32-4564-9b85-13000000002d";
const origin = "http://localhost:3477";
const staff = [
  {
    card: "DOCTOR",
    id: "practitioner",
    role: "doctor",
    name: "Dr. Nyasha Gondo",
  },
  { card: "DESK", id: "clerk", role: "receptionist", name: "Rudo Nyoni" },
  { card: "OWNER", id: "manager", role: "admin", name: "Tariro Manyika" },
] as const;
const patients = ["One", "Two", "Three", "Four", "Five"].map((n, i) => ({
  card: "P" + (i + 1),
  id: "study-patient-" + (i + 1),
  role: "patient" as const,
  name: "Patient " + n,
}));
const members = [
  ...patients,
  ...staff,
  {
    card: "TECH",
    id: "technical-patient",
    role: "patient" as const,
    name: "Technical Check",
  },
];

export async function loadSessionRoster(
  folder: string,
): Promise<SessionMember[]> {
  await assertReviewDatabase(folder);
  if (process.env.MEDBOOK_FIXTURE_SETUP !== "clinic-session")
    throw new Error("Start the dated clinic rehearsal.");
  const file = path.join(folder, "session-accounts.local.json");
  const roster = members.map((m) => ({
    ...m,
    email: m.id + ".milton-rehearsal@example.test",
    password: randomBytes(15).toString("base64url"),
  }));
  try {
    await writeFile(file, JSON.stringify(roster, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  const existing: SessionMember[] = JSON.parse(await readFile(file, "utf8"));
  if (
    !Array.isArray(existing) ||
    existing.length !== roster.length ||
    !roster.every((m) =>
      existing.some(
        (e) =>
          e.id === m.id &&
          e.email === m.email &&
          e.role === m.role &&
          e.card === m.card &&
          e.name === m.name &&
          typeof e.password === "string" &&
          e.password.length >= 16,
      ),
    )
  )
    throw new Error(
      "This session’s local account file is incomplete. Keep it for the facilitator and check the original folder.",
    );
  return existing;
}

export async function publishMiltonReviewClinic(folder: string) {
  await assertReviewDatabase(folder);
  const mode = process.env.MEDBOOK_FIXTURE_SETUP;
  if (
    (mode !== "clinic-session" && mode !== "discovery-review") ||
    process.env.MEDBOOK_EVIDENCE_SCANNER !== "fixture"
  )
    throw new Error("Use the isolated fictional clinic review.");
  const provenance = mode === "clinic-session" ? "fictional-clinic-session" : "fictional-request-review";
  // Like the other directory fixtures, this listing is visible exclusively in local review mode.
  // Preserve any withdrawal, review decision or change made by the participants on restart.
  await transaction(async (c) => {
    await c.query(
      `INSERT INTO clinic_publications(workspace_id,clinic_id,slug,approved_name,approved_city,approval_reference,approved_at,expires_at,review_fixture)
      SELECT workspace_id,id,'milton-park-medical-rooms',name,city,$2,now(),now()+make_interval(days=>$3),true
      FROM clinics WHERE workspace_id=$1 AND id='pilot-clinic' AND name='Milton Park Medical Rooms'
      ON CONFLICT DO NOTHING`,
      [practice, provenance, mode === "clinic-session" ? 2 : 365],
    );
    await c.query(
      `INSERT INTO provider_publications(workspace_id,clinic_id,doctor_id,slug,approved_fields,approval_reference,approved_at,expires_at)
      SELECT f.workspace_id,f.clinic_id,f.doctor_id,f.private_slug,f.fields,$2,now(),cp.expires_at
      FROM directory_publication_facts f JOIN clinic_publications cp USING(workspace_id,clinic_id)
      WHERE f.workspace_id=$1 AND f.clinic_id='pilot-clinic' AND f.doctor_id='practitioner'
        AND cp.review_fixture AND cp.approval_reference=$2 AND cp.withdrawn_at IS NULL AND cp.expires_at>now()
      ON CONFLICT DO NOTHING`,
      [practice, provenance],
    );
  });
}

export async function writeSessionCards(
  folder: string,
  roster: SessionMember[],
) {
  const cardFolder = path.join(folder, "cards");
  await mkdir(cardFolder, { recursive: true, mode: 0o700 });
  await mkdir(path.join(folder, "technical-check"), {
    recursive: true,
    mode: 0o700,
  });
  const day = path.basename(folder);
  const starts = {
    patient: "/",
    doctor: "/doctor/schedule",
    receptionist: "/reception",
    admin: "/practice/calendar",
  };
  const card = (
    name: string,
    role: string,
    entry: string,
    email: string,
    password: string,
  ) =>
    [
      "MedBook  |  Fictional clinic rehearsal",
      day + " CAT",
      "",
      name + "  ·  " + role,
      "Open " + origin + entry,
      "",
      "Email  " + email,
      "Password  " + password,
      "",
      "Use a separate browser profile or sign out between participants. Give this card only to its assigned participant.",
    ].join("\n") + "\n";
  for (const m of roster)
    await writeFile(
      path.join(cardFolder, m.card + ".txt"),
      card(m.name, m.role, starts[m.role], m.email, m.password),
      { mode: 0o600 },
    );
  const platform = JSON.parse(
    await readFile(path.join(folder, "platform-accounts.json"), "utf8"),
  );
  const reviewer = platform.accounts.find((a: { roles: string[] }) =>
    a.roles.includes("verification"),
  );
  if (!reviewer || !platform.caseId)
    throw new Error(
      "The verification rehearsal needs its fictional reviewer and case.",
    );
  const reviewerCard =
    card(
      reviewer.name,
      "Verification reviewer",
      "/platform/verification/" + platform.caseId,
      reviewer.email,
      platform.password,
    ) +
    "\nAuthenticator setup key  " +
    reviewer.totpSecret +
    "\nSingle-use rehearsal recovery codes\n" +
    reviewer.recoveryCodes.join("\n") +
    "\n";
  await writeFile(path.join(cardFolder, "REVIEWER.txt"), reviewerCard, {
    mode: 0o600,
  });
  const roles = [
    ...roster.filter((m) => m.card !== "TECH").map((m) => [m.card, m.name]),
    ["REVIEWER", "Credential reviewer"],
  ];
  const list = roles
    .map(
      ([code, name]) =>
        '<li><a href="cards/' +
        code +
        '.txt">' +
        code +
        " · " +
        name +
        "</a></li>",
    )
    .join("\n");
  const assets = "../../../";
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MedBook clinic rehearsal</title><style>body{max-width:43rem;margin:3rem auto;padding:0 1rem;background:#f3f7f6;color:#123638;font:1rem/1.55 system-ui}a{color:#006863}li{margin:.45rem 0}h1,h2{line-height:1.2}section{background:white;border:1px solid #d9e3df;border-radius:.5rem;padding:1rem 1.25rem;margin:1rem 0}</style>
<main><h1>Clinic rehearsal</h1><p>Milton Park Medical Rooms · ${day} · Harare time</p>
<p><a href="${origin}">Open the fictional marketplace</a> · <a href="${assets}output/pdf/clinic-release-rehearsal.pdf">Open the observation worksheet</a></p>
<section><h2>Participant cards</h2><p>Give each participant only their own card. All appointments use fictional patients and pay at clinic. Start each participant in a separate browser profile.</p><ul>${list}</ul></section>
<section><h2>Shared appointment</h2><p>A patient books Dr. Nyasha Gondo at Milton Park. Give reception, the doctor and the owner that appointment reference and its Harare date. Use the patient’s receipt, reception’s diary and the two staff views to compare the time, amount and status.</p><p>Use a visit on today’s date to rehearse arrival and completion. Use a separate future appointment for changes and cancellation.</p></section>
<p><a href="${assets}docs/design/clinic-session.md">Facilitator guide</a> · <a href="technical-check/">This day’s technical results</a></p><p>Run <code>npm run rehearsal:check</code> before participants arrive to fill the results folder with the four role views.</p></main></html>`;
  await writeFile(path.join(folder, "start-here.html"), html, { mode: 0o600 });
}
