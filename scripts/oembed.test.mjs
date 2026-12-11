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
import { slateVisibility } from "../web/app/server/methods/slate-role.mjs";
import {
  CACHE_AGE, OEMBED_PATH, createOembed, embedKeyOf, embedTarget, fitSize, frameUrl, iframeHtml, oembedUrl, originOf, pageUrl,
} from "../web/app/server/oembed/core.mjs";
import { memoryDriverCollection, memoryMeteorCollection, serve } from "./action-test-stores.mjs";
import { libraryItemHead, libraryItemTitle, withPageTitle } from "../web/app/server/library/item-meta.mjs";

const ORIGIN = "https://app.example";
const link = (path) => `${ORIGIN}${path}`;
const ask = (url, extra = "") => `${OEMBED_PATH}?url=${encodeURIComponent(url)}${extra}`;

function makeWorld() {
  const users = memoryMeteorCollection("user");
  users.docs.push({ _id: "owner" }, { _id: "reader" }, { _id: "stranger" }, { _id: "editor" });
  const slates = memoryMeteorCollection("slate");
  slates.docs.push(
    { _id: "priv-id", shareId: "priv", userId: "owner", options: { name: "Board budget", isPrivate: true }, nodes: [] },
    { _id: "open-id", shareId: "open", userId: "owner", options: { name: 'Roadmap <Q1> "draft"', isPublic: true, url_name: "roadmap-q1" }, nodes: [] },
    { _id: "unl-id", shareId: "unl", userId: "owner", options: { name: "Team retro", isUnlisted: true }, nodes: [] },
    { _id: "deck-id", shareId: "deck", userId: "owner", options: { name: "Pitch", isPrivate: true }, nodes: [] },
    // Unlisted, its one general link lets anyone who has it edit (or comment).
    { _id: "edit-id", shareId: "edit", userId: "owner", options: { name: "Open plan", isUnlisted: true }, nodes: [] },
    { _id: "cmt-id", shareId: "cmt", userId: "owner", options: { name: "Feedback wall", isUnlisted: true }, nodes: [] },
    // Unlisted with a named grant too, so its bare address opens for nobody; its general view-only link does.
    { _id: "multi-id", shareId: "multi", userId: "owner", options: { name: "Shared map", isUnlisted: true }, nodes: [] },
    // Private, in a drive: its drive link opens it for anyone who has the link.
    { _id: "drv-id", shareId: "drv", userId: "owner", projectId: "drive-1", options: { name: "Drive notes", isPrivate: true }, nodes: [] },
    // Public, whose only published deck was made by someone who may not edit it.
    { _id: "odeck-id", shareId: "odeck", userId: "owner", options: { name: "Open deck", isPublic: true }, nodes: [] },
  );
  const grants = memoryMeteorCollection("grant");
  grants.docs.push(
    { slateId: "unl-id", type: "unlisted", accessKey: "unlkey", slateAccessPermissionId: "READ" },
    { slateId: "priv-id", type: "private", userId: "reader", accessKey: "readerkey", slateAccessPermissionId: "READ" },
    { slateId: "edit-id", type: "unlisted", accessKey: "editkey", slateAccessPermissionId: "EDIT" },
    { slateId: "cmt-id", type: "unlisted", accessKey: "cmtkey", slateAccessPermissionId: "COMMENT" },
    { slateId: "multi-id", type: "unlisted", accessKey: "multikey", slateAccessPermissionId: "READ" },
    { slateId: "multi-id", type: "unlisted", userId: "reader", accessKey: "multireader", slateAccessPermissionId: "EDIT" },
    { slateId: "odeck-id", type: "public", userId: "editor", accessKey: "odeckeditor", slateAccessPermissionId: "EDIT" },
  );
  const presentations = [
    { slateShareId: "deck", userId: "owner", isPublished: true, name: "Pitch deck", author: "Ada", imageUrl: "https://files.example/present_deck.png", imageWidth: 1200, imageHeight: 630 },
    { slateShareId: "priv", userId: "owner", isPublished: false, name: "Draft" },
    { slateShareId: "odeck", userId: "stranger", isPublished: true, name: "Not theirs" },
  ];
  const reads = { findSlate: 0, findGrant: 0, listGrants: 0, projectRoleOf: 0 };
  // The open rule's stores: a slate by share id or url name ($or), a grant by access key.
  const stores = {
    findSlate: async (query) => {
      reads.findSlate += 1;
      const or = query.$or;
      const row = or ? slates.docs.find((doc) => or.some((part) => Object.entries(part).every(([k, v]) => (k === "options.url_name" ? doc.options?.url_name === v : doc[k] === v))))
        : slates.docs.find((doc) => Object.entries(query).every(([k, v]) => doc[k] === v));
      return row ? structuredClone(row) : null;
    },
    findGrant: async (query) => { reads.findGrant += 1; return grants.docs.find((row) => row.accessKey === query.accessKey) ?? null; },
    listGrants: async (query) => { reads.listGrants += 1; return grants.docs.filter((row) => row.slateId === query.slateId && row.type === query.type); },
    isTeamAdmin: async () => false,
    // The drive's link key opens its slates for anyone, as a viewer (projects/project-access.mjs).
    projectRoleOf: async (slate, user, { projectKey }) => { reads.projectRoleOf += 1; return slate.projectId === "drive-1" && projectKey === "drivekey" ? "viewer" : null; },
  };
  const nobodyStores = { ...stores, projectRoleOf: null };
  const canEdit = (userId, slate) => userId === slate.userId ||
    grants.docs.some((row) => row.slateId === slate._id && row.userId === userId && row.slateAccessPermissionId === "EDIT");
  const oembed = createOembed({
    origin: () => `${ORIGIN}/`,
    // As server/oembed/meteor.js: the drive lookup only when a drive key was given.
    openSlate: (key, projectKey) => openSlateRole(projectKey ? stores : nobodyStores, key, null, { projectKey }),
    async explainSlate(key) {
      let slate = await stores.findSlate({ $or: [{ shareId: key }, { "options.url_name": key }] });
      if (!slate) {
        const grant = await stores.findGrant({ accessKey: key });
        slate = grant ? slates.docs.find((doc) => doc._id === grant.slateId) : null;
      }
      if (!slate) return null;
      const visibility = slateVisibility(slate);
      const linkKey = visibility === "unlisted" ? embedKeyOf(slate, await stores.listGrants({ slateId: slate._id, type: visibility })) : null;
      return { shareId: slate.shareId, visibility, linkKey };
    },
    listGrants: (query) => stores.listGrants(query),
    // The /present page's rule (publishedDeckOf): a published deck made by someone who may edit the slate.
    async publishedPresentation(shareId) {
      const slate = slates.docs.find((doc) => doc.shareId === shareId);
      return slate ? presentations.find((row) => row.slateShareId === shareId && row.isPublished && canEdit(row.userId, slate)) ?? null : null;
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
  return { registry, authenticate, mint, oembed, slates, grants, presentations, reads };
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
  assert.deepEqual(owner.body.error.details, { shareId: "priv", kind: "slate", reason: "private" });
  assert.match(owner.body.error.message, /Turn on a view-only unlisted link/);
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

test("oEmbed's own refusals: xml is 501, a missing url is 400; what readers add of their own is ignored", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const xml = await call(ask(link("/canvas/open"), "&format=xml&dnt=1"));
  assert.equal(xml.status, 501);
  assert.equal(xml.body.error.code, "format_unsupported");
  assert.equal((await call(OEMBED_PATH)).status, 400);
  assert.equal((await call(`${OEMBED_PATH}?dnt=1`)).status, 400);
  // WordPress (dnt), JSONP (callback), Iframely and Discourse-style readers (lang, theme, iframe,
  // omit_script), and a width of 0: the oEmbed spec says a provider ignores what it does not know.
  const extras = await call(ask(link("/canvas/open"), "&dnt=1&callback=x&lang=en&theme=dark&iframe=1&omit_script=1&maxwidth=0"));
  assert.equal(extras.status, 200);
  assert.deepEqual([extras.body.width, extras.body.height], [800, 500]);
  assert.equal(extras.body.embed_url, `${ORIGIN}/canvas/open/-/embed`);
  // A size that is not a whole number counts as none; a valid one alongside extras still sizes the frame.
  for (const odd of ["&maxwidth=abc", "&maxwidth=12.5", "&maxwidth=-40", "&maxheight=", "&maxwidth=99999999999"]) {
    const answer = await call(ask(link("/canvas/open"), odd));
    assert.equal(answer.status, 200, odd);
    assert.deepEqual([answer.body.width, answer.body.height], [800, 500], odd);
  }
  const sized = await call(ask(link("/canvas/open"), "&dnt=1&maxwidth=400&maxheight=1000&callback=cb"));
  assert.equal(sized.status, 200);
  assert.deepEqual([sized.body.width, sized.body.height], [400, 250]);
  assert.match(sized.body.html, /width="400" height="250"/);
});

test("leniency is embeds.get's alone: another route still refuses a parameter it does not declare", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const strict = await call("/api/v1/slates/open?dnt=1");
  assert.equal(strict.status, 400);
  assert.equal(strict.body.error.code, "invalid_request");
});

test("a url name opens like the share id it names, and embeds as that same address", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const { status, body } = await call(ask(link("/canvas/roadmap-q1")));
  assert.equal(status, 200);
  assert.equal(body.embed_url, `${ORIGIN}/canvas/roadmap-q1/-/embed`);
  assert.equal(body.url, `${ORIGIN}/canvas/roadmap-q1`);
});

test("a visitor's 404 is never cached and readable from any origin", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  const { status, headers } = await call(ask(link("/canvas/priv")));
  assert.equal(status, 404);
  assert.equal(headers.get("cache-control"), "no-store");
  assert.equal(headers.get("access-control-allow-origin"), "*");
});

