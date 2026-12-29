// The one save core (web/app/server/slate-save-core.mjs): revision sequence, server-side diff,
// scoped conflict, search fields and the event log. Runs without Meteor or MongoDB.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createSlateSaveCore,
  diffSlate,
  HISTORY_LIMIT,
  SAVE_NAMES,
  SlateSaveConflict,
  SlateSaveRefused,
  TOUCH_LIMIT,
  TOUCH_WINDOW,
} from "../web/app/server/slate-save-core.mjs";
import { edgeNGrams, FIELD_LIMIT, GRAM_LIMIT, searchText } from "../web/app/server/slate-search-fields.mjs";
import { drawingsLeft, newReading, plainSetInTurns, plainStored, plainStoredSet } from "../web/app/server/common/plain-stored.mjs";
import { memoryMongo } from "./memory-mongo.mjs";
import { OVER, UNDER } from "./drawing-samples.mjs";

const note = (id, text, x = 0) => ({ options: { id, text, xPos: x, yPos: 0 }, relationships: { associations: [] } });
const person = { kind: "person", userId: "owner" };
const agent = { kind: "agent", userId: "owner", tokenId: "t1", tokenName: "Planner" };

function setup(clock = { t: 1000 }) {
  const slates = memoryMongo();
  const events = memoryMongo();
  const core = createSlateSaveCore({ slates, events, now: () => clock.t++ });
  return { slates, events, core, clock };
}

async function seed(core, nodes = [note("a", "Alpha"), note("b", "Beta"), note("c", "Gamma")]) {
  await core.create({
    row: { _id: "s1", shareId: "share1", userId: "owner", nodes, options: { id: "s1", name: "Plan board", description: "Our plan" } },
    actor: person,
    source: "create",
  });
}

const setNodes = (nodes) => () => ({ set: { nodes } });

test("a new slate starts at revision 1 with its search fields and a create event", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  const stored = await slates.findOne({ _id: "s1" });
  assert.equal(stored.revision, 1);
  assert.equal(stored.options.searchName, "Pla Plan boa boar board");
  assert.equal(stored.options.searchDescription, "Our pla plan");
  assert.match(stored.options.searchText, /Alph Alpha/);
  const [created] = events.docs();
  assert.deepEqual(
    { revision: created.revision, source: created.source, notes: created.notes, actor: created.actor },
    { revision: 1, source: "create", notes: ["a", "b", "c"], actor: { kind: "person", userId: "owner" } },
  );
});

test("a new slate keeps when it was made, as a number like lastSaved (slates.list sorts on it)", async () => {
  const { slates, core } = setup();
  await core.create({ row: { _id: "n1", shareId: "n1", userId: "owner", nodes: [], options: {}, lastSaved: 5000 }, actor: person, source: "create" });
  assert.equal((await slates.findOne({ _id: "n1" })).created, 5000, "no created given: when it was made");
  await core.create({ row: { _id: "n2", shareId: "n2", userId: "owner", nodes: [], options: {}, created: 4000, lastSaved: 5000 }, actor: person, source: "create" });
  assert.equal((await slates.findOne({ _id: "n2" })).created, 4000, "the row's own time is kept");
  await core.create({ row: { _id: "n3", shareId: "n3", userId: "owner", nodes: [], options: {}, created: new Date(3000) }, actor: person, source: "create" });
  assert.equal((await slates.findOne({ _id: "n3" })).created, 3000, "a Date becomes its milliseconds");
});

test("a retried create of the same id stores one slate and one event", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  const again = await core.create({ row: { _id: "s1", shareId: "x", userId: "owner", nodes: [], options: {} }, actor: person, source: "create" });
  assert.equal(again.created, false);
  assert.equal(slates.docs().length, 1);
  assert.equal(events.docs().length, 1);
});

test("every save raises the revision by one and logs the notes it touched, from a server-side diff", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  const saved = await core.save({
    slateId: "s1",
    actor: person,
    source: "autosave",
    build: setNodes([note("a", "Alpha!"), note("b", "Beta"), note("d", "Delta")]),
  });
  assert.equal(saved.revision, 2);
  assert.deepEqual(saved.notes.sort(), ["a", "c", "d"]);
  const stored = await slates.findOne({ _id: "s1" });
  assert.equal(stored.revision, 2);
  assert.match(stored.options.searchText, /Delt Delta/);
  assert.doesNotMatch(stored.options.searchText, /Gamma/);
  const logged = events.docs().map((e) => [e._id, e.revision, e.source, [...e.notes].sort()]);
  assert.deepEqual(logged, [
    ["s1:1", 1, "create", ["a", "b", "c"]],
    ["s1:2", 2, "autosave", ["a", "c", "d"]],
  ]);
});

test("a save that changes nothing logs nothing and keeps the revision", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  const stored = await slates.findOne({ _id: "s1" });
  const result = await core.save({ slateId: "s1", actor: person, source: "autosave", build: setNodes(stored.nodes) });
  assert.deepEqual([result.saved, result.revision], [false, 1]);
  assert.equal(events.docs().length, 1);
});

test("a counter the caller raises (a workshop's own revision) always writes", async () => {
  const { slates, core } = setup();
  await seed(core);
  await slates.updateOne({ _id: "s1" }, { $set: { "creative.revision": 4 } });
  const stored = await slates.findOne({ _id: "s1" });
  const result = await core.save({
    slateId: "s1",
    actor: person,
    source: "workshop",
    conditions: { "creative.revision": 4 },
    build: () => ({ set: { nodes: stored.nodes }, inc: { "creative.revision": 1 } }),
  });
  assert.equal(result.saved, true);
  const after = await slates.findOne({ _id: "s1" });
  assert.deepEqual([after.revision, after.creative.revision], [2, 5]);
});

test("a name change rebuilds searchName; search fields a caller sends are ignored", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  await core.save({
    slateId: "s1",
    actor: agent,
    source: "operations",
    build: () => ({ set: { "options.name": "Launch review", "options.searchName": "forged" } }),
  });
  const stored = await slates.findOne({ _id: "s1" });
  assert.equal(stored.options.searchName, "Lau Laun Launc Launch rev revi revie review");
  assert.deepEqual(events.docs()[1].fields, ["options.name"]);
  assert.deepEqual(events.docs()[1].actor, { kind: "agent", userId: "owner", tokenId: "t1", tokenName: "Planner" });
});

test("scoped conflict: a note changed after the caller's revision refuses only a save that changes that note", async () => {
  const { core } = setup();
  await seed(core); // revision 1
  // Someone else changes note a (revision 2) and then note b (revision 3).
  const edit = (nodes) => core.save({ slateId: "s1", actor: person, source: "autosave", build: setNodes(nodes) });
  await edit([note("a", "Alpha by a person"), note("b", "Beta"), note("c", "Gamma")]);
  await edit([note("a", "Alpha by a person"), note("b", "Beta", 50), note("c", "Gamma")]);

  const agentEdit = (change, expectedRevision) =>
    core.save({
      slateId: "s1",
      actor: agent,
      source: "operations",
      expectedRevision,
      build: (current) => ({ set: { nodes: current.nodes.map((n) => (n.options.id in change ? { ...n, options: { ...n.options, text: change[n.options.id] } } : n)).concat(change.add ? [note("z", "Zed")] : []) } }),
    });

  // c was not touched after revision 1: saved.
  const fine = await agentEdit({ c: "Gamma by the agent" }, 1);
  assert.equal(fine.revision, 4);
  // a was touched at revision 2: refused, naming the note and the current revision.
  await assert.rejects(agentEdit({ a: "Alpha by the agent" }, 1), (error) => {
    assert.ok(error instanceof SlateSaveConflict);
    assert.equal(error.status, 409);
    assert.equal(error.code, "slate_changed");
    assert.deepEqual(error.details, { revision: 4, notes: ["a"], fields: [] });
    return true;
  });
  // From revision 2, a is clean again.
  assert.equal((await agentEdit({ a: "Alpha by the agent" }, 2)).revision, 5);
  // A pure addition never conflicts, however old the revision.
  assert.equal((await agentEdit({ add: true }, 1)).revision, 6);
  // A revision the slate has not reached is refused.
  await assert.rejects(agentEdit({ c: "x" }, 99), (error) => error.code === "slate_changed" && error.details.revision === 6);
});

