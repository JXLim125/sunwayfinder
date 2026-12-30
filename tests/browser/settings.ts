import { readdirSync, readFileSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";

export const SITE_PORT = 3310;
export const STAND_IN_PORT = 3311;
export const PUBLIC_SITE = `http://localhost:${SITE_PORT}`;
/** The same server: src/lib/site.ts decides by the host. Chrome finds every name under localhost on this computer. */
export const STAFF_SITE = `http://staff.localhost:${SITE_PORT}`;

const STAND_IN = `http://127.0.0.1:${STAND_IN_PORT}`;

/** The settings of the site for the browser tests. All made up, and they win over those in .env.local. */
export const SETTINGS = {
  NEXT_PUBLIC_SUPABASE_URL: STAND_IN,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "made-up-publishable-key",
  SUPABASE_SECRET_KEY: "made-up-secret-key",
  ANTHROPIC_API_KEY: "made-up-ai-key",
  ANTHROPIC_MODEL: "made-up-model",
  // The stand-in does not know the AI, so a call to it fails the run.
  ANTHROPIC_BASE_URL: `${STAND_IN}/ai`,
  STAFF_HOSTS: new URL(STAFF_SITE).host,
};

export function onlyThisMac(address: string) {
  const host = URL.canParse(address) ? new URL(address).hostname : "";
  if (host !== "127.0.0.1" && host !== "localhost")
    throw new Error("The browser tests run only with an address on this computer (127.0.0.1 or localhost), never with a real database.");
}

/** Asks both kinds of address: a server on one of them does not stop another program from taking the other. */
export async function portInUse(port: number): Promise<boolean> {
  const answers = ["127.0.0.1", "::1"].map(
    (host) =>
      new Promise<boolean>((done) => {
        const line = connect(port, host, () => {
          line.destroy();
          done(true);
        }).on("error", () => done(false));
      }),
  );
  return (await Promise.all(answers)).includes(true);
}

/** `next start` refuses a build without BUILD_ID. It goes when this program ends or is stopped. */
export function lockOnExit(folder: string) {
  const lock = () => rmSync(join(folder, "BUILD_ID"), { force: true });
  process.on("exit", lock);
  // A signal without a handler ends the program without "exit".
  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(signal, () => process.exit(1));
  return lock;
}

/** The files of a build that hold this text. Not those of `npm run dev` and of older builds, which `next start` never reads. */
export const filesWith = (folder: string, text: string): string[] =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => join(file.parentPath, file.name))
    .filter((path) => !path.startsWith(join(folder, "cache/")) && !path.startsWith(join(folder, "dev/")))
    .filter((path) => readFileSync(path).includes(text));
