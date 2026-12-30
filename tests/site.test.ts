import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { kindOf, siteUrl } from "@/lib/site";
import { areaOf, loginPath, safeNext } from "@/lib/supabase/area";
import { NOT_FOUND_PATH, proxy } from "@/proxy";

const env = process.env as Record<string, string | undefined>;
const DATABASE = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3311",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "made-up-publishable-key",
  SUPABASE_SECRET_KEY: "made-up-secret-key",
};
beforeEach(() => {
  delete env.STAFF_HOSTS;
  delete env.STAFF_SITE_URL;
  delete env.PUBLIC_SITE_URL;
  delete env.NODE_ENV;
  Object.assign(env, DATABASE);
});

test("a host in STAFF_HOSTS is the staff site, with any capitals and spaces in the setting", () => {
  env.STAFF_HOSTS = " Desk.example.test , other.example.test";
  assert.equal(kindOf("desk.example.test"), "staff");
  assert.equal(kindOf("DESK.example.test"), "staff");
  assert.equal(kindOf("other.example.test"), "staff");
});

test("every other host is the public site", () => {
  env.STAFF_HOSTS = "desk.example.test";
  for (const host of ["example.test", "desk.example.test.evil.test", "evildesk.example.test", "desk.example.test:8080", "localhost:3001", "", null]) {
    assert.equal(kindOf(host), "public", String(host));
  }
});

test("without STAFF_HOSTS a hosted site has no staff site", () => {
  env.NODE_ENV = "production";
  for (const host of ["localhost:3001", "desk.example.test", "", null]) assert.equal(kindOf(host), "public", String(host));
  env.STAFF_HOSTS = " , ";
  assert.equal(kindOf(""), "public");
});

test("in development the staff site is port 3001 only", () => {
  env.NODE_ENV = "development";
  assert.equal(kindOf("localhost:3001"), "staff");
  assert.equal(kindOf("localhost:3000"), "public");
});

test("the link to the other site is a web address or nothing", () => {
  env.STAFF_SITE_URL = "https://desk.example.test/some/page";
  assert.equal(siteUrl("STAFF_SITE_URL"), "https://desk.example.test");
  for (const wrong of ["", "desk.example.test", "javascript:alert(1)", "ftp://desk.example.test"]) {
    env.STAFF_SITE_URL = wrong;
    assert.equal(siteUrl("STAFF_SITE_URL"), null, wrong);
  }
});

test("only the staff pages and the staff login belong to the staff area", () => {
  for (const path of ["/staff", "/staff/items/1", "/staff?q=a", "/login/staff"]) assert.equal(areaOf(path), "staff", path);
  for (const path of ["/", "/staffroom", "/login", "/items/staff", "/my-reports"]) assert.equal(areaOf(path), "member", path);
});

test("a page of the other site is not found: staff pages on the public site, public pages on the staff site", async () => {
  env.STAFF_HOSTS = "desk.example.test";
  for (const [host, path] of [["example.test", "/staff/items"], ["example.test", "/login/staff"], ["desk.example.test", "/find"]]) {
    const response = await proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }), {} as never);
    const rewrite = response.headers.get("x-middleware-rewrite");
    assert.equal(rewrite, `https://${host}${NOT_FOUND_PATH}`, `${host}${path}`);
  }
});

test("after login a page of this site and this area opens, with its query", () => {
  assert.equal(safeNext("member", "/my-reports?asked=F-1"), "/my-reports?asked=F-1");
  assert.equal(safeNext("staff", "/staff/items?page=2"), "/staff/items?page=2");
  assert.equal(loginPath("member", "/my-reports?asked=F-1"), "/login?next=%2Fmy-reports%3Fasked%3DF-1");
  assert.equal(loginPath("staff"), "/login/staff");
});

test("a link after login cannot lead to another website", () => {
  const wrong = [
    "https://evil.example", "//evil.example", "/\\evil.example", "\\\\evil.example", "/.//evil.example",
    "/a/..//evil.example", "/\t/evil.example", "/\n/evil.example", "/%2e//evil.example", "javascript:alert(1)",
    "evil.example", "", null, undefined, ["/staff"],
  ];
  for (const area of ["member", "staff"] as const) {
    for (const wanted of wrong) assert.equal(safeNext(area, wanted), null, `${area} ${String(wanted)}`);
  }
});

test("a link after login never leads into the other area, or to login, logout or the API", () => {
  assert.equal(safeNext("member", "/staff/items"), null);
  assert.equal(safeNext("member", "/find/../staff"), null);
  assert.equal(safeNext("staff", "/my-reports"), null);
  for (const path of ["/login", "/logout", "/api/photo/1"]) assert.equal(safeNext("member", path), null, path);
  assert.equal(safeNext("staff", "/login/staff"), null);
});

test("without database settings, every address of both sites answers 503 with one clear page", async () => {
  env.STAFF_HOSTS = "desk.example.test";
  for (const name of Object.keys(DATABASE)) delete env[name];
  for (const host of ["example.test", "desk.example.test"])
    for (const path of ["/", "/login", "/report", "/items/F-1", "/staff", "/login/staff", "/robots.txt"]) {
      const request = new NextRequest(`https://${host}${path}`, { headers: { host, cookie: "other=1" } });
      const response = await proxy(request, {} as never);
      assert.equal(response.status, 503, `${host}${path}`);
      assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
      assert.equal(response.headers.get("cache-control"), "no-store");
      const html = await response.text();
      for (const words of [/This copy has no database settings/, /npm run demo/, /README/]) assert.match(html, words);
    }
});

for (const name of Object.keys(DATABASE))
  test(`without ${name} alone, or with an empty one, the site answers 503 too`, async () => {
    for (const value of [undefined, "", " "]) {
      if (value === undefined) delete env[name];
      else env[name] = value;
      const response = await proxy(new NextRequest("https://example.test/", { headers: { host: "example.test" } }), {} as never);
      assert.equal(response.status, 503);
    }
  });

test("with its database settings, a page opens and the staff site goes to the staff pages", async () => {
  env.STAFF_HOSTS = "desk.example.test";
  const open = (host: string) => proxy(new NextRequest(`https://${host}/`, { headers: { host } }), {} as never);
  assert.equal((await open("example.test")).status, 200);
  assert.equal((await open("desk.example.test")).headers.get("location"), "https://desk.example.test/staff");
});
