import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { filesWith, onlyThisMac, portInUse } from "../demo/settings";
import { startStandIn } from "../demo/stand-in";

test("the browser tests refuse every address that is not this computer", () => {
  for (const address of ["http://127.0.0.1:3311", "http://localhost:3311"]) assert.doesNotThrow(() => onlyThisMac(address));
  for (const address of ["https://example.supabase.co", "http://127.0.0.1.example.test", "http://localhost@example.test", "http://192.168.0.2:3311", ""])
    assert.throws(() => onlyThisMac(address), /The browser tests and the demo run only with an address on this computer/, address);
});

for (const host of ["127.0.0.1", "::1"])
  test(`a port that another program holds on ${host} is in use`, async () => {
    const other = createServer();
    await new Promise<void>((ready) => other.listen(0, host, ready));
    const { port } = other.address() as AddressInfo;
    assert.equal(await portInUse(port), true);
    await new Promise((closed) => other.close(closed));
    assert.equal(await portInUse(port), false);
  });

test("a build that holds a real value is found, by the name of the file", () => {
  const folder = mkdtempSync(join(tmpdir(), "build-"));
  try {
    writeFileSync(join(folder, "clean.js"), "http://127.0.0.1:3311");
    writeFileSync(join(folder, "bad.js"), 'const url = "https://real.example.test/auth"');
    assert.deepEqual(filesWith(folder, "real.example.test"), [join(folder, "bad.js")]);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("a run that is stopped during the build leaves no build that `next start` takes", async () => {
  const folder = mkdtempSync(join(tmpdir(), "build-"));
  writeFileSync(join(folder, "BUILD_ID"), "made-up");
  const script = `
    import { spawnSync } from "node:child_process";
    import { lockOnExit } from "./demo/settings.ts";
    lockOnExit(${JSON.stringify(folder)});
    spawnSync(process.execPath, ["-e", "console.log('building'); setTimeout(() => {}, 10_000)"], { stdio: "inherit" });`;
  const run = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { detached: true, stdio: ["ignore", "pipe", "inherit"] });
  try {
    run.stdout.once("data", () => process.kill(-run.pid!, "SIGTERM"));
    await once(run, "exit");
    assert.equal(existsSync(join(folder, "BUILD_ID")), false);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("the stand-in answers a request that it does not know with an error, and remembers it", async () => {
  const standIn = await startStandIn(0);
  try {
    const known = await fetch(`${standIn.address}/rest/v1/rpc/count_public_items`, { method: "POST", body: "{}" });
    assert.equal(known.status, 200);
    assert.deepEqual([...standIn.unknown], []);
    const answer = await fetch(`${standIn.address}/rest/v1/rpc/delete_items?reason=x`, { method: "POST", body: "{}" });
    assert.equal(answer.status, 501);
    assert.deepEqual([...standIn.unknown], ["POST /rest/v1/rpc/delete_items?reason=x"]);
  } finally {
    await standIn.close();
  }
});
