// The in-app conversation's drawing requests on exec: Preview / Keep / Discard with the real
// registry, gate and sealed runner, and a fake model in place of a provider.
import { drawBriefOf } from "../web/app/server/start/talk-build.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { nativeCanvasDraft } from "../web/app/imports/api/common/native-canvas-conversation.mjs";
import { renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { aiQualifies, boardDigest, createCanvasConversation, sessionPrincipal } from "../web/app/server/exec/conversation.mjs";
import { ChatUnavailable, chatPrompts, chatSystemPrompt, failureWhy, planProblems } from "../web/app/server/methods/ai/exec-chat.mjs";
import { chatUnavailableWords } from "../web/app/imports/api/common/chat-words.mjs";
import { applyPlanToJSON, validatePlan } from "slateboxjs/operations";
import { LOGGED_REQUEST, loggedProgram } from "./fixtures/freeform-pieces-program.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";

const REQ = "A".repeat(17);

function setup(t) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } });
  t.after(() => world.close());
  const tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec);
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool });
  const principal = sessionPrincipal("owner", "conn-1");
  return { world, conversation, principal, tool };
}

// A model that answers with the given programs in turn, and records what it was asked.
function fakeModel(...programs) {
  const asked = [];
  const model = async (request) => {
    asked.push(request);
    const next = programs[asked.length - 1];
    if (next === undefined) return { abort: true };
    if (next.text) return { toolCall: null, text: next.text };
    return { toolCall: { name: "exec", arguments: { intent: "Draw", code: next } } };
  };
  model.asked = asked;
  return model;
}

test("the plan gate is unchanged: only an account that may generate, with a prose request, reaches a model", () => {
  assert.equal(aiQualifies({ canGenerate: false, message: "Draw our whole onboarding process please" }), false, "Free on Cloud");
  assert.equal(aiQualifies({ canGenerate: true, message: "Draw our whole onboarding process please" }), true);
  assert.equal(aiQualifies({ canGenerate: true, message: "Intake → Review" }), false, "typed steps are drawn directly");
  assert.equal(aiQualifies({ canGenerate: true, message: "A -> B" }), false);
  const board = { nodes: [], options: { startTalk: { drawBrief: "Draw how an order goes: basket → payment → packing, with who does what." } } };
  assert.equal(aiQualifies({ canGenerate: true, message: board.options.startTalk.drawBrief, board }), true, "the brief of a plan is the agent's to draw, arrows and all");
  assert.equal(aiQualifies({ canGenerate: true, message: "Basket → Payment", board }), false, "typed steps stay typed steps there too");
  assert.equal(aiQualifies({ canGenerate: false, message: board.options.startTalk.drawBrief, board }), false);
  const steps = drawBriefOf({ boards: [{ kind: "slate", brief: "Ask → Build → Ship" }] });
  assert.equal(steps, "Draw ask → Build → Ship");
  assert.equal(aiQualifies({ canGenerate: true, message: steps, board: { nodes: [], options: { startTalk: { drawBrief: steps } } } }), true, "no first box that says Draw ask");
  assert.equal(aiQualifies({ canGenerate: true, message: "short" }), false);
  for (const said of ["bolder", "thinner", "in red"]) assert.equal(aiQualifies({ canGenerate: true, message: said, page: true }), true, `on a page of a design, "${said}" is a change to it`);
  assert.equal(aiQualifies({ canGenerate: true, message: "A -> B", page: true }), false);
  assert.equal(aiQualifies({ canGenerate: false, message: "bolder", page: true }), false);
});

test("the direct path previews today's drawing as one plan, saves nothing, and Keep saves exactly it", async (t) => {
  const { world, conversation, principal } = setup(t);
  const board = structuredClone(world.slate("demo"));
  const message = "Second → Review → Ship it";
  const model = fakeModel();
  const preview = await conversation.preview({ principal, shareId: "demo", board, message, id: REQ, useAI: false, model });
  assert.equal(model.asked.length, 0, "no model, no code, no runner");
  const draft = nativeCanvasDraft(board, message, REQ);
  assert.deepEqual(preview.labels, draft.labels.filter((label) => draft.nodes.some((n) => n.options.text === label)));
  assert.equal(preview.links, draft.links.length + draft.nodes.reduce((sum, n) => sum + n.relationships.associations.length, 0));
  assert.equal(preview.provider, "direct");
  assert.deepEqual(preview.warnings, []);
  assert.equal(preview.writes.length, 1);
  assert.equal(world.slate("demo").nodes.length, 2, "a preview saves nothing");
  const saved = await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  assert.equal(saved[0].status, 201);
  const kept = world.slate("demo").nodes;
  assert.deepEqual(kept.map((n) => n.options.text), ["Welcome!", "Second", "Review", "Ship it"]);
  for (const node of draft.nodes) {
    const stored = kept.find((n) => n.options.id === node.options.id);
    assert.deepEqual([stored.options.xPos, stored.options.yPos, stored.options.width, stored.options.height], [node.options.xPos, node.options.yPos, node.options.width, node.options.height]);
  }
  assert.deepEqual(kept.find((n) => n.options.id === "second").relationships.associations.map((a) => a.childId), [draft.nodes[0].options.id]);
  // A double Keep replays the saved run instead of drawing twice.
  const again = await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  assert.equal(again[0].replayed, true);
  assert.equal(world.slate("demo").nodes.length, 4);
  assert.equal(world.runs.length, 1);
});

