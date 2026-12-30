import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { parseEnv } from "node:util";

export const SITE_PORT = 3310;
export const STAND_IN_PORT = 3311;
export const PUBLIC_SITE = `http://localhost:${SITE_PORT}`;
/** The same server: src/lib/site.ts decides by the host. Chrome finds every name under localhost on this computer. */
export const STAFF_SITE = `http://staff.localhost:${SITE_PORT}`;

const DOT_ENV_FILES = [
  ".env",
  ".env.development",
  ".env.production",
  ".env.local",
  ".env.development.local",
  ".env.production.local",
];

/** Made-up settings pointing only to a local stand-in on this computer. */
export function settingsFor(
  standInPort: number,
  staffHosts: string,
  urls?: { publicSiteUrl?: string; staffSiteUrl?: string },
) {
  const standIn = `http://127.0.0.1:${standInPort}`;
  return {
    NEXT_PUBLIC_SUPABASE_URL: standIn,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "made-up-publishable-key",
    SUPABASE_SECRET_KEY: "made-up-secret-key",
    ANTHROPIC_API_KEY: "made-up-ai-key",
    ANTHROPIC_MODEL: "made-up-model",
    // The stand-in does not know the AI, so a call to it fails locally and never reaches the Claude API.
    ANTHROPIC_BASE_URL: `${standIn}/ai`,
    STAFF_HOSTS: staffHosts,
    ...(urls?.publicSiteUrl ? { PUBLIC_SITE_URL: urls.publicSiteUrl } : {}),
    ...(urls?.staffSiteUrl ? { STAFF_SITE_URL: urls.staffSiteUrl } : {}),
  };
}

/** The settings of the site for the browser tests. All made up, and they win over those in .env.local. */
export const SETTINGS = settingsFor(STAND_IN_PORT, new URL(STAFF_SITE).host);

/**
 * Builds an environment where local `.env*` files cannot override `settings`: Next.js skips any key already present in
 * `process.env`, so blanking every key found in `.env*` ensures real secrets and addresses never leak in.
 */
export function envWithoutDotEnv(settings: Record<string, string>, cwd = ".") {
  const own: NodeJS.Dict<string> = {};
  for (const file of DOT_ENV_FILES) {
    const full = join(cwd, file);
    if (existsSync(full)) Object.assign(own, parseEnv(readFileSync(full, "utf8")));
  }
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...Object.fromEntries(Object.keys(own).map((name) => [name, ""])),
    ...settings,
  };
  return { env, own };
}

export function onlyThisMac(address: string) {
  const host = URL.canParse(address) ? new URL(address).hostname : "";
  if (host !== "127.0.0.1" && host !== "localhost")
    throw new Error("The browser tests and the demo run only with an address on this computer (127.0.0.1 or localhost), never with a real database.");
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

/** Returns `preferred` if free and not in `avoid`, otherwise the next free port above it. */
export async function freePort(preferred: number, avoid = new Set<number>()): Promise<number> {
  for (let port = preferred; port < 65_535; port++) {
    if (avoid.has(port)) continue;
    if (!(await portInUse(port))) return port;
  }
  throw new Error(`Could not find a free port starting from ${preferred}.`);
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
