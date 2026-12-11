// The snapshot of the Slatebox library a self-hosted image carries (scripts/library-snapshot-build.mjs): every built-in
// public item is in it with a package that verifies, the catalog index never carries content or answers, Slatebox
// Cloud's DID document comes along for offline signature checks, and the image build refreshes it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { builtinPackages, SNAPSHOT_DIR } from "./library-snapshot-build.mjs";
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

test("the image build refreshes the snapshot, and the server reads it from where the image puts it", () => {
  const stage = readFileSync(new URL("../self-host/stage-image.sh", import.meta.url), "utf8");
  assert.match(stage, /node "\$app\/scripts\/library-snapshot-build\.mjs" --out "\$stage\/self-host\/rootfs\/opt\/slatebox\/library-snapshot"/);
  const meteor = readFileSync(new URL("../web/app/server/library/package-meteor.js", import.meta.url), "utf8");
  assert.match(meteor, /'\/opt\/slatebox\/library-snapshot'/);
});