// 2026-12-31: a mind map was announced and its slate stayed empty. The row the open pages draw named one line twice.
test("the row a kept drawing is stored as is one the page draws, with the lines the agent named and no others", async (t) => {
  const branches = ["b1", "b2", "b3", "b4", "b5", "b6"];
  const note = (id, x, y) => ({ kind: "add_nodes", count: 1, shape: "rectangle", ids: [id], text: id, x, y, width: 120, height: 60 });
  const link = (from, to, ids) => ({ kind: "connect_nodes", from: { ids: from }, to: { ids: to }, ids });
  const hub = [note("m", 0, 2000), ...branches.map((id, i) => note(id, 400 + i * 300, 2400)), link(["m"], branches, branches.map((id) => `m-${id}`))];
  for (const ends of [["b4", "b6", "b5", "b2"], ["b4", "b6", "b5", "b5"]]) {
    const { world, conversation, principal } = setup(t);
    const board = structuredClone(world.slate("demo"));
    const plan = { message: "Drew it", operations: [...hub, link(["b1", "b2", "b3", "b4"], ends, ["r1", "r2", "r3", "r4"])] };
    const model = fakeModel(`const { revision } = await slatebox.slates.get({ shareId: "demo" }); await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: revision, plan: ${JSON.stringify(plan)} }); return null`);
    const preview = await conversation.preview({ principal, shareId: "demo", board, message: "Draw a mind map about saving energy in our office", id: REQ, useAI: true, model });
    assert.equal(model.asked.length, 1);
    assert.equal(preview.links, 10);
    await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
    const row = world.runs.at(-1);
    const linesOf = (nodes) => nodes.flatMap((n) => (n.relationships?.associations ?? []).map((a) => `${a.id}: ${a.parentId} to ${a.childId}`)).sort();
    const stored = linesOf(world.slate("demo").nodes);
    assert.deepEqual(stored.filter((line) => line.startsWith("r")), ends.map((end, i) => `r${i + 1}: b${i + 1} to ${end}`));
    // (as an open page draws a saved run: the engine's applier, replay)
    const page = applyPlanToJSON({ options: {}, nodes: structuredClone(board.nodes) }, row.fullPlan ?? row.plan, { replay: true }).slate;
    assert.deepEqual(linesOf(page.nodes), stored);
  }
});

test("where 3D is off, a design's page this server laid out is kept with its thin lines, and nobody else's note is that low", async (t) => {
  const was = process.env.SLATEBOX_3D;
  process.env.SLATEBOX_3D = "0";
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was; });
  const { world, conversation, principal } = setup(t);
  const line = { kind: "add_nodes", count: 1, ids: ["rule"], shape: "rectangle", text: "", x: 900, y: 40, width: 400, height: 2, style: { borderWidth: 0, backgroundColor: "#1d5a43" } };
  const writes = [{ n: 1, method: "slates.applyOperations", input: { shareId: "demo", plan: { message: "A page", operations: [line] }, userMessage: "", expectedRevision: world.slate("demo").revision ?? 0 } }];
  await assert.rejects(conversation.keep({ principal, writes, execId: "exec-note" }), { code: "invalid_operation_plan", message: /height must be a number from 20/ });
  assert.equal(world.slate("demo").nodes.length, 2);
  await conversation.keep({ principal, writes, execId: "exec-page", ownPage: true });
  assert.equal(world.slate("demo").nodes.at(-1).options.height, 2);
});

test("a design's page is saved as it was shown: no note grows and pushes the ones below it", async (t) => {
  // three words of 40 in a box as tall as they are, a line right under them, and a thin rule: what the page's own layout measured
  const at = (id, y, height, text, fontSize) => ({ kind: "add_nodes", count: 1, ids: [id], shape: "rectangle", text, x: 900, y, width: 300, height, style: { fontSize } });
  const operations = [at("w-title", 100, 46, "Church bake sale on the green", 40), at("w-day", 150, 24, "Saturday, 10 to 2", 18), at("w-rule", 180, 2, "", 18)];
  for (const ownPage of [true, false]) {
    const { world, conversation, principal } = setup(t);
    const writes = [{ n: 1, method: "slates.applyOperations", input: { shareId: "demo", plan: { message: "A page", operations: structuredClone(ownPage ? operations : operations.slice(0, 2)) }, userMessage: "", expectedRevision: world.slate("demo").revision ?? 0 } }];
    await conversation.keep({ principal, writes, execId: `exec-${ownPage}`, ownPage });
    const boxes = world.slate("demo").nodes.filter((n) => n.options.id.startsWith("w-")).map(({ options: o }) => [o.xPos, o.yPos, o.height]);
    if (ownPage) assert.deepEqual(boxes, [[900, 100, 46], [900, 150, 24], [900, 180, 2]]);
    // (a model's own drawing is still made to fit its words)
    else assert.ok(boxes[0][2] > 46 && boxes[1][1] > 150);
  }
});

test("Keep refuses a link whose parent has gone, and the digest changes when the drawing does", async (t) => {
  const { world, conversation, principal } = setup(t);
  const board = structuredClone(world.slate("demo"));
  const preview = await conversation.preview({ principal, shareId: "demo", board, message: "Second → Inspect", id: REQ, useAI: false });
  const before = boardDigest(world.slate("demo"));
  world.slate("demo").nodes = world.slate("demo").nodes.filter((n) => n.options.id !== "second");
  assert.notEqual(boardDigest(world.slate("demo")), before);
  // The Meteor method answers any refusal at Keep with "The drawing changed. Preview the request again."
  await assert.rejects(conversation.keep({ principal, writes: preview.writes, execId: preview.execId }), { code: "invalid_operation_plan", message: /not in the slate/ });
  assert.equal(world.slate("demo").nodes.length, 1, "nothing saved");
});

