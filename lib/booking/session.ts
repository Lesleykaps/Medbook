import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { actorFor } from "./store";
import { roleHome, type Actor, type Role } from "./types";

export const cookieName = "medbook_session";
export function loopbackHost(host: string | null) {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host ?? "");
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
      /^\/(?:doctors(?:\/[a-z0-9-]+)?|appointments)?$/.test(url.pathname)
    )
      return url.pathname + url.search;
  } catch {
    /* Use the homepage for a malformed link. */
  }
  return "/";
}
export async function sessionActor() {
  const token = (await cookies()).get(cookieName)?.value;
  const actor = await actorFor(token);
  if (actor?.demo && !localPreview((await headers()).get("host"))) return null;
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
