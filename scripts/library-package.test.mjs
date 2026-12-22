// Library packages (server/library/package.mjs): one library item at one version in one portable file. Built and
// verified round trip; a changed byte is caught (digest and signature); pictures are inlined and rehosted; the limits
// hold; a newer format is refused; only known licenses pass; the attribution chain grows a link per server; and a
// built-in smart component, slate and presentation leave one library and land in a fresh one with the same structure.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import {
  ASSET_PREFIX, PACKAGE_FORMAT, PACKAGE_LIMITS, buildPackage, canonicalDigest, catalogEntryOf, checkSignature, inlineAssets, packageFileName,
  rehostAssets, signPackage, verifyPackage,
} from "../web/app/server/library/package.mjs";
import { createKeyRing, generateIssuerKey } from "../web/app/server/credentials/keys.mjs";
import { didDocument } from "../web/app/server/credentials/did.mjs";
import { seedShowcase } from "../web/app/server/library/showcase.mjs";
import { seedLibrarySlates } from "../web/app/server/library/slate-pack.mjs";
import { LIBRARY_LICENSES, licenseOnCopy, upstreamLine } from "../web/app/imports/api/common/library-model.mjs";
import { makeLibrary } from "./library-test-stores.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";

const appRequire = createRequire(new URL("../web/app/package.json", import.meta.url));
const { applyPlanToJSON } = appRequire("slateboxjs/operations");

const DID = "did:web:slatebox.test";
function keys() {
  const ring = createKeyRing({ current: generateIssuerKey({ id: "key-test" }) });
  const signer = ring.signer(DID);
  return { ring, signer: { did: DID, kid: ring.current.id, sign: (bytes) => signer.sign({ data: bytes }) }, document: didDocument(DID, ring.publicKeys()) };
}
const ITEM = { _id: "it1", kind: "slate", slug: "plan-it1", title: "Quarter plan", summary: "A plan", authorName: "Ada", license: "CC-BY-4.0", publishedAt: new Date("2026-11-01T00:00:00Z") };
const VERSION = { n: 3, content: { kind: "slate", slate: { options: { name: "Quarter plan" }, nodes: [{ options: { id: "n1", text: "Goals", image: "https://files.test/2026/11/01/u_ada_x.png" } }] } } };

test("a package is built, read back from its file and verified; its digest covers everything but the proof", async () => {
  const pkg = buildPackage({ item: ITEM, version: VERSION, origin: "https://app.slatebox.test/", did: DID });
  assert.equal(pkg.format, PACKAGE_FORMAT);
  assert.equal(pkg.version, 1);
  assert.deepEqual(pkg.item.version, 3);
  assert.equal(pkg.source.url, "https://app.slatebox.test/library/plan-it1");
  assert.deepEqual(pkg.license, { id: "CC-BY-4.0", url: LIBRARY_LICENSES["CC-BY-4.0"].url });
  assert.deepEqual(pkg.attribution.chain, [{ origin: "https://app.slatebox.test", itemId: "it1", version: 3, author: "Ada", license: "CC-BY-4.0", title: "Quarter plan" }]);
  assert.match(pkg.digest, /^sha256:[0-9a-f]{64}$/);
  const read = await verifyPackage(JSON.stringify(pkg));
  assert.equal(read.signature, "unsigned");
  assert.deepEqual(read.pkg, pkg);
  assert.equal(packageFileName(pkg), "quarter-plan-v3.slatebox.json");
  // what a catalog lists: no content
  assert.deepEqual(Object.keys(catalogEntryOf(pkg)).sort(), ["author", "digest", "itemId", "kind", "license", "origin", "summary", "title", "version"]);
});

