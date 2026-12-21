// smartComponents.draft (agent parity, 2026-11-30): a custom smart component built from plain words, declared once
// and served on every surface (a Meteor method, /api/v1, the exec client and the MCP tool), over the real
// registry, library and save core (the exec world), with a stand-in only for the model's drafting: drafted
// through the board builder's drafting and quality gate, opened on a new private builder slate of the caller's,
// and from there saved to the library as the person would. A token needs slates:write; a guest gets nothing;
// nothing more than the person may do.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { makeExecWorld } from "./exec-test-world.mjs";
import { boundActions } from "../web/app/server/actions/exec-binding.mjs";
import { buildContract } from "../web/app/server/actions/contract.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { ACTION_AUDIT } from "../web/app/server/audit/action-specs.mjs";
import { createComponentDrafts, COMPONENT_DRAFT_WORDS } from "../web/app/server/library/component-draft.mjs";
import { parseComponentDraft } from "../web/app/server/methods/workshop-component-draft.mjs";
import { boardEditsBetween, laneBoardEdits } from "../web/app/server/library/board-edits.mjs";

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), "utf8");
const WORDS = "A hiring pipeline: Applied, Phone screen, Onsite that holds five, Offer. Cards are candidates; a card moves one step at a time.";
const BOARD = parseComponentDraft({
  version: 1, title: "Hiring pipeline",
  lanes: [{ id: "applied", label: "Applied" }, { id: "screen", label: "Phone screen" }, { id: "onsite", label: "Onsite", capacity: 5 }, { id: "offer", label: "Offer" }],
  cards: ["Priya Raman", "Tom Becker", "Ana Ruiz", "Lee Park", "Sam Ortiz", "Jo Kim"].map((label, i) => ({ id: `c${i}`, label, laneId: "applied" })),
  rules: [{ kind: "one-step" }],
});

async function makeWorld(t) {
  const world = makeExecWorld();
  t.after(() => world.close());
  await world.libraryReady;
  world.users.docs.push({ _id: "gus", isAnonymous: true });
  const drafted = [];
  const chatted = [];
  // stand.turn(workshop) answers a board conversation turn: { reply, workshop | null, override? }
  const stand = { board: BOARD, refuse: null, turn: null };
  world.deps.componentDrafts = createComponentDrafts({
    draft: async (input) => {
      drafted.push(input);
      if (stand.refuse) throw stand.refuse;
      return structuredClone(stand.board);
    },
    library: { canBuildDrafted: (principal) => world.deps.library.canBuildDrafted(principal), buildDrafted: (principal, input) => world.deps.library.buildDrafted(principal, input) },
    chat: async (input) => {
      chatted.push(input);
      const slate = world.slate(input.input.shareId);
      return stand.turn(structuredClone(slate.creative.model.workshop));
    },
    editsBetween: boardEditsBetween,
  });
  const run = (principal, action, input = {}, options) => world.registry.run(principal, action, input, options).then((result) => result.body);
  // a token of the person's (slates:write), calling as an agent does
  const as = async (userId, scopes = ["slates:read", "slates:write"]) => {
    const principal = await world.principalFor(scopes, userId);
    return (action, input = {}, options) => run(principal, action, input, options);
  };
  return { world, drafted, chatted, stand, as, run };
}

test("one action on every token surface: slates:write, an agent of the person (a person builds by chat in the app), a write that makes something and removes nothing", () => {
  const registry = createAppRegistry();
  const action = registry.get("smartComponents.draft");
  assert.equal(action.scope, "slates:write");
  assert.deepEqual(action.principals, ["agent"], "a token's: never a guest's, and no Meteor method no page calls");
  assert.deepEqual(action.mounts.http, { method: "POST", path: "/smart-components/drafts", operationId: "draftSmartComponent" });
  assert.equal(action.mounts.ddp, false);
  assert.equal(action.idempotency, "optional", "a retried call makes one slate");
  assert.equal(action.readOnly, false);
  assert.equal(action.destructive, false);
  assert.equal(action.changesNoSlate, false, "it makes a slate");
  assert.ok(boundActions(registry).some((bound) => bound.id === "smartComponents.draft"), "an exec method and an MCP tool");
  const contract = buildContract(registry).actions.find((entry) => entry.id === "smartComponents.draft");
  assert.equal(contract.tool.name, "draft_smart_component");
  assert.deepEqual(ACTION_AUDIT["smartComponents.draft"], ACTION_AUDIT["library.branch"], "logged as the slate it makes, like a branch");
  // the generated client the packages carry has it
  const client = JSON.parse(readFileSync(new URL("../packages/slatebox-mcp/generated/client.json", import.meta.url), "utf8"));
  assert.ok(JSON.stringify(client).includes("smartComponents.draft"));
});

