// What app pages tell search engines and agents (agent surface audit 2026-12-14, C3 and E4): web/app/server/seo/noindex-routes.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { KNOWN_ROUTES, SERVED_PAGES, isKnownAppPath, pageRobots, robotsOnPageLoad } from "../web/app/server/seo/noindex-routes.mjs";

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), "utf8");
const NOINDEX_META = '<meta name="robots" content="noindex">';

test("route table: non-content pages say noindex in a header, content pages say nothing, unknown addresses are 404", async () => {
  const publicSlates = new Set(["pub123"]);
  const indexableSlate = async (id) => publicSlates.has(id);
  const indexableDeck = async (id) => id === "deck123";
  const robots = (path) => pageRobots(path, { indexableSlate, indexableDeck });
  for (const path of ["/canvas/abc", "/canvas/abc/n1", "/canvas/new", "/recipes/install/builtin-recipe-slack-concepts", "/profile", "/teach", "/recipes/new", "/courses/new", "/library/mine", "/trash", "/team/settings", "/admin/ai", "/admin/email", "/tips/abc", "/projects/p1", "/oauth/consent", "/device", "/sso/done", "/lti/pick/l1", "/recover", "/team-move/join", "/c/ABC123", "/p/key1", "/classes", "/classes/signed-in", "/education/verify", "/schools/sign-in", "/integrations", "/integrations/slack/installed", "/zoom/panel", "/ai/my%20prompt",
    // search indexing 2026-12-21: pages with no words of their own (they lead elsewhere, or make a new slate), a deck's results
    // and a deck nobody published to everyone
    "/new/presentation", "/new/workshop", "/workshops", "/classroom", "/pro", "/business", "/library/more", "/library/raci-chart/results", "/present/abc", "/present/abc/"]) {
    assert.deepEqual(await robots(path), { status: null, header: "noindex", meta: "" }, path);
  }
  // indexable: the start page, the library and its items, a course run, a public slate, the home page, /courses (its own
  // noindex tag stays: server/library/item-meta.mjs coursesAppHead)
  for (const path of ["/", "/new", "/library", "/library/raci-chart", "/library/raci-chart/", "/library/incident-response/play", "/courses", "/canvas/pub123", "/canvas/pub123?x=1", "/present/deck123", "/present/deck123?step=2", "/plans", "/schools", "/start", "/infographics"]) {
    assert.deepEqual(await robots(path), { status: null, header: null, meta: "" }, path);
  }
  // addresses no client route serves: 404, the page's noindex tag and the header
  for (const path of ["/llms/courses.txt", "/definitely-not-a-page-xyz", "/settings", "/canvas/a/b/c/d", "/courses/some-course", "/library/a/b/c", "/canvasx", "/cx", "/pricing-x"]) {
    assert.deepEqual(await robots(path), { status: 404, header: "noindex", meta: NOINDEX_META }, path);
  }
  // a lookup that fails keeps the slate unlisted, never a crash
  assert.equal((await pageRobots("/canvas/zzz", { indexableSlate: async () => { throw new Error("db down"); } })).header, "noindex");
});

test("every client route answers: KNOWN_ROUTES holds each path in client/main.jsx and imports/ui/SBRoutes.jsx", () => {
  const paths = (source) => [...source.matchAll(/<Route\b[^>]*?\bpath="([^"]+)"/g)].map((m) => m[1]).filter((path) => path !== "*" && path !== "/*");
  const routes = [...paths(read("client/main.jsx")), ...paths(read("imports/ui/SBRoutes.jsx"))];
  assert.ok(routes.length > 60, String(routes.length));
  for (const route of routes) assert.ok(KNOWN_ROUTES.includes(route), `${route}: add it to KNOWN_ROUTES in server/seo/noindex-routes.mjs`);
  for (const route of KNOWN_ROUTES) assert.ok(routes.includes(route), `${route}: no client route has it any more`);
  // each pattern answers its own address, with its parameters filled in
  for (const route of routes) {
    const sample = route.replace(/\/:[A-Za-z]+\?/g, "").replace(/:[A-Za-z]+/g, "x1").replace(/\*$/, "any");
    assert.ok(isKnownAppPath(sample), `${route} as ${sample}`);
  }
  // /plans stays the app's page for the engine's end-to-end specs (marketing-redirects.mjs NOINDEX_CANONICAL)
  assert.deepEqual([...SERVED_PAGES], ["/plans"]);
});

test("the page is sent with the status, header and tag: onPageLoad on the app's page, wired from apiHooks.js", async () => {
  const sink = (path) => {
    const seen = { status: null, headers: {}, head: [] };
    return {
      seen,
      request: { path, url: { query: {} } },
      setStatusCode: (code) => { seen.status = code; },
      setHeader: (key, value) => { seen.headers[key] = value; },
      appendToHead: (html) => { seen.head.push(html); },
    };
  };
  const onPageLoad = robotsOnPageLoad({ indexableSlate: async (id) => id === "pub123" });
  const nope = sink("/nope");
  await onPageLoad(nope);
  assert.deepEqual(nope.seen, { status: 404, headers: { "X-Robots-Tag": "noindex" }, head: [NOINDEX_META] });
  const library = sink("/library");
  await onPageLoad(library);
  assert.deepEqual(library.seen, { status: null, headers: {}, head: [] });
  const install = sink("/recipes/install/builtin-recipe-slack-concepts");
  await onPageLoad(install);
  assert.deepEqual(install.seen, { status: null, headers: { "X-Robots-Tag": "noindex" }, head: [] });
  const shared = sink("/canvas/pub123");
  await onPageLoad(shared);
  assert.deepEqual(shared.seen.headers, {});
  // a sink that throws is logged, never fails the page
  const logged = [];
  await robotsOnPageLoad({ log: (...args) => logged.push(args.join(" ")) })({ request: { path: "/nope" }, setStatusCode: () => { throw new Error("sent"); } });
  assert.match(logged[0], /\[noindex\] sent/);
  // wiring: apiHooks.js imports the Meteor side, which registers the callback with the slate rule
  assert.match(read("server/apiHooks.js"), /^import '\.\/seo\/noindex-meteor'$/m);
  const meteor = read("server/seo/noindex-meteor.js");
  assert.match(meteor, /onPageLoad\(robotsOnPageLoad\(\{ indexableSlate, indexableDeck \}\)\)/);
  // public, never private or unlisted: the share card's own rule (share-image.mjs publicSlate), and named (page-heads.mjs)
  assert.match(meteor, /if \(listedSlate\(slate\)\) return true/);
  assert.match(read("server/seo/page-heads.mjs"), /listedSlate = \(slate\) => publicSlate\(slate\) && /);
  assert.match(meteor, /slatePublicView/);
  assert.doesNotMatch(read("server/startup.js"), /noindex-routes/);
});

test("the courses-read descriptions name slatebox.com/llms/courses.txt, not an address on the app", () => {
  const source = readFileSync(new URL("../web/app/server/actions/courses-read.mjs", import.meta.url), "utf8");
  assert.match(source, /slatebox\.com\/llms\/courses\.txt/);
  assert.doesNotMatch(source.replace(/slatebox\.com\/llms\/courses\.txt/g, ""), /\/llms\/courses\.txt/);
  const generated = readFileSync(new URL("../web/app/server/actions/generated/client.json", import.meta.url), "utf8");
  assert.doesNotMatch(generated.replace(/slatebox\.com\/llms\/courses\.txt/g, ""), /\/llms\/courses\.txt/);
});