test("scoped conflict on settings: a rename after the caller's revision refuses another rename", async () => {
  const { core } = setup();
  await seed(core);
  const rename = (name, expectedRevision) =>
    core.save({ slateId: "s1", actor: agent, source: "operations", expectedRevision, build: () => ({ set: { "options.name": name } }) });
  await rename("First", 1);
  await assert.rejects(rename("Second", 1), (error) => error.code === "slate_changed" && error.details.fields[0] === "options.name");
  // A note edit from revision 1 is not refused by the rename.
  const result = await core.save({
    slateId: "s1",
    actor: agent,
    source: "operations",
    expectedRevision: 1,
    build: (current) => ({ set: { nodes: current.nodes.map((n) => (n.options.id === "b" ? note("b", "B2") : n)) } }),
  });
  assert.equal(result.revision, 3);
});

test("a revision older than the remembered touches is checked against the event log; without it, refused", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  for (let i = 0; i < TOUCH_WINDOW + 1; i += 1)
    await core.save({ slateId: "s1", actor: person, source: "autosave", build: setNodes([note("a", "A" + i), note("b", "Beta"), note("c", "Gamma")]) });
  assert.equal((await slates.findOne({ _id: "s1" })).recentTouches.length, TOUCH_WINDOW);
  const agentText = (id, text) => core.save({ slateId: "s1", actor: agent, source: "operations", expectedRevision: 1,
    build: (c) => ({ set: { nodes: c.nodes.map((n) => (n.options.id === id ? note(id, text) : n)) } }) });
  // c was never touched after revision 1: the log shows it, so the edit is applied on the slate as stored.
  const saved = await agentText("c", "C");
  assert.equal(saved.revision, TOUCH_WINDOW + 3);
  assert.equal((await slates.findOne({ _id: "s1" })).nodes.find((n) => n.options.id === "a").options.text, "A" + TOUCH_WINDOW);
  // a was changed by the person after revision 1 (outside the window too): refused, naming it.
  await assert.rejects(agentText("a", "Agent A"), (error) => error.code === "slate_changed" && error.details.notes[0] === "a"
    && /note "A64" \(a\)/.test(error.message) && /get_slate/.test(error.message));
  // A save whose event row is missing: nothing shows b is untouched, so the edit is refused.
  await events.deleteOne({ _id: "s1:5" });
  await assert.rejects(agentText("b", "B"), (error) => error.code === "slate_changed" && /changed too much since revision 1/.test(error.message)
    && /get_slate/.test(error.message));
});

test("a save that loses a race builds again on what the other writer stored", async () => {
  const { slates, core } = setup();
  await seed(core);
  let builds = 0;
  const result = await core.save({
    slateId: "s1",
    actor: agent,
    source: "operations",
    build: async (current) => {
      builds += 1;
      // The first time, a person's autosave lands between the read and the write.
      if (builds === 1) await slates.updateOne({ _id: "s1" }, { $set: { nodes: [...current.nodes, note("p", "Person")] }, $inc: { revision: 1 } });
      return { set: { nodes: [...current.nodes, note("q", "Agent")] } };
    },
  });
  assert.equal(builds, 2);
  assert.equal(result.revision, 3);
  assert.deepEqual((await slates.findOne({ _id: "s1" })).nodes.map((n) => n.options.id), ["a", "b", "c", "p", "q"]);
});

test("conditions that stop holding (sharing changed) refuse the save without a write or an event", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  await assert.rejects(
    core.save({
      slateId: "s1",
      actor: person,
      source: "autosave",
      conditions: { sharingRevision: null },
      build: async (current) => {
        await slates.updateOne({ _id: "s1" }, { $set: { sharingRevision: 1 } });
        return { set: { nodes: [] } };
      },
    }),
    SlateSaveRefused,
  );
  assert.equal((await slates.findOne({ _id: "s1" })).nodes.length, 3);
  assert.equal(events.docs().length, 1);
});

test("the diff reads a workshop's lanes and cards as items and its other keys as settings", () => {
  const before = { creative: { model: { kind: "workshop", workshop: { title: "Plan", lanes: [{ id: "l1", label: "Now" }], cards: [{ id: "k1", laneId: "l1" }] } } } };
  const workshop = { title: "Plan 2", lanes: [{ id: "l1", label: "Now" }, { id: "l2", label: "Next" }], cards: [{ id: "k1", laneId: "l2" }] };
  assert.deepEqual(diffSlate(before, { "creative.model.workshop": workshop }), {
    added: ["l2"],
    changed: ["k1"],
    removed: [],
    properties: [["l2", "*"], ["k1", "laneId"]],
    fields: ["workshop.title"],
  });
});

test("notes the ids cannot name (no id, or a new order) still count as a change", () => {
  const current = { nodes: [note("a", "A"), note("b", "B")] };
  assert.deepEqual(diffSlate(current, { nodes: [note("b", "B"), note("a", "A")] }).fields, ["nodes"]);
  assert.deepEqual(diffSlate({ nodes: [] }, { nodes: [{ options: { text: "No id" } }] }).fields, ["nodes"]);
  assert.deepEqual(diffSlate(current, { nodes: structuredClone(current.nodes) }).fields, []);
});

test("scoped by property: a move or a browser filling in defaults does not block another property of the same note", async () => {
  const { core } = setup();
  await seed(core); // revision 1
  const person = (change) => core.save({ slateId: "s1", actor: person_, source: "autosave", build: (c) => ({ set: { nodes: c.nodes.map((n) => (n.options.id === "a" ? change(structuredClone(n)) : n)) } }) });
  const person_ = { kind: "person", userId: "owner" };
  // The first browser save adds defaults the server never wrote, in another key order.
  await person((n) => ({ relationships: n.relationships, options: { fontFamily: "Arial", ...n.options, showMenu: true } }));
  // A person moves note a.
  await person((n) => ({ ...n, options: { ...n.options, xPos: 500 } }));
  const agentText = (text, expectedRevision) => core.save({ slateId: "s1", actor: agent, source: "operations", expectedRevision,
    build: (c) => ({ set: { nodes: c.nodes.map((n) => (n.options.id === "a" ? { ...n, options: { ...n.options, text } } : n)) } }) });
  assert.equal((await agentText("Alpha by the agent", 1)).revision, 4);
  // A person then edits the text of a: an agent text edit from revision 4 is refused...
  await person((n) => ({ ...n, options: { ...n.options, text: "Alpha by a person" } }));
  await assert.rejects(agentText("Again", 4), (error) => error.code === "slate_changed" && error.details.notes[0] === "a");
  // ...and an agent move from revision 4 is not.
  const move = await core.save({ slateId: "s1", actor: agent, source: "operations", expectedRevision: 4,
    build: (c) => ({ set: { nodes: c.nodes.map((n) => (n.options.id === "a" ? { ...n, options: { ...n.options, xPos: 900 } } : n)) } }) });
  assert.equal(move.revision, 6);
  // Deleting a from revision 4 is refused: a changed since.
  await assert.rejects(core.save({ slateId: "s1", actor: agent, source: "operations", expectedRevision: 4,
    build: (c) => ({ set: { nodes: c.nodes.filter((n) => n.options.id !== "a") } }) }), (error) => error.code === "slate_changed");
});

