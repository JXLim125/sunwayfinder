import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-warning-comments": [
        "error",
        { terms: ["todo", "fixme", "hack", "shortcut", "workaround"], location: "anywhere" },
      ],
    },
  },
  // Every folder that starts with a dot, such as .next, and what the build makes.
  globalIgnores([".*/**", "out/**", "build/**", "next-env.d.ts"]),
]);
