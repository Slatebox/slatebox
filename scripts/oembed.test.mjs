// oEmbed (server/oembed, the embeds.get action, get_slate's embedUrl and oembedUrl, the pages'
// discovery <link>): a slate or presentation link pasted into Notion, Confluence, Jira or any
// oEmbed reader becomes the live slate in a frame. What embeds is exactly what anyone with the link
// opens signed out, decided by the slate open rule itself (server/common/slate-open-role.mjs) over
// in-memory stores; the route runs as the app mounts it, with the real token service.
// Run: node --test scripts/oembed.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createApiTokenService } from "../web/app/server/api-token-core.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { createIdempotencyStore } from "../web/app/server/actions/idempotency.mjs";
import { createRateLimiter } from "../web/app/server/actions/rate-limit.mjs";
import { principalFromToken } from "../web/app/server/actions/principal.mjs";
import { boundActions, checkBinding } from "../web/app/server/actions/exec-binding.mjs";
import { buildClientManifest, execDescription } from "../web/app/server/actions/client-render.mjs";
import { buildContract } from "../web/app/server/actions/contract.mjs";
import { resolveRef } from "../web/app/server/actions/schema.mjs";
import { createSlateReader } from "../web/app/server/slate-read.mjs";
import { openSlateRole } from "../web/app/server/common/slate-open-role.mjs";
import {
  CACHE_AGE, OEMBED_PATH, createOembed, embedTarget, fitSize, frameUrl, iframeHtml, oembedUrl, originOf, pageUrl,
} from "../web/app/server/oembed/core.mjs";
import { memoryDriverCollection, memoryMeteorCollection, serve } from "./action-test-stores.mjs";

const ORIGIN = "https://app.example";
const link = (path) => `${ORIGIN}${path}`;
const ask = (url, extra = "") => `${OEMBED_PATH}?url=${encodeURIComponent(url)}${extra}`;

function makeWorld() {
  const users = memoryMeteorCollection("user");
  users.docs.push({ _id: "owner" }, { _id: "reader" }, { _id: "stranger" });
  const slates = memoryMeteorCollection("slate");
  slates.docs.push(
    { _id: "priv-id", shareId: "priv", userId: "owner", options: { name: "Board budget", isPrivate: true }, nodes: [] },
    { _id: "open-id", shareId: "open", userId: "owner", options: { name: 'Roadmap <Q1> "draft"', isPublic: true }, nodes: [] },
    { _id: "unl-id", shareId: "unl", userId: "owner", options: { name: "Team retro", isUnlisted: true }, nodes: [] },
    { _id: "deck-id", shareId: "deck", userId: "owner", options: { name: "Pitch", isPrivate: true }, nodes: [] },
  );
  const grants = memoryMeteorCollection("grant");
  grants.docs.push(
    { slateId: "unl-id", type: "unlisted", accessKey: "unlkey", slateAccessPermissionId: "READ" },
    { slateId: "priv-id", type: "private", userId: "reader", accessKey: "readerkey", slateAccessPermissionId: "READ" },
  );
  const presentations = [
    { slateShareId: "deck", userId: "owner", isPublished: true, name: "Pitch deck", author: "Ada", imageUrl: "https://files.example/present_deck.png", imageWidth: 1200, imageHeight: 630 },
    { slateShareId: "priv", userId: "owner", isPublished: false, name: "Draft" },
  ];
  // The open rule's stores: a slate by share id or url name ($or), a grant by access key.
  const stores = {
    findSlate: async (query) => {
      const or = query.$or;
      const row = or ? slates.docs.find((doc) => or.some((part) => Object.entries(part).every(([k, v]) => (k === "options.url_name" ? doc.options?.url_name === v : doc[k] === v))))
        : slates.docs.find((doc) => Object.entries(query).every(([k, v]) => doc[k] === v));
      return row ? structuredClone(row) : null;
    },
    findGrant: async (query) => grants.docs.find((row) => row.accessKey === query.accessKey) ?? null,
    listGrants: async (query) => grants.docs.filter((row) => row.slateId === query.slateId && row.type === query.type),
    isTeamAdmin: async () => false,
  };
  const oembed = createOembed({
    origin: () => `${ORIGIN}/`,
    openSlate: (key, projectKey) => openSlateRole(stores, key, null, { projectKey }),
    async findSlateShareId(key) {
      const slate = await stores.findSlate({ $or: [{ shareId: key }, { "options.url_name": key }] });
      if (slate) return slate.shareId;
      const grant = await stores.findGrant({ accessKey: key });
      return grant ? slates.docs.find((doc) => doc._id === grant.slateId)?.shareId ?? null : null;
    },
    // The /present page's rule: a published deck made by the slate's owner (or an editor).
    async publishedPresentation(shareId) {
      const slate = slates.docs.find((doc) => doc.shareId === shareId);
      return slate ? presentations.find((row) => row.slateShareId === shareId && row.isPublished && row.userId === slate.userId) ?? null : null;
    },
  });
  const tokens = memoryMeteorCollection("token");
  const service = createApiTokenService({ apiTokens: tokens, users, slates, slateAccess: grants, now: () => 5000 });
  const readSlate = createSlateReader({
    listComments: async () => [],
    findPresentation: async () => null,
    appOrigin: () => ORIGIN,
    embedOrigin: () => "https://api.example",
    embedOf: (slate) => oembed.forSlate(slate),
    now: () => 1000,
  });
  const registry = createAppRegistry({
    deps: { authorizeTokenForSlate: service.authorizeTokenForSlate, readSlate, oembed },
    idempotency: createIdempotencyStore({ collection: memoryDriverCollection() }),
    limiter: createRateLimiter({ collection: memoryDriverCollection(), now: () => 0 }),
  });
  const authenticate = async (req) => principalFromToken(await service.authenticateApiRequest(req));
  const mint = async (userId = "owner", scopes = ["slates:read"]) => (await service.createApiToken({ userId, name: "Agent", scopes })).token;
  return { registry, authenticate, mint, oembed, slates, presentations };
}

