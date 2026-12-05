// The public catalog and package routes over HTTP (server/actions/library-package.mjs): what a self-hosted install
// reads from Slatebox Cloud. Cached by shared caches for an hour and by browsers for five minutes, readable from any
// origin, rate limited per address; only published items, never a draft, an item in review, an unlisted or hidden
// course, nor anything a guest or one of our own probe accounts published; an item taken down answers 410.
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeExecWorld } from "./exec-test-world.mjs";

async function setup(t, options = {}) {
  const world = makeExecWorld(options);
  t.after(() => world.close());
  await world.libraryReady;
  const call = await world.serve(t);
  return { world, call };
}

// A published community item straight into the stores (what an approval leaves), authored by `authorId`.
async function publishedItem(world, { id, authorId = "owner", kind = "slate", status = "published", course = null }) {
  const lib = world.library;
  await lib.items.insertOne({
    _id: id, kind, origin: "user", status, slug: `${id}-slug`, title: `Item ${id}`, summary: "One line", authorId, authorName: "Someone",
    license: "CC-BY-4.0", versionCount: 1, publishedVersion: 1, publishedAt: new Date("2026-11-20T00:00:00Z"), counts: { copies: 0, adds: 0, branches: 0 }, popularity: 0,
    provenance: {}, ...(course && { course }),
  });
  const content = kind === "course" ? { kind: "course", course: { title: "C", path: [] }, steps: {}, script: {} } : { kind, slate: { options: { name: id }, nodes: [{ options: { id: "n1", text: "hello" } }] } };
  await lib.versions.insertOne({ _id: `${id}:1`, itemId: id, n: 1, content, contentHash: "h" + id });
}

test("the catalog is cached (an hour shared, five minutes in a browser), readable from any origin, and lists published items only", async (t) => {
  const { world, call } = await setup(t, { library: { users: { owner: { name: "Ada" }, guestA: { isAnonymous: true }, probeA: { name: "Probe", probe: true } } } });
  await publishedItem(world, { id: "pub1" });
  await publishedItem(world, { id: "draft1", status: "draft" });
  await publishedItem(world, { id: "review1", status: "in_review" });
  await publishedItem(world, { id: "gone1", status: "unpublished" });
  await publishedItem(world, { id: "guest1", authorId: "guestA" });
  await publishedItem(world, { id: "probe1", authorId: "probeA" });
  await publishedItem(world, { id: "unlisted1", kind: "course", course: { visibility: "unlisted" } });
  await publishedItem(world, { id: "hidden1", kind: "course", status: "hidden" });
  const all = [];
  let cursor = null;
  let first = null;
  do {
    const page = await call("/api/v1/library/catalog" + (cursor ? `?cursor=${cursor}` : ""));
    first ??= page;
    assert.equal(page.status, 200);
    all.push(...page.body.items);
    cursor = page.body.next;
  } while (cursor);
  assert.equal(first.headers.get("cache-control"), "public, max-age=300, s-maxage=3600");
  assert.equal(first.headers.get("access-control-allow-origin"), "*");
  assert.ok(first.headers.get("etag"), "an ETag, so a cache asks again cheaply");
  const ids = all.map((entry) => entry.id);
  assert.ok(ids.includes("pub1"));
  assert.equal(all.filter((entry) => entry.kind === "component").length, 31, "every built-in smart component");
  for (const hidden of ["draft1", "review1", "gone1", "guest1", "probe1", "unlisted1", "hidden1"]) assert.ok(!ids.includes(hidden), hidden);
  const entry = all.find((one) => one.id === "pub1");
  assert.deepEqual(Object.keys(entry).sort(), ["author", "contentHash", "id", "kind", "license", "origin", "packageUrl", "slug", "summary", "title", "updatedAt", "url", "version"]);
  assert.equal(entry.packageUrl, "https://slatebox.test/api/v1/library/package/pub1?version=1");
  assert.ok(!JSON.stringify(all).includes("hello"), "no content in the catalog");
  const filtered = await call("/api/v1/library/catalog?kind=slate&q=pub1");
  assert.deepEqual(filtered.body.items.map((one) => one.id), ["pub1"]);
});