test("from words to a private builder slate, then saved to the library as the person would", async (t) => {
  const w = await makeWorld(t);
  const owner = await w.as("owner");
  const made = await owner("smartComponents.draft", { description: WORDS });
  assert.deepEqual(w.drafted, [{ userId: "owner", brief: WORDS, format: "component" }], "the board builder's drafting, for this person");
  assert.equal(made.kind, "component");
  assert.equal(made.title, "Hiring pipeline");
  assert.equal(made.boardId, "main");
  assert.deepEqual(made.outline, { lanes: ["Applied", "Phone screen", "Onsite", "Offer"], cards: 6, rules: 1 });
  const slate = w.world.slate(made.shareId);
  assert.equal(slate.userId, "owner");
  assert.deepEqual([slate.options.isPrivate, slate.options.isPublic, slate.options.isUnlisted], [true, false, false]);
  assert.deepEqual(slate.library, { mode: "build", boardId: "main" }, "a builder slate, as library.branch opens one");
  assert.deepEqual(slate.creative.model.workshop.lanes.map((lane) => lane.label), ["Applied", "Phone screen", "Onsite", "Offer"]);
  // saved from there with the library's own step: a private draft of theirs
  const saved = await owner("library.saveDraft", { shareId: made.shareId, title: "Hiring pipeline", summary: "Candidates from applied to offer, one step at a time." });
  const item = await w.world.library.items.findOne({ _id: saved.itemId });
  assert.deepEqual({ kind: item.kind, status: item.status, authorId: item.authorId, sourceShareId: item.sourceShareId }, { kind: "component", status: "draft", authorId: "owner", sourceShareId: made.shareId });
  // a title of its own names it
  const named = await owner("smartComponents.draft", { description: WORDS, title: "Engineering hiring" });
  assert.equal(named.title, "Engineering hiring");
  assert.equal(w.world.slate(named.shareId).options.name, "Engineering hiring");
});

test("refused: a draft the quality gate turns down (with what it found, and no slate), words too short, a guest", async (t) => {
  const w = await makeWorld(t);
  const owner = await w.as("owner");
  const before = w.world.slates.length;
  w.stand.board = { ...BOARD, cards: BOARD.cards.map((card, i) => ({ ...card, label: `Piece ${i + 1}` })) };
  await assert.rejects(owner("smartComponents.draft", { description: WORDS }), (error) => error.code === "weak_draft" && error.message === COMPONENT_DRAFT_WORDS.weakDraft && error.details.problems.length > 0);
  assert.equal(w.world.slates.length, before, "nothing made");
  w.stand.board = BOARD;
  await assert.rejects(owner("smartComponents.draft", { description: "board" }), (error) => error.code === "invalid_request");
  await assert.rejects(owner("smartComponents.draft", { description: WORDS, kind: "map" }), (error) => error.code === "invalid_request");
  // a page asked for, lanes drafted: refused
  await assert.rejects(owner("smartComponents.draft", { description: WORDS, kind: "grid" }), (error) => error.code === "weak_draft" && /not a printable page/.test(error.details.problems[0]));
  // a guest saves the account first: the action is not theirs
  await assert.rejects(w.world.registry.run({ kind: "guest", userId: "gus" }, "smartComponents.draft", { description: WORDS }));
  await assert.rejects(w.world.deps.componentDrafts.draft({ kind: "guest", userId: "gus" }, { description: WORDS }), (error) => error.code === "sign_in_to_publish");
  assert.equal(w.drafted.filter((input) => input.userId === "gus").length, 0);
  // the drafting's own refusal (its one-a-minute wait, the meter) keeps its code
  w.stand.refuse = Object.assign(new Error("Please wait a minute before requesting another draft."), { status: 409, code: "busy" });
  await assert.rejects(owner("smartComponents.draft", { description: WORDS }), (error) => error.code === "busy");
  assert.equal(w.world.slates.length, before);
});