test("permission: a link that lets anyone comment or edit never embeds, by the endpoint, discovery or get_slate", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  for (const [key, verb] of [["edit", "edit"], ["editkey", "edit"], ["cmt", "comment"], ["cmtkey", "comment"]]) {
    // Anyone with the link opens it, so anyone may be told why: no secret in it.
    for (const token of [undefined, await world.mint("owner"), await world.mint("stranger")]) {
      const answer = await call(ask(link(`/canvas/${key}`)), { token });
      assert.equal(answer.status, 403, key);
      assert.equal(answer.body.error.code, "not_embeddable");
      assert.equal(answer.body.error.details.reason, "editable");
      assert.match(answer.body.error.message, new RegExp(`lets anyone who has it ${verb}.*view-only link`));
      assert.equal(JSON.stringify(answer.body).includes("<iframe"), false);
    }
    assert.equal(await world.oembed.discoveryHead(`/canvas/${key}`), "", key);
  }
  for (const shareId of ["edit", "cmt"]) {
    const read = await call(`/api/v1/slates/${shareId}`, { token: await world.mint("owner") });
    assert.equal(read.status, 200);
    assert.equal(read.body.embedUrl, null, shareId);
    assert.equal(read.body.oembedUrl, null, shareId);
  }
  // Made view-only, the same link embeds.
  world.grants.docs.find((row) => row.accessKey === "editkey").slateAccessPermissionId = "READ";
  const now = await call(ask(link("/canvas/editkey")));
  assert.equal(now.status, 200);
  assert.equal(now.body.embed_url, `${ORIGIN}/canvas/editkey/-/embed`);
});

