import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const STUB_CSS = "data:text/javascript,css";
const STUB_NAV = "data:text/javascript,nav";

// npm test runs with --conditions=react-server, where react-dom/server throws and react has no client hooks.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return { url: STUB_NAV, shortCircuit: true };
    if (specifier.endsWith(".css")) return { url: STUB_CSS, shortCircuit: true };
    if (/^react(-dom)?(\/|$)/.test(specifier))
      return nextResolve(specifier, { ...context, conditions: context.conditions.filter((name) => name !== "react-server") });
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === STUB_CSS) return { format: "commonjs", shortCircuit: true, source: "" };
    if (url === STUB_NAV)
      return {
        format: "commonjs",
        shortCircuit: true,
        source: `module.exports = { usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({}), redirect() {} };`,
      };
    return nextLoad(url, context);
  },
});

const modules = Promise.all([import("react"), import("react-dom/server"), import("@/components/header-bar")]);

async function header(name: string | null) {
  const [{ createElement }, { renderToStaticMarkup }, { HeaderBar }] = await modules;
  const html = renderToStaticMarkup(createElement(HeaderBar, { name }));
  const menu = /<nav [^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
  return { html, links: [...menu.matchAll(/href="([^"]+)"/g)].map(([, href]) => href) };
}

test("a visitor gets only Home in the menu, and Log in", async () => {
  const { html, links } = await header(null);
  // globals.css hides the menu on a phone by this class, and link.tsx sends a visitor to Log in by it.
  assert.match(html, /^<header class="top public">/);
  assert.deepEqual(links, ["/"]);
  assert.match(html, />Log in</);
});

for (const [who, name] of [["a logged-in person", "Aina Sample"], ["a logged-in person whose name is still being read", ""]])
  test(`${who} gets the whole menu, and Log out`, async () => {
    const { html, links } = await header(name);
    assert.match(html, /^<header class="top">/);
    assert.deepEqual(links, ["/", "/report", "/find", "/my-reports"]);
    assert.match(html, />Log out</);
  });
