// What an agent takes back, and a diagram it syncs, never takes a note away that a person has an open comment on: the note stays with its
// lines, and the answer names it and who commented. A person's own Undo works as always and says it. (Before, the note went, and the comment stood on nothing.)
// Run: node --import ./scripts/one-engine.mjs --test scripts/undo-comments.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { find, ids, letEditDirectly, lines, redo, sync, text, undo, without, world } from "./import-undo-world.mjs";
import { commentsList, commentsResolve } from "../web/app/server/actions/comments.mjs";
import { slatesUndo } from "../web/app/server/actions/slate-undo.mjs";
import { createNoteWordsKeeper } from "../web/app/server/common/note-words-kept.mjs";
import { matchFacilitationIntent as matchChatIntent } from "../web/app/imports/api/common/chat-intents/facilitation-match.mjs";
import { startIntent } from "../web/app/imports/api/common/chat-intents/facilitation-run.mjs";
import { createUndoTalk, undoSaid } from "../web/app/imports/api/common/open-comments.mjs";

/** The world with an open comment by Ben on some notes: rows as they are stored, asked for as actions/mount.js asks. */
async function commented(t, ...notes) {
  const w = world(t), rows = [];
  const on = { rows, add: (nodeId, more = {}) => rows.push({ nodeId, createdByUserId: "ben", createdByUserName: "Ben", text: "Why?", resolved: false, ...more }), clear: () => { rows.length = 0; } };
  notes.forEach((id) => on.add(id));
  w.deps.comments = { list: async ({ slateId }) => (slateId === w.slate("demo")._id ? [...rows] : []) };
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  return { w, agent, on };
}
const draw = (w, who, mermaid) => w.registry.run(who, "slates.importMermaid", { shareId: "demo", mermaid });
const named = (w, words) => w.slate("demo").nodes.find(({ options }) => options.text === words)?.options.id;
const three = 'flowchart LR\n  a["Plan"] --> b["Build"] --> c["Ship"]\n';

test("an import taken back: the note somebody commented on stays and is named, the rest goes; the question counts what goes", async (t) => {
  const { w, agent, on } = await commented(t);
  await letEditDirectly(w, agent);
  const had = ids(w), hadLines = lines(w);
  await draw(w, agent, three);
  const build = named(w, "Build");
  const peek = () => slatesUndo.peek(agent, { shareId: "demo" }, { deps: w.deps, resource: w.slate("demo"), now: () => Date.now() });
  assert.deepEqual([(await peek()).removes, (await peek()).parts], [5, undefined], "three notes and two lines");
  on.add(build);
  assert.equal((await peek()).removes, 4);
  assert.deepEqual((await peek()).parts, [{ shareId: "demo", count: 4, rules: ["Build stays: Ben commented on it."] }], "the question says what stays");
  const { body } = await undo(w, agent);
  assert.deepEqual(body.left, [{ kind: "note", id: build, reason: "Ben commented on it" }]);
  assert.equal(body.message, "Undid your last edit. One part was left as it is now: see left. Build stays: Ben commented on it.");
  assert.deepEqual([ids(w), lines(w)], [[...had, build], hadLines]);
  // made again, the diagram is whole: the note that stayed is the same one
  assert.equal((await redo(w, agent)).status, 200);
  assert.deepEqual(["Plan", "Build", "Ship"].map((words) => w.slate("demo").nodes.filter(({ options }) => options.text === words).length), [1, 1, 1]);
  assert.equal(named(w, "Build"), build);
  assert.equal(lines(w).length, hadLines.length + 2);
});

test("notes with comments keep the line between them; when nothing else is left, nothing is saved and the answer says so", async (t) => {
  const { w, agent, on } = await commented(t);
  await letEditDirectly(w, agent);
  await draw(w, agent, three);
  for (const words of ["Plan", "Build", "Ship"]) on.add(named(w, words));
  const at = w.slate("demo").revision, all = [ids(w), lines(w)];
  const { body } = await undo(w, agent);
  assert.deepEqual([ids(w), lines(w), w.slate("demo").revision], [...all, at]);
  assert.deepEqual(body.left.map(({ kind, reason }) => `${kind}: ${reason}`).sort(), [...Array(2).fill("connection: a note at its end stays"), ...Array(3).fill("note: Ben commented on it")]);
  assert.equal(body.message, "Nothing was changed. 5 parts were left as they are now: see left. Plan stays: Ben commented on it. Build stays: Ben commented on it. Ship stays: Ben commented on it.");
});

