import type { Actor } from "../booking/types";
import { db } from "../booking/clinic-database";
import type { PublicationMode } from "../discovery/publications";
import { branchScope } from "./access";

export async function practiceBookingLinks(actor: Actor, branch: string, person: string, mode: PublicationMode) {
  if (actor.demo || actor.role === "patient" || mode === "off") return [];
  const result = await db().query<{ clinic_key: string; slug: string; doctor: string; service: string }>(
    `SELECT p.clinic_key,p.slug,p.display->>'doctor' AS doctor,p.display->>'visit' AS service
     FROM published_directory_offerings p
     JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
     JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
     JOIN accounts a ON a.workspace_id=c.workspace_id AND a.id=$2 AND a.role=$3
     WHERE p.workspace_id=$1 AND c.id=$4 AND p.review_fixture=$5 AND ${branchScope}
       AND (a.role<>'doctor' OR d.practitioner_id=a.id) AND ($6='' OR d.practitioner_id=$6)
     ORDER BY doctor,service,p.slug`,
    [actor.workspace, actor.account, actor.role, branch, mode === "review", person],
  );
  return result.rows;
}
