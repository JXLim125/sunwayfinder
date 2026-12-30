import { defineConfig } from "@playwright/test";
import { PUBLIC_SITE } from "./tests/browser/settings";

export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: true,
  forbidOnly: true,
  reporter: "list",
  globalSetup: "./tests/browser/setup.ts",
  use: {
    baseURL: PUBLIC_SITE,
    // The browser finds no other computer.
    launchOptions: { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost"] },
  },
  // Waits for the words of this program itself, and not for an address: something else could answer there.
  webServer: {
    command: "node --import tsx tests/browser/site.mts",
    wait: { stdout: /The site for the browser tests is ready/ },
    stdout: "pipe",
    // Without this Playwright kills the program at once, and the build stays one that `next start` takes.
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    timeout: 180_000,
  },
});
