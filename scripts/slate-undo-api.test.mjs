// slates.undo and slates.redo: a caller takes back, and makes again, their own canvas edits through the
// action contract, never another caller's and never what someone else changed since (left[]).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { createIdempotencyStore } from "../web/app/server/actions/idempotency.mjs";
import { createSlateReader } from "../web/app/server/slate-read.mjs";
import { createSlateSaveCore } from "../web/app/server/slate-save-core.mjs";
import { memoryMongo } from "./memory-mongo.mjs";
import { applyToCanvas } from "../web/app/server/actions/slate-operations.mjs";
import { serve } from "./action-test-stores.mjs";

const { applyPlanToJSON } = createRequire(new URL("../web/app/package.json", import.meta.url))("slateboxjs/operations");

const note = (id, text, x = 100) => ({
  options: { id, text, xPos: x, yPos: 100, width: 180, height: 100, vectorPath: "rectangle", backgroundColor: "#7aa2c8" },
  relationships: { associations: [] },
});
const owner = { kind: "person", userId: "owner", tokenId: null, scopes: ["slates:read", "slates:write"] };

function app(t, extra = {}, { infographics = false } = {}) {
  const slates = memoryMongo();
  const events = memoryMongo();
  const runs = memoryMongo();
  let clock = 5000;
  const now = () => clock++;
  const saveCore = createSlateSaveCore({ slates, events, now });
  const sortBy = (sort = {}) => (a, b) => {
    for (const [key, dir] of Object.entries(sort)) {
      // Mongo's order: dir 1 ascending, -1 descending.
      if ((a[key] ?? -Infinity) < (b[key] ?? -Infinity)) return -dir;
      if ((a[key] ?? -Infinity) > (b[key] ?? -Infinity)) return dir;
    }
    return 0;
  };
  const deps = {
      ...extra,
      saveCore,
      // The owner and the slate's editors may edit it.
      authorizeTokenForSlate: async (token, shareId) => {
        const slate = await slates.findOne({ shareId });
        const authorized = Boolean(slate && (slate.userId === token.userId || (slate.editors ?? []).includes(token.userId)));
        return { slate, authorized, access: authorized ? { role: "EDIT", canEdit: true, isOwner: slate.userId === token.userId, linkRole: null, grantKey: null } : null };
      },
      loadUser: async (userId) => ({ _id: userId }),
      readSlate: createSlateReader({ listComments: async () => [], findPresentation: async () => null, appOrigin: () => "http://slatebox.test", embedOrigin: () => "http://slatebox.test" }),
      applySlateOperationPlanToJSON: applyPlanToJSON,
      // A Meteor collection in the app (findOneAsync with a sort, insertAsync, updateAsync).
      operationRuns: {
        findOneAsync: async (selector, options = {}) => (await runs.find(selector).toArray()).sort(sortBy(options.sort))[0] ?? null,
        insertAsync: (row) => runs.insertOne({ _id: "run-" + runs.docs().length, ...row }),
        updateAsync: (selector, update) => runs.updateOne(selector, update),
      },
  };
  const registry = createAppRegistry({
    deps,
    infographics,
    idempotency: createIdempotencyStore({ collection: memoryMongo() }),
    now,
  });
  const authenticate = async (req) => {
    const raw = req.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!raw) return null;
    const [userId, token = "main"] = raw.split(":");
    return { kind: "agent", tokenId: "token-" + userId + "-" + token, tokenName: "Agent " + token, userId, scopes: ["slates:read", "slates:write"] };
  };
  return { slates, runs, saveCore, deps, now, registry, call: serve(t, registry, authenticate) };
}

async function seeded(t) {
  const env = app(t);
  await env.saveCore.create({
    row: {
      _id: "s1", shareId: "share1", userId: "owner", editors: ["peer"], lastSaved: 1,
      nodes: [note("a", "Alpha"), note("b", "Beta", 400)],
      options: { id: "s1", name: "Plan", description: "", isPrivate: true, isPublic: false, isUnlisted: false },
    },
    actor: owner,
    source: "create",
  });
  env.call = await env.call;
  return env;
}

