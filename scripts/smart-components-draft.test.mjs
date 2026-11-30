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
  const stand = { board: BOARD, refuse: null };
  world.deps.componentDrafts = createComponentDrafts({
    draft: async (input) => {
      drafted.push(input);
      if (stand.refuse) throw stand.refuse;
      return structuredClone(stand.board);
    },
    library: { canBuildDrafted: (principal) => world.deps.library.canBuildDrafted(principal), buildDrafted: (principal, input) => world.deps.library.buildDrafted(principal, input) },
  });
  const run = (principal, action, input = {}, options) => world.registry.run(principal, action, input, options).then((result) => result.body);
  // a token of the person's (slates:write), calling as an agent does
  const as = async (userId, scopes = ["slates:read", "slates:write"]) => {
    const principal = await world.principalFor(scopes, userId);
    return (action, input = {}, options) => run(principal, action, input, options);
  };
  return { world, drafted, stand, as, run };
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
  assert.match(workshops, /export function draftForAgent\(\{ userId, brief, format \}\) \{[\s\S]*?runAIAction\(\{ feature: 'workshop', userId \}/);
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
