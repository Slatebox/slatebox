// show_slate and its MCP Apps view (server/mcp/slate-view.mjs, slate-viewer-html.mjs): the
// tool lists its view the standard way and ChatGPT's; the view resource carries a CSP that
// reaches this server only; a call mints a read-only token for one slate that the model never
// sees; GET /mcp/view refreshes with it and checks the read every time; and the token lapses,
// dies with its connection, and is kept only as a hash.
import assert from "node:assert/strict";
import express from "express";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema, GetPromptRequestSchema, ListPromptsRequestSchema, ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { mountMcp } from "../web/app/server/mcp/endpoint.mjs";
import {
  APPS, MCP_APP_MIME, VIEWER_URI, VIEW_META_KEY, VIEW_PATH, VIEW_TOKEN_TTL_MS, createSlateViews, createViewHandler,
  hashViewToken, safeColor, slateViewModel, viewParentActive, viewerMeta,
} from "../web/app/server/mcp/slate-view.mjs";
import { drawnSlate } from "../web/app/server/actions/slate-view.mjs";
import { SLATE_VIEWER_HTML } from "../web/app/server/mcp/slate-viewer-html.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { makeExecWorld, memoryCollection } from "./exec-test-world.mjs";

const sdk = {
  Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema,
  GetPromptRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema,
};
const ORIGIN = "https://app.slatebox.test";

// ---- the picture ------------------------------------------------------------------------

test("the picture keeps each note's box, words, shape and colors, and nothing a color could smuggle", () => {
  const slate = {
    options: { name: "Plan", containerStyle: { backgroundColor: "#f0f0f0" }, secret: "x" },
    nodes: [
      { options: { id: "a", text: "Start", xPos: 10, yPos: 20, width: 100, height: 50, vectorPath: "diamond", backgroundColor: "url(https://evil.test/x)",
        borderColor: "#123", fontColor: "rgb(1, 2, 3)", fontSize: 18, fontWeight: "bold", textXAlign: "left", rotate: { rotationAngle: 15 },
        image: "https://pictures.test/private.png", link: "https://link.test" },
        relationships: { associations: [{ id: "a-b", parentId: "a", childId: "b", lineColor: "javascript:alert(1)", label: "yes", showChildArrow: true }] } },
      { options: { id: "b", text: "x".repeat(5000), xPos: 300, yPos: 20, width: 100, height: 50, shape: "M0 0 L10 10 Z", fontFamily: "Inter</style>" },
        relationships: { associations: [{ id: "a-b", parentId: "a", childId: "b" }, { parentId: "b", childId: "gone" }] } },
      { options: { id: "a", text: "duplicate" } },
      { options: { text: "no id" } },
    ],
  };
  const picture = slateViewModel(slate);
  assert.equal(picture.name, "Plan");
  assert.equal(picture.background, "#f0f0f0");
  assert.equal(picture.nodes.length, 2);
  const [a, b] = picture.nodes;
  assert.deepEqual({ x: a.x, y: a.y, w: a.w, h: a.h, shape: a.shape, rotate: a.rotate, bold: a.bold, alignX: a.alignX }, { x: 10, y: 20, w: 100, h: 50, shape: "diamond", rotate: 15, bold: true, alignX: "left" });
  assert.equal(a.fill, null, "url(...) is not a color");
  assert.equal(a.stroke, "#123");
  assert.equal(a.color, "rgb(1, 2, 3)");
  assert.equal(a.picture, true);
  assert.equal(b.shape, "custom");
  assert.equal(b.fontFamily, null);
  assert.equal(b.text.length, 600);
  assert.equal(picture.lines.length, 1, "one line, once; a line to a missing note is left out");
  assert.deepEqual({ from: picture.lines[0].from, to: picture.lines[0].to, label: picture.lines[0].label, color: picture.lines[0].color, arrowEnd: picture.lines[0].arrowEnd },
    { from: "a", to: "b", label: "yes", color: null, arrowEnd: true });
  const text = JSON.stringify(picture);
  for (const leak of ["pictures.test", "link.test", "evil.test", "secret", "javascript"]) assert.equal(text.includes(leak), false, leak);
});

