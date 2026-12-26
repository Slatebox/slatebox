// The snapshot of the Slatebox library a self-hosted image carries (scripts/library-snapshot-build.mjs): every built-in
// public item is in it with a package that verifies, the catalog index never carries content or answers, Slatebox
// Cloud's DID document comes along for offline signature checks, and the image build refreshes it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { builtinPackages, buildSnapshot, SNAPSHOT_DIR, wholeSnapshot } from "./library-snapshot-build.mjs";
import { verifyPackage } from "../web/app/server/library/package.mjs";

const read = (file) => JSON.parse(readFileSync(new URL(file, `file://${SNAPSHOT_DIR}/`), "utf8"));

test("every built-in public item (smart components, slates, presentations, courses) is in the committed snapshot, each with a package that verifies", async () => {
  const { entries, packages } = await builtinPackages();
  const index = read("index.json");
  const carried = new Set(index.items.map((entry) => entry.id));
  const counts = {};
  for (const entry of entries) {
    counts[entry.kind] = (counts[entry.kind] || 0) + 1;
    assert.ok(carried.has(entry.id), `${entry.id} is missing from the snapshot: run node scripts/library-snapshot-build.mjs`);
  }
  // Restated (released 2026-12-06, owner/coordinator decision, train c11 t3): the 8 built-in infographics are no longer
  // held, so a self-hosted image carries them too. Restated (owner, 2026-12-06: publish everything on TEST): the 4 catalog
  // courses are no longer held either (6 courses), then catalog wave 2 and the deep AI track (13), then the tokenizer,
  // bigrams-to-MLP and evals courses (16, 2026-12-06).
  // Restated (catalog wave 3, 2026-12-06, owner-greenlit): six more built-in infographics (14).
  // Restated (native slates, 2026-12-07): the 14 built-in infographics are slates in the infographic format (27 slates).
  // Restated (site decks, 2026-12-07): the site plays every presentation in the app, so night-shift, trail-crew and
  // self-host join the six built-in presentations (9).
  // Restated (wave 4, 2026-12-08, corpus audit: teachers and agents): two more built-in infographics (16; 29 slates).
  // Restated (corpus additions, 2026-12-08): lateral reading for students, agents on a team canvas, a first week (19).
  // Restated (template library, 2026-12-11): twelve searched-for templates join the built-in slates (retro, sprint,
  // brainstorm, SWOT, lean canvas, story map, mind map, flowchart, journey map, agenda, decision log, RACI: 41 slates).
  assert.deepEqual(counts, { component: 31, slate: 41, presentation: 9, course: 19 });
  assert.equal(index.items.filter((entry) => entry.format === "infographic").length, 16, "the infographic slates keep their format");
  const files = new Set(readdirSync(`${SNAPSHOT_DIR}/packages`));
  for (const entry of index.items) {
    assert.ok(files.has(`${entry.id}.slatebox.json`), entry.id);
    const { pkg } = await verifyPackage(readFileSync(`${SNAPSHOT_DIR}/packages/${entry.id}.slatebox.json`, "utf8"));
    assert.equal(pkg.source.itemId, entry.id);
  }
  for (const [id, pkg] of Object.entries(packages)) assert.equal((await verifyPackage(pkg)).pkg.item.kind, entries.find((entry) => entry.id === id).kind);
});

test("the index lists, never carries: no content, no course source, no answers; Cloud's DID document is there", () => {
  const index = read("index.json");
  assert.equal(index.format, "slatebox-library-snapshot");
  for (const entry of index.items) for (const field of ["content", "course", "entry", "assets", "keys"]) assert.equal(entry[field], undefined, `${entry.id}.${field}`);
  const did = read("cloud-did.json");
  assert.equal(did.id, "did:web:slatebox.com");
  assert.ok(did.verificationMethod.every((method) => !/secret|private/i.test(JSON.stringify(method))));
});

