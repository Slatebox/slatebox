// How large the receipt of an edit gets, and what its undo says. A receipt is one MongoDB document (16 MB at most), saved
// after the slate: it keeps a note's drawing only where the edit changed it, and past RECEIPT_MAX it is saved without what
// undo needs, so the edit still counts and every open canvas draws it. Undo then says so, and never takes an older edit
// back in its place. The last test saves the largest receipts in a real MongoDB (skipped where there is no mongod).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createRequire } from "node:module";
import { storedSize } from "../web/app/server/common/stored-size.mjs";
import { RECEIPT_MAX, restated, stepPlan, undoRecord } from "../web/app/server/actions/slate-undo-record.mjs";
import { find, ids, letEditDirectly, redo, sync, text, undo, without, world } from "./import-undo-world.mjs";
import { mongoUnavailable, openDatabase } from "./rooms-mongo.mjs";

const { validatePlan } = createRequire(new URL("../web/app/package.json", import.meta.url))("slateboxjs/operations");
const outline = (kb) => "M0 0" + "L1 1".repeat(kb * 256);
const stroke = (points) => ({ tool: "pen", size: 3, w: 700, h: 500, points: Array.from({ length: points }, (_, i) => [i % 700, (i * 7) % 500, 0.5]).flat() });

const art = (kb) => ({
  shape: "rectangle", svgContent: `<svg viewBox="0 0 10 10"><path d="${outline(kb)}"/></svg>`,
  artwork: { fit: "meet", align: "xMidYMid", tokens: {}, viewBox: [0, 0, 10, 10], v: 1 },
});

/** A world whose agent may edit directly, with these notes added to its slate. */
async function drawn(t, options = []) {
  const w = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  await letEditDirectly(w, agent);
  const slate = w.slate("demo");
  options.forEach((extra, i) => slate.nodes.push({
    options: { id: `d${i}`, text: `Drawn ${i}`, xPos: 300 * (i % 10), yPos: 400 + 200 * Math.floor(i / 10), width: 180, height: 100, ...extra },
    relationships: { associations: [] },
  }));
  return { w, agent, names: options.map((_, i) => `d${i}`) };
}
const edit = (w, who, ...operations) => w.registry.run(who, "slates.applyOperations", { shareId: "demo", expectedRevision: w.slate("demo").revision ?? 0, plan: { message: "Edit", operations } });
const change = (names, changes) => ({ kind: "update_nodes", target: { ids: names }, changes });
const stored = (w) => JSON.stringify(w.slate("demo").nodes);
const last = (w) => w.runRows.docs().filter((row) => row.undoable).at(-1);
const TOO_LARGE = { status: 409, code: "edit_too_large" };

const DRAWINGS = {
  "an outline of its own": { shape: "custom", vectorPath: outline(20) },
  "artwork": art(20),
  "a pen stroke": { borderColor: "#111111", ink: stroke(1500) },
};
for (const [what, options] of Object.entries(DRAWINGS)) {
  test(`new words or a new color on ${what}: the receipt keeps no copy of the drawing, and undo gives everything back`, async (t) => {
    const { w, agent, names } = await drawn(t, [options, options]);
    const was = stored(w);
    await edit(w, agent, change(names, { backgroundColor: "#ff0000", fontSize: 30, x: 40 }));
    const changed = stored(w);
    assert.notEqual(changed, was);
    assert.ok(storedSize(last(w)) < 12000, `${storedSize(last(w))} bytes`);
    assert.deepEqual((await undo(w, agent)).body.left, []);
    assert.equal(stored(w), was);
    assert.deepEqual((await redo(w, agent)).body.left, []);
    assert.equal(stored(w), changed);
    assert.deepEqual((await undo(w, agent)).body.left, []);
    assert.equal(stored(w), was);
  });
}

