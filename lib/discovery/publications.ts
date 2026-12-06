import { db } from "../booking/service-database";
import { nextOpeningJoin } from "../booking/next-opening";
import type { DirectoryProfile } from "../booking/types";
import type { PoolClient } from "pg";

export type PublicationMode = "off" | "review" | "published";

export function publicationMode(localReview: boolean): PublicationMode {
  if (process.env.MEDBOOK_DIRECTORY_PUBLICATIONS === "published")
    return "published";
  if (
    process.env.MEDBOOK_DIRECTORY_PUBLICATIONS === "review" &&
    localReview &&
    !process.env.VERCEL
  )
    return "review";
  return "off";
}

/** Keep public booking closed until operators explicitly approve a pilot. */
export function publicBookingEnabled(mode: PublicationMode): boolean {
  return mode === "review" ||
    (mode === "published" && process.env.MEDBOOK_PUBLIC_BOOKING === "1");
}

type DisplayFields = Omit<
  DirectoryProfile,
  "clinic_key" | "slug" | "clinic" | "city" | "next_open"
>;

export async function publishedProfiles(
  mode: PublicationMode,
  clinicKey?: string,
  slug?: string,
): Promise<DirectoryProfile[]> {
  if (mode === "off") return [];
  const { rows } = await db().query<{
    clinic_key: string;
    slug: string;
    clinic: string;
    city: string;
    display: DisplayFields;
    medical_aid: string[] | null;
    aid_confirmed: string | null;
    next_open: Date | null;
    booking_mode: "instant" | "request";
    request_hours: number;
  }>(
    `SELECT p.clinic_key,p.slug,p.clinic,p.city,p.display,regexp_split_to_array(aid.answer,'[[:space:]]*,[[:space:]]*') medical_aid,aid.confirmed AS aid_confirmed,available.next_open,COALESCE(k.booking_mode,'instant') booking_mode,c.request_hours
     FROM published_directory_offerings p
     JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
     JOIN clinics c ON (c.workspace_id,c.id)=(d.workspace_id,d.clinic_id)
     LEFT JOIN clinic_directory_information aid ON (aid.workspace_id,aid.clinic_id,aid.topic)=(c.workspace_id,c.id,'medical_aid')
     LEFT JOIN doctor_calendars k ON (k.workspace_id,k.doctor_id)=(p.workspace_id,p.doctor_id)
     ${nextOpeningJoin}
     WHERE p.review_fixture=$1 AND ($2::text IS NULL OR p.clinic_key=$2)
       AND ($3::text IS NULL OR p.slug=$3)
     ORDER BY p.clinic_key,p.slug`,
    [mode === "review", clinicKey ?? null, slug ?? null],
  );
  return rows.map(({ display, next_open, medical_aid, aid_confirmed, ...listing }) => ({
    ...display,
    ...listing,
    ...(medical_aid?.length && aid_confirmed ? {medical_aid, aid_confirmed} : {}),
    // Only same-site approved images are served to visitors.
    portrait:
      display.portrait &&
      /^\/(?!\/)[a-z0-9/_-]+\.(?:avif|webp|png|jpe?g)$/i.test(display.portrait)
        ? display.portrait
        : null,
    next_open: next_open?.toISOString() ?? null,
  }));
}

export function publicBookingChoice(next: unknown) {
  if (typeof next !== "string" || next.length > 2048) return null;
  const match =
    /^\/clinics\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*)\/book$/.exec(
      next.split("?")[0],
    );
  if (!match || match[1] === "workspace") return null;
  return { clinic: match[1], slug: match[2], path: match[0] };
}

export async function resolvePublicBooking(
  mode: PublicationMode,
  clinicKey: string,
  slug: string,
  connection?: Pick<PoolClient, "query">,
  includeClosed = false,
) {
  if (mode === "off") return null;
  const { rows } = await (connection ?? db()).query<{
    workspace_id: string;
    clinic_id: string;
    doctor_id: string;
    visit_type_id: string;
    private_slug: string;
    clinic: string;
    doctor: string;
    pilot_open: boolean;
  }>(
    `SELECT p.workspace_id,d.clinic_id,p.doctor_id,p.visit_type_id,p.private_slug,p.clinic,p.display->>'doctor' AS doctor,
       (p.review_fixture OR medbook_pilot_open(p.workspace_id,d.clinic_id,p.doctor_id,p.visit_type_id)) AS pilot_open
     FROM published_directory_offerings p JOIN doctors d ON (d.workspace_id,d.id)=(p.workspace_id,p.doctor_id)
     WHERE p.review_fixture=$1 AND p.clinic_key=$2 AND p.slug=$3`,
    [mode === "review", clinicKey, slug],
  );
  const row = rows[0];
  return row && (includeClosed || row.pilot_open) ? row : null;
}

export async function publishedBookingTarget(
  mode: PublicationMode,
  clinicKey: string,
  slug: string,
  workspace?: string,
) {
  const target = await resolvePublicBooking(mode, clinicKey, slug, undefined, true);
  return (
    target && {
      clinic: target.clinic,
      doctor: target.doctor,
      pilotOpen: target.pilot_open,
      private_slug:
        target.workspace_id === workspace ? target.private_slug : null,
    }
  );
}
