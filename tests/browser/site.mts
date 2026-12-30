import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { chromium } from "@playwright/test";
import { filesWith, lockOnExit, onlyThisMac, portInUse, SETTINGS, SITE_PORT, STAND_IN_PORT } from "./settings";

// Builds the site with the made-up settings and starts it. playwright.config.ts runs this program.
const NEXT = "node_modules/next/dist/bin/next";

function stop(why: string): never {
  console.error(why);
  process.exit(1);
}

try {
  onlyThisMac(SETTINGS.NEXT_PUBLIC_SUPABASE_URL);
} catch (cause) {
  stop((cause as Error).message);
}
if (!existsSync(chromium.executablePath()))
  stop("The browser for the tests is not installed yet. Run this one time, then try again: npx playwright install chromium");
for (const port of [SITE_PORT, STAND_IN_PORT])
  if (await portInUse(port))
    stop(`Port ${port} is in use by another program, so the browser tests did not start. Stop that program (lsof -i :${port} shows it), then try again.`);

// Next.js would read these files too. What they name is made up or empty here, and a setting that is there already wins.
const own: NodeJS.Dict<string> = {};
for (const file of [".env", ".env.production", ".env.local", ".env.production.local"])
  if (existsSync(file)) Object.assign(own, parseEnv(readFileSync(file, "utf8")));
const env = { ...process.env, ...Object.fromEntries(Object.keys(own).map((name) => [name, ""])), ...SETTINGS };

// So nobody can use the build with the made-up address by mistake.
const lockBuild = lockOnExit(".next");
if (spawnSync(process.execPath, [NEXT, "build"], { env, stdio: "inherit" }).status !== 0) stop("The build failed.");

if (filesWith(".next", SETTINGS.NEXT_PUBLIC_SUPABASE_URL).length === 0) stop("The build does not hold the made-up address.");
for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "ANTHROPIC_API_KEY"]) {
  const real = own[name] && URL.canParse(own[name]) ? new URL(own[name]).host : own[name];
  const [file] = real ? filesWith(".next", real) : [];
  if (file) stop(`The build holds the real ${name}, in ${file}. The browser tests did not start.`);
}

const server = spawn(process.execPath, [NEXT, "start", "-H", "127.0.0.1", "-p", String(SITE_PORT)], { env, stdio: ["ignore", "pipe", "inherit"] });
server.on("exit", () => stop("The site for the browser tests has stopped."));
process.on("exit", () => server.kill());
server.stdout.on("data", async (words: Buffer) => {
  process.stdout.write(words);
  if (!words.includes("Ready in")) return;
  // Next.js says so a moment too early. This answer comes when it has read the build.
  const { ok, status } = await fetch(`http://127.0.0.1:${SITE_PORT}/privacy`);
  if (!ok) stop(`The site for the browser tests does not work: it answered ${status}.`);
  lockBuild();
  console.log("The site for the browser tests is ready.");
});
// The program that started this one is gone, also when it was killed.
process.stdin.on("end", () => server.kill()).resume();