test("a drawing the edit changed is kept as it was and as it is, and one somebody changed since stays theirs", async (t) => {
  const { w, agent, names } = await drawn(t, [DRAWINGS["an outline of its own"], DRAWINGS.artwork]);
  const was = stored(w);
  await edit(w, agent, change(["d0"], { shape: "ellipse" }), change(["d1"], { artwork: { svg: '<svg viewBox="0 0 5 5"><circle r="2"/></svg>' } }));
  assert.notEqual(find(w, "d0").options.shape, "custom");
  assert.match(find(w, "d1").options.svgContent, /circle/);
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.equal(stored(w), was);

  await edit(w, agent, change(names, { text: "New" }));
  find(w, "d0").options.vectorPath = "M0,0 L9,0 L9,9 Z";
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.deepEqual([find(w, "d0").options.text, find(w, "d0").options.vectorPath], ["Drawn 0", "M0,0 L9,0 L9,9 Z"]);
});

test("a drawing the edit removed is kept whole", async (t) => {
  const { w, agent, names } = await drawn(t, Object.values(DRAWINGS));
  const was = stored(w);
  await edit(w, agent, { kind: "delete_nodes", target: { ids: names } });
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.equal(stored(w), was);
});

for (const [what, run] of Object.entries({
  "an edit": ({ w, agent, names }) => edit(w, agent, { kind: "delete_nodes", target: { ids: names } }),
  "a synced diagram": async ({ w, agent, names }) => { const base = await text(w, agent); return sync(w, agent, base, names.reduce((diagram, name) => without(diagram, `${name}[`), base)); },
})) {
  test(`${what} too large to take back is saved and drawn, undo says so every time, and the older edit stays`, async (t) => {
    const made = await drawn(t, Array.from({ length: 50 }, () => art(100)));
    const { w, agent } = made;
    await edit(w, agent, change(["welcome"], { text: "Older" }));
    const revision = w.slate("demo").revision;
    assert.equal((await run(made)).status, 201);
    assert.deepEqual(ids(w), ["welcome", "second"]);
    const receipt = last(w);
    assert.ok(storedSize(receipt) < RECEIPT_MAX);
    assert.ok(receipt.revision > revision && receipt.plan.operations.length, "an open canvas draws it");
    const now = stored(w);
    for (let ask = 0; ask < 2; ask += 1) await assert.rejects(undo(w, agent), (error) => {
      assert.deepEqual([error.status, error.code, error.details], [TOO_LARGE.status, TOO_LARGE.code, { edit: receipt._id }]);
      assert.match(error.message, /too large to take back.*Nothing was changed.*earlier version/s);
      return true;
    });
    assert.equal(stored(w), now);
    await assert.rejects(redo(w, agent), { status: 409, code: "nothing_to_redo" });
    // a newer edit goes back as ever, and then the large one is next again
    await edit(w, agent, change(["second"], { text: "Newer" }));
    assert.equal((await undo(w, agent)).status, 200);
    assert.equal(stored(w), now);
    await assert.rejects(undo(w, agent), TOO_LARGE);
    assert.equal(find(w, "welcome").options.text, "Older");
  });
}

test("an agent whose edits are suggestions is told so when nothing of its own can go back, before and after it undid a sync", async (t) => {
  const w = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const refused = { status: 409, code: "needs_direct_edit" };
  await assert.rejects(undo(w, agent), refused);
  await assert.rejects(redo(w, agent), refused);
  const base = await text(w, agent);
  await sync(w, agent, base, without(base, "second"));
  assert.equal((await undo(w, agent)).status, 200);
  await assert.rejects(undo(w, agent), refused);
  assert.equal((await redo(w, agent)).status, 200);
});

