// Makes the sample accounts. Safe to run again: an account that exists is left as it is.
// npm run accounts
import { randomInt } from "node:crypto";
import { appendFileSync, chmodSync, readFileSync } from "node:fs";
import { loginEmail } from "../src/app/login/login-id";
import { adminClient } from "../src/lib/supabase/admin";
import type { Role } from "../src/lib/types";

export const ACCOUNTS: { loginId: string; fullName: string; role: Role }[] = [
  { loginId: "00000001", fullName: "Student 00000001", role: "member" },
  { loginId: "00000002", fullName: "Aina Sample", role: "member" },
  { loginId: "00000003", fullName: "Wei Jie Sample", role: "member" },
  { loginId: "00000004", fullName: "Priya Sample", role: "member" },
  { loginId: "00000005", fullName: "Daniel Sample", role: "member" },
  { loginId: "S00001", fullName: "Dr Farah Sample", role: "member" },
  { loginId: "SEC001", fullName: "Kumar Sample", role: "security" },
  { loginId: "ADM001", fullName: "Grace Sample", role: "admin" },
];

// Without letters and digits that look alike, because people type these.
const CHARACTERS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newPassword = () => Array.from({ length: 16 }, () => CHARACTERS[randomInt(CHARACTERS.length)]).join("");

export async function createAccounts(admin: ReturnType<typeof adminClient>, file: string) {
  const { data: existing, error: readError } = await admin.from("profiles").select("login_id");
  if (readError) throw new Error(`Could not read the accounts: ${readError.message}`);

  const known = new Set(ACCOUNTS.map((account) => account.loginId));
  const other = existing.map((row) => row.login_id).filter((id) => !known.has(id));
  if (other.length > 0) {
    throw new Error(`Stopped: this database already has other accounts (${other.join(", ")}). Nothing was changed.`);
  }

  // Owner-only before the first password goes in, also when the file was there already.
  appendFileSync(file, "", { mode: 0o600 });
  chmodSync(file, 0o600);

  for (const { loginId, fullName, role } of ACCOUNTS) {
    if (existing.some((row) => row.login_id === loginId)) {
      const saved = readFileSync(file, "utf8").includes(`\`${loginId}\``);
      console.log(`${loginId}: exists${saved ? "" : `, but its password is not in ${file}`}`);
      continue;
    }

    const password = newPassword();
    const { data, error } = await admin.auth.admin.createUser({ email: loginEmail(loginId), password, email_confirm: true });
    if (error?.code === "email_exists") {
      // Perhaps a stranger signed up with this address. Never give that login a profile.
      throw new Error(`${loginId}: the login service has this address but there is no profile. Delete that user in the Supabase dashboard, then run again.`);
    }
    if (error) throw new Error(`${loginId}: ${error.message}`);

    try {
      const { error: insertError } = await admin
        .from("profiles")
        .insert({ id: data.user.id, login_id: loginId, full_name: fullName, role });
      if (insertError) throw new Error(insertError.message);
      appendFileSync(file, `- \`${loginId}\` ${fullName} (${role}): \`${password}\`\n`);
    } catch (cause) {
      const { error: undoError } = await admin.auth.admin.deleteUser(data.user.id);
      throw new Error(`${loginId}: not made${undoError ? ", and its login could not be removed" : ""}`, { cause });
    }
    console.log(`${loginId}: made`);
  }
}

if (process.argv[1]?.endsWith("create-accounts.ts")) {
  createAccounts(adminClient(), "accounts.local.md").catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