test("a changed byte is caught: the digest, a picture's name, and a signature that no longer checks", async () => {
  const { signer, document } = keys();
  const pkg = await signPackage(buildPackage({ item: ITEM, version: VERSION, origin: "https://app.slatebox.test", did: DID }), signer);
  assert.equal(pkg.proof.did, DID);
  assert.equal(checkSignature(pkg, document), true);
  const known = async (did) => (did === DID ? document : null);
  assert.equal((await verifyPackage(pkg, { didDocumentFor: known })).signature, "verified");
  assert.equal((await verifyPackage(pkg)).signature, "unknown_signer", "an unknown signer is not trusted, nor refused");
  const edited = structuredClone(pkg);
  edited.content.slate.nodes[0].options.text = "Goals (edited)";
  await assert.rejects(verifyPackage(edited, { didDocumentFor: known }), { status: 422, code: "tampered" });
  // the digest made again over the edit: the signature no longer checks
  const resigned = { ...edited, digest: canonicalDigest(edited) };
  await assert.rejects(verifyPackage(resigned, { didDocumentFor: known }), { status: 422, code: "tampered" });
  // another server's key under the same DID does not check either
  const other = keys();
  assert.equal(checkSignature(pkg, other.document), false, "another key under the same name does not check");
  assert.equal(checkSignature({ ...pkg, proof: { ...pkg.proof, kid: "key-missing" } }, document), null, "no such key in that document");
});

test("uploaded pictures are inlined by content, kept once, and rehosted where the package lands; SVG and oversize stay links", async () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const files = {
    "https://files.test/a.png": { bytes: png, type: "image/png" },
    "https://files.test/b.png": { bytes: png, type: "image/png" },
    "https://files.test/c.svg": { bytes: Buffer.from("<svg/>"), type: "image/svg+xml" },
    "https://files.test/big.png": { bytes: Buffer.alloc(PACKAGE_LIMITS.assetBytes + 1), type: "image/png" },
  };
  const content = { kind: "slate", slate: { nodes: Object.keys(files).map((url, i) => ({ options: { id: `n${i}`, image: url } })), options: { background: { image: "https://elsewhere.test/x.png" } } } };
  const { content: inlined, assets } = await inlineAssets(content, { isAsset: (url) => url.startsWith("https://files.test/"), readAsset: async (url) => files[url] || null });
  assert.equal(Object.keys(assets).length, 1, "the same picture twice is kept once");
  const [hash] = Object.keys(assets);
  assert.equal(inlined.slate.nodes[0].options.image, ASSET_PREFIX + hash);
  assert.equal(inlined.slate.nodes[1].options.image, ASSET_PREFIX + hash);
  assert.equal(inlined.slate.nodes[2].options.image, "https://files.test/c.svg", "an SVG stays a link");
  assert.equal(inlined.slate.nodes[3].options.image, "https://files.test/big.png", "too large stays a link");
  assert.equal(inlined.slate.options.background.image, "https://elsewhere.test/x.png", "a picture of another site is left alone");
  const stored = [];
  const rehosted = await rehostAssets(inlined, assets, { store: async ({ bytes, type, hash: name }) => { stored.push({ size: bytes.length, type, name }); return `https://install.test/files/${name}.png`; } });
  assert.deepEqual(stored, [{ size: png.length, type: "image/png", name: hash }]);
  assert.equal(rehosted.slate.nodes[0].options.image, `https://install.test/files/${hash}.png`);
  // a package whose picture does not match its name is refused
  const pkg = buildPackage({ item: ITEM, version: { n: 1, content: inlined }, origin: "https://a.test", assets });
  const bad = structuredClone(pkg);
  bad.assets[hash].b64 = Buffer.from("different").toString("base64");
  bad.digest = canonicalDigest(bad);
  await assert.rejects(verifyPackage(bad), { status: 422, code: "tampered" });
  const svg = structuredClone(pkg);
  svg.assets[hash].type = "image/svg+xml";
  svg.digest = canonicalDigest(svg);
  await assert.rejects(verifyPackage(svg), { status: 400, code: "invalid_package" });
});

