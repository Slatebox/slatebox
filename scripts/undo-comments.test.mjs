// What an agent takes back, and a diagram it syncs, never takes a note away that a person has an open comment on: the note stays with its
// lines, and the answer names it and who commented. A person's own Undo works as always and says it. (Before, the note went, and the comment stood on nothing.)
// Run: node --import ./scripts/one-engine.mjs --test scripts/undo-comments.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { find, ids, letEditDirectly, lines, person, redo, sync, text, undo, without, world } from "./import-undo-world.mjs";
import { commentsList, commentsRemove, commentsResolve } from "../web/app/server/actions/comments.mjs";
import { createNoteWordsKeeper } from "../web/app/server/common/note-words-kept.mjs";
import { matchFacilitationIntent as matchChatIntent } from "../web/app/imports/api/common/chat-intents/facilitation-match.mjs";
import { startIntent } from "../web/app/imports/api/common/chat-intents/facilitation-run.mjs";
import { createUndoTalk, undoSaid } from "../web/app/imports/api/common/open-comments.mjs";
import { createSlateVersions } from "../web/app/server/slate-versions/core.mjs";

/** The world with an open comment by Ben on some notes: rows as they are stored, asked for as actions/mount.js asks. */
async function commented(t, ...notes) {
  const w = world(t), rows = [];
  const on = { rows, add: (nodeId, more = {}) => rows.push({ nodeId, createdByUserId: "ben", createdByUserName: "Ben", text: "Why?", resolved: false, ...more }), clear: () => { rows.length = 0; } };
  notes.forEach((id) => on.add(id));
  // (a reader's list is cut at 500, as there)
  w.deps.comments = { list: async ({ slateId, unresolved, all = false }) => (slateId === w.slate("demo")._id ? rows.filter((row) => !unresolved || !row.resolved).slice(0, all ? undefined : 500) : []) };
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
  // (asked as the exec gate asks, with the clock of this world: an edit older than three days has nothing to say)
  const peek = () => w.registry.peek(agent, "slates.undo", { shareId: "demo" });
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

/** What the keeper asks of the comments' collection: distinct, and updateMany of one note's, unless a newer save wrote them ($not, $gt). */
function commentRows(rows) {
  return {
    rows,
    distinct: async (key, { slateId }) => [...new Set(rows.filter((row) => row.slateId === slateId).map((row) => row[key]))],
    async updateMany({ slateId, nodeId, noteWordsAt }, { $set = {}, $unset = {} }) {
      for (const row of rows.filter((one) => one.slateId === slateId && one.nodeId === nodeId && !(noteWordsAt && one.noteWordsAt > noteWordsAt.$not.$gt))) {
        Object.assign(row, $set);
        for (const key of Object.keys($unset)) delete row[key];
      }
    },
  };
}

/** The comments as they are stored, and the slate's saves told to them, each a revision on: went(notes after) and who said what is kept. */
async function told(...nodeIds) {
  const comments = commentRows(nodeIds.map((nodeId) => ({ _id: `c-${nodeId}`, slateId: "s", nodeId, text: "Why?" })));
  const keep = createNoteWordsKeeper({ comments, onError: (error) => { throw error; } });
  let slate = { _id: "s", nodes: [] }, revision = 0;
  const save = async (nodes, more = {}) => { const set = { nodes, ...more }; await keep({ kind: "saved", slate, set, revision: ++revision }); slate = { ...slate, ...set }; };
  const words = async () => Object.fromEntries(comments.rows.filter((row) => "noteWords" in row).map((row) => [row.nodeId, row.noteWords]));
  return { comments, keep, save, words, of: () => slate };
}
const noted = (id, text, more) => ({ options: { id, text, ...more } });

test("a comment keeps what its note said when a save takes the note away; phones' answers, a card and a quiz leave nothing", async () => {
  const { save, words } = await told("gone", "bubble", "rr1234567-1", "stays", "card");
  const stays = noted("stays", "Here");
  await save([noted("gone", "  Ask\nlegal "), noted("bubble", "x", { isComment: true }), noted("rr1234567-1", "My answer"), stays, noted("quiet", "No comment"), noted("card", "A card soon")]);
  await save([stays], { creative: guess([{ id: "card", label: "A card soon", laneId: "tray" }]) });
  assert.deepEqual(await words(), { gone: "Ask legal" });
  await save([stays, noted("gone", "Again")], { creative: guess([], ["stays"]) });
  await save([]);
  assert.deepEqual(await words(), {}, "a board that keeps notes back leaves none");
});

test("the words go again as soon as the note is back, and one that is emptied and then deleted leaves none", async () => {
  const { save, words } = await told("door");
  await save([noted("door", "Door code 4471")]);
  await save([]);
  assert.deepEqual(await words(), { door: "Door code 4471" });
  await save([noted("door", "Door code 4471")]);
  assert.deepEqual(await words(), {}, "the note is back");
  await save([noted("door", "")]);
  await save([]);
  assert.deepEqual(await words(), {}, "emptied, then deleted");
});

test("an older save told late writes over nothing a newer one said", async () => {
  const { comments, keep, words } = await told("door");
  const full = { _id: "s", nodes: [noted("door", "Door code 4471")] }, empty = { _id: "s", nodes: [noted("door", "")] };
  await keep({ kind: "saved", slate: empty, set: { nodes: [] }, revision: 9 });
  await keep({ kind: "saved", slate: full, set: { nodes: [] }, revision: 5 });
  assert.deepEqual(await words(), {});
  assert.equal(comments.rows[0].noteWordsAt, 9);
});

const GONE = { _id: "k1", nodeId: "gone", noteWords: "Ask legal", text: "Why?", createdByUserId: "ben", createdByUserName: "Ben" }, HERE = { _id: "k2", nodeId: "here", noteWords: "old", text: "Ok", createdByUserId: "ben" };
function listed(more = {}) {
  const rows = [GONE, HERE], removed = [];
  const deps = { comments: { list: async () => rows, get: async ({ commentId }) => rows.find((row) => row._id === commentId), left: async ({ nodeId }) => rows.filter((row) => row.nodeId === nodeId).length, resolve: async () => 1, remove: async ({ commentId }) => { removed.push(commentId); return 1; } }, mayRemoveOthersComments: async () => false, slateVersions: { seesDeleted: async ({ userId }) => userId === "ada" } };
  const resource = { _id: "s", shareId: "s", nodes: [{ options: { id: "here", text: "Here" } }], ...more };
  const who = (kind, extra = {}) => ({ kind, userId: "ada", ...extra });
  const read = async (principal, canEdit = true) => (await commentsList.handler(principal, {}, { deps, resource, access: { canEdit } })).comments;
  const remove = (principal, commentId, canEdit = true) => commentsRemove.handler(principal, { commentId }, { deps, resource, access: { canEdit }, now: () => Date.now() });
  return { rows, removed, deps, resource, who, read, remove };
}

test("who sees deleted notes in Versions reads what a comment's deleted note said; everybody else only that it was deleted; an agent's answer is as it was", async () => {
  const { deps, resource, who, read } = listed();
  const [first, second] = await read(who("person"));
  assert.deepEqual([first.noteGone, first.noteWords, first.removable, "noteGone" in second, "noteWords" in second, "removable" in second], [true, "Ask legal", true, false, false, false]);
  const [edits] = await read(who("person", { userId: "eve" }));
  assert.deepEqual([edits.noteGone, "noteWords" in edits, edits.removable], [true, false, true], "somebody else who may edit removes it, and reads no words");
  const [looks] = await read(who("person", { userId: "eve" }), false);
  assert.deepEqual([looks.noteGone, "noteWords" in looks, "removable" in looks], [true, false, false]);
  for (const other of [who("agent"), who("visitor"), who("person", { tokenId: "t" }), who("person", { runId: "r" }), who("person", { via: "exec" })])
    assert.doesNotMatch(JSON.stringify(await read(other)), /noteGone|noteWords|removable|Ask legal/, JSON.stringify(other));
  const [asCard] = await listed({ creative: guess([{ id: "gone", label: "Ask legal", laneId: "tray" }]) }).read(who("person"));
  assert.equal("noteGone" in asCard, false, "it is a card now");
  const close = (kind, noteId) => commentsResolve.handler({ kind, userId: "ada" }, { noteId, resolved: true }, { deps, resource });
  assert.equal((await close("person", "gone")).comments, 1);
  await assert.rejects(close("agent", "gone"), { status: 404 });
  await assert.rejects(close("person", "never"), { status: 404 });
  const card = async (canEdit) => (await startIntent(matchChatIntent("show comments"), { shareId: "s", slate: resource, call: async () => ({ comments: await read(who("person", canEdit ? {} : { userId: "eve" }), canEdit) }) })).card;
  assert.deepEqual((await card(true)).notes.map(({ noteText, gone, comments }) => [noteText, gone, comments[0].removable]), [["Ask legal", true, true], ["Here", undefined, undefined]]);
  assert.deepEqual((await card(false)).notes.map(({ noteText, gone, comments }) => [noteText, gone, comments[0].removable]), [["A note", true, undefined], ["Here", undefined, undefined]]);
});

test("the words of a deleted note go to the very people who see it in Versions and put it back, whatever their right to edit", async () => {
  const role = { max: "manager", olga: "owner", ed: "editor", com: "commenter", vic: "viewer" }, student = new Set(["sam"]);
  const kept = { _id: "v1", slateId: "s", userId: null, kept: "emptied", gone: ["gone"], created: new Date(), snapshot: JSON.stringify({ options: {}, nodes: [{ options: { id: "gone", text: "Ask legal" } }] }) };
  // the one version against a question, as the database reads it (a field that is not there is null)
  const holds = (want, name) => { const has = kept[name] ?? null;
    if (want === null || typeof want !== "object") return has === want;
    return Object.entries(want).every(([op, value]) => { switch (op) { case "$in": return value.includes(has); case "$ne": return has !== value; case "$exists": return (name in kept) === value; default: throw new Error(`the test's store knows no ${op}`); } }); };
  const fits = (query) => Object.entries(query).every(([name, want]) => (name === "$or" ? want.some(fits) : holds(want, name)));
  const asked = [], before = [], saved = [];
  const versions = createSlateVersions({
    snapshots: { find: async (query) => (fits(query) ? [kept] : []), count: async (query) => (fits(query) ? 1 : 0), findOne: async (query) => (fits(query) ? kept : null),
      // (a restore keeps the slate as it was right before)
      keep: async (row) => { before.push(row); }, drop: async () => {} },
    projectRoleOf: async (_slate, { userId }) => { asked.push(userId); return role[userId] ?? null; }, emptiedFor: async (userId) => !student.has(userId),
    saveCore: { save: async ({ build }) => { saved.push((await build({ nodes: [] })).set.nodes.map(({ options }) => options.id)); return { revision: 2 }; } },
  });
  const told = async (userId, slate, canEdit = true) => {
    const { deps, resource, who } = listed(slate); deps.slateVersions = versions;
    const [row] = (await commentsList.handler(who("person", { userId }), {}, { deps, resource, access: { canEdit } })).comments;
    assert.equal(row.noteGone, true);
    const back = await versions.restore(who("person", { userId }), { ...resource, _id: "s" }, { versionId: "v1", emptied: true }).then(() => true, ({ code }) => { assert.match(code, /^(forbidden|version_not_found)$/); return false; });
    assert.equal(row.noteWords === "Ask legal", back, `${userId}: the comment and Versions say the same`);
    return back;
  };
  const inProject = { userId: "ada", projectId: "p" };
  for (const [userId, sees] of [["ada", true], ["max", true], ["olga", true], ["ed", false], ["com", false], ["vic", false], ["link", false]]) for (const canEdit of [true, false]) assert.equal(await told(userId, inProject, canEdit), sees, userId);
  assert.equal(await told("max", { userId: "ada" }), false, "a role in a project the slate is not in");
  assert.equal(await told("sam", { userId: "sam" }), false, "a student is told of no kept notes, on a slate of their own neither");
  assert.deepEqual(saved, Array(6).fill(["gone"]), "the note is back for the three who may, each time, and for nobody else");
  assert.deepEqual(before.map((row) => row.userId), ["ada", "ada", "max", "max", "olga", "olga"]);
  asked.length = 0;
  const quiet = listed(inProject); quiet.deps.slateVersions = versions; quiet.rows.shift();
  await quiet.read(quiet.who("person", { userId: "ed" }));
  assert.deepEqual(asked, [], "nobody's role is looked up where no note was deleted");
});

test("whoever may edit the slate removes a comment whose note was deleted, on the page; nobody else, and no other comment", async () => {
  const { removed, who, remove } = listed();
  const refused = { status: 403 };
  await assert.rejects(remove(who("person"), "k1", false), refused);
  await assert.rejects(remove(who("agent"), "k1"), refused);
  await assert.rejects(remove(who("person", { tokenId: "t" }), "k1"), refused);
  await assert.rejects(remove(who("person"), "k2"), refused, "its note is there");
  await assert.rejects(listed({ creative: guess([{ id: "gone", label: "Ask legal", laneId: "tray" }]) }).remove(who("person"), "k1"), refused, "it is a card");
  assert.deepEqual(removed, []);
  assert.equal((await remove(who("person"), "k1")).removed, true);
  assert.deepEqual(removed, ["k1"]);
});

const OWNER = { ...person };
const decide = (w, who, decision, actionId) => w.registry.run(who, "suggestions.decide", { shareId: "demo", decision, actionId });

test("an agent takes back what a person kept: the note somebody commented on stays with its line, and is named; its person's own Undo takes it", async (t) => {
  for (const who of ["agent", "person"]) {
    const { w, agent, on } = await commented(t);
    const had = ids(w), [{ actionId }] = (await draw(w, agent, three)).body.suggestions;
    await decide(w, OWNER, "keep", actionId);
    const [plan, build] = ["Plan", "Build"].map((words) => named(w, words));
    on.add(plan);
    on.add(build);
    const { body } = await decide(w, who === "agent" ? agent : OWNER, "undo", actionId);
    if (who === "person") { assert.deepEqual([ids(w), body.left], [had, []]); continue; }
    assert.deepEqual(ids(w).sort(), [...had, plan, build].sort());
    assert.equal(find(w, plan).relationships.associations.length + find(w, build).relationships.associations.length, 1, "the line between them");
    assert.deepEqual(body.left.map(({ reason }) => reason).sort(), ["A note at its end stays.", "Build stays: Ben commented on it.", "Plan stays: Ben commented on it."]);
    assert.equal(body.undone.length, 2, "Ship and its line");
    // once the comments are closed, the rest goes too
    on.clear();
    await decide(w, agent, "undo", actionId);
    assert.deepEqual(ids(w), had);
  }
});

test("a page an agent made stays while somebody's note with an open comment is on it, on both ways an agent takes its work back", async (t) => {
  const was = process.env.SLATEBOX_DESIGN;
  process.env.SLATEBOX_DESIGN = "1";
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was; });
  for (const direct of [true, false]) {
    const { w, agent, on } = await commented(t);
    if (direct) await letEditDirectly(w, agent);
    const style = { page: { w: 800, h: 800, unit: "px", name: "P" } };
    const operations = [{ kind: "add_nodes", count: 1, ids: ["sheet"], text: "", x: 4000, y: 4000, width: 800, height: 800, style }, { kind: "add_nodes", count: 1, ids: ["other"], text: "Else", x: 4300, y: 4300, width: 100, height: 60 }];
    const { body: made } = await w.registry.run(agent, "slates.applyOperations", { shareId: "demo", expectedRevision: w.slate("demo").revision ?? 0, plan: { message: "A page", operations } });
    if (!direct) await decide(w, OWNER, "keep", made.suggestion.actionId);
    const mine = structuredClone(find(w, "other"));
    Object.assign(mine.options, { id: "words", name: "words", text: "Ask legal", pageId: "sheet", yPos: 4100, y: 4100 });
    w.slate("demo").nodes.push(mine);
    on.add("words");
    const { body } = direct ? await undo(w, agent) : await decide(w, agent, "undo", made.suggestion.actionId);
    assert.deepEqual([Boolean(find(w, "sheet")), Boolean(find(w, "words")), Boolean(find(w, "other"))], [true, true, false], direct ? "undo_my_edit" : "decide_suggestions");
    assert.deepEqual(body.left.map(({ reason }) => reason), [direct ? "a note on it has comments" : "Ask legal stays, and the page it is on: Ben commented on it."]);
  }
});

test("a slate with more than 500 comments: the one that counts is found wherever it stands", async (t) => {
  const { w, agent, on } = await commented(t);
  await letEditDirectly(w, agent);
  await draw(w, agent, three);
  for (let n = 0; n < 501; n += 1) on.add("welcome", { _id: `m${n}` });
  const build = named(w, "Build");
  on.add(build);
  await undo(w, agent);
  assert.ok(find(w, build), "the comment after the 500th");
  // the list the app itself asks (actions/mount.js) is cut at 500 for a reader, never for this
  assert.match(readFileSync(new URL("../web/app/server/actions/mount.js", import.meta.url), "utf8"), /list: async \(\{[^}]*all = false \}\)[\s\S]{0,300}?\(!all && \{ limit: 500 \}\)/);
});