test("an unlisted slate with more than one grant embeds by its general view-only link, and says so", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  // Its bare address opens for nobody signed in (more than one grant), so it does not embed...
  assert.equal((await call(ask(link("/canvas/multi")))).status, 404);
  // ...its general view-only link does.
  const viaLink = await call(ask(link("/canvas/multikey")));
  assert.equal(viaLink.status, 200);
  assert.equal(viaLink.body.embed_url, `${ORIGIN}/canvas/multikey/-/embed`);
  // get_slate names that link, not null.
  const read = await call("/api/v1/slates/multi", { token: await world.mint("owner") });
  assert.equal(read.body.embedUrl, `${ORIGIN}/canvas/multikey/-/embed`);
  assert.equal(read.body.oembedUrl, oembedUrl(ORIGIN, `${ORIGIN}/canvas/multikey`));
  // Someone who may open it, asking about the bare address, is pointed at that link (not told to turn one on).
  const owner = await call(ask(link("/canvas/multi")), { token: await world.mint("owner") });
  assert.equal(owner.status, 403);
  assert.equal(owner.body.error.details.reason, "unlisted");
  assert.equal(owner.body.error.details.link, `${ORIGIN}/canvas/multikey`);
  assert.match(owner.body.error.message, /view-only link instead: https:\/\/app\.example\/canvas\/multikey$/);
  assert.equal(owner.body.error.message.includes("Turn on"), false);
  // A stranger still learns nothing.
  assert.equal((await call(ask(link("/canvas/multi")), { token: await world.mint("stranger") })).status, 404);
  // Its general link made editable: nothing embeds, get_slate says null.
  world.grants.docs.find((row) => row.accessKey === "multikey").slateAccessPermissionId = "EDIT";
  assert.equal((await call(ask(link("/canvas/multikey")))).status, 403);
  assert.equal((await call("/api/v1/slates/multi", { token: await world.mint("owner") })).body.embedUrl, null);
});