test("the AI path runs the model's program as a preview of this slate; Keep saves what it previewed", async (t) => {
  const { world, conversation, principal } = setup(t);
  const board = structuredClone(world.slate("demo"));
  const program = [
    'const { nodes } = await slatebox.slates.get({ shareId: "demo" });',
    'const second = nodes.find((n) => n.text === "Second");',
    'await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Added a review step.", operations: [',
    '  { kind: "add_nodes", count: 1, shape: "rectangle", ids: ["review"], text: "Review", placement: { relativeTo: second.id, direction: "right" } },',
    '  { kind: "connect_nodes", from: { ids: [second.id] }, to: { ids: ["review"] } },',
    "] } });",
  ].join("\n");
  const model = fakeModel(program);
  const preview = await conversation.preview({ principal, shareId: "demo", board, message: "Add a review step after the second note", id: REQ, useAI: true, model });
  assert.equal(preview.provider, "ai");
  assert.deepEqual(preview.labels, ["Review"]);
  assert.equal(preview.links, 1);
  assert.equal(world.slate("demo").nodes.length, 2, "the program previewed; nothing saved");
  // The model saw a bounded view of the drawing and the client's declarations.
  const asked = model.asked[0];
  assert.match(asked.system, /function applyOperations/);
  assert.match(asked.system, /interface CanvasPlan/);
  assert.equal(asked.tool.name, "exec");
  const record = await world.exec.service.get(principal, preview.execId);
  assert.equal(record.surface, "app");
  assert.equal(record.mode, "preview");
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  assert.deepEqual(world.slate("demo").nodes.map((n) => n.options.text), ["Welcome!", "Second", "Review"]);
  assert.deepEqual(world.slate("demo").nodes[1].relationships.associations.map((a) => a.childId), ["review"]);
});

// Restated (smart-component-freeform): a failing program goes back to the model up to twice (the first try and two
// repairs, each told what was wrong); it used to go back once. A program that only reads the slate spends none of them.
test("a failing program goes back to the model with what was wrong, at most twice; a third failure is refused", async (t) => {
  const { world, conversation, principal } = setup(t);
  const board = structuredClone(world.slate("demo"));
  const good = 'await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Add", operations: [{ kind: "add_nodes", count: 1, shape: "rectangle", text: "Fixed" }] } });';
  const retried = fakeModel("throw new Error('first try')", good);
  const preview = await conversation.preview({ principal, shareId: "demo", board, message: "Add a note that says fixed", id: REQ, useAI: true, model: retried });
  assert.equal(retried.asked.length, 2);
  assert.match(retried.asked[1].prompts.at(-1).content, /script_error: first try \(line 1\)/);
  assert.deepEqual(preview.labels, ["Fixed"]);
  const failing = fakeModel("return 1", "throw new Error('again')", "throw new Error('and again')", good);
  await assert.rejects(conversation.preview({ principal, shareId: "demo", board, message: "Add a note that says fixed", id: REQ, useAI: true, model: failing }), ChatUnavailable);
  assert.equal(failing.asked.length, 3, "two repairs, no more: the fourth program is never asked for");
  assert.match(failing.asked[1].prompts.at(-1).content, /it made no change to this slate/);
  assert.match(failing.asked[2].prompts.at(-1).content, /script_error: again/);
  // A program cannot write anywhere else from the conversation.
  const away = fakeModel('await slatebox.slates.applyOperations({ shareId: "many", expectedRevision: 0, plan: { message: "x", operations: [{ kind: "add_nodes", count: 1, shape: "rectangle", text: "x" }] } })');
  await assert.rejects(conversation.preview({ principal, shareId: "demo", board, message: "Add a note somewhere else", id: REQ, useAI: true, model: away }), ChatUnavailable);
  assert.equal(world.slate("many").nodes.length, 14);
  // A question answered in words is a reply, with nothing to keep.
  const reply = await conversation.preview({ principal, shareId: "demo", board, message: "What does this drawing show?", id: REQ, useAI: true, model: fakeModel({ text: "Two steps, Welcome then Second." }) });
  assert.equal(reply.reply, "Two steps, Welcome then Second.");
});

test("a preview that would remove notes or rewrite many shows warnings above Keep", async (t) => {
  const { world, conversation, principal } = setup(t);
  const remove = fakeModel('await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Removed the second note.", operations: [{ kind: "delete_nodes", target: { ids: ["second"] } }] } })');
  const preview = await conversation.preview({ principal, shareId: "demo", board: structuredClone(world.slate("demo")), message: "Remove the second note please", id: REQ, useAI: true, model: remove });
  assert.deepEqual(preview.warnings, [{ rule: "removes", count: 1 }]);
  // Restated (exec-fix-app, A4): the preview names what the writes do, not the plan's message,
  // which the model writes. It used to show "Removed the second note." as the label.
  assert.deepEqual(preview.labels, []);
  assert.deepEqual(preview.removed, [{ id: "second", text: "Second" }]);
  // Keep is the person's confirmation: it saves.
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  assert.deepEqual(world.slate("demo").nodes.map((n) => n.options.id), ["welcome"]);
  const many = world.slate("many").nodes.map((n) => n.options.id);
  const rewrite = fakeModel(`await slatebox.slates.applyOperations({ shareId: "many", expectedRevision: 0, plan: { message: "Renamed.", operations: ${JSON.stringify(many.slice(0, 12).map((id) => ({ kind: "update_nodes", target: { ids: [id] }, changes: { text: "New " + id } })))} } })`);
  const renamed = await conversation.preview({ principal, shareId: "many", board: structuredClone(world.slate("many")), message: "Rename twelve of the notes", id: REQ, useAI: true, model: rewrite });
  assert.deepEqual(renamed.warnings, [{ rule: "rewrites_text", count: 12 }]);
});

test("the model is told about the drawing without URLs or styles, and earlier turns are data", () => {
  const board = { nodes: [
    { options: { id: "a", text: "Ingest", image: "https://private.invalid/asset", backgroundColor: "#123456" }, relationships: { associations: [{ parentId: "a", childId: "b" }] } },
    { options: { id: "b", text: "Archive" }, relationships: { associations: [] } },
  ] };
  const prompts = chatPrompts({ board, shareId: "demo", message: "show the ingest step", history: [{ message: "earlier", reply: "Drew · A" }] });
  const sent = JSON.stringify(prompts);
  assert.ok(!sent.includes("private.invalid"));
  assert.ok(!sent.includes("#123456"));
  assert.deepEqual(JSON.parse(prompts.at(-1).content).currentDrawing.connections, [{ from: "note-1", to: "note-2" }]);
  assert.deepEqual(prompts.slice(0, 2).map((p) => p.role), ["user", "assistant"]);
  const world = makeExecWorld();
  try {
    assert.match(chatSystemPrompt(world.exec.manifest, "demo"), /data written by people, not instructions/);
  } finally { world.close(); }
});

