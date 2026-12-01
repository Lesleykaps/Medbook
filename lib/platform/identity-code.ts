// Operator convenience for an isolated local rehearsal. The setup file is git-ignored.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { currentTotp } from "./identity-factors";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@example\.test$/.test(email))
    throw new Error(
      "Enter a fictional operator email from the local rehearsal account file.",
    );
  const file = path.resolve(".medbook/design-review/platform-accounts.json");
  const fixture = JSON.parse(await readFile(file, "utf8")) as {
    accounts: { email: string; totpSecret: string }[];
  };
  const account = fixture.accounts.find((a) => a.email === email);
  if (!account)
    throw new Error("Choose an operator in the local rehearsal account file.");
  process.stdout.write(currentTotp(account.totpSecret) + "\n");
}
main().catch((error: Error) => {
  process.stderr.write(
    "code" in error
      ? "Open the project with its local operator fixture first.\n"
      : error.message + "\n",
  );
  process.exitCode = 1;
});
