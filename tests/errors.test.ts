import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DB_ERROR_MESSAGES, mapDbError } from "@/app/(staff)/staff/errors";
import { isDbRefusal } from "@/components/report-fields/rules";

// The codes are read from the SQL files, so a new `raise exception` without a sentence fails here.

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const files = (dir: string) =>
  readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.(sql|tsx?)$/.test(name))
    .sort()
    .map((name) => join(dir, name));

const sql = files("supabase/migrations").map(read).join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");

/** The body of each function as the last migration leaves it, by "public.name". */
const bodies = new Map<string, string>();
for (const found of sql.matchAll(/(create(?: or replace)?|drop) function\s+((?:public|private)\.\w+)/gi)) {
  const [, verb, name] = found;
  if (verb.toLowerCase() === "drop") bodies.delete(name);
  else bodies.set(name, sql.slice(found.index).split("$$")[1]);
}

// A check constraint with such a name reaches the pages as a code too (`raise exception '%', code`).
const constraintCodes = [...new Set([...sql.matchAll(/constraint (bad_\w+|consent_required)/g)].map(([, code]) => code))];

/** What a function can raise, with the helpers that it calls. */
function raised(name: string, seen = new Set<string>()): string[] {
  const body = bodies.get(name);
  if (!body || seen.has(name)) return [];
  seen.add(name);
  const own = [...body.matchAll(/raise exception '(\w+)'/g)].map(([, code]) => code);
  const helpers = [...body.matchAll(/private\.\w+(?=\()/g)].flatMap(([helper]) => raised(helper, seen));
  return [...new Set([...own, ...helpers])];
}

const calledIn = (dir: string) =>
  new Set(files(dir).flatMap((file) => [...read(file).matchAll(/rpc\("(\w+)"/g)].map(([, name]) => name)));

/** The keys of an object of sentences that a "use server" file keeps to itself. */
function keysOf(file: string, name: string): string[] {
  const object = new RegExp(`const ${name}\\b[^=]*= \\{\\n([\\s\\S]*?)\\n\\};`).exec(read(file));
  assert.ok(object, `${name} is not in ${file}`);
  return [...object[1].matchAll(/^ {2}(\w+):/gm)].map(([, key]) => key);
}

const missing = (name: string, has: (code: string) => boolean) => raised(`public.${name}`).filter((code) => !has(code));
const staffHas = (code: string) => Object.hasOwn(DB_ERROR_MESSAGES, code);
const staffCalls = calledIn("src/app/(staff)");
// Staff send and change reports too, and these have their own sentences in report-fields/rules.ts.
const REPORT_FUNCTIONS = ["create_found_report", "create_lost_report", "edit_report"];

test("the SQL files are read: functions, their codes and the codes of their helpers", () => {
  assert.ok(staffCalls.size > 15);
  assert.ok(raised("public.receive_item").includes("shelf_full"));
  assert.ok(raised("public.receive_item").includes("bad_amount"), "from private.check_amount");
  assert.ok(constraintCodes.includes("bad_colours"));
});

test("each code of a database function that the staff pages call has a sentence for staff", () => {
  const without = [...staffCalls].flatMap((name) => missing(name, staffHas).map((code) => `${name}: ${code}`));
  assert.deepEqual(without, []);
});

test("each input check of a table has a sentence for staff", () => {
  // bad_phone: only a visitor types a phone number (see the visitor test below).
  assert.deepEqual(constraintCodes.filter((code) => code !== "bad_phone" && !staffHas(code)), []);
});

test("each code of sending or changing a report has a sentence on the form", () => {
  for (const name of REPORT_FUNCTIONS) {
    // similar_report opens its own question, bad_kind cannot be sent by the form.
    const without = missing(name, (code) => isDbRefusal(code) || code === "bad_kind");
    assert.deepEqual(without, [], name);
  }
});

test("each code of a member's own request or report has a sentence", () => {
  const myReports = keysOf("src/app/(member)/my-reports/actions.ts", "ERRORS");
  const ask = keysOf("src/app/(public)/items/[ref]/actions.ts", "ERRORS");
  // requireMember() sends everybody without a login away before the call, and change() checks `kind` itself.
  const checkedBefore = ["not_allowed", "bad_kind"];
  for (const name of ["withdraw_report", "hide_report"]) {
    assert.deepEqual(missing(name, (code) => myReports.includes(code) || checkedBefore.includes(code)), [], name);
  }
  assert.deepEqual(missing("ask_for_item", (code) => ask.includes(code)), []);
});

test("each code of a visitor's request has a sentence", () => {
  const visitor = keysOf("src/app/(public)/items/[ref]/actions.ts", "VISITOR_ERRORS");
  assert.deepEqual(missing("ask_for_item_as_visitor", (code) => visitor.includes(code)), []);
});

test("cancelling a request that is over is answered as such", () => {
  const source = read("src/app/(public)/items/[ref]/actions.ts");
  const over = /const isOver = .*/.exec(source)![0];
  for (const name of ["cancel_request", "cancel_visitor_request"]) {
    assert.deepEqual(missing(name, (code) => over.includes(`"${code}"`) || code === "not_allowed"), [], name);
  }
});

test("no database function that the website calls is left out of these checks", () => {
  const checked = new Set([
    ...staffCalls, ...REPORT_FUNCTIONS,
    "withdraw_report", "hide_report", "ask_for_item", "ask_for_item_as_visitor", "cancel_request", "cancel_visitor_request",
    // Read by a page or the server itself. A person never sees a code of these.
    "list_public_items", "count_public_items", "public_item", "my_reports", "my_requests", "my_notices", "read_notices",
    "shortlist_items", "save_ai_photo", "photos_to_check", "consume_ai", "login_check", "login_result",
    // No longer called: History only has a label for its old lines.
    "save_photo_review",
  ]);
  const all = [...bodies.keys()].filter((name) => name.startsWith("public.")).map((name) => name.slice("public.".length));
  const source = files("src").map(read).join("\n");
  const used = all.filter((name) => source.includes(`"${name}"`));
  assert.deepEqual(used.filter((name) => !checked.has(name)), []);
});

test("a code becomes its sentence, and an unknown error never shows the database text", () => {
  assert.equal(mapDbError({ message: "slot_taken" }), DB_ERROR_MESSAGES.slot_taken);
  assert.equal(mapDbError({ code: "42501", message: "permission denied for table items" }), DB_ERROR_MESSAGES.not_allowed);
  assert.equal(mapDbError({ message: 'relation "items" does not exist' }), "Something went wrong. Please try again.");
  assert.equal(mapDbError({ message: "toString" }), "Something went wrong. Please try again.");
});