test("a note re-exported in another key order is not a change", () => {
  const before = { nodes: [{ options: { id: "a", text: "A", xPos: 1 }, relationships: { associations: [{ id: "x", parentId: "a", childId: "b" }] } }] };
  const after = { nodes: [{ relationships: { associations: [{ childId: "b", parentId: "a", id: "x" }] }, options: { xPos: 1, text: "A", id: "a" } }] };
  assert.deepEqual(diffSlate(before, { nodes: after.nodes }), { added: [], changed: [], removed: [], properties: [], fields: [] });
});

test("a very large save is remembered by note, and past the limit as everything", async () => {
  const { slates, core } = setup();
  const many = Array.from({ length: TOUCH_LIMIT + 1 }, (_, i) => note("n" + i, "N" + i));
  await seed(core, many.slice(0, 100));
  // 100 notes, 3 properties each: remembered by note.
  await core.save({ slateId: "s1", actor: person, source: "autosave", build: (c) => ({ set: { nodes: c.nodes.map((n) => ({ ...n, options: { ...n.options, a: 1, b: 2, c: 3 } })) } }) });
  const byNote = (await slates.findOne({ _id: "s1" })).recentTouches.at(-1);
  assert.equal(byNote.properties.length, 100);
  assert.deepEqual(byNote.properties[0], ["n0", "*"]);
  // More notes than the limit: remembered as everything, so an older revision is refused even for an untouched note.
  await core.save({ slateId: "s1", actor: person, source: "autosave", build: () => ({ set: { nodes: many } }) });
  assert.equal((await slates.findOne({ _id: "s1" })).recentTouches.at(-1).all, true);
  // The log still holds each property that save changed: a rename from revision 2 is not one of them.
  assert.equal((await core.save({ slateId: "s1", actor: agent, source: "operations", expectedRevision: 2,
    build: () => ({ set: { "options.name": "x" } }) })).revision, 4);
  // That save took n0's option a away; an edit of it from revision 2 is refused, as the log shows.
  await assert.rejects(core.save({ slateId: "s1", actor: agent, source: "operations", expectedRevision: 2,
    build: (c) => ({ set: { nodes: c.nodes.map((n) => (n.options.id === "n0" ? { ...n, options: { ...n.options, a: 9 } } : n)) } }) }),
    (error) => error.code === "slate_changed" && error.details.notes[0] === "n0");
});

// fix-P05a (review finding 2): a note's text is the writer's to choose, up to 10000 characters
// in the API contract. Unbounded prefixes made one 6000-character word 18 MB of search text,
// over MongoDB's 16 MB document limit, so no save of that slate could land.
test("search text is bounded: a long word gives prefixes up to a limit, and a field stops at a limit", async () => {
  const word = "x".repeat(10000);
  const grams = edgeNGrams(word).split(" ");
  assert.equal(grams[0], "xxx");
  assert.equal(grams.at(-1).length, GRAM_LIMIT);
  assert.ok(edgeNGrams(word).length < 300);
  // A word of ordinary length is still found whole, and by its prefixes.
  assert.equal(edgeNGrams("internationalizations").split(" ").at(-1), "internationalizations");
  assert.match(edgeNGrams("Review"), /^Rev Revi Revie Review$/);
  // Twenty notes of 10000 characters of ordinary words stay within the field limit.
  const prose = Array.from({ length: 1700 }, (_, i) => "word" + i).join(" ").slice(0, 10000);
  const text = searchText(Array.from({ length: 20 }, () => ({ options: { text: prose } })));
  assert.ok(text.length <= FIELD_LIMIT);
  assert.match(text, /^wor word word0 /);

  const { slates, core } = setup();
  await seed(core, [note("a", word)]);
  await core.save({ slateId: "s1", actor: agent, source: "operations", build: () => ({ set: { nodes: [note("a", word + " " + word)] } }) });
  assert.ok((await slates.findOne({ _id: "s1" })).options.searchText.length < 600);
});

// fix-P05a (review finding 9): the comment said a slate saved before the server built search
// fields "gets all three"; only searchText was built.
test("a slate stored without search fields gets each one it lacks on its next save", async () => {
  const { slates, core } = setup();
  await slates.insertOne({ _id: "old", revision: 3, nodes: [note("a", "Alpha")], options: { id: "old", name: "Old plan", description: "Kept notes" } });
  await core.save({ slateId: "old", actor: person, source: "autosave", build: () => ({ set: { "options.showZoom": false } }) });
  const stored = await slates.findOne({ _id: "old" });
  assert.deepEqual([stored.options.searchName, stored.options.searchDescription, stored.options.searchText],
    ["Old pla plan", "Kep Kept not note notes", "Alp Alph Alpha"]);
});

// fix-P05a (review finding 4): the diff ran a key-sorting serialization over every key of every
// note on each autosave (about 380 ms for 5000 notes of 40 keys when nothing changed). Equal
// notes are now settled by the native serialization; only notes that differ are compared key by
// key. The test counts that key-sorted work instead of timing it: a wall-clock bound (400 ms)
// sat near the old cost, so it failed on a busy machine (the post-ship suite runs these files in
// parallel with others; 2026-12-15 c015189bf) and would still pass a slow fix on a fast one.
// The key-sorted comparison sorts each object's keys (Array.prototype.sort); nothing else in a
// diff sorts, so counting sorts counts exactly the notes compared key by key.
const countSorts = (run) => {
  const sort = Array.prototype.sort;
  let sorts = 0;
  Array.prototype.sort = function (...args) {
    sorts += 1;
    return sort.apply(this, args);
  };
  try {
    return { result: run(), sorts };
  } finally {
    Array.prototype.sort = sort;
  }
};

test("the diff of a large slate settles unchanged notes cheaply and still finds the one change", () => {
  const make = (n) => Array.from({ length: n }, (_, i) => ({
    options: Object.fromEntries([["id", "n" + i], ["text", "Note " + i], ...Array.from({ length: 38 }, (_, k) => ["k" + k, { a: k, b: [1, 2, 3], c: "x".repeat(20) }])]),
    relationships: { associations: [{ parentId: "n" + (i - 1), childId: "n" + i, lineColor: "#000" }] },
  }));
  const stored = make(5000);
  const same = make(5000);
  const changed = make(5000);
  changed[7].options.text = "Changed";
  // One note compared key by key: the note, its options and relationships, 38 values, one association.
  const oneNote = countSorts(() => diffSlate({ nodes: [make(8)[7]] }, { nodes: [changed[7]] })).sorts;
  assert.ok(oneNote > 0, "a changed note is compared key by key");
  const none = countSorts(() => diffSlate({ nodes: stored }, { nodes: same }));
  const one = countSorts(() => diffSlate({ nodes: stored }, { nodes: changed }));
  assert.deepEqual(none.result, { added: [], changed: [], removed: [], properties: [], fields: [] });
  assert.deepEqual(one.result.properties, [["n7", "options.text"]]);
  assert.equal(none.sorts, 0, `an unchanged slate of 5000 notes sorted keys ${none.sorts} times`);
  assert.ok(one.sorts <= oneNote, `one changed note of 5000 sorted keys ${one.sorts} times (one note alone: ${oneNote})`);
});