const plan = (...operations) => ({ message: "Done.", operations });
const revision = async (env) => (await env.slates.findOne({ _id: "s1" })).revision;
async function edit(env, token, ...operations) {
  const saved = await env.call("/api/v1/slates/share1/operations", { token, method: "POST", body: { plan: plan(...operations), expectedRevision: await revision(env) } });
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  return saved;
}
const undo = (env, token) => env.call("/api/v1/slates/share1/undo", { token, method: "POST", body: {} });
const redo = (env, token) => env.call("/api/v1/slates/share1/redo", { token, method: "POST", body: {} });
const stored = async (env) => (await env.slates.findOne({ _id: "s1" })).nodes;
const textOf = async (env, id) => (await stored(env)).find((n) => n.options.id === id)?.options.text;

test("a caller's undo puts back what their edit changed, saved as an edit; redo makes it again; a new edit clears redo", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Shipped", backgroundColor: "#ff0000" } });
  const before = await revision(env);
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.equal(await textOf(env, "b"), "Beta");
  assert.equal(undone.body.revision, before + 1);
  assert.deepEqual(undone.body.left, []);
  assert.equal(undone.body.undone, "run-0");
  // The undo is drawn on every open canvas as any saved plan is: a receipt with its plan, naming what it undid.
  const receipt = env.runs.docs().at(-1);
  assert.equal(receipt.plan.operations[0].kind, "update_nodes");
  assert.deepEqual(receipt.stepOf, { undo: "run-0" });
  assert.equal(receipt.undoable, undefined);

  const redone = await redo(env, "owner");
  assert.equal(redone.status, 200, JSON.stringify(redone.body));
  assert.equal(await textOf(env, "b"), "Shipped");
  assert.equal(redone.body.redone, "run-0");

  // Undo again, then a new edit: nothing to redo.
  assert.equal((await undo(env, "owner")).status, 200);
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["a"] }, changes: { text: "Alpha 2" } });
  const none = await redo(env, "owner");
  assert.equal(none.status, 409);
  assert.equal(none.body.code ?? none.body.error?.code ?? none.body.type?.split("/").pop(), "nothing_to_redo");
});

test("a name, a description and the grid go back too, unless somebody changed one since", async (t) => {
  const env = await seeded(t);
  const settings = async () => { const { options } = await env.slates.findOne({ _id: "s1" }); return [options.name, options.description, options.viewPort?.showGrid]; };
  await env.slates.updateOne({ _id: "s1" }, { $set: { "options.viewPort": { showGrid: false } } });
  await edit(env, "owner", { kind: "update_slate", changes: { name: "Renamed", description: "Why", showGrid: true } });
  const first = await undo(env, "owner");
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.deepEqual([await settings(), first.body.left], [["Plan", "", false], []]);
  assert.equal((await redo(env, "owner")).status, 200);
  assert.deepEqual(await settings(), ["Renamed", "Why", true]);
  await env.slates.updateOne({ _id: "s1" }, { $set: { "options.name": "By a teammate" } });
  const second = await undo(env, "owner");
  assert.deepEqual([await settings(), second.body.left.map((one) => one.id)], [["By a teammate", "", false], ["name"]]);
});

test("a deleted note that showed another site's picture comes back with it, and the notes deleted with it come back too", async (t) => {
  const env = await seeded(t);
  env.deps.photoAllowed = (url) => url.startsWith("https://files.slatebox.test/");
  const nodes = await stored(env);
  Object.assign(nodes[0].options, { image: "https://pictures.example/a.jpg", imageOrigWidth: 400, imageOrigHeight: 300 });
  await env.slates.updateOne({ _id: "s1" }, { $set: { nodes } });
  await edit(env, "owner", { kind: "delete_nodes", target: { ids: ["a", "b"] } });
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.deepEqual((await stored(env)).map((n) => [n.options.id, n.options.image ?? null]).sort(), [["a", "https://pictures.example/a.jpg"], ["b", null]]);
  // Only an undo or redo: a plan of the caller's own still names only pictures Slatebox stored, and with the design studio
  // off it names none (studio-gate.mjs).
  const swap = async () => env.call("/api/v1/slates/share1/operations", { token: "owner", method: "POST", body: { plan: plan({ kind: "update_nodes", target: { ids: ["b"] }, changes: { photo: { url: "https://pictures.example/a.jpg", width: 400, height: 300 } } }), expectedRevision: await revision(env) } });
  assert.equal((await swap()).status, 501);
  const was = process.env.SLATEBOX_DESIGN;
  process.env.SLATEBOX_DESIGN = "1";
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was; });
  assert.equal((await swap()).status, 400);
});