test("a line's pinned ends and curviness come through as numbers from 0 to 1, and nothing else", () => {
  const slate = {
    options: {},
    nodes: [
      { options: { id: "a", xPos: 0, yPos: 0, width: 100, height: 50 }, relationships: { associations: [
        { id: "a-b", parentId: "a", childId: "b", sourceAnchor: { x: 1, y: 0.5 }, targetAnchor: { x: -3, y: "0.5", z: "url(x)" }, lineCurviness: 0.4 },
        { id: "a-c", parentId: "a", childId: "c", sourceAnchor: "right", targetAnchor: { x: "javascript:1", y: 0 } },
      ] } },
      { options: { id: "b", xPos: 300, yPos: 0, width: 100, height: 50 } },
      { options: { id: "c", xPos: 0, yPos: 300, width: 100, height: 50 } },
    ],
  };
  const [ab, ac] = slateViewModel(slate).lines;
  assert.deepEqual([ab.fromAnchor, ab.toAnchor, ab.curviness], [{ x: 1, y: 0.5 }, { x: 0, y: 0.5 }, 0.4]);
  assert.deepEqual([ac.fromAnchor, ac.toAnchor, ac.curviness], [null, null, null]);
});

test("outside apps' pages are sent the sizes, outlines and dashes they were built for", () => {
  const pen = "M0,0" + " L1.25,1.75".repeat(1000);
  const [plain, large, ink, dashed] = slateViewModel({ options: {}, nodes: [{}, { fontSize: 400 }, { shape: "custom", vectorPath: pen, backgroundColor: "#ff0000" }, { borderStyle: "-" }]
    .map((extra, i) => ({ options: { id: "n" + i, xPos: 0, yPos: 0, width: 100, height: 50, ...extra } })) }).nodes;
  assert.deepEqual([plain.fontSize, large.fontSize, ink.path, ink.fill, dashed.dash], [16, 300, null, "#ff0000", null]);
});

test("a note's own outline comes through as plain SVG path data only", () => {
  const note = (id, extra) => ({ options: { id, xPos: 0, yPos: 0, width: 100, height: 50, ...extra } });
  const picture = slateViewModel({ options: {}, nodes: [
    note("hex", { vectorPath: "M25 0L75 0L100 43.3L75 86.6L25 86.6L0 43.3Z" }),
    note("arc", { shape: "custom", vectorPath: "m0,50 a50,50 0 1 1 100,50 z" }),
    note("named", { vectorPath: "diamond" }),
    note("script", { vectorPath: "M0 0 L10 10 Z\"/><script>alert(1)</script>" }),
    note("url", { vectorPath: "M0 0 url(https://evil.test/x)" }),
    note("long", { vectorPath: "M0 0" + " L1 1".repeat(3000) }),
  ] });
  const paths = Object.fromEntries(picture.nodes.map((n) => [n.id, n.path]));
  assert.deepEqual(paths, { hex: "M25 0L75 0L100 43.3L75 86.6L25 86.6L0 43.3Z", arc: "m0,50 a50,50 0 1 1 100,50 z", named: null, script: null, url: null, long: null });
  assert.ok(picture.nodes.filter((n) => n.id !== "named").every((n) => n.shape === "custom"));
});

test("colors: hex, rgb()/hsl() and color words only", () => {
  for (const ok of ["#fff", "#A1B2C3", "#a1b2c3d4", "rgb(1,2,3)", "rgba(1, 2, 3, 0.5)", "hsl(120 50% 50%)", "Tomato", "transparent"])
    assert.ok(safeColor(ok), ok);
  for (const bad of ["url(#x)", "red;fill:url(x)", "expression(alert(1))", "#12", "rgb(1,2,3) url(x)", "", null, 7, "a".repeat(40)])
    assert.equal(safeColor(bad), null, String(bad));
});

test("a workshop is drawn as the canvas draws it: its lanes and cards as notes", () => {
  const world = makeExecWorld();
  try {
    const picture = slateViewModel(drawnSlate(world.slate("workshop")));
    assert.ok(picture.nodes.length > 0);
    assert.equal(slateViewModel(world.slate("workshop")).nodes.length, 0, "the saved row alone has no notes");
  } finally { world.close(); }
});

// ---- view tokens --------------------------------------------------------------------------

