import type { PublicationMode } from "./publications";

// Use the configured site identity; a request Host header may contain a deployment alias.
export function publicOrigin(): URL | null {
  const host =
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  const configured =
    process.env.MEDBOOK_PUBLIC_ORIGIN || (host ? "https://" + host : "");
  try {
    const url = new URL(configured);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash
      ? url
      : null;
  } catch {
    return null;
  }
}

export function crawlableSite(mode: PublicationMode) {
  const stage = process.env.VERCEL_ENV;
  return (
    mode !== "review" &&
    process.env.MEDBOOK_DIRECTORY_PUBLICATIONS !== "review" &&
    stage !== "preview" &&
    stage !== "development" &&
    publicOrigin() !== null
  );
}

export function searchable(mode: PublicationMode) {
  return mode === "published" && crawlableSite(mode);
}
