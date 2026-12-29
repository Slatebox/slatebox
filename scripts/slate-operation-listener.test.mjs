// SlateOperationListener draws an agent's saved canvas plan on every open canvas. A workshop
// edit's receipt is in the same collection (its _id starts "workshop-"), but a workshop reaches
// screens through creativeSlates.state; the canvas applier knows none of its operations.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { appliesToCanvas, runsSince, runFields } from "../web/app/imports/api/common/slate-operation-runs.mjs";
import { readFileSync } from "node:fs";

const appRequire = createRequire(new URL("../web/app/package.json", import.meta.url));

const workshopReceipt = {
  _id: "workshop-" + "a".repeat(64),
  slateShareId: "board",
  plan: { message: "Move Gamma", operations: [{ kind: "move_workshop_card", cardId: "c", laneId: "later", expectedRevision: 3 }] },
  createdAt: 1,
};
const editsReceipt = {
  _id: "workshop-" + "b".repeat(64),
  slateShareId: "board",
  plan: { message: "Add a card", operations: [{ kind: "workshop_edits", edits: [{ kind: "add_card", lane: "Now", label: "X" }], expectedRevision: 4 }] },
  createdAt: 2,
};
const canvasRun = {
  _id: "r1",
  slateShareId: "board",
  plan: { message: "Add", operations: [{ kind: "add_nodes", count: 1, text: "Hi" }] },
  createdAt: 3,
};

// Since the engine that has 3D, a saved run may come from a newer version than the page's, so what the page does not know
// in it is left out (ApplyOptions.replay): of a workshop receipt that is everything. A new plan is still refused.
test("the canvas applier refuses a workshop edit, and draws nothing of its saved receipt (what the listener used to hand it)", async () => {
  const engine = await import(appRequire.resolve("slateboxjs"));
  const SlateOperations = engine.SlateOperations ?? engine.default.SlateOperations;
  const { applyPlanToJSON } = await import(appRequire.resolve("slateboxjs/operations"));
  const saved = { options: { id: "s", name: "Board" }, nodes: [{ options: { id: "a", text: "A", x: 0, y: 0, width: 100, height: 60 }, relationships: { associations: [] } }] };
  const nothing = applyPlanToJSON(saved, { message: "x", operations: [{ kind: "a_later_kind" }] }, { replay: true });
  for (const run of [workshopReceipt, editsReceipt]) {
    assert.throws(() => SlateOperations.applySlateOperations({ nodes: { allNodes: [] } }, run.plan), /unsupported kind/);
    const drawn = applyPlanToJSON(saved, run.plan, { replay: true });
    assert.deepEqual(drawn.slate.nodes, nothing.slate.nodes);
    assert.deepEqual(drawn.slate.nodes.map((note) => [note.options.id, note.options.text]), [["a", "A"]]);
    assert.deepEqual([drawn.report.created, drawn.materializedPlan.operations], [[], []]);
  }
});

test("the listener sends only canvas plans to the canvas applier", () => {
  assert.equal(appliesToCanvas(workshopReceipt), false);
  assert.equal(appliesToCanvas(editsReceipt), false);
  assert.equal(appliesToCanvas({ ...editsReceipt, _id: "other" }), false, "by its operations as well as its id");
  assert.equal(appliesToCanvas(canvasRun), true);
  assert.equal(appliesToCanvas({ _id: "x" }), false);
  // a board added by add_component (Slatebox Live's decision log, exec) arrives through slates.presentationState
  assert.equal(appliesToCanvas({ _id: "run-1", slateShareId: "board", plan: { message: "Add Decision log", operations: [{ kind: "add_component", component: "team-board", expectedRevision: 2 }] } }), false);
});

// An agent's saved edit reaches every open canvas that may read the slate, a visitor with no account
// too: their canvas used to wait for an account holder's open canvas to pass it on through the room,
// and missed it when none was open (or that canvas had not joined the room yet). The runs a canvas
// is sent are those after the revision it loaded, by the server's numbering, not the browser's clock:
// one saved between loading the slate and starting to listen is neither lost nor drawn twice.
const app = (path) => readFileSync(new URL("../web/app/" + path, import.meta.url), "utf8");

