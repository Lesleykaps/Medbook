import type { MetadataRoute } from "next";
import { directoryMode } from "@/lib/discovery/context";
import { publicOrigin, crawlableSite } from "@/lib/discovery/metadata";

export const dynamic = "force-dynamic";
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = publicOrigin();
  if (!origin || !crawlableSite(await directoryMode()))
    return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      disallow: [
        "/access",
        "/account",
        "/admin",
        "/api/",
        "/appointments",
        "/clinics/workspace/",
        "/*/book$",
        "/doctor/",
        "/doctors",
        "/finance",
        "/for-providers/signup",
        "/patient",
        "/platform",
        "/practice",
        "/preview",
        "/reception",
        "/workspace",
      ],
    },
    sitemap: new URL("/sitemap.xml", origin).href,
  };
}
