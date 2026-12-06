// Ask Slatebox's facilitation rows (conversational parity unit 5): every phrasing resolves to its intent and
// registry action, drawing requests and look-alikes fall through to the drawing model, every row names its MCP
// tool, and destructive actions never run without the person's Confirm.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FACILITATION_ROUTER_ROWS as CHAT_INTENT_ROWS, matchFacilitationIntent as matchChatIntent } from "../web/app/imports/api/common/chat-intents/facilitation-match.mjs";
import { FACILITATION_ROWS, colorFrom, commandWords, secondsIn } from "../web/app/imports/api/common/chat-intents/facilitation.mjs";
import { pressCard, startIntent } from "../web/app/imports/api/common/chat-intents/facilitation-run.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";

const PHRASES = {
  "vote.start": ["start a vote", "start a vote (5 minutes)", "Start a dot vote for 10 minutes.", "please run a vote", "kick off a voting round", "a 5 minute vote", "Slatebox, start a new vote with a 3 minute timer", "let's do a quick dot vote", "can we vote?", "time for a vote"],
  "timer.set": ["set a 10 minute timer", "start a timer for 5 minutes", "set a 90 second timer", "pause the timer", "reset the timer", "timer 3 minutes"],
  "vote.reveal": ["reveal the votes", "show the votes", "show me the results of the vote", "end the vote", "close voting and reveal"],
  "vote.summarize": ["summarize the votes", "sum up the vote", "summarise the voting", "recap the results"],
  "ideas.start": ["start a private round", "start a silent brainstorm about risks", "run a private ideas round", "open an anonymous round"],
  "ideas.reveal": ["reveal ideas", "reveal the ideas", "show everyone's ideas", "reveal the private round"],
  "ideas.cluster": ["cluster the ideas", "group the ideas into themes", "cluster ideas"],
  "comments.add": ["comment on Pricing page: too long", "comment on \"Onboarding email\" — needs a CTA", "add a comment on the note Pricing page: check numbers", "comment: looks good"],
  "comments.list": ["show comments", "show me all the comments", "list comments", "what are the comments", "any comments?"],
  "comments.resolve": ["resolve all comments", "resolve the comments", "close all the comments", "resolve comments on Pricing page"],
  "versions.list": ["show versions", "show version history", "list the earlier versions", "show me the history"],
  "versions.restore": ["restore yesterday's version", "go back to the previous version", "revert to the last version", "roll back to this morning's version"],
  "slate.copy": ["make a copy", "make a copy of this slate", "duplicate this slate", "copy this slate as Plan B", "clone the slate"],
  "slate.delete": ["delete this slate", "Delete the slate.", "trash this slate", "remove this slate", "get rid of this slate"],
  "trash.restore": ["restore from trash", "restore a slate from the trash", "open the trash", "undelete Q3 retro", "recover my deleted slate Roadmap"],
  "project.move": ["move this to project Launch", "move this slate into the Launch project", "put it in folder Drafts", "file this under project Q4", "move this to a project"],
  "cards.sync": ["sync with Linear", "sync the cards with linear", "sync linear", "update the board from Linear"],
  "cards.bind": ["bind Linear cards", "link the cards to Linear", "bind the card Fix login to ENG-212", "connect this board to linear"],
  signoff: ["mark as reviewed", "mark this as reviewed", "sign off", "sign off on this", "approve this version"],
  "evidence.training": ["send our security training evidence to Sprinto", "send the training report to Drata", "upload our annual security training completions to Vanta", "send the tabletop after-action report to Drata", "send our ransomware tabletop to compliance"],
  "evidence.send": ["send to Vanta", "send this to Drata", "send the evidence to Sprinto", "upload it to secureframe", "send to compliance", "send it to the compliance tool"],
  settings: ["turn on grid", "turn off the grid", "hide the grid", "snap to objects", "stop snapping to objects", "mind map mode", "turn on mind map mode", "turn on follow me", "everyone follow me", "stop follow me", "make the background dark", "change the background to #112233", "set the line color to blue", "turn on auto-size", "turn on snapping", "make the background navy blue"],
  undo: ["undo that", "undo", "Undo the last change", "take that back"],
  redo: ["redo", "redo that", "do that again"],
  "recipes.pauseMine": ["pause my recipes", "pause all my recipes", "resume my recipes", "turn off our recipes"],
  "recipes.run": ["run the Living architecture recipe now", "run the standup recipe", "run recipe digest now"],
  "recipes.list": ["list my recipes", "show my recipes", "what are my recipes doing", "which recipes are running"],
  "library.submit": ["submit to the library", "submit this to the library", "publish this slate to the shared library", "submit to library"],
  "brand.apply": ["apply our brand kit", "use our brand", "apply the brand colors to this slate", "make this on-brand", "brand this slate"],
};

