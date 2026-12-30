import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer as createNetServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loginEmail } from "@/app/login/login-id";
import { forwardPort } from "../demo/forward";
import { ADMIN, PASSWORD, SECURITY, STUDENT } from "../demo/people";
import { envWithoutDotEnv, freePort, onlyThisMac, settingsFor } from "../demo/settings";
import { startStandIn } from "../demo/stand-in";

test("empty demo stand-in returns empty lists and accepts all three logins", async () => {
  const standIn = await startStandIn(0);
  const { SUPABASE_SECRET_KEY } = settingsFor(1, "localhost:3001");
  try {
    const list = await fetch(`${standIn.address}/rest/v1/rpc/list_public_items`, { method: "POST", body: "{}" });
    assert.equal(list.status, 200);
    assert.deepEqual(await list.json(), []);

    const count = await fetch(`${standIn.address}/rest/v1/rpc/count_public_items`, { method: "POST", body: "{}" });
    assert.equal(count.status, 200);
    assert.equal(await count.json(), 0);

    const staffHeaders = { apikey: SUPABASE_SECRET_KEY };
    const numbers = await fetch(`${standIn.address}/rest/v1/rpc/staff_numbers`, { method: "POST", headers: staffHeaders, body: "{}" });
    assert.equal(numbers.status, 200);
    assert.deepEqual(await numbers.json(), [{ received_this_month: 0, returned_this_month: 0 }]);

    for (const table of ["items", "lost_reports", "activity_log"]) {
      const res = await fetch(`${standIn.address}/rest/v1/${table}`, { headers: staffHeaders });
      assert.equal(res.status, 200, table);
      assert.deepEqual(await res.json(), [], table);
    }

    for (const person of [STUDENT, SECURITY, ADMIN]) {
      const login = await fetch(`${standIn.address}/auth/v1/token?grant_type=password`, {
        method: "POST",
        body: JSON.stringify({ email: loginEmail(person.login_id), password: PASSWORD }),
      });
      assert.equal(login.status, 200, person.login_id);
      const session = (await login.json()) as { access_token: string; user: { id: string } };
      assert.equal(session.user.id, person.id);

      if (person.role === "member") {
        const reports = await fetch(`${standIn.address}/rest/v1/rpc/my_reports`, {
          method: "POST",
          headers: { authorization: `Bearer ${session.access_token}` },
          body: "{}",
        });
        assert.equal(reports.status, 200);
        assert.deepEqual(await reports.json(), []);
      }
    }

    const badLogin = await fetch(`${standIn.address}/auth/v1/token?grant_type=password`, {
      method: "POST",
      body: JSON.stringify({ email: loginEmail(STUDENT.login_id), password: "wrong" }),
    });
    assert.equal(badLogin.status, 400);

    const write = await fetch(`${standIn.address}/rest/v1/rpc/create_lost_report`, { method: "POST", body: "{}" });
    assert.equal(write.status, 501);
  } finally {
    await standIn.close();
  }
});

test("the empty demo has the free slots and boxes that the database setup makes", async () => {
  const standIn = await startStandIn(0);
  try {
    const headers = { apikey: settingsFor(1, "").SUPABASE_SECRET_KEY };
    const answer = await fetch(`${standIn.address}/rest/v1/locations?active=eq.true`, { headers });
    const places = (await answer.json()) as { id: number; kind: string; label: string }[];
    const labels = (kind: string) => places.filter((place) => place.kind === kind).map(({ label }) => label);
    assert.equal(new Set(places.map(({ id }) => id)).size, 45);
    assert.equal(labels("shelf").length, 40);
    assert.deepEqual([labels("shelf")[0], labels("shelf").at(-1)], ["A-01", "D-10"]);
    assert.deepEqual(labels("box"), ["Box 1", "Box 2", "Box 3", "Box 4", "Box 5"]);
  } finally {
    await standIn.close();
  }
});

test("demo settings ignore .env.local and stay on this computer", () => {
  const folder = mkdtempSync(join(tmpdir(), "demo-env-"));
  try {
    writeFileSync(
      join(folder, ".env.local"),
      [
        "NEXT_PUBLIC_SUPABASE_URL=https://real.supabase.co",
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=real-pub-key",
        "SUPABASE_SECRET_KEY=real-secret-key",
        "ANTHROPIC_API_KEY=sk-ant-real",
        "EXTRA_SECRET=should-be-cleared",
      ].join("\n"),
    );
    const settings = settingsFor(4321, "localhost:3001", {
      publicSiteUrl: "http://localhost:3000",
      staffSiteUrl: "http://localhost:3001",
    });
    const { env } = envWithoutDotEnv(settings, folder);
    assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:4321");
    assert.equal(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, settings.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    assert.equal(env.SUPABASE_SECRET_KEY, settings.SUPABASE_SECRET_KEY);
    assert.equal(env.ANTHROPIC_API_KEY, settings.ANTHROPIC_API_KEY);
    assert.equal(env.ANTHROPIC_BASE_URL, "http://127.0.0.1:4321/ai");
    assert.equal(env.EXTRA_SECRET, "");
    assert.doesNotThrow(() => onlyThisMac(env.NEXT_PUBLIC_SUPABASE_URL!));
    assert.doesNotThrow(() => onlyThisMac(env.ANTHROPIC_BASE_URL!));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("freePort picks the preferred port when free and another port when taken", async () => {
  const taken = createNetServer();
  await new Promise<void>((ready) => taken.listen(0, "127.0.0.1", ready));
  const { port } = taken.address() as AddressInfo;
  try {
    const fallback = await freePort(port);
    assert.notEqual(fallback, port);

    const skipped = await freePort(fallback, new Set([fallback]));
    assert.notEqual(skipped, fallback);
    assert.notEqual(skipped, port);
  } finally {
    await new Promise((closed) => taken.close(closed));
  }
  assert.equal(await freePort(port), port);
});

test("forwardPort forwards requests while keeping the staff Host header", async () => {
  const target = createHttpServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ host: req.headers.host, path: req.url }));
  });
  await new Promise<void>((ready) => target.listen(0, "127.0.0.1", ready));
  const targetPort = (target.address() as AddressInfo).port;
  const staffPort = await freePort(targetPort + 1, new Set([targetPort]));
  const forwarder = await forwardPort(staffPort, targetPort);
  try {
    const res = await fetch(`http://localhost:${staffPort}/staff`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { host: `localhost:${staffPort}`, path: "/staff" });
  } finally {
    await forwarder.close();
    await new Promise((closed) => target.close(closed));
  }
});