test("a view token is read-only for one slate and one account, kept as a hash, and lapses in 15 minutes", async () => {
  let clock = 1_000_000;
  const collection = memoryCollection();
  const indexes = [];
  collection.createIndex = async (...args) => { indexes.push(args); };
  const revoked = new Set();
  const views = createSlateViews({ collection, now: () => clock, parentActive: async (tokenId) => !revoked.has(tokenId) });
  const { token, expiresAt } = await views.mint({ userId: "owner", tokenId: "tok-1", slateId: "slate-1", shareId: "demo" });
  assert.match(token, /^sbv_[A-Za-z0-9_-]{32}$/);
  assert.equal(expiresAt, clock + VIEW_TOKEN_TTL_MS);
  assert.deepEqual(indexes, [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]]);
  const [row] = [...collection.docs.values()];
  assert.equal(row._id, hashViewToken(token));
  assert.equal(JSON.stringify(row).includes(token), false, "the token itself is never stored");
  assert.ok(row.expiresAt instanceof Date, "a Date, for the TTL index");
  assert.deepEqual(await views.resolve(token), { userId: "owner", tokenId: "tok-1", slateId: "slate-1", shareId: "demo", expiresAt });
  assert.equal(await views.resolve(token.slice(0, -1) + (token.endsWith("A") ? "B" : "A")), null);
  assert.equal(await views.resolve("sbx_" + token.slice(4)), null);
  assert.equal(await views.resolve(undefined), null);
  revoked.add("tok-1");
  assert.equal(await views.resolve(token), null, "revoking the connection ends its views");
  revoked.clear();
  clock = expiresAt;
  assert.equal(await views.resolve(token), null, "lapsed");
  const second = await views.mint({ userId: "owner", tokenId: "tok-1", slateId: "slate-1", shareId: "demo" });
  assert.notEqual(second.token, token, "a fresh token per call");
});

test("a view stops when its personal token or OAuth connection is revoked, or its account is turned off or loses its single sign-on", async () => {
  const world = makeExecWorld();
  try {
    const parentActive = viewParentActive({ apiTokens: world.tokens, users: world.users });
    const views = createSlateViews({ collection: memoryCollection(), parentActive });
    const show = async (tokenId) => (await views.mint({ userId: "owner", tokenId, slateId: "slate-1", shareId: "demo" })).token;
    // A personal API token, revoked the way the app revokes one.
    const personal = await world.mint();
    const a = await show(personal.id);
    assert.ok(await views.resolve(a));
    assert.equal(await world.deps.apiTokens.revokeApiToken("owner", personal.id), true);
    assert.equal(await views.resolve(a), null, "a revoked personal token");
    // An OAuth connection: a SlateApiTokens row of kind oauth; disconnecting sets revokedAt the
    // way oauth/core.mjs revokeWhere does.
    const oauthId = await world.tokens.insertAsync({ userId: "owner", kind: "oauth", clientId: "client-1", name: "Claude", scopes: ["slates:read"], revokedAt: null });
    const b = await show(oauthId);
    assert.ok(await views.resolve(b));
    await world.tokens.updateAsync({ _id: oauthId, revokedAt: null }, { $set: { revokedAt: new Date() } });
    assert.equal(await views.resolve(b), null, "a revoked OAuth connection");
    // The account turned off, then its single sign-on access taken away.
    const live = await world.mint();
    const c = await show(live.id);
    const owner = world.users.docs.find((u) => u._id === "owner");
    assert.ok(await views.resolve(c));
    owner.isDisabled = true;
    assert.equal(await views.resolve(c), null, "a disabled account");
    owner.isDisabled = false;
    assert.ok(await views.resolve(c));
    owner.services = { ...(owner.services || {}), sso: { revokedAt: new Date() } };
    assert.equal(await views.resolve(c), null, "single sign-on access revoked");
    delete owner.services.sso;
    owner.isAnonymous = true;
    assert.equal(await views.resolve(c), null, "a guest account");
    owner.isAnonymous = false;
    assert.ok(await views.resolve(c));
    // Someone else's token id never stands for this account's.
    assert.equal(await parentActive(live.id, "someone-else"), false);
  } finally { world.close(); }
});

