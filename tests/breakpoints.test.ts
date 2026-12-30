import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const FRACTIONAL_BREAKPOINT =
  /(?:(?:max|min)-(?:width|height)\s*:|(?:max|min)-\[)\s*\d+\.\d+px\b|\(\s*(?:width|height)\s*[<>]=?\s*\d+\.\d+px\b/;
const RANGE_QUERY = /\(\s*(?:width|height)\s*[<>]=?\s*\d+(?:\.\d+)?(?:px|em|rem)\s*\)/;

function linesInSrc(files: RegExp, pattern: RegExp) {
  const hits: string[] = [];
  for (const file of readdirSync("src", { recursive: true, encoding: "utf8" })) {
    if (!files.test(file)) continue;
    const lines = readFileSync(`src/${file}`, "utf8").split("\n");
    lines.forEach((line, index) => {
      if (pattern.test(line)) hits.push(`src/${file}:${index + 1}`);
    });
  }
  return hits;
}

test("breakpoints in src never end in a fraction of a pixel", () => {
  const hits = linesInSrc(/\.(css|ts|tsx)$/, FRACTIONAL_BREAKPOINT);
  assert.deepEqual(
    hits,
    [],
    `Found fractional-pixel breakpoints; in CSS use (width<700px), in Tailwind max-[700px]:\n${hits.join("\n")}`,
  );
});

test("media queries in scripts are not in the range form", () => {
  const hits = linesInSrc(/\.(ts|tsx)$/, RANGE_QUERY);
  assert.deepEqual(
    hits,
    [],
    `Found range-form media queries; in scripts use not (min-width:700px):\n${hits.join("\n")}`,
  );
});
