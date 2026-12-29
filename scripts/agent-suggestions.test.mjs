// What agents suggest, live on the slate (server/agents/suggestions.mjs, the slates.applyOperations
// routing and server/actions/agent-suggestions.mjs): an agent's canvas edit becomes ghosts for
// everyone on the slate, people who may edit keep or discard them, each agent's work undoes on its
// own, the edit-directly mode and Pause all, attribution, and the same rules on exec and MCP.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createSuggestionStore, addNoteOps, diffItems, publicAction, summarize, choreography, keepMsOf, pageActions, SUGGESTION_LIMITS, shownTo, visibleTo, waitingPrints, withOwnGhosts } from "../web/app/server/agents/suggestions.mjs";
import { WORDS_STAY, asSeen, wordsLeftOut } from "../web/app/imports/api/common/suggestion-view.mjs";
import { lineOps, pendingOf, planKeep } from "../web/app/imports/api/common/suggestion-keep.mjs";
import { drawingsLeft, TOO_MUCH } from "../web/app/server/common/plain-stored.mjs";
import { applyToCanvas } from "../web/app/server/actions/slate-operations.mjs";
import { safeIconUrl } from "../web/app/server/presence/agentPresence.mjs";
import { reportedClientName } from "../web/app/server/mcp/endpoint.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { buildClientManifest, renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { boundActions } from "../web/app/server/actions/exec-binding.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { memoryCollection, makeExecWorld } from "./exec-test-world.mjs";
import { memoryMongo } from "./memory-mongo.mjs";
import { createOutsideSuggestions } from "../web/app/server/common/outside-names.mjs";
import { slateForReader, suggestedForReader } from "../web/app/server/common/slate-for-reader.mjs";

const appRequire = createRequire(new URL("../web/app/package.json", import.meta.url));
const { readConnector, readNote, applyPlanToJSON } = await import(appRequire.resolve("slateboxjs/operations"));

const ALL = ["slates:read", "slates:write", "slates:delete"];
const person = (userId = "owner", kind = "person") => ({ kind, userId, tokenId: null, tokenName: null, scopes: ALL });

function world(options = {}, store = {}) {
  const w = makeExecWorld(options);
  let n = 0;
  const flags = { editDirectly: false };
  const editors = new Set();
  const rows = store.collection ?? memoryCollection();
  w.deps.suggestions = createSuggestionStore({
    collection: rows,
    controls: memoryCollection(),
    identify: w.presence.identify,
    applyPlan: async () => { throw new Error("keep and undo pass their own save"); },
    findName: async (id) => ({ owner: "Ada", other: "Ben" })[id] ?? "Someone",
    newId: () => `s${++n}`,
    ...store,
  });
  w.deps.agentOptions = { editDirectly: () => flags.editDirectly };
  w.deps.resolveSlateForUser = async (shareId, userId) => {
    const slate = w.slate(shareId);
    if (!slate) return null;
    const own = slate.userId === userId;
    return { slate, canRead: own || editors.has(userId) || slate.options.isPublic === true, canEdit: own || editors.has(userId) };
  };
  return Object.assign(w, { flags, editors, rows });
}

const add = (text, extra = {}) => ({ kind: "add_nodes", count: 1, shape: "rectangle", text, ...extra });
const edit = (w, principal, operations, { shareId = "demo", message = "Ideas" } = {}) =>
  w.registry.run(principal, "slates.applyOperations", { shareId, expectedRevision: w.slate(shareId).revision ?? 0, plan: { message, operations } });
const decide = (w, principal, input) => w.registry.run(principal, "suggestions.decide", { shareId: "demo", ...input });
const list = async (w, principal = person()) => (await w.registry.run(principal, "suggestions.list", { shareId: "demo" })).body;
// Keep all on an agent's chip: each of its actions with something waiting.
async function keepAll(w, principal, agentId) {
  const out = { kept: [], refused: [] };
  for (const action of (await list(w)).actions.filter((a) => a.agentId === agentId && a.items.some((item) => item.state === "pending"))) {
    const { body } = await decide(w, principal, { decision: "keep", actionId: action.actionId });
    out.kept.push(...body.kept);
    out.refused.push(...body.refused);
  }
  return out;
}
const ids = (w, shareId = "demo") => w.slate(shareId).nodes.map((node) => node.options.id);

test("an agent's canvas edit is shown live as suggestions, not saved; its pointer visits each ghost and says what it suggests", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const before = structuredClone(w.slate("demo").nodes);
  const out = await edit(w, agent, [add("Idea A"), add("Idea B"), { kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "Second, sharper" } }, { kind: "connect_nodes", from: { ids: ["second"] }, to: { ids: ["welcome"] } }]);
  assert.equal(out.status, 202);
  assert.equal(out.body.outcome, "suggested");
  assert.equal(out.body.mode, "save");
  assert.match(out.body.message, /^Suggested on the slate: 2 new notes, 1 change and 1 line/);
  assert.deepEqual(w.slate("demo").nodes, before, "nothing is saved");
  assert.equal(out.body.revision, w.slate("demo").revision ?? 0);
  assert.equal(w.runs.length, 0, "no run for canvases to draw");
  const { suggestion } = out.body;
  assert.deepEqual(suggestion.items.map((item) => item.kind).sort(), ["add", "add", "link", "update"]);
  assert.ok(suggestion.items.every((item) => item.state === "pending"));
  const added = suggestion.items.filter((item) => item.kind === "add");
  assert.deepEqual(added.map((item) => item.node.options.text), ["Idea A", "Idea B"]);
  const update = suggestion.items.find((item) => item.kind === "update");
  assert.deepEqual([update.nodeId, update.changes, update.previous], ["second", { text: "Second, sharper" }, { text: "Second" }]);
  assert.equal(suggestion.label, "Ada's agent");
  assert.equal(suggestion.origin, "visiting");
  assert.match(suggestion.agentId, /^[0-9a-f]{12}$/);
  // The pointer: to the first ghost's spot, then each ghost and the changed note, saying what it suggests.
  const [doc] = [...w.presenceRows.docs.values()];
  assert.deepEqual(doc.targets, [...added.map((item) => "ghost-" + item.nodeId), "second"]);
  assert.equal(doc.say, "Suggesting 2 new notes, 1 change and 1 line");
  assert.ok(doc.sayAt instanceof Date);
  const first = added[0].node.options;
  assert.deepEqual(doc.point, { x: Math.round(first.xPos + first.width / 2), y: Math.round(first.yPos + first.height / 2) });
  assert.equal(doc.agentId, suggestion.agentId);
  // Slate settings are not suggested.
  await assert.rejects(edit(w, agent, [{ kind: "update_slate", changes: { name: "Renamed" } }]), { status: 409, code: "needs_direct_edit" });
});

test("someone outside the slate's team reads suggestions through the store's reader, on every surface; the team as they are", async (t) => {
  const w = world({}, { reader: async (slate, userId) => (userId === "owner" ? null : createOutsideSuggestions({ slate, viewerId: userId, findUsers: async () => [{ _id: "owner", emails: [{ address: "ada@x.example" }] }] })) });
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const { body } = await edit(w, agent, [add("One"), add("Two")]);
  await decide(w, person(), { decision: "keep", actionId: body.suggestion.actionId, itemIds: [body.suggestion.items[0].id] });
  w.slate("demo").options.isPublic = true;
  const team = (await list(w)).actions[0];
  assert.deepEqual([team.label, team.items[0].decidedBy], ["Ada's agent", "Ada"]);
  const outside = await list(w, person("other"));
  assert.deepEqual([outside.actions[0].label, outside.agents[0].label, outside.actions[0].items[0].state, outside.actions[0].items[0].decidedBy], ["Teammate's agent", "Teammate's agent", "kept", undefined]);
  // the same list read with the slate, by a token
  const read = async (principal) => (await w.registry.run(principal, "slates.get", { shareId: "demo", include: "suggestions" })).body.suggestions.actions[0];
  assert.equal((await read(agent)).label, "Ada's agent");
  const theirs = await w.principalFor(["slates:read"], "other");
  assert.deepEqual([(await read(theirs)).label, (await read(theirs)).items[0].decidedBy], ["Teammate's agent", undefined]);
  // the live list and the real store are wired to the same reader
  const source = (name) => readFileSync(new URL("../web/app/server/agents/" + name, import.meta.url), "utf8");
  assert.match(source("suggestions-meteor.js"), /reader: suggestionsReader/);
  assert.match(source("suggestions-publication.js"), /reader\.actions\(shownTo\(all, userId\)\)[\s\S]*reader\.controls\(set\)/);
});

test("an agent builds on its own waiting notes: it may connect them and change them, and removing one takes it back", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const first = await edit(w, agent, [add("Draft"), add("Spare")]);
  const [draft, spare] = first.body.suggestion.items.map((item) => item.nodeId);
  const next = await edit(w, agent, [
    { kind: "connect_nodes", from: { ids: ["welcome"] }, to: { ids: [draft] } },
    { kind: "update_nodes", target: { ids: [draft] }, changes: { text: "Draft, final" } },
    { kind: "delete_nodes", target: { ids: [spare] } },
  ]);
  assert.equal(next.status, 202);
  assert.deepEqual(next.body.suggestion.items.map((item) => [item.kind, item.parentId, item.association?.childId]), [["link", "welcome", draft]]);
  const { actions } = await list(w);
  const earlier = actions.find((action) => action.actionId === first.body.suggestion.actionId);
  const byNode = Object.fromEntries(earlier.items.map((item) => [item.nodeId, item]));
  assert.equal(byNode[draft].node.options.text, "Draft, final", "the waiting note changed");
  assert.equal(byNode[draft].state, "pending");
  assert.deepEqual([byNode[spare].state, byNode[spare].reason], ["discarded", "withdrawn"]);
  assert.equal(ids(w).length, 2, "still nothing saved");
});

test("people who may edit keep or discard right on the ghost; readers, other people and the agent itself cannot keep", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const out = await edit(w, agent, [add("Keep me"), add("Drop me")]);
  const { actionId, items } = out.body.suggestion;
  const [keepItem, dropItem] = items;
  // Someone who cannot edit the slate: refused, by the session rule and by the token rule.
  await assert.rejects(decide(w, person("other"), { decision: "keep", actionId }), { status: 404 });
  const theirs = await w.principalFor(["slates:read", "slates:write"], "other");
  await assert.rejects(decide(w, theirs, { decision: "discard", actionId }), { status: 404 });
  w.slate("demo").options.isPublic = true;
  await assert.rejects(decide(w, person("other"), { decision: "keep", actionId }), { status: 403, code: "edit_role_required" });
  const reader = await w.principalFor(["slates:read"]);
  await assert.rejects(decide(w, reader, { decision: "keep", actionId }), { code: "insufficient_scope" });
  w.slate("demo").options.isPublic = false;
  // The agent cannot keep its own suggestions, and no other agent (even the same person's) keeps them either.
  await assert.rejects(decide(w, agent, { decision: "keep", actionId }), { status: 403, code: "people_only" });
  const sibling = await w.principalFor(["slates:read", "slates:write"]);
  await assert.rejects(decide(w, sibling, { decision: "keep", actionId }), { status: 403, code: "people_only" });
  assert.equal(ids(w).length, 2);
  // The owner keeps one: it is saved with its own id and words, through the edit path canvases draw.
  const kept = await decide(w, person(), { decision: "keep", actionId, itemIds: [keepItem.id] });
  assert.deepEqual(kept.body.kept, [{ actionId, itemId: keepItem.id }]);
  assert.ok(ids(w).includes(keepItem.nodeId));
  assert.equal(w.slate("demo").nodes.find((node) => node.options.id === keepItem.nodeId).options.text, "Keep me");
  assert.equal(kept.body.revision, w.slate("demo").revision);
  const run = w.runs.at(-1);
  assert.equal(run.plan.operations[0].kind, "add_nodes");
  assert.deepEqual(run.plan.operations[0].ids, [keepItem.nodeId]);
  assert.equal(run.agent.agentId, out.body.suggestion.agentId, "the run names the agent it came from");
  assert.equal(run.agent.kept, true);
  // A person who was given the edit right discards the other: nothing saved, its ghost goes.
  w.editors.add("other");
  const revision = w.slate("demo").revision;
  const dropped = await decide(w, person("other"), { decision: "discard", actionId, itemIds: [dropItem.id] });
  assert.deepEqual(dropped.body.discarded, [{ actionId, itemId: dropItem.id }]);
  assert.equal(w.slate("demo").revision, revision);
  const { actions } = await list(w);
  assert.deepEqual(actions[0].items.map((item) => [item.state, item.decidedBy]), [["kept", "Ada"], ["discarded", "Ben"]]);
  assert.equal(actions[0].items[0].node, undefined, "a kept note's ghost data is not sent on");
  assert.deepEqual(await w.deps.suggestions.ghostIds("slate-1"), []);
});

test("Keep all keeps every waiting suggestion of one agent in one save; a line brings the new notes at its ends; a gone note is refused", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const a = await edit(w, agent, [add("One")]);
  const one = a.body.suggestion.items[0].nodeId;
  const b = await edit(w, agent, [{ kind: "connect_nodes", from: { ids: ["second"] }, to: { ids: [one] } }, { kind: "update_nodes", target: { ids: ["welcome"] }, changes: { backgroundColor: "#ffcc00" } }]);
  // Keeping only the line brings its new note with it.
  const line = b.body.suggestion.items.find((item) => item.kind === "link");
  const kept = await decide(w, person(), { decision: "keep", actionId: b.body.suggestion.actionId, itemIds: [line.id] });
  assert.equal(kept.body.kept.length, 2);
  assert.ok(ids(w).includes(one));
  assert.ok(w.slate("demo").nodes.find((node) => node.options.id === "second").relationships.associations.some((l) => l.childId === one));
  // A change to a note someone removed meanwhile is refused, and says why.
  const c = await edit(w, agent, [{ kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "Gone soon" } }, add("Two")]);
  w.slate("demo").nodes = w.slate("demo").nodes.filter((node) => node.options.id !== "second");
  const all = await keepAll(w, person(), c.body.suggestion.agentId);
  assert.equal(all.refused.length, 1);
  assert.equal(all.refused[0].reason, "The note is no longer on the slate.");
  assert.equal(all.kept.length, 2, "the colour change and the new note");
  assert.equal(w.slate("demo").nodes.find((node) => node.options.id === "welcome").options.backgroundColor, "#ffcc00");
  const { agents } = await list(w);
  assert.deepEqual(agents.map((x) => x.waiting), [0]);
});

test("an infographic kept on a slate that holds notes: its page and the cards under its lines go to the back, or the lines would be drawn under them", async (t) => {
  const { compile } = await import("../web/app/imports/api/common/infographics/compile.mjs");
  const { slateLineLayout } = await import(appRequire.resolve("slateboxjs/lines"));
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const steps = { id: "steps", kind: "process", heading: "How", data: { steps: ["Mix", "Fold", "Bake"].map((label) => ({ label, note: "a note" })) } };
  const { operations } = compile({ title: "Bread", keyMessage: "Slow", facts: [], sections: [steps, { id: "why", kind: "callout", data: { text: "Slow dough makes the layers." } }] }, { styleId: "editorial", layout: "stack", frame: "portrait", origin: { x: 3000, y: 0 }, seed: 1, prefix: "ig-1" });
  const { body } = await edit(w, agent, operations.filter((op) => op.kind !== "update_slate"));
  const before = ids(w);
  const kept = await decide(w, person(), { decision: "keep", actionId: body.suggestion.actionId });
  assert.equal(kept.body.refused.length, 0);
  const { under, lines } = slateLineLayout(w.slate("demo"));
  assert.ok(lines.some(({ id }) => id.startsWith("ig-1-steps")));
  assert.deepEqual(["ig-1-frame", "ig-1-steps--card-0"].filter((id) => !under.includes(id)), []);
  assert.deepEqual(ids(w).filter((id) => before.includes(id)), before, "the notes that were there keep their order");
});

test("a line is kept when both its ends are: keeping the notes one by one brings the line with the second; discarding either end takes it", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const made = await edit(w, agent, [add("A", { ids: ["na"] }), add("B", { ids: ["nb"] }), add("C", { ids: ["nc"] }),
    { kind: "connect_nodes", from: { ids: ["na"] }, to: { ids: ["nb"] } }, { kind: "connect_nodes", from: { ids: ["nb"] }, to: { ids: ["nc"] } }]);
  const action = made.body.suggestion;
  const item = (nodeId) => action.items.find((i) => i.kind === "add" && i.nodeId === nodeId).id;
  // the first end alone: no line yet
  const first = await decide(w, person(), { decision: "keep", actionId: action.actionId, itemIds: [item("na")] });
  assert.equal(first.body.kept.length, 1);
  // the second end: its note, and the line between the two, in one save
  const before = w.slate("demo").revision;
  const second = await decide(w, person(), { decision: "keep", actionId: action.actionId, itemIds: [item("nb")] });
  assert.equal(second.body.kept.length, 2);
  assert.equal(w.slate("demo").revision, before + 1, "one save, so one undo step");
  assert.ok(w.slate("demo").nodes.find((n) => n.options.id === "na").relationships.associations.some((l) => l.childId === "nb"));
  // discarding the third note takes the line to it
  const gone = await decide(w, person(), { decision: "discard", actionId: action.actionId, itemIds: [item("nc")] });
  assert.equal(gone.body.discarded.length, 2);
  const after = (await list(w)).actions.find((a) => a.actionId === action.actionId);
  assert.equal(after.items.filter((i) => i.state === "pending").length, 0);
});

test("undo of an agent's removal brings back a note that showed another site's picture", async (t) => {
  const w = world();
  t.after(() => w.close());
  w.deps.photoAllowed = (url) => url.startsWith("https://files.slatebox.test/");
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  Object.assign(w.slate("demo").nodes[1].options, { image: "https://pictures.example/a.jpg", imageOrigWidth: 400, imageOrigHeight: 300 });
  const before = ids(w).sort();
  const out = await edit(w, agent, [{ kind: "delete_nodes", target: { ids: ["second"] } }]);
  await keepAll(w, person(), out.body.suggestion.agentId);
  assert.ok(!ids(w).includes("second"));
  await decide(w, person(), { decision: "undo", actionId: out.body.suggestion.actionId });
  assert.deepEqual(ids(w).sort(), before);
  assert.equal(w.slate("demo").nodes.find((node) => node.options.id === "second").options.image, "https://pictures.example/a.jpg");
});

test("a note stored without a font, or with a stack, comes back in the font it was drawn in", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const options = () => w.slate("demo").nodes.find((node) => node.options.id === "second").options;
  for (const stored of [undefined, "Arial, sans-serif", "Georgia"]) {
    if (stored) options().fontFamily = stored;
    else delete options().fontFamily;
    const { body } = await edit(w, agent, [{ kind: "delete_nodes", target: { ids: ["second"] } }]);
    await decide(w, person(), { decision: "keep", actionId: body.suggestion.actionId });
    assert.ok(!ids(w).includes("second"));
    await decide(w, person(), { decision: "undo", actionId: body.suggestion.actionId });
    assert.equal(options().fontFamily, stored === "Georgia" ? "Georgia" : "Arial", String(stored));
    // and a font an agent gave it goes back too
    if (stored) options().fontFamily = stored;
    else delete options().fontFamily;
    const font = await edit(w, agent, [{ kind: "update_nodes", target: { ids: ["second"] }, changes: { fontFamily: "Manrope" } }]);
    await decide(w, person(), { decision: "keep", actionId: font.body.suggestion.actionId });
    assert.equal(options().fontFamily, "Manrope");
    await decide(w, person(), { decision: "undo", actionId: font.body.suggestion.actionId });
    assert.equal(options().fontFamily, stored === "Georgia" ? "Georgia" : "Arial", String(stored));
  }
});

test("what someone locked since is not marked as kept or undone: it says so and stays", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const options = (id = "second") => w.slate("demo").nodes.find((node) => node.options.id === id).options;
  const suggest = async (operation) => (await edit(w, agent, [operation])).body.suggestion.actionId;
  const operations = [{ kind: "delete_nodes", target: { ids: ["second"] } }, { kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "Sharper" } }];
  for (const operation of operations) {
    const actionId = await suggest(operation);
    options().isLocked = true;
    const revision = w.slate("demo").revision ?? 0;
    const { body } = await decide(w, person(), { decision: "keep", actionId });
    assert.deepEqual([body.kept, body.refused.map(({ reason }) => reason)], [[], ["The note is locked. Unlock it first."]]);
    assert.deepEqual([options().text, w.slate("demo").revision ?? 0], ["Second", revision]);
    options().isLocked = false;
  }
  // a new note kept and then locked is not undone behind its lock
  const actionId = await suggest(add("Fresh"));
  const { body: { kept } } = await decide(w, person(), { decision: "keep", actionId });
  assert.equal(kept.length, 1);
  const fresh = w.slate("demo").nodes.find((node) => node.options.text === "Fresh").options;
  fresh.isLocked = true;
  const undone = (await decide(w, person(), { decision: "undo", actionId })).body;
  assert.deepEqual([undone.undone, undone.left.map(({ reason }) => reason)], [[], ["The note is locked. Unlock it first."]]);
  assert.ok(ids(w).includes(fresh.id));
});

test("a page locked since is not removed by a Keep, nor what is on it; unlocked, it goes whole", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const node = (id) => w.slate("demo").nodes.find((one) => one.options.id === id);
  const made = structuredClone(node("second"));
  const on = (id, extra) => ({ options: { ...structuredClone(made.options), id, name: id, ...extra }, relationships: { associations: [] } });
  w.slate("demo").nodes.push(
    on("page", { text: "", xPos: 4000, yPos: 4000, width: 800, height: 800, page: { v: 1, preset: "custom", w: 800, h: 800, unit: "px", name: "P" } }),
    on("words", { text: "On it", xPos: 4100, yPos: 4100, pageId: "page" }),
  );
  const suggest = async () => (await edit(w, agent, [{ kind: "delete_nodes", target: { ids: ["page", "words"] } }])).body.suggestion.actionId;
  const locked = await suggest();
  node("page").options.isLocked = true;
  const refused = (await decide(w, person(), { decision: "keep", actionId: locked })).body;
  assert.deepEqual([refused.kept, refused.refused.map(({ reason }) => reason).sort()], [[], ["Its page is locked. Unlock the page first.", "The page is locked. Unlock it first."]]);
  assert.ok(ids(w).includes("page") && ids(w).includes("words"));
  // a locked note on a page that goes, goes with it
  node("page").options.isLocked = false;
  const whole = await suggest();
  node("words").options.isLocked = true;
  assert.equal((await decide(w, person(), { decision: "keep", actionId: whole })).body.kept.length, 2);
  assert.ok(!ids(w).includes("page") && !ids(w).includes("words"));
});