test("one refresh every 1.5 s per token across every server: the last read is kept in the database", async (t) => {
  let clock = 9_000_000;
  const collection = memoryCollection();
  const slate = { shareId: "demo", revision: 1, options: { name: "Demo" }, nodes: [] };
  const views = createSlateViews({ collection, now: () => clock });
  const servers = [];
  for (let k = 0; k < 2; k += 1) {
    // Two servers (pods) over one database collection, each with its own handler.
    const app = express();
    app.all(VIEW_PATH, createViewHandler({ views: createSlateViews({ collection, now: () => clock }), readSlate: async () => slate }));
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    servers.push(`http://127.0.0.1:${server.address().port}${VIEW_PATH}`);
  }
  const { token } = await views.mint({ userId: "owner", tokenId: null, shareId: "demo" });
  const get = (url) => fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal((await get(servers[0])).status, 200);
  assert.equal((await get(servers[1])).status, 429, "the other server knows of the read");
  clock += 1499;
  assert.equal((await get(servers[1])).status, 429);
  clock += 1;
  assert.equal((await get(servers[1])).status, 200);
  assert.equal((await get(servers[0])).status, 429);
  // A token minted before reads were counted (no lastReadAt) reads once, then is counted.
  const legacy = await views.mint({ userId: "owner", tokenId: null, shareId: "demo" });
  delete collection.docs.get(hashViewToken(legacy.token)).lastReadAt;
  const legacyGet = (url) => fetch(url, { headers: { Authorization: `Bearer ${legacy.token}` } });
  assert.equal((await legacyGet(servers[0])).status, 200);
  assert.equal((await legacyGet(servers[1])).status, 429);
});

// ---- GET /mcp/view --------------------------------------------------------------------------

async function viewServer(t, { readSlate, now = () => 5_000_000 } = {}) {
  const views = createSlateViews({ collection: memoryCollection(), now });
  const app = express();
  app.all(VIEW_PATH, createViewHandler({ views, readSlate, now }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { views, url: `http://127.0.0.1:${server.address().port}${VIEW_PATH}` };
}

test("GET /mcp/view answers the picture to its token only, from any origin, never cached", async (t) => {
  const slate = { shareId: "demo", revision: 7, options: { name: "Demo" }, nodes: [{ options: { id: "a", text: "A", xPos: 0, yPos: 0, width: 100, height: 50 } }] };
  let allowed = true;
  let clock = 5_000_000;
  const { views, url } = await viewServer(t, { readSlate: async (userId, shareId) => (allowed && userId === "owner" && shareId === "demo" ? slate : null), now: () => clock });
  const { token } = await views.mint({ userId: "owner", tokenId: null, shareId: "demo" });

  const pre = await fetch(url, { method: "OPTIONS", headers: { Origin: "https://abc.claudemcpcontent.com", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "*");
  assert.match(pre.headers.get("access-control-allow-headers"), /authorization/i);
  assert.equal(pre.headers.get("access-control-allow-credentials"), null, "no cookies: the token is the whole grant");

  const none = await fetch(url);
  assert.equal(none.status, 401);
  assert.equal((await fetch(url, { headers: { Authorization: "Bearer sbv_nope" } })).status, 401);
  assert.equal((await fetch(url + "?token=" + token)).status, 401, "a token in the address is not read");

  const ok = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Origin: "https://web-sandbox.oaiusercontent.com" } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.equal(ok.headers.get("access-control-allow-origin"), "*");
  assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  const body = await ok.json();
  assert.equal(body.revision, 7);
  assert.equal(body.shareId, "demo");
  assert.equal(body.picture.nodes[0].text, "A");
  assert.equal(JSON.stringify(body).includes(token), false);

  assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).status, 429, "at most one refresh every 1.5 s");
  clock += 2000;
  allowed = false;
  assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).status, 404, "the read is checked every time: access taken away ends it");
  clock += 2000;
  allowed = true;
  assert.equal((await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}` } })).status, 405);
  clock += VIEW_TOKEN_TTL_MS;
  assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${token}` } })).status, 401, "lapsed");
});

// ---- show_slate through the hosted /mcp ---------------------------------------------------------

