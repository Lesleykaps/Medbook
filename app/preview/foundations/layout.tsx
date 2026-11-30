import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { localPreview } from "@/lib/booking/session";

export default async function PreviewLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (process.env.VERCEL || !localPreview((await headers()).get("host")))
    notFound();
  return children;
}