test("undo is per agent action: it never undoes another agent's work, and leaves what a person changed since", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agentA = await w.principalFor(["slates:read", "slates:write"]);
  const agentB = await w.principalFor(["slates:read", "slates:write"]);
  w.slate("demo").nodes[1].options.backgroundColor = "#ffffff";
  const a = await edit(w, agentA, [add("From A"), { kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "A's words", backgroundColor: "#00aa00" } }]);
  const b = await edit(w, agentB, [add("From B"), { kind: "update_nodes", target: { ids: ["welcome"] }, changes: { text: "B's words" } }]);
  assert.notEqual(a.body.suggestion.agentId, b.body.suggestion.agentId, "two tokens are two agents");
  await keepAll(w, person(), a.body.suggestion.agentId);
  await keepAll(w, person(), b.body.suggestion.agentId);
  const fromA = a.body.suggestion.items[0].nodeId;
  const fromB = b.body.suggestion.items[0].nodeId;
  assert.ok(ids(w).includes(fromA) && ids(w).includes(fromB));
  // A person changes the note A changed (its words), through the same edit path.
  const slate = w.slate("demo");
  await applyToCanvas(person(), { plan: { message: "Mine", operations: [{ kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "Ada's words" } }] }, expectedRevision: slate.revision }, { deps: w.deps, mode: "save", now: () => 9000, resource: slate });
  const sources = [];
  const { save } = w.deps.saveCore;
  w.deps.saveCore.save = (request) => (sources.push(request.source), save(request));
  const undone = await decide(w, person(), { decision: "undo", actionId: a.body.suggestion.actionId });
  assert.equal(undone.body.undone.length, 2, "A's note and A's colour");
  assert.deepEqual(sources, ["undo"], "it puts back what was there: a sign-off never takes this save for its maker's own work");
  assert.ok(!ids(w).includes(fromA));
  const second = w.slate("demo").nodes.find((node) => node.options.id === "second").options;
  assert.equal(second.text, "Ada's words", "the person's later edit stays");
  assert.equal(second.backgroundColor, "#ffffff", "A's colour went back");
  assert.ok(ids(w).includes(fromB), "B's note stays");
  assert.equal(w.slate("demo").nodes.find((node) => node.options.id === "welcome").options.text, "B's words", "B's change stays");
  // Nothing left of A's action to undo; B's still undoes.
  await assert.rejects(decide(w, person(), { decision: "undo", actionId: a.body.suggestion.actionId }), { status: 409, code: "nothing_to_undo" });
  const { actions } = await list(w);
  const actionA = actions.find((x) => x.actionId === a.body.suggestion.actionId);
  assert.deepEqual([actionA.undone, actionA.undoable], [true, false]);
  assert.equal(actions.find((x) => x.actionId === b.body.suggestion.actionId).undoable, true);
  // Only someone who may edit undoes.
  await assert.rejects(decide(w, person("other"), { decision: "undo", actionId: b.body.suggestion.actionId }), { status: 404 });
  await assert.rejects(decide(w, person(), { decision: "undo", actionId: b.body.suggestion.actionId, itemIds: ["x"] }), { status: 400 });
});

test("edit directly: off unless settings allow it; a person turns it on for one agent; each save is one undoable action", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const probe = await edit(w, agent, [add("Probe")]);
  const agentId = probe.body.suggestion.agentId;
  await assert.rejects(w.registry.run(person(), "agents.control", { shareId: "demo", agentId, editing: "direct" }), { status: 403, code: "edit_directly_off" });
  w.flags.editDirectly = true;
  // An agent cannot widen its own rights, nor can a guest; agents.control is not on the token surfaces.
  await assert.rejects(w.registry.run(agent, "agents.control", { shareId: "demo", agentId, editing: "direct" }), { status: 403, code: "session_required" });
  await assert.rejects(w.registry.run(person("owner", "guest"), "agents.control", { shareId: "demo", agentId, editing: "direct" }), { status: 403, code: "person_required" });
  // Another editor of the slate cannot let someone else's agent edit directly: only the person who brought it, or the slate's owner.
  w.editors.add("other");
  await assert.rejects(w.registry.run(person("other"), "agents.control", { shareId: "demo", agentId, editing: "direct" }), { status: 403, code: "agent_owner_only" });
  assert.equal(await w.deps.suggestions.maySetDirect(w.slate("demo"), agentId, "other"), false);
  // The person whose token the agent runs as may (its actions say whose it is), and so may the slate's owner.
  assert.deepEqual(await w.deps.suggestions.agentsOf(w.slate("demo")._id, "owner"), [agentId]);
  assert.deepEqual(await w.deps.suggestions.agentsOf(w.slate("demo")._id, "other"), []);
  const set = await w.registry.run(person(), "agents.control", { shareId: "demo", agentId, editing: "direct" });
  assert.deepEqual(set.body.modes, { [agentId]: "direct" });
  assert.equal((await w.deps.suggestions.controlsOf(w.slate("demo")._id)).modeBy[agentId], "Ada");
  // ...but any editor may put it back to suggesting (checked below); here it stays direct.
  const saved = await edit(w, agent, [add("Straight in"), { kind: "update_nodes", target: { ids: ["welcome"] }, changes: { text: "Hello" } }]);
  assert.equal(saved.status, 201);
  assert.equal(saved.body.outcome, "saved");
  const straight = saved.body.report.created[0];
  assert.ok(ids(w).includes(straight));
  const { actions, agents } = await list(w);
  const direct = actions.at(-1);
  assert.equal(direct.mode, "direct");
  assert.deepEqual(direct.items.map((item) => item.state), ["applied", "applied"]);
  assert.equal(agents.find((x) => x.agentId === agentId).mode, "direct");
  const undone = await decide(w, person(), { decision: "undo", actionId: direct.actionId });
  assert.equal(undone.body.undone.length, 2);
  assert.ok(!ids(w).includes(straight));
  assert.equal(w.slate("demo").nodes.find((node) => node.options.id === "welcome").options.text, "Welcome!");
  // Settings off again: the agent suggests, whatever was set.
  w.flags.editDirectly = false;
  assert.equal((await edit(w, agent, [add("Back to ghosts")])).body.outcome, "suggested");
  // Back to suggesting by a person.
  w.flags.editDirectly = true;
  await w.registry.run(person(), "agents.control", { shareId: "demo", agentId, editing: "suggest" });
  assert.equal((await edit(w, agent, [add("Ghost again")])).body.outcome, "suggested");
});

test("Pause all agents stops every agent's edits on the slate until a person resumes them", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const paused = await w.registry.run(person(), "agents.control", { shareId: "demo", paused: true });
  assert.equal(paused.body.paused, true);
  await assert.rejects(edit(w, agent, [add("Blocked")]), { status: 423, code: "agents_paused" });
  // A preview still works (it saves and suggests nothing).
  const preview = await w.registry.run(agent, "slates.applyOperations", { shareId: "demo", mode: "preview", expectedRevision: 0, plan: { message: "Look", operations: [add("Just looking")] } });
  assert.equal(preview.status, 200);
  assert.equal((await list(w)).paused, true);
  await w.registry.run(person(), "agents.control", { shareId: "demo", paused: false });
  assert.equal((await edit(w, agent, [add("Free")])).status, 202);
});

test("attribution: a visiting agent is named with its client; an invited agent with who added it and only a safe icon", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  w.tokens.docs.find((doc) => doc._id === agent.tokenId).lastClient = "Claude";
  const out = await edit(w, agent, [add("Hi")]);
  assert.deepEqual([out.body.suggestion.label, out.body.suggestion.origin, out.body.suggestion.via], ["Ada's agent · Claude", "visiting", "Claude"]);
  const slate = w.slate("demo");
  const invited = await w.presence.identify({ kind: "agent", userId: "owner", tokenId: "connector:c1", connector: { id: "c1", name: "Research", iconUrl: "javascript:alert(1)" } }, slate);
  assert.deepEqual([invited.label, invited.origin, invited.invitedBy, invited.iconUrl], ["Research", "invited", "Ada", null]);
  const icon = await w.presence.identify({ kind: "agent", userId: "owner", tokenId: "connector:c1", connector: { id: "c1", name: "Research", iconUrl: "https://icons.example/r.png" } }, slate);
  assert.equal(icon.iconUrl, "https://icons.example/r.png");
  assert.equal(icon.agentId, invited.agentId, "one agent across runs on this slate");
  assert.equal(safeIconUrl("data:image/svg+xml;base64,PHN2Zz4="), null, "no SVG (it can carry script)");
  assert.equal(safeIconUrl("data:image/png;base64,iVBORw0KGgo="), "data:image/png;base64,iVBORw0KGgo=");
  assert.equal(safeIconUrl("http://plain.example/x.png"), null);
  // The Slatebox agent says so, and saves (its tasks were assigned and approved by a person).
  const builtin = await w.presence.identify({ kind: "agent", userId: "owner", tokenId: "agent:slatebox", builtin: "slatebox" }, slate);
  assert.deepEqual([builtin.label, builtin.origin], ["Slatebox agent", "slatebox"]);
  // What screens and agents receive names no account, token or run.
  const action = (await list(w)).actions[0];
  for (const field of ["ownerId", "runId", "tokenId", "slateId"]) assert.equal(action[field], undefined, field);
});

test("exec and MCP reach keep, discard and undo with the same checks and read suggestions with the slate; pause and edit directly stay with people", async (t) => {
  const w = world({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } });
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const run = await w.exec.service.run({ principal: agent, intent: "Suggest", code: `
const r = await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Suggest", operations: [{ kind: "add_nodes", count: 2, shape: "rectangle", text: "Via exec" }] } })
const read = await slatebox.slates.get({ shareId: "demo", include: "suggestions" })
return { outcome: r.outcome, waiting: read.suggestions.actions[0].items.filter((item) => item.state === "pending").length, actionId: r.suggestion.actionId, items: r.suggestion.items.map((item) => item.id) }` });
  assert.equal(run.status, "completed", JSON.stringify(run.error ?? run));
  assert.deepEqual([run.result.outcome, run.result.waiting], ["suggested", 2]);
  assert.equal(ids(w).length, 2, "an exec run's edit is a suggestion too");
  const { actionId, items: [first, second] } = run.result;
  // The agent's own keep is refused (here, after the person agrees to the held call).
  const own = `return slatebox.suggestions.decide({ shareId: "demo", decision: "keep", actionId: ${JSON.stringify(actionId)}, itemIds: [${JSON.stringify(first)}] })`;
  const ownHeld = await w.exec.service.run({ principal: agent, intent: "Keep", code: own });
  assert.equal(ownHeld.status, "confirmation_required", "keeping may remove notes: exec holds it for the person");
  const ownTry = await w.exec.service.run({ principal: agent, intent: "Keep", code: own, confirm: ownHeld.confirmation.id, idempotencyKey: ownHeld.idempotencyKey });
  assert.equal(ownTry.error?.code, "people_only", JSON.stringify(ownTry));
  // Another agent of the same person cannot keep it either (a person keeps, on the slate); it may discard at once.
  const other = await w.principalFor(["slates:read", "slates:write"]);
  const keep = own.replace(first, first);
  const held = await w.exec.service.run({ principal: other, intent: "Keep", code: keep });
  assert.deepEqual([held.status, held.confirmation.reasons[0].rule], ["confirmation_required", "removes"]);
  const refusedKeep = await w.exec.service.run({ principal: other, intent: "Keep", code: keep, confirm: held.confirmation.id, idempotencyKey: held.idempotencyKey });
  assert.equal(refusedKeep.error?.code, "people_only", JSON.stringify(refusedKeep));
  assert.equal(ids(w).length, 2);
  const kept = await decide(w, person(), { decision: "keep", actionId, itemIds: [first] });
  assert.equal(kept.body.kept.length, 1);
  assert.equal(ids(w).length, 3);
  const discard = await w.exec.service.run({ principal: other, intent: "Discard", code: own.replace('"keep"', '"discard"').replace(first, second) });
  assert.equal(discard.status, "completed", JSON.stringify(discard.error ?? discard));
  assert.equal(discard.result.discarded.length, 1);
  // The surfaces: decide is a typed MCP tool and an exec method, and a token reads suggestions with
  // the slate; the canvas's list and people's controls (pause, edit directly) are Meteor methods.
  const registry = createAppRegistry();
  const manifest = buildClientManifest(registry);
  const typed = new Map(renderExecTool(manifest).typed.map((tool) => [tool.method, tool]));
  assert.equal(typed.get("suggestions.decide").name, "decide_suggestions");
  assert.equal(typed.has("agents.control"), false);
  assert.equal(typed.has("suggestions.list"), false);
  assert.deepEqual(registry.get("slates.get").input.properties.include.enum, ["full", "suggestions"]);
  assert.deepEqual(boundActions(registry).filter((a) => /^(suggestions|agents)\./.test(a.id)).map((a) => [a.id, a.mounts.http.path]), [["suggestions.decide", "/slates/{shareId}/suggestions/decide"]]);
  for (const id of ["agents.control", "suggestions.list"]) assert.deepEqual([registry.get(id).mounts, registry.get(id).principals], [{ ddp: true, http: null }, ["person", "guest"]], id);
  assert.equal(registry.get("suggestions.decide").removes({ decision: "discard" }), false);
  assert.equal(registry.get("suggestions.decide").removes({ decision: "keep" }), true);
});

test("a kept note is the note the agent suggested: shape, colours, size and words survive the round trip", () => {
  const slate = { options: { name: "x" }, nodes: [] };
  const made = applyPlanToJSON(slate, { message: "Make", operations: [add("Styled", { width: 240, height: 140, style: { backgroundColor: "#123456", borderColor: "#abcdef", fontSize: 28 } })] }, { requireMatches: true });
  const node = made.slate.nodes[0];
  const again = applyPlanToJSON(slate, { message: "Again", operations: addNoteOps(node) }, { requireMatches: true });
  const { id: _a, ...want } = readNote(node);
  const { id: _b, ...got } = readNote(again.slate.nodes[0]);
  assert.deepEqual(got, want);
  assert.equal(again.slate.nodes[0].options.id, node.options.id);
});

test("items in plain words, and where the pointer goes", () => {
  let n = 0;
  const before = { nodes: [{ options: { id: "a", text: "A", xPos: 0, yPos: 0, width: 100, height: 50 }, relationships: { associations: [{ id: "a->b", parentId: "a", childId: "b" }] } }, { options: { id: "b", text: "B", xPos: 200, yPos: 0, width: 100, height: 50 }, relationships: { associations: [] } }] };
  const after = { nodes: [{ options: { id: "a", text: "A2", xPos: 0, yPos: 0, width: 100, height: 50 }, relationships: { associations: [] } }, { options: { id: "c", text: "C", xPos: 400, yPos: 100, width: 100, height: 50 }, relationships: { associations: [] } }] };
  const items = diffItems(before, after, () => `i${++n}`);
  assert.deepEqual(items.map((item) => item.kind), ["add", "update", "remove"], "the line goes with the removed note");
  assert.equal(summarize(items), "1 new note, 1 change and 1 removal");
  assert.deepEqual(choreography(items), { targets: ["ghost-c", "a", "b"], point: { x: 450, y: 125 } });
  const shown = publicAction({ _id: "x", agentId: "k", label: "L", items: [{ ...items[0], state: "kept" }], summary: "s", mode: "suggest", createdAt: new Date(0) });
  assert.equal(shown.items[0].node, undefined);
});

test("an item says what it holds while it waits, and only what became of it after that; Undo has the rest", async (t) => {
  const w = world();
  t.after(() => w.close());
  w.slate("demo").options.isPublic = true;
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const reader = await w.principalFor(["slates:read"], "other");
  const second = structuredClone(w.slate("demo").nodes.find((node) => node.options.id === "second"));
  const PLANS = {
    remove: [{ kind: "delete_nodes", target: { ids: ["second"] } }],
    update: [{ kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "Quite another text" } }],
    add: [add("A brand new text")],
  };
  const WORDS = /"Second"|Quite another text|A brand new text/;
  // every answer that carries what agents suggested: the list, for its owner and for a reader, and an agent's read
  const answers = async (actionId) => {
    const lists = [await list(w), await list(w, person("other")), (await w.registry.run(reader, "slates.get", { shareId: "demo", include: "suggestions" })).body.suggestions];
    const stored = await w.rows.findOne({ _id: actionId });
    return { stored, shown: [...lists.map(({ actions }) => actions.find((action) => action.actionId === actionId)), publicAction(stored)] };
  };
  for (const [kind, operations] of Object.entries(PLANS)) for (const end of ["discard", "undo"]) {
    const { actionId } = (await edit(w, agent, operations)).body.suggestion;
    const waiting = await answers(actionId);
    for (const action of waiting.shown) {
      const item = action.items.find((one) => one.kind === kind);
      assert.equal(item.state, "pending");
      if (kind === "remove") assert.equal(item.node.options.text, "Second");
      if (kind === "update") assert.deepEqual([item.changes.text, item.previous.text], ["Quite another text", "Second"]);
      if (kind === "add") assert.equal(item.node.options.text, "A brand new text");
    }
    const bare = async (state) => {
      const { stored, shown } = await answers(actionId);
      for (const action of shown) {
        assert.ok(action.items.every((item) => item.state === state), `${kind} ${state}: ${action.items.map((item) => item.state)}`);
        assert.doesNotMatch(JSON.stringify(action), WORDS, `${kind}, ${state}`);
        assert.ok(action.items.every((item) => !("node" in item || "changes" in item || "previous" in item)), `${kind}, ${state}`);
      }
      assert.match(JSON.stringify(stored), WORDS, "the store has it");
    };
    if (end === "discard") { await decide(w, person(), { decision: "discard", actionId }); await bare("discarded"); continue; }
    await decide(w, person(), { decision: "keep", actionId });
    await bare("kept");
    await decide(w, person(), { decision: "undo", actionId });
    await bare("undone");
    const back = w.slate("demo").nodes;
    assert.equal(back.find((node) => node.options.id === "second").options.text, second.options.text, `${kind}: put back from the store`);
    assert.equal(back.some((node) => node.options.text === "A brand new text"), false);
  }
});

// Every answer a reader who may not edit gets of what waits: the list for somebody signed in, and a read by their agent or by a visitor.
async function readBy(w, actionId) {
  const reader = await w.principalFor(["slates:read"], "other");
  const visitor = { kind: "visitor", userId: null, tokenId: null, tokenName: null, scopes: ["slates:read"] };
  const answers = [await list(w, person("other"))];
  for (const who of [reader, visitor]) answers.push((await w.registry.run(who, "slates.get", { shareId: "demo", include: "suggestions" })).body.suggestions);
  // the page's own rows are made the same way (suggestions-publication.js)
  const page = publicAction(await w.rows.findOne({ _id: actionId }), { shown: w.slate("demo").nodes });
  return [...answers.map(({ actions }) => actions.find((action) => action.actionId === actionId)), page];
}
const ownerReads = async (w, actionId) => {
  const agent = await w.principalFor(["slates:read"]);
  return [(await list(w)).actions, (await w.registry.run(agent, "slates.get", { shareId: "demo", include: "suggestions" })).body.suggestions.actions].map((actions) => actions.find((action) => action.actionId === actionId));
};

test("a waiting change says of its note what the note still shows; who may edit has all of it", async (t) => {
  const PLANS = {
    remove: [{ kind: "delete_nodes", target: { ids: ["second"] } }],
    update: [{ kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "Another text", x: 900, backgroundColor: "#ff0000" } }],
  };
  const read = (kind, item) => (kind === "remove" ? item.node.options.text : item.previous.text);
  for (const [kind, operations] of Object.entries(PLANS)) {
    const w = world();
    t.after(() => w.close());
    const slate = () => w.slate("demo");
    slate().options.isPublic = true;
    const note = () => slate().nodes.find((node) => node.options.id === "second");
    note().options.text = "Words of before";
    note().relationships = { associations: [{ id: "its-line", parentId: "second", childId: ids(w).find((id) => id !== "second"), label: "Words on its line" }] };
    const agent = await w.principalFor(["slates:read", "slates:write"]);
    const { actionId } = (await edit(w, agent, operations)).body.suggestion;
    const itemOf = (action) => action.items.find((item) => item.kind === kind);
    // as it stands: nothing is left out
    for (const action of await readBy(w, actionId)) {
      assert.equal(read(kind, itemOf(action)), "Words of before");
      assert.doesNotMatch(JSON.stringify(action), /Words on its line/, "a line goes with its note, unsaid");
    }
    // a place or a color changed since: that alone is not said any more
    if (kind === "update") {
      const was = itemOf((await ownerReads(w, actionId))[0]).previous;
      note().options.xPos += 40;
      for (const action of await readBy(w, actionId)) {
        const { previous, changes } = itemOf(action);
        assert.deepEqual(previous, { ...was, x: false });
        assert.equal(changes.x, 900);
      }
      note().options.xPos -= 40;
    }
    // other words, or none, written by hand
    for (const words of ["Newer words", ""]) {
      note().options.text = words;
      for (const action of await readBy(w, actionId)) {
        assert.doesNotMatch(JSON.stringify(action), /Words of before/, `${kind}: ${words}`);
        assert.equal(read(kind, itemOf(action)), false);
        if (kind === "update") assert.equal(itemOf(action).changes.text, "Another text");
        // and what plans a Keep on the page (3D) finds what the server finds: these words stay
        const plan = (one) => planKeep(slate().nodes, [one], pendingOf([one]));
        assert.deepEqual(plan(action).landing.length, plan(publicAction(await w.rows.findOne({ _id: actionId }))).landing.length);
        assert.equal(plan(action).landing.length, 0);
      }
      for (const action of await ownerReads(w, actionId)) assert.equal(read(kind, itemOf(action)), "Words of before");
    }
    // closed to them, and opened again
    slate().options.isPublic = false;
    await assert.rejects(list(w, person("other")), { status: 404 });
    slate().options.isPublic = true;
    for (const action of await readBy(w, actionId)) assert.doesNotMatch(JSON.stringify(action), /Words of before/);
    // the note taken away by hand: only that something waited for it
    slate().nodes = slate().nodes.filter((node) => node.options.id !== "second");
    for (const action of await readBy(w, actionId)) {
      const item = itemOf(action);
      assert.deepEqual([item.state, item.nodeId], ["pending", "second"]);
      assert.deepEqual(kind === "remove" ? item.node : [item.changes, item.previous], kind === "remove" ? { options: {}, relationships: { associations: [] } } : [{}, {}]);
      assert.doesNotMatch(JSON.stringify(action), /Words of before|Another text/);
      assert.equal(planKeep(slate().nodes, [action], pendingOf([action])).landing.length, 0);
    }
    for (const action of await ownerReads(w, actionId)) assert.equal(read(kind, itemOf(action)), "Words of before");
    assert.match(JSON.stringify(await w.rows.findOne({ _id: actionId })), /Words of before/, "the store has it");
  }
});