// A server from before receipts kept what was removed as it was stored finds no note in such a receipt, would take the edit
// for one already taken back, and go on to the one before it. The receipt holds two settings no plan may write, one for
// undo and one for redo, so that server's own plan is refused whole and changes nothing.
test("a receipt an older server cannot read is one it refuses, for undo and for redo", () => {
  const olderSteps = (settings, direction) => {
    const [from, to] = direction === "undo" ? ["after", "before"] : ["before", "after"];
    return Object.fromEntries(Object.entries(settings).filter(([, part]) => (part[from] ?? null) === null).map(([key, part]) => [key, part[to]]));
  };
  const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 100 }, relationships: { associations: [] } });
  const full = { nodes: [note("a"), note("b")] }, less = { nodes: [note("a")] };
  const removed = undoRecord(full, less);
  const undone = restated(undoRecord(less, full), full, less, "undo");
  for (const record of [removed, undone]) for (const direction of ["undo", "redo"]) {
    const changes = olderSteps(record.settings, direction);
    assert.equal(Object.keys(changes).length, 1);
    assert.equal(validatePlan({ message: "Undo", operations: [{ kind: "update_slate", changes }] }, { unset: true }).valid, false);
  }
  // this server reads past them, and a receipt an older one reads rightly has none
  assert.deepEqual([stepPlan(removed, less, "undo").left, stepPlan(removed, less, "undo").rest], [[], []]);
  assert.deepEqual(undoRecord(full, { nodes: [note("a"), { ...note("b"), options: { ...note("b").options, text: "New" } }] }).settings, {});
});

test("the size of a document as MongoDB stores it is never counted too small", () => {
  assert.equal(storedSize({}), 5);
  assert.equal(storedSize({ a: "é" }), 5 + 3 + 4 + 2 + 1);
  assert.ok(storedSize({ points: Array(1000).fill([1, 2]) }) > 20000);
});

const skip = mongoUnavailable();
let database;
before(async () => { if (!skip) database = await openDatabase("slatebox_undo_size_"); });
after(async () => { await database?.close(); });

test("the largest receipts, and those of their undo, are saved by a real MongoDB", { skip }, async (t) => {
  const { db } = database;
  const real = db.collection("slateOperationRuns");
  const sizeOf = async (selector) => (await real.aggregate([{ $match: selector }, { $project: { size: { $bsonSize: "$$ROOT" } } }]).toArray()).map(({ size }) => size);
  const saving = (w) => {
    const insert = w.deps.operationRuns.insertAsync, update = w.deps.operationRuns.updateAsync;
    w.deps.operationRuns.insertAsync = async (row) => { await real.insertOne({ ...row }); return insert(row); };
    w.deps.operationRuns.updateAsync = async (selector, set) => { await real.updateOne({ slateId: w.slate("demo")._id, revision: w.runRows.docs().find((row) => row._id === selector._id)?.revision }, set); return update(selector, set); };
  };
  const cases = {
    // 8.8 MB of drawings: every note gets a new color, then the diagram drops them all
    outlines: Array.from({ length: 100 }, () => ({ shape: "custom", vectorPath: outline(90) })),
    // just under the limit, in the kinds that take the most room for their length
    strokes: Array.from({ length: 60 }, () => ({ borderColor: "#111111", ink: stroke(1500) })),
    artwork: Array.from({ length: 38 }, () => art(100)),
  };
  for (const [name, options] of Object.entries(cases)) {
    const { w, agent, names } = await drawn(t, options);
    saving(w);
    const slateId = w.slate("demo")._id;
    const was = stored(w);
    assert.equal((await edit(w, agent, change(names, { fontSize: 30 }))).status, 201, name);
    assert.equal((await undo(w, agent)).status, 200, name);
    assert.equal(stored(w), was, name);
    assert.equal((await edit(w, agent, { kind: "delete_nodes", target: { ids: names } })).status, 201, name);
    if (name === "outlines") await assert.rejects(undo(w, agent), TOO_LARGE);
    else {
      assert.equal((await undo(w, agent)).status, 200, name);
      assert.equal(stored(w), was, name);
    }
    const sizes = await sizeOf({ slateId });
    t.diagnostic(`${name}: ${sizes.map((size) => (size / 1048576).toFixed(1)).join(", ")} MB`);
    for (const row of w.runRows.docs()) {
      const { _id, ...rest } = row;
      const [size] = await sizeOf({ slateId, revision: row.revision, createdAt: row.createdAt });
      assert.ok(storedSize(rest) + 40 >= size, `${name}: counted ${storedSize(rest)}, stored ${size}`);
    }
  }
});
