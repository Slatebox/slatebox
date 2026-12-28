// An import is taken back as the caller's other edits are (slates.undo, undo_my_edit). It matters most for a diagram
// synced onto its slate (import_mermaid with sync), which removes the notes the diagram dropped at once, asking
// nobody: undo_my_edit brings them back, their lines, look and place in the stack included, for an agent whose own
// edits are only suggested too (Slatebox Cloud). What someone changed since stays, and is listed.
import assert from "node:assert/strict";
import express from "express";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema, GetPromptRequestSchema, ListPromptsRequestSchema, ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { DIRECTORY_PATH } from "../web/app/server/mcp/directory.mjs";
import { mountMcp } from "../web/app/server/mcp/endpoint.mjs";
import { applyPlanToJSON, find, ids, letEditDirectly, lines, person, redo, sync, text, undo, without, world } from "./import-undo-world.mjs";
import { REMOVES } from "./connector-tools.mjs";

const sdk = {
  Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema,
  GetPromptRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema,
};
test("over /mcp/apps: a sync removes a note without asking, and undo_my_edit brings it and its line back", async (t) => {
  const w = world(t);
  const app = express();
  mountMcp(app, { express, sdk, registry: w.registry, manifest: w.exec.manifest, tools: renderExecTool(w.exec.manifest),
    authenticate: w.authenticate, appOrigin: "https://app.slatebox.test", version: "1.0",
    directory: { authenticate: w.authenticate, resourceMetadata: "https://app.slatebox.test/.well-known/oauth-protected-resource/mcp/apps" } });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { token } = await w.mint(["slates:read", "slates:write"]);
  const client = new Client({ name: "Test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}${DIRECTORY_PATH}`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  t.after(() => client.close());
  const call = async (name, args) => (await client.callTool({ name, arguments: args })).structuredContent;

  const before = structuredClone(find(w, "second").options);
  const base = (await call("export_mermaid", { shareId: "demo", canonical: true })).result.mermaid;
  const synced = await call("import_mermaid", { shareId: "demo", sync: true, base, mermaid: without(base, "second") });
  assert.equal(synced.status, "completed", JSON.stringify(synced));
  assert.deepEqual(synced.result.deleted, ["second"]);
  assert.deepEqual(ids(w), ["welcome"]);
  assert.deepEqual(lines(w), []);

  const undone = await call("undo_my_edit", { shareId: "demo" });
  assert.equal(undone.status, "completed", JSON.stringify(undone));
  assert.deepEqual(undone.result.left ?? [], []);
  assert.deepEqual(ids(w), ["welcome", "second"]);
  assert.deepEqual(lines(w), ["welcome->second"]);
  const after = find(w, "second").options;
  for (const key of ["text", "xPos", "yPos", "width", "height"]) assert.equal(after[key], before[key], key);
});

test("undo, redo and undo again of a sync: words, notes and lines each go both ways, as one step", async (t) => {
  const w = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const base = await text(w, agent);
  const at = w.slate("demo").revision ?? 0;
  await sync(w, agent, base, without(base, "second").replace("Welcome!", "Hello") + '\n  third["Third"]\n  welcome --> third\n');
  assert.deepEqual(ids(w), ["welcome", "third"]);
  const back = await undo(w, agent);
  assert.deepEqual(back.body.left, []);
  assert.deepEqual([ids(w), lines(w), find(w, "welcome").options.text], [["welcome", "second"], ["welcome->second"], "Welcome!"]);
  assert.equal(w.slate("demo").revision, at + 2, "one save each way");
  assert.deepEqual((await redo(w, agent)).body.left, []);
  assert.deepEqual([ids(w), lines(w), find(w, "welcome").options.text], [["welcome", "third"], ["welcome->third"], "Hello"]);
  await undo(w, agent);
  assert.deepEqual([ids(w), lines(w)], [["welcome", "second"], ["welcome->second"]]);
  await assert.rejects(undo(w, agent), { status: 409, code: "needs_direct_edit" });
});

test("a person changed the slate in between: what can't go back is left as they left it and said, the rest goes back", async (t) => {
  const w = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const base = await text(w, agent);
  await sync(w, agent, base, without(base, "second").replace("Welcome!", "Hello"));
  // Meanwhile somebody rewords the note the sync reworded.
  find(w, "welcome").options.text = "Hello, team";
  const back = await undo(w, agent);
  assert.deepEqual(back.body.left, [{ kind: "note", id: "welcome", key: "text", reason: "changed since by someone else" }]);
  assert.deepEqual([ids(w), lines(w), find(w, "welcome").options.text], [["welcome", "second"], ["welcome->second"], "Hello, team"]);

  // Again, and this time somebody removes the note at the line's other end: the note comes back without that line.
  const now = await text(w, agent);
  await sync(w, agent, now, without(now, "second"));
  w.slate("demo").nodes = w.slate("demo").nodes.filter((node) => node.options.id !== "welcome");
  const again = await undo(w, agent);
  assert.deepEqual(again.body.left, [{ kind: "connection", id: "welcome->second", reason: "a note at its end was removed since" }]);
  assert.deepEqual([ids(w), lines(w)], [["second"], []]);
});

test("a note somebody drew again by the same id is left as it is", async (t) => {
  const w = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const base = await text(w, agent);
  await sync(w, agent, base, without(base, "second"));
  w.slate("demo").nodes.push({ options: { id: "second", text: "Mine now", xPos: 0, yPos: 500, width: 100, height: 100 }, relationships: { associations: [] } });
  const back = await undo(w, agent);
  assert.deepEqual(back.body.left.map(({ kind, id }) => [kind, id]), [["note", "second"]]);
  assert.equal(find(w, "second").options.text, "Mine now");
});

test("a frame a sync removed comes back behind its notes, and behind one put in its place since", async (t) => {
  const w = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const box = (id, x, y, width, height, extra = {}) => ({ options: { id, text: id, xPos: x, yPos: y, width, height, ...extra }, relationships: { associations: [] } });
  w.slate("demo").nodes = [box("paper", -200, -200, 2000, 1000, { isLocked: true }), box("team", 0, 0, 600, 400), box("one", 50, 80, 180, 100), box("two", 300, 80, 180, 100), box("pin", 465, 90, 40, 30), box("far", 1000, 0, 180, 100)];
  const base = await text(w, agent);
  assert.match(base, /subgraph team/);
  // The subgraph's own two lines go; its notes stay, straight in the paper.
  const flat = base.split("\n");
  const at = flat.findIndex((line) => /subgraph team/.test(line));
  flat.splice(flat.findIndex((line, k) => k > at && line.trim() === "end"), 1);
  flat.splice(at, 1);
  const synced = await sync(w, agent, base, flat.join("\n"));
  assert.deepEqual(synced.body.deleted, ["team"], JSON.stringify(synced.body));
  w.slate("demo").nodes.push(box("new", 400, 250, 100, 80));
  const back = await undo(w, agent);
  assert.deepEqual(back.body.left, []);
  const order = ids(w);
  for (const id of ["one", "two", "pin", "new"]) assert.ok(order.indexOf("team") < order.indexOf(id), `team lies under ${id}: ${order}`);
  assert.ok(order.indexOf("paper") < order.indexOf("team"), "and over what it lay on");
  assert.ok(order.indexOf("two") < order.indexOf("pin"), "their own order is kept");
});

test("a sync's undo is exact: a database's outline, a picture on a note, a pinned line and a line to no note are stored as they were", async (t) => {
  const w = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  await w.registry.run(person, "slates.importMermaid", { shareId: "demo", mermaid: 'flowchart LR\n  store[("Orders")] --> shop["Shop"]\n' });
  const drawn = applyPlanToJSON(w.slate("demo"), { message: "Things people add", operations: [
    { kind: "connect_nodes", from: { ids: ["shop"] }, to: { ids: ["welcome"] }, ids: ["pinned"], style: { label: "sells", lineDash: "dashed" } },
    { kind: "update_connections", connectionIds: ["pinned"], changes: { fromEnd: "right" } },
    { kind: "connect_nodes", from: { ids: ["shop"] }, to: { point: { x: 1500, y: 700 } }, ids: ["loose"] },
  ] });
  w.slate("demo").nodes = drawn.slate.nodes;
  // What a person can set and no plan has a key for: a picture filling the note.
  Object.assign(find(w, "shop").options, { image: { url: "https://example.test/shop.png", w: 400, h: 300 } });
  const was = structuredClone(w.slate("demo").nodes);
  const base = await text(w, agent);
  const synced = await sync(w, agent, base, 'flowchart LR\n  welcome["Welcome!"]\n  second["Second"]\n  welcome --> second\n');
  assert.ok(["store", "shop"].every((id) => synced.body.deleted.includes(id)), JSON.stringify(synced.body.deleted));
  const back = await undo(w, agent);
  assert.deepEqual(back.body.left, []);
  assert.deepEqual(ids(w).sort(), was.map((node) => node.options.id).sort());
  assert.deepEqual(lines(w).sort(), was.flatMap((node) => node.relationships.associations.map((line) => line.id)).sort());
  for (const node of was) assert.deepEqual(find(w, node.options.id), node);
  assert.deepEqual((await redo(w, agent)).body.left, [], "and the sync can be made again");
  assert.ok(!ids(w).includes("store"));
});

test("a sync that removes more notes than one plan holds comes back whole: one save, drawn on open canvases in plans of at most 50", async (t) => {
  const w = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const many = Array.from({ length: 70 }, (_, k) => `  n${k}["Note ${k}"] --> n${k + 1}["Note ${k + 1}"]`);
  const drawn = `flowchart LR\n${many.join("\n")}\n`;
  await w.registry.run(person, "slates.importMermaid", { shareId: "demo", mermaid: drawn });
  const base = await text(w, agent);
  const whole = structuredClone(w.slate("demo").nodes);
  await sync(w, agent, base, 'flowchart LR\n  welcome["Welcome!"]\n');
  assert.deepEqual(ids(w), ["welcome"]);
  const shown = structuredClone(w.slate("demo").nodes);
  const [at, runs] = [w.slate("demo").revision, w.runRows.docs().length];
  const back = await undo(w, agent);
  assert.deepEqual(back.body.left, []);
  assert.equal(w.slate("demo").revision, at + 1);
  assert.deepEqual(ids(w).sort(), whole.map((node) => node.options.id).sort());
  assert.equal(lines(w).length, 71);
  const sent = w.runRows.docs().slice(runs).sort((a, b) => a.createdAt - b.createdAt);
  assert.ok(sent.length > 1 && sent.every((run) => run.plan.operations.length <= 50 && run.stepOf?.undo && !run.undoable));
  let canvas = { options: {}, nodes: shown };
  for (const run of sent) canvas = applyPlanToJSON(canvas, run.plan, { replay: true }).slate;
  assert.deepEqual(canvas.nodes.map((node) => node.options.id), ids(w), "an open canvas ends as the slate was saved");
});

test("an import's undo is the caller's own only, stops while people paused agents, and asks before it removes what the import drew", async (t) => {
  const w = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const other = await w.principalFor(["slates:read", "slates:write"]);
  const base = await text(w, agent);
  await sync(w, agent, base, without(base, "second"));
  await assert.rejects(undo(w, other), { status: 409, code: "needs_direct_edit" });
  await w.registry.run(person, "agents.control", { shareId: "demo", paused: true });
  await assert.rejects(undo(w, agent), { status: 423, code: "agents_paused" });
  await w.registry.run(person, "agents.control", { shareId: "demo", paused: false });
  // Bringing notes back removes nothing, so it is not held.
  assert.equal((await w.exec.gate.directCall(agent, "slates.undo", { shareId: "demo" })).status, 200);
  assert.deepEqual(ids(w), ["welcome", "second"]);
  // Taking back a drawing removes its notes: held, as any undo that removes something is.
  await letEditDirectly(w, agent); // (its import is saved then, not suggested)
  await w.registry.run(agent, "slates.importMermaid", { shareId: "demo", mermaid: "flowchart LR\n  x --> y\n" });
  await assert.rejects(w.exec.gate.directCall(agent, "slates.undo", { shareId: "demo" }), { code: "confirmation_required" });
  assert.equal(ids(w).length, 4);
});

test("a sync that changes nothing leaves nothing to take back, and never asks", async (t) => {
  const w = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  const base = await text(w, agent);
  assert.equal((await w.exec.gate.directCall(agent, "slates.importMermaid", { shareId: "demo", sync: true, base, mermaid: base })).status, 200);
  await assert.rejects(undo(w, agent), { code: "needs_direct_edit" });
  assert.equal((await w.exec.gate.directCall(agent, "slates.importMermaid", { shareId: "demo", sync: true, base, mermaid: without(base, "second") })).status, 201, "no confirmation: the round trip syncs on every save");
});

// What these three take from a slate, undo_my_edit brings back, and docs/connector-tools.md says so.
test("what an agent takes comes back: after a sync, a new shape or an edit, undo leaves the slate as it was", async (t) => {
  const w = world(t);
  w.deps.shapes = { resolve: async (_who, shape) => ({ builtin: shape }), library: { used: async () => {} } };
  w.deps.loadUser = async (id) => ({ _id: id, orgId: null });
  const agent = await w.principalFor(["slates:read", "slates:write"]);
  await w.registry.run(person, "slates.importMermaid", { shareId: "demo", mermaid: 'flowchart LR\n  store[("Orders")] --> shop["Shop"]\n' });
  const run = async (method, input) => (await w.registry.run(agent, method, { shareId: "demo", ...input })).body;
  const tries = {
    import_mermaid: async () => sync(w, agent, await text(w, agent), without(await text(w, agent), "store")),
    // saved at once for every agent, as an import is, so its undo needs no direct edits either
    apply_shape: () => run("shapes.apply", { ids: ["shop"], shape: "ellipse" }),
    edit_slate: async () => {
      w.deps.suggestions = null; // an edit saved to the slate, not suggested
      return run("slates.applyOperations", { expectedRevision: w.slate("demo").revision, plan: { message: "Remove the shop", operations: [{ kind: "delete_nodes", target: { ids: ["shop"] } }] } });
    },
  };
  const inOrder = () => structuredClone(w.slate("demo").nodes).sort((a, b) => a.options.id.localeCompare(b.options.id));
  for (const [name, change] of Object.entries(tries)) {
    assert.match(REMOVES[name].back, /`undo_my_edit`/);
    const before = inOrder();
    await change();
    assert.notDeepEqual(inOrder(), before, name);
    assert.deepEqual((await undo(w, agent)).body.left, [], name);
    assert.deepEqual(inOrder(), before, name);
  }
});