test("a note with no id, or sharing an id, that changes is still a change; the same notes in the same order are not", () => {
  const a = { options: { text: "A" } };
  const twin1 = { options: { id: "t", text: "One" } };
  const twin2 = { options: { id: "t", text: "Two" } };
  assert.deepEqual(diffSlate({ nodes: [a, twin1, twin2] }, { nodes: [a, twin1, twin2] }).fields, []);
  assert.deepEqual(diffSlate({ nodes: [a, twin1, twin2] }, { nodes: [{ options: { text: "B" } }, twin1, twin2] }).fields, ["nodes"]);
  assert.deepEqual(diffSlate({ nodes: [a, twin1, twin2] }, { nodes: [a, { options: { id: "t", text: "Changed" } }, twin2] }).fields, ["nodes"]);
});

// fix-P05a (review finding 9): a preview reports the conflict its save would meet.
test("check names the conflict a save would meet, without saving", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  await core.save({ slateId: "s1", actor: person, source: "autosave", build: setNodes([note("a", "Alpha by a person"), note("b", "Beta"), note("c", "Gamma")]) });
  const current = await slates.findOne({ _id: "s1" });
  const agentSet = (id, text) => ({ nodes: current.nodes.map((n) => (n.options.id === id ? { ...n, options: { ...n.options, text } } : n)) });
  await assert.doesNotReject(core.check({ current, set: agentSet("b", "Beta by the agent"), expectedRevision: 1 }));
  await assert.rejects(core.check({ current, set: agentSet("a", "Alpha by the agent"), expectedRevision: 1 }),
    (error) => error.code === "slate_changed" && error.details.notes[0] === "a" && error.details.revision === 2);
  assert.equal(events.docs().length, 2);
});

test("a save sent twice under one name is taken once, and never goes over what others saved since", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  const mine = { slateId: "s1", actor: person, source: "autosave", saveId: "offline-1", build: setNodes([note("a", "Mine"), note("b", "Beta"), note("c", "Gamma")]) };
  const edit = (text) => core.save({ slateId: "s1", actor: agent, source: "agent", build: setNodes([note("a", text), note("b", "Beta"), note("c", "Gamma")]) });
  assert.equal((await core.save(mine)).saved, true);
  await edit("Theirs, later");
  const again = await core.save(mine);
  assert.deepEqual([again.saved, again.repeated], [false, true]);
  assert.equal((await slates.findOne({ _id: "s1" })).nodes[0].options.text, "Theirs, later");
  // past the touches the slate remembers, its event log still knows
  for (let i = 0; i <= TOUCH_WINDOW; i += 1) await edit(`Later ${i}`);
  assert.equal((await slates.findOne({ _id: "s1" })).recentTouches.some((touch) => touch.saves), false);
  assert.equal((await core.save({ ...mine, kept: true })).saved, false);
  assert.equal(events.docs().filter((row) => row.saves?.includes("offline-1")).length, 1);
  assert.equal((await core.save({ ...mine, saveId: "offline-2" })).saved, true, "another save is its own");
});

const theirs = (core, text) => core.save({ slateId: "s1", actor: agent, source: "agent", build: setNodes([note("a", text), note("b", "Beta"), note("c", "Gamma")]) });
const mineAs = (saveId, text, more = {}) => ({ slateId: "s1", actor: person, source: "autosave", saveId, build: setNodes([note("a", text), note("b", "Beta"), note("c", "Gamma")]), ...more });

test("a save's name counts for the person who gave it alone, and names nobody to others", async () => {
  const { slates, core } = setup();
  await seed(core);
  for (const actor of [{ kind: "person", userId: "someone" }, { kind: "guest", userId: null, visitor: "v1" }]) {
    await core.save({ ...mineAs("same-name", "Someone else's"), actor });
    assert.equal((await core.save({ ...mineAs("same-name", "Mine"), kept: true })).saved, true, "a name someone else used keeps nobody's save out");
    await slates.updateOne({ _id: "s1" }, { $set: { recentTouches: [] } });
    await theirs(core, "Between");
    await slates.updateOne({ _id: "s1" }, { $set: { revision: 1 } });
  }
  await core.save(mineAs("named", "Again"));
  const { recentTouches } = await slates.findOne({ _id: "s1" });
  assert.deepEqual(recentTouches.at(-1).saves, ["named"]);
  assert.doesNotMatch(JSON.stringify(recentTouches), /owner|someone|v1/, "a touch goes to everyone who opens the slate");
});

test("a save names those before it whose changes it holds: one that arrives after it is not put over it", async () => {
  const { slates, core } = setup();
  await seed(core);
  assert.equal((await core.save(mineAs("second", "Second", { covers: ["first"] }))).saved, true);
  await theirs(core, "Theirs");
  for (const kept of [false, true]) assert.equal((await core.save(mineAs("first", "First", { kept }))).repeated, true);
  assert.equal((await slates.findOne({ _id: "s1" })).nodes[0].options.text, "Theirs");
  // what one save records is bounded
  await core.save(mineAs("many", "Many", { covers: Array.from({ length: 500 }, (_, i) => `n${i}`) }));
  assert.equal((await slates.findOne({ _id: "s1" })).recentTouches.at(-1).saves.length, SAVE_NAMES);
});

test("changes that waited and were there already are recorded too, so that sent again later they do not undo a teammate's", async () => {
  const { slates, core } = setup();
  await seed(core);
  await theirs(core, "Same words");
  assert.equal((await core.save(mineAs("kept-1", "Same words", { kept: true }))).saved, true);
  await theirs(core, "Newer words");
  assert.equal((await core.save(mineAs("kept-1", "Same words", { kept: true }))).repeated, true);
  assert.equal((await slates.findOne({ _id: "s1" })).nodes[0].options.text, "Newer words");
  // an ordinary save that changes nothing still writes no revision
  const { revision } = await slates.findOne({ _id: "s1" });
  assert.equal((await core.save(mineAs("plain", "Newer words"))).saved, false);
  assert.equal((await slates.findOne({ _id: "s1" })).revision, revision);
});

test("a save that changed nothing is known too when its page, whose line went down before the answer, sends it again: it does not undo an agent's edit", async () => {
  const { slates, core } = setup();
  await seed(core);
  await theirs(core, "Same words");
  const { revision } = await slates.findOne({ _id: "s1" });
  assert.equal((await core.save(mineAs("plain-1", "Same words"))).saved, false);
  assert.equal((await slates.findOne({ _id: "s1" })).revision, revision, "no revision for it");
  await theirs(core, "The agent's words");
  assert.equal((await core.save(mineAs("plain-1", "Same words"))).repeated, true);
  assert.equal((await slates.findOne({ _id: "s1" })).nodes[0].options.text, "The agent's words");
  // (that name of somebody else, and another save of the same person, are saves of their own)
  assert.equal((await core.save({ ...mineAs("plain-1", "Another's"), actor: { kind: "person", userId: "somebody-else" } })).saved, true);
  assert.equal((await core.save(mineAs("plain-2", "Same words"))).saved, true);
  // and a slate remembers no more of them than of its touches
  for (let i = 0; i < TOUCH_WINDOW + 5; i += 1) await core.save(mineAs(`more-${i}`, "Same words"));
  assert.equal((await slates.findOne({ _id: "s1" })).emptySaves.length, TOUCH_WINDOW);
});