// ---------------------------------------------------------------------------------------
// The pure parts

test("embedTarget: only this server's slate and presentation links, by their keys", () => {
  assert.equal(originOf("https://app.example/"), ORIGIN);
  assert.equal(originOf("ftp://app.example"), null);
  assert.deepEqual(embedTarget(link("/canvas/open"), ORIGIN), { kind: "slate", key: "open", projectKey: null });
  assert.deepEqual(embedTarget(link("/canvas/open/node-1"), ORIGIN), { kind: "slate", key: "open", projectKey: null });
  assert.deepEqual(embedTarget(link("/canvas/open/-/embed?p=drive_key-1"), ORIGIN), { kind: "slate", key: "open", projectKey: "drive_key-1" });
  assert.deepEqual(embedTarget(link("/present/deck"), ORIGIN), { kind: "presentation", shareId: "deck" });
  // Another site, a look-alike host, credentials in the link, another page, a key that is not one.
  for (const other of ["https://evil.example/canvas/open", "https://app.example.evil.example/canvas/open", "http://app.example/canvas/open",
    "https://user:pw@app.example/canvas/open", link("/slates"), link("/canvas/"), link("/canvas/a%2Fb"), link("/canvas/a/b/c/d"),
    link("/present/deck/extra"), "not a url", ""]) {
    assert.equal(embedTarget(other, ORIGIN), null, other);
  }
  // A drive key that is not one is left out, never passed on.
  assert.equal(embedTarget(link("/canvas/open?p=<x>"), ORIGIN).projectKey, null);
});

