// Taking back a diagram synced onto its slate puts back what it removed exactly as it was stored: a note no agent's
// plan could write (a thin divider, a very wide frame, a font or a fill of its own), every line between two notes with
// its words, a line at a locked note. One part that cannot go back never stops the rest and is always named, an older
// sync is never taken back in the last one's place, and nothing goes back that the sync did not take.
import assert from "node:assert/strict";
import { test } from "node:test";
import { appliesToCanvas, runFields } from "../web/app/imports/api/common/slate-operation-runs.mjs";
import { drawPutBack, putBackPackages } from "../web/app/imports/api/client/drawPutBack.mjs";
import { restated, stepPlan, undoRecord } from "../web/app/server/actions/slate-undo-record.mjs";
import { orderWith } from "../web/app/server/actions/slate-put-back.mjs";
import { applyPlanToJSON, find, ids, letEditDirectly, lines, redo, sync, text, undo, without, world } from "./import-undo-world.mjs";

const box = (id, x, y, extra = {}) => ({ options: { id, text: id, xPos: x, yPos: y, width: 180, height: 100, ...extra }, relationships: { associations: [] } });
const nodes = (w) => w.slate("demo").nodes;
const stored = (w) => JSON.stringify(nodes(w));
const agentOf = (w) => w.principalFor(["slates:read", "slates:write"]);
const lineOf = (w, id) => nodes(w).flatMap((node) => node.relationships.associations).find((line) => line.id === id);

// The limits an agent's plan meets (slateboxjs/operations keys/node.ts, keys/connector.ts), each passed by a person's note.
const PAST_THE_LIMITS = {
  "a thin divider": { width: 900, height: 6 },
  "a note 12 by 12": { width: 12, height: 12 },
  "a frame wider than 5000": { width: 6000 },
  "a note taller than 5000": { height: 7200.5 },
  "a font size of 700": { fontSize: 700 },
  "a font size under 1": { fontSize: 0.5 },
  "a font the list does not have": { fontFamily: "My Font" },
  "a gradient fill": { backgroundColor: "90-#fff-#000" },
  "a border of 140": { borderWidth: 140 },
  "a turn of 540 degrees": { rotate: { rotationAngle: 540 } },
  "words past 10,000 characters": { text: "word ".repeat(2400).trim() },
  "a place past a million": { xPos: 1500000, yPos: -2000000 },
  "an effect of its own": { filters: { vect: "glitter", text: null } },
  "an outline no shape list has": { shape: "custom", vectorPath: "M0,0 L10,0 L10,10 Z nonsense" },
};

for (const [what, options] of Object.entries(PAST_THE_LIMITS)) {
  test(`${what} comes back with everything else the sync removed`, async (t) => {
    const w = world(t);
    const agent = await agentOf(w);
    nodes(w).push(box("odd", 0, 600, options), box("n3", 300, 600), box("n4", 600, 600));
    nodes(w)[2].relationships.associations.push({ id: "odd->n3", parentId: "odd", childId: "n3", label: "next", lineWidth: 3 });
    const was = stored(w);
    const base = await text(w, agent);
    const synced = await sync(w, agent, base, 'flowchart LR\n  welcome["Welcome!"]\n');
    assert.deepEqual([...synced.body.deleted].sort(), ["n3", "n4", "odd", "second"]);
    const back = await undo(w, agent);
    assert.equal(back.status, 200);
    assert.deepEqual(back.body.left, []);
    assert.equal(back.body.message, "Undid your last edit.");
    assert.equal(stored(w), was);
    // and the sync can be made again, and taken back again
    assert.deepEqual((await redo(w, agent)).body.left, []);
    assert.deepEqual(ids(w), ["welcome"]);
    assert.deepEqual((await undo(w, agent)).body.left, []);
    assert.equal(stored(w), was);
    await assert.rejects(undo(w, agent), { status: 409, code: "needs_direct_edit" });
    // what every page draws is a plan the engine takes, whatever it holds
    for (const run of w.runRows.docs().filter((row) => row.stepOf?.undo && row.plan.operations.length))
      assert.doesNotThrow(() => applyPlanToJSON({ options: {}, nodes: [box("welcome", 0, 0)] }, run.plan, { replay: true }));
  });
}