test("every phrasing resolves to its intent and registry action", () => {
  for (const [intent, phrases] of Object.entries(PHRASES)) {
    const row = FACILITATION_ROWS.find((r) => r.intent === intent);
    assert.ok(row, `a row for ${intent}`);
    for (const phrase of phrases) {
      const found = matchChatIntent(phrase);
      assert.ok(found, `"${phrase}" matches`);
      assert.equal(found.intent, intent, `"${phrase}" -> ${intent} (got ${found.intent})`);
      assert.equal(found.actionId, row.actionId);
    }
  }
  assert.deepEqual(Object.keys(PHRASES).sort(), FACILITATION_ROWS.map((r) => r.intent).sort(), "every row is covered");
});

test("drawing requests and look-alikes go to the drawing model, not a command", () => {
  for (const phrase of [
    "draw a voting flow", "draw a flowchart of how we vote on features", "make a diagram of the comment workflow", "add a note about versions",
    "show how a timer works", "brainstorm ideas for the offsite", "move this note to the left", "move the cards into Done", "add the retro to project Launch",
    "make a recipe that posts Linear bugs every Monday", "make this a recipe", "what should we vote on?", "A board where ideas go in piles of five",
    "sign up flow: landing, sign up, confirm", "delete the note Pricing page", "copy the notes into a new column", "make the notes blue",
    "start a workshop", "set up a retro", "comment", "versions", "undo everything I did yesterday and redraw the plan with five lanes",
  ]) {
    assert.equal(matchChatIntent(phrase), null, `"${phrase}" is not a command`);
  }
  assert.equal(matchChatIntent("start a vote\nand then draw a flow"), null, "several lines are never a command");
  assert.equal(matchChatIntent("x".repeat(500)), null);
});

test("params: minutes, prompts, names and colors are read from the words", () => {
  assert.deepEqual(matchChatIntent("start a vote (5 minutes)").params, { seconds: 300 });
  assert.deepEqual(matchChatIntent("start a vote").params, { seconds: null });
  assert.deepEqual(matchChatIntent("set a 10 minute timer").params, { action: "start", seconds: 600 });
  assert.deepEqual(matchChatIntent("pause the timer").params, { action: "pause" });
  assert.deepEqual(matchChatIntent("start a private round about What went well?").params, { prompt: "What went well" });
  assert.deepEqual(matchChatIntent("comment on Pricing page: Too long").params, { noteWords: "Pricing page", text: "Too long" });
  assert.deepEqual(matchChatIntent("move this to project Launch Q4").params, { projectWords: "Launch Q4" });
  assert.deepEqual(matchChatIntent("move this to a project").params, { projectWords: null });
  assert.deepEqual(matchChatIntent("restore yesterday's version").params, { which: "yesterday" });
  assert.deepEqual(matchChatIntent("send to Vanta").params, { destination: "vanta" });
  assert.deepEqual(matchChatIntent("send to compliance").params, { destination: null });
  assert.deepEqual(matchChatIntent("turn off the grid").params.changes, { showGrid: false });
  assert.deepEqual(matchChatIntent("turn on follow me").params.changes, { followMe: true });
  assert.deepEqual(matchChatIntent("stop follow me").params.changes, { followMe: false });
  assert.deepEqual(matchChatIntent("make the background dark").params.changes, { background: { color: "#1f2430" } });
  assert.deepEqual(matchChatIntent("pause my recipes").params, { paused: true });
  assert.deepEqual(matchChatIntent("resume my recipes").params, { paused: false });
  assert.deepEqual(matchChatIntent("run the Standup board recipe now").params, { name: "Standup board" });
  assert.equal(secondsIn("half an hour"), 1800);
  assert.equal(colorFrom("#abc"), "#aabbcc");
  assert.equal(colorFrom("chartreuse-ish"), null);
  assert.equal(commandWords("Hey Slatebox, could you please start a vote?"), "start a vote");
  assert.equal(matchChatIntent("make the background chartreuse-ish"), null, "an unknown color is not guessed");
});