test("undo takes back only the caller's own edit: another person's later edit and another token's edit stay", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "add_nodes", count: 1, ids: ["mine"], text: "Owner idea", shape: "rectangle" });
  await edit(env, "peer", { kind: "update_nodes", target: { ids: ["a"] }, changes: { text: "Alpha by peer" } });
  // The same person through another token (another agent) is another caller.
  await edit(env, "owner:other", { kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Beta by the other agent" } });
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  const notes = await stored(env);
  assert.equal(notes.some((n) => n.options.id === "mine"), false);
  assert.equal(await textOf(env, "a"), "Alpha by peer");
  assert.equal(await textOf(env, "b"), "Beta by the other agent");
  // Nothing of the owner's main token is left to undo.
  const none = await undo(env, "owner");
  assert.equal(none.status, 409);
});

test("a part someone else changed since stays as they left it and is listed; the rest goes back", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Owner text", backgroundColor: "#00ff00" } });
  await edit(env, "peer", { kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Peer text" } });
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  const b = (await stored(env)).find((n) => n.options.id === "b");
  assert.equal(b.options.text, "Peer text");
  assert.notEqual(b.options.backgroundColor, "#00ff00");
  assert.deepEqual(undone.body.left, [{ kind: "note", id: "b", key: "text", reason: "changed since by someone else" }]);
});

test("an edit someone else has entirely changed since is undone with nothing saved, and says so", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Owner text" } });
  await edit(env, "peer", { kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Peer text" } });
  const at = await revision(env);
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200);
  assert.deepEqual(undone.body.operations, []);
  assert.match(undone.body.message, /Someone else changed everything that edit changed since/);
  assert.equal(await revision(env), at);
  assert.equal(await textOf(env, "b"), "Peer text");
});

test("undo brings back notes and lines an edit removed, and removes notes and lines it added", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "connect_nodes", from: { ids: ["a"] }, to: { ids: ["b"] }, ids: ["a->b"] });
  await edit(env, "owner", { kind: "delete_nodes", target: { ids: ["b"] } });
  assert.equal((await stored(env)).some((n) => n.options.id === "b"), false);
  const restored = await undo(env, "owner");
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  const back = (await stored(env)).find((n) => n.options.id === "b");
  assert.equal(back.options.text, "Beta");
  const a = (await stored(env)).find((n) => n.options.id === "a");
  assert.deepEqual(a.relationships.associations.map((l) => l.childId), ["b"]);
  // Undo the connection too: the line goes.
  assert.equal((await undo(env, "owner")).status, 200);
  const a2 = (await stored(env)).find((n) => n.options.id === "a");
  assert.deepEqual(a2.relationships.associations, []);
});

// 2026-12-18: an agent set labelFontSize (v2.62.0) or labelPosition on a line that had none, then undid it: the undo
// said the line "had no value of its own to put back" and the label stayed resized and moved. Those two come off again
// (the canvas then draws the label at the middle, 13 px); redo sets them back; a key a plan cannot take away still says so.
test("undo takes a label size or position off a line that had none; redo puts them back", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "connect_nodes", from: { ids: ["a"] }, to: { ids: ["b"] }, ids: ["a->b"], style: { label: "ships" } });
  await edit(env, "owner", { kind: "update_connections", connectionIds: ["a->b"], changes: { labelFontSize: 20, labelPosition: 0.25 } });
  const line = async () => (await stored(env)).find((n) => n.options.id === "a").relationships.associations.find((l) => l.id === "a->b");
  assert.equal((await line()).labelFontSize, 20);
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.deepEqual(undone.body.left, []);
  assert.equal("labelFontSize" in (await line()), false);
  assert.equal("labelPosition" in (await line()), false);
  assert.equal((await line()).label, "ships");
  // every open canvas draws the undo from its run: the line's two keys back to none
  assert.deepEqual(env.runs.docs().at(-1).plan.operations, [{ kind: "update_connections", connectionIds: ["a->b"], changes: { labelFontSize: null, labelPosition: null } }]);
  const redone = await redo(env, "owner");
  assert.equal(redone.status, 200, JSON.stringify(redone.body));
  assert.equal((await line()).labelFontSize, 20);
  assert.equal((await line()).labelPosition, 0.25);
  // the line itself: undone again, it goes (the edit that drew it is the caller's next)
  assert.equal((await undo(env, "owner")).status, 200);
  assert.equal((await undo(env, "owner")).status, 200);
  assert.deepEqual((await stored(env)).find((n) => n.options.id === "a").relationships.associations, []);
});