test("a note stored before a save made every fill one a canvas draws comes back as a save writes it now, and the sync can be made again", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  nodes(w).push(box("old", 0, 600, { backgroundColor: null, somethingOld: { kept: null } }));
  const was = nodes(w).map((node) => structuredClone(node));
  was.at(-1).options.backgroundColor = "#ffffff";
  const base = await text(w, agent);
  const synced = await sync(w, agent, base, without(base, "old"));
  assert.deepEqual(synced.body.deleted, ["old"]);
  for (let step = 0; step < 2; step += 1) {
    assert.deepEqual((await undo(w, agent)).body.left, []);
    assert.equal(stored(w), JSON.stringify(was));
    assert.deepEqual((await redo(w, agent)).body.left, []);
    assert.equal(find(w, "old"), undefined);
  }
});

test("a value past the limits that the sync changed on a note that stays goes back as it was", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  Object.assign(find(w, "welcome").options, { text: "word ".repeat(2400).trim(), shape: "roundedrectangle", vectorPath: "M5,0 H95 Z", shapeHint: "rect", fillRule: "evenodd" });
  Object.assign(nodes(w)[0].relationships.associations[0], { label: "y".repeat(900) });
  const was = stored(w);
  const base = await text(w, agent);
  const synced = await sync(w, agent, base, 'flowchart LR\n  welcome{"Short"}\n  second["Second"]\n  welcome -->|"ok"| second\n');
  assert.deepEqual([...synced.body.updated].sort(), ["welcome", "welcome->second"]);
  assert.notEqual(stored(w), was);
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.equal(stored(w), was);
  // an open page is told the words no plan can hold
  const told = w.runRows.docs().map((run) => run.putBack).find(Boolean);
  assert.equal(told.changed[0].options.text, find(w, "welcome").options.text);
  assert.equal(told.relined[0].changes.label, "y".repeat(900));
});

test("every line between the same two notes comes back with its words, in its place", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  nodes(w).push(box("third", 0, 600));
  const [first] = find(w, "welcome").relationships.associations;
  find(w, "welcome").relationships.associations = [
    { ...first, label: "main path" },
    { id: "welcome->third", parentId: "welcome", childId: "third", label: "stays" },
    { id: "welcome->second~2", parentId: "welcome", childId: "second", label: "backup path", lineDash: "dashed" },
    { id: "mine", parentId: "welcome", childId: "second", label: "", lineColor: "#ff0000" },
  ];
  find(w, "second").relationships.associations.push({ id: "second->welcome", parentId: "second", childId: "welcome", label: "and back" });
  const was = stored(w);
  // the note goes, and its five lines with it
  const base = await text(w, agent);
  await sync(w, agent, base, without(base, "second"));
  assert.deepEqual(lines(w), ["welcome->third"]);
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.equal(stored(w), was);
  // only the lines go
  const synced = await sync(w, agent, base, base.split("\n").filter((line) => !/second/.test(line) || /\[/.test(line)).join("\n"));
  assert.deepEqual(synced.body.deleted, []);
  assert.deepEqual(lines(w), ["welcome->third"]);
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.equal(stored(w), was);
});

test("a sync takes or rewords the line the diagram names, never the one the other way or the one beside it", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  const [first] = find(w, "welcome").relationships.associations;
  find(w, "welcome").relationships.associations = [{ ...first, label: "there" }, { id: "beside", parentId: "welcome", childId: "second", label: "beside" }];
  find(w, "second").relationships.associations.push({ id: "second->welcome", parentId: "second", childId: "welcome", label: "back" });
  const was = stored(w);
  const base = await text(w, agent);
  await sync(w, agent, base, base.replace("there", "onward"));
  assert.deepEqual(["welcome->second", "beside", "second->welcome"].map((id) => lineOf(w, id).label), ["onward", "beside", "back"]);
  await undo(w, agent);
  assert.equal(stored(w), was);
  await sync(w, agent, base, without(base, "back"));
  assert.deepEqual(lines(w), ["welcome->second", "beside"]);
  await undo(w, agent);
  assert.equal(stored(w), was);
});

