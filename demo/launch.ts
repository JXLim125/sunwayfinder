import { spawn } from "node:child_process";
import { forwardPort } from "./forward";
import { ADMIN, PASSWORD, SECURITY, STUDENT } from "./people";
import { envWithoutDotEnv, freePort, onlyThisMac, settingsFor } from "./settings";
import { startStandIn } from "./stand-in";

const NEXT = "node_modules/next/dist/bin/next";
const USUAL = { publicPort: 3000, staffPort: 3001 };
type Ports = typeof USUAL;

export async function pickPorts(usual: Ports = USUAL): Promise<Ports> {
  const publicPort = await freePort(usual.publicPort, new Set([usual.staffPort]));
  const staffPort = await freePort(usual.staffPort, new Set([publicPort]));
  return { publicPort, staffPort };
}

export function portNotes({ publicPort, staffPort }: Ports, usual: Ports = USUAL) {
  const notes: string[] = [];
  if (publicPort !== usual.publicPort) notes.push(`Port ${usual.publicPort} is in use, using port ${publicPort} for the public site.`);
  if (staffPort !== usual.staffPort) notes.push(`Port ${usual.staffPort} is in use, using port ${staffPort} for the staff site.`);
  return notes;
}

export const staffHosts = (port: number) => `localhost:${port},127.0.0.1:${port}`;

/** Takes what the server prints and calls `ready` when it says that it is ready. */
export function whenReady(ready: () => void) {
  let seen = "";
  let done = false;
  return (words: Buffer | string) => {
    if (done) return;
    seen += words;
    done = seen.includes("Ready in");
    // The end of one piece can be the start of the line in the next.
    seen = seen.slice(1 - "Ready in".length);
    if (done) ready();
  };
}

export const readyText = (publicUrl: string, staffUrl: string) =>
  [
    "",
    "SunwayFinder demo is ready (empty lists, no database, nothing is saved).",
    `  Public site: ${publicUrl}`,
    `  Staff site:  ${staffUrl}`,
    "",
    "Log in on the public site:",
    `  Student:  ${STUDENT.login_id}  password: ${PASSWORD}`,
    "",
    "Log in on the staff site:",
    `  Security: ${SECURITY.login_id}    password: ${PASSWORD}`,
    `  Admin:    ${ADMIN.login_id}    password: ${PASSWORD}`,
    "",
    "Press Ctrl-C to stop.",
  ].join("\n");

const nextDev = (port: number) => [NEXT, "dev", "-H", "127.0.0.1", "-p", String(port)];

/** Starts the stand-in, the server and the staff port, and ends this process when the server ends or is stopped. */
export async function runDemo({ usual = USUAL, server: command = nextDev } = {}) {
  const standIn = await startStandIn(0);
  onlyThisMac(standIn.address);
  const standInPort = Number(new URL(standIn.address).port);

  const ports = await pickPorts(usual);
  const { publicPort, staffPort } = ports;
  for (const note of portNotes(ports, usual)) console.log(note);

  const publicUrl = `http://localhost:${publicPort}`;
  const staffUrl = `http://localhost:${staffPort}`;
  const forwarder = await forwardPort(staffPort, publicPort);

  const settings = settingsFor(standInPort, staffHosts(staffPort), {
    publicSiteUrl: publicUrl,
    staffSiteUrl: staffUrl,
  });
  onlyThisMac(settings.NEXT_PUBLIC_SUPABASE_URL);
  onlyThisMac(settings.ANTHROPIC_BASE_URL);

  const { env } = envWithoutDotEnv(settings);
  const server = spawn(process.execPath, command(publicPort), {
    env,
    // On Windows it would open a window of its own, and Ctrl-C reaches it there without this.
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "inherit"],
  });

  const exited = new Promise<void>((done) => server.once("exit", () => done()));
  let stopping = false;

  async function shutdown(code: number) {
    if (stopping) return;
    stopping = true;
    if (server.pid) {
      try {
        process.kill(-server.pid, "SIGTERM");
      } catch {
        server.kill("SIGTERM");
      }
    }
    const force = setTimeout(() => {
      if (!server.pid) return;
      try {
        process.kill(-server.pid, "SIGKILL");
      } catch {
        server.kill("SIGKILL");
      }
    }, 3_000);
    force.unref();
    await Promise.race([exited, new Promise((done) => setTimeout(done, 3_200).unref())]);
    clearTimeout(force);
    await Promise.allSettled([forwarder.close(), standIn.close()]);
    process.exit(code);
  }

  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      void shutdown(0);
    });
  }

  server.on("exit", (code) => {
    if (!stopping) void shutdown(code ?? 1);
  });

  server.stdout.on(
    "data",
    whenReady(async () => {
      // Next.js says so before it sees that another one runs in this folder. Then it stops, and says why.
      const opens = await fetch(publicUrl).then(() => true, () => false);
      if (!opens || stopping) return;
      console.log(readyText(publicUrl, staffUrl));
    }),
  );
}
