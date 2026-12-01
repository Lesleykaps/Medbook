import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "../lib/booking/database";
import type { Actor } from "../lib/booking/types";
import {
  currentTotp,
  endOperatorSession,
  generateTotpSecret,
  newRecoveryCodes,
  provisionOperator,
  startOperatorLogin,
  completeOperatorLogin,
  operatorForToken,
  type PlatformRole,
} from "../lib/platform/identity";
import {
  practiceVerification,
  saveVerification,
  reviewVerification,
} from "../lib/platform/verification";
import { fixtureEvidenceText } from "../lib/platform/evidence";
import { openSupportCase } from "../lib/platform/operations";
import { draftFaq } from "../lib/platform/content";
import { reviewFolderMatches } from "./review-location";

const people: { name: string; alias: string; roles: PlatformRole[] }[] = [
  {
    name: "Noor Dhlamini",
    alias: "noor",
    roles: ["verification", "operations"],
  },
  { name: "Tendai Maseko", alias: "tendai", roles: ["support"] },
  { name: "Simba Ncube", alias: "simba", roles: ["finance"] },
  { name: "Chiedza Moyo", alias: "chiedza", roles: ["audit", "security"] },
  {
    name: "Renee Banda",
    alias: "renee",
    roles: ["operations", "verification"],
  },
];
type Fixture = {
  password: string;
  workspace: string;
  accounts: {
    name: string;
    email: string;
    roles: PlatformRole[];
    totpSecret: string;
    recoveryCodes: string[];
  }[];
  caseId?: string;
  facilityCaseId?: string;
};
export async function preparePlatformReview(folder: string, owner: Actor) {
  if (
    !reviewFolderMatches(folder) ||
    new URL(process.env.DATABASE_URL || "about:blank").hostname !==
      "127.0.0.1" ||
    process.env.MEDBOOK_LOCAL_PREVIEW !== "1" ||
    process.env.MEDBOOK_EVIDENCE_SCANNER !== "fixture" ||
    owner.workspace !== "a76e13ab-2d32-4564-9b85-13000000002d"
  )
    throw new Error("Use the fictional loopback governance rehearsal.");
  const file = path.join(folder, "platform-accounts.json");
  const initial: Fixture = {
    password: randomBytes(24).toString("hex"),
    workspace: owner.workspace,
    accounts: people.map((p) => ({
      name: p.name,
      email: p.alias + ".platform@example.test",
      roles: p.roles,
      totpSecret: generateTotpSecret(),
      recoveryCodes: newRecoveryCodes(),
    })),
  };
  try {
    await writeFile(file, JSON.stringify(initial, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  const fixture: Fixture = JSON.parse(await readFile(file, "utf8"));
  const ws = owner.workspace;
  for (const account of fixture.accounts) {
    const id = await provisionOperator({
      ...account,
      password: fixture.password,
      grants: account.roles.map((role) => ({ role, workspace: ws })),
    });
    if (account.roles.includes("finance"))
      await db().query(
        "INSERT INTO platform_finance_links VALUES($1,'c875d3cc-ada7-48d3-b71e-17000000003b','reviewer') ON CONFLICT DO NOTHING",
        [id],
      );
  }
  const overview = await practiceVerification(owner);
  const facility = overview.subjects.find(
    (s) => s.kind === "facility" && s.clinic_id === "ridgeway",
  );
  const subject = overview.subjects.find(
    (s) => s.kind === "provider" && s.clinic_id === "ridgeway",
  );
  if (!facility || !subject)
    throw new Error("Ridgeway rehearsal subjects are unavailable.");
  const record = (id: string) => ({
    name: "registry-extract.txt",
    type: "text/plain",
    bytes: Buffer.from(fixtureEvidenceText(id)),
  });
  const facilityCase =
    overview.cases.find(
      (c) => c.kind === "facility" && c.clinic_id === facility.clinic_id,
    ) ??
    (await saveVerification(owner, {
      kind: "facility",
      clinicId: facility.clinic_id,
      regulator: "Fictional facility register",
      registration: "FICTIONAL-RDG-101",
      scope: "Outpatient consulting rooms",
      submit: true,
      file: record("FICTIONAL-RDG-101"),
    }));
  // Complete only fixture setup. Reopening the preview never reverses a later human decision.
  if (!fixture.facilityCaseId) {
    const account = fixture.accounts.find(
      (a) => a.email === "renee.platform@example.test",
    )!;
    const challenge = await startOperatorLogin(account.email, fixture.password);
    const token =
      challenge &&
      ((await completeOperatorLogin(
        challenge,
        currentTotp(account.totpSecret),
      )) ??
        (await completeOperatorLogin(challenge, account.recoveryCodes[0])));
    if (!token)
      throw new Error(
        "Could not establish the fictional registry review session.",
      );
    try {
      const op = await operatorForToken(token);
      if (!op) throw new Error("Fictional registry session unavailable.");
      const item = (await practiceVerification(owner)).cases.find(
        (v) => v.id === facilityCase.id,
      )!;
      if (item.status === "submitted" || item.status === "under_review") {
        const claimed =
          item.status === "submitted"
            ? await reviewVerification(op, item.id, {
                version: item.version,
                decision: "claim",
                reason: "assigned_review",
              })
            : item;
        const today = new Date(),
          until = new Date(today);
        until.setUTCDate(until.getUTCDate() + 25);
        await reviewVerification(op, item.id, {
          version: claimed.version,
          decision: "approve",
          reason: "registry_confirmed",
          registryRef: "FICTIONAL-REG-RDG-001",
          checkedOn: today.toISOString().slice(0, 10),
          expiresOn: until.toISOString().slice(0, 10),
        });
      }
      if (
        !(
          await db().query(
            "SELECT FROM platform_faq_revisions WHERE workspace_id=$1 AND clinic_id=$2",
            [ws, facility.clinic_id],
          )
        ).rowCount
      )
        await draftFaq(
          op,
          ws,
          facility.clinic_id,
          "arrival",
          "For this rehearsal, bring your fictional booking reference to reception.",
        );
    } finally {
      await endOperatorSession(token);
    }
  }
  const provider =
    overview.cases.find(
      (c) => c.kind === "provider" && c.doctor_id === subject.doctor_id,
    ) ??
    (await saveVerification(owner, {
      kind: "provider",
      clinicId: subject.clinic_id,
      doctorId: subject.doctor_id,
      regulator: "Fictional practitioner register",
      registration: "FICTIONAL-RDG-202",
      scope: "General outpatient consultations",
      submit: true,
      file: record("FICTIONAL-RDG-202"),
    }));
  await openSupportCase(
    owner,
    "listing_accuracy",
    "5ba3d5da-c991-4971-8788-884d90121fac",
  );
  await writeFile(
    file,
    JSON.stringify(
      {
        ...fixture,
        workspace: ws,
        caseId: provider.id,
        facilityCaseId: facilityCase.id,
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
  await writeFile(
    path.join(folder, "fictional-registry-extract.txt"),
    fixtureEvidenceText("FICTIONAL-REVIEW-203"),
    { mode: 0o600 },
  );
}