test("a waiting change of a line says of it what the line still shows", () => {
  const line = { id: "l", parentId: "a", childId: "b", label: "Words of before", lineColor: "#111111" };
  const doc = (items) => ({ _id: "x", agentId: "k", label: "L", summary: "s", mode: "suggest", createdAt: new Date(0), items });
  const changed = doc([
    { id: "i1", kind: "unlink", state: "pending", parentId: "a", association: line },
    { id: "i2", kind: "link", state: "pending", parentId: "a", association: { ...line, lineColor: "#ff0000" } },
    { id: "i3", kind: "link", state: "pending", parentId: "a", association: { id: "new", parentId: "a", childId: "c", label: "A new line" } },
  ]);
  const slate = (association) => [{ options: { id: "a" }, relationships: { associations: association ? [association] : [] } }, { options: { id: "b" } }, { options: { id: "c" } }];
  const lines = (nodes) => publicAction(changed, { shown: nodes }).items.map((item) => item.association);
  assert.deepEqual(lines(slate(line)), changed.items.map((item) => item.association), "as it stands");
  assert.deepEqual(lines(slate({ ...line, label: "Newer" })), [{ id: "l", parentId: "a", childId: "b", lineColor: "#111111" }, { id: "l", parentId: "a", childId: "b", lineColor: "#ff0000" }, changed.items[2].association]);
  const ends = { id: "l", parentId: "a", childId: "b" };
  assert.deepEqual(lines(slate(null)), [ends, ends, changed.items[2].association]);
  assert.deepEqual(publicAction(changed).items.map((item) => item.association), changed.items.map((item) => item.association));
});

test("a kept note is added as it is, and never unlocked: the canvas selects a note it unlocks", () => {
  const ops = (more) => addNoteOps({ options: { id: "n", text: "Plan", xPos: 1, yPos: 2, width: 180, height: 90, shape: "rectangle", backgroundColor: "#dbeafe", ...more }, relationships: { associations: [] } });
  for (const more of [{}, { isLocked: false }]) assert.ok(ops(more).every((op) => !("locked" in (op.changes ?? {}))), JSON.stringify(ops(more)));
  assert.ok(ops({ isLocked: true }).some((op) => op.changes?.locked === true), "one that was locked is locked again");
});

test("a note a board holds back is not in what waits; once it shows, it is", () => {
  const node = (id, text) => ({ options: { id, text }, relationships: { associations: [] } });
  const slate = { options: {}, nodes: [node("held", "Words of before"), node("open", "Seen by all")] };
  const doc = { _id: "x", agentId: "k", label: "L", summary: "s", mode: "suggest", createdAt: new Date(0), items: [{ id: "i1", kind: "update", state: "pending", nodeId: "held", changes: { text: "New" }, previous: { text: "Words of before" } }] };
  const readAs = (hidden) => pageActions([doc], { canEdit: false, slate: slateForReader(slate, { hidden: new Set(hidden) }), all: [doc] })[0];
  assert.deepEqual(readAs(["held"]).items, []);
  assert.equal(readAs([]).items[0].previous.text, "Words of before");
  // and by itself, for a reader who hasn't got the note
  assert.doesNotMatch(JSON.stringify(publicAction(doc, { shown: [node("open", "Seen by all")] })), /Words of before|New/);
});

test("the page, the list and the slate itself say the same of a line that goes to another note", () => {
  const line = { id: "l", parentId: "a", childId: "b", label: "Words of the line", lineColor: "#111111" };
  const node = (id, associations = []) => ({ options: { id, text: id }, relationships: { associations } });
  const slate = { options: {}, nodes: [node("a", [line]), node("b"), node("c")] };
  const doc = { _id: "x", agentId: "k", label: "L", summary: "s", mode: "suggest", createdAt: new Date(0), items: [
    { id: "i1", kind: "unlink", state: "pending", parentId: "a", association: line },
    { id: "i2", kind: "link", state: "pending", parentId: "a", association: { ...line, childId: "c", lineColor: "#ff0000" } },
  ] };
  for (const [hidden, items] of [[[], doc.items], [["b"], [{ ...doc.items[1], association: { id: "l", parentId: "a", childId: "c" } }]]]) {
    const seen = slateForReader(slate, { hidden: new Set(hidden) });
    const page = pageActions([doc], { canEdit: false, slate: seen, all: [doc] })[0];
    assert.deepEqual(page, suggestedForReader(seen, publicAction(doc, { shown: seen.nodes })));
    assert.deepEqual(page.items.map(({ kind, association }) => [kind, association]), items.map(({ kind, association }) => [kind, association]));
  }
});

test("an agent that edits directly: its finished changes say what became of them, no more", async (t) => {
  const items = [
    { id: "i1", kind: "remove", state: "applied", nodeId: "a", node: { options: { id: "a", text: "Old words" } }, undo: [{}] },
    { id: "i2", kind: "update", state: "applied", nodeId: "b", changes: { text: "Newer words" }, previous: { text: "Old words" }, undo: [{}] },
    { id: "i3", kind: "unlink", state: "applied", parentId: "a", association: { id: "l", parentId: "a", childId: "b", label: "Old words" }, undo: [{}] },
    { id: "i4", kind: "add", state: "undone", nodeId: "c", node: { options: { id: "c", text: "Old words" } } },
    { id: "i5", kind: "update", state: "refused", reason: WORDS_STAY, nodeId: "d", changes: { text: "Words left out" }, previous: { text: "Old words" } },
  ];
  const doc = { _id: "x", agentId: "k", label: "L", summary: "s", mode: "direct", createdAt: new Date(0), items };
  const shown = publicAction(doc);
  assert.doesNotMatch(JSON.stringify(shown), /Old words|Newer words|Words left out/);
  assert.deepEqual(shown.items.map((item) => [item.id, item.state, item.nodeId]), items.map((item) => [item.id, item.state, item.nodeId]));
  assert.deepEqual(shown.items[2].association, { id: "l", parentId: "a", childId: "b" });
  assert.equal(shown.undoable, true);
  // the page of somebody who may edit still offers the agent's words a Keep left out
  const page = publicAction(doc, { forEditor: true });
  assert.doesNotMatch(JSON.stringify(page), /Old words|Newer words/);
  assert.deepEqual(page.items.map((item) => item.changes?.text), [undefined, undefined, undefined, undefined, "Words left out"]);
  assert.deepEqual(wordsLeftOut([page]), [{ nodeId: "d", text: "Words left out" }]);
  assert.match(readFileSync(new URL("../web/app/server/agents/suggestions-publication.js", import.meta.url), "utf8"), /pageActions\(actions, \{ canEdit: Boolean\(access\.canEdit\), slate: seen, all \}\)/);
  assert.match(readFileSync(new URL("../web/app/server/agents/suggestions.mjs", import.meta.url), "utf8"), /publicAction\(doc, canEdit \? \{ forEditor: true \} : \{ shown: nodes \?\? \[\] \}\)/);
});

test("an MCP client's name is read from initialize or, on newer clients, from every request's _meta", () => {
  assert.equal(reportedClientName({ jsonrpc: "2.0", method: "initialize", params: { clientInfo: { name: "Claude" } } }), "Claude");
  assert.equal(reportedClientName({ jsonrpc: "2.0", method: "tools/call", params: { name: "exec", _meta: { "io.modelcontextprotocol/clientInfo": { name: "ChatGPT", version: "1" } } } }), "ChatGPT");
  assert.equal(reportedClientName([{ jsonrpc: "2.0", method: "tools/list", params: {} }, null]), null);
});

test("a pointer whose agent's suggestion waits says \"Waiting for you\", never \"Done\"; on its way to its ghosts it says \"Suggesting…\"", async () => {
  const { withWaiting } = await import("../web/app/imports/api/common/agent-roster.mjs");
  const core = await import(createRequire(new URL("../web/app/package.json", import.meta.url)).resolve("slateboxjs"));
  const { agentStepText } = { ...core, ...(core.default || {}) };
  const steps = ["Ask Exa", "Read what it found", "Place suggestions"].map((text) => ({ text, status: "done" }));
  const ended = { agentKey: "r1", agentId: "ag-exa", label: "Exa", status: "done", plan: { steps, current: 2 }, targets: ["ghost-a", "ghost-b"], updatedAt: 0, endedAt: 0, expiresAt: 1 };
  const other = { ...ended, agentKey: "r2", agentId: "ag-other", targets: [] };
  const actions = [
    { actionId: "x1", agentId: "ag-exa", items: [{ id: "add:a", kind: "add", state: "pending" }, { id: "add:b", kind: "add", state: "kept" }] },
    { actionId: "x2", agentId: "ag-other", items: [{ id: "add:c", kind: "add", state: "kept" }] },
  ];
  const [exa, done] = withWaiting([ended, other], actions);
  assert.equal(exa.waiting, true);
  assert.equal(done.waiting, false);
  assert.equal(agentStepText(exa), "Waiting for you");
  assert.equal(agentStepText(done), "Done", "nothing waits any more: done");
  // Still landing (its pointer on its way to the ghosts): what it does, never Done.
  assert.equal(agentStepText({ ...ended, waiting: false }, { landing: true }), "Suggesting…");
  // A live run that filed a suggestion (its targets are ghosts) is suggesting; its greeting (no ghosts) says its message.
  assert.equal(agentStepText({ ...ended, status: "live", endedAt: null, plan: null }), "Suggesting…");
  assert.equal(agentStepText({ ...ended, status: "live", endedAt: null, plan: null, targets: [], message: "Hi, I'm Exa." }), "Hi, I'm Exa.");
  // Only pending items count; an agent with no agentId is never waiting.
  assert.deepEqual(withWaiting([{ agentKey: "r3" }], actions).map((r) => r.waiting), [false]);
});

