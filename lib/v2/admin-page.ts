import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ZodError } from "zod";
import type { PoolClient } from "pg";
import { authTransaction } from "./runtime";
import { requireAdmin, VerificationError } from "./verification";
import { PlatformError } from "./platform-admin";

type Permission = "verification" | "finance" | "support" | "security" | "operations" | null;
export async function adminPage<T>(permission: Permission, read: (c: PoolClient, token: string) => Promise<T>) {
  const token = (await cookies()).get("medbook_v2_session")?.value;
  if (!token) redirect("/signin");
  try { return await authTransaction(async c => { await requireAdmin(c,token,permission); return read(c,token); }); }
  catch (error) {
    if (error instanceof VerificationError) redirect(error.code==="mfa" ? "/v2/admin/challenge" : "/v2/account");
    if (error instanceof PlatformError || error instanceof ZodError) notFound();
    throw error;
  }
}