test("a release takes nothing old: it fails when Cloud can't be read, a build without one keeps the last good copy", async () => {
  const out = mkdtempSync(join(tmpdir(), "library-snapshot-"));
  try {
    cpSync(SNAPSHOT_DIR, out, { recursive: true });
    const waited = [], asked = [], wait = async (seconds) => { waited.push(seconds); };
    const answer = (status, body) => ({ status, text: async () => JSON.stringify(body) });
    const did = answer(200, { id: "did:web:slatebox.com" });
    // answers in turn, the last one from then on
    const cloud = (catalog, pkg = [], dids = [did]) => {
      const next = (list) => (list.length > 1 ? list.shift() : list[0]);
      return async (url) => { asked.push(url); const what = next(url.includes("/catalog") ? catalog : url.includes("/package/") ? pkg : dids); if (what instanceof Error) throw what; return what; };
    };
    const down = answer(503, {}), ours = { id: "builtin-pros-cons", origin: "builtin" }, empty = answer(200, { items: [ours] }), one = answer(200, { items: [ours, { id: "somebodys", origin: "community" }] });
    await assert.rejects(buildSnapshot({ out, release: true, wait, get: cloud([answer(200, { items: [] })]) }), /lists no library item at all/);
    await assert.rejects(buildSnapshot({ out, release: true, wait, get: cloud([down]) }), /catalog answered 503/);
    assert.deepEqual(waited, [2, 10, 30], "tried four times");
    await assert.rejects(buildSnapshot({ out, release: true, wait, get: cloud([new TypeError("fetch failed")]) }), /fetch failed/);
    await assert.rejects(buildSnapshot({ out, release: true, wait, get: cloud([one], [down]) }), /package\/somebodys answered 503/);
    await assert.rejects(buildSnapshot({ out, release: true, wait, get: cloud([empty], [], [down]) }), /did\.json answered 503/);
    await assert.rejects(buildSnapshot({ out, release: true, offline: true }), /not --offline/);
    // one failure is no failure; an item taken back meanwhile, or one that does not verify, is left out
    const start = new Date().toISOString();
    assert.equal((await buildSnapshot({ out, release: true, wait, get: cloud([down, empty]) })).community, 0);
    const builtAt = () => JSON.parse(readFileSync(join(out, "index.json"), "utf8")).builtAt;
    const first = builtAt();
    assert.ok(first >= start, "a release's snapshot is of the day it is built, with nothing new in it too");
    await buildSnapshot({ out, wait, get: cloud([empty]) });
    assert.equal(builtAt(), first, "any other rebuild with nothing new leaves the file as it was");
    asked.length = 0;
    assert.equal((await buildSnapshot({ out, release: true, wait, get: cloud([one], [answer(404, {})]) })).community, 0);
    assert.equal(asked.filter((url) => url.includes("/package/")).length, 1, "a 404 is an answer");
    assert.equal((await buildSnapshot({ out, release: true, wait, get: cloud([one], [answer(200, { nonsense: true })]) })).community, 0);
    // no release: Cloud down, and the snapshot is made all the same
    assert.equal((await buildSnapshot({ out, wait, get: cloud([down], [], [down]) })).cloudDid, true);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("a snapshot is read back: each item it names, and each one Cloud lists, with a package that verifies", async () => {
  const out = mkdtempSync(join(tmpdir(), "library-whole-"));
  try {
    cpSync(SNAPSHOT_DIR, out, { recursive: true });
    const index = read("index.json"), [first, second] = index.items.map(({ id }) => id), file = (id) => join(out, "packages", `${id}.slatebox.json`);
    assert.equal(await wholeSnapshot(out, [first]), index.items.length, "however many they are");
    await assert.rejects(wholeSnapshot(out, [first, "somebodys"]), /missing or damaged: somebodys$/);
    writeFileSync(file(first), "");
    await assert.rejects(wholeSnapshot(out), new RegExp(`damaged: ${first}$`));
    cpSync(file(second), file(first));
    await assert.rejects(wholeSnapshot(out), new RegExp(`damaged: ${first}$`), "another item's package is not its own");
    rmSync(file(second));
    await assert.rejects(wholeSnapshot(out), new RegExp(`damaged: ${first}, ${second}$`));
    writeFileSync(join(out, "index.json"), JSON.stringify({ ...index, items: [] }));
    await assert.rejects(wholeSnapshot(out), /0 items/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("started as the image build starts it, in its own layout and through a linked folder, it makes a whole snapshot", () => {
  const root = mkdtempSync(join(tmpdir(), "library-layout-"));
  try {
    const here = (path) => fileURLToPath(new URL(path, import.meta.url));
    mkdirSync(join(root, "real/scripts"), { recursive: true });
    mkdirSync(join(root, "real/web"));
    symlinkSync(here("../web/app"), join(root, "real/web/app"));
    symlinkSync(join(root, "real"), join(root, "library"));
    for (const name of ["library-snapshot-build.mjs", "library-test-stores.mjs"]) cpSync(here(name), join(root, "real/scripts", name));
    const said = execFileSync(process.execPath, [join(root, "library/scripts/library-snapshot-build.mjs"), "--out", join(root, "out"), "--last", SNAPSHOT_DIR, "--offline"], { encoding: "utf8" });
    assert.match(said, /items \(\d+ built in/);
    assert.equal(readdirSync(join(root, "out/packages")).length, JSON.parse(readFileSync(join(root, "out/index.json"), "utf8")).items.length);
    assert.ok(existsSync(join(root, "out/cloud-did.json")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the image build refreshes the snapshot, and the server reads it from where the image puts it", () => {
  const dockerfile = readFileSync(new URL("../self-host/Dockerfile", import.meta.url), "utf8");
  assert.match(dockerfile, /FROM app-source AS library-snapshot\n[^]*?node \/library\/scripts\/library-snapshot-build\.mjs --out \/out [^\n]*\$\{RELEASE_VERSION:\+--release\}/);
  assert.match(dockerfile, /COPY --from=library-snapshot \/out\/ \/opt\/slatebox\/library-snapshot\//);
  const meteor = readFileSync(new URL("../web/app/server/library/package-meteor.js", import.meta.url), "utf8");
  assert.match(meteor, /'\/opt\/slatebox\/library-snapshot'/);
});