test("limits, a newer format, unknown kinds and licenses are refused before anything is read", async () => {
  const pkg = buildPackage({ item: ITEM, version: VERSION, origin: "https://a.test" });
  const redigest = (edit) => { const out = structuredClone(pkg); edit(out); out.digest = canonicalDigest(out); return out; };
  await assert.rejects(verifyPackage("x".repeat(PACKAGE_LIMITS.packageBytes + 1)), { status: 413, code: "too_large" });
  await assert.rejects(verifyPackage("not json"), { status: 400, code: "invalid_package" });
  await assert.rejects(verifyPackage(redigest((p) => { p.version = 2; })), { status: 422, code: "unsupported_version" });
  await assert.rejects(verifyPackage(redigest((p) => { p.format = "something-else"; })), { status: 400 });
  await assert.rejects(verifyPackage(redigest((p) => { p.item.kind = "recipe"; p.content.kind = "recipe"; })), { status: 400, code: "invalid_package" });
  await assert.rejects(verifyPackage(redigest((p) => { p.item.kind = "integration"; p.content.kind = "integration"; })), { status: 400, code: "invalid_package" });
  await assert.rejects(verifyPackage(redigest((p) => { p.license = { id: "All-Rights-Reserved" }; })), { status: 400, code: "invalid_package" });
  await assert.rejects(verifyPackage(redigest((p) => { p.content.kind = "presentation"; })), { status: 400, code: "invalid_package" });
  await assert.rejects(verifyPackage(redigest((p) => { p.item.kind = "course"; p.content.kind = "course"; })), { status: 400, code: "invalid_package" }, "a course package carries its course");
  for (const id of Object.keys(LIBRARY_LICENSES)) assert.ok(await verifyPackage(redigest((p) => { p.license = { id, url: LIBRARY_LICENSES[id].url }; })));
});

test("the attribution chain keeps every link, share-alike stays share-alike, and a copy says what it is based on", () => {
  const imported = { ...ITEM, _id: "here1", slug: "plan-here1", license: "CC-BY-SA-4.0", authorName: "Ada",
    provenance: { upstream: { origin: "https://app.slatebox.test", itemId: "it1", version: 3, author: "Ada", license: "CC-BY-SA-4.0", title: "Quarter plan" } },
    attribution: { author: "Ada", chain: [{ origin: "https://app.slatebox.test", itemId: "it1", version: 3, author: "Ada", license: "CC-BY-SA-4.0", title: "Quarter plan" }], credits: ["Photo: NASA, public domain"] } };
  const pkg = buildPackage({ item: imported, version: { n: 1, content: VERSION.content }, origin: "https://install.test" });
  assert.deepEqual(pkg.attribution.chain.map((link) => link.origin), ["https://app.slatebox.test", "https://install.test"]);
  assert.deepEqual(pkg.attribution.credits, ["Photo: NASA, public domain"]);
  assert.equal(licenseOnCopy("CC-BY-SA-4.0", "CC0-1.0"), "CC-BY-SA-4.0");
  assert.equal(licenseOnCopy("CC-BY-4.0", "CC0-1.0"), "CC0-1.0");
  assert.equal(licenseOnCopy(undefined), "CC-BY-4.0");
  assert.equal(upstreamLine(imported.provenance.upstream), "Based on Quarter plan by Ada (app.slatebox.test), CC BY-SA 4.0");
});

// ---- through the library core: a built-in component, slate and presentation leave one library and land in another ----

async function twoLibraries() {
  const signed = keys();
  const stored = [];
  const source = makeExecWorld();
  await source.libraryReady;
  const lib = source.library;
  const newId = (() => { let n = 0; return () => `seed${++n}`; })();
  await seedShowcase({ items: lib.items, versions: lib.versions, events: lib.events, newId });
  await seedLibrarySlates({ items: lib.items, versions: lib.versions, events: lib.events, newId, apply: applyPlanToJSON });
  const target = makeExecWorld({ library: { packages: () => ({ storeAsset: async (_p, asset) => { stored.push(asset.hash); return `https://install.test/files/${asset.hash}.png`; } }) } });
  await target.libraryReady;
  return { source, target, signed, stored };
}