test("a line at a locked note comes back when the sync removed it, with the note at its other end or alone", async (t) => {
  for (const [locked, only] of [["welcome", false], ["welcome", true], ["second", true]]) {
    const w = world(t);
    const agent = await agentOf(w);
    find(w, locked).options.isLocked = true;
    find(w, "welcome").relationships.associations[0].label = "leads to";
    const was = stored(w);
    const base = await text(w, agent);
    const edited = only ? base.split("\n").filter((line) => !/-->/.test(line)).join("\n") : without(base, "second");
    await sync(w, agent, base, edited);
    assert.deepEqual(lines(w), []);
    assert.deepEqual((await undo(w, agent)).body.left, [], `${locked} locked`);
    assert.equal(stored(w), was);
  }
});

test("a line at a note somebody locked after the sync comes back too", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  const base = await text(w, agent);
  await sync(w, agent, base, without(base, "second"));
  find(w, "welcome").options.isLocked = true;
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.deepEqual(lines(w), ["welcome->second"]);
  assert.equal(find(w, "welcome").options.isLocked, true);
});

test("a locked note the diagram drops or rewords stays, and the sync's answer says so", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  find(w, "second").options.isLocked = true;
  nodes(w).push(box("third", 0, 600));
  const was = JSON.stringify(find(w, "second"));
  const base = await text(w, agent);
  for (const mode of ["preview", "save"]) {
    const { body } = await w.registry.run(agent, "slates.importMermaid", { shareId: "demo", sync: true, base, mermaid: without(without(base, "second"), "third"), mode });
    assert.deepEqual(body.deleted, ["third"], mode);
    assert.deepEqual(body.kept, ["second"], mode);
    assert.match(body.message, /1 note removed.*1 locked note stayed/, mode);
    assert.deepEqual(body.warnings, ['"Second" (second) is locked, so it stayed as it is.'], mode);
  }
  assert.deepEqual(ids(w), ["welcome", "second"]);
  assert.deepEqual(lines(w), ["welcome->second"], "with its line");
  assert.equal(JSON.stringify(find(w, "second")), was);
  // reworded, and nothing else to do: said, and nothing is saved
  const at = w.slate("demo").revision;
  const now = await text(w, agent);
  const reworded = await sync(w, agent, now, now.replace("Second", "Deux"));
  assert.deepEqual([reworded.body.updated, reworded.body.kept, reworded.body.revision], [[], ["second"], at]);
  assert.match(reworded.body.message, /1 locked note stayed/);
  // a line the diagram draws from it is not drawn, and that is said
  const joined = await sync(w, agent, now, `${now}\n  second --> welcome`);
  assert.deepEqual(joined.body.warnings, ["The line second → welcome was not drawn: second is locked."]);
  assert.equal(joined.body.lines, 0);
});

test("a note somebody locks while the sync is being saved stays, and the answer says so", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  const base = await text(w, agent);
  const save = w.deps.saveCore.save;
  w.deps.saveCore.save = (request) => { find(w, "second").options.isLocked = true; return save(request); };
  const { body } = await sync(w, agent, base, without(base, "second"));
  assert.deepEqual([body.deleted, body.kept], [[], ["second"]]);
  assert.match(body.message, /1 locked note stayed/);
  assert.deepEqual(ids(w), ["welcome", "second"]);
});

test("a sync somebody took back by hand has nothing left: undo says so, and takes an older one back only when asked again", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  const first = await text(w, agent);
  await sync(w, agent, first, first.replace("Second", "Deux"));
  const before = structuredClone(nodes(w));
  const second = await text(w, agent);
  await sync(w, agent, second, without(second, "second"));
  w.slate("demo").nodes = structuredClone(before);
  const at = w.slate("demo").revision;
  await assert.rejects(undo(w, agent), (error) => {
    assert.deepEqual([error.status, error.code], [409, "nothing_to_undo"]);
    assert.match(error.message, /nothing left to take back.*Nothing was changed.*Call again to take back the edit before it/);
    return true;
  });
  assert.equal(w.slate("demo").revision, at);
  assert.equal(find(w, "second").options.text, "Deux", "the older sync stands");
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.equal(find(w, "second").options.text, "Second");
  await assert.rejects(undo(w, agent), { code: "needs_direct_edit" });
});

test("undo twice takes back two syncs, newest first, and the slate is what it was before both", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  nodes(w).push(box("rule", 0, 500, { width: 900, height: 6 }), box("third", 300, 600));
  const start = stored(w);
  const one = await text(w, agent);
  await sync(w, agent, one, without(one, "rule").replace("Second", "Deux"));
  const middle = stored(w);
  const two = await text(w, agent);
  await sync(w, agent, two, without(two, "second") + "\n  added --> third\n");
  await undo(w, agent);
  assert.equal(stored(w), middle);
  await undo(w, agent);
  assert.equal(stored(w), start);
  await redo(w, agent);
  assert.equal(stored(w), middle);
});