test("the roster: people, then agents as their own group; an agent with suggestions waiting or a recent action stays on it; activity reads plainly", async () => {
  const { agentsOnRoster, activityLine, pendingCount, ROSTER_RECENT_MS } = await import("../web/app/imports/api/common/agent-roster.mjs");
  const now = Date.parse("2026-11-23T12:00:00Z");
  const live = { agentKey: "p1", agentId: "a1", label: "Ada's agent · Claude", colorIndex: 2, origin: "visiting", via: "Claude" };
  const waiting = { actionId: "x1", agentId: "a2", label: "Research", origin: "invited", invitedBy: "Ada", summary: "2 new notes", mode: "suggest", createdAt: new Date(now - 2 * ROSTER_RECENT_MS).toISOString(), items: [{ id: "i1", kind: "add", state: "pending" }, { id: "i2", kind: "add", state: "kept", decidedBy: "Ben" }] };
  const old = { actionId: "x2", agentId: "a3", label: "Old", summary: "1 change", mode: "suggest", createdAt: new Date(now - 2 * ROSTER_RECENT_MS).toISOString(), items: [{ id: "i3", kind: "update", state: "kept" }] };
  const recent = { actionId: "x3", agentId: "a1", label: "Ada's agent · Claude", summary: "1 new note", mode: "direct", undone: false, createdAt: new Date(now - 1000).toISOString(), items: [{ id: "i4", kind: "add", state: "applied" }] };
  const roster = agentsOnRoster([live], [waiting, old, recent], now);
  assert.deepEqual(roster.map((agent) => [agent.agentId, agent.live, agent.waiting, agent.actions.length]), [["a1", true, 0, 1], ["a2", false, 1, 1]]);
  assert.equal(pendingCount(waiting), 1);
  assert.equal(activityLine(waiting), "2 new notes · 1 waiting, 1 kept");
  assert.equal(activityLine({ ...waiting, items: waiting.items.map((item) => ({ ...item, state: "kept", decidedBy: "Ada" })) }), "2 new notes · kept by Ada");
  assert.equal(activityLine(recent), "1 new note, saved directly");
  assert.equal(activityLine({ ...recent, undone: true }), "1 new note, saved directly · undone");
  // The canvas wires Keep and Discard on each ghost, Keep all, Undo and Pause to the server's actions.
  const { readFile } = await import("node:fs/promises");
  const listener = await readFile(new URL("../web/app/imports/ui/components/AgentPresenceListener.jsx", import.meta.url), "utf8");
  assert.match(listener, /createAgentSuggestions\(engine, \{\s*canAct: \(\) => canAct\.current/);
  assert.match(listener, /decision: 'keep', actionId, itemIds: \[itemId\]/);
  assert.match(listener, /decision: 'discard', actionId, itemIds: \[itemId\]/);
  assert.match(listener, /decision: 'undo', actionId: action\.actionId/);
  assert.match(listener, /'agents\.control', \{ shareId, paused: !controls\.paused \}/);
  assert.match(listener, /toNode: compat\.v1NodeToV2/);
  // A person's Keep is a step of their own undo history: the run it saves is expected as this page's own
  // (drawn with ownStep), only when something was kept; Discard and an agent action's Undo are not.
  assert.match(listener, /input\.decision === 'keep' \? openCanvas\(shareId\) : null/);
  assert.match(listener, /expectOwnRuns\(slate, asked, \(out\) => \(out\?\.kept\?\.length \? out\.revisions \?\? out\.revision : null\)\)/);
  assert.match(listener, /return canvasOpened\(shareId, slate\)/);
  const canvas = await readFile(new URL("../web/app/imports/ui/pages/Canvas.jsx", import.meta.url), "utf8");
  // viewOnly and commentOnly are the sharing's read and comment levels, with a phone viewing only (phone-view.test.mjs).
  // mounted from the presence chunk (common/later-parts.mjs, 2026-12-15), with the same props
  assert.match(canvas, /<LaterPart load=\{loadPresence\} part="AgentPresenceListener" slate=\{slate\.current\} canEdit=\{!viewOnly && !commentOnly\} \/>/);
  assert.match(canvas, /const viewOnly = phoneView \|\| Boolean\(accessLevel\.current\.isReadOnly\)/);
  assert.match(canvas, /const commentOnly = !phoneView && Boolean\(accessLevel\.current\.isCommentOnly\)/);
});

test("an agent's video note is a live suggestion like any canvas edit; a person's is saved", async (t) => {
  const w = world();
  t.after(() => w.close());
  w.deps.media = async (url) => ({ found: true, media: { provider: "youtube", id: "dQw4w9WgXcQ", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "A talk" } });
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const before = structuredClone(w.slate("demo").nodes);
  const out = await w.registry.run(agent, "slates.addMedia", { shareId: "demo", url: "https://youtu.be/dQw4w9WgXcQ" });
  assert.equal(out.status, 202);
  assert.equal(out.body.outcome, "suggested");
  assert.deepEqual(w.slate("demo").nodes, before, "nothing is saved");
  const [item] = out.body.suggestion.items;
  assert.equal(item.kind, "add");
  assert.equal(item.node.options.media.id, "dQw4w9WgXcQ");
  assert.equal(out.body.nodeId, item.nodeId);
  // Kept by a person: the video note is on the slate.
  const kept = await decide(w, person(), { decision: "keep", actionId: out.body.suggestion.actionId });
  assert.equal(kept.body.kept.length, 1);
  assert.ok(w.slate("demo").nodes.some((node) => node.options.media?.id === "dQw4w9WgXcQ"));
  // A person's own video note saves at once.
  const mine = await w.registry.run(person(), "slates.addMedia", { shareId: "demo", url: "https://youtu.be/dQw4w9WgXcQ" });
  assert.equal(mine.status, 201);
});

test("an agent undoes only its own work; who brought an agent is known from its live presence before it suggests anything", async (t) => {
  const w = world();
  t.after(() => w.close());
  w.flags.editDirectly = true;
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const sibling = await w.principalFor(["slates:read", "slates:write"]);
  const probe = await edit(w, agent, [add("Mine")]);
  const kept = await decide(w, person(), { decision: "keep", actionId: probe.body.suggestion.actionId });
  assert.equal(kept.body.kept.length, 1);
  // Another agent cannot undo what a person kept of this agent's work; the agent itself may take its own back.
  await assert.rejects(decide(w, sibling, { decision: "undo", actionId: probe.body.suggestion.actionId }), { status: 403, code: "people_only" });
  const undone = await decide(w, agent, { decision: "undo", actionId: probe.body.suggestion.actionId });
  assert.equal(undone.body.undone.length, 1);
  // Presence: an agent working on the slate that has not suggested yet still has a known owner.
  const store = createSuggestionStore({
    collection: memoryCollection(), controls: memoryCollection(), identify: w.presence.identify,
    applyPlan: async () => ({ revision: 0 }), presenceOwners: async () => [{ agentId: "fresh", ownerId: "other" }],
  });
  assert.equal(await store.maySetDirect({ _id: "s", userId: "owner" }, "fresh", "other"), true);
  assert.equal(await store.maySetDirect({ _id: "s", userId: "owner" }, "fresh", "third"), false);
  assert.equal(await store.maySetDirect({ _id: "s", userId: "owner" }, "fresh", "owner"), true, "the slate's owner may");
});

test("one chip per agent: an invited agent stays on the roster while it is on the slate, working or not, and its live record joins the same chip", async () => {
  const { agentsOnRoster } = await import("../web/app/imports/api/common/agent-roster.mjs");
  const now = Date.parse("2026-11-23T12:00:00Z");
  const extras = [{ agentId: "inv1", label: "Test Diagrams", colorIndex: 3, invitedBy: "Ada", state: null }, { agentId: "inv2", label: "Issues", colorIndex: 2, invitedBy: "you", state: "needs sign-in" }];
  // idle: both on the roster, as invited agents
  const idle = agentsOnRoster([], [], now, extras);
  assert.deepEqual(idle.map((a) => [a.agentId, a.invited, a.origin, a.state, a.live]), [["inv1", true, "invited", null, false], ["inv2", true, "invited", "needs sign-in", false]]);
  // working: its pointer record joins the same entry (one chip), never a second one
  const working = agentsOnRoster([{ agentKey: "inv1", agentId: "inv1", label: "Test Diagrams", colorIndex: 3, origin: "invited" }], [], now, extras);
  assert.equal(working.filter((a) => a.agentId === "inv1").length, 1);
  assert.equal(working[0].live, true);
  assert.equal(working[0].invited, true);
});

// r2w2-1213 walk: an agent Removed while its join greeting showed kept its chip and pointer for 6-8 s (the greeting's
// ended pointer lingers); the page that removed it drops it at once, and an agent invited again comes back.
test("a removed agent's chip and pointer go at once on the page that removed it, even during its greeting; invited again, it is back", async () => {
  const { agentsOnRoster, withoutRemoved } = await import("../web/app/imports/api/common/agent-roster.mjs");
  const now = Date.parse("2026-12-12T20:00:00Z");
  const greeting = { agentKey: "inv1", agentId: "inv1", label: "Walk Ideas", colorIndex: 3, origin: "invited", status: "done" };
  const other = { agentKey: "k2", agentId: "a2", label: "Slatebox", origin: "slatebox" };
  // the connection is gone (no extra) but the greeting's pointer is still received
  const before = agentsOnRoster([greeting, other], [], now, []);
  assert.deepEqual(before.map((a) => a.agentId), ["inv1", "a2"], "without the page's removal, the lingering greeting holds a chip");
  const records = withoutRemoved([greeting, other], ["inv1"], []);
  assert.deepEqual(records, [other], "its pointer record is dropped");
  assert.deepEqual(agentsOnRoster(records, [], now, []).map((a) => a.agentId), ["a2"], "and so is its chip");
  // invited once more (an extra again): it is on the slate, so it shows
  const extras = [{ agentId: "inv1", label: "Walk Ideas", colorIndex: 3 }];
  assert.deepEqual(withoutRemoved([greeting, other], ["inv1"], extras), [greeting, other]);
  assert.equal(withoutRemoved([greeting], [], []).length, 1, "nothing removed: every record stays");
  // the page's wiring: Remove marks it, and the pointers are read through withoutRemoved
  const { readFileSync } = await import("node:fs");
  const src = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
  assert.match(src("enterprise/client/AgentsOnSlate.jsx"), /connectors\.disconnect', \{ connectionId: c\._id \}\)\n\s+\.then\(\(\) => \{\n\s+if \(c\.agentId\) setRemoved\(/);
  assert.match(src("web/app/imports/ui/components/AgentPresenceListener.jsx"), /for \(const record of withoutRemoved\(records, removed, extras\)\)/);
});

// Run receipts that slates.undo can read and mark (a Meteor collection in the app).
function undoableRuns(w) {
  const rows = memoryMongo();
  let n = 0;
  const order = (sort = {}) => (a, b) => {
    for (const [key, dir] of Object.entries(sort)) {
      if ((a[key] ?? -Infinity) < (b[key] ?? -Infinity)) return -dir;
      if ((a[key] ?? -Infinity) > (b[key] ?? -Infinity)) return dir;
    }
    return 0;
  };
  Object.assign(w.deps.operationRuns, {
    findOneAsync: async (selector, options = {}) => (await rows.find(selector).toArray()).sort(order(options.sort))[0] ?? null,
    insertAsync: (row) => rows.insertOne({ _id: "run-" + n++, ...row }),
    updateAsync: (selector, update) => rows.updateOne(selector, update),
  });
  return rows;
}
async function directAgent(w) {
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const probe = await edit(w, agent, [add("Probe")]);
  const agentId = probe.body.suggestion.agentId;
  await decide(w, person(), { decision: "discard", actionId: probe.body.suggestion.actionId });
  w.flags.editDirectly = true;
  await w.registry.run(person(), "agents.control", { shareId: "demo", agentId, editing: "direct" });
  return { agent, agentId };
}
const slateUndo = (w, principal, direction = "undo") => w.registry.run(principal, direction === "undo" ? "slates.undo" : "slates.redo", { shareId: "demo" });

test("an agent's slates.undo and slates.redo meet the rules its edits meet: paused, suggesting, and work a person already undid", async (t) => {
  const w = world();
  t.after(() => w.close());
  undoableRuns(w);
  const { agent, agentId } = await directAgent(w);
  // The agent adds n1 straight to the slate; a person takes it back with the agent's Undo chip.
  const saved = await edit(w, agent, [add("Straight in")]);
  assert.equal(saved.body.outcome, "saved");
  const n1 = saved.body.report.created[0];
  const direct = (await list(w)).actions.at(-1);
  await decide(w, person(), { decision: "undo", actionId: direct.actionId });
  assert.ok(!ids(w).includes(n1));
  // Nothing of the agent's is left to undo, and its redo never brings back what the person undid.
  await assert.rejects(slateUndo(w, agent), { status: 409, code: "nothing_to_undo" });
  await assert.rejects(slateUndo(w, agent, "redo"), { status: 409, code: "nothing_to_redo" });
  assert.ok(!ids(w).includes(n1), "the person's undo stands");

  const again = await edit(w, agent, [add("Second try")]);
  const n2 = again.body.report.created[0];
  // People paused agents: refused, saved nothing.
  await w.registry.run(person(), "agents.control", { shareId: "demo", paused: true });
  await assert.rejects(slateUndo(w, agent), { status: 423, code: "agents_paused" });
  await w.registry.run(person(), "agents.control", { shareId: "demo", paused: false });
  // Suggesting again: the agent cannot undo straight to the slate.
  await w.registry.run(person(), "agents.control", { shareId: "demo", agentId, editing: "suggest" });
  await assert.rejects(slateUndo(w, agent), (error) => {
    assert.equal(error.status, 409);
    assert.equal(error.code, "needs_direct_edit");
    // It names the way that works: a kept suggestion is taken back with decide_suggestions undo (the person agrees), a waiting one is discarded.
    assert.match(error.message, /^This agent's edits on this slate are suggestions, so undo and redo do not apply to them\./);
    assert.match(error.message, /decide_suggestions with decision "undo"/);
    assert.match(error.message, /the person is asked to agree first/);
    assert.match(error.message, /still waiting is not undone: discard it with decision "discard"/);
    return true;
  });
  assert.ok(ids(w).includes(n2));
  // As the words say of a suggestion still waiting: the agent discards it itself (decide_suggestions discard).
  const waiting = await edit(w, agent, [add("Still waiting")]);
  assert.equal(waiting.status, 202, JSON.stringify(waiting.body));
  const discarded = await decide(w, agent, { decision: "discard", actionId: waiting.body.suggestion.actionId });
  assert.equal(discarded.body.discarded.length, 1, JSON.stringify(discarded.body));
  // Direct again: the undo saves, and is filed as one action of the agent's (its own Undo chip).
  await w.registry.run(person(), "agents.control", { shareId: "demo", agentId, editing: "direct" });
  const before = (await list(w)).actions.length;
  const undone = await slateUndo(w, agent);
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.ok(!ids(w).includes(n2));
  const actions = (await list(w)).actions;
  assert.equal(actions.length, before + 1);
  assert.equal(actions.at(-1).mode, "direct");
  assert.equal(actions.at(-1).undoable, true, "a person can take the agent's undo back");
});

test("slates.undo and slates.redo: when what they would take back can't be read, they are held, not saved", async (t) => {
  const w = world();
  t.after(() => w.close());
  undoableRuns(w);
  const { agent } = await directAgent(w);
  await edit(w, agent, [add("First")]);
  const was = ids(w);
  const { findOneAsync } = w.deps.operationRuns;
  for (const action of ["slates.undo", "slates.redo"]) {
    w.deps.operationRuns.findOneAsync = async () => { throw new Error("the database is away"); };
    const held = await w.exec.gate.directCall(agent, action, { shareId: "demo" }).catch((error) => error);
    w.deps.operationRuns.findOneAsync = findOneAsync;
    assert.equal(held.code, "confirmation_required", action);
    assert.deepEqual(held.details.reasons, [{ rule: "removes", shareId: "demo" }]);
    assert.deepEqual(ids(w), was);
  }
});

test("a held slates.undo names the edit it takes back: a newer edit makes the agreement stale; an undo that removes nothing is not held", async (t) => {
  const w = world();
  t.after(() => w.close());
  undoableRuns(w);
  const { agent } = await directAgent(w);
  const gate = w.exec.gate;
  await edit(w, agent, [add("First")]);
  const held = await gate.directCall(agent, "slates.undo", { shareId: "demo" }).catch((error) => error);
  assert.equal(held.code, "confirmation_required");
  assert.deepEqual(held.details.reasons, [{ rule: "removes", shareId: "demo", count: 1, edit: "run-0" }]);
  // The agent saves another edit before the person agrees: the agreement was for run-0, not the new one.
  const newer = await edit(w, agent, [add("Newer")]);
  const newest = newer.body.report.created[0];
  await assert.rejects(gate.directCall(agent, "slates.undo", { shareId: "demo" }, { confirm: held.details.confirmationId }), { status: 409, code: "confirmation_invalid" });
  assert.ok(ids(w).includes(newest), "nothing was undone");
  // Agreed to the edit it takes back now, it saves.
  const again = await gate.directCall(agent, "slates.undo", { shareId: "demo" }).catch((error) => error);
  assert.equal(again.details.reasons[0].edit, "run-1");
  const done = await gate.directCall(agent, "slates.undo", { shareId: "demo" }, { confirm: again.details.confirmationId });
  assert.equal(done.body.undone, "run-1");
  assert.ok(!ids(w).includes(newest));
  // Redo adds the note back: it removes nothing, so it is not held.
  const redone = await gate.directCall(agent, "slates.redo", { shareId: "demo" });
  assert.equal(redone.body.redone, "run-1");
  assert.ok(ids(w).includes(newest));
});

test("Keep all and a Discard at the same moment never undo each other: a stale write is read again; a line whose end is gone is refused, not left waiting", async () => {
  const collection = memoryCollection();
  // The first write waits at a gate: the discard has read the action and writes only after the Keep is done.
  let open;
  const gate = new Promise((resolve) => { open = resolve; });
  let gated = 0;
  const realUpdate = collection.updateOne.bind(collection);
  collection.updateOne = async (selector, update) => { if (gated++ === 0) await gate; return realUpdate(selector, update); };
  let n = 0;
  const store = createSuggestionStore({ collection, controls: memoryCollection(), identify: async () => ({ agentId: "ag" }), applyPlan: async () => ({ revision: 2 }), findName: async (id) => ({ ada: "Ada", ben: "Ben" })[id], newId: () => `s${++n}` });
  const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } });
  await collection.insertOne({ _id: "act", slateId: "slate", agentId: "ag", label: "GitHub", createdAt: new Date(), items: [
    { id: "a", kind: "add", state: "pending", nodeId: "na", node: note("na") },
    { id: "b", kind: "add", state: "pending", nodeId: "nb", node: note("nb") },
    { id: "ab", kind: "link", state: "pending", parentId: "na", association: { id: "lab", parentId: "na", childId: "nb" } },
  ] });
  const slate = { _id: "slate", shareId: "demo", revision: 1, nodes: [] };
  const ben = store.discard(person("ben"), slate, { actionId: "act", itemIds: ["b"] });
  await new Promise((resolve) => setTimeout(resolve, 5));
  gated = 1; // the Keep writes straight through
  const kept = await store.keep(person("ada"), slate, { actionId: "act" }, async () => ({ revision: 2 }));
  assert.deepEqual(kept.kept.map((k) => k.itemId).sort(), ["a", "ab", "b"]);
  open();
  const discarded = await ben;
  assert.deepEqual(discarded.discarded, [], "Ben's discard came after the notes were kept: nothing to discard");
  const [after] = await collection.find({ _id: "act" }).toArray();
  assert.deepEqual(after.items.map((i) => [i.id, i.state]), [["a", "kept"], ["b", "kept"], ["ab", "kept"]], "nothing kept shows as waiting again");

  // A line between a note on the slate and one a person deleted since: Discard all reaches it, and a
  // Keep of the rest refuses it (it can never land) instead of leaving it waiting unseen.
  await collection.insertOne({ _id: "lines", slateId: "slate", agentId: "ag", label: "GitHub", createdAt: new Date(), items: [
    { id: "c", kind: "add", state: "pending", nodeId: "nc", node: note("nc") },
    { id: "cx", kind: "link", state: "pending", parentId: "nc", association: { id: "lcx", parentId: "nc", childId: "deleted" } },
  ] });
  const out = await store.keep(person("ada"), { ...slate, nodes: [note("na")] }, { actionId: "lines", itemIds: ["c"] }, async () => ({ revision: 3 }));
  assert.deepEqual(out.kept.map((k) => k.itemId), ["c"]);
  const [lines] = await collection.find({ _id: "lines" }).toArray();
  assert.deepEqual(lines.items.map((i) => [i.id, i.state, i.reason ?? null]), [["c", "kept", null], ["cx", "refused", "A note at its end is gone."]]);
});

test("a host's gate (deps.suggestionGate) decides first: Keep keeps only what it lets through and says what it held; discard tells it; undo leaves what it skips; retext changes a waiting note's words", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const out = await edit(w, agent, [add("A note"), add("An action card")]);
  const { actionId, items } = out.body.suggestion;
  const [note, card] = items;
  const seen = [];
  // As enterprise/server/outside.mjs answers: the card's item is held unless kept on its own.
  w.deps.suggestionGate = async (principal, slate, choice) => {
    seen.push([choice.decision, choice.itemIds || null]);
    if (choice.decision === "keep") return choice.itemIds ? { itemIds: choice.itemIds, held: [] } : { itemIds: [note.id], held: [{ itemId: card.id, reason: "Approve it on its own card." }] };
    if (choice.decision === "undo") return { skip: [card.id], left: [{ itemId: card.id, reason: "It stays done outside." }] };
    return null;
  };
  // a waiting note's words change for every screen (the host's card says it was done)
  // card marks the note as the host's action card: published, so every canvas draws Approve and Decline on it
  assert.equal(await w.deps.suggestions.retext(w.slate("demo"), { actionId, nodeId: card.nodeId, text: "Create issue", card: { id: "oCard1234", state: "waiting" } }), true);
  const marked = (await w.deps.suggestions.list(w.slate("demo")._id)).find((a) => a._id === actionId);
  assert.deepEqual(publicAction(marked).items.find((i) => i.id === card.id).card, { id: "oCard1234", state: "waiting" });
  assert.equal(publicAction(marked).items.find((i) => i.id === note.id).card, undefined, "a plain note carries no card");
  assert.equal(await w.deps.suggestions.retext(w.slate("demo"), { actionId, nodeId: card.nodeId, text: "Done · Create issue", link: "https://example.org/i/1" }), true);
  const all = await decide(w, person(), { decision: "keep", actionId });
  assert.deepEqual(all.body.kept.map((k) => k.itemId), [note.id]);
  assert.deepEqual(all.body.held, [{ itemId: card.id, reason: "Approve it on its own card." }]);
  assert.ok(!ids(w).includes(card.nodeId), "the held card still waits");
  // kept on its own, it lands with its new words and link
  await decide(w, person(), { decision: "keep", actionId, itemIds: [card.id] });
  const saved = w.slate("demo").nodes.find((node) => node.options.id === card.nodeId);
  assert.equal(saved.options.text, "Done · Create issue");
  assert.equal(saved.options.link?.data, "https://example.org/i/1");
  assert.equal(await w.deps.suggestions.retext(w.slate("demo"), { actionId, nodeId: card.nodeId, text: "late" }), false, "a kept note is not the host's to rewrite");
  // undo takes back the note, never the skipped card, and says why
  const undone = await decide(w, person(), { decision: "undo", actionId });
  assert.deepEqual(undone.body.undone, [note.id]);
  assert.deepEqual(undone.body.left.at(-1), { itemId: card.id, reason: "It stays done outside." });
  assert.ok(ids(w).includes(card.nodeId) && !ids(w).includes(note.nodeId));
  // an undo of only skipped items is nothing to do, not an error
  const again = await decide(w, person(), { decision: "undo", actionId });
  assert.deepEqual(again.body.undone, []);
  // a gate that lets nothing through keeps nothing
  const second = await edit(w, agent, [add("Another card")]);
  w.deps.suggestionGate = async (principal, slate, choice) => (choice.decision === "keep" ? { itemIds: [], held: [{ itemId: second.body.suggestion.items[0].id, reason: "Only Ada approves." }] } : null);
  const none = await decide(w, person(), { decision: "keep", actionId: second.body.suggestion.actionId });
  assert.deepEqual([none.body.kept, none.body.held[0].reason], [[], "Only Ada approves."]);
  await decide(w, person(), { decision: "discard", actionId: second.body.suggestion.actionId });
  assert.deepEqual(seen.map(([d]) => d), ["keep", "keep", "undo", "undo"]);
});

test("a host's gate on discard holds what it cannot decline (a change being made outside): the rest is discarded, held[] says why", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const out = await edit(w, agent, [add("A note"), add("A running card")]);
  const { actionId, items } = out.body.suggestion;
  const [note, card] = items;
  w.deps.suggestionGate = async (principal, slate, choice) => (choice.decision === "discard" ? { itemIds: [note.id], held: [{ itemId: card.id, reason: "It is being made right now and cannot be stopped." }] } : null);
  const all = await decide(w, person(), { decision: "discard", actionId });
  assert.deepEqual(all.body.discarded.map((d) => d.itemId ?? d), [note.id]);
  assert.deepEqual(all.body.held, [{ itemId: card.id, reason: "It is being made right now and cannot be stopped." }]);
  // nothing let through: nothing discarded
  w.deps.suggestionGate = async () => ({ itemIds: [], held: [{ itemId: card.id, reason: "Still running." }] });
  const none = await decide(w, person(), { decision: "discard", actionId, itemIds: [card.id] });
  assert.deepEqual([none.body.discarded, none.body.held[0].reason], [[], "Still running."]);
  // the held card can still be decided later (it was never discarded)
  w.deps.suggestionGate = null;
  const later = await decide(w, person(), { decision: "discard", actionId, itemIds: [card.id] });
  assert.deepEqual(later.body.discarded.map((d) => d.itemId ?? d), [card.id]);
});

test("keeping one note inside a waiting frame brings the frame, added first: a frame is always drawn behind the notes it holds", async () => {
  const collection = memoryCollection();
  let n = 0;
  const saved = [];
  const store = createSuggestionStore({ collection, controls: memoryCollection(), identify: async () => ({ agentId: "ag" }), applyPlan: async () => ({ revision: 2 }), findName: async () => "Ada", newId: () => `s${++n}` });
  const note = (id, x, y, width, height) => ({ options: { id, text: id, xPos: x, yPos: y, width, height }, relationships: { associations: [] } });
  await collection.insertOne({ _id: "idx", slateId: "slate", agentId: "ag", label: "Project librarian", createdAt: new Date(), items: [
    { id: "a", kind: "add", state: "pending", nodeId: "na", node: note("na", 40, 80, 160, 70) },
    { id: "b", kind: "add", state: "pending", nodeId: "nb", node: note("nb", 240, 80, 160, 70) },
    // listed last, as a run lays it out around its members
    { id: "f", kind: "add", state: "pending", nodeId: "nf", node: note("nf", 0, 0, 600, 400) },
  ] });
  // another agent's big note around it is never brought
  await collection.insertOne({ _id: "other", slateId: "slate", agentId: "ag2", label: "Someone else", createdAt: new Date(), items: [
    { id: "o", kind: "add", state: "pending", nodeId: "no", node: note("no", -10, -10, 900, 900) },
  ] });
  const slate = { _id: "slate", shareId: "demo", revision: 1, nodes: [] };
  const apply = async (principal, s, plan) => { saved.push(plan); return { revision: 2 }; };
  const out = await store.keep(person("ada"), slate, { actionId: "idx", itemIds: ["b"] }, apply);
  assert.deepEqual(out.kept.map((k) => k.itemId).sort(), ["b", "f"], "the frame comes with its note");
  const added = saved[0].operations.filter((op) => op.kind === "add_nodes").map((op) => op.ids[0]);
  assert.deepEqual(added, ["nf", "nb"], "the frame is added first");
  // Keep all adds the largest first too
  saved.length = 0;
  await store.keep(person("ada"), { ...slate, nodes: [note("nf", 0, 0, 600, 400), note("nb", 240, 80, 160, 70)] }, { actionId: "idx" }, apply);
  assert.deepEqual(saved[0].operations.filter((op) => op.kind === "add_nodes").map((op) => op.ids[0]), ["na"]);
});

test("Keep all on a large answer (a recipe's first diagram: more than the engine's 50 operations a plan) saves it in order, in plans the engine takes, every note and line kept", async () => {
  const collection = memoryCollection();
  let n = 0;
  const store = createSuggestionStore({ collection, controls: memoryCollection(), identify: async () => ({ agentId: "ag" }), applyPlan: async () => ({ revision: 2 }), findName: async () => "Ada", newId: () => `k${++n}` });
  const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } });
  const items = [];
  for (let i = 0; i < 31; i += 1) items.push({ id: `n${i}`, kind: "add", state: "pending", nodeId: `node${i}`, node: note(`node${i}`) });
  for (let i = 1; i < 31; i += 1) items.push({ id: `l${i}`, kind: "link", state: "pending", parentId: "node0", association: { id: `line${i}`, parentId: "node0", childId: `node${i}` } });
  await collection.insertOne({ _id: "big", slateId: "slate", agentId: "ag", label: "GitHub architect", createdAt: new Date(), items });
  // Each save goes through the real engine on the slate as the last save left it, as the edit path does.
  let current = { _id: "slate", shareId: "demo", revision: 1, nodes: [] };
  const saves = [];
  const apply = async (_principal, slate, plan) => {
    assert.ok(plan.operations.length <= 50, `a plan of ${plan.operations.length} operations`);
    assert.equal(slate.revision, current.revision, "each save expects the revision the last one made");
    current = { ...applyPlanToJSON(current, plan, { userMessage: "", requireMatches: true }).slate, _id: "slate", shareId: "demo", revision: current.revision + 1 };
    saves.push(plan.operations.length);
    return { revision: current.revision };
  };
  const kept = await store.keep(person("ada"), current, { actionId: "big" }, apply);
  assert.ok(saves.length >= 2, `saved in ${saves.length} plans`);
  assert.equal(kept.kept.length, 61);
  assert.equal(kept.refused.length, 0);
  assert.equal(kept.revision, current.revision);
  assert.equal(current.nodes.length, 31, "every note landed");
  const [after] = await collection.find({ _id: "big" }).toArray();
  assert.ok(after.items.every((i) => i.state === "kept"), "nothing left waiting");
});

// One Keep of more than 50 changes is stored in parts, and the page was told the last one only: it drew the others as
// someone else's change, so one Undo took back the last part alone. The answer names every part, and only those.
for (const [changes, parts] of [[50, 1], [51, 2], [101, 3]])
  test(`a Keep of ${changes} changes names each of its ${parts} saves, never a teammate's between them; one that fails names what it saved`, async () => {
    const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } });
    const run = async ({ failAt = 0 } = {}) => {
      const collection = memoryCollection();
      const store = createSuggestionStore({ collection, controls: memoryCollection(), identify: async () => ({ agentId: "ag" }), applyPlan: async () => ({ revision: 2 }), findName: async () => "Ada", newId: () => "x" });
      const items = Array.from({ length: changes }, (_, i) => ({ id: `r${i}`, kind: "remove", state: "pending", nodeId: `node${i}` }));
      await collection.insertOne({ _id: "big", slateId: "slate", agentId: "ag", label: "Agent", createdAt: new Date(), items });
      let stored = 7, calls = 0;
      const mine = [];
      const apply = async () => {
        calls += 1;
        if (calls === failAt) throw Object.assign(new Error("The slate changed."), { status: 409, code: "slate_changed", details: { ids: ["node50"] } });
        if (calls > 1) stored += 1; // a teammate saved something else meanwhile
        stored += 1;
        mine.push(stored);
        return { revision: stored };
      };
      const slate = { _id: "slate", shareId: "demo", revision: 7, nodes: items.map((i) => note(i.nodeId)) };
      const out = await store.keep(person("ada"), slate, { actionId: "big" }, apply).catch((error) => ({ error }));
      return { out, mine };
    };
    const { out, mine } = await run();
    assert.equal(mine.length, parts);
    assert.equal(out.kept.length, changes);
    assert.deepEqual(out.revisions, mine);
    assert.equal(out.revision, mine.at(-1), "revision is the last, as it always was");
    if (parts < 2) return;
    const half = await run({ failAt: 2 });
    assert.deepEqual(half.out.error?.details, { ids: ["node50"], revisions: half.mine });
    assert.equal(half.mine.length, 1);
    const none = await run({ failAt: 1 });
    assert.deepEqual(none.out.error?.details, { ids: ["node50"] }, "nothing saved, nothing named");
  });

// 2026-12-01, Living architecture proof on test: an agent's architecture view (cylinders, gateways,
// folded notes: custom outlines) was suggested, and Keep refused every such note ("shape must be one
// of ..."): readNote gives a custom outline as "custom:<name>", which add_nodes and update_nodes take
// only as { name, d, fillRule }. Kept now, new and reshaped, as the agent drew them.
// 2026-12-26: an untouched sticky note an agent makes an icon gets an outline (icon-plan.mjs) when it is suggested, never again
// at Keep: a look the agent named that is the note's own already is no change, so the suggestion cannot say it.
test("Keep saves an icon with the look that was suggested: the outline it came with, or none where the agent said none", async (t) => {
  const ICON = { name: "rocket", d: "M50 0L60 10L60 90L40 90Z" };
  const STICKY = { shape: "stickynote", backgroundColor: "#fdeea6", borderWidth: 0, borderOpacity: 0, filters: { vect: "postItNote" } };
  for (const [named, look] of [[{}, [2, "#333", null]], [{ borderWidth: 0 }, [0, undefined, "postItNote"]]]) {
    const w = world();
    t.after(() => w.close());
    const note = () => w.slate("demo").nodes.find((node) => node.options.id === "second").options;
    delete note().borderColor;
    Object.assign(note(), structuredClone(STICKY));
    const agent = await w.principalFor(["slates:read", "slates:write"]);
    const { body } = await edit(w, agent, [{ kind: "update_nodes", target: { ids: ["second"] }, changes: { shape: ICON, ...named } }]);
    const [item] = body.suggestion.items;
    assert.equal(item.changes.borderWidth, named.borderWidth === 0 ? undefined : 2);
    await decide(w, person(), { decision: "keep", actionId: body.suggestion.actionId });
    assert.deepEqual([note().shape, note().borderWidth, note().borderColor, note().filters?.vect ?? null], ["custom", ...look]);
  }
});

