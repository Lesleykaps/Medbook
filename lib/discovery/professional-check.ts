import { db } from "../booking/service-database";
import type { Actor } from "../booking/types";
import { platformEnabled } from "../platform/identity-factors";
import type { PublicationMode } from "./publications";

export type ProfessionalCheck = {
  scope: string;
  checkedOn: string;
  fictional: boolean;
};
type ProfileTarget =
  { clinic: string; slug: string } | { patient: Actor; slug: string };

// The submitted scope is public only after independent approval. Suppress an
// unsuitable entry altogether if contact details or a document number were pasted.
function displayableScope(value: string) {
  return (
    value.length > 0 &&
    value.length <= 240 &&
    /^[\p{L}\p{M}\p{N}\p{Zs}'’.,/()&-]+$/u.test(value) &&
    !/(?:\d[\s()./-]*){3}|[a-z]{1,8}[-/]?\d{2}|\p{L}\.\p{L}|\b(?:https?|www|tel|phone|email|contact|address|passport|reference|licen[cs]e number|registration number)\b/iu.test(
      value,
    )
  );
}
export async function professionalCheck(
  mode: PublicationMode,
  target: ProfileTarget,
): Promise<ProfessionalCheck | null> {
  if (mode === "off" || !platformEnabled()) return null;
  const patient = "patient" in target ? target.patient : null;
  if (patient && (patient.demo || patient.role !== "patient")) return null;
  // Start from the same active two-signature public snapshot used for booking.
  // Each certificate must still be the exact decision currently backing that snapshot.
  const predicate =
    "clinic" in target
      ? "p.clinic_key=$2 AND p.slug=$3"
      : `p.workspace_id=$2::uuid AND p.private_slug=$3 AND EXISTS(SELECT FROM accounts a
      WHERE a.workspace_id=p.workspace_id AND a.id=$4 AND a.role='patient' AND a.disabled_at IS NULL)`;
  const args =
    "clinic" in target
      ? [mode === "review", target.clinic, target.slug]
      : [
          mode === "review",
          target.patient.workspace,
          target.slug,
          target.patient.account,
        ];
  const {
    rows: [entry],
  } = await db().query<ProfessionalCheck>(
    `SELECT provider.scope,provider.checked_on::text AS "checkedOn",p.review_fixture fictional
    FROM published_directory_offerings p JOIN clinic_publications cp ON cp.workspace_id=p.workspace_id AND cp.slug=p.clinic_key
    JOIN provider_publications pp ON (pp.workspace_id,pp.clinic_id,pp.doctor_id)=(p.workspace_id,cp.clinic_id,p.doctor_id)
    JOIN platform_verification_cases facility ON (facility.workspace_id,facility.clinic_id)=(cp.workspace_id,cp.clinic_id)
      AND facility.kind='facility' AND facility.id::text=cp.approval_reference AND facility.state='approved'
      AND facility.submitted_facts=jsonb_build_object('name',cp.approved_name,'city',cp.approved_city) AND facility.expires_at>statement_timestamp()
    JOIN platform_verification_cases provider ON (provider.workspace_id,provider.clinic_id,provider.doctor_id)=(pp.workspace_id,pp.clinic_id,pp.doctor_id)
      AND provider.kind='provider' AND provider.id::text=pp.approval_reference AND provider.state='approved'
      AND provider.submitted_facts=pp.approved_fields AND provider.expires_at>statement_timestamp()
    WHERE p.review_fixture=$1 AND facility.fixture=p.review_fixture AND provider.fixture=p.review_fixture AND ` +
      predicate,
    args,
  );
  return entry && displayableScope(entry.scope) ? entry : null;
}