test("a save of which nothing was taken, for something else stands there, does not use up its name: another under it is weighed for itself", async () => {
  const { slates, core } = setup();
  await seed(core);
  await theirs(core, "Theirs");
  const stood = mineAs("typed-1", "Theirs");
  assert.equal((await core.save({ ...stood, covers: ["typed-0"], build: async (current) => ({ ...(await stood.build(current)), stood: true }) })).saved, false);
  const again = await core.save(mineAs("typed-1", "Mine"));
  assert.deepEqual([again.saved, again.repeated], [true, undefined]);
  assert.equal((await slates.findOne({ _id: "s1" })).nodes[0].options.text, "Mine");
  assert.equal((await core.save(mineAs("typed-1", "Mine"))).repeated, true);
});

test("an empty save sent again does not go over a version put back meanwhile, and the slate works with a server that does not know its name", async () => {
  const { slates, events, core, clock } = setup();
  await seed(core);
  await theirs(core, "Same words");
  await core.save(mineAs("plain-1", "Same words"));
  const { emptySaves } = await slates.findOne({ _id: "s1" });
  assert.equal(emptySaves.length, 1);
  await core.save({ slateId: "s1", actor: person, source: "restore", build: setNodes([note("a", "The version")]) });
  assert.deepEqual((await slates.findOne({ _id: "s1" })).emptySaves, emptySaves, "a version neither brings nor takes them");
  assert.equal((await core.save(mineAs("plain-1", "Same words"))).repeated, true);
  assert.deepEqual((await slates.findOne({ _id: "s1" })).nodes.map((one) => one.options.text), ["The version"]);
  // (a copy an older server made may carry them: they are the source's, so the copy takes the same person's save by that name)
  await slates.insertOne({ ...(await slates.findOne({ _id: "s1" })), _id: "s2", shareId: "share2" });
  assert.equal((await core.save({ ...mineAs("plain-1", "Mine on the copy"), slateId: "s2" })).saved, true);
  // (a slate that never had any)
  await slates.updateOne({ _id: "s1" }, { $set: { emptySaves: undefined } });
  assert.equal((await createSlateSaveCore({ slates, events, now: () => clock.t++ }).save(mineAs("plain-2", "On"))).saved, true);
});

test("two app servers that get one save at the same moment take it once", async () => {
  const { slates, events, clock } = setup();
  const servers = [0, 1].map(() => createSlateSaveCore({ slates, events, now: () => clock.t++ }));
  await seed(servers[0]);
  for (let i = 0; i < 20; i += 1) {
    const before = (await slates.findOne({ _id: "s1" })).revision;
    const answers = await Promise.all(servers.flatMap((core) => [0, 1].map(() => core.save(mineAs(`race-${i}`, `Race ${i}`, { kept: i % 2 === 0 })))));
    assert.equal(answers.filter((answer) => answer.saved).length, 1);
    assert.equal((await slates.findOne({ _id: "s1" })).revision, before + 1);
  }
});

test("an ordinary save never asks the event log about its name, however long the slate's history", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  for (let i = 0; i <= TOUCH_WINDOW; i += 1) await theirs(core, `Later ${i}`);
  const asked = [];
  const { findOne } = events;
  events.findOne = async (query, options) => { asked.push(query); return findOne.call(events, query, options); };
  await core.save(mineAs("plain", "Plain"));
  assert.equal(asked.length, 0);
  await core.save(mineAs("kept", "Kept", { kept: true }));
  assert.equal(asked.length, 1);
  assert.equal(asked[0].slateId, "s1");
  assert.ok(asked[0].revision.$gt >= (await slates.findOne({ _id: "s1" })).revision - HISTORY_LIMIT - 1, "the log is read one slate, and only so far back");
});

// Styles and drawings are stored as plain values, whoever wrote them (common/plain-stored.mjs).
const AWAY = "url(//elsewhere.example/x)";
const loud = (id) => ({
  options: {
    id, text: `Words: ${AWAY}; {braces} <b>`, name: "a;b", link: { url: "https://x.example/a(1);b" }, image: "https://x.example/p(1).png", xPos: 1, yPos: 2,
    backgroundColor: `red;x:${AWAY}`, lineColor: AWAY, foregroundColor: "red}a{b:c", fontFamily: "a';x:url(b)", filters: { vect: "\\75rl(x)" },
    textStyles: { 0: { color: AWAY, weight: "700" } }, fillGradient: { type: "linear", stops: [{ offset: 0, color: AWAY }, { offset: 1, color: "#fff" }] },
    svgContent: `<svg><path d="M0 0h9" fill="${AWAY}" stroke="red"/></svg>`,
  },
  relationships: { associations: [{ id: "l", target: "b", lineColor: `${AWAY}`, label: `${AWAY};` }] },
});

test("a save keeps every note and its words, and stores its colors, fonts and drawing plain", async () => {
  const { slates, core } = setup();
  await seed(core);
  const saved = await core.save({ slateId: "s1", actor: person, source: "save", build: () => ({ set: { nodes: [note("a", "Alpha"), loud("b"), note("c", "Gamma")], "options.containerStyle": { backgroundColor: `red;x:${AWAY}`, backgroundImage: "https://x.example/p(1).png" } } }) });
  assert.equal(saved.saved, true);
  const { nodes, options } = await slates.findOne({ _id: "s1" });
  assert.deepEqual(nodes.map((n) => n.options.id), ["a", "b", "c"]);
  const kept = nodes[1], was = loud("b");
  for (const key of ["id", "text", "name", "link", "image", "xPos", "yPos"]) assert.deepEqual(kept.options[key], was.options[key], key);
  assert.deepEqual([kept.options.backgroundColor, kept.options.lineColor, kept.options.foregroundColor, kept.options.textStyles[0], kept.options.fillGradient.stops[1]],
    ["#ffffff", "#333333", "#333333", { color: "#333333", weight: "700" }, { offset: 1, color: "#fff" }]);
  assert.equal(kept.relationships.associations[0].label, was.relationships.associations[0].label);
  assert.equal(options.containerStyle.backgroundImage, "https://x.example/p(1).png");
  const styles = JSON.stringify([kept.options.backgroundColor, kept.options.lineColor, kept.options.fontFamily, kept.options.filters, kept.options.fillGradient, kept.options.svgContent, kept.relationships.associations[0].lineColor, options.containerStyle.backgroundColor]);
  assert.doesNotMatch(styles, /elsewhere|\\\\75rl|x:url/);
  assert.match(kept.options.svgContent, /<path d="M0 0h9" stroke="red"\/>/);
});

test("a save makes plain only the notes and settings it changes; one the slate already holds stays, and is no change", async () => {
  const { slates, events, core } = setup();
  await seed(core);
  // a slate from before styles were stored plain
  const old = loud("b"), ground = { backgroundColor: `red;x:${AWAY}` };
  await slates.updateOne({ _id: "s1" }, { $set: { nodes: [note("a", "Alpha"), old, note("c", "Gamma")], "options.containerStyle": ground } });
  const turned = Object.fromEntries(Object.entries(structuredClone(old)).reverse()); // (the same note, its keys in another order)
  const saved = await core.save({ slateId: "s1", actor: person, source: "save", expectedRevision: 1, build: () => ({ set: { nodes: [note("a", "Alpha", 9), turned, note("c", "Gamma")], "options.containerStyle": { ...ground } } }) });
  assert.deepEqual([saved.notes, saved.fields, events.docs().at(-1).properties], [["a"], [], [["a", "options.xPos"]]]);
  let stored = await slates.findOne({ _id: "s1" });
  assert.deepEqual([stored.nodes[1], stored.options.containerStyle], [old, ground]);
  // someone edits that note, and the slate's style
  const edited = structuredClone(old); edited.options.xPos = 50;
  await core.save({ slateId: "s1", actor: person, source: "save", build: () => ({ set: { nodes: [note("a", "Alpha", 9), edited, note("c", "Gamma")], "options.containerStyle": { ...ground, wide: true } } }) });
  stored = await slates.findOne({ _id: "s1" });
  assert.deepEqual([stored.nodes[1].options.xPos, stored.nodes[1].options.lineColor, stored.nodes[1].options.text, stored.options.containerStyle], [50, "#333333", old.options.text, { backgroundColor: "#ffffff", wide: true }]);
  // a copy of an older slate, and an older version brought back
  await core.create({ row: { _id: "s2", shareId: "share2", userId: "owner", nodes: [old], options: {} }, actor: person, source: "create" });
  assert.equal((await slates.findOne({ _id: "s2" })).nodes[0].options.lineColor, "#333333");
  await core.save({ slateId: "s1", actor: person, source: "restore", build: () => ({ set: { nodes: [note("a", "Alpha"), old] } }) });
  assert.equal((await slates.findOne({ _id: "s1" })).nodes[1].options.lineColor, "#333333");
});

