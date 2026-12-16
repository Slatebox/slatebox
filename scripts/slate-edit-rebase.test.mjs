// An agent's edit made on an older revision, with someone else saving in between (2026-12-16: 409
// slate_changed refused agents' whole edits on PROD). Two writers on one slate, through the real
// action registry, HTTP route and save core: a person's browser save (source autosave, a patch on the
// slate as stored) and agents saving canvas plans (POST /api/v1/slates/{shareId}/operations).
// - An edit that touches only notes nobody changed since is applied on the slate as stored, never
//   overwriting the person's newer edit, and says it was applied on top of newer changes.
// - An edit of a note (field) someone changed since, or of a note someone deleted since, is refused
//   with 409 slate_changed naming the notes and telling the agent to read again with get_slate.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import express from "express";
import { createRequire } from "node:module";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { mountHttp } from "../web/app/server/actions/http.mjs";
import { createIdempotencyStore } from "../web/app/server/actions/idempotency.mjs";
import { memoryDriverCollection } from "./action-test-stores.mjs";
import { createSlateSaveCore, TOUCH_WINDOW } from "../web/app/server/slate-save-core.mjs";
import { createSlateReader } from "../web/app/server/slate-read.mjs";
import { memoryMongo } from "./memory-mongo.mjs";

const { applyPlanToJSON } = createRequire(new URL("../web/app/package.json", import.meta.url))("slateboxjs/operations");

const note = (id, text, xPos = 100, yPos = 100) => ({
  options: { id, text, xPos, yPos, width: 180, height: 100, vectorPath: "rectangle", backgroundColor: "#7aa2c8" },
  relationships: { associations: [] },
});

let slates;
let events;
let core;
let runs;
let server;
let baseUrl;
const idempotencyRows = memoryDriverCollection();

before(() => {
  const app = express();
  const registry = createAppRegistry({
    deps: {
      authorizeTokenForSlate: async () => ({
        slate: await slates.findOne({ _id: "slate-1" }),
        authorized: true,
        access: { role: "EDIT", canEdit: true, isOwner: true, linkRole: null, grantKey: null },
      }),
      readSlate: createSlateReader({
        listComments: async () => [],
        findPresentation: async () => null,
        appOrigin: () => "https://app.example",
        embedOrigin: () => "https://api.example",
      }),
      applySlateOperationPlanToJSON: applyPlanToJSON,
      // Each test makes its own stores; the action reads the core through this stand-in.
      saveCore: {
        save: (request) => core.save(request),
        create: (request) => core.create(request),
        check: (request) => core.check(request),
      },
      operationRuns: {
        async findOneAsync(selector) {
          return runs.find((run) => run.tokenId === selector.tokenId && run.idempotencyKey === selector.idempotencyKey);
        },
        async insertAsync(run) {
          runs.push(run);
        },
      },
    },
    idempotency: createIdempotencyStore({ collection: idempotencyRows }),
    now: () => 2000,
  });
  mountHttp(app, registry, {
    express,
    authenticate: async (req) => {
      const raw = req.get("authorization")?.replace(/^Bearer\s+/i, "");
      return raw ? { kind: "agent", tokenId: `token-${raw}`, userId: "owner", tokenName: raw, scopes: ["slates:read", "slates:write"] } : null;
    },
  });
  server = app.listen(0);
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(async () => {
  slates = memoryMongo();
  events = memoryMongo();
  let t = 1000;
  core = createSlateSaveCore({ slates, events, now: () => t++ });
  runs = [];
  idempotencyRows.docs.clear();
  await core.create({
    row: { _id: "slate-1", shareId: "demo", userId: "owner", options: { name: "Plan", description: "" }, nodes: [note("a", "Budget"), note("b", "Hiring", 400), note("c", "Launch", 700)] },
    actor: { kind: "person", userId: "owner" },
    source: "create",
  }); // revision 1
});

const stored = async () => slates.findOne({ _id: "slate-1" });
const textOf = async (id) => (await stored()).nodes.find((n) => n.options.id === id)?.options.text;

// The person's browser: saves what it changed on the slate as stored (a patch), naming no revision.
const personSaves = (change) =>
  core.save({
    slateId: "slate-1",
    actor: { kind: "person", userId: "owner" },
    source: "autosave",
    build: (current) => ({ set: { nodes: change(structuredClone(current.nodes)) } }),
  });
const personEdits = (id, options) => personSaves((nodes) => nodes.map((n) => (n.options.id === id ? { ...n, options: { ...n.options, ...options } } : n)));
const personDeletes = (id) => personSaves((nodes) => nodes.filter((n) => n.options.id !== id));

async function agentSaves(token, expectedRevision, operations, { preview = false } = {}) {
  const response = await fetch(`${baseUrl}/api/v1/slates/demo/operations`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ plan: { message: "Edited.", operations }, expectedRevision, ...(preview ? { mode: "preview" } : {}) }),
  });
  return { status: response.status, body: await response.json() };
}
const setText = (id, text) => ({ kind: "update_nodes", target: { ids: [id] }, changes: { text } });

