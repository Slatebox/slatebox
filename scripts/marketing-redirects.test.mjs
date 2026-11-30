// Marketing addresses on the app's host (server/seo/marketing-redirects.mjs): Search Console reported
// app.slatebox.com/plans as a soft 404 (the app's page, 200, saying "This page isn't here"). On Cloud each one is a
// 301 to slatebox.com; on a self-hosted server nothing changes; paths the app serves are never redirected.
import assert from "node:assert/strict";
import express from "express";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MARKETING_REDIRECTS, NOINDEX_CANONICAL, marketingCanonical, marketingCanonicalHead, marketingOrigin, marketingRedirect, mountMarketingRedirects } from "../web/app/server/seo/marketing-redirects.mjs";

const CLOUD = { public: { env: "production" } };

async function server(t, settings) {
  const app = express();
  mountMarketingRedirects(app, { settings: () => settings });
  // Stands in for the app's own page, which Meteor serves after these routes.
  app.use((_req, res) => res.type("html").send("<!doctype html><p>app</p>"));
  const listening = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => listening.once("listening", resolve));
  t.after(() => new Promise((resolve) => listening.close(resolve)));
  return `http://127.0.0.1:${listening.address().port}`;
}

test("/pricing is a 301 to https://slatebox.com/plans/, with or without a trailing slash, query kept", async (t) => {
  const base = await server(t, CLOUD);
  for (const path of ["/pricing", "/pricing/"]) {
    const response = await fetch(base + path, { redirect: "manual" });
    assert.equal(response.status, 301, path);
    assert.equal(response.headers.get("location"), "https://slatebox.com/plans/");
  }
  const withQuery = await fetch(base + "/pricing?ref=app&probe=1", { redirect: "manual" });
  assert.equal(withQuery.headers.get("location"), "https://slatebox.com/plans/?ref=app&probe=1");
  const head = await fetch(base + "/about", { method: "HEAD", redirect: "manual" });
  assert.equal(head.status, 301);
  assert.equal(head.headers.get("location"), "https://slatebox.com/about/");
});

// 2026-11-30, train 24: the engine's app e2e specs open /plans as a plain app page (Meteor loads, no slate), so the
// 301 broke them. /plans stays the app's page, marked noindex with slatebox.com/plans/ as its canonical.
test("/plans is the app's page (200), noindex, canonical https://slatebox.com/plans/", async (t) => {
  assert.equal(MARKETING_REDIRECTS["/plans"], undefined);
  const base = await server(t, CLOUD);
  for (const path of ["/plans", "/plans/", "/plans?probe=1"]) {
    const response = await fetch(base + path, { redirect: "manual" });
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /<p>app/);
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
    assert.equal(response.headers.get("link"), '<https://slatebox.com/plans/>; rel="canonical"');
  }
  assert.equal(marketingCanonicalHead("/plans", CLOUD), '<meta name="robots" content="noindex"><link rel="canonical" href="https://slatebox.com/plans/">');
  const other = await fetch(base + "/integrations");
  assert.equal(other.headers.get("x-robots-tag"), null);
  const startup = readFileSync(new URL("../web/app/server/startup.js", import.meta.url), "utf8");
  assert.match(startup, /marketingCanonicalHead\(pathname, Meteor\.settings\)/);
});

test("self-hosted: /plans is the app's page with no marketing canonical", async (t) => {
  const settings = { public: { env: "selfhost" } };
  assert.equal(marketingCanonical("/plans", settings), null);
  assert.equal(marketingCanonicalHead("/plans", settings), "");
  const base = await server(t, settings);
  const response = await fetch(base + "/plans");
  assert.equal(response.headers.get("x-robots-tag"), null);
  assert.deepEqual(Object.keys(NOINDEX_CANONICAL), ["/plans"]);
});

test("every listed path lands on an https address, blog and docs on their own hosts", () => {
  for (const path of Object.keys(MARKETING_REDIRECTS)) {
    const location = marketingRedirect(path, "", CLOUD);
    assert.match(location, /^https:\/\/(slatebox\.com|blog\.slatebox\.com|docs\.slatebox\.com)\//, path);
  }
  assert.equal(marketingRedirect("/blog", "", CLOUD), "https://blog.slatebox.com/");
  assert.equal(marketingRedirect("/use-cases/", "", CLOUD), "https://slatebox.com/recipes/");
});

test("paths the app serves are never redirected", async (t) => {
  const routes = readFileSync(new URL("../web/app/imports/ui/SBRoutes.jsx", import.meta.url), "utf8")
    + readFileSync(new URL("../web/app/client/main.jsx", import.meta.url), "utf8");
  // Each route's fixed part: /recipes/install/:key -> /recipes/install, /canvas/:id? -> /canvas.
  const served = [...routes.matchAll(/path="(\/[^"]*)"/g)].map(([, path]) => path.replace(/\/:.*$/, "") || "/");
  assert.ok(served.includes("/integrations") && served.includes("/library"), "found the app's routes");
  for (const path of served) assert.equal(MARKETING_REDIRECTS[path], undefined, path + " is an app page");
  const base = await server(t, CLOUD);
  for (const path of ["/", "/integrations", "/library", "/workshops", "/pro", "/signup", "/recipes/new", "/recipes/install/x", "/plansx", "/plans/more", "/canvas/abc"]) {
    const response = await fetch(base + path, { redirect: "manual" });
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /<p>app/);
  }
});

test("only GET and HEAD are redirected", async (t) => {
  const base = await server(t, CLOUD);
  const response = await fetch(base + "/pricing", { method: "POST", redirect: "manual" });
  assert.equal(response.status, 200);
});

test("a self-hosted server has no marketing site: nothing is redirected", async (t) => {
  const settings = { public: { env: "selfhost", marketingOrigin: "https://slatebox.com" } };
  assert.equal(marketingOrigin(settings), null);
  const base = await server(t, settings);
  const response = await fetch(base + "/pricing", { redirect: "manual" });
  assert.equal(response.status, 200);
});

test("settings.public.marketingOrigin is used when it is https; anything else is refused", () => {
  assert.equal(marketingRedirect("/pricing", "", { public: { marketingOrigin: "https://example.test/x" } }), "https://example.test/plans/");
  assert.equal(marketingRedirect("/pricing", "", { public: { marketingOrigin: "http://example.test" } }), null);
  assert.equal(marketingRedirect("/pricing", "", { public: { marketingOrigin: "javascript:alert(1)" } }), null);
});

test("apiHooks mounts it ahead of the app's page", () => {
  const hooks = readFileSync(new URL("../web/app/server/apiHooks.js", import.meta.url), "utf8");
  assert.match(hooks, /mountMarketingRedirects\(app, \{ settings: \(\) => Meteor\.settings \}\)/);
});

test("any other unknown address: the not-found page says noindex while it shows", () => {
  const page = readFileSync(new URL("../web/app/imports/ui/pages/NotFound.jsx", import.meta.url), "utf8");
  assert.match(page, /meta\.name = 'robots'\s+meta\.content = 'noindex'/);
  assert.match(page, /return \(\) => meta\.remove\(\)/);
  assert.match(page, /export default function NotFound\(\) \{\s+useNoindex\(\)/);
});
