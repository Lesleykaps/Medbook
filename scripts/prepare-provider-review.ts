import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "../lib/booking/database";
import { endSession } from "../lib/booking/identity";
import { actorFor } from "../lib/booking/store";
import {
  claimProviderSignup,
  issueProviderLink,
} from "../lib/onboarding/signup";
import {
  onboardingFor,
  savePractice,
  savePractitioner,
} from "../lib/onboarding/practice";
import { assertReviewDatabase } from "./review-location";

export async function prepareProviderReview(folder: string) {
  if (process.env.MEDBOOK_FIXTURE_SETUP !== "discovery-review") return;
  await assertReviewDatabase(folder);
  const file = path.join(folder, "provider-setup-owner.json");
  const email = "provider-setup-owner@example.test";
  try {
    await writeFile(
      file,
      JSON.stringify(
        {
          purpose: "Fictional individual practice for local setup review",
          signIn: "http://localhost:3476/access?next=/practice/onboarding",
          email,
          password: randomBytes(24).toString("base64url"),
        },
        null,
        2,
      ) + "\n",
      { mode: 0o600, flag: "wx" },
    );
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  const { password } = JSON.parse(await readFile(file, "utf8"));
  const {
    rows: [account],
  } = await db().query(
    "SELECT l.workspace_id workspace,l.account_id account,a.role,a.name,w.demo FROM pilot_logins l JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id) JOIN workspaces w ON w.id=l.workspace_id JOIN provider_onboarding n ON n.workspace_id=l.workspace_id WHERE l.email=$1",
    [email],
  );
  let actor = account;
  if (!actor) {
    const link = await issueProviderLink(email);
    if (!link)
      throw new Error("The fictional provider review address is unavailable.");
    const session = await claimProviderSignup(
      link.code,
      "Dr. Fictional Moyo",
      password,
      false,
    );
    if (!session)
      throw new Error("Could not prepare the private provider review account.");
    actor = await actorFor(session.token);
    await endSession(session.token);
  }
  const setup = await onboardingFor(actor);
  if (!setup.kind)
    await savePractice(actor, {
      kind: "individual",
      name: "Fictional Jacaranda Practice",
      city: "Gweru",
    });
  if (!setup.doctor_id)
    await savePractitioner(actor, {
      practitioner: "",
      name: "Dr. Fictional Moyo",
      discipline: "General practice",
      qualifications: "MBChB",
      biography: "Fictional practitioner for the local setup review.",
      languages: "English, Shona",
      service: "General consultation",
      minutes: 30,
      fee: 3500,
    });
}
