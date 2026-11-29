import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { transaction, closePool } from "../lib/booking/database";
import { provisionClinic } from "../lib/booking/provision";

async function main() {
  const { values } = parseArgs({
    options: {
      roster: { type: "string" },
      origin: { type: "string" },
      reissue: { type: "string", multiple: true },
    },
  });
  if (!values.roster || !values.origin)
    throw new Error(
      "Supply --roster <clinic.json> and --origin <pilot HTTPS origin>.",
    );
  const url = new URL(values.origin);
  if (
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error("Supply an HTTPS origin or a loopback HTTP origin.");
  const roster = JSON.parse(await readFile(values.roster, "utf8"));
  const folder = path.resolve(".medbook", "invitations");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  if (process.platform === "win32") {
    // Node's POSIX mode argument does not set an access control list on Windows.
    const user = execFileSync("whoami", ["/user", "/fo", "csv", "/nh"], {
      encoding: "utf8",
      windowsHide: true,
    });
    const sid = user.match(/S-1-(?:\d+-)+\d+/i)?.[0];
    if (!sid) throw new Error("Could not identify the operator.");
    execFileSync(
      "icacls",
      [
        folder,
        "/inheritance:r",
        "/grant:r",
        "*" + sid + ":(OI)(CI)F",
        "*S-1-5-18:(OI)(CI)F",
        "*S-1-5-32-544:(OI)(CI)F",
      ],
      { windowsHide: true },
    );
  }
  const file = path.join(folder, "clinic-" + randomUUID() + ".md");
  const count = await transaction(async (client) => {
    const invites = await provisionClinic(
      client,
      roster,
      values.reissue?.map((email) => email.trim().toLowerCase()),
    );
    if (invites.length) {
      const entries = invites.map(
        (i) =>
          "## " +
          i.role +
          "\n\n" +
          i.email +
          "\n\n[Activate account](" +
          url.origin +
          "/access/activate#invite=" +
          i.code +
          ")\n",
      );
      await writeFile(
        file,
        "# Private clinic invitations\n\nEach seven-day link belongs to one person. Share each participant’s own link privately.\n\n" +
          entries.join("\n"),
        { flag: "wx", mode: 0o600 },
      );
    }
    return invites.length;
  });
  console.log(
    count
      ? "Clinic ready. Private invitations saved to " + file
      : "Clinic ready. Existing credentials and invitations retained.",
  );
}
main()
  .catch(() => {
    console.error(
      "Pilot provisioning failed. Verify the database, roster, origin and member identities.",
    );
    process.exitCode = 1;
  })
  .finally(closePool);