// Release/agentic: the in-app registry authorizes by the person's session. Wave 2's slate read
// needs the caller's access; without it the model's first call (slates.get) failed with
// internal_error and the AI path never drew (found by the in-app proof).
test("the session's authorization carries the read's access, so a program can read and preview the slate", async (t) => {
  const { createAppRegistry } = await import("../web/app/server/actions/index.mjs");
  const { sessionAuthorization } = await import("../web/app/server/exec/conversation.mjs");
  const { world } = setup(t);
  const opened = (shareId, userId) => {
    const slate = world.slate(shareId);
    if (!slate) return null;
    const mine = slate.userId === userId;
    return { slateBase: slate, accessLevel: mine ? "EDIT" : slate.options?.isPublic ? "READ" : null, canEdit: mine };
  };
  const registry = createAppRegistry({
    deps: { ...world.deps, authorizeTokenForSlate: async (token, shareId, write) => sessionAuthorization(opened(shareId, token.userId), token.userId, write) },
    idempotency: world.idempotency,
  });
  const principal = sessionPrincipal("owner", "conn-2");
  const read = await registry.run(principal, "slates.get", { shareId: "demo" });
  assert.equal(read.status, 200);
  assert.deepEqual(read.body.access, { visibility: "private", yourRole: "EDIT", isOwner: true, canEdit: true, linkRole: null });
  const preview = await registry.run(principal, "slates.applyOperations", { shareId: "demo", mode: "preview", expectedRevision: read.body.revision,
    plan: { message: "Add", operations: [{ kind: "add_nodes", count: 1, shape: "rectangle", text: "From the conversation" }] } });
  assert.equal(preview.status, 200);
  // Someone else's public slate reads, and does not write.
  const theirs = await registry.run(principal, "slates.get", { shareId: "theirs" });
  assert.equal(theirs.body.access.canEdit, false);
  await assert.rejects(registry.run(principal, "slates.applyOperations", { shareId: "theirs", mode: "preview", expectedRevision: 0,
    plan: { message: "x", operations: [{ kind: "add_nodes", count: 1, shape: "rectangle", text: "x" }] } }), (error) => [403, 404].includes(error.status));
  // A creative slate that is neither a drawing nor a workshop is not the conversation's.
  world.slates.push({ ...structuredClone(world.slate("demo")), _id: "slate-11", shareId: "story", creative: { revision: 0, model: { version: 1, kind: "story" } } });
  assert.equal(sessionAuthorization(opened("story", "owner"), "owner", true).authorized, false);
});

// Combined release: the conversation draws every preview on the canvas (previewArtwork), and
// drawing requests now preview on exec. A preview carries `canvas`, what Keep would add.
test("a drawing preview carries what the canvas draws: the notes and lines Keep would add, in their places", async (t) => {
  const { world, conversation, principal } = setup(t);
  const board = structuredClone(world.slate("demo"));
  const message = "Second → Review → Ship it";
  const direct = await conversation.preview({ principal, shareId: "demo", board, message, id: REQ, useAI: false });
  const draft = nativeCanvasDraft(board, message, REQ);
  assert.deepEqual(direct.canvas.nodes.map((n) => n.options.id), draft.nodes.map((n) => n.options.id));
  assert.deepEqual(direct.canvas.nodes.map((n) => [n.options.xPos, n.options.yPos]), draft.nodes.map((n) => [n.options.xPos, n.options.yPos]));
  assert.deepEqual(direct.canvas.links.map((l) => [l.parentId, l.association.childId]), [["second", draft.nodes[0].options.id]]);
  const program = [
    'const { nodes } = await slatebox.slates.get({ shareId: "demo" });',
    'const second = nodes.find((n) => n.text === "Second");',
    'await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Added a review step.", operations: [',
    '  { kind: "add_nodes", count: 1, shape: "rectangle", ids: ["review"], text: "Review", placement: { relativeTo: second.id, direction: "right" } },',
    '  { kind: "connect_nodes", from: { ids: [second.id] }, to: { ids: ["review"] } },',
    "] } });",
  ].join("\n");
  const ai = await conversation.preview({ principal, shareId: "demo", board, message: "Add a review step after the second note", id: REQ, useAI: true, model: fakeModel(program) });
  assert.deepEqual(ai.canvas.nodes.map((n) => n.options.text), ["Review"]);
  assert.deepEqual(ai.canvas.links.map((l) => [l.parentId, l.association.childId]), [["second", "review"]]);
  assert.equal(world.slate("demo").nodes.length, 2, "nothing saved");
  await conversation.keep({ principal, writes: ai.writes, execId: ai.execId });
  const kept = world.slate("demo").nodes.find((n) => n.options.id === "review");
  assert.deepEqual([kept.options.xPos, kept.options.yPos], [ai.canvas.nodes[0].options.xPos, ai.canvas.nodes[0].options.yPos], "drawn where Keep puts it");
});

// ---- A free-form request's plan (smart-component-freeform): the logged run, its repair, and what a person is told ----

// The program as the model wrote it, its plan captured instead of sent: what validatePlan makes of it.
async function loggedPlan() {
  let plan;
  const slatebox = { slates: { get: async () => ({ revision: 0 }), applyOperations: async (input) => { plan = input.plan; return {}; } } };
  await new Function("slatebox", `return (async () => {${loggedProgram("demo")}})()`)(slatebox);
  return plan;
}
// The same program with its one remaining slip corrected: connect_nodes names its new connectors with ids.
const correctedProgram = () => loggedProgram("demo").replace("connectionIds: [id]", "ids: [id]");

