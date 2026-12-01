import { transaction } from "./clinic-database";
import { BookingError } from "./operations";
import { preferencesFor } from "./patient-account";
import type { Actor } from "./types";
export async function exportPatientDiary(actor: Actor, requestId: string) {
  if (
    actor.role !== "patient" ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId)
  )
    throw new BookingError("Export unavailable.");
  return transaction(async (c) => {
    const {
      rows: [request],
    } = await c.query(
      "SELECT id FROM patient_data_requests WHERE workspace_id=$1 AND id=$2 AND account_id=$3 AND kind IN ('access','export')",
      [actor.workspace, requestId, actor.account],
    );
    if (!request) throw new BookingError("Export unavailable.");
    const prefs = await preferencesFor(actor, c);
    const { rows: visits } = await c.query(
      `SELECT a.reference,a.status,s.starts_at,COALESCE(g.doctor_name,doc.name) practitioner,COALESCE(g.clinic_name,clinic.name) clinic,
      COALESCE(g.service_name,v.name) service,p.amount_cents fee_minor_units,p.currency,p.method payment_method,p.status payment_status
      FROM appointments a JOIN payments p USING(workspace_id,reference) JOIN schedule_slots s ON s.id=a.slot_id
      JOIN doctors d ON (d.workspace_id,d.id)=(s.workspace_id,s.doctor_id) JOIN clinics clinic ON (clinic.workspace_id,clinic.id)=(d.workspace_id,d.clinic_id)
      JOIN accounts doc ON (doc.workspace_id,doc.id)=(d.workspace_id,d.id) JOIN visit_types v ON (v.workspace_id,v.id)=(s.workspace_id,s.visit_type_id)
      LEFT JOIN appointment_agreements g ON (g.workspace_id,g.reference)=(a.workspace_id,a.reference)
      WHERE a.workspace_id=$1 AND a.patient_id=$2 ORDER BY s.starts_at,a.reference`,
      [actor.workspace, actor.account],
    );
    await c.query(
      "INSERT INTO patient_diary_exports(workspace_id,account_id,request_id) VALUES ($1,$2,$3)",
      [actor.workspace, actor.account, requestId],
    );
    return {
      format: "MedBook appointment diary v1",
      exportedAt: new Date().toISOString(),
      timezone: "Africa/Harare",
      patient: {
        name: actor.name,
        email: prefs.email,
        phone: prefs.phone,
        language: prefs.language,
      },
      visits,
    };
  });
}