test("the runs a canvas is sent are those after the revision it loaded", () => {
  assert.deepEqual(runsSince("board", { revision: 7 }), { slateShareId: "board", revision: { $gt: 7 } });
  assert.deepEqual(runsSince("board", { revision: 0 }), { slateShareId: "board", revision: { $gt: 0 } });
  // A client from before (a time) is still answered as it asked.
  assert.deepEqual(runsSince("board", 1234), { slateShareId: "board", createdAt: { $gte: 1234 } });
  assert.deepEqual(runsSince("board", undefined, () => 99), { slateShareId: "board", createdAt: { $gte: 99 } });
  assert.deepEqual(runsSince("board", { revision: -1 }, () => 5), { slateShareId: "board", createdAt: { $gte: 5 } }, "a revision that is not one is not trusted");
});

test("someone who may only read the slate is sent the plan, never the words the person gave the agent", () => {
  assert.equal(runFields(true).userMessage, 1);
  assert.equal(runFields(false).userMessage, undefined);
  for (const canEdit of [true, false]) {
    assert.equal(runFields(canEdit).plan, 1);
    assert.equal(runFields(canEdit).revision, 1);
  }
});

test("the publication serves anyone who may read the slate, a visitor with no account too", () => {
  const source = app("server/publications.js");
  const start = source.indexOf("CONSTANTS.publications.slateOperationRuns");
  const body = source.slice(start, source.indexOf("Meteor.publish(", start));
  assert.doesNotMatch(body, /!this\.userId/, "no account is not a reason to send nothing");
  // a Living architecture slate anyone with the link opens counts here: its agent runs are the drawing's
  assert.match(body, /canReadSlate\(this\.userId, slate, \{ architectureLink: true, \.\.\.byLink \}\)/);
  // (someone who may only read it: from where they opened it, scripts/feed-from-opening.test.mjs)
  assert.match(body, /let from = since\n\s+if \(!canEdit\) \{/);
  assert.match(body, /runsSince\(shareId, from\)/);
  assert.match(body, /runFields\(/);
});

test("the listener asks for runs after the loaded revision, draws them in order, and every canvas only draws them", () => {
  const source = app("imports/ui/components/SlateOperationListener.jsx");
  assert.doesNotMatch(source, /mountedAt/, "not the browser's clock");
  assert.match(source, /runsSince\(slate\.shareId, since\)/);
  assert.match(source, /sort: \{ revision: 1, createdAt: 1 \}/, "a Mermaid import saves its runs under one revision, in order of time");
  // Restated (fix/guest-editing): no canvas, an account holder's included, saves or passes on a run
  // the server already holds. An account holder's canvas used to save it again, which raised the
  // slate's revision behind the agent (app-save-path: a refusal names the current revision).
  assert.match(source, /send: false/);
  assert.doesNotMatch(source, /send: Boolean/);
  const canvas = app("imports/ui/pages/Canvas.jsx");
  // (it says the course it was opened from: someone taking its knowledge check is not sent the notes kept back)
  assert.match(canvas, /const openNow = async \(standsOn\) => \{\n    const answer = await Meteor\.callAsync\(CONSTANTS\.methods\.slates\.open, fromHere\(\{ shareId: id, /);
  assert.match(canvas, /<SlateOperationListener slate=\{slate\.current\} revision=\{loadedRevision\.current\} projectKey=\{projectKeyRef\.current\} page=\{pageName\.current\} opening=\{openingNote\.current\} onBehind=\{readAnew\} onAnswered=\{\(\) => answered\(id\)\} ask=\{\(roomSays\) => Meteor\.callAsync\(CONSTANTS\.methods\.slates\.open, fromHere\(\{ shareId: id, roomSays, since: true \}\)\)\} onRun=\{\(added, removed, reworded, placed\) => \{ storedNotes\.current\?\.ran\(added, removed\); tookAway\(id, removed, slate\.current\); keptWords\(reworded, slate\.current\); placedAgain\(id, placed, slate\.current\) \}\} onLacks=\{\(\) => setFeedBehind\(true\)\}\n\s+reopen=\{openNow\}\n\s+onRestored=\{\(notKept, own, notesBack\) => \{ saveLeft\(id\); if \(!asEmbed && !checkCopy\.current && accessLevel\.current\?\.isEditable\) shownRestores\(\); if \(!notKept\) nothingToOffer\(id\); if \(!asEmbed && !\(own && !notKept\) && !heldForThem\(id, notKept, slate\.current\)\) setGlobalMessage\(notKept \? backOffer\(id, notKept, \{ slate: slate\.current, notesBack, \.\.\.noticeWays \}\) : restoredNotice\(null, null, null, notesBack\)\) \}\} \/>/);
});