test("a long import's own receipts never hide the sync after it, and its redo is not blocked by itself", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  await letEditDirectly(w, agent); // (its import is saved then, not suggested)
  const many = Array.from({ length: 60 }, (_, k) => `  n${k} --> n${k + 1}`).join("\n");
  await w.registry.run(agent, "slates.importMermaid", { shareId: "demo", mermaid: `flowchart LR\n${many}\n` });
  const drawn = stored(w);
  const base = await text(w, agent);
  await sync(w, agent, base, without(base, "second"));
  await undo(w, agent);
  assert.equal(stored(w), drawn);
  await undo(w, agent);
  assert.deepEqual(ids(w), ["welcome", "second"]);
  assert.deepEqual((await redo(w, agent)).body.left, []);
  assert.equal(stored(w), drawn);
});

test("what somebody did since stays: each part that does not go back is named, and the rest goes back", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  nodes(w).push(box("rule", 0, 500, { height: 6 }), box("third", 300, 600), box("fourth", 600, 600));
  find(w, "third").relationships.associations.push({ id: "third->fourth", parentId: "third", childId: "fourth", label: "a" }, { id: "third->rule", parentId: "third", childId: "rule", label: "b" });
  const rule = JSON.stringify(find(w, "rule"));
  const base = await text(w, agent);
  await sync(w, agent, base, without(without(without(base, "rule"), "third"), "second").replace("Welcome!", "Hi"));
  // Somebody rewords the note, draws "second" again, and deletes "fourth".
  find(w, "welcome").options.text = "Mine";
  nodes(w).push(box("second", 5, 5, { text: "Mine too" }));
  w.slate("demo").nodes = nodes(w).filter((node) => node.options.id !== "fourth");
  const { body } = await undo(w, agent);
  assert.deepEqual(body.left, [
    { kind: "note", id: "welcome", key: "text", reason: "changed since by someone else" },
    { kind: "note", id: "second", reason: "changed since by someone else" },
    { kind: "connection", id: "third->fourth", reason: "a note at its end was removed since" },
  ]);
  assert.match(body.message, /3 parts were left as they are now: see left/);
  assert.deepEqual([find(w, "welcome").options.text, find(w, "second").options.text], ["Mine", "Mine too"]);
  assert.equal(JSON.stringify(find(w, "rule")), rule);
  assert.equal(lineOf(w, "third->rule").label, "b");
  assert.equal(lineOf(w, "third->fourth"), undefined);
});

test("only what the caller's own sync removed is written back: another caller, and a slate they can no longer edit, are refused", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  const base = await text(w, agent);
  await sync(w, agent, base, without(base, "second"));
  const kept = stored(w);
  await assert.rejects(undo(w, await agentOf(w)), { code: "needs_direct_edit" });
  const { userId } = w.slate("demo");
  w.slate("demo").userId = "somebody-else";
  await assert.rejects(undo(w, agent), (error) => error.status === 403 || error.status === 404);
  assert.equal(stored(w), kept);
  w.slate("demo").userId = userId;
  assert.deepEqual((await undo(w, agent)).body.left, []);
});

test("a save that lands while the undo is being made is kept: a note somebody just drew again is left alone", async (t) => {
  const w = world(t);
  const agent = await agentOf(w);
  const base = await text(w, agent);
  nodes(w).push(box("rule", 0, 500, { height: 6 }));
  const withRule = await text(w, agent);
  await sync(w, agent, withRule, without(without(withRule, "rule"), "second"));
  assert.notEqual(base, withRule);
  const save = w.deps.saveCore.save;
  w.deps.saveCore.save = (request) => { nodes(w).push(box("second", 1, 2, { text: "Just drawn" })); return save(request); };
  const { body } = await undo(w, agent);
  assert.deepEqual(body.left.map(({ kind, id }) => [kind, id]), [["note", "second"]]);
  assert.equal(find(w, "second").options.text, "Just drawn");
  assert.equal(find(w, "rule").options.height, 6);
});

// ---- the pieces, on their own ---------------------------------------------------------------------------------------

