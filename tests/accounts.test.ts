import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ACCOUNTS, createAccounts } from "../supabase/create-accounts";

interface FakeState {
  existing: string[];
  createdUsers: { email: string; password: string }[];
  insertedProfiles: { id: string; login_id: string; full_name: string; role: string }[];
}

function fakeAdmin(existing: string[]) {
  const state: FakeState = { existing, createdUsers: [], insertedProfiles: [] };
  const admin = {
    from(table: string) {
      assert.equal(table, "profiles");
      return {
        select: async () => ({ data: state.existing.map((login_id) => ({ login_id })), error: null }),
        insert: async (row: { id: string; login_id: string; full_name: string; role: string }) => {
          state.insertedProfiles.push(row);
          return { error: null };
        },
      };
    },
    auth: {
      admin: {
        createUser: async ({ email, password }: { email: string; password: string }) => {
          state.createdUsers.push({ email, password });
          return { data: { user: { id: `user-${state.createdUsers.length}` } }, error: null };
        },
        deleteUser: async () => ({ error: null }),
      },
    },
  };
  return { admin: admin as unknown as Parameters<typeof createAccounts>[0], state };
}

test("sample accounts use made-up student and lecturer IDs", () => {
  const ids = ACCOUNTS.map((account) => account.loginId);
  assert.deepEqual(ids, ["00000001", "00000002", "00000003", "00000004", "00000005", "S00001", "SEC001", "ADM001"]);
});

test("createAccounts stops and changes nothing when the database has other accounts", async () => {
  const folder = mkdtempSync(join(tmpdir(), "accounts-"));
  const file = join(folder, "accounts.local.md");
  try {
    const { admin, state } = fakeAdmin(["98765432", "SEC001"]);
    await assert.rejects(() => createAccounts(admin, file), /other accounts.*98765432/i);
    assert.deepEqual(state.createdUsers, []);
    assert.deepEqual(state.insertedProfiles, []);
    assert.equal(existsSync(file), false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("createAccounts creates missing sample accounts and skips existing ones", async () => {
  const folder = mkdtempSync(join(tmpdir(), "accounts-"));
  const file = join(folder, "accounts.local.md");
  try {
    const { admin, state } = fakeAdmin(["00000001"]);
    await createAccounts(admin, file);
    assert.equal(state.createdUsers.length, ACCOUNTS.length - 1);
    assert.equal(state.insertedProfiles.length, ACCOUNTS.length - 1);
    assert.equal(statSync(file).mode & 0o777, 0o600);
    const text = readFileSync(file, "utf8");
    assert.match(text, /`00000002`/);
    assert.doesNotMatch(text, /`00000001`/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("createAccounts throws and makes nothing when the accounts cannot be read", async () => {
  const folder = mkdtempSync(join(tmpdir(), "accounts-"));
  const file = join(folder, "accounts.local.md");
  try {
    const { admin, state } = fakeAdmin([]);
    const unreadable = { ...admin, from: () => ({ select: async () => ({ data: null, error: { message: "no answer" } }) }) };
    await assert.rejects(() => createAccounts(unreadable as unknown as typeof admin, file), /Could not read the accounts: no answer/);
    assert.deepEqual(state.createdUsers, []);
    assert.equal(existsSync(file), false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
