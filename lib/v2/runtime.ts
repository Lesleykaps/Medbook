import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Pool, type PoolClient } from "pg";
import { AuthError } from "./auth";

let pool: Pool | undefined;
export function authPool() {
  const url = process.env.MEDBOOK_V2_AUTH_DATABASE_URL;
  if (!url) throw new Error("V2 identity database is not configured");
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new Error("V2 identity database URL is invalid"); }
  if (!["postgresql:", "postgres:"].includes(parsed.protocol) || !parsed.hostname || !parsed.pathname || parsed.pathname === "/")
    throw new Error("V2 identity database URL must name a PostgreSQL database");
  return pool ??= new Pool({ connectionString: url, max: 6 });
}
export async function authTransaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await authPool().connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    // Authentication failures still consume a rate-limit attempt.
    await client.query(error instanceof AuthError ? "COMMIT" : "ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function publicOrigin(requestOrigin: string) {
  const configured = process.env.MEDBOOK_V2_PUBLIC_ORIGIN;
  const value = configured || (process.env.NODE_ENV !== "production" ? requestOrigin : "");
  if (!value) throw new Error("V2 public origin is not configured");
  const url = new URL(value);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))
    throw new Error("V2 public origin must use HTTPS");
  return url.origin;
}

export async function deliverAccountLink(address: string, purpose: "verify_email" | "reset_password", token: string, origin: string, next?: string) {
  const url = new URL(purpose === "verify_email" ? "/verify-email" : "/reset-password", publicOrigin(origin));
  url.searchParams.set("token", token);
  if (next) url.searchParams.set("next", next);
  const subject = purpose === "verify_email" ? "Verify your MedBook email" : "Reset your MedBook password";
  const text = `${subject}. This link expires in 30 minutes. If you did not request it, you can ignore this message.\n\n${url.href}`;
  if (process.env.MEDBOOK_V2_EMAIL_MODE === "preview" && process.env.NODE_ENV !== "production") {
    const directory = path.resolve(".medbook/v2-mail");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, `${randomUUID()}.txt`), `To: ${address}\nSubject: ${subject}\n\n${text}`, { flag: "wx", mode: 0o600 });
    return;
  }
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MEDBOOK_V2_EMAIL_FROM;
  if (!key || !from) throw new Error("V2 email delivery is not configured");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [address], subject, text }),
  });
  if (!response.ok) throw new Error(`V2 email provider returned ${response.status}`);
}

export async function deliverGuestBookingLink(address: string, token: string, origin: string) {
  const url = new URL("/v2/guest/access", publicOrigin(origin));
  url.searchParams.set("token", token);
  const subject = "Manage your MedBook booking";
  const message = `Use this single-use link to access your booking. It expires in 30 minutes. If you did not request it, ignore this message.\n\n${url.href}`;
  if (process.env.MEDBOOK_V2_EMAIL_MODE === "preview" && process.env.NODE_ENV !== "production") {
    const directory = path.resolve(".medbook/v2-mail");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, `${randomUUID()}.txt`), `To: ${address}\nSubject: ${subject}\n\n${message}`, { flag: "wx", mode: 0o600 });
    return;
  }
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MEDBOOK_V2_EMAIL_FROM;
  if (!key || !from) throw new Error("V2 email delivery is not configured");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [address], subject, text: message }),
  });
  if (!response.ok) throw new Error(`V2 email provider returned ${response.status}`);
}