test("an edit recorded before stored copies were kept is still taken back by a plan; what no plan can write is named", () => {
  const at = (id, extra) => ({ id, text: id, shape: "rectangle", x: 0, y: 0, width: 100, height: 100, ...extra });
  const record = { notes: { good: { before: at("good"), after: null }, thin: { before: at("thin", { height: 1 }), after: null } }, connectors: {}, settings: {} };
  const step = stepPlan(record, { nodes: [] }, "undo");
  assert.deepEqual(step.rest.flatMap((op) => op.ids), ["good"]);
  assert.deepEqual(step.left, [{ kind: "note", id: "thin", reason: "could not be put back" }]);
  assert.deepEqual(step.exact.notes, []);
});

test("a record keeps one copy of what an edit took away", () => {
  const before = { nodes: [box("a", 0, 0, { svgContent: "x".repeat(5000) }), box("b", 0, 0)] };
  const record = undoRecord(before, { nodes: [before.nodes[1]] });
  assert.ok(JSON.stringify(record).length < 6000);
  const undone = restated(record, { nodes: [before.nodes[1]] }, before, "undo");
  assert.deepEqual(undone.notes, record.notes);
});

test("a line an edit moved to other notes goes back to where it was, in its place", () => {
  const line = (id, parentId, childId) => ({ id, parentId, childId, label: id });
  const slate = { options: {}, nodes: [box("a", 0, 0), box("b", 300, 0), box("c", 600, 0)] };
  slate.nodes[0].relationships.associations = [line("one", "a", "b"), line("two", "a", "c"), line("three", "a", "b")];
  const after = applyPlanToJSON(slate, { message: "Move", operations: [{ kind: "update_connections", connectionIds: ["two"], changes: { fromNote: "b" } }] }).slate;
  assert.equal(after.nodes[1].relationships.associations[0].id, "two");
  const step = stepPlan(undoRecord(slate, after), after, "undo");
  assert.deepEqual([step.left, step.exact.changedLines.length], [[], 1]);
});

test("things put back in a list go where they were, and what came since keeps its place", () => {
  assert.deepEqual(orderWith(["a", "c"], ["b", "d"], ["a", "b", "c", "d"]), ["a", "b", "c", "d"]);
  assert.deepEqual(orderWith(["c", "new"], ["a", "b", "d"], ["a", "b", "c", "d"]), ["a", "b", "c", "d", "new"]);
  assert.deepEqual(orderWith(["new"], ["b", "a"], ["a", "b"]), ["a", "b", "new"]);
  assert.deepEqual(orderWith(["c", "a"], ["b"], ["a", "b", "c"]), ["b", "c", "a"]);
});

test("an open page draws what was put back as it was stored; a reader is sent the plan alone", async () => {
  const putBack = { notes: [{ id: "rule", height: 6 }], lines: [{ id: "a->b~2", parentId: "a", childId: "b", label: "backup" }], changed: [], relined: [{ id: "x", parentId: "a", changes: { label: "long" } }], order: ["rule", "a"] };
  assert.equal(runFields(true).putBack, 1);
  assert.equal(runFields(false).putBack, undefined);
  assert.equal(appliesToCanvas({ _id: "r", plan: { operations: [] }, putBack }), true);
  const { notes, then } = putBackPackages(putBack);
  assert.deepEqual(notes, [{ type: "onNodeAdded", data: { nodeOptions: { id: "rule", height: 6 } } }]);
  assert.deepEqual(then.map(({ type }) => type), ["addRelationship", "onLinePropertiesChanged", "onNodeToFront"]);
  // lines are drawn once the notes are, as somebody else's change, and nothing is sent
  const seen = [];
  let ready;
  const slate = {
    nodes: { one: () => ({ ready: new Promise((resolve) => { ready = resolve; }) }) },
    collab: { invoke: (packages) => seen.push(...packages.map(({ type }) => type)), send: () => assert.fail("nothing is sent") },
    othersChange: (draw) => { seen.push("others"); return draw(); },
  };
  const drawn = drawPutBack({ slate, putBack, as: "others" });
  assert.deepEqual(seen, ["others", "onNodeAdded"]);
  ready();
  await drawn;
  assert.deepEqual(seen.slice(2), ["addRelationship", "onLinePropertiesChanged", "onNodeToFront"]);
  // the receipts after the first say nothing more
  assert.deepEqual(putBackPackages({}), { notes: [], then: [] });
});

