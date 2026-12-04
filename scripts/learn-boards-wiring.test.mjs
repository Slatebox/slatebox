// The learning boards (course-slate A1): a quick poll, a confidence scale, a prediction, a reflection and a sorting quiz are
// smart components like every other board. Each is in the library's catalogue and gallery (category Learn or Meetings, with
// its looping picture), the chat's catalogue turn reads "Add a quick poll", and an agent adds each one to a team slate through
// the MCP edit_slate add_component (exec's slates.applyOperations, the same door as the chat's Keep). A prediction's reveal is
// native: the agent adds the answer note, then a reveal rule naming it, and the add tells it how (report.next).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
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
import "slateboxjs/workshops/behaviour";
import { validateWorkshop, readQuizKey, gradeQuiz } from "slateboxjs/workshops/model";
import { catalog, catalogAddRequest, catalogEntry, catalogPreset, withRevealNotes } from "slateboxjs/catalog";
import { renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { mountMcp } from "../web/app/server/mcp/endpoint.mjs";
import { DIRECTORY_PATH } from "../web/app/server/mcp/directory.mjs";
import { createSlateViews, slateViewModel, viewParentActive } from "../web/app/server/mcp/slate-view.mjs";
import { drawnSlate } from "../web/app/server/actions/slate-view.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { nextStep } from "../web/app/server/actions/component-add-op.mjs";
import { componentAddition } from "../web/app/imports/api/common/component-add.mjs";
import { entryOfBoard, learningEntryOf, startersFor, catalogSample, libraryTurn } from "../web/app/imports/api/common/library.mjs";
import { LIBRARY_CATEGORIES, CATEGORY_LABELS } from "../web/app/imports/api/common/library-model.mjs";
import { slateBoards } from "../web/app/imports/api/common/slate-boards.mjs";
import { listComponents } from "../web/app/server/actions/components-list.mjs";
import { makeExecWorld, memoryCollection } from "./exec-test-world.mjs";
import { memoryDriverCollection } from "./action-test-stores.mjs";
import { createLearnKeys } from "../web/app/server/learn/keys.mjs";
import { createLearnAttempts } from "../web/app/server/learn/attempts.mjs";

const LEARNING = ["quick-poll", "confidence-scale", "predict", "reflect", "graded-sort"];
const RULE = { "quick-poll": "tally", "confidence-scale": "tally", predict: "answer", reflect: "write", "graded-sort": "answer" };
const sdk = {
  Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema,
  GetPromptRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema,
};
const ORIGIN = "https://app.slatebox.test";

async function mcp(t) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } });
  t.after(() => world.close());
  world.deps.appOrigin = () => ORIGIN;
  world.deps.slateViews = createSlateViews({ collection: memoryCollection(), parentActive: viewParentActive({ apiTokens: world.tokens, users: world.users }) });
  const app = express();
  mountMcp(app, {
    express, sdk, registry: world.registry, manifest: world.exec.manifest, tools: renderExecTool(world.exec.manifest),
    authenticate: world.authenticate, appOrigin: ORIGIN, version: "1.0",
    views: {
      views: world.deps.slateViews,
      readSlate: async (userId, shareId) => {
        const { slate, authorized } = await world.deps.authorizeTokenForSlate({ userId }, shareId, false);
        return authorized ? slate : null;
      },
      draw: (slate) => slateViewModel(drawnSlate(slate)),
      minIntervalMs: 0,
    },
    directory: { authenticate: world.authenticate, resourceMetadata: `${ORIGIN}/.well-known/oauth-protected-resource/mcp/apps` },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { token } = await world.mint();
  const connect = async (path) => {
    const client = new Client({ name: "test", version: "1.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}` + path), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    t.after(() => client.close());
    return client;
  };
  return { world, connect };
}

const addComponent = (world, component, topic) => ({
  shareId: "demo", plan: { message: "Add a " + component, operations: [{ kind: "add_component", component, ...(topic && { topic }), expectedRevision: world.slate("demo").revision ?? 0 }] },
});
const boardOf = (slate, boardId) => slateBoards(slate).find((board) => board.id === boardId).model.workshop;

test("the five learning boards are in the catalogue, each with a group the library has and a looping picture and still on disk", () => {
  for (const id of LEARNING) {
    const entry = catalogEntry(id);
    assert.ok(entry, id);
    assert.ok(LIBRARY_CATEGORIES.includes(entry.group), id + " is in " + entry.group);
    assert.equal(entry.loop.src, "/library/" + id + ".svg");
    for (const name of [id, id + "-still"]) {
      const file = new URL("../web/app/public/library/" + name + ".svg", import.meta.url);
      assert.ok(existsSync(file), name + ".svg");
      const svg = readFileSync(file, "utf8");
      assert.match(svg, /^<svg [^>]*role="img"/);
      assert.doesNotMatch(svg, /<script|on[a-z]+=|href=/i);
      assert.ok(gzipSync(svg).length <= 2048);
    }
    // A still never moves (the strip and the + menu); the loop stops for reduced motion.
    assert.doesNotMatch(readFileSync(new URL("../web/app/public/library/" + id + "-still.svg", import.meta.url), "utf8"), /@keyframes/);
    assert.match(readFileSync(new URL("../web/app/public/library/" + id + ".svg", import.meta.url), "utf8"), /prefers-reduced-motion:reduce/);
  }
  assert.equal(CATEGORY_LABELS.learn, "Learn");
});

test("components.list names each learning board with its rule, the way an agent finds it", () => {
  const list = listComponents();
  const listed = new Map(list.components.map((item) => [item.id, item]));
  for (const id of LEARNING) {
    const item = listed.get(id);
    assert.ok(item, id);
    assert.deepEqual(item.rules, catalogEntry(id).rules);
    assert.match(item.add, /^Add (a|an) /);
    assert.ok(item.edits.length > 0 && item.edits.every((kind) => list.edits[kind]), id + ": every edit is one the table says");
  }
  // A reflection is one column: it offers no move (its card has nowhere to go).
  assert.equal(listed.get("reflect").edits.includes("move_card"), false);
});

test("the chat reads “Add a quick poll” and the rest as catalogue adds, with a topic", () => {
  assert.deepEqual(catalogAddRequest("Add a quick poll"), { id: "quick-poll" });
  assert.deepEqual(catalogAddRequest("Add a confidence scale about the launch date"), { id: "confidence-scale", topic: "the launch date" });
  assert.deepEqual(catalogAddRequest("Add a prediction"), { id: "predict" });
  assert.deepEqual(catalogAddRequest("Add a reflection"), { id: "reflect" });
  assert.deepEqual(catalogAddRequest("Add a sorting quiz"), { id: "graded-sort" });
  // "What can I add?" lists them in their groups.
  const turn = libraryTurn("what learning boards can I add?");
  assert.ok(!turn || turn.entries.some((entry) => LEARNING.includes(entry.id)));
});

test("an agent adds each learning board to a team slate through MCP edit_slate add_component, side by side", async (t) => {
  const { world, connect } = await mcp(t);
  const client = await connect(DIRECTORY_PATH);
  const made = [];
  for (const id of LEARNING) {
    const answer = await client.callTool({ name: "edit_slate", arguments: addComponent(world, id, id === "confidence-scale" ? "shipping Friday" : undefined) });
    assert.equal(answer.isError, false, id + ": " + answer.content[0].text);
    const result = answer.structuredContent.result;
    assert.equal(result.ok, true);
    assert.equal(result.report.component, id);
    made.push({ id, boardId: result.boardId, next: result.report.next });
  }
  const slate = world.slate("demo");
  assert.deepEqual(slateBoards(slate).map((board) => board.id), ["main", "b2", "b3", "b4", "b5"]);
  // The notes the slate had are still there; each board is the catalogue's own, with its rule.
  assert.deepEqual(slate.nodes.map((node) => node.options.id), ["welcome", "second"]);
  for (const { id, boardId } of made) {
    const board = boardOf(slate, boardId);
    assert.equal(validateWorkshop(board).lanes.length, catalogPreset(id).lanes.length, id);
    assert.ok(board.behaviour.rules.some((rule) => rule.kind === RULE[id]), id + " keeps its " + RULE[id] + " rule");
    assert.equal(entryOfBoard(board).id, id, id + " is read back as itself");
  }
  assert.equal(boardOf(slate, "b2").title, "Confidence scale: shipping Friday");
  // A confidence scale is a tray and five steps: six columns on one board.
  assert.equal(boardOf(slate, "b2").lanes.length, 6);
  // A reflection is one column with a card to write in.
  assert.equal(boardOf(slate, "b4").lanes.length, 1);
  // No board holds an answer: a quiz's answer rule names only where it is kept.
  for (const { boardId } of made) assert.doesNotMatch(JSON.stringify(boardOf(slate, boardId)), /"(lane|lanes|order|pairs)":\{|"key":/);
  // What each still needs, in words the agent acts on.
  const next = Object.fromEntries(made.map(({ id, next }) => [id, next]));
  assert.match(next.predict, /add_rule \{ kind: "reveal", after: "answer", notes: \[/);
  // A quiz's answers are set on its own board: the hint names it (a slate holds up to 8 boards; setKey without a boardId is main's).
  const boardOfId = Object.fromEntries(made.map(({ id, boardId }) => [id, boardId]));
  assert.ok(next.predict.includes('learn.setKey { boardId: "' + boardOfId.predict + '", keys: { predict: { lane: laneId } } }'), next.predict);
  assert.ok(next["graded-sort"].includes('learn.setKey { boardId: "' + boardOfId["graded-sort"] + '", keys: { sort: { lanes: { cardId: laneId } } } }'), next["graded-sort"]);
  assert.match(next["quick-poll"], /share of everyone/);
  // Truthful on a team slate: the reflection card there is the board's, seen by everyone (private words are a course's).
  assert.match(next.reflect, /kept for them alone/);
  assert.match(next.reflect, /on a team slate the card is the board's, so everyone sees what is written in it/);
});

test("a prediction's reveal is native: the agent adds the answer note, then a reveal rule naming it, through the same tools", async (t) => {
  const { world, connect } = await mcp(t);
  const client = await connect(DIRECTORY_PATH);
  const added = await client.callTool({ name: "edit_slate", arguments: addComponent(world, "predict") });
  assert.equal(added.isError, false, added.content[0].text);
  const { boardId } = added.structuredContent.result;
  const note = await client.callTool({ name: "edit_slate", arguments: { shareId: "demo", expectedRevision: world.slate("demo").revision ?? 0,
    plan: { message: "The answer", operations: [{ kind: "add_nodes", count: 1, ids: ["what-happened"], text: "AlexNet cut the error rate almost in half.", shape: "rectangle" }] } } });
  assert.equal(note.isError, false, note.content[0].text);
  const ruled = await client.callTool({ name: "edit_slate", arguments: { shareId: "demo",
    plan: { message: "Reveal the answer", operations: [{ kind: "workshop_edits", boardId, expectedRevision: 0,
      edits: [{ kind: "add_rule", rule: { kind: "reveal", after: "answer", notes: ["what-happened"] } }] }] } } });
  assert.equal(ruled.isError, false, ruled.content[0].text);
  const board = slateBoards(world.slate("demo")).find((item) => item.id === boardId).model.workshop;
  const reveal = board.behaviour.rules.find((rule) => rule.kind === "reveal");
  assert.deepEqual([reveal.after, reveal.notes], ["answer", ["what-happened"]]);
  assert.equal(nextStep(board, boardId).includes("reveal"), false, "once it reveals a note, the add's hint is spent");
  // The same board as withRevealNotes makes it (the course compiler's way).
  assert.deepEqual(withRevealNotes(validateWorkshop(catalogPreset("predict")), ["what-happened"]).behaviour.rules.find((rule) => rule.kind === "reveal").notes, ["what-happened"]);
});

test("a sorting quiz's answers are kept apart from the board and grade it: learn.setKey takes { lanes: { cardId: laneId } }", async (t) => {
  const world = makeExecWorld();
  t.after(() => world.close());
  const board = validateWorkshop(catalogPreset("graded-sort"));
  const key = readQuizKey(board, { sort: { lanes: { "item-1": "group-a", "item-2": "group-b", "item-3": "group-a", "item-4": "group-b" } } });
  const placed = board.cards.map((card, i) => ({ cardId: card.id, laneId: i % 2 ? "group-b" : "group-a" }));
  const graded = gradeQuiz(board, placed, key);
  assert.equal(graded.score, 4);
  // The contract carries the sort answer and its result type.
  const contract = JSON.parse(readFileSync(new URL("../web/app/server/actions/generated/contract.json", import.meta.url), "utf8"));
  const text = JSON.stringify(contract);
  assert.ok(text.includes("{ lanes: { chipId: laneId } } for sort"));
  assert.ok(/"enum":\["single","multi","truefalse","order","match","sort"\]/.test(text));
});

test("a learning board whose columns were renamed is still read as itself, never a team board", () => {
  for (const id of LEARNING) {
    const preset = validateWorkshop(catalogPreset(id));
    const renamed = { ...preset, lanes: preset.lanes.map((lane, i) => (i === preset.lanes.length - 1 ? { ...lane, label: "Renamed " + i } : lane)) };
    assert.equal(learningEntryOf(renamed)?.id ?? null, id === "confidence-scale" ? "confidence-scale" : id, id);
    assert.equal(entryOfBoard(renamed).id, id);
  }
  // Other boards are not learning boards: a team board, and a graded knowledge check of single questions.
  assert.equal(learningEntryOf(validateWorkshop(catalogPreset("team-board"))), null);
  // Each learning board's chips parse on its sample (the listing gate holds them too).
  for (const id of LEARNING) assert.ok(startersFor(catalogEntry(id), catalogSample(id), null, { all: true }).length > 0, id);
});

test("componentAddition places a learning board beside the slate's notes and boards like any other (the chat's Keep door)", () => {
  const slate = { _id: "s", nodes: [{ options: { id: "a", xPos: 0, yPos: 0, width: 200, height: 100 } }] };
  for (const id of LEARNING) {
    const made = componentAddition(slate, { component: id });
    assert.equal(made.refused, undefined, id);
    assert.equal(made.boardId, "main");
    assert.ok(made.origin.x >= 200, id + " sits past the note");
  }
  assert.equal(catalog.filter((entry) => LEARNING.includes(entry.id)).length, 5);
});

test("a host-only poll shows its shares to the slate's owner alone: the page hands the engine tally.viewer 'host' for them, never anyone else", async () => {
  const { withTallyViewer, hostOnlyTally } = await import("../web/app/imports/api/common/learn/tally-viewer.mjs");
  const poll = validateWorkshop(catalogPreset("quick-poll"));
  const hostOnly = { ...poll, behaviour: { ...poll.behaviour, rules: poll.behaviour.rules.map((rule) => (rule.kind === "tally" ? { ...rule, show: "host" } : rule)) } };
  assert.equal(hostOnlyTally(poll), false);
  assert.equal(hostOnlyTally(hostOnly), true);
  assert.deepEqual(withTallyViewer(hostOnly, { host: true }).tally, { viewer: "host" });
  assert.equal(withTallyViewer(hostOnly, { host: false }), hostOnly, "a learner's board is the board");
  assert.equal(withTallyViewer(poll, { host: true }), poll, "after-answer shares need no host");
  // A course's class totals are kept; a viewer handed by mistake is taken away from anyone but the host.
  const counted = { ...hostOnly, tally: { counts: { "option-a": 3 }, viewer: "host" } };
  assert.deepEqual(withTallyViewer(counted, { host: false }).tally, { counts: { "option-a": 3 } });
  assert.deepEqual(withTallyViewer(counted, { host: true }).tally, { counts: { "option-a": 3 }, viewer: "host" });
  assert.equal("tally" in withTallyViewer({ ...hostOnly, tally: { viewer: "host" } }, { host: false }), false);
  // The engine reads what the page hands it.
  assert.deepEqual(validateWorkshop(withTallyViewer(counted, { host: true })).tally, { counts: { "option-a": 3 }, viewer: "host" });
  // Wired: every board on the page is drawn through it, and the page says who hosts (the slate's owner).
  const app = (path) => readFileSync(new URL("../web/app/" + path, import.meta.url), "utf8");
  assert.match(app("imports/ui/components/workshop/useWorkshopOnCanvas.js"), /const drawnModel = useCallback\(model => withTallyViewer\(checkRef\.current \? checkRef\.current\.view\(model\) : model, \{ host: hostRef\.current \}\), \[\]\)/);
  assert.match(app("imports/ui/pages/Canvas.jsx"), /host: Boolean\(Meteor\.userId\(\) && Meteor\.userId\(\) === nativeBoard\?\.userId\) \}\)/);
});

test("an agent follows the add's hint on a board that is not the slate's first: the answers land on that board, and a reader's attempt there grades", async (t) => {
  const world = makeExecWorld();
  t.after(() => world.close());
  world.deps.learn = { keys: createLearnKeys({ collection: memoryDriverCollection() }), attempts: createLearnAttempts({ collection: memoryDriverCollection() }) };
  world.slate("demo").options.isPublic = true;
  world.deps.resolveSlateForUser = async (shareId, userId) => {
    const found = world.slate(shareId);
    if (!found) return null;
    const own = found.userId === userId;
    return { slate: structuredClone(found), canRead: own || found.options?.isPublic === true, canEdit: own };
  };
  const agent = await world.principalFor(["slates:read", "slates:write"], "owner");
  const run = (principal, id, input, options) => world.registry.run(principal, id, { shareId: "demo", ...input }, options).then((r) => r.body);
  const add = async (component) => (await run(agent, "slates.applyOperations", addComponent(world, component), { idempotencyKey: "add-" + component }));
  // A poll first (the slate's main board), then a sorting quiz and a prediction beside it.
  await add("quick-poll");
  const sort = await add("graded-sort");
  const predict = await add("predict");
  assert.deepEqual([sort.boardId, predict.boardId], ["b2", "b3"]);
  // The hint names the board the answers belong to.
  assert.ok(sort.report.next.includes('learn.setKey { boardId: "b2", keys: { sort: '), sort.report.next);
  assert.ok(predict.report.next.includes('learn.setKey { boardId: "b3", keys: { predict: '), predict.report.next);
  // Without the boardId the call reaches the main board, the poll, which is no knowledge check.
  await assert.rejects(run(agent, "learn.setKey", { keys: { sort: { lanes: { "item-1": "group-a" } } } }), (e) => e.status === 409 && e.code === "not_a_check");
  const sortKey = { "item-1": "group-a", "item-2": "group-b", "item-3": "group-a", "item-4": "group-b" };
  const set = await run(agent, "learn.setKey", { boardId: "b2", keys: { sort: { lanes: sortKey } } });
  assert.deepEqual([set.boardId, set.missing], ["b2", []]);
  assert.deepEqual((await run(agent, "learn.setKey", { boardId: "b3", keys: { predict: { lane: "choice-b" } } })).missing, []);
  // A sort answer that leaves a chip out, or puts one in the tray, is refused.
  await assert.rejects(run(agent, "learn.setKey", { boardId: "b2", keys: { sort: { lanes: { "item-1": "group-a" } } } }), (e) => e.status === 400);
  await assert.rejects(run(agent, "learn.setKey", { boardId: "b2", keys: { sort: { lanes: { ...sortKey, "item-4": "sort-tray" } } } }), (e) => e.status === 400);
  // No read of the slate carries the answers.
  const text = JSON.stringify(world.slate("demo"));
  assert.doesNotMatch(text, /"lanes":\{"item-|"lane":"choice-b"/);
  // A reader takes the sorting quiz on its own board: three of four right.
  const ben = { kind: "person", userId: "ben", tokenId: null, scopes: ["slates:read", "slates:write"] };
  const started = await run(ben, "learn.startAttempt", { boardId: "b2" });
  assert.equal(started.boardId, "b2");
  const placements = [["item-1", "group-a"], ["item-2", "group-b"], ["item-3", "group-a"], ["item-4", "group-a"]].map(([cardId, laneId]) => ({ cardId, laneId, index: 0 }));
  await run(ben, "learn.answer", { boardId: "b2", attemptId: started.attemptId, rev: started.rev, placements });
  const graded = await run(ben, "learn.submit", { boardId: "b2", attemptId: started.attemptId });
  assert.equal(graded.scoreText, "3 of 4");
  assert.equal(graded.perQuestion[0].type, "sort");
});

test("a viewer of a team slate whose first board is a poll, a scale or a reflection is shown no check strip (the server grades none of them)", async () => {
  const { takesCheck } = await import("../web/app/imports/api/common/learn/check-taking.mjs");
  const takes = Object.fromEntries(LEARNING.map((id) => [id, takesCheck({ board: validateWorkshop(catalogPreset(id)), canEdit: false })]));
  assert.deepEqual(takes, { "quick-poll": false, "confidence-scale": false, predict: true, reflect: false, "graded-sort": true });
  // On a course's check step too: only a graded board is a check.
  assert.equal(takesCheck({ board: validateWorkshop(catalogPreset("quick-poll")), canEdit: true, learnStepKind: "check" }), false);
  assert.equal(takesCheck({ board: validateWorkshop(catalogPreset("graded-sort")), canEdit: true, learnStepKind: "check" }), true);
});