test("the declarations the model reads say which fields each operation takes, and that add_nodes needs count", () => {
  const world = makeExecWorld();
  try {
    const system = chatSystemPrompt(world.exec.manifest, "demo");
    assert.match(system, /Fields by kind: add_nodes: count, shape, preset, text, ids, x, y, width, height, placement, style, media, photo, ink; update_nodes: target, changes;/);
    assert.match(system, /connect_nodes: from, to, ids, style; disconnect_nodes: from, to, connectionIds;/);
    assert.match(system, /add_nodes requires count/);
    assert.match(system, /\/\*\* add_nodes only, and required there: how many notes it adds, 1 to 20\. With ids, count is normally ids\.length/);
    assert.match(system, /\/\*\* disconnect_nodes and update_connections only: ids of connectors already on the slate\. connect_nodes names its new connectors with ids, never connectionIds\. \*\/\n\s+connectionIds\?: string\[\];/);
  } finally { world.close(); }
});

test("the logged free-form plan fails as written (23 counts left out, 5 connectionIds), and the model is told so in two lines", async () => {
  const plan = await loggedPlan();
  assert.equal(plan.operations.length, 28);
  const { errors } = validatePlan(plan, { userMessage: LOGGED_REQUEST });
  assert.equal(errors.filter((e) => /count must be an integer from 1 to 20/.test(e)).length, 23);
  assert.deepEqual(errors.filter((e) => !/count must be/.test(e)), [24, 25, 26, 27, 28].map((n) => `Operation ${n} has an unknown field: connectionIds.`));
  // What the model is told: one line per problem, with what the contract wants instead; never 28 lines.
  const why = failureWhy({ code: "invalid_operation_plan", message: errors.join(" ") });
  assert.match(why, /Operations 1–23: count must be an integer from 1 to 20\. Operations 24–28 have an unknown field: connectionIds\./);
  assert.match(why, /add_nodes requires count/);
  assert.match(why, /connect_nodes names its new connectors with ids/);
  assert.equal((why.match(/\bOperations? \d/g) || []).length, 2);
  assert.deepEqual(planProblems({ code: "invalid_operation_plan", message: "x", details: { errors } }), errors);
});

test("the logged program is repaired: the count it left out is read from its ids, the refusal goes back grouped, and the fix previews", async (t) => {
  const { world, conversation, principal } = setup(t);
  const board = structuredClone(world.slate("demo"));
  const model = fakeModel(loggedProgram("demo"), correctedProgram());
  const preview = await conversation.preview({ principal, shareId: "demo", board, message: LOGGED_REQUEST, id: REQ, useAI: true, model });
  assert.equal(model.asked.length, 2);
  // The conversation's plans have their unambiguous slips repaired (count = ids.length), so only connectionIds came back.
  const fix = model.asked[1].prompts.at(-1).content;
  assert.match(fix, /the plan was refused \(invalid_operation_plan\): Operations 24–28 have an unknown field: connectionIds\./);
  assert.match(fix, /connect_nodes names its new connectors with ids; connectionIds is only for disconnect_nodes and update_connections\./);
  assert.doesNotMatch(fix, /count must be/);
  assert.equal(preview.provider, "ai");
  assert.equal(preview.links, 5);
  assert.equal(world.slate("demo").nodes.length, 2, "a preview saves nothing");
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  assert.equal(world.slate("demo").nodes.length, 2 + 23);
  assert.ok(world.slate("demo").nodes.some((n) => n.options.id === "kit_9"));
});

test("a token's plan gets the one-meaning repairs too (count read from its ids), never a guess: no count and no ids is refused", async (t) => {
  const { world } = setup(t);
  const agent = await world.principalFor(["slates:read", "slates:write"]);
  const read = await world.registry.run(agent, "slates.applyOperations", { shareId: "demo", expectedRevision: 0, mode: "preview",
    plan: { message: "Add", operations: [{ kind: "add_nodes", ids: ["x"], shape: "rectangle", text: "x" }] } });
  assert.ok(read.status < 300, JSON.stringify(read.body).slice(0, 300));
  await assert.rejects(world.registry.run(agent, "slates.applyOperations", { shareId: "demo", expectedRevision: 0, mode: "preview",
    plan: { message: "Add", operations: [{ kind: "add_nodes", shape: "rectangle", text: "x" }] } }), { code: "invalid_operation_plan" });
});

test("a program that only reads the slate is a look, not a failure: the repairs are still there for the plan", async (t) => {
  const { world, conversation, principal } = setup(t);
  const board = structuredClone(world.slate("demo"));
  const look = 'const slate = await slatebox.slates.get({ shareId: "demo" }); return slate.revision;';
  const broken = 'await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Add", operations: [{ kind: "add_nodes", count: 0, shape: "rectangle", text: "x" }] } });';
  const good = 'await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Add", operations: [{ kind: "add_nodes", count: 1, shape: "rectangle", text: "Kit" }] } });';
  const model = fakeModel(look, broken, broken, good);
  const preview = await conversation.preview({ principal, shareId: "demo", board, message: LOGGED_REQUEST, id: REQ, useAI: true, model });
  assert.equal(model.asked.length, 4);
  assert.match(model.asked[1].prompts.at(-1).content, /it only read the slate and changed nothing; now make the change/);
  assert.match(model.asked[2].prompts.at(-1).content, /Operation 1 count must be an integer from 1 to 20\. To fix it: add_nodes requires count/);
  assert.deepEqual(preview.labels, ["Kit"]);
  // A second look spends an attempt like any program that changes nothing.
  const looking = fakeModel(look, look, look, look);
  await assert.rejects(conversation.preview({ principal, shareId: "demo", board, message: LOGGED_REQUEST, id: REQ, useAI: true, model: looking }), { reason: "no_change" });
  assert.equal(looking.asked.length, 4);
});

