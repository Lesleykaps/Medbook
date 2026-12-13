import type { MetadataRoute } from "next";
import { publicPractitioners } from "@/lib/v2/marketplace";

export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (process.env.VERCEL_ENV !== "production" || process.env.MEDBOOK_V2_CRAWLABLE !== "1" ||
    !process.env.MEDBOOK_V2_PUBLIC_ORIGIN) return [];
  const origin = new URL(process.env.MEDBOOK_V2_PUBLIC_ORIGIN);
  if (origin.protocol !== "https:") return [];
  const paths = ["/","/v2/marketplace","/pricing","/privacy","/terms","/contact","/verification"];
  const practitioners = await publicPractitioners();
  for (const item of practitioners) paths.push(`/v2/practitioners/${item.slug}`);
  return paths.map(path=>({url:new URL(path,origin).href}));
}
