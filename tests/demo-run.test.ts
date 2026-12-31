import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { pickPorts, portNotes, readyText, staffHosts, whenReady } from "../demo/launch";
import { ADMIN, PASSWORD, SECURITY, STUDENT } from "../demo/people";
import { portInUse } from "../demo/settings";

/** Takes a port that the system picks, and gives it back when the test ends. */
async function takenPort(t: TestContext) {
  const server = createServer();
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  t.after(() => new Promise((closed) => server.close(closed)));
  return (server.address() as AddressInfo).port;
}

async function freePorts() {
  const servers = [createServer(), createServer()];
  await Promise.all(servers.map((server) => new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready))));
  const [publicPort, staffPort] = servers.map((server) => (server.address() as AddressInfo).port);
  await Promise.all(servers.map((server) => new Promise((closed) => server.close(closed))));
  return { publicPort, staffPort };
}

test("a taken public port does not move the public site to the usual port of the staff site", async (t) => {
  const taken = await takenPort(t);
  const ports = await pickPorts({ publicPort: taken, staffPort: taken + 1 });
  assert.notEqual(ports.publicPort, taken);
  assert.notEqual(ports.publicPort, taken + 1);
});

test("the port notes name only the ports that were taken", () => {
  assert.deepEqual(portNotes({ publicPort: 3000, staffPort: 3001 }), []);
  assert.deepEqual(portNotes({ publicPort: 3002, staffPort: 3001 }), ["Port 3000 is in use, using port 3002 for the public site."]);
  assert.deepEqual(portNotes({ publicPort: 3000, staffPort: 3002 }), ["Port 3001 is in use, using port 3002 for the staff site."]);
});

test("both addresses of this computer on the staff port are the staff site", () => {
  assert.deepEqual(staffHosts(3001).split(","), ["localhost:3001", "127.0.0.1:3001"]);
});

test("ready is called once, also when the line comes in two pieces or twice", () => {
  let calls = 0;
  const take = whenReady(() => calls++);
  take(Buffer.from("starting\n"));
  assert.equal(calls, 0);
  take(Buffer.from("Ready"));
  take(Buffer.from(" in 1s\n"));
  assert.equal(calls, 1);
  take(Buffer.from("Ready in 1s\n"));
  assert.equal(calls, 1);
});

test("the ready text has both addresses, and the password beside each of the three logins", () => {
  const text = readyText("http://localhost:3002", "http://localhost:3001");
  for (const address of ["http://localhost:3002", "http://localhost:3001"]) assert.ok(text.includes(address), address);
  for (const { login_id: id } of [STUDENT, SECURITY, ADMIN])
    assert.ok(text.split("\n").some((line) => line.includes(id) && line.includes(`password: ${PASSWORD}`)), id);
});

/** The demo as a program of its own, with the server of tests/demo-server.mts. */
function startDemo(t: TestContext, args: number[]) {
  const demo = spawn(process.execPath, ["--import", "tsx", "tests/demo-server.mts", ...args.map(String)], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  const printed = { out: "", err: "" };
  demo.stdout.on("data", (words) => (printed.out += words));
  demo.stderr.on("data", (words) => (printed.err += words));
  const ended = new Promise<number | null>((done) => demo.on("close", done));
  // SIGTERM, so that the demo stops its own server too.
  t.after(() => void demo.kill("SIGTERM"));
  return { demo, printed, ended };
}

test("the demo says once that it is ready, and Ctrl-C ends it with 0 and frees its ports", { timeout: 20_000 }, async (t) => {
  const { publicPort, staffPort } = await freePorts();
  const { demo, printed, ended } = startDemo(t, [publicPort, staffPort]);
  await new Promise<void>((ready, failed) => {
    demo.stdout.on("data", () => printed.out.includes("Press Ctrl-C to stop.") && ready());
    void ended.then((code) => failed(new Error(`The demo ended with ${code}: ${printed.err}`)));
  });
  // Time for the later lines of the server, which must not print the message again.
  await new Promise((done) => setTimeout(done, 500));
  const standInPort = Number(/stand-in http:\/\/127\.0\.0\.1:(\d+)/.exec(printed.err)![1]);
  demo.kill("SIGINT");
  assert.equal(await ended, 0);
  assert.equal(printed.out.split("demo is ready").length - 1, 1);
  for (const port of [publicPort, staffPort, standInPort]) assert.equal(await portInUse(port), false, `port ${port}`);
});

test("the demo ends with the code of a server that fails, and never says that it is ready", { timeout: 20_000 }, async (t) => {
  const { publicPort, staffPort } = await freePorts();
  const { printed, ended } = startDemo(t, [publicPort, staffPort, 3]);
  assert.equal(await ended, 3);
  assert.doesNotMatch(printed.out, /demo is ready/);
  for (const port of [publicPort, staffPort]) assert.equal(await portInUse(port), false, `port ${port}`);
});
