import { sessionActor } from "@/lib/booking/session";
import { BookingError } from "@/lib/booking/operations";
import { dailyExport, csvField, exportColumns } from "@/lib/practice/diary";
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
const denied = (status: number) =>
  new Response("Diary export unavailable.", {
    status,
    headers: privateHeaders,
  });
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export async function POST(req: Request) {
  const actor = await sessionActor();
  if (!actor) return denied(401);
  if (actor.demo || actor.role === "patient") return denied(403);
  const origin = req.headers.get("origin");
  let same = false;
  try {
    if (origin) {
      const u = new URL(origin);
      const requestURL = new URL(req.url);
      same =
        u.protocol === requestURL.protocol &&
        (u.host === requestURL.host || u.host === req.headers.get("host"));
    }
  } catch {}
  if (!same) return denied(403);
  const f = await req.formData();
  const format = f.get("format");
  if (format !== "print" && format !== "csv") return denied(400);
  try {
    const data = await dailyExport(
      actor,
      {
        branch: String(f.get("branch") ?? ""),
        doctor: String(f.get("doctor") ?? ""),
        date: String(f.get("date") ?? ""),
      },
      format,
    );
    if (format === "csv")
      return new Response(
        [exportColumns, ...data.rows]
          .map((row) => row.map(csvField).join(","))
          .join("\r\n") + "\r\n",
        {
          headers: {
            ...privateHeaders,
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition":
              'attachment; filename="medbook-diary-' + data.day + '.csv"',
          },
        },
      );
    const title = escape(data.branch) + " · " + escape(data.day);
    return new Response(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Daily diary | MedBook Pro</title><style>body{font:16px system-ui;color:#102b33;margin:2rem auto;max-width:62rem;padding:0 1rem}table{border-collapse:collapse;width:100%}td,th{padding:.65rem;text-align:left;border-bottom:1px solid #aebcbd}button{padding:.8rem 1rem} @media print{button{display:none}}</style><main><p>MedBook Pro</p><h1>Daily appointment diary</h1><p>' +
        title +
        ' · Harare time</p><button onclick="window.print()">Print diary</button><table><thead><tr>' +
        exportColumns
          .map((s) => '<th scope="col">' + escape(s) + "</th>")
          .join("") +
        "</tr></thead><tbody>" +
        data.rows
          .map(
            (row) =>
              "<tr>" +
              row.map((s) => "<td>" + escape(s) + "</td>").join("") +
              "</tr>",
          )
          .join("") +
        "</tbody></table><p>" +
        data.rows.length +
        " appointments</p></main></html>",
      {
        headers: {
          ...privateHeaders,
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy":
            "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
        },
      },
    );
  } catch (e) {
    if (e instanceof BookingError) return denied(403);
    throw e;
  }
}