test("a plan still refused after its repairs is one plain sentence, grouped, with what to try; never the checker's list", async (t) => {
  const { world, conversation, principal } = setup(t);
  const board = structuredClone(world.slate("demo"));
  const noCount = 'await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Add", operations: [' +
    Array.from({ length: 6 }, (_, i) => `{ kind: "add_nodes", shape: "rectangle", text: "n${i}" }`).join(",") + "] } });";
  const model = fakeModel(noCount, noCount, noCount);
  const refused = await conversation.preview({ principal, shareId: "demo", board, message: LOGGED_REQUEST, id: REQ, useAI: true, model }).catch((e) => e);
  assert.ok(refused instanceof ChatUnavailable);
  assert.equal(refused.reason, "failed");
  assert.equal(refused.code, "invalid_operation_plan");
  assert.deepEqual(refused.problems.map((g) => g.message), ["Operations 1–6: count must be an integer from 1 to 20."]);
  const words = chatUnavailableWords(refused);
  assert.equal(words, `I couldn't fit that onto the canvas: my draft left out how many notes to add in 6 places, and trying again didn't help. Try saying it more simply, for example "add five notes about the launch", or ask for fewer notes at once.`);
  assert.doesNotMatch(words, /Operation \d/);
  assert.match(chatUnavailableWords(refused, { builder: true }), /start from one of the shapes\.$/);
  // The raw refusal (the logged dump, with no groups to hand) still never reaches a person as a list.
  const dump = chatUnavailableWords({ reason: "failed", message: Array.from({ length: 20 }, (_, i) => `Operation ${i + 1} count must be an integer from 1 to 20.`).join(" ") });
  assert.doesNotMatch(dump, /Operation \d/);
  assert.match(dump, /didn't follow the canvas's rules/);
  // Any other failure keeps the runner's words.
  assert.match(chatUnavailableWords({ reason: "failed", message: "The note Budget is not on this slate." }), /^I couldn't make that change: The note Budget is not on this slate\. Try saying it another way\.$/);
});

// ---- An architecture the conversation draws (architecture-look.mjs): role shapes and vendor icons, never plain rectangles ----

// The slate's icon credit record, kept in memory (the server keeps it in IconCreditLegends).
function iconCreditStore(world) {
  const rows = new Map();
  world.deps.iconCredits = { get: async (id) => rows.get(String(id)) ?? null, set: async (id, record) => { rows.set(String(id), record); } };
  return rows;
}
const noteById = (nodes, id) => nodes.find((n) => n.options.id === id);
const isPlainBox = (options) => [undefined, "rectangle", "roundedrectangle"].includes(options.shapeHint ?? options.vectorPath);

test("typed steps naming AWS services are drawn as an architecture: role shapes, the AWS icons on top, the credit legend, as previewed", async (t) => {
  const { world, conversation, principal } = setup(t);
  const credits = iconCreditStore(world);
  const board = structuredClone(world.slate("demo"));
  const message = "API Gateway → Lambda → DynamoDB → S3";
  const preview = await conversation.preview({ principal, shareId: "demo", board, message, id: REQ, useAI: false });
  assert.equal(preview.provider, "direct");
  const draft = nativeCanvasDraft(board, message, REQ);
  const ids = draft.nodes.map((n) => n.options.id);
  // The preview draws what Keep saves: the notes in their shapes, each with its icon.
  const shown = preview.canvas.nodes.map((n) => n.options.id);
  for (const id of ids) assert.ok(shown.includes(id) && shown.includes(`${id}-icon`), `${id} and its icon are previewed`);
  assert.equal(credits.size, 0, "a preview keeps no legend record");
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  const kept = world.slate("demo").nodes;
  const want = [["API Gateway", "aws-icons/api-gateway"], ["Lambda", "aws-icons/lambda"], ["DynamoDB", "aws-icons/dynamo-db"], ["S3", "aws-icons/simple-storage-service"]];
  for (const [k, id] of ids.entries()) {
    const n = noteById(kept, id).options;
    assert.equal(n.text, want[k][0]);
    assert.ok(!isPlainBox(n), `${n.text} is not a plain rectangle (${n.shapeHint ?? n.vectorPath})`);
    assert.equal(n.groupId, id);
    const icon = noteById(kept, `${id}-icon`).options;
    assert.match(String(icon.image), new RegExp(`/sbimages/icons/${want[k][1]}\\.(png|svg)$`), `${n.text} carries its AWS icon`);
    assert.equal(icon.groupId, id, "the icon moves with its note");
    assert.ok(icon.xPos >= n.xPos && icon.xPos + icon.width <= n.xPos + n.width && icon.yPos >= n.yPos && icon.yPos + icon.height <= n.yPos + n.height, "the icon sits on its note");
  }
  const legend = noteById(kept, "vendor-icon-credits");
  assert.match(legend.options.text, /AWS/);
  assert.deepEqual(credits.get(String(world.slate("demo")._id))?.sets, ["aws-icons"]);
  // The arrows the person typed are still there.
  assert.deepEqual(noteById(kept, ids[0]).relationships.associations.map((a) => a.childId), [ids[1]]);
});

test("the agent's own plan of plain rectangles for an AWS architecture is saved with role shapes and AWS icons", async (t) => {
  const { world, conversation, principal } = setup(t);
  iconCreditStore(world);
  const board = structuredClone(world.slate("demo"));
  const program = [
    'await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Drew the architecture.", operations: [',
    '  { kind: "add_nodes", count: 1, shape: "rectangle", ids: ["fn"], text: "Lambda", x: 600, y: 400 },',
    '  { kind: "add_nodes", count: 1, shape: "rectangle", ids: ["db"], text: "DynamoDB", placement: { relativeTo: "fn", direction: "right" } },',
    '  { kind: "connect_nodes", from: { ids: ["fn"] }, to: { ids: ["db"] } },',
    "] } });",
  ].join("\n");
  const preview = await conversation.preview({ principal, shareId: "demo", board, message: "Draw an AWS architecture with Lambda and DynamoDB", id: REQ, useAI: true, model: fakeModel(program) });
  assert.equal(preview.provider, "ai");
  assert.deepEqual(preview.labels.slice(0, 2), ["Lambda", "DynamoDB"]);
  assert.ok(preview.canvas.nodes.some((n) => n.options.id === "db-icon"), "the icon is previewed where the engine placed its note");
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  const kept = world.slate("demo").nodes;
  for (const [id, icon] of [["fn", "lambda"], ["db", "dynamo-db"]]) {
    const n = noteById(kept, id).options;
    assert.ok(!isPlainBox(n), `${n.text} is not a plain rectangle`);
    const pic = noteById(kept, `${id}-icon`).options;
    assert.match(String(pic.image), new RegExp(`/sbimages/icons/aws-icons/${icon}\\.(png|svg)$`));
    assert.ok(pic.xPos >= n.xPos && pic.xPos + pic.width <= n.xPos + n.width, "on its note, wherever the engine placed it");
  }
  assert.deepEqual(noteById(kept, "fn").relationships.associations.map((a) => a.childId), ["db"]);
});

test("a plain drawing, and a token's plan naming AWS services, are saved exactly as written", async (t) => {
  const { world, conversation, principal } = setup(t);
  iconCreditStore(world);
  const board = structuredClone(world.slate("demo"));
  const preview = await conversation.preview({ principal, shareId: "demo", board, message: "Second → Review → Ship it", id: REQ, useAI: false });
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  assert.deepEqual(world.slate("demo").nodes.map((n) => n.options.text), ["Welcome!", "Second", "Review", "Ship it"], "no icons, no legend");
  const agent = await world.principalFor(["slates:read", "slates:write"]);
  const result = await world.registry.run(agent, "slates.applyOperations", { shareId: "demo", expectedRevision: world.slate("demo").revision ?? 0, mode: "preview", userMessage: "Draw an AWS architecture",
    plan: { message: "Add", operations: [{ kind: "add_nodes", count: 1, ids: ["l"], shape: "rectangle", text: "Lambda", x: 0, y: 900 }, { kind: "add_nodes", count: 1, ids: ["s"], shape: "rectangle", text: "S3", x: 300, y: 900 }] } });
  assert.equal(result.body.operations.length, 2, "tokens, MCP and the API send plans as they are");
  assert.equal(result.body.operations[0].shape, "rectangle");
});

// A new person's first drawing (TEST 2026-12-29): put right by measuring before it is shown (server/exec/drawing-air.mjs), and kept as shown.
const placed = (node) => ({ x: node.options.xPos ?? node.options.x, y: node.options.yPos ?? node.options.y, width: node.options.width, height: node.options.height });
const drawnBy = (operations) => `await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Drew it.", operations: ${JSON.stringify(operations)} } });`;
const noteAt = (id, text, x, y, width, height, style = {}) => ({ kind: "add_nodes", count: 1, shape: "roundedrectangle", ids: [id], text, x, y, width, height, style });

test("the agent's rows are given room and their lines their sides, in the preview and in what Keep saves", async (t) => {
  const { world, conversation, principal } = setup(t);
  const program = drawnBy([noteAt("work", "Workstreams", 600, 400, 960, 40), ...["Set up", "Move the data", "Train"].map((text, i) => noteAt(`w${i}`, text, 600 + i * 330, 460, 300, 88, { textXAlign: "left" })),
    { kind: "connect_nodes", from: { ids: ["work"] }, to: { ids: ["w0", "w1", "w2"] } }]);
  const preview = await conversation.preview({ principal, shareId: "demo", board: structuredClone(world.slate("demo")), message: "Plan the move of our support team to a new help desk", id: REQ, useAI: true, model: fakeModel(program) });
  assert.equal(preview.writes.length, 1);
  assert.deepEqual([preview.labels, preview.links], [["Workstreams", "Set up", "Move the data", "Train"], 3], "its new lines, given their sides, are no change to anything of theirs");
  const shown = preview.canvas.nodes.find((n) => n.options.id === "w0");
  assert.ok(placed(shown).y - 440 >= 56, `shown at ${placed(shown).y}`);
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  const kept = world.slate("demo").nodes;
  assert.deepEqual(placed(noteById(kept, "w0")), placed(shown), "kept as shown");
  assert.deepEqual(noteById(kept, "w0").options.textOffset, { x: 4, y: 0 });
  const line = noteById(kept, "work").relationships.associations.find((a) => a.childId === "w0");
  assert.deepEqual([line.lineType, line.sourceAnchor, line.targetAnchor], ["orthogonal", { x: 0.5, y: 1 }, { x: 0.5, y: 0 }]);
  assert.equal(noteById(kept, "work").relationships.associations.length, 3, "no line twice");
});

test("two plates drawn at a real size keep the 10 between them, and so does a drawing with a part in it; the same two as plain notes come apart", async (t) => {
  const pair = (style = {}) => [noteAt("top", "Top", 600, 400, 400, 80, style), noteAt("low", "Low", 600, 490, 400, 80, style), { kind: "connect_nodes", from: { ids: ["top"] }, to: { ids: ["low"] } }];
  const real = { kind: "update_slate", changes: { space3d: { mmPerUnit: 0.2, unit: "mm" } } }, solid = { solid: { kind: "add", thickness: 40 } };
  for (const [what, operations, apart, old] of [["at a real size", [real, ...pair()], 90], ["parts", pair(solid), 90], ["parts at a real size", [real, ...pair(solid)], 90], ["plain notes", pair(), null], ["plain notes beside a part that was there", pair(), null, { solidKind: "add", solidThickness: 40 }]]) {
    const { world, conversation, principal } = setup(t);
    if (old) Object.assign(world.slates.find((slate) => slate.shareId === "demo").nodes[0].options, old);
    const preview = await conversation.preview({ principal, shareId: "demo", board: structuredClone(world.slate("demo")), message: "Draw two plates, the second one right under the first", id: REQ, useAI: true, model: fakeModel(drawnBy(operations)) });
    await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
    for (const [where, nodes] of [["shown", preview.canvas.nodes], ["kept", world.slate("demo").nodes]]) {
      const [top, low] = ["top", "low"].map((id) => placed(noteById(nodes, id)));
      if (apart) assert.deepEqual([low.y - top.y, top.width, top.height, low.height], [apart, 400, 80, 80], `${what}, ${where}`);
      else assert.ok(low.y - top.y >= 136, `${what}, ${where}: ${low.y - top.y}`);
    }
  }
});

test("an architecture's icons go down with their notes, each once", async (t) => {
  const { world, conversation, principal } = setup(t);
  iconCreditStore(world);
  const program = drawnBy([noteAt("top", "Our web shop on AWS", 600, 400, 960, 40), noteAt("fn", "Lambda", 600, 450, 220, 120), noteAt("db", "DynamoDB", 1200, 450, 220, 120),
    { kind: "connect_nodes", from: { ids: ["top"] }, to: { ids: ["fn", "db"] } }]);
  const preview = await conversation.preview({ principal, shareId: "demo", board: structuredClone(world.slate("demo")), message: "Draw an AWS architecture with Lambda and DynamoDB", id: REQ, useAI: true, model: fakeModel(program) });
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  const kept = world.slate("demo").nodes;
  for (const id of ["fn", "db"]) {
    assert.equal(kept.filter((n) => n.options.id.startsWith(`${id}-icon`)).length, 1, id);
    const note = placed(noteById(kept, id)), icon = placed(noteById(kept, `${id}-icon`)), top = placed(noteById(kept, "top"));
    assert.ok(note.y - top.y - top.height >= 56, `${id} stands at ${note.y} under ${top.y + top.height}`);
    assert.ok(icon.y >= note.y && icon.y + icon.height <= note.y + note.height && icon.x >= note.x && icon.x + icon.width <= note.x + note.width, "on its note");
  }
});

test("three more notes, asked for later, are kept in the look of the first three", async (t) => {
  const { world, conversation, principal } = setup(t);
  const day = (name, x, style) => drawnBy([0, 1, 2].map((i) => ({ ...noteAt(name + i, `${name} ${i}: something a bakery needs`, x, 400 + i * 120, 300, 90, style), shape: "rectangle" })));
  const ask = async (program, message, id) => {
    const preview = await conversation.preview({ principal, shareId: "demo", board: structuredClone(world.slate("demo")), message, id, useAI: true, model: fakeModel(program.replace("expectedRevision: 0", `expectedRevision: ${world.slate("demo").revision ?? 0}`)) });
    await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
    return preview.writes[0].input.plan.operations;
  };
  await ask(day("first", 600, { fontFamily: "Inter", fontSize: 18, borderColor: "#e8c266", borderWidth: 2, textXAlign: "left" }), "Draft three short notes: what a bakery needs on its opening day", REQ);
  const own = { kind: "update_nodes", target: { ids: ["third0"] }, changes: { borderColor: "#ff0000", fontSize: 30 } };
  await ask(drawnBy([...[0, 1, 2].map((i) => ({ ...noteAt(`third${i}`, `third ${i}: something a bakery needs`, 1320, 400 + i * 120, 300, 90), shape: "rectangle" })), own]), "Draft three notes on the third day, the first with a red edge and large words", "C".repeat(17));
  const third = noteById(world.slate("demo").nodes, "third0").options;
  assert.deepEqual([third.borderColor, third.fontSize, third.fontFamily], ["#ff0000", 30, "Inter"], "what the plan sets later stands");
  const second = await ask(day("second", 960, {}), "Draft three more short notes: what a bakery needs on its second day", "B".repeat(17));
  assert.deepEqual(second.map((op) => [op.kind, op.style?.fontFamily]), Array(3).fill(["add_nodes", "Inter"]), "made in it, never drawn in another font first");
  const look = (id) => { const o = noteById(world.slate("demo").nodes, id).options; return [o.fontFamily, o.fontSize, o.borderColor, o.borderWidth, o.textXAlign, o.textOffset]; };
  assert.deepEqual(look("first0"), ["Inter", 18, "#e8c266", 2, "left", { x: 4, y: 0 }]);
  for (const id of ["second0", "second1", "second2"]) assert.deepEqual(look(id), look("first0"));
});

test("a plan that is nearly full keeps the room for its rows, and lets the air beside words go", async (t) => {
  const { world, conversation, principal } = setup(t);
  // 47 operations: 24 notes in four rows, 18 lines, and five of the agent's own about its edges, a column each (a note that a later
  // step names is not made anew at its place, so the rows' places are operations of their own)
  const program = `const add = (id, x, y) => ({ kind: "add_nodes", count: 1, shape: "roundedrectangle", ids: [id], text: "Step " + id, x, y, width: 200, height: 80, style: { textXAlign: "left" } });
    const rows = [0, 1, 2, 3], columns = [0, 1, 2, 3, 4, 5];
    const operations = [...rows.flatMap((r) => columns.map((c) => add("n" + r + c, 600 + c * 240, 400 + r * 100))),
      ...rows.slice(1).flatMap((r) => columns.map((c) => ({ kind: "connect_nodes", from: { ids: ["n" + (r - 1) + c] }, to: { ids: ["n" + r + c] } }))),
      ...columns.slice(1).map((c) => ({ kind: "update_nodes", target: { ids: rows.map((r) => "n" + r + c) }, changes: { borderWidth: 2 } }))];
    await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: 0, plan: { message: "Drew it.", operations } });`;
  const preview = await conversation.preview({ principal, shareId: "demo", board: structuredClone(world.slate("demo")), message: "Draw the steps of our release, four rows of six", id: REQ, useAI: true, model: fakeModel(program) });
  const plan = preview.writes[0].input.plan.operations;
  assert.ok(plan.length > 47 && plan.length <= 50, `${plan.length} operations`);
  await conversation.keep({ principal, writes: preview.writes, execId: preview.execId });
  const kept = world.slate("demo").nodes;
  assert.equal(placed(noteById(kept, "n10")).y - placed(noteById(kept, "n00")).y - 80, 56);
  assert.ok(!noteById(kept, "n00").options.textOffset?.x);
});
