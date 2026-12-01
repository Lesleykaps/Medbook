import type { Metadata } from "next";
import { cache } from "react";
import { headers } from "next/headers";
import { checkRole, localPreview, sessionActor } from "../booking/session";
import { directoryFor } from "../booking/store";
import { publicationMode, publishedProfiles } from "./publications";
import { publicOrigin, crawlableSite, searchable } from "./metadata";

export async function directoryMode() {
  return publicationMode(localPreview((await headers()).get("host")));
}

export const publicListings = cache(async (clinic?: string, slug?: string) => {
  const mode = await directoryMode();
  return { mode, profiles: await publishedProfiles(mode, clinic, slug) };
});

export async function discoveryMetadata(
  title: string,
  description: string,
  canonical: string,
  index: boolean,
): Promise<Metadata> {
  const mode = await directoryMode();
  return {
    title,
    description,
    ...(index && (canonical === "/" ? crawlableSite(mode) : searchable(mode))
      ? {
          alternates: { canonical: new URL(canonical, publicOrigin()!).href },
          robots: { index: true, follow: true },
        }
      : { robots: { index: false } }),
  };
}

export const discoveryAudience = cache(async (alwaysPublic: boolean) => {
  const actor = await sessionActor();
  if (actor) checkRole(actor, "patient");
  if (actor && !alwaysPublic)
    return { actor, scope: "workspace" as const, review: actor.demo };
  return { actor, scope: "public" as const, review: (await directoryMode()) === "review" };
});

export const discoveryContext = cache(async (alwaysPublic = false) => {
  const audience = await discoveryAudience(alwaysPublic);
  const profiles = audience.actor && audience.scope === "workspace"
    ? await directoryFor(audience.actor)
    : (await publicListings()).profiles;
  return { ...audience, profiles };
});