test("disjoint edits: an agent's edit on an older revision is applied on top of the person's newer edit, which stays", async () => {
  const read = (await stored()).revision; // the agent reads revision 1
  await personEdits("a", { text: "Budget (person)" }); // revision 2
  const saved = await agentSaves("planner", read, [setText("b", "Hiring (agent)")]);
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  assert.equal(saved.body.revision, 3);
  assert.match(saved.body.message, /^Edited\. Applied on top of newer changes: the slate was at revision 2, not 1/);
  assert.equal(await textOf("a"), "Budget (person)");
  assert.equal(await textOf("b"), "Hiring (agent)");
  // An edit on the revision it read says nothing about newer changes.
  const fresh = await agentSaves("planner", 3, [setText("c", "Launch (agent)")]);
  assert.equal(fresh.status, 201);
  assert.equal(fresh.body.message, "Edited.");
});

test("overlapping edits: the same note's text changed since refuses the whole edit, naming the note, and nothing is saved", async () => {
  await personEdits("a", { text: "Budget (person)" }); // revision 2
  const refused = await agentSaves("planner", 1, [setText("a", "Budget (agent)"), setText("b", "Hiring (agent)")]);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error.code, "slate_changed");
  assert.deepEqual(refused.body.error.details.notes, ["a"]);
  assert.equal(refused.body.error.details.revision, 2);
  assert.match(refused.body.error.message, /since revision 1, someone else changed note "Budget \(person\)" \(a\)/);
  assert.match(refused.body.error.message, /get_slate/);
  assert.equal(await textOf("a"), "Budget (person)");
  assert.equal(await textOf("b"), "Hiring");
  assert.equal((await stored()).revision, 2);
  // Another field of the same note (the person only moved it) does not conflict.
  await personEdits("b", { xPos: 999 }); // revision 3
  const text = await agentSaves("planner", 2, [setText("b", "Hiring (agent)")]);
  assert.equal(text.status, 201, JSON.stringify(text.body));
  assert.equal((await stored()).nodes.find((n) => n.options.id === "b").options.xPos, 999);
});

test("deleted target: a note someone deleted since is refused by name, whether the plan names it alone or with others", async () => {
  await personDeletes("c"); // revision 2
  const alone = await agentSaves("planner", 1, [setText("c", "Launch (agent)")]);
  assert.equal(alone.status, 409, JSON.stringify(alone.body));
  assert.equal(alone.body.error.code, "slate_changed");
  assert.deepEqual(alone.body.error.details.notes, ["c"]);
  assert.match(alone.body.error.message, /someone else deleted note c, which this edit changes too\. Read the slate again with get_slate/);
  // Named beside a note that is still there: refused too, never applied to half its targets.
  const mixed = await agentSaves("planner", 1, [{ kind: "update_nodes", target: { ids: ["b", "c"] }, changes: { text: "Both" } }]);
  assert.equal(mixed.status, 409, JSON.stringify(mixed.body));
  assert.deepEqual(mixed.body.error.details.notes, ["c"]);
  assert.equal(await textOf("b"), "Hiring");
  // A preview names the same conflict.
  const preview = await agentSaves("planner", 1, [setText("c", "Launch (agent)")], { preview: true });
  assert.equal(preview.status, 409, JSON.stringify(preview.body));
  assert.deepEqual(preview.body.error.details.notes, ["c"]);
  // From the revision after the delete, the refusal is the engine's own (the note is not on the slate).
  const after = await agentSaves("planner", 2, [setText("c", "Launch (agent)")]);
  assert.equal(after.body.error.code, "invalid_operation_plan");
});

test("two agents: the second agent's edit made on the same read lands on top of the first's when they touch different notes", async () => {
  const first = await agentSaves("planner", 1, [setText("a", "Budget (planner)")]);
  assert.equal(first.status, 201);
  const second = await agentSaves("writer", 1, [setText("c", "Launch (writer)"), { kind: "add_nodes", shape: "rectangle", text: "Risks", count: 1, placement: { relativeTo: "b", direction: "below" } }]);
  assert.equal(second.status, 201, JSON.stringify(second.body));
  assert.equal(await textOf("a"), "Budget (planner)");
  assert.equal(await textOf("c"), "Launch (writer)");
  const third = await agentSaves("writer", 1, [setText("a", "Budget (writer)")]);
  assert.equal(third.status, 409);
  assert.deepEqual(third.body.error.details.notes, ["a"]);
});

test("a busy slate: past the remembered window, adds always land and edits are checked against the event log", async () => {
  // An agent sent expectedRevision 0 with notes to add (PROD 2026-12-12: refused as "changed a lot").
  const added = await agentSaves("planner", 0, [{ kind: "add_nodes", shape: "rectangle", text: "Goal", count: 1 }]);
  assert.equal(added.status, 201, JSON.stringify(added.body));
  const read = (await stored()).revision;
  for (let i = 0; i < TOUCH_WINDOW + 5; i += 1) await personEdits("a", { xPos: 100 + i });
  const untouched = await agentSaves("planner", read, [setText("b", "Hiring (agent)")]);
  assert.equal(untouched.status, 201, JSON.stringify(untouched.body));
  const moved = await agentSaves("planner", read, [{ kind: "update_nodes", target: { ids: ["a"] }, changes: { x: 5 } }]);
  assert.equal(moved.status, 409, JSON.stringify(moved.body));
  assert.deepEqual(moved.body.error.details.notes, ["a"]);
  assert.equal((await stored()).nodes.find((n) => n.options.id === "a").options.xPos, 100 + TOUCH_WINDOW + 4);
});