test("a note is made plain whatever its id is", async () => {
  const odd = { backgroundColor: `red;x:${AWAY}` };
  const sent = [
    [{ options: { id: "a", ...odd } }, note("a", "Alpha"), note("b", "Beta")], [note("a", "Alpha"), note("b", "Beta"), { options: { ...odd } }], [note("a", "Alpha"), note("b", "Beta"), { options: { id: null, ...odd } }],
    [note("a", "Alpha"), note("b", "Beta"), { options: { id: 5, ...odd } }], [note("a", "Alpha"), note("b", "Beta"), { svgContent: `<path fill="${AWAY}"/>`, ...odd }], { a: { options: { id: "a", ...odd } } },
  ];
  for (const nodes of sent) {
    const { slates, core } = setup();
    await seed(core, [note("a", "Alpha"), note("b", "Beta")]);
    await core.save({ slateId: "s1", actor: person, source: "save", build: setNodes(nodes) });
    const stored = (await slates.findOne({ _id: "s1" })).nodes;
    assert.equal(Object.keys(stored).length, Object.keys(nodes).length);
    assert.doesNotMatch(JSON.stringify(stored), /elsewhere/);
  }
});

test("a color keeps its value without the spaces and the semicolon around it", () => {
  const options = { backgroundColor: " rgb(1,2,3); ", lineColor: "red;", fontFamily: "Arial;", fillGradient: "linear-gradient(90deg, red, blue) ;" };
  assert.deepEqual(plainStored({ options }).options, { backgroundColor: "rgb(1,2,3)", lineColor: "red", fontFamily: "Arial", fillGradient: "linear-gradient(90deg, red, blue)" });
  assert.deepEqual(plainStored({ options: { lineColor: "red;x:y;" } }).options, { lineColor: "#333333" });
});

test("a note's gradient of colors stays as it is, in every form the canvas draws", () => {
  for (const color of ["rgb(1,2,3)-rgb(200,100,50)", "#ffffff-rgb(1,2,3)", "rgb(1,2,3)-#ffffff", "rgba(1,2,3,.5)-#000", "#111111-#222222-#333333", "90-rgb(1,2,3)-#fff"]) assert.equal(plainStored({ options: { backgroundColor: color } }).options.backgroundColor, color);
  for (const color of ["rgb(1,2,3)-url(//example.com/a)", "#fff-image-set(//example.com/a)"]) assert.equal(plainStored({ options: { backgroundColor: color } }).options.backgroundColor, "#ffffff");
});

const drawnNote = (id, svgContent) => { const made = note(id, ""); return { ...made, options: { ...made.options, svgContent } }; };

test("a page's long save whose drawings are still being read never goes over the page's next one", async () => {
  const { slates, core } = setup();
  await seed(core, [note("a", "First")]);
  const drawing = (n) => `<svg><title>&amp;</title>${`<path id="p${n}" d="M0 0h9v9z"/>`.repeat(20_000)}</svg>`;
  const long = core.save({ slateId: "s1", actor: person, source: "autosave", saveId: "page-1", build: setNodes([note("a", "Earlier"), ...[1, 2, 3, 4].map((n) => drawnNote(`d${n}`, drawing(n)))]) });
  const next = core.save({ slateId: "s1", actor: person, source: "autosave", saveId: "page-2", covers: ["page-1"], build: setNodes([note("a", "Later")]) });
  assert.equal((await next).saved, true);
  assert.equal((await long).saved, true); // (made first, whole)
  const { nodes } = await slates.findOne({ _id: "s1" });
  assert.deepEqual(nodes.map((one) => one.options.text), ["Later"]);
});

test("a slate that changes while a save's drawings are read keeps both changes, and no drawing is read twice", async () => {
  const { slates, core } = setup();
  await seed(core, [note("a", "Mine"), note("b", "Theirs")]);
  let builds = 0;
  const big = `<svg><title>&amp;</title>${'<path id="q" d="M0 0h9v9z" fill="url(//example.com/x)"/>'.repeat(20_000)}</svg>`;
  const long = core.save({ slateId: "s1", actor: person, source: "autosave", build: (current) => { builds += 1; return { set: { nodes: [...current.nodes, drawnNote("c", big)] } }; } });
  // (another server saves the same slate: only the slate's revision tells this one)
  await new Promise((done) => { setTimeout(done, 5); });
  await slates.updateOne({ _id: "s1", revision: 1 }, { $set: { nodes: [note("a", "Mine"), note("b", "Theirs, later")], revision: 2 } });
  assert.equal((await long).saved, true);
  const { nodes } = await slates.findOne({ _id: "s1" });
  assert.deepEqual(nodes.map((one) => one.options.text), ["Mine", "Theirs, later", ""]);
  assert.doesNotMatch(nodes[2].options.svgContent, /example/);
  assert.equal(builds, 2);
});

test("a new slate is stored plain too", async () => {
  const { slates, core } = setup();
  await seed(core, [loud("a")]);
  const [stored] = (await slates.findOne({ _id: "s1" })).nodes;
  assert.equal(stored.options.lineColor, "#333333");
  assert.equal(stored.options.text, loud("a").options.text);
});

test("a plain slate is stored as it was sent, at the cost of one walk", () => {
  const drawing = '<path d="M0 0h9v9z" fill="url(#a)" style="fill:rgb(1, 2, 3)"/>';
  const nodes = Array.from({ length: 2000 }, (_, i) => ({ options: { ...note(`n${i}`, "Words; {all} (kinds)").options, backgroundColor: "rgb(1, 2, 3)", fontFamily: "'Fraunces', Georgia, serif", filters: { vect: "drop-shadow(1px 2px 3px rgba(0,0,0,.3))" }, svgContent: i % 4 ? undefined : drawing }, relationships: { associations: [] } }));
  assert.equal(plainStoredSet({ nodes, name: AWAY }).nodes, nodes);
  const took = Math.min(...[0, 1, 2].map(() => { const t = performance.now(); plainStoredSet({ nodes }); return performance.now() - t; }));
  assert.ok(took < 100, `${took} ms`);
});

test("a long value costs no more than its length, and one that cannot be read is not taken", () => {
  for (const text of [" ".repeat(200000) + "!", `<svg><path fill="${AWAY}"/>${" ".repeat(200000)}<g/></svg>`, `<svg>${"<g ".repeat(60000)}`, `${"url(".repeat(50000)}`, `<path fill="${AWAY}"/>${"\n".repeat(200000)}x`]) {
    const t = performance.now();
    plainStored({ svgContent: text, backgroundColor: text, fontFamily: text });
    assert.ok(performance.now() - t < 1500, text.slice(0, 30));
  }
  assert.deepEqual(plainStored({ svgContent: `<svg><path fill="${AWAY}"`, text: "Words" }), { text: "Words" });
});

