import path from "node:path";
import { realpath } from "node:fs/promises";
import { db } from "../lib/booking/database";

export function reviewFolderMatches(folder: string) {
  if (process.env.MEDBOOK_FIXTURE_SETUP === "discovery-review")
    return folder === path.resolve(".medbook/design-review");
  return (
    process.env.MEDBOOK_FIXTURE_SETUP === "clinic-session" &&
    path.dirname(folder) === path.resolve(".medbook/clinic-sessions") &&
    /^\d{4}-\d{2}-\d{2}$/.test(path.basename(folder))
  );
}

// Both review launchers own embedded databases. A forwarded loopback URL must
// never point a fictional roster at a different database.
export async function assertReviewDatabase(folder: string) {
  if (
    !reviewFolderMatches(folder) ||
    process.env.MEDBOOK_LOCAL_PREVIEW !== "1" ||
    new URL(process.env.DATABASE_URL || "about:blank").hostname !== "127.0.0.1"
  )
    throw new Error("Use the local MedBook rehearsal launcher.");
  const { rows } = await db().query<{ data_directory: string }>(
    "SHOW data_directory",
  );
  if (
    (await realpath(rows[0].data_directory)) !==
    (await realpath(path.join(folder, "postgres")))
  )
    throw new Error("The rehearsal folder and database do not match.");
}