test("round trip: a built-in smart component, a slate and a presentation land in a fresh library with their structure, rules, steps and attribution", async (t) => {
  const { source, target } = await twoLibraries();
  t.after(() => { source.close(); target.close(); });
  const pick = async (kind, predicate = () => true) => (await source.library.items.find({ kind, status: "published", origin: "builtin" }).toArray()).find(predicate);
  const component = await pick("component", (item) => item._id === "retro" || item.slug === "retro");
  const slate = await pick("slate");
  const presentation = await pick("presentation");
  assert.ok(component && slate && presentation);
  const visitor = { kind: "visitor" };
  for (const item of [component, slate, presentation]) {
    const pkg = await source.library.library.package(visitor, { itemId: item._id });
    const back = await verifyPackage(JSON.parse(JSON.stringify(pkg)));
    assert.equal(back.pkg.item.kind, item.kind);
    const owner = { kind: "person", userId: "owner", scopes: ["slates:read", "slates:write"] };
    const made = await target.library.library.importPackage(owner, { package: pkg, copy: true });
    assert.equal(made.status, "draft");
    assert.equal(made.kind, item.kind);
    assert.equal(made.upstream.itemId, item._id);
    assert.equal(made.upstream.origin, "https://slatebox.test");
    const landed = await target.library.items.findOne({ _id: made.itemId });
    assert.equal(landed.origin, "imported");
    assert.equal(landed.authorId, "owner");
    assert.equal(landed.authorName, "Slatebox", "the original author is credited");
    assert.equal(landed.license, "CC-BY-4.0");
    assert.deepEqual(landed.attribution.chain.map((link) => link.itemId), [item._id]);
    const sourceVersion = await source.library.versions.findOne({ itemId: item._id, n: item.publishedVersion });
    if (item.kind === "component") {
      assert.deepEqual(landed.draft.workshop.behaviour, sourceVersion.content.workshop.behaviour, "the board keeps its rules");
      assert.deepEqual(landed.draft.workshop.lanes ?? null, sourceVersion.content.workshop.lanes ?? null);
    } else {
      assert.equal(landed.draft.slate.nodes.length, sourceVersion.content.slate.nodes.length, "every note");
      assert.deepEqual(landed.draft.slate.nodes.map((node) => node.options?.text), sourceVersion.content.slate.nodes.map((node) => node.options?.text));
      if (item.kind === "presentation") assert.deepEqual(landed.draft.deck.viewpoints ?? landed.draft.deck.direction, sourceVersion.content.deck.viewpoints ?? sourceVersion.content.deck.direction, "the steps come along");
    }
    // the copy made at once is the importer's own slate, remembering where it came from
    assert.ok(made.copy.shareId);
    const copy = target.slates.find((row) => row.shareId === made.copy.shareId);
    assert.equal(copy.userId, "owner");
    assert.equal(copy.libraryOrigin.itemId, made.itemId);
    // nobody else sees the draft
    await assert.rejects(target.library.library.get({ kind: "person", userId: "other" }, { itemId: made.itemId }), { status: 404 });
  }
});

test("a field name this server does not store is refused in every part of a package, and an infographic made before they were slates too", async () => {
  const pkg = buildPackage({ item: ITEM, version: VERSION, origin: "https://a.test" });
  const parts = [(p) => p, (p) => p.item, (p) => p.source, (p) => p.license, (p) => p.attribution, (p) => p.content, (p) => p.content.slate.nodes[0].options];
  for (const part of parts) for (const name of ["$x", "a.b", "__proto__"]) {
    const out = JSON.parse(JSON.stringify(pkg));
    Object.defineProperty(part(out), name, { value: 1, enumerable: true, configurable: true, writable: true });
    out.digest = canonicalDigest(out);
    await assert.rejects(verifyPackage(out), { status: 400, code: "invalid_package" }, `${part} ${name}`);
  }
  // words with the same signs in a value are only words
  const words = JSON.parse(JSON.stringify(pkg));
  words.content.slate.nodes[0].options.text = "$5.00 a.b __proto__";
  words.digest = canonicalDigest(words);
  assert.equal((await verifyPackage(words)).signature, "unsigned");
  const old = { ...JSON.parse(JSON.stringify(pkg)), item: { ...pkg.item, kind: "infographic" }, content: { kind: "infographic", slate: { nodes: [], options: { $x: 1 } } } };
  old.digest = canonicalDigest(old);
  await assert.rejects(verifyPackage(old), { status: 400, code: "invalid_package" });
});