test("an agent still cannot send null for a label key: only an undo takes it off", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "connect_nodes", from: { ids: ["a"] }, to: { ids: ["b"] }, ids: ["a->b"], style: { label: "ships", labelFontSize: 20 } });
  const refused = await env.call("/api/v1/slates/share1/operations", { token: "owner", method: "POST", body: { plan: plan({ kind: "update_connections", connectionIds: ["a->b"], changes: { labelFontSize: null } }), expectedRevision: await revision(env) } });
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.match(JSON.stringify(refused.body), /labelFontSize must be a number/);
});

test("an agent's work kept or undone through its suggestions is never slates.undo's: it skips to the caller's own applyOperations edit", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["a"] }, changes: { text: "Alpha by the agent" } });
  // suggestions.decide saves an agent action's undo (or a person's Keep) with its attribution, as the same caller.
  const caller = { kind: "agent", tokenId: "token-owner-main", tokenName: "Agent main", userId: "owner", scopes: ["slates:read", "slates:write"] };
  const slate = await env.slates.findOne({ _id: "s1" });
  await applyToCanvas(caller, { plan: plan({ kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Beta, the agent's action undone" } }), userMessage: "", expectedRevision: slate.revision },
    { deps: env.deps, mode: "save", now: env.now, idempotencyKey: null, resource: slate, attribution: { agentId: "agent-1", label: "Agent main", undo: true } });
  const attributed = env.runs.docs().at(-1);
  assert.equal(attributed.undoable, undefined);
  assert.equal(attributed.agent.agentId, "agent-1");
  // slates.undo takes back the caller's own edit, and leaves the suggestions' save as it is.
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.equal(undone.body.undone, "run-0");
  assert.equal(await textOf(env, "a"), "Alpha");
  assert.equal(await textOf(env, "b"), "Beta, the agent's action undone");
});

test("undo leaves a note it added when someone else has drawn a line to it since, and says so; the line stays", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "add_nodes", count: 1, ids: ["n1"], text: "Agent idea", shape: "rectangle" });
  await edit(env, "peer", { kind: "connect_nodes", from: { ids: ["a"] }, to: { ids: ["n1"] }, ids: ["L1"] });
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.deepEqual(undone.body.operations, []);
  assert.deepEqual(undone.body.left, [{ kind: "note", id: "n1", reason: "connected since by someone else" }]);
  assert.ok((await stored(env)).some((n) => n.options.id === "n1"));
  const a = (await stored(env)).find((n) => n.options.id === "a");
  assert.deepEqual(a.relationships.associations.map((l) => l.childId), ["n1"]);
});

test("a note the caller added with its own line goes, line and all, when nobody else connected to it", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner",
    { kind: "add_nodes", count: 1, ids: ["n1"], text: "Agent idea", shape: "rectangle" },
    { kind: "connect_nodes", from: { ids: ["a"] }, to: { ids: ["n1"] }, ids: ["mine"] });
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.deepEqual(undone.body.left, []);
  assert.equal((await stored(env)).some((n) => n.options.id === "n1"), false);
});

test("two undo calls at once take back two different edits, never the same one twice", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["a"] }, changes: { text: "Alpha 2" } });
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Beta 2" } });
  // Both calls read their edit before either marks it: a slow database.
  const read = env.deps.operationRuns.findOneAsync;
  env.deps.operationRuns.findOneAsync = async (...args) => { const found = await read(...args); await new Promise((resolve) => setTimeout(resolve, 5)); return found; };
  const [first, second] = await Promise.all([undo(env, "owner"), undo(env, "owner")]);
  assert.deepEqual([first.status, second.status], [200, 200], JSON.stringify([first.body, second.body]));
  assert.deepEqual([first.body.undone, second.body.undone].sort(), ["run-0", "run-1"]);
  assert.equal(await textOf(env, "a"), "Alpha");
  assert.equal(await textOf(env, "b"), "Beta");
  assert.ok(env.runs.docs().every((run) => run.claimedAt == null), "no edit is left held");
});

test("slates.undo and slates.redo are in the action contract with factual descriptions", async () => {
  const contract = JSON.parse(await (await import("node:fs/promises")).readFile(new URL("../web/app/server/actions/generated/contract.json", import.meta.url), "utf8"));
  const text = JSON.stringify(contract);
  for (const id of ["slates.undo", "slates.redo"]) assert.ok(text.includes(id), id);
  assert.ok(text.includes("never takes back a person"));
});

