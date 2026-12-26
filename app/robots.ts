import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
  const origin = process.env.MEDBOOK_V2_PUBLIC_ORIGIN;
  if (process.env.VERCEL_ENV !== "production" || process.env.MEDBOOK_V2_CRAWLABLE !== "1" || !origin)
    return {rules:{userAgent:"*",disallow:"/"}};
  return {rules:{userAgent:"*",allow:"/",disallow:["/api/","/v2/admin","/v2/patient","/v2/pro",
    "/v2/account","/v2/onboarding","/v2/guest","/v2/book/","/signin","/register","/pro/signup",
    "/forgot-password","/reset-password","/verify-email"]},
    sitemap:new URL("/sitemap.xml",origin).href};
}