test("one note or line an open page can't draw stops none of the others, nor the lines after them", async (t) => {
  t.mock.method(console, "warn", () => {});
  const note = (id) => ({ id, height: 60 });
  const line = (id, parentId, childId) => ({ id, parentId, childId });
  const drawn = [];
  const slate = {
    // "bad" is refused as it is made, "late" when its words are drawn
    nodes: { one: (id) => (id === "bad" ? undefined : { ready: id === "late" ? Promise.reject(new Error("no font")) : Promise.resolve() }) },
    collab: { invoke: (packages) => { for (const { type, data } of packages) { const id = data.nodeOptions?.id ?? data.id; if (data.nodeOptions?.id === "bad" || id === "a->bad") throw new Error("cannot be drawn"); drawn.push(`${type} ${id}`); } } },
  };
  const putBack = { notes: ["bad", "late", "good"].map(note), lines: [line("a->bad", "a", "bad"), line("a->good", "a", "good")], changed: [{ id: "a", options: { text: "Plan" } }], relined: [], order: ["a", "late", "good"] };
  await drawPutBack({ slate, putBack, as: "others" });
  assert.deepEqual(drawn, ["onNodeAdded late", "onNodeAdded good", "onNodeTextChanged a", "addRelationship a->good", "onNodeToFront bad"], "the order is of all the notes, whichever the package names");
});

test("a note or line somebody deleted between an undo and a redo is theirs: neither brings it back, and the answer lists it", async (t) => {
  const drop = (w, id) => {
    w.slate("demo").nodes = w.slate("demo").nodes.filter((node) => node.options.id !== id);
    for (const node of w.slate("demo").nodes) node.relationships.associations = node.relationships.associations.filter((line) => line.childId !== id);
  };
  const since = (kind, id) => ({ kind, id, reason: "changed since by someone else" });

  // a note the sync removed: back with the undo, then deleted by a person
  let w = world(t), agent = await w.principalFor(["slates:read", "slates:write"]);
  w.slate("demo").nodes.push(box("b", 0, 300), box("c", 300, 300));
  let base = await text(w, agent);
  await sync(w, agent, base, without(without(base, "b["), "c["));
  await undo(w, agent);
  const b = structuredClone(find(w, "b"));
  drop(w, "b");
  assert.deepEqual((await redo(w, agent)).body.left, []);
  assert.deepEqual((await undo(w, agent)).body.left, [since("note", "b")]);
  assert.deepEqual(ids(w), ["welcome", "second", "c"]);
  // still theirs a step later, until somebody puts it there again: then the edit's redo takes it, as before
  await redo(w, agent);
  assert.deepEqual((await undo(w, agent)).body.left, [since("note", "b")]);
  w.slate("demo").nodes.push(b);
  assert.deepEqual((await redo(w, agent)).body.left, []);
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.ok(ids(w).includes("b"));

  // a note the sync added, deleted by a person before the undo
  w = world(t); agent = await w.principalFor(["slates:read", "slates:write"]);
  base = await text(w, agent);
  await sync(w, agent, base, `${base}\n  p["P"]\n  q["Q"]\n`);
  drop(w, "p");
  await undo(w, agent);
  assert.deepEqual((await redo(w, agent)).body.left, [since("note", "p")]);
  assert.deepEqual(ids(w), ["welcome", "second", "q"]);

  // the same when the undo had nothing else to change, and when it left the note because somebody had changed it
  w = world(t); agent = await w.principalFor(["slates:read", "slates:write"]);
  base = await text(w, agent);
  await sync(w, agent, base, `${base}\n  p["P"]\n  q["Q"]\n`);
  drop(w, "p");
  find(w, "q").options.text = "Mine";
  assert.deepEqual((await undo(w, agent)).body.left, [since("note", "q")]);
  drop(w, "q");
  assert.deepEqual((await redo(w, agent)).body.left, [since("note", "p"), since("note", "q")]);
  assert.deepEqual(ids(w), ["welcome", "second"]);

  // a line
  w = world(t); agent = await w.principalFor(["slates:read", "slates:write"]);
  w.slate("demo").nodes.push(box("b", 0, 300));
  base = await text(w, agent);
  await sync(w, agent, base, without(without(base, "-->"), "b["));
  await undo(w, agent);
  const [line] = lines(w);
  find(w, "welcome").relationships.associations = [];
  await redo(w, agent);
  assert.deepEqual((await undo(w, agent)).body.left, [since("connection", line)]);
  assert.deepEqual([ids(w), lines(w)], [["welcome", "second", "b"], []]);
});