// ---------- artwork (infographic notes): slate-wide Undo and Redo put it back with its markup (2026-12-03) ----------

const ART = '<svg viewBox="0 0 24 24"><path d="M2 2h20v20H2z" data-sb-token-fill="accent"/></svg>';
const nodeOf = async (env, id) => (await stored(env)).find((n) => n.options.id === id);

test("undo and redo of an artwork change put the artwork back as it was, markup and all; a removed artwork note comes back with it", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["b"] }, changes: { artwork: { svg: ART, tokens: { accent: "#00aa00" } } } });
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["b"] }, changes: { artwork: { svg: ART, fit: "slice", tokens: { accent: "#0000ff" } } } });
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.deepEqual(undone.body.left, []);
  let b = await nodeOf(env, "b");
  assert.equal(b.options.artwork.tokens.accent, "#00aa00");
  assert.equal(b.options.artwork.fit, "meet");
  assert.ok(b.options.svgContent.includes("<path"), "the markup is still there");
  const redone = await redo(env, "owner");
  assert.equal(redone.status, 200, JSON.stringify(redone.body));
  b = await nodeOf(env, "b");
  assert.equal(b.options.artwork.tokens.accent, "#0000ff");
  assert.equal(b.options.artwork.fit, "slice");
  // a note with artwork removed, then undone: it comes back with its artwork
  await edit(env, "owner", { kind: "delete_nodes", target: { ids: ["b"] } });
  assert.equal(await nodeOf(env, "b"), undefined);
  const back = await undo(env, "owner");
  assert.equal(back.status, 200, JSON.stringify(back.body));
  b = await nodeOf(env, "b");
  assert.equal(b.options.artwork.tokens.accent, "#0000ff");
  assert.ok(b.options.svgContent.includes("<path"));
});

test("an agent's drawing with a bare & in its words is drawn, and a copy of one no browser reads is left out, saying so", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["a"] }, changes: { artwork: { svg: '<svg viewBox="0 0 10 10"><title>Salt & pepper</title><rect width="10" height="10" fill="#f5b83d"/></svg>' } } });
  const stored = async () => (await env.slates.findOne({ _id: "s1" })).nodes;
  assert.match((await stored()).find((one) => one.options.id === "a").options.svgContent, /Salt &amp; pepper.*<rect[^>]*#f5b83d/);

  // one stored long ago, cut off in the middle: it stays as it is
  const cut = '<svg viewBox="0 0 10 10"><path d="M0 0h9';
  await env.slates.updateOne({ _id: "s1" }, { $set: { nodes: (await stored()).map((one) => (one.options.id === "b" ? { ...one, options: { ...one.options, svgContent: cut } } : one)) } });
  const saved = await edit(env, "owner", { kind: "duplicate_nodes", target: { ids: ["b"] }, ids: ["copy"] });
  assert.equal(saved.body.report.warnings.length, 1);
  assert.match(saved.body.report.warnings[0], /drawing/);
  const now = await stored();
  assert.equal(now.find((one) => one.options.id === "b").options.svgContent, cut);
  const copy = now.find((one) => one.options.id === "copy");
  assert.equal(copy.options.text, "Beta");
  assert.ok(!copy.options.svgContent);
});

// 2026-12-26: an edit that changed a custom outline (an icon, a drawing) could not be undone: the step kept the outline's
// name alone ("custom:rocket"), which no edit takes, so slates.undo was refused whole with a 400. Two outlines of one name
// did not even count as a change. The step keeps the outline itself.
const ROCKET = { name: "rocket", d: "M50 0L60 10L60 90L40 90Z", ref: { id: "icon-7", name: "rocket" } };
const RING = { name: "custom", d: "M0 0H100V60H0ZM20 15V45H80V15Z", fillRule: "evenodd" };
const TENT = { name: "custom", d: "M0 80L50 0L100 80Z" };
const FACE = ["shape", "shapeHint", "vectorPath", "fillRule", "textBox", "shapeRef", "width", "height", "borderWidth", "backgroundColor"];
const optionsOf = async (env, id) => (await stored(env)).find((n) => n.options.id === id)?.options;
const faceOf = async (env, id) => { const o = await optionsOf(env, id); return o && structuredClone(Object.fromEntries(FACE.map((key) => [key, o[key]]))); };
const shaped = (shape, more = {}) => ({ kind: "update_nodes", target: { ids: ["b"] }, changes: { shape, ...more } });
const ok = (answer) => { assert.equal(answer.status, 200, JSON.stringify(answer.body)); return answer.body; };