test("frame and page addresses, the oEmbed address, sizes and the frame's markup", () => {
  const slate = { kind: "slate", key: "unlkey", projectKey: "dk" };
  assert.equal(pageUrl(ORIGIN, slate), `${ORIGIN}/canvas/unlkey?p=dk`);
  assert.equal(frameUrl(ORIGIN, slate), `${ORIGIN}/canvas/unlkey/-/embed?p=dk`);
  assert.equal(frameUrl(ORIGIN, { kind: "presentation", shareId: "deck" }), `${ORIGIN}/present/deck`);
  assert.equal(oembedUrl(ORIGIN, `${ORIGIN}/canvas/open`), `${ORIGIN}/api/v1/oembed?url=https%3A%2F%2Fapp.example%2Fcanvas%2Fopen&format=json`);
  assert.deepEqual(fitSize({ width: 960, height: 540 }), { width: 960, height: 540 });
  assert.deepEqual(fitSize({ width: 960, height: 540 }, 480), { width: 480, height: 270 });
  assert.deepEqual(fitSize({ width: 960, height: 540 }, undefined, 270), { width: 480, height: 270 });
  assert.deepEqual(fitSize({ width: 800, height: 500 }, 400, 100), { width: 160, height: 100 });
  assert.deepEqual(fitSize({ width: 800, height: 500 }, 2000, 2000), { width: 800, height: 500 });
  const markup = iframeHtml('https://app.example/canvas/a/-/embed?p="x"', '<b>"Hi"</b> & co', { width: 10, height: 20 });
  assert.equal(markup, '<iframe src="https://app.example/canvas/a/-/embed?p=&quot;x&quot;" title="&lt;b&gt;&quot;Hi&quot;&lt;/b&gt; &amp; co" width="10" height="20" style="border:0;max-width:100%" loading="lazy" allow="fullscreen" allowfullscreen></iframe>');
});

// ---------------------------------------------------------------------------------------
// GET /api/v1/oembed (embeds.get), signed out: what a wiki or Iframely asks

test("a public slate's link embeds its live, read-only view for anyone, cacheable and readable from any origin", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const { status, body, headers } = await call(ask(link("/canvas/open/some-note"), "&format=json"));
  assert.equal(status, 200);
  assert.deepEqual(body, {
    version: "1.0",
    type: "rich",
    provider_name: "Slatebox",
    provider_url: ORIGIN,
    title: 'Roadmap <Q1> "draft"',
    html: `<iframe src="${ORIGIN}/canvas/open/-/embed" title="Roadmap &lt;Q1&gt; &quot;draft&quot; (Slatebox slate)" width="800" height="500" style="border:0;max-width:100%" loading="lazy" allow="fullscreen" allowfullscreen></iframe>`,
    width: 800,
    height: 500,
    cache_age: CACHE_AGE,
    url: `${ORIGIN}/canvas/open`,
    embed_url: `${ORIGIN}/canvas/open/-/embed`,
    kind: "slate",
  });
  assert.equal(headers.get("access-control-allow-origin"), "*");
  assert.match(headers.get("cache-control"), /^public, /);
  assert.equal(headers.get("content-type").startsWith("application/json"), true);
});

test("an unlisted slate embeds through the link that opens it; the frame shows that same link, no wider", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const viaKey = await call(ask(link("/canvas/unlkey"), "&maxwidth=400"));
  assert.equal(viaKey.status, 200);
  assert.equal(viaKey.body.embed_url, `${ORIGIN}/canvas/unlkey/-/embed`);
  assert.equal(viaKey.body.title, "Team retro");
  assert.deepEqual([viaKey.body.width, viaKey.body.height], [400, 250]);
  // Its one general link: the bare address opens it signed out too (the open rule), so it embeds as itself.
  const bare = await call(ask(link("/canvas/unl")));
  assert.equal(bare.status, 200);
  assert.equal(bare.body.embed_url, `${ORIGIN}/canvas/unl/-/embed`);
  // Withdrawn (the slate is private again): the same link no longer embeds, and says nothing.
  world.slates.docs.find((doc) => doc.shareId === "unl").options = { name: "Team retro", isPrivate: true };
  const gone = await call(ask(link("/canvas/unlkey")));
  assert.equal(gone.status, 404);
  assert.equal(JSON.stringify(gone.body).includes("Team retro"), false);
});