test("a person keeps an agent's notes with custom outlines (a new one and a reshaped one), as the agent drew them", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const gateway = { name: "gateway", d: "M0 16H74V0L100 50L74 100V84H0Z", fillRule: "nonzero" };
  const cylinder = { name: "cylinder", d: "M0 14A50 14 0 0 1 100 14V86A50 14 0 0 1 0 86ZM0 14A50 14 0 0 1 100 14A50 14 0 0 1 0 14Z", fillRule: "nonzero" };
  const out = await edit(w, agent, [add("Proxy", { ids: ["proxy1"], shape: gateway, x: 100, y: 100, width: 200, height: 110 }), { kind: "update_nodes", target: { ids: ["second"] }, changes: { shape: cylinder } }]);
  assert.equal(out.body.outcome, "suggested");
  const { body } = await decide(w, person(), { decision: "keep", actionId: out.body.suggestion.actionId });
  assert.deepEqual(body.refused, [], JSON.stringify(body.refused));
  const saved = new Map(w.slate("demo").nodes.map((n) => [n.options.id, n]));
  assert.equal(readNote(saved.get("proxy1")).shape, "custom:gateway");
  // the outline the engine stores for it when drawn directly
  const direct = applyPlanToJSON({ options: { name: "x" }, nodes: [] }, { message: "Direct", operations: [add("Proxy", { ids: ["proxy1"], shape: gateway })] }, { requireMatches: true }).slate.nodes[0];
  assert.equal(saved.get("proxy1").options.vectorPath, direct.options.vectorPath);
  assert.equal(readNote(saved.get("second")).shape, "custom:cylinder");
  // and undone, the reshaped note is a rectangle again (the shape before the agent's change)
  const undo = await decide(w, person(), { decision: "undo", actionId: out.body.suggestion.actionId });
  assert.deepEqual(undo.body.refused ?? [], []);
  assert.equal(readNote(new Map(w.slate("demo").nodes.map((n) => [n.options.id, n])).get("second")).shape, "rectangle");
});

// Slack Marketplace hardening (2026-12-02, submission.md items 12 and 13): an agent whose answers can
// hold another service's private words (principal.onlyOwnerSees, from the Slack card) suggests to the
// person who asked only, for a shorter life (principal.pendingMs), and never edits directly.
test("an answer shown only to the person who asked: nobody else lists, keeps, discards or undoes it; it lives a day; it never saves directly; removal withdraws it", async (t) => {
  const w = world();
  t.after(() => w.close());
  w.editors.add("other");
  const DAY = 86400000;
  const agent = { ...(await w.principalFor(["slates:read", "slates:write"])), onlyOwnerSees: true, pendingMs: DAY };
  const before = Date.now();
  const out = await edit(w, agent, [add("From #launch: two tiers"), add("From a DM")]);
  assert.equal(out.status, 202);
  assert.match(out.body.message, /shown only to the person who asked/);
  const { actionId, agentId, onlyAsker } = out.body.suggestion;
  assert.equal(onlyAsker, true);
  // Its pointer, which every screen draws, carries neither the words nor where the ghosts are.
  const pointer = [...w.presenceRows.docs.values()].find((doc) => doc.agentId === agentId);
  assert.deepEqual([pointer.targets, pointer.point, pointer.say, pointer.message || ""], [[], null, "Suggesting to the person who asked", ""]);
  // Stored for a day, not keepDays.
  const [stored] = (await w.deps.suggestions.list(w.slate("demo")._id)).filter((a) => a._id === actionId);
  assert.equal(stored.onlyFor, "owner");
  assert.ok(stored.expiresAt.getTime() >= before + DAY && stored.expiresAt.getTime() <= Date.now() + DAY, "a day");
  // The asker lists it; another editor, a guest's view and another person's token do not.
  assert.ok((await list(w)).actions.some((a) => a.actionId === actionId));
  assert.ok(!(await list(w, person("other"))).actions.some((a) => a.actionId === actionId));
  // (on a public slate, where anyone's token may read it with its suggestions)
  w.slate("demo").options.isPublic = true;
  const theirs = await w.principalFor(["slates:read", "slates:write"], "other");
  const read = await w.registry.run(theirs, "slates.get", { shareId: "demo", include: "suggestions" });
  assert.ok(!read.body.suggestions.actions.some((a) => a.actionId === actionId), "slates.get leaves it out for anyone else");
  w.slate("demo").options.isPublic = false;
  const mine = await w.registry.run(agent, "slates.get", { shareId: "demo", include: "suggestions" });
  assert.ok(mine.body.suggestions.actions.some((a) => a.actionId === actionId));
  // Another editor (even the slate's other people) cannot keep, discard or undo it: to them it is not there.
  for (const decision of ["keep", "discard", "undo"])
    await assert.rejects(decide(w, person("other"), { decision, actionId }), { status: 404, code: "not_found" }, decision);
  // Keep all by another editor (an agent's chip) passes over it.
  const passed = await w.deps.suggestions.keep(person("other"), w.slate("demo"), { agentId });
  assert.deepEqual(passed.kept, []);
  // Never directly, even when a person lets this agent edit directly.
  w.flags.editDirectly = true;
  await w.registry.run(person(), "agents.control", { shareId: "demo", agentId, editing: "direct" });
  const still = await edit(w, agent, [add("Still a ghost")]);
  assert.equal(still.body.outcome, "suggested");
  assert.equal(still.body.suggestion.onlyAsker, true);
  // The asker keeps one: an ordinary note everyone on the slate sees from then on.
  const [first] = out.body.suggestion.items;
  const kept = await decide(w, person(), { decision: "keep", actionId, itemIds: [first.id] });
  assert.equal(kept.body.kept.length, 1);
  assert.ok(ids(w).includes(first.nodeId));
  // Removing the agent (its inviter or the slate's owner) withdraws everything it still has waiting.
  const withdrawn = await w.deps.suggestions.discard(person("other"), w.slate("demo"), { agentId }, { withdraw: true });
  assert.equal(withdrawn.discarded.length, 2);
  // An ordinary agent's answer stays everyone's, for keepDays.
  const plain = await edit(w, await w.principalFor(["slates:read", "slates:write"]), [add("For everyone")]);
  assert.equal(plain.body.suggestion.onlyAsker, undefined);
  assert.ok((await list(w, person("other"))).actions.some((a) => a.actionId === plain.body.suggestion.actionId));
});

test("visibility and life of an answer, read alone", () => {
  const DAY = 86400000;
  assert.equal(keepMsOf(null), SUGGESTION_LIMITS.keepDays * DAY);
  assert.equal(keepMsOf({ pendingMs: DAY }), DAY);
  assert.equal(keepMsOf({ pendingMs: 30 * DAY }), SUGGESTION_LIMITS.keepDays * DAY, "never longer than keepDays");
  assert.equal(keepMsOf({ pendingMs: -1 }), SUGGESTION_LIMITS.keepDays * DAY);
  assert.equal(visibleTo({ onlyFor: "ada" }, "ada"), true);
  assert.equal(visibleTo({ onlyFor: "ada" }, "ben"), false);
  assert.equal(visibleTo({ onlyFor: "ada" }, null), false, "a visitor never sees it");
  assert.equal(visibleTo({}, null), true);
  assert.deepEqual(shownTo([{ _id: 1 }, { _id: 2, onlyFor: "ada" }], "ben").map((a) => a._id), [1]);
  assert.equal(publicAction({ _id: "a", items: [], onlyFor: "ada" }).onlyAsker, true);
  assert.equal("onlyFor" in publicAction({ _id: "a", items: [], onlyFor: "ada" }), false, "whose it is never leaves the server");
});

test("settings held with a suggestion (an infographic's record) are saved once, when a person keeps it; a discard saves nothing", async () => {
  const collection = memoryCollection();
  let n = 0;
  const store = createSuggestionStore({ collection, controls: memoryCollection(), identify: async () => ({ agentId: "ag", label: "Claude" }), applyPlan: async () => ({ revision: 2 }), findName: async () => "Ada", newId: () => `s${++n}` });
  const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } });
  const slate = { _id: "slate", shareId: "demo", revision: 1, nodes: [] };
  const settings = [{ kind: "update_slate", changes: { infographic: { v: 1, title: "Held" } } }];
  const agentPrincipal = { kind: "agent", userId: "ada", tokenId: "t1", tokenName: "Claude" };
  const made = await store.suggest(agentPrincipal, slate, { base: slate, after: { ...slate, nodes: [note("n1"), note("n2")] }, message: "Made an infographic", identity: { agentId: "ag", label: "Claude" }, settings });
  assert.equal(made.action.settings.length, 1);
  const saved = [];
  const apply = async (_p, at, plan) => { saved.push(plan.operations); return { revision: at.revision + 1 }; };
  // discarding one note saves nothing; keeping the other saves the notes and then the held settings, once
  await store.discard(person("ada"), slate, { actionId: made.action._id, itemIds: [made.items[1].id] });
  assert.equal(saved.length, 0);
  const kept = await store.keep(person("ada"), slate, { actionId: made.action._id }, apply);
  assert.equal(kept.kept.length, 1);
  assert.deepEqual(saved.at(-1), settings, "the record is saved after the notes");
  assert.equal(kept.revision, 3);
  const [after] = await collection.find({ _id: made.action._id }).toArray();
  assert.equal(after.settingsApplied, true);
  // a second Keep (nothing left) never saves the settings again
  await store.keep(person("ada"), slate, { actionId: made.action._id }, apply);
  assert.equal(saved.filter((ops) => ops === settings || ops?.[0]?.kind === "update_slate").length, 1);
  // a suggestion discarded whole leaves the slate as it was
  const other = await store.suggest(agentPrincipal, slate, { base: slate, after: { ...slate, nodes: [note("n3")] }, message: "Again", identity: { agentId: "ag", label: "Claude" }, settings });
  const before = saved.length;
  await store.discard(person("ada"), slate, { actionId: other.action._id });
  assert.equal(saved.length, before);
});

// ---------- artwork (infographics) through Keep: 2026-12-03, every Keep of an infographic look was refused ----------

const ART = '<svg viewBox="0 0 24 24"><path d="M2 2h20v20H2z" data-sb-token-fill="accent"/></svg>';

test("a kept note with artwork lands with its artwork: the read shape ({viewBox, chars}) is written back as {svg, fit, align, tokens}", () => {
  const slate = { options: { name: "x" }, nodes: [] };
  const made = applyPlanToJSON(slate, { message: "Make", operations: [add("", { width: 120, height: 120, style: { artwork: { svg: ART, fit: "slice", align: "xMinYMin", tokens: { accent: "#ff0000" } } } })] }, { requireMatches: true });
  const node = made.slate.nodes[0];
  assert.ok(node.options.svgContent && node.options.artwork, "the engine stored the artwork");
  assert.deepEqual(Object.keys(readNote(node).artwork).sort(), ["align", "chars", "fit", "tokens", "viewBox"], "reads give no markup");
  const ops = addNoteOps(node);
  const artwork = ops.find((op) => op.kind === "update_nodes").changes.artwork;
  assert.deepEqual(artwork, { svg: node.options.svgContent, fit: "slice", align: "xMinYMin", tokens: { accent: "#ff0000" } });
  const again = applyPlanToJSON(slate, { message: "Again", operations: ops }, { requireMatches: true });
  const { id: _a, ...want } = readNote(node);
  const { id: _b, ...got } = readNote(again.slate.nodes[0]);
  assert.deepEqual(got, want);
  assert.equal(again.slate.nodes[0].options.svgContent, node.options.svgContent);
  // a stored artwork whose markup is gone lands without it (never a refused plan)
  const bare = structuredClone(node);
  delete bare.options.svgContent;
  assert.ok(!addNoteOps(bare).some((op) => op.changes?.artwork));
  applyPlanToJSON(slate, { message: "Bare", operations: addNoteOps(bare) }, { requireMatches: true });
});

test("an agent's notes with artwork: Keep saves them with their artwork, a changed artwork is kept, and Undo takes them back", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const a = await edit(w, agent, [add("", { style: { artwork: { svg: ART, tokens: { accent: "#00aa00" } } } }), add("Caption")]);
  const kept = await decide(w, person(), { decision: "keep", actionId: a.body.suggestion.actionId });
  assert.equal(kept.body.kept.length, 2);
  assert.equal(kept.body.refused.length, 0);
  const id = a.body.suggestion.items.find((item) => item.node?.options?.svgContent).nodeId;
  const stored = () => w.slate("demo").nodes.find((node) => node.options.id === id);
  assert.ok(stored().options.svgContent.includes("<path"));
  assert.equal(stored().options.artwork.tokens.accent, "#00aa00");
  // the agent recolors it: an update with artwork is kept too
  const b = await edit(w, agent, [{ kind: "update_nodes", target: { ids: [id] }, changes: { artwork: { svg: ART, tokens: { accent: "#0000ff" } } } }]);
  const recolored = await decide(w, person(), { decision: "keep", actionId: b.body.suggestion.actionId });
  assert.equal(recolored.body.kept.length, 1);
  assert.equal(stored().options.artwork.tokens.accent, "#0000ff");
  // undo the recolor: the earlier artwork is back
  const undone = await decide(w, person(), { decision: "undo", actionId: b.body.suggestion.actionId });
  assert.equal(undone.body.undone.length, 1);
  assert.equal(stored().options.artwork.tokens.accent, "#00aa00");
});

test("a caller whose artwork repeats its parts too many times is told what to do instead; it is neither suggested nor saved", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const svg = `<svg viewBox="0 0 24 24"><pattern id="p" width="1" height="1">${'<rect width="1" height="1"/>'.repeat(300)}</pattern>${'<rect width="9" height="9" fill="url(#p)"/>'.repeat(300)}</svg>`;
  const drawing = [add("", { style: { artwork: { svg } } })];
  await assert.rejects(edit(w, agent, drawing), { status: 400, code: "invalid_operation_plan", message: /Use fewer copies, patterns, masks or clips/ });
  assert.deepEqual((await list(w)).actions, []);
  // an agent let to edit directly saves at once: the plan's check refuses it, or the save leaves the drawing out and says so
  w.flags.editDirectly = true;
  const { agentId } = (await edit(w, agent, [add("Probe")])).body.suggestion;
  await w.registry.run(person(), "agents.control", { shareId: "demo", agentId, editing: "direct" });
  const said = await edit(w, agent, drawing).then(({ body }) => body.report.warnings.join(" "), (error) => error.message);
  assert.match(said, /Use fewer copies, patterns, masks or clips/);
  assert.ok(!w.slate("demo").nodes.some((node) => node.options.svgContent));
});

test("a suggestion is refused for its own drawings only: one that waits already blocks nothing, and the answer says why", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const { agentId } = (await edit(w, agent, [add("Plain")])).body.suggestion;
  // two of its notes, suggested earlier, hold a drawing that a save leaves out
  const again = `<svg viewBox="0 0 9 9"><g id="a">${'<rect width="9" height="9"/>'.repeat(300)}</g>${'<use href="#a"/>'.repeat(300)}</svg>`;
  const slate = w.slate("demo"), base = withOwnGhosts(slate, await w.deps.suggestions.list(slate._id));
  const waiting = ["w1", "w2"].map((id) => ({ ...structuredClone(base.nodes[0]), options: { ...structuredClone(base.nodes[0].options), id, text: "", svgContent: again }, relationships: { associations: [] } }));
  await w.deps.suggestions.suggest(agent, slate, { base, after: { ...base, nodes: [...base.nodes, ...waiting] }, message: "Earlier", identity: { agentId, name: "Agent" } });
  const checks = [], check = w.deps.saveCore.check;
  w.deps.saveCore.check = async (asked) => { const said = await check(asked); checks.push(said?.refused?.notes ?? []); return said };
  assert.equal((await edit(w, agent, [add("A plain note")])).status, 202);
  assert.equal((await edit(w, agent, [{ kind: "update_nodes", target: { ids: ["w1"] }, changes: { text: "New words" } }])).status, 202);
  assert.deepEqual(checks, [["w1", "w2"], ["w1", "w2"]]);
  // what is this suggestion's own is refused, whole, and only that is said
  const seen = (await list(w)).actions.length;
  const left = (whys) => { w.deps.saveCore.check = async ({ set }) => { const mine = set.nodes.filter((node) => /^Mine/.test(node.options.text)).map((node) => node.options.id); return { refused: drawingsLeft({ left: new Map([["w1", TOO_MUCH], ...mine.map((id, i) => [id, whys[i]])]), unstyled: new Set() }) } } };
  const drawn = (n) => Array.from({ length: n }, (_, i) => add(`Mine ${i}`, { style: { artwork: { svg: `<svg viewBox="0 0 9 9"><rect width="${i + 1}" height="9"/></svg>` } } }));
  for (const [whys, message] of [
    [[TOO_MUCH], "Nothing was suggested: 1 drawing is more than a slate can draw at once. Use fewer copies, patterns, masks or clips, or a smaller drawing."],
    [[TOO_MUCH, TOO_MUCH], "Nothing was suggested: 2 drawings are more than a slate can draw at once. Use fewer copies, patterns, masks or clips, or a smaller drawing."],
    [["Its SVG is too complex."], "Nothing was suggested: 1 drawing can't be read. Its SVG is too complex."],
    [["Its SVG is too complex.", TOO_MUCH], "Nothing was suggested: 2 drawings can't be read. The first: Its SVG is too complex. Use fewer copies, patterns, masks or clips, or a smaller drawing."],
  ]) {
    left(whys);
    await assert.rejects(edit(w, agent, [add("A plain note beside it"), ...drawn(whys.length)]), { status: 400, code: "invalid_operation_plan", message });
  }
  assert.equal((await list(w)).actions.length, seen);
});

test("a copy of a note is suggested with its picture, and not when a save would leave the picture out", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const held = (n) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><g id="a">${'<rect width="9" height="9"/>'.repeat(n)}</g>${'<use href="#a"/>'.repeat(n)}</svg>`).toString("base64")}`;
  const { nodes } = w.slate("demo");
  const [few, many] = [held(9), held(300)];
  // (both stand on the slate from before)
  nodes[0].options.image = few;
  nodes[1].options.image = many;
  const copy = (node) => edit(w, agent, [{ kind: "duplicate_nodes", target: { ids: [node.options.id] } }]);
  const { status, body } = await copy(nodes[0]);
  assert.equal(status, 202);
  await assert.rejects(copy(nodes[1]), { status: 400, code: "invalid_operation_plan", message: "Nothing was suggested: 1 drawing is more than a slate can draw at once. Use fewer copies, patterns, masks or clips, or a smaller drawing." });
  const { actions } = await list(w);
  assert.deepEqual(actions.map((action) => action.actionId), [body.suggestion.actionId]);
  assert.ok(!JSON.stringify(actions).includes(many));
  // the note itself may still be changed
  assert.equal((await edit(w, agent, [{ kind: "update_nodes", target: { ids: [nodes[1].options.id] }, changes: { text: "New words" } }])).status, 202);
});

test("Use this one (a person's propose) then Keep lands the infographic: every note, the record, nothing left waiting; Discard leaves the slate as it was", async (t) => {
  const { compile, FULL_SUPPORT } = await import("../web/app/imports/api/common/infographics/compile.mjs");
  const { BILL } = await import("./infographic-compile-fixtures.mjs");
  const { landOnSlate } = await import("../web/app/server/infographics/land.mjs");
  const { recordOf } = await import("../web/app/server/actions/infographics/shared.mjs");
  const compiled = compile(BILL, { styleId: "bold-navy", layout: "stack", frame: "portrait", support: FULL_SUPPORT });
  // a look as infographics.create lands it: fitted to one plan (fit.mjs, at most 50 operations), its record last
  const all = compiled.plans.flatMap((plan) => plan.operations);
  const record = all.filter((op) => op.kind === "update_slate");
  const art = all.findIndex((op) => JSON.stringify(op).includes('"artwork"'));
  const adds = all.filter((op) => op.kind === "add_nodes");
  const picked = [...adds.slice(0, 40), ...(art >= 40 && all[art].kind === "add_nodes" ? [all[art]] : [])];
  const operations = [...picked, ...record];
  const notes = operations.filter((op) => op.kind === "add_nodes").reduce((n, op) => n + (op.count || 1), 0);
  assert.ok(operations.some((op) => JSON.stringify(op).includes('"artwork"')), "the look carries artwork");
  const propose = async (w) => {
    const slate = w.slate("demo");
    slate.nodes = [];
    const out = await landOnSlate(person(), slate, operations, { deps: w.deps, mode: "propose", now: () => 5000, idempotencyKey: null }, { message: "Use look B", propose: true });
    assert.equal(out.body.outcome, "suggested");
    const action = (await list(w)).actions.find((a) => a.items.some((item) => item.state === "pending"));
    assert.ok(action, "the look waits as a suggestion");
    return action;
  };
  const w = world();
  t.after(() => w.close());
  const action = await propose(w);
  assert.equal(recordOf(w.slate("demo")), null, "nothing saved before Keep");
  const kept = await decide(w, person(), { decision: "keep", actionId: action.actionId });
  assert.equal(kept.body.refused.length, 0, JSON.stringify(kept.body.refused));
  assert.equal(w.slate("demo").nodes.length, notes, "every note of the look");
  assert.ok(recordOf(w.slate("demo")), "the infographic record is saved with it (export reads it)");
  assert.ok(w.slate("demo").nodes.some((node) => node.options.svgContent), "the artwork landed");
  assert.equal((await list(w)).agents.reduce((n, agent) => n + agent.waiting, 0), 0, "no ghost left waiting");
  // Discard: the slate stays as it was, with no record
  const d = world();
  t.after(() => d.close());
  const other = await propose(d);
  await decide(d, person(), { decision: "discard", actionId: other.actionId });
  assert.equal(d.slate("demo").nodes.length, 0);
  assert.equal(recordOf(d.slate("demo")), null);
});