test("saves of one slate are kept in the order they came, whatever each has to read and whoever makes it", async () => {
  const long = `<svg><title>&amp;</title>${'<path d="M0 0h9v9z"/>'.repeat(20_000)}</svg>`;
  for (const [who, later] of [[person, note("a", "Second")], [agent, note("a", "Second")], [person, { ...drawnNote("a", '<svg><path d="M0 0h9"/></svg>'), relationships: {} }]]) {
    const { slates, core } = setup();
    await seed(core, [note("a", "Start")]);
    const text = later.options.text;
    const first = core.save({ slateId: "s1", actor: person, source: "autosave", build: setNodes([note("a", "First"), drawnNote("d", long.replace("<title>", `<title id="${who.kind}${text}">`))]) });
    await new Promise((done) => { setTimeout(done, 5); });
    const second = core.save({ slateId: "s1", actor: who, source: "autosave", build: setNodes([later]) });
    assert.deepEqual([(await first).saved, (await second).saved], [true, true]);
    assert.deepEqual((await slates.findOne({ _id: "s1" })).nodes.map((one) => one.options.text), [text]);
  }
});

test("a save whose drawings take too long to read is refused, and the next one is made", async () => {
  const { slates, events } = setup();
  const core = createSlateSaveCore({ slates, events, now: () => 1, readingMs: 1 });
  await core.create({ row: { _id: "s1", shareId: "s1", userId: "owner", nodes: [note("a", "Start")], options: {} }, actor: person, source: "create" });
  const long = core.save({ slateId: "s1", actor: person, source: "autosave", build: setNodes([note("a", "First"), drawnNote("slow", `<svg>${'<path id="slow" d="M0 0h9v9z"/>'.repeat(60_000)}</svg>`)]) });
  const next = core.save({ slateId: "s1", actor: person, source: "autosave", build: setNodes([note("a", "Second")]) });
  await assert.rejects(long, { code: "drawings_too_slow", status: 503 });
  assert.equal((await next).saved, true);
  assert.deepEqual((await slates.findOne({ _id: "s1" })).nodes.map((one) => one.options.text), ["Second"]);
});

test("a drawing that can't be read is left out of a save, everything else is kept, and the save says so", async () => {
  const { slates, core } = setup();
  const good = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h9"/></svg>';
  const cut = '<svg><path fill="red" d="M0 0h9"/><!-- a note that never ends</svg>';
  const stored = async () => Object.fromEntries((await slates.findOne({ _id: "s1" })).nodes.map((one) => [one.options.id, one.options.svgContent]));
  await seed(core, [drawnNote("a", good), note("b", "Beta")]);
  // changed: the note keeps the drawing it had; new: the note has none
  let saved = await core.save({ slateId: "s1", actor: person, source: "save", build: setNodes([drawnNote("a", cut), drawnNote("n", cut), note("b", "Later")]) });
  assert.deepEqual(saved.refused.notes, ["a", "n"]);
  assert.match(saved.refused.message, /^2 drawings can't be read, so they are left out; everything else is kept\. .*unclosed comment/);
  assert.deepEqual(await stored(), { a: good, n: undefined, b: undefined });
  assert.equal((await slates.findOne({ _id: "s1" })).nodes[2].options.text, "Later");
  // one the slate held already stays in its own note as it is, moved or not, and nowhere else
  await slates.updateOne({ _id: "s1" }, { $set: { nodes: [drawnNote("old", cut)] } });
  const moved = drawnNote("old", cut);
  moved.options.xPos = 40;
  saved = await core.save({ slateId: "s1", actor: person, source: "save", build: setNodes([moved, drawnNote("copy", cut)]) });
  assert.deepEqual([saved.saved, saved.refused.notes], [true, ["copy"]]);
  assert.deepEqual(await stored(), { old: cut, copy: undefined });
  saved = await core.save({ slateId: "s1", actor: person, source: "save", build: setNodes([moved, note("b", "Beta")]) });
  assert.equal(saved.refused, undefined);
  // a new slate, and a preview
  assert.deepEqual((await core.create({ row: { _id: "s2", shareId: "s2", userId: "owner", nodes: [drawnNote("a", cut)], options: {} }, actor: person, source: "create" })).refused.notes, ["a"]);
  assert.equal((await core.check({ current: await slates.findOne({ _id: "s2" }), set: { nodes: [drawnNote("a", cut)] }, expectedRevision: 1 })).refused.notes.length, 1);
});

test("a drawing larger than a slate draws at once is left out of a save; the note, the rest of the slate and a stored drawing stay", async () => {
  const { slates, core } = setup();
  const good = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h9"/></svg>';
  const pattern = `<defs><pattern id="p" width="10" height="10" patternUnits="userSpaceOnUse">${'<rect width="1" height="1"/>'.repeat(200)}</pattern></defs>`;
  const large = `<svg xmlns="http://www.w3.org/2000/svg">${pattern}${'<rect fill="url(#p)" width="9" height="9"/>'.repeat(300)}</svg>`;
  const stored = async () => Object.fromEntries((await slates.findOne({ _id: "s1" })).nodes.map((one) => [one.options.id, one.options.svgContent]));
  await seed(core, [drawnNote("a", good), note("b", "Beta")]);
  let saved = await core.save({ slateId: "s1", actor: person, source: "save", build: setNodes([drawnNote("a", large), drawnNote("n", large), note("b", "Later")]) });
  assert.deepEqual(saved.refused.notes, ["a", "n"]);
  assert.match(saved.refused.message, /more than a slate can draw at once/);
  assert.deepEqual(await stored(), { a: good, n: undefined, b: undefined });
  assert.equal((await slates.findOne({ _id: "s1" })).nodes[2].options.text, "Later");
  // one the slate held already stays in its own note, through later saves
  await slates.updateOne({ _id: "s1" }, { $set: { nodes: [drawnNote("old", large)] } });
  saved = await core.save({ slateId: "s1", actor: person, source: "save", build: setNodes([drawnNote("old", large), note("b", "Beta")]) });
  assert.equal(saved.refused, undefined);
  assert.deepEqual(await stored(), { old: large, b: undefined });
});

test("a drawing that uses its words again more than a slate draws at once is left out of a save; a stored one stays", async () => {
  const { slates, core } = setup();
  const good = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h9"/></svg>';
  const stored = async () => Object.fromEntries((await slates.findOne({ _id: "s1" })).nodes.map((one) => [one.options.id, one.options.svgContent]));
  await seed(core, [drawnNote("a", good)]);
  let saved = await core.save({ slateId: "s1", actor: person, source: "save", build: setNodes([drawnNote("a", OVER), drawnNote("n", OVER), drawnNote("u", UNDER)]) });
  assert.deepEqual(saved.refused.notes, ["a", "n"]);
  assert.match(saved.refused.message, /more than a slate can draw at once/);
  assert.deepEqual(await stored(), { a: good, n: undefined, u: UNDER });
  await slates.updateOne({ _id: "s1" }, { $set: { nodes: [drawnNote("old", OVER)] } });
  saved = await core.save({ slateId: "s1", actor: person, source: "save", build: setNodes([drawnNote("old", OVER), note("b", "Beta")]) });
  assert.equal(saved.refused, undefined);
  assert.deepEqual(await stored(), { old: OVER, b: undefined });
  // a slate made new: a copy, an import, one an agent makes
  assert.deepEqual((await core.create({ row: { _id: "s2", shareId: "s2", userId: "owner", nodes: [drawnNote("a", OVER)], options: {} }, actor: person, source: "copy" })).refused.notes, ["a"]);
});

test("a drawing that is not quite XML is repaired as it is saved", async () => {
  const { slates, core } = setup();
  await seed(core, [drawnNote("a", '<svg viewBox="0 0 9 9"><title>Fish & chips</title><path fill=red d="M0 0h9"/></svg>'), drawnNote("b", '<path onclick="go()" d="M0 0h9"/>')]);
  const { nodes } = await slates.findOne({ _id: "s1" });
  assert.match(nodes[0].options.svgContent, /^<svg [^>]*viewBox="0 0 9 9"><title>Fish &amp; chips<\/title><path fill="red" d="M0 0h9"\/><\/svg>$/);
  assert.equal(nodes[1].options.svgContent, '<path d="M0 0h9"/>');
});

test("many drawings in one save keep their colors", async () => {
  const { slates, core } = setup();
  const icon = (k) => `<svg><style>.c${k}{fill:red}</style>${`<path class="c${k}" d="M0 0h9"/>`.repeat(200)}</svg>`;
  await seed(core, Array.from({ length: 400 }, (_, k) => drawnNote(`n${k}`, icon(k))));
  const { nodes } = await slates.findOne({ _id: "s1" });
  assert.equal(nodes.filter((one) => one.options.svgContent.split('style="fill:red;"').length === 201).length, 400);
});

test("a key may have any name, and what is beside it and under it is stored plain all the same", async () => {
  const NAMES = ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"];
  // (a server's framework copies what a page sends key by key)
  const copied = (value) => {
    if (Array.isArray(value)) return value.map(copied);
    if (!value || typeof value !== "object") return value;
    const out = {};
    for (const key of Object.keys(value)) out[key] = copied(value[key]);
    return out;
  };
  const drawing = (name, more = "") => `<svg xmlns="http://www.w3.org/2000/svg"><style>.${name}{fill:red} #${name} path{stroke:blue}</style><g id="${name}"><path class="${name}"${more} d="M0 0h9"/></g><use href="#${name}"/></svg>`;
  const sent = (name) => {
    const extra = (value) => JSON.parse(`{"${name}":${JSON.stringify(value)}}`);
    const look = (color) => ({ svgContent: drawing(name, ' onclick="go()"'), fillColor: color });
    const line = { id: "l1", lineColor: "red;}", ...extra(look("url(x)")) };
    return {
      nodes: [
        { ...note("a", "Alpha"), ...extra(look("blue;")) },
        { options: { ...note("b", "Beta").options, ...look("green;"), ...extra(look("url(x)")) }, relationships: { associations: [line], ...extra(look("red;")) } },
      ],
      options: { name: "Plan", containerStyle: { backgroundColor: "white;", ...extra(look("red;")) }, ...extra("kept") },
    };
  };
  for (const name of NAMES)
    for (const arrived of [(value) => value, copied]) {
      const { slates, core } = setup();
      const { nodes, options } = arrived(sent(name));
      const check = async (how) => {
        const row = await slates.findOne({ _id: "s1" });
        // what is stored is what its own keys say, and holds no value the checks leave out
        const text = JSON.stringify(row);
        assert.doesNotMatch(text, /onclick|<style|url\(x\)|[;}]"[,}]?"?(?:fill|line|background)Color|"(?:fill|line|background)Color":"[^"]*[;}(]/, `${name}, ${how}`);
        assert.equal(row.nodes[1].options.fillColor, "green", `${name}, ${how}`);
        assert.equal(row.nodes[1].options.text, "Beta");
        const drawn = row.nodes[1].options.svgContent;
        assert.match(drawn, new RegExp(`<g id="[^"]*${name}">.*style="fill:red;stroke:blue;"`), `${name}, ${how}`);
        assert.equal(drawn.replaceAll(name, "n1"), plainStored({ svgContent: drawing("n1") }).svgContent, `${name}, ${how}`);
        const all = (value) => value && typeof value === "object" && (Object.getPrototypeOf(value) === Object.prototype || Array.isArray(value) ? Object.values(value).forEach(all) : assert.fail(`${name}, ${how}: a stored object takes values from another`));
        all(row);
      };
      await core.create({ row: { _id: "s1", shareId: "share1", userId: "owner", nodes, options: { id: "s1", ...options } }, actor: person, source: "create" });
      await check("as it is made");
      await slates.updateOne({ _id: "s1" }, { $set: { nodes: [note("a", "Alpha"), note("b", "Beta")], options: { id: "s1", name: "Plan" } } });
      assert.equal((await core.save({ slateId: "s1", actor: person, source: "save", build: () => ({ set: { nodes, "options.containerStyle": options.containerStyle } }) })).saved, true);
      await check("as it is saved");
    }
});