test("a line that could not come back because its note was gone is still the edit's when the note is there again", async (t) => {
  const w = world(t), agent = await w.principalFor(["slates:read", "slates:write"]);
  w.slate("demo").nodes.push(box("b", 0, 300));
  const base = await text(w, agent);
  await sync(w, agent, base, without(without(base, "-->"), "b["));
  const [, second] = w.slate("demo").nodes;
  w.slate("demo").nodes = w.slate("demo").nodes.filter((node) => node !== second);
  assert.deepEqual((await undo(w, agent)).body.left.map(({ kind, reason }) => [kind, reason]), [["connection", "a note at its end was removed since"]]);
  await redo(w, agent);
  w.slate("demo").nodes.push(second);
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.equal(lines(w).length, 1);
});

test("a sync that removed only a line: undo, redo and undo again bring it back once its note is there again", async (t) => {
  const w = world(t), agent = await w.principalFor(["slates:read", "slates:write"]);
  const base = await text(w, agent);
  const [line] = lines(w);
  await sync(w, agent, base, without(base, "-->"));
  const note = w.slate("demo").nodes.pop();
  const waits = [{ kind: "connection", id: line, reason: "a note at its end was removed since" }];
  assert.deepEqual((await undo(w, agent)).body.left, waits);
  // the slate has the sync already: nothing to change, and nothing forgotten
  const again = await redo(w, agent);
  assert.deepEqual([again.status, again.body.left, again.body.operations], [200, [], []]);
  assert.equal(again.body.message, "Nothing was changed: the slate already has that edit.");
  assert.deepEqual((await undo(w, agent)).body.left, waits);
  await redo(w, agent);
  w.slate("demo").nodes.push(note);
  assert.deepEqual((await undo(w, agent)).body.left, []);
  assert.deepEqual(lines(w), [line]);
});

// What docs/mermaid.md and the changelog say of a locked note's lines.
test("a locked note's lines: they stay when the diagram drops the note, and follow the diagram when it keeps it", async (t) => {
  const run = async (edit) => {
    const w = world(t), agent = await w.principalFor(["slates:read", "slates:write"]);
    find(w, "welcome").options.isLocked = true;
    const before = JSON.stringify(w.slate("demo").nodes), base = await text(w, agent);
    const { body } = await sync(w, agent, base, edit(base));
    const drawn = w.slate("demo").nodes.flatMap((node) => node.relationships.associations.map((line) => `${line.parentId}->${line.childId}${line.label ? `:${line.label}` : ""}`));
    const now = { drawn, kept: body.kept, message: body.message, warnings: body.warnings.length, text: find(w, "welcome").options.text };
    if (JSON.stringify(w.slate("demo").nodes) !== before) { await undo(w, agent); assert.equal(JSON.stringify(w.slate("demo").nodes), before); }
    return now;
  };
  const says = "Synced a Mermaid diagram: ", stays = { kept: ["welcome"], warnings: 1, text: "Welcome!" }, quiet = { kept: [], warnings: 0, text: "Welcome!" };
  assert.deepEqual(await run((base) => without(base, "welcome")), { ...stays, drawn: ["welcome->second"], message: `${says}1 locked note stayed.` });
  assert.deepEqual(await run((base) => without(base, "-->")), { ...quiet, drawn: [], message: `${says}1 line removed.` });
  assert.deepEqual(await run((base) => base.replace("-->", "-->|now|")), { ...quiet, drawn: ["welcome->second:now"], message: `${says}1 change.` });
  assert.deepEqual(await run((base) => without(base, "second")), { ...quiet, drawn: [], message: `${says}1 note removed.` });
  assert.deepEqual(await run((base) => `${base}\n  n["N"]\n  welcome --> n\n`), { ...quiet, warnings: 1, drawn: ["welcome->second"], message: `${says}1 note added.` });
  assert.deepEqual(await run((base) => `${base}\n  n["N"]\n  n --> welcome\n`), { ...quiet, drawn: ["welcome->second", "n->welcome"], message: `${says}1 note added, 1 line added.` });
});