test("drive links do not embed as drive links (the canvas does not pass the key on); a slate open on its own embeds as its own address", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  // A private slate opened only by the drive link: anyone with it is told drive links do not embed.
  const drive = await call(ask(link("/canvas/drv?p=drivekey")));
  assert.equal(drive.status, 403);
  assert.equal(drive.body.error.details.reason, "drive_link");
  assert.equal(JSON.stringify(drive.body).includes("<iframe"), false);
  // The wrong key, or no key: a private slate, nothing said.
  assert.equal((await call(ask(link("/canvas/drv?p=wrongkey")))).status, 404);
  assert.equal((await call(ask(link("/canvas/drv")))).status, 404);
  assert.equal(await world.oembed.discoveryHead("/canvas/drv?p=drivekey"), "");
  // A public slate reached by a drive link embeds as itself; the frame never carries the key.
  const open = await call(ask(link("/canvas/open?p=drivekey")));
  assert.equal(open.status, 200);
  assert.equal(open.body.embed_url, `${ORIGIN}/canvas/open/-/embed`);
  assert.equal(open.body.url, `${ORIGIN}/canvas/open`);
});

test("a presentation published by someone who may not edit the slate does not embed", async (t) => {
  const world = makeWorld();
  const call = await serve(t, world.registry, world.authenticate);
  assert.equal((await call(ask(link("/present/odeck")))).status, 404);
  assert.equal(await world.oembed.discoveryHead("/present/odeck"), "");
  // The same deck made by an editor embeds.
  world.presentations.push({ slateShareId: "odeck", userId: "editor", isPublished: true, name: "The editor's deck" });
  const answer = await call(ask(link("/present/odeck")));
  assert.equal(answer.status, 200);
  assert.equal(answer.body.title, "The editor's deck");
});

test("hot paths read little: discovery of a private slate's page is one read, get_slate's embedUrl at most one, a known deck none", async () => {
  const world = makeWorld();
  const reset = () => { for (const k of Object.keys(world.reads)) world.reads[k] = 0; };
  const total = () => Object.values(world.reads).reduce((a, b) => a + b, 0);
  reset();
  assert.equal(await world.oembed.discoveryHead("/canvas/priv"), "");
  assert.equal(total(), 1);
  reset();
  assert.equal(await world.oembed.discoveryHead("/canvas/drv?p=drivekey"), "");
  assert.equal(world.reads.projectRoleOf, 0);
  reset();
  const slate = (id) => world.slates.docs.find((doc) => doc.shareId === id);
  assert.deepEqual(await world.oembed.forSlate(slate("priv")), { embedUrl: null, oembedUrl: null });
  assert.equal(total(), 0);
  assert.equal((await world.oembed.forSlate(slate("open"))).embedUrl, `${ORIGIN}/canvas/open/-/embed`);
  assert.equal(total(), 0);
  assert.equal((await world.oembed.forSlate(slate("unl"))).embedUrl, `${ORIGIN}/canvas/unl/-/embed`);
  assert.equal(total(), 1);
  reset();
  // The /present page passes the deck it already read.
  assert.match(await world.oembed.discoveryHead("/present/deck", { deck: world.presentations[0] }), /present%2Fdeck/);
  assert.equal(await world.oembed.discoveryHead("/present/deck", { deck: null }), "");
  assert.equal(total(), 0);
});

