import { randomUUID } from "node:crypto";
import { db } from "./clinic-database";
import { transaction } from "./service-database";
import { newSession, tokenDigest } from "./identity";
import type { Actor } from "./types";
import {
  publicBookingChoice,
  publicBookingEnabled,
  resolvePublicBooking,
  type PublicationMode,
} from "../discovery/publications";

export async function patientClinics(actor: Actor) {
  if (actor.role !== "patient" || actor.demo) return [];
  const { rows } = await db().query<{ workspace: string; name: string }>(
    "SELECT workspace,name FROM medbook_my_clinics($1,$2)",
    [actor.workspace, actor.account],
  );
  return rows;
}

type ClinicSelection =
  { booking: string; mode: PublicationMode } | { workspace: string };

// Only a verified patient can enroll in another clinic. The
// appointment switcher may only select an account that already belongs to the
// current login.
export async function selectPatientClinic(
  token: string | undefined,
  selection: ClinicSelection,
) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  if ("booking" in selection && !publicBookingEnabled(selection.mode)) return null;
  if (
    "workspace" in selection &&
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(selection.workspace)
  )
    return null;
  return transaction(async (c) => {
    const hash = tokenDigest(token);
    const {
      rows: [identity],
    } = await c.query<{
      login_workspace: string;
      login_account: string;
      name: string;
    }>(
      `SELECT p.login_workspace,p.login_account,a.name FROM sessions s
       JOIN patient_login_scope p USING(workspace_id,account_id)
       JOIN pilot_logins l ON (l.workspace_id,l.account_id)=(p.login_workspace,p.login_account)
       JOIN accounts a ON (a.workspace_id,a.id)=(l.workspace_id,l.account_id)
       JOIN workspaces w ON w.id=s.workspace_id AND NOT w.demo
       WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp()
       AND l.email_verified_at IS NOT NULL
       FOR UPDATE OF l`,
      [hash],
    );
    if (!identity) return null;
    const principal = [identity.login_workspace, identity.login_account];
    let destination: string;
    let entryClinic: string | undefined;
    let next = "/appointments";
    if ("booking" in selection) {
      const choice = publicBookingChoice(selection.booking);
      if (!choice) return null;
      const target = await resolvePublicBooking(
        selection.mode,
        choice.clinic,
        choice.slug,
        c,
      );
      if (!target) return null;
      destination = target.workspace_id;
      entryClinic = target.clinic_id;
      next = choice.path;
    } else {
      destination = selection.workspace;
    }
    const {
      rows: [existing],
    } = await c.query<{ account_id: string }>(
      "SELECT account_id FROM patient_login_scope WHERE login_workspace=$1 AND login_account=$2 AND workspace_id=$3",
      [...principal, destination],
    );
    if (
      !existing &&
      (!entryClinic ||
        (
          await c.query(
            "SELECT FROM patient_clinic_memberships WHERE login_workspace=$1 AND login_account=$2 AND workspace_id=$3",
            [...principal, destination],
          )
        ).rowCount)
    )
      return null;
    // Re-check the source session after the credential lock, including for concurrent switches or recovery.
    if (
      !(
        await c.query(
          "DELETE FROM sessions WHERE token_hash=$1 AND expires_at>clock_timestamp()",
          [hash],
        )
      ).rowCount
    )
      return null;
    const account = existing?.account_id ?? randomUUID();
    if (!existing) {
      await c.query(
        "INSERT INTO accounts(workspace_id,id,role,name) VALUES($1,$2,'patient',$3)",
        [destination, account, identity.name],
      );
      await c.query(
        "INSERT INTO patient_clinic_memberships(login_workspace,login_account,workspace_id,account_id,entry_clinic_id,review_fixture) VALUES($1,$2,$3,$4,$5,$6)",
        [
          ...principal,
          destination,
          account,
          entryClinic,
          "booking" in selection && selection.mode === "review",
        ],
      );
    }
    const session = await newSession(c, {
      workspace_id: destination,
      account_id: account,
      role: "patient",
    });
    return { token: session.token, next };
  });
}