// 2026-12-24: Keep saved new notes largest first, an infographic's too, so words went under the bars they were made to lie on
// and the page was in another order after a reload.
test("a kept infographic is stacked as it was made, kept whole or by one of its notes", async (t) => {
  const { compile, FULL_SUPPORT } = await import("../web/app/imports/api/common/infographics/compile.mjs");
  const { REMOTE_WORK } = await import("./infographic-compile-fixtures.mjs");
  const { landOnSlate } = await import("../web/app/server/infographics/land.mjs");
  const compiled = compile(REMOTE_WORK, { styleId: "bold-navy", layout: "stack", frame: "portrait", support: FULL_SUPPORT });
  const operations = compiled.plans.flatMap((plan) => plan.operations);
  const made = operations.filter((op) => op.kind === "add_nodes").flatMap((op) => op.ids);
  const propose = async () => {
    const w = world();
    t.after(() => w.close());
    w.slate("demo").nodes = [];
    await landOnSlate(person(), w.slate("demo"), operations, { deps: w.deps, mode: "propose", now: () => 5000, idempotencyKey: null }, { message: "Use look B", propose: true });
    return { w, action: (await list(w)).actions.find((a) => a.items.some((item) => item.state === "pending")) };
  };
  const stored = (w) => w.slate("demo").nodes.map((node) => node.options.id);
  const whole = await propose();
  await decide(whole.w, person(), { decision: "keep", actionId: whole.action.actionId });
  assert.deepEqual(stored(whole.w), made);
  // one note kept on its own brings what is drawn round it (its page, its card), under it as made
  const one = await propose();
  const label = one.action.items.find((item) => item.kind === "add" && /-meetings--label-0$/.test(item.nodeId));
  await decide(one.w, person(), { decision: "keep", actionId: one.action.actionId, itemIds: [label.id] });
  const landed = stored(one.w);
  assert.ok(landed.length > 1 && landed.includes(label.nodeId));
  assert.deepEqual(landed, made.filter((id) => landed.includes(id)));
});

// 2026-12-16 (PROD: agents' edits refused with 409 slate_changed when someone saved after they read).
test("a suggestion made on an older revision is suggested on the slate as it is now when its notes are untouched; a changed or deleted note refuses it by name", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const read = w.slate("demo").revision ?? 0;
  const slateId = w.slate("demo")._id;
  // A person changes the welcome note's words after the agent read the slate.
  const personEdits = (change) => w.saveCore.save({ slateId, actor: person(), source: "autosave", build: (current) => ({ set: { nodes: change(structuredClone(current.nodes)) } }) });
  await personEdits((nodes) => nodes.map((n) => (n.options.id === "welcome" ? { ...n, options: { ...n.options, text: "Welcome, team" } } : n)));
  const suggest = (operations) => w.registry.run(agent, "slates.applyOperations", { shareId: "demo", expectedRevision: read, plan: { message: "Ideas", operations } });
  const out = await suggest([{ kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "Second, sharper" } }]);
  assert.equal(out.status, 202);
  assert.match(out.body.message, /^Suggested on the slate: 1 change.*Applied on top of newer changes: the slate was at revision \d+, not \d+/);
  assert.equal(w.slate("demo").nodes.find((n) => n.options.id === "welcome").options.text, "Welcome, team");
  await assert.rejects(suggest([{ kind: "update_nodes", target: { ids: ["welcome"] }, changes: { text: "Hello" } }]), (error) => {
    assert.equal(error.status, 409);
    assert.equal(error.code, "slate_changed");
    assert.deepEqual(error.details.notes, ["welcome"]);
    assert.match(error.message, /someone else changed note "Welcome, team" \(welcome\).*get_slate/);
    return true;
  });
  await personEdits((nodes) => nodes.filter((n) => n.options.id !== "second"));
  await assert.rejects(suggest([{ kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "Again" } }]), (error) => {
    assert.equal(error.code, "slate_changed");
    assert.deepEqual(error.details.notes, ["second"]);
    assert.match(error.message, /deleted note second/);
    return true;
  });
});

test("Keep never replaces words a person wrote in the note since the agent read it: it says so, and theirs stay", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const write = (id, options) => w.saveCore.save({ slateId: w.slate("demo")._id, actor: person(), source: "autosave", build: (now) => ({ set: { nodes: structuredClone(now.nodes).map((n) => (n.options.id === id ? { ...n, options: { ...n.options, ...options } } : n)) } }) });
  const note = (id) => w.slate("demo").nodes.find((n) => n.options.id === id).options;
  const reword = (id, text, more) => ({ kind: "update_nodes", target: { ids: [id] }, changes: { text, ...more } });
  const made = await edit(w, agent, [reword("welcome", "The agent's words", { backgroundColor: "#ffcc00" }), reword("second", "The agent's second"), add("New")]);
  const { backgroundColor } = note("welcome");
  await write("welcome", { text: "First send five to ourselves" });
  // (a move is no word: it holds nothing)
  await write("second", { xPos: 777 });
  const all = await keepAll(w, person(), made.body.suggestion.agentId);
  assert.deepEqual(all.refused.map(({ reason }) => reason), ["Someone changed the words in a note since, so they stay."]);
  assert.deepEqual([note("welcome").text, note("welcome").backgroundColor], ["First send five to ourselves", backgroundColor]);
  assert.equal(note("second").text, "The agent's second");
  assert.equal(all.kept.length, 2);
  // What a person kept of an agent's is no word of theirs: its next suggestion for the note, made before that Keep, still lands.
  const one = await edit(w, agent, [reword("second", "Sharper")]);
  const two = await edit(w, agent, [reword("second", "Sharper still")]);
  for (const { body } of [one, two]) assert.equal((await decide(w, person(), { decision: "keep", actionId: body.suggestion.actionId })).body.refused.length, 0);
  assert.equal(note("second").text, "Sharper still");
  // The person wrote the very words the agent suggests: nothing of theirs goes.
  const three = await edit(w, agent, [reword("welcome", "Send five first", { backgroundColor: "#ffcc00" })]);
  await write("welcome", { text: "Send five first" });
  assert.equal((await decide(w, person(), { decision: "keep", actionId: three.body.suggestion.actionId })).body.refused.length, 0);
  assert.equal(note("welcome").backgroundColor, "#ffcc00");
  // A note it would take away stays with such words as well; only moved, it goes.
  const four = await edit(w, agent, [{ kind: "delete_nodes", target: { ids: ["welcome", "second"] } }]);
  await write("welcome", { text: "Keep this one" });
  await write("second", { xPos: 111 });
  const gone = await decide(w, person(), { decision: "keep", actionId: four.body.suggestion.actionId });
  assert.deepEqual(gone.body.refused.map(({ reason }) => reason), ["Someone changed the words in a note since, so it stays."]);
  assert.deepEqual([ids(w).includes("welcome"), ids(w).includes("second")], [true, false]);
});

const MOVED = "Someone moved a note since, so it stays where it is.", COLORED = "Someone changed the colors of a note since, so they stay.";
/** A person's own change on the canvas: the note's stored options, saved as their page saves them. */
const byAda = (w, id, options) => w.saveCore.save({ slateId: w.slate("demo")._id, actor: person(), source: "autosave", build: (now) => ({ set: { nodes: structuredClone(now.nodes).map((n) => (n.options.id === id ? { ...n, options: { ...n.options, ...options } } : n)) } }) });
const change = (id, changes) => ({ kind: "update_nodes", target: { ids: [id] }, changes });

test("Keep never puts a note back where the agent wanted it, or in its color, once a person has moved or colored it since: it says so, and theirs stays", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const note = (id) => w.slate("demo").nodes.find((n) => n.options.id === id).options;
  const keep = async (made) => (await decide(w, person(), { decision: "keep", actionId: made.body.suggestion.actionId })).body;
  // one of two moved by a teammate: that one stays, the other lands
  const two = await edit(w, agent, [change("welcome", { x: 900, y: 40 }), change("second", { x: 900, y: 240 })]);
  await byAda(w, "welcome", { xPos: 333, yPos: 44 });
  const moved = await keep(two);
  assert.deepEqual(moved.refused.map(({ reason }) => reason), [MOVED]);
  assert.deepEqual([note("welcome").xPos, note("welcome").yPos, note("second").xPos, note("second").yPos], [333, 44, 900, 240]);
  // each of the colors a person gives a note
  for (const [key, stored] of [["backgroundColor", { backgroundColor: "#00aa55" }], ["borderColor", { borderColor: "#00aa55" }], ["foregroundColor", { foregroundColor: "#00aa55", fontColor: "#00aa55" }]]) {
    const made = await edit(w, agent, [change("welcome", { [key]: "#b3261e" })]);
    await byAda(w, "welcome", stored);
    assert.deepEqual((await keep(made)).refused.map(({ reason }) => reason), [COLORED], key);
    assert.equal(note("welcome")[key], "#00aa55");
  }
  const gradient = { type: "linear", angle: 0, stops: [{ offset: 0, color: "#ffffff" }, { offset: 1, color: "#00aa55" }] };
  const faded = await edit(w, agent, [change("second", { fillGradient: gradient })]);
  await byAda(w, "second", { fillGradient: { ...gradient, angle: 90 } });
  assert.deepEqual((await keep(faded)).refused.map(({ reason }) => reason), [COLORED]);
  assert.equal(note("second").fillGradient.angle, 90);
});

test("a place is one thing: moved by hand along the other axis than the agent's, a note stays and it is said, and the agent's version is its whole place", async (t) => {
  for (const [by, hand] of [[{ x: 8900 }, { yPos: 7880 }], [{ y: 8900 }, { xPos: 7880 }]]) {
    const w = world();
    t.after(() => w.close());
    const agent = await w.principalFor(["slates:read", "slates:write"]);
    await byAda(w, "second", { xPos: 8000, yPos: 8000 });
    const at = () => { const { xPos, yPos } = w.slate("demo").nodes.find((n) => n.options.id === "second").options; return [xPos, yPos]; };
    const made = await edit(w, agent, [change("second", by)]);
    await byAda(w, "second", hand);
    const stood = at(), all = () => w.rows.find({}).toArray();
    const sent = pageActions(await all(), { canEdit: true, slate: w.slate("demo"), all: await all() });
    assert.equal(planKeep(w.slate("demo").nodes, sent, pendingOf(sent)).refused[0]?.why, MOVED, "3D plans the same");
    const { refused } = (await decide(w, person(), { decision: "keep", actionId: made.body.suggestion.actionId })).body;
    assert.deepEqual([refused.map(({ reason }) => reason), at()], [[MOVED], stood], JSON.stringify(by));
    const whole = [{ nodeId: "second", changes: { x: 8000, y: 8000, ...by } }];
    assert.deepEqual(wordsLeftOut(sent, refused), whole, "as the page still had it");
    assert.deepEqual(wordsLeftOut(pageActions(await all(), { canEdit: true, slate: w.slate("demo"), all: await all() })), whole, "as it is sent once decided");
  }
});

test("two moves of one agent, each along one axis, both land, one after the other", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const [one, two] = [await edit(w, agent, [change("second", { x: 8900 })]), await edit(w, agent, [change("second", { y: 7700 })])];
  for (const made of [one, two]) assert.deepEqual((await decide(w, person(), { decision: "keep", actionId: made.body.suggestion.actionId })).body.refused, []);
  const { xPos, yPos } = w.slate("demo").nodes.find((n) => n.options.id === "second").options;
  assert.deepEqual([xPos, yPos], [8900, 7700]);
});

test("what a person changed holds back only the same thing: other changes, the agent's own earlier ones and the very same change still land", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const note = (id) => w.slate("demo").nodes.find((n) => n.options.id === id).options;
  const keep = async (made) => (await decide(w, person(), { decision: "keep", actionId: made.body.suggestion.actionId })).body.refused.map(({ reason }) => reason);
  // colored by the agent, moved by a person; and the other way round
  const color = await edit(w, agent, [change("welcome", { backgroundColor: "#ffcc00" })]);
  await byAda(w, "welcome", { xPos: 210 });
  assert.deepEqual([await keep(color), note("welcome").backgroundColor, note("welcome").xPos], [[], "#ffcc00", 210]);
  const move = await edit(w, agent, [change("welcome", { x: 500 })]);
  await byAda(w, "welcome", { backgroundColor: "#00aa55" });
  assert.deepEqual([await keep(move), note("welcome").backgroundColor, note("welcome").xPos], [[], "#00aa55", 500]);
  // a second layout, made before the first was kept
  const [one, other] = [await edit(w, agent, [change("second", { x: 600, backgroundColor: "#ffcc00" })]), await edit(w, agent, [change("second", { x: 800, backgroundColor: "#ffee99" })])];
  assert.deepEqual([await keep(one), await keep(other), note("second").xPos, note("second").backgroundColor], [[], [], 800, "#ffee99"]);
  // the same place and color by hand, written another way; less than a point is no move
  const same = await edit(w, agent, [change("second", { x: 100, borderColor: "#aabbcc", backgroundColor: "#ff0000" })]);
  await byAda(w, "second", { xPos: 100.4, borderColor: "#ABC", backgroundColor: "#FFEE99" });
  assert.deepEqual([await keep(same), note("second").xPos, note("second").borderColor, note("second").backgroundColor], [[], 100, "#aabbcc", "#ff0000"]);
  // the note is taken away though somebody moved it: only words hold that back
  const away = await edit(w, agent, [{ kind: "delete_nodes", target: { ids: ["second"] } }]);
  await byAda(w, "second", { xPos: 5 });
  assert.deepEqual([await keep(away), ids(w).includes("second")], [[], false]);
});

test("a page an agent moved, once kept, holds back none of its other changes to what stands on it; a page a person moved does", async (t) => {
  for (const whose of ["agent", "person"]) {
    const w = world();
    t.after(() => w.close());
    const agent = await w.principalFor(["slates:read", "slates:write"]);
    const on = (id, extra) => { const made = structuredClone(w.slate("demo").nodes[1]); return { options: { ...made.options, id, name: id, ...extra }, relationships: { associations: [] } }; };
    w.slate("demo").nodes.push(on("page", { text: "", xPos: 4000, yPos: 4000, width: 800, height: 800, page: { v: 1, preset: "custom", w: 800, h: 800, unit: "px", name: "P" } }), on("words", { text: "On it", xPos: 4100, yPos: 4100, pageId: "page" }));
    const inner = await edit(w, agent, [change("words", { x: 4300 })]);
    if (whose === "agent") {
      const page = await edit(w, agent, [change("page", { x: 5000 })]);
      assert.equal((await decide(w, person(), { decision: "keep", actionId: page.body.suggestion.actionId })).body.refused.length, 0);
      assert.equal(w.slate("demo").nodes.find((n) => n.options.id === "words").options.xPos, 5100, "it went along");
    } else {
      await byAda(w, "page", { xPos: 5000 });
      await byAda(w, "words", { xPos: 5100 });
    }
    const { body } = await decide(w, person(), { decision: "keep", actionId: inner.body.suggestion.actionId });
    assert.deepEqual(body.refused.map(({ reason }) => reason), whose === "agent" ? [] : [MOVED], whose);
  }
});

test("a page that stays where it is keeps the notes the agent moved with it: none lands beside its page", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const on = (id, extra) => { const made = structuredClone(w.slate("demo").nodes[1]); return { options: { ...made.options, id, name: id, ...extra }, relationships: { associations: [] } }; };
  const page = { v: 1, preset: "custom", w: 800, h: 800, unit: "px", name: "P" };
  w.slate("demo").nodes.push(on("words", { text: "On it", xPos: 4100, yPos: 4100, pageId: "page" }), on("page", { text: "", xPos: 4000, yPos: 4000, width: 800, height: 800, page }), on("free", { text: "Beside it", xPos: 100, yPos: 4100 }));
  const at = () => ["page", "words", "free"].map((id) => w.slate("demo").nodes.find((n) => n.options.id === id).options.xPos);
  const plan = [change("page", { x: 5000, backgroundColor: "#ffcc00" }), change("words", { x: 5200 }), change("free", { x: 900 })];
  const made = await edit(w, agent, plan);
  await byAda(w, "page", { backgroundColor: "#00aa55" });
  const { body } = await decide(w, person(), { decision: "keep", actionId: made.body.suggestion.actionId });
  assert.deepEqual(body.refused.map(({ reason }) => reason), [COLORED, COLORED]);
  assert.deepEqual(at(), [4000, 4100, 900], "the page and its note stand as they stood; what is on no page lands");
  // another answer's color for the note alone is no move: it lands though the page stays
  const tint = await edit(w, await w.principalFor(["slates:read", "slates:write"]), [change("words", { borderColor: "#123456" })]);
  assert.equal((await decide(w, person(), { decision: "keep", actionId: tint.body.suggestion.actionId })).body.refused.length, 0);
  assert.equal(w.slate("demo").nodes.find((n) => n.options.id === "words").options.borderColor, "#123456");
  // nobody changed the page: it goes with its note
  const whole = await edit(w, agent, plan);
  assert.equal((await decide(w, person(), { decision: "keep", actionId: whole.body.suggestion.actionId })).body.refused.length, 0);
  assert.deepEqual(at(), [5000, 5200, 900]);
});

test("a plain color and a gradient are one thing: an agent's gradient never covers a color a person chose since, nor its color a person's gradient", async (t) => {
  const gradient = { type: "linear", angle: 0, stops: [{ offset: 0, color: "#ffffff" }, { offset: 1, color: "#00aa55" }] };
  for (const [what, agents, persons, refused] of [
    ["gradient over a newer color", { fillGradient: gradient }, { backgroundColor: "#00aa55" }, [COLORED]],
    ["color over a newer gradient", { backgroundColor: "#ffcc00" }, { fillGradient: gradient }, [COLORED]],
    ["gradient, and the border by hand", { fillGradient: gradient }, { borderColor: "#00aa55" }, []],
    ["gradient, nothing by hand", { fillGradient: gradient }, {}, []],
  ]) {
    const w = world();
    t.after(() => w.close());
    const agent = await w.principalFor(["slates:read", "slates:write"]);
    const made = await edit(w, agent, [change("second", agents)]);
    await byAda(w, "second", persons);
    const { body } = await decide(w, person(), { decision: "keep", actionId: made.body.suggestion.actionId });
    assert.deepEqual(body.refused.map(({ reason }) => reason), refused, what);
  }
  // another agent's plain color, kept: a gradient made before it still lands
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const [plain, faded] = [await edit(w, agent, [change("second", { backgroundColor: "#ffcc00" })]), await edit(w, await w.principalFor(["slates:read", "slates:write"]), [change("second", { fillGradient: gradient })])];
  for (const made of [plain, faded]) assert.deepEqual((await decide(w, person(), { decision: "keep", actionId: made.body.suggestion.actionId })).body.refused, []);
});

test("a Keep while the slate is changed at the same moment says so in a person's words", async (t) => {
  const w = world();
  t.after(() => w.close());
  const made = await edit(w, await w.principalFor(["slates:read", "slates:write"]), [change("second", { text: "Sharper" })]);
  const save = w.saveCore.save;
  w.saveCore.save = async (...input) => { w.saveCore.save = save; await byAda(w, "second", { text: "By Ada" }); return save(...input); };
  await assert.rejects(decide(w, person(), { decision: "keep", actionId: made.body.suggestion.actionId }), (error) => {
    assert.deepEqual([error.status, error.code, error.message], [409, "slate_changed", "Somebody changed the slate at the same moment. Nothing is lost: press again."]);
    return true;
  });
  const { body } = await decide(w, person(), { decision: "keep", actionId: made.body.suggestion.actionId });
  assert.deepEqual([body.kept.length, body.refused.map(({ reason }) => reason)], [0, ["Someone changed the words in a note since, so they stay."]], "pressed again, it says what stayed");
});

test("two pages keep the same change at the same moment: it is saved once, and neither reads words meant for tools; what only one of them picked is said to be there still", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const { body } = await edit(w, agent, [add("Send the letter"), add("Call the bank")]), { actionId, items } = body.suggestion;
  const both = await Promise.all([person(), person()].map((who) => decide(w, who, { decision: "keep", actionId })));
  assert.deepEqual(both.map(({ body: out }) => [out.kept.length, out.refused.length]).sort(), [[0, 0], [2, 0]]);
  assert.deepEqual(["Send the letter", "Call the bank"].map((text) => w.slate("demo").nodes.filter((n) => n.options.text === text).length), [1, 1]);
  assert.deepEqual((await list(w)).actions.flatMap(({ items: all }) => all.map(({ state }) => state)), ["kept", "kept"]);
  // one of them keeps only one note of the next change
  const next = (await edit(w, agent, [add("Third"), add("Fourth")])).body.suggestion;
  const [one, all] = await Promise.allSettled([decide(w, person(), { decision: "keep", actionId: next.actionId, itemIds: [next.items[0].id] }), decide(w, person(), { decision: "keep", actionId: next.actionId })]);
  assert.equal(one.value.body.kept.length, 1);
  assert.deepEqual([all.reason.status, all.reason.code, all.reason.message], [409, "slate_changed", "Somebody decided about some of this at the same moment. Look at what still waits, and press again."]);
  assert.deepEqual((await list(w)).actions.find(({ actionId: id }) => id === next.actionId).items.map(({ state }) => state), ["kept", "pending"]);
  // a save that fails for a reason of its own says that reason
  const save = w.saveCore.save;
  w.saveCore.save = async () => { throw Object.assign(new Error("The slate is locked."), { status: 409, code: "slate_locked" }); };
  await assert.rejects(decide(w, person(), { decision: "keep", actionId: next.actionId }), /The slate is locked/);
  w.saveCore.save = save;
  assert.equal(items.length, 2);
});

