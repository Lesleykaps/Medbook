import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { actorFor } from "./store";
import { roleHome, type Actor, type Role } from "./types";

export const cookieName = "medbook_session";
export function loopbackHost(host: string | null) {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host ?? "");
}
export function accessOrigin(host: string | null, origin: string | null) {
  if (!host || !origin) return null;
  try {
    const url = new URL(origin);
    if (url.host === host && (url.protocol === "https:" || (url.protocol === "http:" && loopbackHost(host)))) return url;
  } catch {}
  return null;
}
export function sessionCookieOptions(origin: URL) {
  return { path: "/", httpOnly: true, sameSite: "lax" as const, secure: origin.protocol === "https:", maxAge: 14 * 86400 };
}
export function localPreview(host: string | null) {
  return process.env.MEDBOOK_LOCAL_PREVIEW === "1" && loopbackHost(host);
}
export function patientDestination(value: string | null) {
  if (!value) return "/";
  try {
    const origin = "http://medbook.local";
    const url = new URL(value, origin);
    if (
      url.origin === origin &&
      /^\/(?:doctors(?:\/[a-z0-9-]+(?:\/book)?)?|clinics(?:\/[a-z0-9-]+(?:\/[a-z0-9-]+(?:\/book)?)?)?|find-care|specialties|patient|account(?:\/(?:privacy|verify|support|channels))?|appointments(?:\/MB-[A-Z0-9]{1,32}(?:\/(?:reschedule|calendar))?)?)?$/.test(
        url.pathname,
      )
    )
      return url.pathname + url.search;
  } catch {
    /* Use the homepage for a malformed link. */
  }
  return "/";
}
const practiceFilters: Record<string, readonly string[]> = {
  "/access/security": [],
  "/practice/onboarding": [],
  "/practice/pilot": [],
  "/practice/onboarding/preview": [],
  "/practice/billing": ["page"],
  "/finance/subscriptions": ["page"],
  "/practice/calendar": ["branch", "date", "view", "doctor"],
  "/practice/settings": ["branch"],
  "/practice/verification": ["case"],
  "/practice/support": [],
  "/practice/staff": [],
};
export function practiceDestination(
  value: string | null,
  filters?: Record<string, string | undefined>,
) {
  if (!value) return null;
  try {
    const u = new URL(value, "http://medbook.local");
    const keys = practiceFilters[u.pathname] ?? (/^\/practice\/billing\/invoices\/INV-\d{1,19}(?:\/receipt)?$/.test(u.pathname) ? [] : undefined);
    if (u.origin === "http://medbook.local" && keys) {
      const saved = new URLSearchParams();
      for (const key of keys) {
        const entry = filters ? filters[key] : u.searchParams.get(key);
        if (typeof entry === "string" && entry.length > 0 && entry.length <= 128)
          saved.set(key, entry);
      }
      return u.pathname + (saved.size ? "?" + saved.toString() : "");
    }
  } catch {}
  return null;
}
export async function requirePractice(
  path = "/practice/calendar",
  manager = false,
  filters?: Record<string, string | undefined>,
) {
  const actor = await sessionActor();
  if (!actor)
    redirect(
      "/access?next=" +
        encodeURIComponent(practiceDestination(path, filters) ?? "/practice/calendar"),
    );
  if (
    actor.role === "patient" ||
    actor.demo ||
    (manager && actor.role !== "admin")
  )
    redirect(roleHome[actor.role]);
  return actor;
}
export function receptionDestination(value: string | null) {
  return value &&
    /^\/reception(?:\/(?:new|messages|visits\/MB-[A-Z0-9]{1,32}))?$/.test(value)
    ? value
    : null;
}
export async function requireReception(path = "/reception") {
  const actor = await sessionActor();
  if (!actor)
    redirect(
      "/access?next=" +
        encodeURIComponent(receptionDestination(path) ?? "/reception"),
    );
  if (actor.role !== "receptionist") redirect(roleHome[actor.role]);
  return actor;
}
export async function sessionActor() {
  const token = (await cookies()).get(cookieName)?.value;
  const actor = await actorFor(token);
  if (actor?.demo && !localPreview((await headers()).get("host"))) return null;
  return actor;
}
export async function requirePatientPage(returnTo: string) {
  const actor = await sessionActor();
  if (!actor)
    redirect(
      "/access?next=" + encodeURIComponent(patientDestination(returnTo)),
    );
  checkRole(actor, "patient", returnTo);
  return actor;
}

export async function currentActor(returnTo = "/") {
  const actor = await sessionActor();
  if (!actor) {
    const local = localPreview((await headers()).get("host"));
    redirect(
      (local ? "/preview/start" : "/access") +
        "?next=" +
        encodeURIComponent(patientDestination(returnTo)),
    );
  }
  return actor;
}
export function checkRole(actor: Actor, role: Role, returnTo = "/") {
  if (!actor.demo && actor.role !== role) redirect(roleHome[actor.role]);
  if (actor.role !== role)
    redirect(
      "/workspace?view=" + role + "&next=" + encodeURIComponent(returnTo),
    );
}
export async function requireRole(role: Role, returnTo = "/") {
  const actor = await currentActor(returnTo);
  checkRole(actor, role, returnTo);
  return actor;
}
export async function requireDemoStaff(role: "admin" | "doctor") {
  const actor = await requireRole(role);
  if (!actor.demo) redirect(roleHome[actor.role]);
}
export async function goHome() {
  const actor = await currentActor();
  redirect(roleHome[actor.role]);
}