test("a published presentation embeds its player, sized 16:9 with its share picture; an unpublished one does not", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const { status, body } = await call(ask(link("/present/deck"), "&maxwidth=480&maxheight=1000"));
  assert.equal(status, 200);
  assert.equal(body.kind, "presentation");
  assert.equal(body.title, "Pitch deck");
  assert.equal(body.author_name, "Ada");
  assert.equal(body.embed_url, `${ORIGIN}/present/deck`);
  assert.deepEqual([body.width, body.height], [480, 270]);
  assert.deepEqual([body.thumbnail_url, body.thumbnail_width, body.thumbnail_height], ["https://files.example/present_deck.png", 1200, 630]);
  assert.match(body.html, /title="Pitch deck \(Slatebox presentation\)"/);
  // The private slate's own canvas still does not embed: only the deck was published.
  assert.equal((await call(ask(link("/canvas/deck")))).status, 404);
  assert.equal((await call(ask(link("/present/priv")))).status, 404);
  assert.equal((await call(ask(link("/present/nothing")))).status, 404);
});

test("permission denied: a private slate answers a signed-out reader exactly as a link to nothing does", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const priv = await call(ask(link("/canvas/priv")));
  const none = await call(ask(link("/canvas/nothing-here")));
  const invitation = await call(ask(link("/canvas/readerkey")));
  const elsewhere = await call(ask("https://evil.example/canvas/open"));
  for (const answer of [priv, none, invitation, elsewhere]) {
    assert.equal(answer.status, 404);
    assert.deepEqual(answer.body, { error: { code: "not_found", message: "There is no slate or presentation to embed at this link." } });
  }
  assert.equal(JSON.stringify(priv.body).includes("Board budget"), false);
});

test("permission denied for a token: who may open a private slate learns why it does not embed; anyone else learns nothing", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const owner = await call(ask(link("/canvas/priv")), { token: await world.mint("owner") });
  assert.equal(owner.status, 403);
  assert.equal(owner.body.error.code, "not_embeddable");
  assert.deepEqual(owner.body.error.details, { shareId: "priv", kind: "slate" });
  // A person the sharing names, by the slate's address or their own invitation's.
  const reader = await call(ask(link("/canvas/readerkey")), { token: await world.mint("reader") });
  assert.equal(reader.status, 403);
  assert.equal(reader.body.error.code, "not_embeddable");
  // The owner of a slate with no published deck, about its /present link.
  const unpublished = await call(ask(link("/present/priv")), { token: await world.mint("owner") });
  assert.equal(unpublished.status, 403);
  assert.match(unpublished.body.error.message, /Publish one from Present/);
  // A stranger's token is told what a visitor is.
  const stranger = await call(ask(link("/canvas/priv")), { token: await world.mint("stranger") });
  assert.equal(stranger.status, 404);
  assert.equal(stranger.body.error.code, "not_found");
  // A token without slates:read is refused before anything is looked up; a bad token is never read as a visitor.
  const narrow = await call(ask(link("/canvas/open")), { token: await world.mint("owner", ["slates:write"]) });
  assert.equal(narrow.status, 403);
  assert.equal(narrow.body.error.code, "insufficient_scope");
  assert.equal((await call(ask(link("/canvas/open")), { token: "sbx_bad_bad" })).status, 401);
  // A token that may read gets the same embed a visitor does, never a private one.
  const ok = await call(ask(link("/canvas/open")), { token: await world.mint("stranger") });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.embed_url, `${ORIGIN}/canvas/open/-/embed`);
});

test("oEmbed's own refusals: xml is 501, a missing or unknown parameter is 400", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const xml = await call(ask(link("/canvas/open"), "&format=xml"));
  assert.equal(xml.status, 501);
  assert.equal(xml.body.error.code, "format_unsupported");
  assert.equal((await call(OEMBED_PATH)).status, 400);
  assert.equal((await call(ask(link("/canvas/open"), "&maxwidth=0"))).status, 400);
  assert.equal((await call(ask(link("/canvas/open"), "&callback=x"))).status, 400);
});

// ---------------------------------------------------------------------------------------
// get_slate's embedUrl and oembedUrl, and the pages' discovery <link>