async function setup(t) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } });
  t.after(() => world.close());
  world.deps.appOrigin = () => ORIGIN;
  const revoked = new Set();
  // The production check (mount.js passes the same factory the real collections).
  world.deps.slateViews = createSlateViews({ collection: memoryCollection(), parentActive: viewParentActive({ apiTokens: world.tokens, users: world.users }) });
  const app = express();
  mountMcp(app, {
    express, sdk, registry: world.registry, manifest: world.exec.manifest, tools: renderExecTool(world.exec.manifest),
    authenticate: world.authenticate, appOrigin: ORIGIN, version: "1.0",
    views: {
      views: world.deps.slateViews,
      readSlate: async (userId, shareId) => {
        const { slate, authorized } = await world.deps.authorizeTokenForSlate({ userId }, shareId, false);
        return authorized ? slate : null;
      },
      draw: (slate) => slateViewModel(drawnSlate(slate)),
      minIntervalMs: 0,
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const { token, id } = await world.mint();
  const client = new Client({ name: "test", version: "1.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  t.after(() => client.close());
  return { world, base, client, token, tokenId: id, revoked };
}

test("show_slate lists its view: the MCP Apps key, visibility to the model and the view, and ChatGPT's alias", async (t) => {
  const { client } = await setup(t);
  const { tools } = await client.listTools();
  const show = tools.find((tool) => tool.name === "show_slate");
  assert.ok(show);
  assert.deepEqual(show._meta.ui, { resourceUri: VIEWER_URI, visibility: ["model", "app"] });
  assert.equal(show._meta["openai/outputTemplate"], VIEWER_URI);
  assert.equal(show.annotations.readOnlyHint, true);
  assert.equal(show.annotations.destructiveHint, false);
  assert.equal(show.annotations.openWorldHint, false);
  assert.deepEqual(Object.keys(show.inputSchema.properties), ["shareId"]);
  // Only show_slate and show_course draw a view: the other tools are data tools. Restated (show_course, 2026-12-05).
  assert.deepEqual(tools.filter((tool) => tool._meta).map((tool) => tool.name).sort(), ["show_course", "show_slate"]);
});

test("the view resource: MCP Apps HTML whose CSP reaches this server only and loads nothing", async (t) => {
  const { client } = await setup(t);
  const { resources } = await client.listResources();
  const listed = resources.find((r) => r.uri === VIEWER_URI);
  assert.equal(listed.mimeType, MCP_APP_MIME);
  assert.deepEqual(listed._meta.ui.csp, { connectDomains: [ORIGIN], resourceDomains: [], frameDomains: [], baseUriDomains: [] });
  assert.equal(listed._meta.ui.prefersBorder, true);
  assert.equal("domain" in listed._meta.ui, false, "a domain's format is the host's: none is claimed");
  const read = await client.readResource({ uri: VIEWER_URI });
  assert.equal(read.contents.length, 1);
  assert.equal(read.contents[0].mimeType, MCP_APP_MIME);
  assert.equal(read.contents[0].text, SLATE_VIEWER_HTML);
  assert.deepEqual(read.contents[0]._meta, viewerMeta(ORIGIN));
  // Restated (OpenAI app review, 2026-12-16): ChatGPT's keys also name this server as the app's domain and as the
  // "Open in Slatebox" link's only redirect target (mcp-directory-review.test.mjs); still nothing loaded from anywhere.
  assert.deepEqual(read.contents[0]._meta["openai/widgetCSP"], { connect_domains: [ORIGIN], resource_domains: [], redirect_domains: [ORIGIN] });
  assert.equal(read.contents[0]._meta["openai/widgetDomain"], ORIGIN);
});

test("the MCP package serves the same viewer bytes (packages/slatebox-mcp/generated/slate-viewer.html)", async () => {
  const { readFile } = await import("node:fs/promises");
  assert.equal(await readFile(new URL("../packages/slatebox-mcp/generated/slate-viewer.html", import.meta.url), "utf8"), SLATE_VIEWER_HTML,
    "Regenerate with: node scripts/generate-action-contract.mjs");
});

test("the viewer document loads nothing from anywhere and writes data as text only", () => {
  const html = SLATE_VIEWER_HTML;
  assert.match(html, /^<!DOCTYPE html>/);
  // The only absolute address is the SVG namespace.
  assert.deepEqual([...html.matchAll(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/gi)].map((m) => m[0]).filter((u) => u !== "http://www.w3.org"), []);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|@import|<iframe|<img/i);
  assert.doesNotMatch(html, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  assert.doesNotMatch(html, /localStorage|sessionStorage|document\.cookie|console\./);
  // No upgrade prompts, plans or prices inside a host (ChatGPT's rule; and Slatebox's copy rules).
  assert.doesNotMatch(html, /upgrade|pricing|\$\d|subscri|free trial|checkout/i);
  assert.doesNotMatch(html, /\bPro\b|\bAI\b/);
  const script = html.split("<script>")[1].split("</script>")[0];
  assert.doesNotThrow(() => new Function(script));
  // The token goes in the Authorization header and nowhere else.
  assert.equal((script.match(/grant\.token/g) || []).length, 1);
  assert.match(script, /Authorization: "Bearer " \+ grant\.token/);
});

test("show_slate: the model reads what the slate is; the token and the picture go to the view only", async (t) => {
  const { client, base } = await setup(t);
  const result = await client.callTool({ name: "show_slate", arguments: { shareId: "demo" } });
  assert.equal(result.isError, false);
  const view = result._meta[VIEW_META_KEY];
  assert.match(view.token, /^sbv_/);
  assert.equal(view.url, `${ORIGIN}${VIEW_PATH}`);
  assert.equal(view.picture.nodes.map((n) => n.text).join(","), "Welcome!,Second");
  assert.equal(view.picture.lines.length, 1);
  const modelSees = JSON.stringify({ content: result.content, structuredContent: result.structuredContent });
  assert.equal(modelSees.includes(view.token), false, "the token is never in the model's context");
  assert.equal(modelSees.includes("sbv_"), false);
  assert.equal("picture" in result.structuredContent.result, false);
  assert.equal("view" in result.structuredContent.result, false);
  assert.deepEqual(result.structuredContent.result, {
    shareId: "demo", name: "Demo", url: "https://slatebox.test/canvas/demo", revision: result.structuredContent.result.revision, nodeCount: 2, canEdit: true,
  });
  assert.match(result.content[0].text, /^show_slate: done\.\nThe slate "Demo" \(2 notes\) is shown to the person\. It opens at https:\/\/slatebox\.test\/canvas\/demo\./);
  // not every host draws the view: the agent still gives the link (mcp-to-people, 2026-12-13)
  assert.match(result.content[0].text, /\nsay: Give the person this link in your reply too: not every host shows the view/);

  // The view refreshes with it (here at this test server's address).
  const refreshed = await fetch(base + VIEW_PATH, { headers: { Authorization: `Bearer ${view.token}` } });
  assert.equal(refreshed.status, 200);
  assert.deepEqual((await refreshed.json()).picture, view.picture);
});

test("show_slate meets get_slate's read check, and a revoked connection ends the view", async (t) => {
  const { client, base, world, tokenId } = await setup(t);
  const missing = await client.callTool({ name: "show_slate", arguments: { shareId: "nope-not-here" } });
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /not_found/);
  assert.equal(missing._meta, undefined);
  // Someone else's public slate reads; whether you may edit it is what get_slate says.
  const theirs = await client.callTool({ name: "show_slate", arguments: { shareId: "theirs" } });
  const read = await client.callTool({ name: "get_slate", arguments: { shareId: "theirs" } });
  assert.equal(theirs.structuredContent.result.canEdit, read.structuredContent.result.access.canEdit);
  assert.equal(theirs.structuredContent.result.url, read.structuredContent.result.url);
  const token = theirs._meta[VIEW_META_KEY].token;
  assert.equal((await fetch(base + VIEW_PATH, { headers: { Authorization: `Bearer ${token}` } })).status, 200);
  // The token was minted by this connection: revoked, its views stop.
  await world.deps.apiTokens.revokeApiToken("owner", tokenId);
  assert.equal((await fetch(base + VIEW_PATH, { headers: { Authorization: `Bearer ${token}` } })).status, 401);
});

test("exec reaches the same method: slates.view answers a script the slate and its picture, never a view token", async (t) => {
  const { client } = await setup(t);
  const ran = await client.callTool({ name: "exec", arguments: { intent: "Show", code: 'const v = await slatebox.slates.view({ shareId: "demo" }); return { n: v.picture.nodes.length, view: v.view ?? null, all: v }' } });
  assert.equal(ran.structuredContent.result.n, 2);
  // A script's result is text the model reads: the view token is never in it.
  assert.equal(ran.structuredContent.result.view, null);
  assert.doesNotMatch(JSON.stringify(ran), /sbv_/);
});

// Restated (show_course, 2026-12-05): two views, the slate viewer and the course viewer.
test("APPS names the two views, and only a read may draw in them", () => {
  assert.deepEqual(APPS.map((a) => [a.uri, a.mimeType]), [[VIEWER_URI, MCP_APP_MIME], ["ui://slatebox/course-viewer.html", MCP_APP_MIME]]);
});
