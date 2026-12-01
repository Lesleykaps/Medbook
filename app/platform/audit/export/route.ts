import { auditRows } from "@/lib/platform/registers";
import { optionalOperator, challengePath } from "@/lib/platform/auth";
import { privateHeaders, localOrigin } from "@/lib/platform/http";
import { PlatformAccessError } from "@/lib/platform/identity";
import { BookingError } from "@/lib/booking/operations";
export const dynamic = "force-dynamic";
function quoted(value: string | null) {
  let s = value ?? "";
  if (/^[\s]*[=+@\-]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export async function POST(req: Request) {
  if (!localOrigin(req))
    return new Response("Access denied.", {
      status: 403,
      headers: privateHeaders,
    });
  const op = await optionalOperator();
  if (!op)
    return new Response("Sign in to MedBook Admin.", {
      status: 401,
      headers: privateHeaders,
    });
  const f = await req.formData(),
    val = (k: string) => String(f.get(k) ?? "").trim();
  try {
    const data = await auditRows(
      op,
      val("workspace"),
      val("outcome"),
      val("q"),
      1,
      true,
    );
    const records = [
      [
        "Audit reference",
        "Time (UTC)",
        "Operator",
        "Action",
        "Target",
        "Outcome",
        "Reason",
      ],
      ...data.rows.map((r) => [
        r.id,
        r.occurred_at.toISOString(),
        r.actor,
        r.action,
        r.target,
        r.outcome,
        r.reason,
      ]),
    ];
    return new Response(
      records.map((r) => r.map(quoted).join(",")).join("\r\n") + "\r\n",
      {
        headers: {
          ...privateHeaders,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="medbook-audit.csv"',
          "X-MedBook-Audit": data.auditId!,
        },
      },
    );
  } catch (e) {
    if (e instanceof PlatformAccessError && e.code === "mfa")
      return new Response(null, {
        status: 303,
        headers: {
          ...privateHeaders,
          Location: challengePath("/platform/audit", true),
        },
      });
    if (e instanceof PlatformAccessError || e instanceof BookingError)
      return new Response("Audit export unavailable.", {
        status: 403,
        headers: privateHeaders,
      });
    throw e;
  }
}