test("a package: published answers 200 (cached); a draft, an item in review or a hidden course 404; one taken down 410", async (t) => {
  const { world, call } = await setup(t, { library: { users: { owner: { name: "Ada" }, guestA: { isAnonymous: true } } } });
  await publishedItem(world, { id: "pub1" });
  await publishedItem(world, { id: "draft1", status: "draft" });
  await publishedItem(world, { id: "review1", status: "in_review" });
  await publishedItem(world, { id: "gone1", status: "unpublished" });
  await publishedItem(world, { id: "rejected1", status: "rejected" });
  await publishedItem(world, { id: "guest1", authorId: "guestA" });
  await publishedItem(world, { id: "hidden1", kind: "course", status: "hidden" });
  const ok = await call("/api/v1/library/package/pub1?version=1");
  assert.equal(ok.status, 200);
  assert.equal(ok.body.format, "slatebox-library-package");
  assert.equal(ok.body.source.itemId, "pub1");
  assert.equal(ok.headers.get("cache-control"), "public, max-age=300, s-maxage=3600");
  assert.equal((await call("/api/v1/library/package/retro")).status, 200, "a built-in, by its slug");
  for (const id of ["draft1", "review1", "hidden1", "guest1", "nothing"]) assert.equal((await call(`/api/v1/library/package/${id}`)).status, 404, id);
  for (const id of ["gone1", "rejected1"]) {
    const gone = await call(`/api/v1/library/package/${id}`);
    assert.deepEqual([gone.status, gone.body.error.code], [410, "withdrawn"], id);
  }
  assert.equal((await call("/api/v1/library/package/pub1?version=2")).status, 404, "only the published version");
  // a visitor never brings anything in
  assert.equal((await call("/api/v1/library/import", { method: "POST", body: { package: ok.body } })).status, 401);
});

test("visitors are rate limited per address on the catalog and package routes", async (t) => {
  const { call } = await setup(t, { rateLimits: { perToken: 100, perAccount: 100, perAddress: 3, windowSeconds: 60 } });
  const answers = [];
  for (let i = 0; i < 5; i += 1) answers.push((await call(i % 2 ? "/api/v1/library/package/retro" : "/api/v1/library/catalog?kind=component")).status);
  assert.deepEqual(answers, [200, 200, 200, 429, 429]);
});

test("a person's public course reaches other servers only once the public gallery shows it: indexable, with no report open", async (t) => {
  const { world, call } = await setup(t, { library: { users: { owner: { name: "Ada" } } } });
  await publishedItem(world, { id: "fresh1", kind: "course", course: { visibility: "public" } });
  await publishedItem(world, { id: "reported1", kind: "course", course: { visibility: "public", indexable: true, reports: { open: 1 } } });
  await publishedItem(world, { id: "shown1", kind: "course", course: { visibility: "public", indexable: true } });
  const ids = (await call("/api/v1/library/catalog?kind=course")).body.items.map((entry) => entry.id);
  assert.ok(ids.includes("shown1"));
  assert.ok(!ids.includes("fresh1"), "published, not yet let into the gallery: stays here");
  assert.ok(!ids.includes("reported1"), "a report open: stays here");
  for (const id of ["fresh1", "reported1"]) assert.equal((await call(`/api/v1/library/package/${id}`)).status, 404, id);
  assert.notEqual((await call("/api/v1/library/package/shown1")).status, 404);
});