test("a save says a drawing's sheet was too large only when it was, and only for a note it changes", async () => {
  const said = async (sheet, held = false) => {
    const read = newReading();
    const note = { options: { id: "a", svgContent: `<svg viewBox="0 0 9 9"><style>${sheet}</style><path class="a" d="M0 0h9v9z"/></svg>` } };
    await plainSetInTurns({ nodes: [note] }, { read, stored: { holds: () => held, was: () => note } });
    return drawingsLeft(read)?.message;
  };
  const small = ["", " ", "/* none */", "@font-face{font-family:A;src:url(data:font/woff2;base64,AAAA)}", "@keyframes spin{to{opacity:0}}", "@import url(x);", "path{filter:url(https://a.invalid/x)}", ".b{fill:red}", ".a{fill:red}"];
  for (const sheet of small) assert.equal(await said(sheet), undefined, sheet);
  const large = ".a{fill:red}".repeat(200000);
  assert.match(await said(large), /1 drawing has a style sheet too large to use/);
  assert.equal(await said(large, true), undefined);
});

test("a copy of a note whose sheet is too large loses it, and the save says so, whichever of the two comes first", async () => {
  const svgContent = `<svg viewBox="0 0 9 9"><style>${".a{fill:red}".repeat(200000)}</style><path class="a" d="M0 0h9v9z"/></svg>`;
  const [kept, copy, other] = ["kept", "copy", "other"].map((id) => ({ options: { id, svgContent } }));
  const stored = { holds: (_path, note) => note.options.id === "kept", was: (_path, note) => (note.options.id === "kept" ? note : undefined) };
  for (const nodes of [[kept, copy], [copy, kept], [other, kept, copy]]) {
    const read = newReading();
    const set = await plainSetInTurns({ nodes }, { read, stored });
    for (const [i, note] of nodes.entries()) assert.equal(set.nodes[i].options.svgContent.includes("<style"), note === kept, note.options.id);
    assert.match(drawingsLeft(read)?.message ?? "", /1 drawing has a style sheet too large to use/);
  }
  const read = newReading();
  await plainSetInTurns({ nodes: [kept] }, { read, stored });
  assert.equal(drawingsLeft(read)?.message, undefined);
});

test("a teammate's change another person's page passed on is logged as saved by that person, and as not their own", async () => {
  const { core, events } = setup();
  await seed(core);
  const save = () => core.save({ slateId: "s1", actor: { ...person, passesOn: true }, source: "autosave", saveId: "p1", kept: true, build: setNodes([note("a", "Ana's"), note("b", "Beta"), note("c", "Gamma")]) });
  await save();
  const { actor } = await events.findOne({ slateId: "s1", revision: 2 });
  assert.deepEqual(actor, { kind: "person", userId: "owner", passedOn: true });
  await save();
  assert.equal(await events.findOne({ slateId: "s1", revision: 3 }), null, "sent twice, stored once");
});
