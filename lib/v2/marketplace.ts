import { Pool } from "pg";

let pool: Pool | undefined;
function publicPool() {
  const value = process.env.MEDBOOK_V2_PUBLIC_DATABASE_URL;
  if (!value) throw new Error("V2 public database is not configured");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("V2 public database URL is invalid"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || url.pathname === "/")
    throw new Error("V2 public database URL must name a PostgreSQL database");
  return pool ??= new Pool({ connectionString: value, max: 6 });
}
export type PractitionerCard = { id: string; slug: string; public_name: string; title: string; biography: string;
  profession_name: string; profession_slug: string; minimum_fee_minor: number | null; currency: string | null };
export async function publicCategories() {
  const result = await publicPool().query<{ slug: string; name: string }>(
    "SELECT slug,name FROM medbook_v2.professions WHERE active ORDER BY name");
  return result.rows;
}
export async function medbookProPlan() {
  const result = await publicPool().query<{ amount_minor: number; currency: string; trial_days: number }>(
    "SELECT amount_minor,currency,trial_days FROM medbook_v2.plans WHERE code='medbook-pro' AND active");
  return result.rows[0] ?? null;
}
export async function publicSpecialties() {
  const result = await publicPool().query<{ slug: string; name: string; profession_slug: string }>(
    `SELECT s.slug,s.name,p.slug AS profession_slug FROM medbook_v2.specialties s
     JOIN medbook_v2.professions p ON p.id=s.profession_id WHERE p.active AND s.active ORDER BY s.name`);
  return result.rows;
}
export async function publicPractitioners(search = "", category = "", specialty = "") {
  const query = search.trim().slice(0, 100);
  const result = await publicPool().query<PractitionerCard>(
    `SELECT p.id,p.slug,p.public_name,p.title,p.biography,f.name AS profession_name,f.slug AS profession_slug,
      (SELECT min(s.fee_minor)::int FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active) AS minimum_fee_minor,
      (SELECT s.currency FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active ORDER BY s.fee_minor LIMIT 1) AS currency
     FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.professions f ON f.id=p.profession_id
     WHERE EXISTS(SELECT 1 FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active)
       AND EXISTS(SELECT 1 FROM medbook_v2.availability_rules r WHERE r.practitioner_id=p.id)
       AND length(trim(p.biography))>=40
       AND ($1='' OR p.public_name ILIKE '%'||$1||'%' OR p.title ILIKE '%'||$1||'%' OR f.name ILIKE '%'||$1||'%')
       AND ($2='' OR f.slug=$2)
       AND ($3='' OR EXISTS(SELECT 1 FROM medbook_v2.practitioner_specialties ps
         JOIN medbook_v2.specialties s ON s.id=ps.specialty_id WHERE ps.practitioner_id=p.id AND s.slug=$3))
     ORDER BY p.public_name LIMIT 100`, [query,category,specialty]);
  return result.rows;
}
export async function publicPractitioner(slug: string) {
  const result = await publicPool().query<PractitionerCard & { booking_notice_hours: number; cancellation_notice_hours: number; accepts_new_patients: boolean }>(
    `SELECT p.id,p.slug,p.public_name,p.title,p.biography,p.booking_notice_hours,p.cancellation_notice_hours,
      p.accepts_new_patients,f.name AS profession_name,f.slug AS profession_slug
     FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.professions f ON f.id=p.profession_id
     WHERE p.slug=$1 AND length(trim(p.biography))>=40
       AND EXISTS(SELECT 1 FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active)
       AND EXISTS(SELECT 1 FROM medbook_v2.availability_rules r WHERE r.practitioner_id=p.id)
     LIMIT 1`, [slug]);
  const profile = result.rows[0];
  if (!profile) return null;
  const services = await publicPool().query<{ id: string; name: string; description: string | null; duration_minutes: number; fee_minor: number; currency: string }>(
    "SELECT id,name,description,duration_minutes,fee_minor,currency FROM medbook_v2.services WHERE practitioner_id=$1 AND active ORDER BY name", [profile.id]);
  const hours = await publicPool().query<{ weekday: number; starts_local: string; ends_local: string }>(
    "SELECT weekday,starts_local::text,ends_local::text FROM medbook_v2.availability_rules WHERE practitioner_id=$1 ORDER BY weekday", [profile.id]);
  const specialties = await publicPool().query<{ name: string }>(
    "SELECT s.name FROM medbook_v2.practitioner_specialties ps JOIN medbook_v2.specialties s ON s.id=ps.specialty_id WHERE ps.practitioner_id=$1 ORDER BY s.name", [profile.id]);
  return { profile, services: services.rows, hours: hours.rows, specialties: specialties.rows };
}