test("an icon given another shape gets its own outline back with undo, exactly; redo gives the other one again", async (t) => {
  for (const [was, next] of [[ROCKET, "ellipse"], [ROCKET, TENT], [RING, TENT], [RING, "rectangle"], ["ellipse", ROCKET]]) {
    const env = await seeded(t);
    // stretched by hand: its size does not follow its outline
    await edit(env, "peer", shaped(was, { width: 170, height: 140 }));
    const before = await faceOf(env, "b");
    await edit(env, "owner", shaped(next));
    const after = await faceOf(env, "b");
    assert.notDeepEqual(after, before);
    assert.deepEqual(ok(await undo(env, "owner")).left, []);
    assert.deepEqual(await faceOf(env, "b"), before);
    assert.deepEqual(ok(await redo(env, "owner")).left, []);
    assert.deepEqual(await faceOf(env, "b"), after);
  }
});

test("an icon's outline comes back though someone moved, colored or resized it since, and theirs stays", async (t) => {
  const env = await seeded(t);
  await edit(env, "peer", shaped(ROCKET, { width: 170, height: 140 }));
  const before = await faceOf(env, "b");
  await edit(env, "owner", shaped("ellipse"));
  await edit(env, "peer", { kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Theirs", backgroundColor: "#00ff00", x: 640, width: 300 } });
  assert.deepEqual(ok(await undo(env, "owner")).left, []);
  assert.deepEqual(await faceOf(env, "b"), { ...before, backgroundColor: "#00ff00", width: 300 });
  const now = await optionsOf(env, "b");
  assert.deepEqual([now.text, now.xPos], ["Theirs", 640]);
});

test("where a note stands is one thing: moved since along either axis, it stays whole, and the rest goes back", async (t) => {
  for (const [mine, theirs] of [["x", "y"], ["y", "x"]]) {
    const env = await seeded(t);
    const before = await optionsOf(env, "b");
    await edit(env, "owner", { kind: "update_nodes", target: { ids: ["b"] }, changes: { [mine]: 700, text: "Mine" } });
    await edit(env, "peer", { kind: "update_nodes", target: { ids: ["b"] }, changes: { [theirs]: 900 } });
    const { left } = ok(await undo(env, "owner"));
    assert.deepEqual(left.map(({ id, key }) => [id, key]), [["b", mine]], JSON.stringify(left));
    assert.match(left[0].reason, /changed since/);
    const now = await optionsOf(env, "b");
    assert.deepEqual([now[mine + "Pos"], now[theirs + "Pos"], now.text], [700, 900, before.text]);
  }
  // Nobody moved it since: the place goes back, whatever else they changed.
  const env = await seeded(t);
  const before = await optionsOf(env, "b");
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["b"] }, changes: { x: 700 } });
  await edit(env, "peer", { kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Theirs" } });
  assert.deepEqual(ok(await undo(env, "owner")).left, []);
  const now = await optionsOf(env, "b");
  assert.deepEqual([now.xPos, now.yPos, now.text], [before.xPos, before.yPos, "Theirs"]);
});

test("an outline someone else changed since stays, also where the two drawings share a name", async (t) => {
  const env = await seeded(t);
  await edit(env, "peer", shaped(ROCKET));
  await edit(env, "owner", shaped(RING, { backgroundColor: "#ff0000" }));
  await edit(env, "peer", shaped(TENT));
  const theirs = await faceOf(env, "b");
  const { left } = ok(await undo(env, "owner"));
  assert.ok(left.some((one) => one.id === "b" && one.key === "shape" && /changed since/.test(one.reason)), JSON.stringify(left));
  const now = await faceOf(env, "b");
  assert.deepEqual([now.vectorPath, now.fillRule], [theirs.vectorPath, theirs.fillRule]);
  assert.notEqual(now.backgroundColor, "#ff0000");
});

test("a deleted icon comes back with its outline; an icon the caller added goes again", async (t) => {
  const env = await seeded(t);
  await edit(env, "peer", shaped(ROCKET, { width: 170, height: 140, borderWidth: 2 }));
  const before = await faceOf(env, "b");
  await edit(env, "owner", { kind: "delete_nodes", target: { ids: ["b"] } });
  assert.deepEqual(ok(await undo(env, "owner")).left, []);
  assert.deepEqual(await faceOf(env, "b"), before);
  await edit(env, "owner", { kind: "add_nodes", count: 1, ids: ["c"], x: 0, y: 600, shape: RING });
  ok(await undo(env, "owner"));
  assert.equal(await optionsOf(env, "c"), undefined);
});

test("an outline no edit takes comes back as it was stored; from an older receipt it is said and left, and never stops the rest", async (t) => {
  const env = await seeded(t);
  // an old note's raw line: not a closed shape
  const raw = { shape: "custom", vectorPath: "M0,0 L100,40" };
  await env.slates.updateOne({ _id: "s1" }, { $set: { nodes: (await stored(env)).map((n) => (n.options.id === "b" ? { ...n, options: { ...n.options, ...raw } } : n)) } });
  await edit(env, "owner", shaped("ellipse", { text: "Shipped" }));
  assert.deepEqual(ok(await undo(env, "owner")).left, []);
  assert.deepEqual([await textOf(env, "b"), (await optionsOf(env, "b")).vectorPath], ["Beta", raw.vectorPath]);
  // an edit saved before this kept the name alone, and no stored values (receipts are kept for 90 days)
  const old = await seeded(t);
  await edit(old, "peer", shaped(ROCKET));
  await edit(old, "owner", shaped("ellipse", { text: "Shipped" }));
  const run = old.runs.docs().at(-1);
  await old.runs.updateOne({ _id: run._id }, { $set: { "undoable.notes.b.before.shape": "custom:rocket" }, $unset: { "undoable.notes.b.change": "" } });
  assert.ok(ok(await undo(old, "owner")).left.some((one) => one.key === "shape" && /cannot be put back/.test(one.reason)));
  assert.equal(await textOf(old, "b"), "Beta");
  // and one that added an icon: it is still the note the edit made, so it goes
  await edit(old, "owner", { kind: "add_nodes", count: 1, ids: ["c"], x: 0, y: 600, shape: ROCKET });
  const added = old.runs.docs().at(-1);
  await old.runs.updateOne({ _id: added._id }, { $set: { "undoable.notes.c.after.shape": "custom:rocket" } });
  ok(await undo(old, "owner"));
  assert.equal(await optionsOf(old, "c"), undefined);
});

test("a step keeps an outline only where it changed", async (t) => {
  const env = await seeded(t);
  await edit(env, "peer", shaped(ROCKET));
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["b"] }, changes: { x: 700 } });
  assert.doesNotMatch(JSON.stringify(env.runs.docs().at(-1).undoable), /M50/);
  ok(await undo(env, "owner"));
  assert.equal((await optionsOf(env, "b")).xPos, 400);
});