test("get_slate carries embedUrl and oembedUrl when anyone with the address opens the slate, nulls when private", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const open = await call("/api/v1/slates/open");
  assert.equal(open.status, 200);
  assert.equal(open.body.embedUrl, `${ORIGIN}/canvas/open/-/embed`);
  assert.equal(open.body.oembedUrl, `${ORIGIN}/api/v1/oembed?url=${encodeURIComponent(`${ORIGIN}/canvas/open`)}&format=json`);
  const unlisted = await call("/api/v1/slates/unl", { token: await world.mint("owner") });
  assert.equal(unlisted.body.embedUrl, `${ORIGIN}/canvas/unl/-/embed`);
  const priv = await call("/api/v1/slates/priv", { token: await world.mint("owner") });
  assert.equal(priv.status, 200);
  assert.equal(priv.body.embedUrl, null);
  assert.equal(priv.body.oembedUrl, null);
  // The oembedUrl answers.
  const asked = await call(open.body.oembedUrl.slice(ORIGIN.length));
  assert.equal(asked.status, 200);
  assert.equal(asked.body.embed_url, open.body.embedUrl);
});

test("discovery: a slate or presentation page that embeds names the endpoint; a private page names nothing", async () => {
  const { oembed } = makeWorld();
  const href = (page) => oembedUrl(ORIGIN, page).replaceAll("&", "&amp;");
  assert.equal(await oembed.discoveryHead("/canvas/open/n1", {}),
    `<link rel="alternate" type="application/json+oembed" href="${href(`${ORIGIN}/canvas/open`)}" title="Roadmap &lt;Q1&gt; &quot;draft&quot;">`);
  assert.equal(await oembed.discoveryHead("/present/deck?x=1", {}),
    `<link rel="alternate" type="application/json+oembed" href="${href(`${ORIGIN}/present/deck`)}" title="Pitch deck">`);
  assert.match(await oembed.discoveryHead("/canvas/unlkey", {}), /canvas%2Funlkey&amp;format=json/);
  for (const page of ["/canvas/priv", "/canvas/readerkey", "/canvas/nothing", "/present/priv", "/slates", "/canvas/deck"])
    assert.equal(await oembed.discoveryHead(page, {}), "", page);
  // The page answers it on: server/startup.js appends it to the head of /canvas and /present pages.
  const startup = readFileSync(new URL("../web/app/server/startup.js", import.meta.url), "utf8");
  assert.match(startup, /oembed\.discoveryHead\(urlPath,/);
});

// ---------------------------------------------------------------------------------------
// The one contract: REST, MCP and the exec client

test("boot binding: embeds.get is a read every surface serves (REST, the get_embed tool, the exec client), tool-only in exec's text", () => {
  const registry = createAppRegistry();
  const action = registry.get ? registry.get("embeds.get") : registry.list().find((a) => a.id === "embeds.get");
  assert.equal(action.kind, "read");
  assert.deepEqual(action.principals, ["agent", "visitor"]);
  assert.deepEqual(action.mounts.http, { method: "GET", path: "/oembed", operationId: "getOembed" });
  assert.equal(action.tool.name, "get_embed");
  const resolve = (schema) => resolveRef(schema, registry.components);
  assert.ok(checkBinding(registry, resolve).some((a) => a.id === "embeds.get"));
  assert.ok(boundActions(registry).some((a) => a.id === "embeds.get"));
  const manifest = buildClientManifest(registry);
  assert.ok(manifest.methods.some((m) => m.name === "embeds.get"));
  assert.equal(execDescription(manifest).includes("embeds.get"), false);
  const contract = buildContract(registry);
  assert.ok(JSON.stringify(contract).includes("get_embed"));
  // The generated documents carry it (scripts/action-registry.test.mjs checks they are current).
  const generated = readFileSync(new URL("../web/app/server/actions/generated/contract.json", import.meta.url), "utf8");
  assert.ok(generated.includes('"embeds.get"'));
  for (const name of ["embedUrl", "oembedUrl"]) assert.ok(generated.includes(`"${name}"`), name);
});