test("a note added by an ordinary edit stays the same way", async (t) => {
  const { w, agent, on } = await commented(t);
  await letEditDirectly(w, agent);
  await w.registry.run(agent, "slates.applyOperations", { shareId: "demo", expectedRevision: w.slate("demo").revision ?? 0, plan: { message: "A note", operations: [{ kind: "add_nodes", count: 1, text: "Ask legal" }] } });
  const id = named(w, "Ask legal");
  assert.ok(id);
  on.add(id);
  assert.deepEqual((await undo(w, agent)).body.left, [{ kind: "note", id, reason: "Ben commented on it" }]);
  assert.ok(find(w, id));
});

test("a sync drops no note with comments, and says why; redo of a sync doesn't either", async (t) => {
  const { w, agent, on } = await commented(t, "second");
  const base = await text(w, agent), dropped = without(base, "second");
  const kept = (await sync(w, agent, base, dropped)).body;
  assert.deepEqual([kept.deleted, kept.kept, kept.warnings.length], [[], ["second"], 1]);
  assert.match(kept.warnings[0], /\(second\) stays: Ben commented on it\.$/);
  assert.deepEqual([ids(w), lines(w)], [["welcome", "second"], ["welcome->second"]]);
  on.clear();
  assert.deepEqual((await sync(w, agent, base, dropped)).body.deleted, ["second"]);
  await undo(w, agent);
  on.add("second");
  assert.deepEqual((await redo(w, agent)).body.left.find(({ kind }) => kind === "note"), { kind: "note", id: "second", reason: "Ben commented on it" });
  assert.deepEqual([ids(w), lines(w)], [["welcome", "second"], ["welcome->second"]]);
});

test("a closed comment holds no note, nor does one the Slatebox agent wrote; the agent's own person's does", async (t) => {
  for (const [more, stays] of [[{ resolved: true }, false], [{ fromAgent: true, createdByUserId: "slatebox-agent" }, false], [{ createdByUserId: "owner", createdByUserName: "Ada" }, true]]) {
    const { w, agent, on } = await commented(t);
    await letEditDirectly(w, agent);
    await draw(w, agent, three);
    const build = named(w, "Build");
    on.add(build, more);
    const { body } = await undo(w, agent);
    assert.equal(Boolean(find(w, build)), stays, JSON.stringify(more));
    if (stays) assert.match(body.message, /Build stays: Ada commented on it\.$/);
  }
});

const rowsOf = (...all) => all.map(([nodeId, who, more]) => ({ nodeId, createdByUserId: who.toLowerCase(), createdByUserName: who, resolved: false, ...more }));

test("a person's own Undo says once whose comments stood on what it took away", () => {
  const talk = createUndoTalk(), note = (id, text) => ({ options: { id, text } });
  const rows = rowsOf(["b", "Ben"], ["b", "Ada"], ["c", "Cara", { resolved: true }], ["d", "Ada"]);
  const step = (action, removed, all = rows, outcome = { action, done: true }) => { talk.heard({ type: "onSlateReplaced", data: { action, removed } }); return talk.said(outcome, all, "ada"); };
  talk.know([note("b", "Build"), note("c", "Ship"), note("d", "Mine")], rows);
  assert.equal(step("undo", ["b", "c"]), "Ben commented on Build. Redo brings it back.");
  assert.equal(talk.said({ action: "undo", done: true }, rows, "ada"), null, "once");
  assert.equal(step("redo", ["b"]), "Ben commented on Build. Undo brings it back.");
  assert.equal(step("undo", ["c", "d"]), null, "closed ones and one's own are not said");
  assert.equal(step("undo", []), null);
  assert.equal(step("undo", ["b"], rows, { action: "undo", done: false }), null);
  assert.equal(step("undo", ["b", "c", "d"], rowsOf(["b", "Ben"], ["c", "Cara"], ["d", "Dan"])), "Ben and 2 others commented on notes this took away. Redo brings them back.");
  assert.equal(step("undo", ["b", "c"], rowsOf(["b", "Ben"], ["c", "Ben"])), "Ben commented on notes this took away. Redo brings them back.");
  // a teammate's or a restored version's whole slate is not this person's undo
  talk.heard({ type: "onSlateReplaced", data: { action: "restored", removed: ["b"] } });
  assert.equal(talk.said({ action: "undo", done: true }, rows, "ada"), null);
});

