import { randomUUID } from "node:crypto";
import { transaction } from "../../lib/booking/database";
import { provisionClinic } from "../../lib/booking/provision";
import roster from "../../scripts/pilot-clinic.example.json";

// Deliberately reuse offering, branch and staff IDs across independent practices.
export async function registrationClinic(clinic: string, doctor: string) {
  const workspace = randomUUID();
  const clinicSlug = "review-" + workspace;
  const path = "/clinics/" + clinicSlug + "/selected-doctor/book";
  const members = [
    ...roster.members,
    { id: "clerk", role: "receptionist", name: "Fictional receptionist" },
  ].map((m) => ({
    ...m,
    name: m.role === "doctor" ? doctor : m.name,
    email: m.id + "." + workspace + "@example.test",
  }));
  const invites = await transaction(async (c) => {
    const invitations = await provisionClinic(c, {
      ...roster,
      workspace,
      clinic,
      members,
      ownerAccountId: "coordinator",
      doctor: {
        ...roster.doctor,
        slug: "selected-doctor",
        weekdays: [1, 2, 3, 4, 5, 6, 7],
      },
    });
    await c.query(
      `INSERT INTO clinic_publications(workspace_id,clinic_id,slug,approved_name,approved_city,approval_reference,approved_at,expires_at,review_fixture)
      SELECT workspace_id,id,$2,name,city,'Fictional patient registration',now(),now()+interval '7 days',true FROM clinics WHERE workspace_id=$1`,
      [workspace, clinicSlug],
    );
    await c.query(
      `INSERT INTO provider_publications(workspace_id,clinic_id,doctor_id,slug,approved_fields,approval_reference,approved_at,expires_at)
      SELECT workspace_id,clinic_id,doctor_id,private_slug,fields,'Fictional patient registration',now(),now()+interval '7 days'
      FROM directory_publication_facts WHERE workspace_id=$1`,
      [workspace],
    );
    return invitations;
  });
  return { workspace, path, clinic, doctor, members, invites };
}