test("a photo, a video, a pen stroke and a drawn outline an edit removed come back as what they were, on the slate and on open canvases", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner",
    { kind: "add_nodes", count: 1, ids: ["photo"], x: 0, y: 600, photo: { url: "https://example.test/board.png", width: 800, height: 600, alt: "The board" } },
    { kind: "add_nodes", count: 1, ids: ["film"], x: 400, y: 600, media: { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "Demo" } },
    { kind: "add_nodes", count: 1, ids: ["stroke"], ink: { points: [[800, 600], [850, 640], [900, 600]], tool: "pen", color: "#cc0000", size: 4 } },
    { kind: "add_nodes", count: 1, ids: ["mark"], text: "Mark", x: 0, y: 900, shape: { name: "chip", d: "M0 0H100V60H0Z" } });
  const was = structuredClone(await stored(env));
  await edit(env, "owner", { kind: "delete_nodes", target: { ids: ["photo", "film", "stroke", "mark"] } });
  const canvas = { options: {}, nodes: structuredClone(await stored(env)) };
  const undone = await undo(env, "owner");
  assert.equal(undone.status, 200, JSON.stringify(undone.body));
  assert.deepEqual(undone.body.left, []);
  assert.deepEqual(await stored(env), was);
  const drawn = applyPlanToJSON(canvas, env.runs.docs().at(-1).plan, { replay: true }).slate.nodes;
  for (const id of ["photo", "film", "stroke", "mark"]) {
    const [saved, shown] = [was, drawn].map((nodes) => nodes.find((n) => n.options.id === id).options);
    for (const key of ["text", "photo", "media", "ink", "vectorPath", "xPos", "yPos"]) assert.deepEqual(shown[key], saved[key], `${id} ${key}`);
  }
});