test("an item published from a copy of another credits what it was made from, and a copy of that copy still names the first author", async (t) => {
  const { world, call } = await setup(t, { library: { users: { owner: { name: "Ada" } } } });
  await publishedItem(world, { id: "first1" });
  await publishedItem(world, { id: "child1" });
  await world.library.items.updateOne({ _id: "child1" }, { $set: { provenance: { forkedFrom: { itemId: "first1", version: 1, title: "Item first1" } } } });
  await publishedItem(world, { id: "grand1" });
  await world.library.items.updateOne({ _id: "grand1" }, { $set: { provenance: { forkedFrom: { itemId: "child1", version: 1, title: "Item child1" } } } });
  const child = (await call("/api/v1/library/package/child1")).body;
  assert.deepEqual(child.attribution.chain.map((link) => link.itemId), ["first1", "child1"]);
  assert.deepEqual([child.attribution.chain[0].author, child.attribution.chain[0].license], ["Someone", "CC-BY-4.0"]);
  // child1 carries no chain of its own here, so grand1 credits child1 only by its link; a chain kept on an item travels
  await world.library.items.updateOne({ _id: "child1" }, { $set: { attribution: { chain: child.attribution.chain.slice(0, 1), credits: [] } } });
  const grand = (await call("/api/v1/library/package/grand1")).body;
  assert.deepEqual(grand.attribution.chain.map((link) => link.itemId), ["first1", "child1", "grand1"]);
});

test("a person's public course: its package (it carries answers) goes only to a signed-in account, never cached in public; the catalog says so up front", async (t) => {
  const entry = { title: "C", course: { title: "C" }, steps: [] };
  const { world, call } = await setup(t, { library: { users: { owner: { name: "Ada" }, guestA: { isAnonymous: true }, probeA: { name: "Probe", probe: true } }, packages: () => ({ courseEntry: async () => entry }) } });
  await publishedItem(world, { id: "shown1", kind: "course", course: { visibility: "public", indexable: true } });
  const catalog = (await call("/api/v1/library/catalog?kind=course")).body.items;
  assert.equal(catalog.find((one) => one.id === "shown1").signIn, true);
  assert.equal(catalog.find((one) => one.id === "builtin-course-security-awareness")?.signIn, undefined, "Slatebox's own courses: open to anyone");
  const visitor = await call("/api/v1/library/package/shown1");
  assert.equal(visitor.status, 403);
  assert.equal(visitor.body.error.code, "sign_in_required");
  assert.notEqual(visitor.headers.get("cache-control"), "public, max-age=300, s-maxage=3600");
  for (const who of ["guestA", "probeA"]) {
    const { token } = await world.mint(["slates:read"], who);
    assert.ok([401, 403].includes((await call("/api/v1/library/package/shown1", { token })).status), who);
  }
  const { token } = await world.mint(["slates:read"], "owner");
  const signed = await call("/api/v1/library/package/shown1", { token });
  assert.equal(signed.status, 200);
  assert.deepEqual(signed.body.course.entry, entry);
  assert.ok(!String(signed.headers.get("cache-control") || "").startsWith("public"), "an account's copy is never kept by a shared cache");
  const counted = await world.library.counters.findOne({ _id: "fetch:coursePackage:shown1:owner" });
  assert.equal(counted.n, 1, "each fetch counted per account");
});

test("Admin › Library's settings over HTTP: an administrator sends the switch, the Cloud account, or both; never neither", async (t) => {
  const { world, call } = await setup(t);
  const sets = [];
  world.deps.librarySync = { set: async (input, userId) => { sets.push([input, userId]); return { on: true, locked: false, by: "admin", account: { set: input.cloudToken !== null, locked: false, by: "admin" } }; } };
  const { token } = await world.mint(["slates:read", "slates:write", "library:review"], "admin");
  const neither = await call("/api/v1/library/sync", { method: "POST", token, body: {} });
  assert.equal(neither.status, 400);
  const forget = await call("/api/v1/library/sync", { method: "POST", token, body: { cloudToken: null } });
  assert.equal(forget.status, 201);
  assert.equal(forget.body.account.set, false);
  assert.equal(JSON.stringify(forget.body).includes("sbx_"), false);
  await call("/api/v1/library/sync", { method: "POST", token, body: { on: false, cloudToken: "sbx_fake_token_for_tests" } });
  assert.deepEqual(sets, [[{ cloudToken: null }, "admin"], [{ on: false, cloudToken: "sbx_fake_token_for_tests" }, "admin"]]);
  const { token: other } = await world.mint(["slates:read", "slates:write", "library:review"], "owner");
  assert.equal((await call("/api/v1/library/sync", { method: "POST", token: other, body: { on: true } })).status, 403, "administrators only");
});