test("every row names its registry action and MCP tool; person-only rows say why", () => {
  const registry = createAppRegistry();
  // registry actions an agent reaches as a typed tool; the enterprise ones (recipes.*, cards.*, evidence.*) come from enterprise/
  const coreTools = new Map(registry.list().filter((a) => a.tool?.name).map((a) => [a.id, a.tool.name]));
  const local = new Set(["canvas.undo", "canvas.redo"]);
  for (const row of CHAT_INTENT_ROWS) {
    assert.ok(typeof row.mcpTool === "string" && /^[a-z_]+$/.test(row.mcpTool), `${row.intent}: mcpTool`);
    assert.ok(typeof row.actionId === "string" && row.actionId.includes("."), `${row.intent}: actionId`);
    if (row.personOnly) {
      assert.ok(row.personOnlyReason?.length > 20, `${row.intent}: says why only the person`);
      assert.ok(coreTools.has(row.mcpTool === "request_sign_off" ? "signoffs.request" : "evidence.request"), `${row.intent}: an agent's handoff tool exists`);
      continue;
    }
    if (local.has(row.actionId)) continue;
    if (coreTools.has(row.actionId)) assert.equal(coreTools.get(row.actionId), row.mcpTool, `${row.intent}: the chat's action is the MCP tool's action`);
  }
  // the person-only actions stay person-only
  assert.deepEqual(registry.get("slates.attest").principals, ["person"]);
  assert.equal(coreTools.get("signoffs.request"), "request_sign_off");
  assert.equal(coreTools.get("evidence.request"), "request_evidence_send");
  assert.equal(coreTools.get("brand.get"), "get_brand_kit");
  assert.equal(coreTools.get("brand.apply"), "apply_brand_kit");
});

test("confirm gating: delete, restore and comment removal never run without Confirm", async () => {
  const calls = [];
  const ctx = {
    shareId: "s1", now: () => new Date("2026-12-04T12:00:00Z"), slate: { name: "Plan", nodes: [] },
    call: async (id, input) => { calls.push(id); if (id === "versions.list") return { versions: [{ versionId: "v1", created: "2026-12-03T10:00:00Z", notes: 1 }] }; if (id === "comments.list") return { comments: [{ commentId: "k", noteId: "n", yours: true, text: "x" }] }; return {}; },
    local: { leaveSlate: () => {} },
  };
  const del = await startIntent(matchChatIntent("delete this slate"), ctx);
  const rest = await startIntent(matchChatIntent("restore yesterday's version"), ctx);
  const list = await startIntent(matchChatIntent("show comments"), ctx);
  const rem = await pressCard(list.card, { button: "remove", values: { commentId: "k" } }, ctx);
  assert.deepEqual(calls, ["versions.list", "comments.list"], "only reads so far");
  for (const card of [del.card, rest.card, rem.card]) {
    assert.equal(card.kind, "confirm");
    for (const button of ["cancel", "close", undefined, "anything"]) await pressCard(card, { button }, ctx);
  }
  assert.deepEqual(calls, ["versions.list", "comments.list"], "no press but Confirm runs them");
  await pressCard(del.card, { button: "confirm" }, ctx);
  await pressCard(rest.card, { button: "confirm" }, ctx);
  await pressCard(rem.card, { button: "confirm" }, ctx);
  assert.deepEqual(calls.slice(2), ["slates.delete", "versions.restore", "comments.remove"]);
  // the rows that are destructive say so
  for (const intent of ["slate.delete", "versions.restore"]) assert.equal(FACILITATION_ROWS.find((r) => r.intent === intent).confirm, true, intent);
});

test("person-only actions run only from the card's own button", async () => {
  const calls = [];
  const ctx = { shareId: "s1", slate: {}, call: async (id) => { calls.push(id); if (id === "attestations.list") return { attestations: [{ attestationId: "a".repeat(20) }] }; if (id === "evidence.destinations") return { enabled: true, destinations: [{ id: "vanta", name: "Vanta", connected: true }] }; return { attestation: {} }; } };
  const sign = await startIntent(matchChatIntent("sign off"), ctx);
  const send = await startIntent(matchChatIntent("send to vanta"), ctx);
  assert.ok(!calls.includes("slates.attest") && !calls.includes("evidence.send"));
  await pressCard(sign.card, { button: "cancel" }, ctx);
  await pressCard(send.card, { button: "cancel" }, ctx);
  assert.ok(!calls.includes("slates.attest") && !calls.includes("evidence.send"), "Not now sends nothing");
  await pressCard(sign.card, { button: "signoff", values: { note: "ok" } }, ctx);
  await pressCard(send.card, { button: "send", values: { target: "C-1" } }, ctx);
  assert.ok(calls.includes("slates.attest") && calls.includes("evidence.send"));
});
