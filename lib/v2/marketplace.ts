import { Pool } from "pg";
import { availableSlots, BookingError } from "./booking";
import { authTransaction } from "./runtime";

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
  profession_name: string; profession_slug: string; minimum_fee_minor: number | null; currency: string | null; city: string | null; service_ids: string[] };
export async function publicCities() {
  const result = await publicPool().query<{ city: string }>(
    "SELECT DISTINCT city FROM medbook_v2.locations WHERE active ORDER BY city");
  return result.rows.map(row => row.city);
}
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
export async function publicPractitioners(search = "", category = "", specialty = "", city = "", currency = "", maxFee = "", accepting = false) {
  const query = search.trim().slice(0, 100);
  const fee = Number(maxFee);
  const maxFeeMinor = maxFee && Number.isFinite(fee) && fee >= 0 && fee <= 1000000 ? Math.round(fee * 100) : null;
  const result = await publicPool().query<PractitionerCard>(
    `SELECT p.id,p.slug,p.public_name,p.title,p.biography,f.name AS profession_name,f.slug AS profession_slug,
      (SELECT s.fee_minor FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active AND ($5='' OR s.currency=$5) ORDER BY s.fee_minor LIMIT 1) AS minimum_fee_minor,
      (SELECT s.currency FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active AND ($5='' OR s.currency=$5) ORDER BY s.fee_minor LIMIT 1) AS currency,
      (SELECT l.city FROM medbook_v2.locations l WHERE l.practitioner_id=p.id AND l.active ORDER BY l.city LIMIT 1) AS city,
      ARRAY(SELECT s.id FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active AND ($5='' OR s.currency=$5) ORDER BY s.fee_minor) AS service_ids
     FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.professions f ON f.id=p.profession_id
     WHERE EXISTS(SELECT 1 FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active)
       AND EXISTS(SELECT 1 FROM medbook_v2.availability_rules r WHERE r.practitioner_id=p.id)
       AND EXISTS(SELECT 1 FROM medbook_v2.locations l WHERE l.practitioner_id=p.id AND l.active)
       AND length(trim(p.biography))>=40
       AND ($1='' OR p.public_name ILIKE '%'||$1||'%' OR p.title ILIKE '%'||$1||'%' OR f.name ILIKE '%'||$1||'%')
       AND ($2='' OR f.slug=$2)
       AND ($3='' OR EXISTS(SELECT 1 FROM medbook_v2.practitioner_specialties ps
         JOIN medbook_v2.specialties s ON s.id=ps.specialty_id WHERE ps.practitioner_id=p.id AND s.slug=$3))
       AND ($4='' OR EXISTS(SELECT 1 FROM medbook_v2.locations l WHERE l.practitioner_id=p.id AND l.active AND l.city=$4))
       AND ($5='' OR EXISTS(SELECT 1 FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active AND s.currency=$5))
       AND ($6::int IS NULL OR EXISTS(SELECT 1 FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active AND s.currency=$5 AND s.fee_minor<=$6))
       AND (NOT $7::boolean OR p.accepts_new_patients)
     ORDER BY p.public_name LIMIT 100`, [query,category,specialty,city.slice(0,120),currency,maxFeeMinor,accepting]);
  return result.rows;
}
export async function practitionersWithSlotsOn(cards: PractitionerCard[], day: string) {
  const selected = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(selected.valueOf()) ||
    selected.toISOString().slice(0,10) !== day || selected.valueOf() < Date.now()-86400000 ||
    selected.valueOf() > Date.now()+60*86400000) return [];
  const matches: PractitionerCard[] = [];
  for (let offset = 0; offset < cards.length; offset += 6) {
    const page = await Promise.all(cards.slice(offset,offset+6).map(async card => {
      for (const serviceId of card.service_ids) {
        try {
          const result = await authTransaction(client => availableSlots(client,card.slug,serviceId,day));
          if (result.slots.length) return card;
        } catch (error) {
          if (!(error instanceof BookingError)) throw error;
        }
      }
      return null;
    }));
    matches.push(...page.filter((card): card is PractitionerCard => Boolean(card)));
  }
  return matches;
}
export async function publicPractitioner(slug: string) {
  const result = await publicPool().query<PractitionerCard & { booking_notice_hours: number; cancellation_notice_hours: number; accepts_new_patients: boolean;
    qualifications: string; languages: string }>(
    `SELECT p.id,p.slug,p.public_name,p.title,p.biography,p.qualifications,p.languages,p.booking_notice_hours,p.cancellation_notice_hours,
      p.accepts_new_patients,f.name AS profession_name,f.slug AS profession_slug
     FROM medbook_v2.practitioner_workspaces p JOIN medbook_v2.professions f ON f.id=p.profession_id
     WHERE p.slug=$1 AND length(trim(p.biography))>=40
       AND EXISTS(SELECT 1 FROM medbook_v2.services s WHERE s.practitioner_id=p.id AND s.active)
       AND EXISTS(SELECT 1 FROM medbook_v2.availability_rules r WHERE r.practitioner_id=p.id)
       AND EXISTS(SELECT 1 FROM medbook_v2.locations l WHERE l.practitioner_id=p.id AND l.active)
     LIMIT 1`, [slug]);
  const profile = result.rows[0];
  if (!profile) return null;
  const services = await publicPool().query<{ id: string; name: string; description: string | null; duration_minutes: number; fee_minor: number; currency: string }>(
    "SELECT id,name,description,duration_minutes,fee_minor,currency FROM medbook_v2.services WHERE practitioner_id=$1 AND active ORDER BY name", [profile.id]);
  const hours = await publicPool().query<{ weekday: number; starts_local: string; ends_local: string }>(
    "SELECT weekday,starts_local::text,ends_local::text FROM medbook_v2.availability_rules WHERE practitioner_id=$1 ORDER BY weekday", [profile.id]);
  const specialties = await publicPool().query<{ name: string }>(
    "SELECT s.name FROM medbook_v2.practitioner_specialties ps JOIN medbook_v2.specialties s ON s.id=ps.specialty_id WHERE ps.practitioner_id=$1 ORDER BY s.name", [profile.id]);
  const locations = await publicPool().query<{ label: string; city: string; address: string }>(
    "SELECT label,city,address FROM medbook_v2.locations WHERE practitioner_id=$1 AND active ORDER BY city,label,id",[profile.id]);
  return { profile, services: services.rows, hours: hours.rows, specialties: specialties.rows, locations: locations.rows };
}