test("what an agent changes in its waiting note while a Keep of it is saved isn't lost: it waits as a change to the note now kept; decided before it is written, the agent is told to read again", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const made = await edit(w, agent, [add("First words"), add("Beside")]);
  const { nodeId } = made.body.suggestion.items[0], { actionId } = made.body.suggestion;
  const here = () => w.slate("demo").nodes.find((n) => n.options.id === nodeId)?.options.text;
  // while the slate is being saved
  const save = w.saveCore.save;
  let during = null;
  w.saveCore.save = async (...input) => {
    if (!during) { during = true; during = await edit(w, agent, [change(nodeId, { text: "Better words" })]); }
    return save(...input);
  };
  const kept = await decide(w, person(), { decision: "keep", actionId });
  w.saveCore.save = save;
  assert.equal(during.body.outcome, "suggested");
  assert.deepEqual([kept.body.refused, kept.body.kept.length, here()], [[], 2, "First words"], "what was seen is what is saved");
  const waiting = (await list(w)).actions.flatMap(({ items }) => items).filter(({ state }) => state === "pending");
  assert.deepEqual(waiting.map(({ kind, nodeId: id, changes, previous }) => [kind, id, changes, previous]), [["update", nodeId, { text: "Better words" }, { text: "First words" }]]);
  assert.deepEqual((await decide(w, person(), { decision: "keep", actionId })).body.refused, []);
  assert.equal(here(), "Better words");
  // the other way round: the Keep is done between the agent's reading and its writing
  const next = await edit(w, agent, [add("Third")]), third = next.body.suggestion.items[0].nodeId;
  const update = w.rows.updateOne.bind(w.rows);
  let first = true;
  w.rows.updateOne = async (...input) => {
    if (first) { first = false; await decide(w, person(), { decision: "keep", actionId: next.body.suggestion.actionId }); }
    return update(...input);
  };
  await assert.rejects(edit(w, agent, [change(third, { text: "Third, better" })]), { status: 409, code: "slate_changed" });
  w.rows.updateOne = update;
  assert.deepEqual((await list(w)).actions.flatMap(({ items }) => items).filter(({ state }) => state === "pending"), [], "and the note isn't shown as waiting once more");
  assert.equal((await edit(w, agent, [change(third, { text: "Third, better" })])).body.outcome, "suggested");
});

test("a page of a design the agent would take away stays, with all that is on it, once somebody has written on it", async (t) => {
  for (const wrote of [true, false]) {
    const w = world();
    t.after(() => w.close());
    const agent = await w.principalFor(["slates:read", "slates:write"]);
    const on = (id, extra) => { const made = structuredClone(w.slate("demo").nodes[1]); return { options: { ...made.options, id, name: id, ...extra }, relationships: { associations: [] } }; };
    w.slate("demo").nodes.push(on("page", { text: "", xPos: 4000, yPos: 4000, width: 800, height: 800, page: { v: 1, preset: "custom", w: 800, h: 800, unit: "px", name: "P" } }),
      on("words", { text: "On it", xPos: 4100, yPos: 4100, pageId: "page" }), on("more", { text: "Also on it", xPos: 4100, yPos: 4400, pageId: "page" }));
    const made = await edit(w, agent, [{ kind: "delete_nodes", target: { ids: ["page", "words", "more", "second"] } }]);
    await w.saveCore.save({ slateId: w.slate("demo")._id, actor: person(), source: "autosave", build: (now) => ({ set: { nodes: structuredClone(now.nodes).map((n) => (n.options.id === "words" ? { ...n, options: { ...n.options, ...(wrote ? { text: "An hour of my writing" } : { xPos: 4150 }) } } : n)) } }) });
    const { body } = await decide(w, person(), { decision: "keep", actionId: made.body.suggestion.actionId });
    assert.deepEqual(body.refused.map(({ reason }) => reason), wrote ? Array(3).fill("Someone changed words on this page since, so the page stays.") : []);
    assert.deepEqual(["page", "words", "more", "second"].map((id) => ids(w).includes(id)), wrote ? [true, true, true, false] : [false, false, false, false]);
  }
});

// A line an agent changes waits as the line as it was, taken away, and the line as it becomes, under the same id. Kept
// apart they lost the line: the new one was refused as already there, and the old one went.
const linesHere = (w) => w.slate("demo").nodes.flatMap((node) => (node.relationships?.associations ?? []).filter((line) => /^l\d/.test(line.id)).map((line) => [line.id, line.lineColor, line.label ?? ""]));
// (a person's own change, through the same save)
const byHand = (w, operations) => applyToCanvas(person(), { plan: { message: "Mine", operations }, expectedRevision: w.slate("demo").revision ?? 0 }, { deps: w.deps, mode: "save", now: () => 9000, resource: w.slate("demo") });
async function withLines(t, n = 1) {
  const w = world();
  t.after(() => w.close());
  const names = Array.from({ length: n }, (_, i) => `l${i}`);
  if (n > 1) await byHand(w, names.slice(1).map((id) => add(id, { ids: [`n-${id}`] })));
  await byHand(w, [...names.map((id, i) => ({ kind: "connect_nodes", from: { ids: ["second"] }, to: { ids: [i ? `n-${id}` : "welcome"] }, ids: [id], style: { lineColor: "#64748b", label: "1 issue" } }))]);
  return { w, names, agent: await w.principalFor(["slates:read", "slates:write"]), recolor: (ids, lineColor = "#b3261e") => ({ kind: "update_connections", connectionIds: ids, changes: { lineColor } }) };
}

test("a line an agent changes is kept as it changed, and Undo gives it back as it was", async (t) => {
  const { w, agent, recolor } = await withLines(t);
  const { body } = await edit(w, agent, [recolor(["l0"])]);
  assert.match(body.message, /^Suggested on the slate: 1 line changed/);
  const { body: kept } = await decide(w, person(), { decision: "keep", actionId: body.suggestion.actionId });
  assert.deepEqual([kept.refused, linesHere(w)], [[], [["l0", "#b3261e", "1 issue"]]]);
  await decide(w, person(), { decision: "undo", actionId: body.suggestion.actionId });
  assert.deepEqual(linesHere(w), [["l0", "#64748b", "1 issue"]]);
});

test("either half of a changed line keeps or discards both", async (t) => {
  for (const kind of ["link", "unlink"]) {
    const { w, agent, recolor } = await withLines(t);
    const half = async (color) => { const { suggestion } = (await edit(w, agent, [recolor(["l0"], color)])).body; return { actionId: suggestion.actionId, itemIds: [suggestion.items.find((item) => item.kind === kind).id] }; };
    await decide(w, person(), { decision: "discard", ...(await half("#111111")) });
    assert.deepEqual((await list(w)).actions.flatMap((action) => action.items).filter((item) => item.state === "pending"), [], kind);
    assert.deepEqual(linesHere(w), [["l0", "#64748b", "1 issue"]], kind);
    await decide(w, person(), { decision: "keep", ...(await half("#b3261e")) });
    assert.deepEqual(linesHere(w), [["l0", "#b3261e", "1 issue"]], kind);
  }
});

test("a line somebody took away is not drawn again by a kept change to it, nor by its Undo", async (t) => {
  const { w, agent, recolor } = await withLines(t);
  const cut = () => byHand(w, [{ kind: "disconnect_nodes", connectionIds: ["l0"] }]);
  const first = (await edit(w, agent, [recolor(["l0"])])).body.suggestion;
  await cut();
  const { body } = await decide(w, person(), { decision: "keep", actionId: first.actionId });
  assert.deepEqual([body.kept, body.refused.map((item) => item.reason), linesHere(w)], [[], ["The line is no longer on the slate.", "The line is no longer on the slate."], []]);
  const again = await withLines(t);
  const second = (await edit(again.w, again.agent, [again.recolor(["l0"])])).body.suggestion;
  await decide(again.w, person(), { decision: "keep", actionId: second.actionId });
  await byHand(again.w, [{ kind: "disconnect_nodes", connectionIds: ["l0"] }]);
  await decide(again.w, person(), { decision: "undo", actionId: second.actionId }).catch((error) => assert.equal(error.status, 409));
  assert.deepEqual(linesHere(again.w), []);
});

test("many changed lines at once: every one is there after Keep all, in saves the engine takes", async (t) => {
  const { w, names, agent, recolor } = await withLines(t, 40);
  await edit(w, agent, [recolor(names)]);
  const { suggestion } = { suggestion: (await list(w)).actions.at(-1) };
  const { body } = await decide(w, person(), { decision: "keep", actionId: suggestion.actionId });
  assert.deepEqual([body.refused, linesHere(w).map(([id, color]) => `${id} ${color}`).sort()], [[], names.map((id) => `${id} #b3261e`).sort()]);
});

test("a line an agent changed directly goes back as it was on Undo", async (t) => {
  const { w, agent, recolor } = await withLines(t);
  w.flags.editDirectly = true;
  const first = (await edit(w, agent, [add("so it is known")])).body;
  await w.registry.run(person(), "agents.control", { shareId: "demo", agentId: first.suggestion.agentId, editing: "direct" });
  await edit(w, agent, [recolor(["l0"])]);
  assert.deepEqual(linesHere(w), [["l0", "#b3261e", "1 issue"]]);
  const done = (await list(w)).actions.find((action) => action.items.some((item) => item.kind === "link" && item.state === "applied"));
  await decide(w, person(), { decision: "undo", actionId: done.actionId });
  assert.deepEqual(linesHere(w), [["l0", "#64748b", "1 issue"]]);
});

test("a kept change to a line leaves what somebody else changed on it, and so does its Undo", async (t) => {
  const { w, agent, recolor } = await withLines(t);
  const { suggestion } = (await edit(w, agent, [recolor(["l0"])])).body;
  await byHand(w, [{ kind: "update_connections", connectionIds: ["l0"], changes: { label: "Ada's words" } }]);
  await decide(w, person(), { decision: "keep", actionId: suggestion.actionId });
  assert.deepEqual(linesHere(w), [["l0", "#b3261e", "Ada's words"]]);
  await decide(w, person(), { decision: "undo", actionId: suggestion.actionId });
  assert.deepEqual(linesHere(w), [["l0", "#64748b", "Ada's words"]]);
  // the color itself changed by hand since: the Undo has nothing left to put back, and says why
  const next = (await edit(w, agent, [recolor(["l0"])])).body.suggestion;
  await decide(w, person(), { decision: "keep", actionId: next.actionId });
  await byHand(w, [recolor(["l0"], "#123456")]);
  const { body } = await decide(w, person(), { decision: "undo", actionId: next.actionId });
  assert.deepEqual([body.undone, [...new Set(body.left.map((item) => item.reason))], linesHere(w)], [[], ["Someone changed the line since."], [["l0", "#123456", "Ada's words"]]]);
});

test("a line an agent moves to another note, or gives a dash it had none of, is kept so and goes back on Undo", async (t) => {
  for (const changes of [{ toNote: "n-l1" }, { lineDash: "dashed" }, { fromEnd: "right", lineWidth: 6 }]) {
    const { w, agent } = await withLines(t, 2);
    const read = () => readConnector(w.slate("demo").nodes.flatMap((node) => (node.relationships?.associations ?? []).map((line) => ({ parentId: node.options.id, ...line }))).find((line) => line.id === "l0"));
    const was = read();
    const { suggestion } = (await edit(w, agent, [{ kind: "disconnect_nodes", connectionIds: ["l1"] }, { kind: "update_connections", connectionIds: ["l0"], changes }])).body;
    assert.match(suggestion.summary, /^1 line changed and 1 line removed$/);
    const expected = structuredClone(suggestion.items.find((item) => item.kind === "link").association);
    const { body } = await decide(w, person(), { decision: "keep", actionId: suggestion.actionId });
    assert.deepEqual([body.refused, read()], [[], readConnector(expected)], JSON.stringify(changes));
    await decide(w, person(), { decision: "undo", actionId: suggestion.actionId });
    // (solid is what a line without a dash of its own is drawn with: no edit gives it none back)
    assert.deepEqual([{ ...read(), lineDash: read().lineDash === "solid" ? null : read().lineDash }, linesHere(w).length], [was, 2], JSON.stringify(changes));
  }
});

test("a line drawn in place of another between the same notes is kept, and Undo brings the first one back", async (t) => {
  const { w, agent } = await withLines(t);
  const { suggestion } = (await edit(w, agent, [{ kind: "disconnect_nodes", connectionIds: ["l0"] }, { kind: "connect_nodes", from: { ids: ["second"] }, to: { ids: ["welcome"] }, ids: ["l9"], style: { lineColor: "#b3261e" } }])).body;
  const { body } = await decide(w, person(), { decision: "keep", actionId: suggestion.actionId });
  assert.deepEqual([body.refused, linesHere(w)], [[], [["l9", "#b3261e", ""]]]);
  await decide(w, person(), { decision: "undo", actionId: suggestion.actionId });
  assert.deepEqual(linesHere(w), [["l0", "#64748b", "1 issue"]]);
});

test("two agents change the same line: each kept change lands, and each Undo goes back to what the line was before it", async (t) => {
  const { w, agent, recolor } = await withLines(t);
  const other = await w.principalFor(["slates:read", "slates:write"]);
  const look = () => { const line = w.slate("demo").nodes.flatMap((node) => node.relationships?.associations ?? []).find(({ id }) => id === "l0"); return line && [line.lineColor, line.lineWidth, line.lineType, line.label, line.childId]; };
  const first = (await edit(w, agent, [{ kind: "update_connections", connectionIds: ["l0"], changes: { lineColor: "#b3261e", lineType: "straight" } }])).body.suggestion;
  const second = (await edit(w, other, [{ kind: "update_connections", connectionIds: ["l0"], changes: { lineColor: "#1d4ed8", lineWidth: 6, label: "2 issues" } }])).body.suggestion;
  await decide(w, person(), { decision: "keep", actionId: first.actionId });
  assert.deepEqual(look(), ["#b3261e", 3, "straight", "1 issue", "welcome"]);
  await decide(w, person(), { decision: "keep", actionId: second.actionId });
  assert.deepEqual(look(), ["#1d4ed8", 6, "straight", "2 issues", "welcome"]);
  await decide(w, person(), { decision: "undo", actionId: second.actionId });
  assert.deepEqual(look(), ["#b3261e", 3, "straight", "1 issue", "welcome"]);
  await decide(w, person(), { decision: "undo", actionId: first.actionId });
  assert.deepEqual(look(), ["#64748b", 3, "bezier", "1 issue", "welcome"]);
  // one agent, twice, both kept at once: the later one stands
  await edit(w, agent, [recolor(["l0"], "#111111")]);
  await edit(w, agent, [recolor(["l0"], "#222222")]);
  const { refused } = await keepAll(w, person(), first.agentId);
  assert.deepEqual([refused, look()[0]], [[], "#222222"]);
});

test("a change to a line whose new end is gone lands not at all: the line stays where it was", async (t) => {
  const { w, agent } = await withLines(t, 2);
  await byHand(w, [{ kind: "disconnect_nodes", connectionIds: ["l1"] }]);
  const { suggestion } = (await edit(w, agent, [{ kind: "update_connections", connectionIds: ["l0"], changes: { toNote: "n-l1", lineColor: "#b3261e" } }])).body;
  await byHand(w, [{ kind: "delete_nodes", target: { ids: ["n-l1"] } }]);
  const { body } = await decide(w, person(), { decision: "keep", actionId: suggestion.actionId });
  assert.deepEqual([body.kept, [...new Set(body.refused.map((item) => item.reason))], linesHere(w)], [[], ["A note at one end of the line is no longer on the slate."], [["l0", "#64748b", "1 issue"]]]);
});

test("where the new line can't be drawn (the note it starts from was locked), the line it replaces stays, on Keep and on Undo", async (t) => {
  const lock = (w, locked) => byHand(w, [{ kind: "update_nodes", target: { ids: ["second"] }, changes: { locked } }]);
  const replace = [{ kind: "disconnect_nodes", connectionIds: ["l0"] }, { kind: "connect_nodes", from: { ids: ["second"] }, to: { ids: ["welcome"] }, ids: ["l9"], style: { lineColor: "#b3261e" } }];
  const { w, agent } = await withLines(t);
  const { suggestion } = (await edit(w, agent, replace)).body;
  await lock(w, true);
  const { body } = await decide(w, person(), { decision: "keep", actionId: suggestion.actionId });
  assert.deepEqual([body.kept, [...new Set(body.refused.map((item) => item.reason))], linesHere(w)], [[], ["The note the line starts from is locked. Unlock it first."], [["l0", "#64748b", "1 issue"]]]);
  // kept while it was open, undone after it was locked: a line that needs drawing again is not taken away for it
  for (const operations of [replace]) {
    const again = await withLines(t);
    const { suggestion: kept } = (await edit(again.w, again.agent, operations)).body;
    await decide(again.w, person(), { decision: "keep", actionId: kept.actionId });
    const there = linesHere(again.w);
    await lock(again.w, true);
    const { body: undone } = await decide(again.w, person(), { decision: "undo", actionId: kept.actionId });
    assert.deepEqual([undone.undone, [...new Set(undone.left.map((item) => item.reason))], linesHere(again.w)], [[], ["The note the line starts from is locked. Unlock it first."], there]);
    await lock(again.w, false);
    await decide(again.w, person(), { decision: "undo", actionId: kept.actionId });
    assert.deepEqual(linesHere(again.w), [["l0", "#64748b", "1 issue"]]);
  }
});

// An agent puts a note between two: the line there goes to the new note, and a new line goes on from it.
const between = [add("Between", { ids: ["n-mid"] }), { kind: "update_connections", connectionIds: ["l0"], changes: { toNote: "n-mid" } }, { kind: "connect_nodes", from: { ids: ["n-mid"] }, to: { ids: ["welcome"] }, ids: ["l9"] }];
const joinedHere = (w) => w.slate("demo").nodes.flatMap((node) => (node.relationships?.associations ?? []).filter(({ id }) => /^l\d/.test(id)).map((line) => `${line.id} ${line.parentId} > ${line.childId}`)).sort();
const waitingHere = async (w) => (await list(w)).actions.flatMap((action) => action.items).filter((item) => item.state === "pending").length;

test("a note put between two, decided on its own first: kept, both lines come with it; discarded or taken back, the old line stays", async (t) => {
  const start = async () => {
    const { w, agent } = await withLines(t);
    const { suggestion } = (await edit(w, agent, between)).body;
    return { w, agent, actionId: suggestion.actionId, note: [suggestion.items.find((item) => item.kind === "add").id] };
  };
  // whatever still waits afterwards is kept too, as Keep all would
  const rest = async (w, actionId) => { if (await waitingHere(w)) await decide(w, person(), { decision: "keep", actionId }); };
  const kept = await start();
  await decide(kept.w, person(), { decision: "keep", actionId: kept.actionId, itemIds: kept.note });
  await rest(kept.w, kept.actionId);
  assert.deepEqual(joinedHere(kept.w), ["l0 second > n-mid", "l9 n-mid > welcome"]);
  const dropped = await start();
  await decide(dropped.w, person(), { decision: "discard", actionId: dropped.actionId, itemIds: dropped.note });
  assert.equal(await waitingHere(dropped.w), 0, "nothing of the change is left waiting");
  await rest(dropped.w, dropped.actionId);
  assert.deepEqual(joinedHere(dropped.w), ["l0 second > welcome"]);
  const back = await start();
  await edit(back.w, back.agent, [{ kind: "delete_nodes", target: { ids: ["n-mid"] } }]);
  assert.equal(await waitingHere(back.w), 0, "the agent took its note back, and the change with it");
  await rest(back.w, back.actionId);
  assert.deepEqual(joinedHere(back.w), ["l0 second > welcome"]);
});

test("half of a changed line that was left waiting by an earlier version never takes the line away", async (t) => {
  const { w, agent, recolor } = await withLines(t);
  const { suggestion } = (await edit(w, agent, [recolor(["l0"])])).body;
  for (const state of ["refused", "discarded"]) {
    const action = { ...suggestion, items: suggestion.items.map((item) => (item.kind === "link" ? { ...item, state } : item)) };
    const plan = planKeep(w.slate("demo").nodes, [action], pendingOf([action]));
    assert.deepEqual([plan.landing, plan.batches, plan.refused.map(({ why }) => why)], [[], [], ["The change to this line was not kept, so the line stays."]]);
  }
});

test("an Undo of a line's new dash, label or arrow keeps its pinned ends and all else it holds, on locked notes too", async (t) => {
  for (const locked of [false, true]) for (const changes of [{ lineDash: "dashed" }, { labelPosition: 0.2, labelFontSize: 20 }, { showParentArrow: true, lineOpacity: 0.4 }]) {
    const { w, agent } = await withLines(t);
    await byHand(w, [{ kind: "update_connections", connectionIds: ["l0"], changes: { fromEnd: "right", toEnd: "left" } }]);
    const line = () => w.slate("demo").nodes.flatMap((node) => node.relationships?.associations ?? []).find(({ id }) => id === "l0");
    Object.assign(line(), { labelOffset: { x: 4, y: 9 } });
    const was = structuredClone(line());
    const { suggestion } = (await edit(w, agent, [{ kind: "update_connections", connectionIds: ["l0"], changes }])).body;
    await decide(w, person(), { decision: "keep", actionId: suggestion.actionId });
    if (locked) await byHand(w, [{ kind: "update_nodes", target: { ids: ["second", "welcome"] }, changes: { locked: true } }]);
    const { body } = await decide(w, person(), { decision: "undo", actionId: suggestion.actionId });
    const drawn = { lineDash: "solid", labelPosition: 0.5, labelFontSize: 13, showParentArrow: false, lineOpacity: 1 };
    assert.deepEqual([body.left, line()], [[], { ...was, ...Object.fromEntries(Object.keys(changes).map((key) => [key, drawn[key]])) }], JSON.stringify({ locked, changes }));
  }
});

test("an Undo of a moved line whose old end is gone since: the line stays as it is, and the rest of the answer is undone", async (t) => {
  const { w, agent } = await withLines(t, 2);
  await byHand(w, [{ kind: "disconnect_nodes", connectionIds: ["l1"] }]);
  const words = () => w.slate("demo").nodes.find((node) => node.options.id === "second").options.text;
  const was = words();
  const { suggestion } = (await edit(w, agent, [{ kind: "update_connections", connectionIds: ["l0"], changes: { toNote: "n-l1" } }, { kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "Sharper" } }])).body;
  await decide(w, person(), { decision: "keep", actionId: suggestion.actionId });
  assert.deepEqual([joinedHere(w), words()], [["l0 second > n-l1"], "Sharper"]);
  await byHand(w, [{ kind: "delete_nodes", target: { ids: ["welcome"] } }]);
  const { body } = await decide(w, person(), { decision: "undo", actionId: suggestion.actionId });
  assert.deepEqual([joinedHere(w), words(), [...new Set(body.left.map((item) => item.reason))]], [["l0 second > n-l1"], was, ["The note the line went to before is no longer on the slate."]]);
});