test("embedKeyOf: the open rule's own answer for nobody, view-only only", () => {
  const slate = (options, extra = {}) => ({ _id: "s", shareId: "sid", userId: "o", options, ...extra });
  const g = (row) => ({ slateId: "s", ...row });
  assert.equal(embedKeyOf(slate({ isPublic: true })), "sid");
  assert.equal(embedKeyOf(slate({ isPrivate: true }), [g({ type: "private", accessKey: "k", slateAccessPermissionId: "READ" })]), null);
  assert.equal(embedKeyOf(slate({ isUnlisted: true }), []), null);
  assert.equal(embedKeyOf(slate({ isUnlisted: true }), [g({ type: "unlisted", accessKey: "k", slateAccessPermissionId: "READ" })]), "sid");
  assert.equal(embedKeyOf(slate({ isUnlisted: true }), [g({ type: "unlisted", accessKey: "k", slateAccessPermissionId: "EDIT" })]), null);
  assert.equal(embedKeyOf(slate({ isUnlisted: true }), [g({ type: "unlisted", accessKey: "k", slateAccessPermissionId: "COMMENT" })]), null);
  assert.equal(embedKeyOf(slate({ isUnlisted: true }), [
    g({ type: "unlisted", accessKey: "k", slateAccessPermissionId: "READ" }),
    g({ type: "unlisted", userId: "u", accessKey: "ku", slateAccessPermissionId: "EDIT" }),
  ]), "k");
  // Grants of another visibility (left over from before) count for nothing.
  assert.equal(embedKeyOf(slate({ isUnlisted: true }), [g({ type: "public", accessKey: "k", slateAccessPermissionId: "READ" })]), null);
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
  assert.equal(await oembed.discoveryHead("/canvas/open/n1"),
    `<link rel="alternate" type="application/json+oembed" href="${href(`${ORIGIN}/canvas/open`)}" title="Roadmap &lt;Q1&gt; &quot;draft&quot;">`);
  assert.equal(await oembed.discoveryHead("/present/deck?x=1"),
    `<link rel="alternate" type="application/json+oembed" href="${href(`${ORIGIN}/present/deck`)}" title="Pitch deck">`);
  assert.match(await oembed.discoveryHead("/canvas/unlkey"), /canvas%2Funlkey&amp;format=json/);
  for (const page of ["/canvas/priv", "/canvas/readerkey", "/canvas/nothing", "/present/priv", "/slates", "/canvas/deck", "/canvas/editkey", "/canvas/multi"])
    assert.equal(await oembed.discoveryHead(page), "", page);
  // The page answers it on: server/startup.js appends it to the head of /canvas and /present pages, and
  // a /present page's meta and discovery come from the one deck the player's rule picks (publishedDeckOf).
  const startup = readFileSync(new URL("../web/app/server/startup.js", import.meta.url), "utf8");
  assert.match(startup, /oembed\.discoveryHead\(urlPath, pathType === 'present' \? \{ deck: presentation \} : \{\}\)/);
  assert.match(startup, /publishedDeckOf\(row\)/);
  assert.equal(/SlatePresentations\.findOneAsync\(\s*\{ slateShareId: slateId, isPublished: true \}/.test(startup), false);
});

// A library item's page (/library/<slug>): the document <title> names the item, the same words as its og:title, for
// one course, one deck and one infographic; the static head's generic <title> is the one rewritten.
test("a library item's page: its <title> is its og:title (a course, a deck, an infographic); anything else keeps the app's", () => {
  const html = readFileSync(new URL("../web/app/client/main.html", import.meta.url), "utf8");
  const staticHead = /<head>([\s\S]*?)<\/head>/.exec(html)[1];
  assert.match(staticHead, /<title>Slatebox \| The free, open-source team canvas with agents<\/title>/);
  const at = { appOrigin: "https://app.slatebox.com", siteOrigin: "https://slatebox.com" };
  const items = {
    course: { _id: "c1", slug: "gpt-from-scratch", kind: "course", status: "published", publishedVersion: 2, origin: "builtin", title: "GPT from scratch", summary: "Build one." },
    deck: { _id: "d1", slug: "passkeys-explained", kind: "presentation", status: "published", publishedVersion: 1, origin: "builtin", title: "Passkeys, explained", summary: "No passwords." },
    infographic: { _id: "i1", slug: "how-mcp-works", kind: "slate", format: "infographic", status: "published", publishedVersion: 1, origin: "builtin", title: 'How MCP works <for "teams"> & agents', summary: "One page." },
  };
  const unescape = (v) => v.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&#39;", "'").replaceAll("&amp;", "&");
  const expected = {
    course: "GPT from scratch · Free course · Slatebox",
    deck: "Passkeys, explained · Presentation · Slatebox library",
    infographic: 'How MCP works <for "teams"> & agents · Infographic · Slatebox',
  };
  for (const [kind, item] of Object.entries(items)) {
    const head = libraryItemHead(item, at);
    const ogTitle = unescape(/<meta property="og:title" content="([^"]*)">/.exec(head)[1]);
    const title = libraryItemTitle(item);
    assert.equal(title, ogTitle, `${kind}: <title> is its og:title`);
    assert.equal(title, expected[kind], kind);
    const page = withPageTitle(staticHead, title);
    const titles = [...page.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => unescape(m[1]));
    assert.deepEqual(titles, [ogTitle], `${kind}: one <title>, the item's`);
    assert.equal(page.replace(/<title>[^<]*<\/title>/, ""), staticHead.replace(/<title>[^<]*<\/title>/, ""), `${kind}: the rest of the head as it was`);
  }
  assert.match(withPageTitle(staticHead, libraryItemTitle(items.infographic)), /<title>How MCP works &lt;for "teams"&gt; &amp; agents · Infographic · Slatebox<\/title>/);
  // not published, a hidden course, nothing: the app's own title
  for (const item of [null, { ...items.deck, status: "unpublished" }, { ...items.course, publishedVersion: null }, { ...items.course, course: { reports: { hiddenAt: new Date() } } }])
    assert.equal(libraryItemTitle(item), null);
  assert.equal(withPageTitle(staticHead, null), staticHead);
  assert.equal(withPageTitle("<meta charset=\"utf-8\">", "X"), "<meta charset=\"utf-8\">", "no <title> added where there was none");
  // the page wires it: onPageLoad keeps the item's title for its request, a boilerplate callback rewrites the static head
  const startup = readFileSync(new URL("../web/app/server/startup.js", import.meta.url), "utf8");
  assert.match(startup, /WebAppInternals\.registerBoilerplateDataCallback\('slatebox\/page-title'/);
  assert.match(startup, /const head = withPageTitle\(data\.head, title\)/);
  assert.match(startup, /const title = libraryItemTitle\(item\)\s+if \(title && sink\.request\) pageTitles\.set\(sink\.request, title\)/);
});

// ---------------------------------------------------------------------------------------
// The one contract: REST, MCP and the exec client

test("boot binding: embeds.get is a read every surface serves (REST, the get_embed tool, the exec client), tool-only in exec's text", () => {
  const registry = createAppRegistry();
  const action = registry.get ? registry.get("embeds.get") : registry.list().find((a) => a.id === "embeds.get");
  assert.equal(action.kind, "read");
  // a person too (conversational parity u3): Ask Slatebox's Embed card calls it through its Meteor method
  assert.deepEqual(action.principals, ["person", "agent", "visitor"]);
  assert.equal(action.mounts.ddp, true);
  assert.deepEqual(action.mounts.http, { method: "GET", path: "/oembed", operationId: "getOembed", ignoreUnknownQuery: true });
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
