import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import { loginInPlaceOf, loginReason } from "@/app/login/login-reason";
import { safeNext } from "@/lib/supabase/area";

// A page that is missing here shows its top to a visitor before Log in: add it to loginInPlaceOf() and loginReason().
test("a visitor's press on a link to each member page opens Log in, with the reason and the way back", () => {
  const pages = readdirSync("src/app/(member)", { recursive: true, encoding: "utf8" })
    .filter((file) => /(^|\/)page\.tsx$/.test(file))
    .map((file) => `/${file.replace(/\/page\.tsx$/, "").replace("[ref]", "L-1")}`);
  assert.ok(pages.length >= 3);
  for (const page of [...pages, "/report?kind=lost"]) {
    const login = loginInPlaceOf(page);
    assert.ok(login, page);
    const next = safeNext("member", new URL(login, "http://here").searchParams.get("next"));
    assert.equal(next, page);
    assert.ok(loginReason(next), page);
  }
});

test("a visitor's press on a public page opens that page", () => {
  for (const page of ["/", "/?q=find", "/privacy", "/items/F-1", "/login", "/reports"]) assert.equal(loginInPlaceOf(page), null, page);
});