test("a person's change to a line before Keep is what Undo goes back to, and a line drawn again under its id leaves their words", async (t) => {
  const { w, agent, recolor } = await withLines(t);
  const first = (await edit(w, agent, [recolor(["l0"])])).body.suggestion;
  await byHand(w, [recolor(["l0"], "#15803d")]);
  await decide(w, person(), { decision: "keep", actionId: first.actionId });
  assert.deepEqual(linesHere(w), [["l0", "#b3261e", "1 issue"]]);
  await decide(w, person(), { decision: "undo", actionId: first.actionId });
  assert.deepEqual(linesHere(w), [["l0", "#15803d", "1 issue"]]);
  // taken off and drawn again by the agent, without its color: a person's words since stay
  const again = (await edit(w, agent, [{ kind: "disconnect_nodes", connectionIds: ["l0"] }, { kind: "connect_nodes", from: { ids: ["second"] }, to: { ids: ["welcome"] }, ids: ["l0"], style: { label: "1 issue", lineWidth: 6 } }])).body.suggestion;
  await byHand(w, [{ kind: "update_connections", connectionIds: ["l0"], changes: { label: "Ada's words" } }]);
  await decide(w, person(), { decision: "keep", actionId: again.actionId });
  assert.deepEqual(linesHere(w).map(([id, , label]) => [id, label]), [["l0", "Ada's words"]]);
});

test("a changed line whose new end somebody deleted, with another item of the answer kept first: the line stays", async (t) => {
  const { w, agent } = await withLines(t, 2);
  await byHand(w, [{ kind: "disconnect_nodes", connectionIds: ["l1"] }]);
  const { suggestion } = (await edit(w, agent, [{ kind: "update_connections", connectionIds: ["l0"], changes: { toNote: "n-l1" } }, { kind: "update_nodes", target: { ids: ["second"] }, changes: { text: "Sharper" } }])).body;
  await byHand(w, [{ kind: "delete_nodes", target: { ids: ["n-l1"] } }]);
  await decide(w, person(), { decision: "keep", actionId: suggestion.actionId, itemIds: [suggestion.items.find((item) => item.kind === "update").id] });
  assert.equal(await waitingHere(w), 0, "nothing of the change is left waiting");
  assert.deepEqual(joinedHere(w), ["l0 second > welcome"]);
});

test("an Undo says so where a removed line can't come back, since another joins its two notes now", async (t) => {
  const { w, agent } = await withLines(t, 2);
  const { suggestion } = (await edit(w, agent, [{ kind: "disconnect_nodes", connectionIds: ["l1"] }, { kind: "update_connections", connectionIds: ["l0"], changes: { toNote: "n-l1" } }])).body;
  await decide(w, person(), { decision: "keep", actionId: suggestion.actionId });
  await byHand(w, [{ kind: "delete_nodes", target: { ids: ["welcome"] } }]); // the moved line can't go back, so it stays in the way
  const { body } = await decide(w, person(), { decision: "undo", actionId: suggestion.actionId });
  assert.deepEqual([body.undone, joinedHere(w)], [[], ["l0 second > n-l1"]]);
  assert.ok(body.left.some((item) => item.reason === "Another line joins these two notes now."));
});

test("a line that an earlier version's Keep took away comes back with Undo", async (t) => {
  const { w, agent, recolor } = await withLines(t);
  const { suggestion } = (await edit(w, agent, [recolor(["l0"])])).body;
  // as that Keep stored it: the line as it was taken away and kept, the one as it becomes refused
  const was = suggestion.items.find((item) => item.kind === "unlink").association;
  await w.rows.updateOne({ _id: suggestion.actionId }, { $set: { items: (await w.rows.findOne({ _id: suggestion.actionId })).items.map((item) => (item.kind === "link" ? { ...item, state: "refused", reason: "The line is already on the slate." } : { ...item, state: "kept", undo: lineOps(was) })) } });
  await byHand(w, [{ kind: "disconnect_nodes", connectionIds: ["l0"] }]);
  assert.deepEqual(linesHere(w), []);
  await decide(w, person(), { decision: "undo", actionId: suggestion.actionId });
  assert.deepEqual(linesHere(w), [["l0", "#64748b", "1 issue"]]);
});

// A board's cards go by the board's own rules (workshop_edits), not by Keep: an agent's move is saved at once, whole or
// not at all, and undone by its receipt. What the same agent draws beside the board waits as ever.
const { createInterviewWorkshop } = appRequire("slateboxjs/workshops/model");
const NOW_NEXT_LATER = () => ({
  version: 1, title: "Launch week",
  lanes: [{ id: "now", label: "Now", capacity: 2 }, { id: "next", label: "Next" }, { id: "later", label: "Later" }],
  cards: [{ id: "a", label: "Alpha", laneId: "now" }, { id: "b", label: "Beta", laneId: "now" }, { id: "c", label: "Gamma", laneId: "next" }],
});
async function withBoard(t, workshop = NOW_NEXT_LATER()) {
  const set = await withLines(t);
  const { w } = set;
  w.slate("demo").creative = { revision: 1, model: { version: 1, kind: "workshop", workshop } };
  let key = 0;
  const board = () => w.slate("demo").creative;
  const onBoard = (who, operation, revision = board().revision) =>
    w.registry.run(who, "slates.applyOperations", { shareId: "demo", plan: { message: "Move cards", operations: [{ ...operation, expectedRevision: revision }] } }, { idempotencyKey: `board-key-${++key}` });
  return { ...set, onBoard, board, edits: (who, list, revision) => onBoard(who, { kind: "workshop_edits", edits: list }, revision),
    // a person's own edit: the same board core, behind the canvas's own call
    byPerson: (list, revision = board().revision) => w.deps.applyWorkshopOperations({ slate: w.slate("demo"), token: { _id: "canvas", userId: "owner" }, plan: { message: "Mine", operations: [{ kind: "workshop_edits", edits: list, expectedRevision: revision }] }, key: `person-key-${++key}` }),
    cards: () => Object.fromEntries(board().model.workshop.cards.map((card) => [card.id, card.laneId])) };
}
const START = { a: "now", b: "now", c: "next" };
const refusedWith = (code) => (error) => { assert.deepEqual([error.status, error.code], [409, code], error.message); return true; };

test("an agent's move of a board's card is saved at once and undone by its receipt; its line beside the board waits for Keep", async (t) => {
  for (const decision of ["keep one", "keep all", "discard"]) {
    const { w, agent, recolor, edits, onBoard, cards } = await withBoard(t);
    const { suggestion, outcome } = (await edit(w, agent, [recolor(["l0"]), add("Beside", { ids: ["n-beside"] })])).body;
    assert.equal(outcome, "suggested", "control: this agent's canvas edits do wait");
    const { body } = await edits(agent, [{ kind: "move_card", card: { id: "c" }, lane: "Later" }]);
    assert.deepEqual([cards(), body.outcome, body.suggestion, await waitingHere(w)], [{ ...START, c: "later" }, undefined, undefined, 3], decision);
    const itemIds = decision === "keep one" ? [suggestion.items.find((item) => item.kind === "link").id] : undefined;
    await decide(w, person(), { decision: decision.split(" ")[0], actionId: suggestion.actionId, ...(itemIds && { itemIds }) });
    const color = decision === "discard" ? "#64748b" : "#b3261e";
    assert.deepEqual([cards(), linesHere(w)], [{ ...START, c: "later" }, [["l0", color, "1 issue"]]], decision);
    if (decision !== "discard") await decide(w, person(), { decision: "undo", actionId: suggestion.actionId });
    assert.deepEqual([cards(), linesHere(w)], [{ ...START, c: "later" }, [["l0", "#64748b", "1 issue"]]], decision);
    await onBoard(agent, { kind: "undo_workshop_edit", receiptId: body.receiptId });
    assert.deepEqual([cards(), linesHere(w)], [START, [["l0", "#64748b", "1 issue"]]], decision);
  }
});

test("an agent's move to a full column lands not at all, nor does what came with it; every card stays", async (t) => {
  const { agent, edits, cards, board } = await withBoard(t);
  await assert.rejects(edits(agent, [{ kind: "move_card", card: "Gamma", lane: "Now" }]), refusedWith("edit_refused"));
  await assert.rejects(edits(agent, [{ kind: "move_card", card: "Alpha", lane: "Later" }, { kind: "move_card", card: "Gamma", lane: "Now" }, { kind: "move_card", card: "Alpha", lane: "Now" }]), refusedWith("edit_refused"));
  assert.deepEqual([cards(), board().revision], [START, 1]);
  // room made first, in the same edit: it lands
  await edits(agent, [{ kind: "move_card", card: "Alpha", lane: "Later" }, { kind: "move_card", card: "Gamma", lane: "Now" }]);
  assert.deepEqual(cards(), { a: "later", b: "now", c: "now" });
});

test("two cards that trade places on an agent's move: both are there after it, and after its undo", async (t) => {
  const { agent, edits, onBoard, cards } = await withBoard(t, createInterviewWorkshop());
  const was = cards();
  const { body } = await edits(agent, [{ kind: "move_card", card: { id: "duplicate" }, lane: { id: "prototype" } }]);
  assert.deepEqual(cards(), { ...was, duplicate: "prototype", preview: "interviews" });
  await onBoard(agent, { kind: "undo_workshop_edit", receiptId: body.receiptId });
  assert.deepEqual(cards(), was);
});

test("a person moves or removes the card meanwhile: the agent's move and its undo are refused, and theirs stands", async (t) => {
  for (const [mine, after] of [[{ kind: "move_card", card: "Gamma", lane: "Later" }, { ...START, c: "later" }], [{ kind: "remove_card", card: "Gamma" }, { a: "now", b: "now" }]]) {
    const before = await withBoard(t);
    await before.byPerson([mine]);
    await assert.rejects(before.edits(before.agent, [{ kind: "rename_card", card: "Gamma", label: "Gamma two" }], 1), refusedWith("slate_changed"));
    assert.deepEqual(before.cards(), after);
    const since = await withBoard(t);
    const { body } = await since.edits(since.agent, [{ kind: "move_card", card: "Alpha", lane: "Later" }]);
    await since.byPerson([mine]);
    await assert.rejects(since.onBoard(since.agent, { kind: "undo_workshop_edit", receiptId: body.receiptId }), refusedWith("slate_changed"));
    assert.deepEqual(since.cards(), { ...after, a: "later" });
  }
});

// ---------- a Keep saves what its person was shown ----------
// The page as its subscription fills it: each action with the marks of what waits in it. Its press sends them along.
const screen = async (w) => (await w.rows.find({ slateId: "slate-1" }).toArray()).map((doc) => ({ ...publicAction(doc), prints: waitingPrints(doc) }));
const press = (w, shown, input, who = person()) => w.registry.run(who, "suggestions.decide", { shareId: "demo", ...input, actionId: asSeen(shown, input) }, { inPage: true });
const textsOf = (w) => w.slate("demo").nodes.map((node) => node.options.text);
const reword = (id, text) => ({ kind: "update_nodes", target: { ids: [id] }, changes: { text } });

test("Keep saves what its person was shown: a waiting note the agent changed meanwhile is not saved, is said, and is there to look at", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  await edit(w, agent, [add("Send the letter"), add("Call the bank")]);
  const [seen] = await screen(w), [letter, bank] = seen.items;
  assert.equal(seen.prints.length, 2);
  const before = textsOf(w);
  await edit(w, agent, [reword(letter.nodeId, "Cancel the contract")]);
  let asked = 0;
  w.deps.suggestionGate = async () => { asked += 1; return null; };
  for (const input of [{ decision: "keep", actionId: seen.actionId }, { decision: "keep", actionId: seen.actionId, itemIds: [letter.id] }])
    await assert.rejects(press(w, [seen], input), { status: 409, code: "suggestion_changed", message: "The agent changed this a moment ago. Look at it again, then keep it." });
  assert.equal(asked, 0, "nothing outside Slatebox was approved for it either");
  assert.deepEqual(textsOf(w), before);
  // the one beside it is as it was shown: kept
  await press(w, [seen], { decision: "keep", actionId: seen.actionId, itemIds: [bank.id] });
  assert.deepEqual(textsOf(w), [...before, "Call the bank"]);
  // looked at again: that is what is saved
  await press(w, await screen(w), { decision: "keep", actionId: seen.actionId });
  assert.deepEqual(textsOf(w), [...before, "Call the bank", "Cancel the contract"]);
});

test("a real size held with an answer is part of what was shown: changed since, nothing is saved until it is looked at again", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const { actionId } = (await edit(w, agent, [add("Lid")])).body.suggestion;
  const holds = (mmPerUnit) => w.rows.updateOne({ _id: actionId }, { $set: { settings: [{ kind: "update_slate", changes: { space3d: { mmPerUnit } } }], settingsApplied: false } });
  await holds(0.1);
  const looked = await screen(w), before = textsOf(w);
  await holds(25);
  await assert.rejects(press(w, looked, { decision: "keep", actionId }), { status: 409, code: "suggestion_changed" });
  assert.deepEqual(textsOf(w), before);
  await press(w, await screen(w), { decision: "keep", actionId });
  assert.deepEqual([textsOf(w), w.slate("demo").options.space3d?.mmPerUnit], [[...before, "Lid"], 25]);
});

test("a Keep brings nothing unseen along: a line's new note changed in another answer, or a new answer's line, stops it", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const first = await edit(w, agent, [add("Plan")]);
  const plan = first.body.suggestion.items[0].nodeId;
  await edit(w, agent, [{ kind: "connect_nodes", from: { ids: ["welcome"] }, to: { ids: [plan] } }]);
  const seen = await screen(w), line = seen.find(({ items }) => items[0].kind === "link");
  await edit(w, agent, [reword(plan, "Another plan")]);
  const before = structuredClone(w.slate("demo").nodes);
  await assert.rejects(press(w, seen, { decision: "keep", actionId: line.actionId }), { code: "suggestion_changed" });
  assert.deepEqual(w.slate("demo").nodes, before);
  // a line that came after the look, and would land with the note
  const looked = await screen(w);
  await edit(w, agent, [{ kind: "connect_nodes", from: { ids: ["second"] }, to: { ids: [plan] } }]);
  await assert.rejects(press(w, looked, { decision: "keep", actionId: first.body.suggestion.actionId }), { code: "suggestion_changed" });
  assert.deepEqual(w.slate("demo").nodes, before);
  await press(w, await screen(w), { decision: "keep", actionId: line.actionId });
  assert.ok(textsOf(w).includes("Another plan"));
});

test("what a Keep is compared with: the agent's own part, not who decided what, and the settings held with it; no tool is told of it", async (t) => {
  const w = world();
  t.after(() => w.close());
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  await edit(w, agent, [add("One"), add("Two"), reword("second", "Second, sharper")]);
  const seen = await screen(w), [{ actionId, items }] = seen;
  // a teammate kept one, and somebody wrote in the note meanwhile: the rest is still what was shown
  await press(w, seen, { decision: "keep", actionId, itemIds: [items.find(({ kind }) => kind === "add").id] });
  assert.equal((await press(w, seen, { decision: "keep", actionId })).body.kept.length, 2);
  // Discard needs no comparing, a page from before this one sends nothing, and an agent's tool knows no such field
  const doc = { _id: "a", items: [{ id: "1", kind: "add", state: "pending", node: { options: { text: "x", id: "n" } } }], settings: [{ kind: "update_slate" }], settingsApplied: false };
  assert.equal(waitingPrints(doc).length, 2);
  assert.notDeepEqual(waitingPrints({ ...doc, settings: [{ kind: "other" }] })[1], waitingPrints(doc)[1]);
  assert.equal(waitingPrints({ ...doc, settingsApplied: true }).length, 1);
  assert.deepEqual(waitingPrints({ ...doc, items: [{ ...doc.items[0], node: { options: { id: "n", text: "x" } } }] }), waitingPrints(doc), "the order of its fields is nothing");
  assert.equal(asSeen(seen, { decision: "discard", actionId }), actionId);
  assert.equal(asSeen([{ actionId, agentId: "x" }], { decision: "keep", actionId }), actionId);
  await assert.rejects(decide(w, person(), { decision: "keep", actionId: { id: actionId, seen: ["a.b"] } }), { status: 400, code: "invalid_request" });
  assert.doesNotMatch(JSON.stringify(w.registry.get("suggestions.decide").input), /seen/);
});

test("what an edit of an agent's own waiting notes replaced stays with the suggestion, for that agent's undo only, and past its limit the oldest goes", async () => {
  const collection = memoryCollection();
  let clock = 1000;
  const store = createSuggestionStore({ collection, controls: memoryCollection(), identify: async () => ({ agentId: "ag", label: "Agent" }), applyPlan: async () => ({ revision: 1 }), now: () => new Date((clock += 10)) });
  const agent = { kind: "agent", userId: "owner", tokenId: "tok" };
  const slate = { _id: "s", shareId: "s", revision: 0, nodes: [] };
  const note = (id, text) => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 60, vectorPath: "rectangle" }, relationships: { associations: [] } });
  const settings = (title) => [{ kind: "update_slate", changes: { infographic: { v: 1, title } } }];
  const line = { id: "l", parentId: "a", childId: "b" };
  await store.suggest(agent, slate, { base: slate, after: { nodes: [note("a", "A"), note("b", "B")] }, message: "", settings: settings("First") });
  const joined = { nodes: [{ ...note("a", "A"), relationships: { associations: [line] } }, note("b", "B")] };
  await store.suggest(agent, slate, { base: { nodes: [note("a", "A"), note("b", "B")] }, after: joined, message: "" });
  // held settings that came with a change go back with it
  await store.suggest(agent, slate, { base: joined, after: { nodes: [{ ...note("a", "A2"), relationships: { associations: [line] } }, note("b", "B")] }, message: "", settings: settings("Second") });
  let [first, second] = await store.list("s");
  assert.deepEqual([first.settings, first.folds.length, first.items[0].node.options.text], [settings("Second"), 1, "A2"]);
  assert.ok(!JSON.stringify(publicAction(first)).includes("fold") && !("folds" in publicAction(first)), "no screen or agent is sent it");
  assert.equal(await store.takeBack(agent, slate, { agentId: "ag", edit: first.folds[0].edit }), 1);
  [first] = await store.list("s");
  assert.deepEqual([first.settings, first.folds, first.items[0].node.options.text, first.items[0].state], [settings("First"), [], "A", "pending"]);
  // a removed note takes its line with it, in whichever of the agent's suggestions the line waits
  await store.suggest(agent, slate, { base: joined, after: { nodes: [note("b", "B")] }, message: "" });
  [first, second] = await store.list("s");
  assert.deepEqual([first.items[0].state, second.items[0].state], ["discarded", "discarded"]);
  assert.equal(first.folds[0].edit, second.folds[0].edit, "one edit");
  assert.equal(await store.takeBack(agent, slate, { agentId: "ag", edit: "nothing" }), 0);
  assert.equal(await store.takeBack(agent, slate, { agentId: "ag", edit: first.folds[0].edit }), 2);
  assert.deepEqual((await store.list("s")).flatMap((action) => action.items.map((item) => item.state)), ["pending", "pending", "pending"]);
  // a change too large to keep is made all the same, and says that it can't be taken back by itself
  const big = "x".repeat(SUGGESTION_LIMITS.foldChars);
  await store.suggest(agent, slate, { base: joined, after: { nodes: [{ ...note("a", big), relationships: { associations: [line] } }, note("b", "B")] }, message: "" });
  await store.suggest(agent, slate, { base: { nodes: [{ ...note("a", big), relationships: { associations: [line] } }, note("b", "B")] }, after: joined, message: "" });
  [first] = await store.list("s");
  assert.deepEqual([first.items[0].node.options.text, first.folds], ["A", []]);
  assert.ok(first.foldsLostAt instanceof Date);
});

test("Keep and an app's disconnect at the same moment: marked before the slate is saved, so it is never removed as one nobody kept", async (t) => {
  const before = globalThis.Meteor;
  t.after(() => { globalThis.Meteor = before; });
  const { createForgetter } = await import("../web/app/server/connections/forget.mjs");
  const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } });
  const slate = { _id: "slate", shareId: "demo", revision: 1, nodes: [] };
  const setup = async (on) => {
    globalThis.Meteor = { settings: { connections: { forgetOnEnd: on } } };
    const collection = memoryCollection();
    const store = createSuggestionStore({ collection, controls: memoryCollection(), identify: async () => ({ agentId: "ag" }), applyPlan: async () => ({ revision: 2 }), findName: async () => "Ada", newId: () => "s1" });
    await collection.insertOne({ _id: "act", slateId: "slate", agentId: "ag", ownerId: "ada", label: "GitHub", createdAt: new Date(), rev: 0, items: [{ id: "a", kind: "add", state: "pending", nodeId: "na", node: note("na") }] });
    const empty = { find: () => ({ toArray: async () => [] }), findOne: async () => null, updateOne: async () => ({ matchedCount: 0 }), deleteMany: async () => ({}), updateMany: async () => ({}) };
    const forget = createForgetter({ collection: (name) => (name === "agentSuggestions" ? collection : empty), agentIdOf: async () => "ag" });
    return { collection, store, forget: () => forget({ tokenId: "app1", userId: "ada" }) };
  };
  // the disconnect runs while the slate is being saved
  const w = await setup(true);
  let during = null;
  const kept = await w.store.keep(person("ada"), slate, { actionId: "act" }, async () => { await w.forget(); [during] = await w.collection.find({ _id: "act" }).toArray(); return { revision: 2 }; });
  assert.deepEqual(kept.kept.map((k) => k.itemId), ["a"]);
  assert.ok(during?.keepingAt, "it was marked, and the disconnect left it");
  const [after] = await w.collection.find({ _id: "act" }).toArray();
  assert.deepEqual([after.items[0].state, "keepingAt" in after], ["kept", false]);
  // the disconnect came first: nothing is saved to the slate, and the person is told
  const gone = await setup(true);
  const find = gone.collection.find.bind(gone.collection);
  let once = true;
  gone.collection.find = (...given) => { const cursor = find(...given); return { ...cursor, toArray: async () => { const rows = await cursor.toArray(); if (once && rows.length) { once = false; await gone.collection.deleteOne({ _id: "act" }); } return rows; } }; };
  let saved = 0;
  await assert.rejects(gone.store.keep(person("ada"), slate, { actionId: "act" }, async () => { saved += 1; return { revision: 2 }; }), (e) => e.code === "suggestion_gone");
  assert.equal(saved, 0);
  // switched off, no mark is ever written
  const off = await setup(false);
  await off.store.keep(person("ada"), slate, { actionId: "act" }, async () => { [during] = await off.collection.find({ _id: "act" }).toArray(); return { revision: 2 }; });
  assert.equal("keepingAt" in during, false);
});