test("agents: a token needs slates:write (refused before any draft), builds for its own person, and a retry makes one slate", async (t) => {
  const w = await makeWorld(t);
  const reader = await w.world.principalFor(["slates:read", "profile:write"]);
  await assert.rejects(w.run(reader, "smartComponents.draft", { description: WORDS }), (error) => error.code === "insufficient_scope");
  assert.equal(w.drafted.length, 0, "no model asked without the permission");
  const writer = await w.world.principalFor(["slates:read", "slates:write"]);
  const first = await w.run(writer, "smartComponents.draft", { description: WORDS }, { idempotencyKey: "draft-hiring-1" });
  assert.equal(w.world.slate(first.shareId).userId, "owner", "the token's own person");
  const again = await w.run(writer, "smartComponents.draft", { description: WORDS }, { idempotencyKey: "draft-hiring-1" });
  assert.equal(again.shareId, first.shareId);
  assert.equal(w.drafted.length, 1, "a retried call is not drafted (or charged) twice");
});

test("the Meteor wiring: the board builder's drafting for an agent, metered as a board draft; MIT core", () => {
  const workshops = app("server/methods/workshops.js");
  assert.match(workshops, /export function draftForAgent\(\{ userId, brief, format \}\) \{[\s\S]*?runAIAction\(\{ feature: 'workshop', userId, allOrNothing: true \}/);
  assert.match(workshops, /draftWorkshop\(brief, format, undefined, \{ user, agent: true \}\)/);
  assert.match(app("server/actions/mount.js"), /deps\.componentDrafts = createAppComponentDrafts\(deps\)/);
  assert.match(app("server/library/component-draft-meteor.js"), /canBuildDrafted: \(principal\) => shared\.library\.canBuildDrafted\(principal\)/, "the allowance is checked before the drafting in the app too");
  for (const file of ["server/library/component-draft.mjs", "server/library/component-draft-meteor.js", "server/actions/smart-components-draft.mjs"])
    assert.doesNotMatch(app(file), /enterprise/i, file);
});

// Review fix (agent parity, 2026-11-30): the drafting is billed (the person's agent allowance), so when today's
// smart components (the library's branch allowance) are used up the draft is refused before anything is drafted.
test("today's smart components used up: refused before the drafting, so nothing is billed", async (t) => {
  const w = await makeWorld(t);
  const owner = await w.as("owner");
  await w.world.library.counters.insertOne({ _id: "limit:branch:owner:2026-11-23", kind: "limit", action: "branch", userId: "owner", day: "2026-11-23", n: 50 });
  await assert.rejects(owner("smartComponents.draft", { description: WORDS }), (error) => error.status === 429 && error.code === "library_limit");
  assert.equal(w.drafted.length, 0, "the model was never asked");
  // another person's allowance is their own
  const other = await w.as("other");
  const made = await other("smartComponents.draft", { description: WORDS });
  assert.ok(made.shareId);
  assert.equal(w.drafted.length, 1);
});

// smartComponents.refine (agent parity 2, 2026-11-30): a board changed from plain words, as a person changes it by
// its conversation (workshops.laneChat / mapChat). The board's own agent proposes; the change is saved as the
// agent's workshop_edits through slates.applyOperations, by the rules every edit meets.
test("refine: one action on every token surface, the board conversation's door for an agent; honest flags", () => {
  const registry = createAppRegistry();
  const action = registry.get("smartComponents.refine");
  assert.equal(action.scope, "slates:write");
  assert.deepEqual(action.principals, ["agent"]);
  assert.deepEqual(action.mounts.http, { method: "POST", path: "/slates/{shareId}/boards/refine", operationId: "refineBoard" });
  assert.equal(action.idempotency, "optional", "a bound write declares idempotency (the server will not start otherwise)");
  assert.equal(action.destructive, false, "a removal it proposes waits for a person, as every workshop edit's does");
  assert.equal(action.readOnly, false);
  assert.ok(boundActions(registry).some((bound) => bound.id === "smartComponents.refine"), "an exec method and an MCP tool");
  assert.equal(buildContract(registry).actions.find((entry) => entry.id === "smartComponents.refine").tool.name, "refine_smart_component");
  assert.deepEqual(ACTION_AUDIT["smartComponents.refine"], ACTION_AUDIT["slates.applyOperations"], "logged by the save core, as the edit it makes");
});

test("refine: from words to a saved change on the builder board, then kept in the library", async (t) => {
  const w = await makeWorld(t);
  const owner = await w.as("owner");
  const made = await owner("smartComponents.draft", { description: WORDS });
  const start = w.world.slate(made.shareId).creative.revision ?? 0;
  w.stand.turn = (workshop) => ({ reply: "Added a Blocked lane that holds three.", workshop: { ...workshop, lanes: [...workshop.lanes, { id: "blocked", label: "Blocked", capacity: 3 }] } });
  const changed = await owner("smartComponents.refine", { shareId: made.shareId, words: "Add a Blocked lane that holds three." }, { idempotencyKey: "refine-blocked-1" });
  assert.equal(changed.outcome, "saved");
  assert.equal(changed.reply, "Added a Blocked lane that holds three.");
  assert.ok(changed.edits >= 1);
  assert.deepEqual(w.chatted[0], { userId: "owner", map: false, input: { shareId: made.shareId, boardId: "main", revision: start, message: "Add a Blocked lane that holds three." } }, "the board's own conversation, for this person, on the board as read");
  const after = w.world.slate(made.shareId).creative;
  assert.deepEqual(after.model.workshop.lanes.map((lane) => lane.label), ["Applied", "Phone screen", "Onsite", "Offer", "Blocked"]);
  assert.ok(after.revision > start);
  // a retry with the same key saves nothing more and asks no model again
  const again = await owner("smartComponents.refine", { shareId: made.shareId, words: "Add a Blocked lane that holds three." }, { idempotencyKey: "refine-blocked-1" });
  assert.deepEqual(again, changed);
  assert.equal(w.chatted.length, 1);
  // kept as the person keeps it
  const saved = await owner("library.saveDraft", { shareId: made.shareId, title: "Hiring pipeline", summary: "Candidates from applied to offer, with a Blocked lane." });
  assert.ok(saved.itemId);
});

test("refine: an answer changes nothing; a rule only a person may break is never made", async (t) => {
  const w = await makeWorld(t);
  const owner = await w.as("owner");
  const made = await owner("smartComponents.draft", { description: WORDS });
  const revision = w.world.slate(made.shareId).creative.revision;
  w.stand.turn = () => ({ reply: "Onsite holds five candidates.", workshop: null });
  const answered = await owner("smartComponents.refine", { shareId: made.shareId, words: "How many can Onsite hold?" });
  assert.deepEqual([answered.outcome, answered.edits, answered.reply], ["reply", 0, "Onsite holds five candidates."]);
  w.stand.turn = (workshop) => ({ reply: "Offer is two steps from Applied; the board moves a card one step at a time.", workshop, override: { cardId: "c0" } });
  const held = await owner("smartComponents.refine", { shareId: made.shareId, words: "Move Priya straight to Offer." });
  assert.equal(held.outcome, "needs_person");
  assert.equal(w.world.slate(made.shareId).creative.revision, revision, "nothing saved");
});

test("refine removes nothing: a proposal's removals are answered (held) for a person, the rest is saved", async (t) => {
  const w = await makeWorld(t);
  const owner = await w.as("owner");
  const made = await owner("smartComponents.draft", { description: WORDS });
  // add a Blocked lane, and drop the last candidate: the lane is made, the removal is not
  w.stand.turn = (workshop) => ({ reply: "Added Blocked and took Jo Kim off.", workshop: { ...workshop, lanes: [...workshop.lanes, { id: "blocked", label: "Blocked" }], cards: workshop.cards.filter((card) => card.id !== "c5") } });
  const changed = await owner("smartComponents.refine", { shareId: made.shareId, words: "Add a Blocked lane and take Jo Kim off the board." });
  assert.equal(changed.outcome, "saved");
  assert.deepEqual(changed.held, [{ kind: "remove_card", card: { id: "c5" } }]);
  const board = w.world.slate(made.shareId).creative.model.workshop;
  assert.ok(board.lanes.some((lane) => lane.label === "Blocked"));
  assert.ok(board.cards.some((card) => card.id === "c5"), "the card is still there");
  // only removals: nothing saved, all of it held
  const revision = w.world.slate(made.shareId).creative.revision;
  w.stand.turn = (workshop) => ({ reply: "Took Jo Kim off.", workshop: { ...workshop, cards: workshop.cards.filter((card) => card.id !== "c5") } });
  const only = await owner("smartComponents.refine", { shareId: made.shareId, words: "Take Jo Kim off the board." });
  assert.deepEqual([only.outcome, only.edits, only.held.length], ["needs_person", 0, 1]);
  assert.equal(w.world.slate(made.shareId).creative.revision, revision);
});

test("refine refused: without slates:write (before any model is asked), on another person's slate, for a guest", async (t) => {
  const w = await makeWorld(t);
  const owner = await w.as("owner");
  const made = await owner("smartComponents.draft", { description: WORDS });
  w.stand.turn = (workshop) => ({ reply: "Done.", workshop: { ...workshop, lanes: [...workshop.lanes, { id: "x", label: "X" }] } });
  const reader = await w.world.principalFor(["slates:read"], "owner");
  await assert.rejects(w.run(reader, "smartComponents.refine", { shareId: made.shareId, words: "Add X." }), (error) => error.status === 403 && error.code === "insufficient_scope");
  const stranger = await w.as("other");
  await assert.rejects(stranger("smartComponents.refine", { shareId: made.shareId, words: "Add X." }), (error) => error.status === 403 && error.code === "forbidden");
  await assert.rejects(w.world.registry.run({ kind: "guest", userId: "gus" }, "smartComponents.refine", { shareId: made.shareId, words: "Add X." }));
  assert.equal(w.chatted.length, 0, "no model asked for any of them");
  assert.deepEqual(w.world.slate(made.shareId).creative.model.workshop.lanes.map((lane) => lane.label), ["Applied", "Phone screen", "Onsite", "Offer"]);
});

test("refine: the Meteor wiring is the board's own conversation for an agent, metered as it is; MIT core", () => {
  const workshops = app("server/methods/workshops.js");
  assert.match(workshops, /export function chatForAgent\(\{ userId, map, input \}\) \{[\s\S]*?runAIAction\(\{ feature: map \? 'map-chat' : 'lane-chat', userId, allOrNothing: true \}/);
  assert.match(workshops, /const user = forUser \?\? await Meteor\.userAsync\(\)/);
  assert.match(app("server/library/component-draft-meteor.js"), /chat: refusing\(\(input\) => chatForAgent\(input\), WORDS\)/);
  assert.doesNotMatch(app("server/library/component-draft-meteor.js"), /enterprise/i);
});

test("refine's edits: a lane board's proposal said as workshop_edits; a lane it adds is named by its label", () => {
  const before = structuredClone(BOARD);
  const after = structuredClone(BOARD);
  after.title = "Engineering hiring";
  after.lanes = [...after.lanes.map((lane) => (lane.id === "onsite" ? { ...lane, label: "Final round", capacity: 3 } : lane)), { id: "blocked", label: "Blocked", capacity: 2 }];
  after.cards = [...after.cards.filter((card) => card.id !== "c5").map((card) => (card.id === "c0" ? { ...card, laneId: "screen" } : card)), { id: "n1", label: "Chris Doe", laneId: "blocked" }];
  const edits = laneBoardEdits(before, after);
  assert.deepEqual(edits.slice(0, 6), [
    { kind: "rename_workshop", title: "Engineering hiring" },
    { kind: "rename_lane", lane: { id: "onsite" }, label: "Final round" },
    { kind: "set_lane_capacity", lane: { id: "onsite" }, capacity: 3 },
    { kind: "add_lane", label: "Blocked", capacity: 2 },
    { kind: "move_card", card: { id: "c0" }, lane: { id: "screen" } },
    { kind: "add_card", lane: "Blocked", label: "Chris Doe" },
  ]);
  assert.deepEqual(edits.slice(6), [{ kind: "remove_card", card: { id: "c5" } }], "a removal, which waits for a person to agree");
  assert.deepEqual(laneBoardEdits(before, structuredClone(BOARD)), [], "nothing changed, no edits");
});