test("a note someone locked since keeps what the edit changed, and the undo says so", async (t) => {
  const env = await seeded(t);
  await edit(env, "owner", { kind: "update_nodes", target: { ids: ["b"] }, changes: { text: "Shipped" } });
  await edit(env, "peer", { kind: "update_nodes", target: { ids: ["b"] }, changes: { locked: true } });
  const undone = await undo(env, "owner");
  assert.deepEqual([undone.body.operations, undone.body.left], [[], [{ kind: "note", id: "b", reason: "locked since" }]]);
  assert.equal(await textOf(env, "b"), "Shipped");
});

// ---------- infographics (2026-12-22): their icons and cards are outlines of their own, and the slate remembers the last one made ----------

test("a second infographic undone and made again: its notes come back as they were, under its lines, and the slate's own record goes with it", async (t) => {
  const { compile, compileVariants, relayout } = await import("../web/app/imports/api/common/infographics/compile.mjs");
  const { checkContent } = await import("../web/app/imports/api/common/infographics/model.mjs");
  const { themeById } = await import("../web/app/imports/api/common/infographics/themes.mjs");
  const { CONFIG_DEFAULTS } = await import("../web/app/imports/api/common/infographics/contract.mjs");
  const { slateLineLayout } = createRequire(new URL("../web/app/package.json", import.meta.url))("slateboxjs/lines");
  let ids = 0;
  const env = app(t, {
    infographics: { compile, compileVariants, relayout, checkContent, themeById, config: () => CONFIG_DEFAULTS, newId: () => `x${ids++}` },
    resolveSlateForUser: async (shareId) => ({ slate: await env.slates.findOne({ shareId }), canEdit: true }), appOrigin: () => "http://slatebox.test",
  }, { infographics: true });
  await env.call;
  await env.saveCore.create({ row: { _id: "s1", shareId: "share1", userId: "owner", lastSaved: 1, nodes: [note("a", "Alpha", -900)], options: { id: "s1", name: "Plan", description: "", isPrivate: true, isPublic: false, isUnlisted: false } }, actor: owner, source: "create" });
  const agent = { kind: "agent", tokenId: "token", tokenName: "Agent", userId: "owner", scopes: ["slates:read", "slates:write"] };
  const act = async (id, input = {}) => (await env.registry.run(agent, id, { shareId: "share1", ...input })).body;
  const slate = async () => structuredClone(await env.slates.findOne({ _id: "s1" }));
  const content = (title) => ({ v: 1, lang: "en", title, keyMessage: "K", facts: [], sections: [{ id: "steps", kind: "process", heading: "Steps", icon: "clock", data: { steps: ["A", "B", "C"].map((label) => ({ label, note: "a note" })) } }] });
  await act("infographics.create", { content: content("First") });
  const one = await slate();
  await act("infographics.create", { content: content("Second") });
  const two = await slate();
  assert.equal((await act("infographics.get")).title, "Second");

  assert.deepEqual((await act("slates.undo")).left, []);
  assert.deepEqual((await slate()).nodes, one.nodes);
  assert.equal((await act("infographics.get")).title, "First", "a change in words is to the page that is there");

  assert.deepEqual((await act("slates.redo")).left, []);
  const again = await slate();
  const outlines = ({ nodes }) => Object.fromEntries(nodes.map(({ options }) => [options.id, options.vectorPath]));
  assert.deepEqual(outlines(again), outlines(two));
  assert.equal((await act("infographics.get")).title, "Second");
  const { under } = slateLineLayout(again);
  const pages = again.nodes.map(({ options }) => options.id).filter((id) => /-frame$/.test(id)).map((id) => id.replace(/-frame$/, ""));
  assert.equal(new Set(pages).size, 2);
  assert.deepEqual(pages.flatMap((page) => [`${page}-frame`, `${page}-steps--card-0`]).filter((id) => !under.includes(id)), []);

  // taken off by hand: it is not drawn again from the record
  const second = again.nodes.map(({ options }) => options.id).filter((id) => !one.nodes.some(({ options }) => options.id === id));
  await act("slates.applyOperations", { plan: { message: "Remove", operations: [{ kind: "delete_nodes", target: { ids: second } }] }, expectedRevision: again.revision });
  for (const [id, input] of [["infographics.get"], ["infographics.relayout", { mode: "preview" }], ["infographics.update", { title: "New title", mode: "preview" }]])
    await assert.rejects(act(id, input), (error) => error.code === "no_infographic" && /made last was taken off this slate\. Change the notes of any other/.test(error.message), id);
});