test("an undo that took something back never says there was nothing of yours", () => {
  const message = "Someone else changed that since, so there was nothing of yours to take back there.";
  assert.equal(undoSaid({ action: "undo", done: false, skipped: 1, message }), message);
  assert.equal(undoSaid({ action: "undo", done: true, skipped: 0, message }), "Someone else changed part of that since, so that part stays. The rest was taken back.");
  assert.equal(undoSaid({ action: "redo", done: true, skipped: 0, message }), "Someone else changed part of that since, so that part stays. The rest was made again.");
  assert.equal(undoSaid({ action: "undo", done: true, skipped: 1, message }), "Someone else changed your last step since, so it stays. The one before it was taken back.");
  assert.equal(undoSaid({ action: "undo", done: true, skipped: 0, message: null }), null);
});

const guess = (cards, notes = null) => ({ revision: 1, model: { kind: "workshop", version: 1, workshop: {
  version: 1, title: "Guess", lanes: ["tray", "yes", "no"].map((id) => ({ id, label: id })), cards: [{ id: "chip", label: "chip", laneId: "tray" }, ...cards],
  quiz: { mode: "practice", tray: "tray", questions: [{ qid: "q", prompt: "Well?", lanes: ["yes", "no"], cards: ["chip"] }] },
  behaviour: { version: 1, rev: 1, rules: notes ? [{ id: "r", kind: "reveal", on: true, severity: "warn", set: { by: "own", at: "2026-12-01T00:00:00.000Z", via: "canvas" }, after: "answer", notes }] : [] },
} } });

test("a comment keeps what its note said when a save takes the note away; phones' answers and a quiz leave nothing", async () => {
  const told = [], on = ["gone", "bubble", "rr1234567-1", "stays"];
  const keep = createNoteWordsKeeper({ comments: { distinct: async () => on, updateMany: async (which, change) => { told.push([which.nodeId, change.$set.noteWords]); } } });
  const note = (id, text, more) => ({ options: { id, text, ...more } });
  const slate = { _id: "s", nodes: [note("gone", "  Ask\nlegal "), note("bubble", "x", { isComment: true }), note("rr1234567-1", "My answer"), note("stays", "Here"), note("quiet", "No comment")] };
  await keep({ kind: "saved", slate, set: { nodes: [note("stays", "Here")] } });
  assert.deepEqual(told, [["gone", "Ask legal"]]);
  await keep({ kind: "saved", slate, set: { name: "Other" } });
  await keep({ kind: "saved", slate, set: { nodes: [note("stays", "Here")], creative: guess([{ id: "gone", label: "Ask legal", laneId: "tray" }]) } });
  await keep({ kind: "saved", slate: { ...slate, creative: guess([], ["stays"]) }, set: { nodes: [] } });
  assert.equal(told.length, 1, "nothing went; a note that became a card; a quiz");
});

test("the list says to a person that a comment's note was deleted, and what it said; an agent's answer is as it was", async () => {
  const rows = [{ _id: "k1", nodeId: "gone", noteWords: "Ask legal", text: "Why?", createdByUserId: "ben", createdByUserName: "Ben" }, { _id: "k2", nodeId: "here", noteWords: "old", text: "Ok" }];
  const deps = { comments: { list: async () => rows, left: async ({ nodeId }) => rows.filter((row) => row.nodeId === nodeId).length, resolve: async () => 1 } }, resource = { _id: "s", nodes: [{ options: { id: "here", text: "Here" } }] };
  const read = async (kind) => (await commentsList.handler({ kind, userId: "ada" }, {}, { deps, resource })).comments;
  const [first, second] = await read("person");
  assert.deepEqual([first.noteGone, first.noteWords, "noteGone" in second, "noteWords" in second], [true, "Ask legal", false, false]);
  assert.ok((await read("agent")).every((row) => !("noteGone" in row) && !("noteWords" in row)));
  const [asCard] = (await commentsList.handler({ kind: "person", userId: "ada" }, {}, { deps, resource: { ...resource, creative: guess([{ id: "gone", label: "Ask legal", laneId: "tray" }]) } })).comments;
  assert.equal("noteGone" in asCard, false, "it is a card now");
  const close = (kind, noteId) => commentsResolve.handler({ kind, userId: "ada" }, { noteId, resolved: true }, { deps, resource });
  assert.equal((await close("person", "gone")).comments, 1);
  await assert.rejects(close("agent", "gone"), { status: 404 });
  await assert.rejects(close("person", "never"), { status: 404 });
  const { card } = await startIntent(matchChatIntent("show comments"), { shareId: "s", slate: resource, call: async () => ({ comments: await read("person") }) });
  assert.deepEqual(card.notes.map(({ noteText, gone }) => [noteText, gone]), [["Ask legal", true], ["Here", undefined]]);
});
