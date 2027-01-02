// Ask Slatebox's facilitation rows (conversational parity unit 5): every phrasing resolves to its intent and
// registry action, drawing requests and look-alikes fall through to the drawing model, every row names its MCP
// tool, and destructive actions never run without the person's Confirm.
import { LEFT_OUT, REPLACED } from "../web/app/imports/api/common/left-out.mjs";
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
  "comments.remove": ["remove Ben's comment", "delete my comment", "Please remove Ben Hale's comment on Pricing page.", "delete the comment on Onboarding email", "remove James' comment"],
  "comments.resolve": ["resolve all comments", "resolve the comments", "close all the comments", "resolve comments on Pricing page"],
  "versions.list": ["show versions", "show version history", "list the earlier versions", "show me the history", "who moved what", "who changed what on this board", "show the changes", "show me the latest changes on the board"],
  "versions.restore": ["restore yesterday's version", "go back to the previous version", "revert to the last version", "roll back to this morning's version"],
  "slate.copy": ["make a copy", "make a copy of this slate", "duplicate this slate", "copy this slate as Plan B", "clone the slate"],
  "slate.delete": ["delete this slate", "Delete the slate.", "trash this slate", "remove this slate", "get rid of this slate"],
  "trash.restore": ["restore from trash", "restore a slate from the trash", "open the trash", "undelete Q3 retro", "recover my deleted slate Roadmap"],
  "project.move": ["move this to project Launch", "move this slate into the Launch project", "put it in folder Drafts", "file this under project Q4", "move this to a project"],
  "cards.sync": ["sync with Linear", "sync the cards with linear", "sync linear", "update the board from Linear"],
  "cards.bind": ["bind Linear cards", "link the cards to Linear", "bind the card Fix login to ENG-212", "connect this board to linear"],
  signoff: ["mark as reviewed", "mark this as reviewed", "sign off", "sign off on this", "approve this version",
    "sign off this slate", "Sign off this slate.", "sign off on this slate", "sign off this board", "sign off on this board", "sign off on it", "sign off the slate", "sign this slate off", "sign it off",
    "can you sign off this slate?", "please sign off our slate", "sign-off this version", "mark this slate as reviewed", "mark the board as reviewed", "approve this slate"],
  "evidence.training": ["send our security training evidence to Sprinto", "send the training report to Drata", "upload our annual security training completions to Vanta", "send the tabletop after-action report to Drata", "send our ransomware tabletop to compliance"],
  "evidence.send": ["send to Vanta", "send this to Drata", "send the evidence to Sprinto", "upload it to secureframe", "send to compliance", "send it to the compliance tool"],
  settings: ["turn on grid", "turn off the grid", "hide the grid", "snap to objects", "stop snapping to objects", "mind map mode", "turn on mind map mode", "turn on follow me", "everyone follow me", "stop follow me", "make the background dark", "change the background to #112233", "set the line color to blue", "turn on auto-size", "turn on snapping", "make the background navy blue"],
  undo: ["undo that", "undo", "Undo the last change", "take that back"],
  redo: ["redo", "redo that", "do that again"],
  "recipes.pauseMine": ["pause my recipes", "pause all my recipes", "resume my recipes", "turn off our recipes"],
  "recipes.run": ["run the Living architecture recipe now", "run the standup recipe", "run recipe digest now"],
  "recipes.list": ["list my recipes", "show my recipes", "what are my recipes doing", "which recipes are running"],
  "recipes.repoSync": ["sync this recipe's slates to our repo docs folder", "keep the infrastructure diagrams in our repo", "sync the roadmap recipe to acme/web docs/roadmap", "Sync the standup recipe to GitHub.", "turn on GitHub sync for the roadmap recipe", "keep the Living architecture diagrams in the repository"],
  "recipes.repoSyncOff": ["stop syncing the roadmap recipe to GitHub", "stop syncing Living architecture to the repo", "turn off repo sync for the roadmap recipe", "don't sync the standup recipe to github any more"],
  "recipes.saveToRepo": ["save the roadmap recipe to the repo now", "save this slate to the repo now", "push the roadmap recipe to GitHub", "save it to the repository"],
  "recipes.pullRequestsWaiting": ["do I need to merge anything?", "is there a pull request waiting?", "Is there a PR waiting for me", "anything to merge?", "what pull requests are waiting"],
  "recipes.repoSyncStatus": ["where does the roadmap recipe sync to", "is the roadmap recipe synced", "is Living architecture synced to GitHub", "where does it sync", "show the github sync status for diagram as code", "is diagrams as code synced", "is Diagrams as code synced?"],
  "library.submit": ["submit to the library", "submit this to the library", "publish this slate to the shared library", "submit to library"],
  "brand.apply": ["apply our brand kit", "use our brand", "apply the brand colors to this slate", "make this on-brand", "brand this slate"],
  // the facts on an infographic slate (chat-intents/infographic-facts.mjs; a fact edit only where the notes carry facts)
  "infographic.fact": ["change the 6 to 7 and cite NIST SP 800-61r3", "update the source for the 2025 fact", "replace 62% with 64%", "the 4 should be 5"],
  "infographic.relayout": ["re-lay out from facts", "tidy the infographic layout", "lay out the infographic again", "relayout the infographic"],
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
    // Sync to GitHub: drawing it, or making a new recipe that mentions a repository, is never the sync command
    "draw a repo sync flow", "Draw how we sync the repo to GitHub", "make a recipe that keeps our roadmap in acme/web docs", "create a recipe that syncs our board to GitHub",
    "stop syncing with linear", "is this board synced with linear", "is my code synced", "is the code synced", "keep these notes tidy", "keep this in mind", "save this", "diagram the GitHub sync",
    // about sign-offs, or something else than what is on screen: never the card
    "who signed off this slate?", "has this been signed off?", "is this slate signed off?", "was this board signed off", "when was this signed off?", "who can sign off this slate?", "how do I sign off this slate?",
    "don't sign off this slate", "sign off this slate and send it to Vanta", "sign off flow: request, review, approve", "draw a sign-off process", "sign off the budget", "approve the budget", "approve it", "approve",
    // the facts on an infographic slate: drawing them is never the fact edit or the re-layout
    "draw a timeline of facts", "make an infographic about NIST SP 800-61r3", "tidy the layout", "relayout the slate", "add a source for the diagram",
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
  assert.deepEqual(matchChatIntent("sync the roadmap recipe to acme/web docs/roadmap").params, { name: "roadmap", repo: "acme/web", folder: "docs/roadmap/", on: true });
  assert.deepEqual(matchChatIntent("keep the infrastructure diagrams in our repo").params, { name: "infrastructure", repo: null, folder: null, on: true });
  assert.deepEqual(matchChatIntent("sync this recipe's slates to our repo docs folder").params, { name: null, repo: null, folder: null, on: true }, "this recipe, and the default folder under docs/");
  assert.deepEqual(matchChatIntent("stop syncing the roadmap recipe to GitHub").params, { name: "roadmap", repo: null, folder: null, on: false });
  assert.deepEqual(matchChatIntent("save this slate to the repo now").params, { name: null });
  assert.deepEqual(matchChatIntent("where does the roadmap recipe sync to").params, { name: "roadmap" });
  assert.equal(matchChatIntent("sync the roadmap recipe to acme/web ../../etc").params.folder, null, "a folder that climbs out is never filled in");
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

// Sync to GitHub from Ask Slatebox: the form first (nothing is written until Turn on sync), a public
// repository and the default branch wait on the person's tick, turning it off asks first, and "save it to
// the repo now" runs Save to repo now for the recipe that keeps this slate.
function syncCtx(extra = {}) {
  const calls = [];
  const views = { r1: { on: false, state: "off", repo: null, folder: "docs/roadmap/", mode: "pull_request", branch: "slatebox/roadmap" } };
  const ctx = {
    shareId: "s1", typed: true, slate: { projectId: "p1", name: "Roadmap" },
    call: async (id, input) => {
      calls.push([id, input]);
      if (id === "recipes.list") return { recipes: [{ instanceId: "r1", name: "Roadmap", state: "active" }, { instanceId: "r2", name: "Living architecture: infrastructure", state: "active" }] };
      if (id === "recipes.mine") return { paused: false, count: 2 };
      if (id === "recipes.repoSyncStatus") return views[input.instanceId] ?? { on: false, state: "off" };
      if (id === "recipes.checkRepoSync") return { repo: input.repo, installed: true, canWrite: true, private: true, defaultBranch: "main", fix: null, sharesWith: [] };
      if (id === "recipes.syncedOn") return { synced: [{ instanceId: "r1", repo: "acme/web", path: "docs/roadmap/roadmap.md", canSave: true }] };
      if (id === "recipes.setRepoSync") {
        if (extra.publicRepo && !input.confirmPublic && input.repoSync.on) throw Object.assign(new Error("public"), { error: "confirm_public", reason: "acme/web is public.", details: { details: { count: 3, said: "mark1", ...(input.instanceId === "r2" && { also: "The Runtime map is among them." }) } } });
        if (input.repoSync.mode === "default_branch" && !input.confirmDefaultBranch && input.repoSync.on) throw Object.assign(new Error("default"), { error: "confirm_default_branch" });
        views[input.instanceId] = input.repoSync.on ? { ...input.repoSync, state: "waiting", last: null, sharesWith: [] } : { on: false, state: "off" };
        return { recipe: {}, repoSync: views[input.instanceId] };
      }
      return {};
    },
  };
  return { ctx, calls, writes: () => calls.filter(([id]) => id === "recipes.setRepoSync" || id === "recipes.saveNow") };
}

test("the sign-off card offers the person's own statement only where the save log cannot tell, and sends it only when ticked", async () => {
  for (const [current, offered] of [[{ ownChange: "unconfirmed", statement: "I made no changes since the last sign-off." }, true], [{ ownChange: "yes", statement: "I made no changes since the last sign-off." }, false], [{ ownChange: "no" }, false], [null, false]]) {
    const sent = [];
    const ctx = { shareId: "s1", slate: {}, call: async (id, input) => {
      if (id === "attestations.list") { if (!current) throw new Error("offline"); return { current, attestations: [] }; }
      sent.push(input);
      return { attestation: { verifyUrl: "https://app.example/verify/a", ownChange: current?.ownChange, ...(input.noChanges && { statement: current.statement }) } };
    } };
    const { card } = await startIntent({ intent: "signoff", params: {} }, ctx);
    assert.equal(card.statement, offered ? current.statement : undefined);
    const plain = await pressCard(card, { button: "signoff", values: { note: "ok" } }, ctx);
    const ticked = await pressCard(card, { button: "signoff", values: { note: "ok", noChanges: true } }, ctx);
    assert.deepEqual(sent, [{ shareId: "s1", note: "ok" }, { shareId: "s1", note: "ok", ...(offered && { noChanges: true }) }]);
    assert.equal(plain.reply.includes("could not be confirmed"), offered);
    assert.equal(ticked.reply.includes("I made no changes since the last sign-off."), offered);
  }
});

test("the sign-off card says before it is signed that the slate still hides some notes, and only then", async () => {
  for (const hidesNotes of [true, undefined]) {
    const ctx = { shareId: "s1", slate: {}, call: async () => ({ current: { ownChange: "no", hidesNotes }, attestations: [] }) };
    const { card } = await startIntent({ intent: "signoff", params: {} }, ctx);
    assert.equal(card.stillHidden, hidesNotes && "This slate still hides some notes. They're part of what you sign.");
  }
});

test("Sync to GitHub in Ask Slatebox: a prefilled form, nothing written until Turn on sync", async () => {
  const { ctx, calls, writes } = syncCtx();
  const out = await startIntent(matchChatIntent("sync the roadmap recipe to acme/web docs/roadmap"), ctx);
  assert.equal(out.card.kind, "repo-sync");
  assert.equal(out.card.mode, "form");
  assert.equal(out.card.instanceId, "r1", "the recipe is found by its name in this slate's project");
  assert.deepEqual([out.card.repoSync.repo, out.card.repoSync.folder], ["acme/web", "docs/roadmap/"]);
  assert.ok(calls.some(([id, input]) => id === "recipes.checkRepoSync" && input.repo === "acme/web" && input.writeMode === "pull_request"), "the repository is checked");
  assert.deepEqual(writes(), [], "only reads so far");
  for (const button of ["cancel", undefined, "anything"]) await pressCard(out.card, { button }, ctx);
  assert.deepEqual(writes(), [], "no press but Turn on sync writes");
  const on = await pressCard(out.card, { button: "turnOn", values: { repo: "acme/web", folder: "docs/roadmap/", mode: "pull_request" } }, ctx);
  assert.deepEqual(writes().map(([id, input]) => [id, input.instanceId, input.repoSync]), [["recipes.setRepoSync", "r1", { on: true, repo: "acme/web", mode: "pull_request", folder: "docs/roadmap/", branch: "slatebox/roadmap" }]]);
  assert.match(on.reply, /"Roadmap" syncs to acme\/web docs\/roadmap\/, through a pull request you merge/);
  assert.equal(on.card.mode, "status");
  // where it syncs, asked after
  const where = await startIntent(matchChatIntent("where does the roadmap recipe sync to"), ctx);
  assert.equal(where.card.mode, "status");
  assert.match(where.reply, /syncs to acme\/web docs\/roadmap\//);
});

test("Sync to GitHub in Ask Slatebox: no recipe named, pick one; a public repository and the default branch wait on the tick", async () => {
  const { ctx, writes } = syncCtx({ publicRepo: true });
  const out = await startIntent(matchChatIntent("keep these slates in our repo"), ctx);
  assert.equal(out.card.instanceId, null, "two recipes here: which one?");
  assert.deepEqual(out.card.recipes.map((r) => r.instanceId), ["r1", "r2"]);
  const picked = await pressCard(out.card, { button: "pick", values: { instanceId: "r2" } }, ctx);
  assert.equal(picked.card.instanceId, "r2");
  const refused = await pressCard(picked.card, { button: "turnOn", values: { repo: "acme/web" } }, ctx);
  assert.deepEqual(refused.card.confirm, { kind: "public", count: 3, said: "mark1" });
  assert.match(refused.reply, /acme\/web is public\. Anyone on the internet will be able to read 3 slates, including ones only your team can see now\. The Runtime map is among them\. Tick the box/);
  const cloud = await pressCard((await pressCard(out.card, { button: "pick", values: { instanceId: "r1" } }, ctx)).card, { button: "turnOn", values: { repo: "acme/web" } }, ctx);
  assert.match(cloud.reply, /only your team can see now\. It shows what runs in your cloud\. Tick the box/);
  const confirmed = await pressCard(refused.card, { button: "turnOn", values: { repo: "acme/web", confirmPublic: true } }, ctx);
  assert.equal(confirmed.card.mode, "status");
  assert.equal(writes().at(-1)[1].confirmPublic, true, "the tick goes with the call");
  assert.equal(writes().at(-1)[1].confirmSaid, "mark1", "and what it was ticked under");
  // the public tick counts only on the card that asked it (the same repository); then the default branch waits on its own tick
  const branch = await pressCard({ ...refused.card }, { button: "turnOn", values: { repo: "acme/web", mode: "default_branch", confirmPublic: true } }, ctx);
  assert.equal(branch.card.confirm.kind, "default_branch");
  const unasked = await pressCard({ ...picked.card }, { button: "turnOn", values: { repo: "acme/web", confirmPublic: true } }, ctx);
  assert.equal(unasked.card.confirm.kind, "public", "a tick the card never showed is not a yes");
  const moved = await pressCard({ ...refused.card }, { button: "turnOn", values: { repo: "acme/other", confirmPublic: true } }, ctx);
  assert.equal(moved.card.confirm.kind, "public", "a yes for acme/web never goes to another repository");
});

test("Sync to GitHub in Ask Slatebox: turning it off asks first and keeps the files; save it to the repo now", async () => {
  const { ctx, writes } = syncCtx();
  const on = await startIntent(matchChatIntent("sync the roadmap recipe to acme/web docs/roadmap"), ctx);
  await pressCard(on.card, { button: "turnOn", values: { repo: "acme/web", folder: "docs/roadmap/" } }, ctx);
  const off = await startIntent(matchChatIntent("stop syncing the roadmap recipe to GitHub"), ctx);
  assert.equal(off.card.mode, "off");
  assert.match(off.reply, /The files already in the repository stay/);
  assert.equal(writes().length, 1, "asking writes nothing");
  const done = await pressCard(off.card, { button: "turnOff" }, ctx);
  assert.deepEqual(writes().at(-1)[1], { instanceId: "r1", repoSync: { on: false } });
  assert.match(done.reply, /Stopped syncing "Roadmap"\. The files already in the repository stay\./);
  const save = await startIntent(matchChatIntent("save this slate to the repo now"), ctx);
  assert.deepEqual(writes().at(-1), ["recipes.saveNow", { instanceId: "r1", shareId: "s1" }], "the recipe that keeps this slate");
  assert.match(save.reply, /Saving this slate to acme\/web now/);
  // words the person did not type wait for a click
  const outside = await startIntent(matchChatIntent("save the roadmap recipe to the repo now"), { ...ctx, typed: false });
  assert.equal(outside.card.kind, "confirm");
});

// A slate a recipe in ANOTHER project keeps (owner report 2026-12-07, PROD v2.15.2): the slate's chips say
// "Synced: billing-and-team-managem…" and "Kept up to date by GitHub architect", but the recipes live in the
// dogfood project "Diagrams as code · Slatebox/slatebox". Ask Slatebox looked only in the slate's own project
// and said "This slate's project has no recipes yet." It now finds the recipes the chips show (recipes.syncedOn
// and recipes.notesOn, which list only what this person may already see), fuzzily by name.
function keptElsewhereCtx({ canSave = true } = {}) {
  const calls = [];
  const ctx = {
    shareId: "billing", typed: true, slate: { projectId: "modules", name: "Modules — Slatebox platform › Billing and team management" },
    call: async (id, input) => {
      calls.push([id, input]);
      if (id === "recipes.list") return { recipes: [] };
      if (id === "recipes.mine") return { paused: false, count: 2 };
      if (id === "recipes.syncedOn") return { synced: [{ instanceId: "dac", name: "Diagrams as code · Slatebox/slatebox", state: "active", repo: "Slatebox/slatebox", path: "docs/architecture/c4/components/billing-and-team-management.mmd", commit: "abc1234def567", pending: true, canSave, savesDueAt: null }] };
      if (id === "recipes.notesOn") return { recipes: [
        { instanceId: "arch", name: "Living architecture: code", agentName: "GitHub architect", state: "active", noteIds: ["n1"], projectId: "92YSrQ87WPQXzSDTy" },
        // a keeper this person cannot open: the chip shows its name, the chat never names or runs it
        { instanceId: "hidden", name: "Secret digest", agentName: "Digest writer", state: "active", noteIds: ["n2"] },
      ] };
      // Diagrams as code has no Sync to GitHub of its own (repoSync: false): it IS the file sync
      if (id === "recipes.repoSyncStatus") return { on: false, state: "off", repo: null };
      return {};
    },
  };
  return { ctx, calls, writes: () => calls.filter(([id]) => ["recipes.setRepoSync", "recipes.saveNow", "recipes.run"].includes(id)) };
}

test("the owner's words find the recipe that keeps this slate from another project, with Save to repo now", async () => {
  const { ctx, writes } = keptElsewhereCtx();
  const found = matchChatIntent("show the github sync status for diagram as code");
  assert.equal(found.intent, "recipes.repoSyncStatus");
  const out = await startIntent(found, ctx);
  assert.doesNotMatch(out.reply, /no recipes yet/, "it is not 'no recipes yet'");
  assert.equal(out.card.kind, "repo-sync");
  assert.equal(out.card.mode, "status");
  assert.equal(out.card.instanceId, "dac", "\"diagram as code\" names \"Diagrams as code · Slatebox/slatebox\"");
  assert.equal(out.reply, "\"Diagrams as code · Slatebox/slatebox\" keeps this slate in step with Slatebox/slatebox docs/architecture/c4/components/billing-and-team-management.mmd @ abc1234, with changes waiting in its pull request.");
  assert.equal(out.card.canSave, true, "an editor gets Save to repo now");
  assert.deepEqual(writes(), [], "asking writes nothing");
  const saved = await pressCard(out.card, { button: "saveNow" }, ctx);
  assert.deepEqual(writes(), [["recipes.saveNow", { instanceId: "dac" }]]);
  assert.match(saved.reply, /Saving "Diagrams as code · Slatebox\/slatebox" to its repository now/);
});

test("kept from another project: no name, a name nobody has, and other phrasings pick the one that keeps this slate", async () => {
  const { ctx } = keptElsewhereCtx();
  for (const phrase of ["where does it sync", "is this slate synced to github", "show the github sync status for diagrams as code", "is the Diagrams as Code recipe synced", "where does the diagram recipe sync to"]) {
    const out = await startIntent(matchChatIntent(phrase), ctx);
    assert.equal(out.card?.instanceId, "dac", phrase);
    assert.match(out.reply, /keeps this slate in step with Slatebox\/slatebox/, phrase);
  }
  const other = await startIntent(matchChatIntent("show the github sync status for the roadmap"), ctx);
  assert.equal(other.card.instanceId, "dac");
  assert.match(other.reply, /^No recipe here is called "roadmap", so here is the one that keeps this slate\. "Diagrams as code/);
});

test("kept from another project: a viewer sees the status without Save to repo now; stopping it says where", async () => {
  const { ctx, writes } = keptElsewhereCtx({ canSave: false });
  const out = await startIntent(matchChatIntent("show the github sync status for diagram as code"), ctx);
  assert.equal(out.card.instanceId, "dac");
  assert.equal(out.card.canSave, false, "only editors save");
  const off = await startIntent(matchChatIntent("stop syncing diagram as code to github"), ctx);
  assert.equal(off.card.mode, "status");
  assert.match(off.reply, /keeps this slate in step with Slatebox\/slatebox .*It stops when you pause or delete the recipe in its project's Recipes tab\./);
  assert.deepEqual(writes(), [], "nothing written");
});

test("kept from another project: run now and save to the repo find it too; a keeper this person cannot open is never named", async () => {
  const { ctx, writes } = keptElsewhereCtx();
  const run = await startIntent(matchChatIntent("run the GitHub architect recipe now"), ctx);
  assert.match(run.reply, /^Running "Living architecture: code" now/);
  assert.deepEqual(writes().at(-1), ["recipes.run", { instanceId: "arch", reason: "Asked in Ask Slatebox" }]);
  assert.deepEqual(run.card.recipes.map((r) => r.instanceId), ["dac", "arch"], "the status card lists the recipes keeping this slate");
  const save = await startIntent(matchChatIntent("save diagrams as code to the repo now"), ctx);
  assert.deepEqual(writes().at(-1), ["recipes.saveNow", { instanceId: "dac" }]);
  assert.match(save.reply, /^Saving "Diagrams as code · Slatebox\/slatebox"/);
  const hidden = await startIntent(matchChatIntent("run the secret digest recipe"), ctx);
  assert.match(hidden.reply, /^There is no recipe called "secret digest" in this slate's project or keeping this slate\. Pick one\./);
  assert.ok(!writes().some(([, input]) => input.instanceId === "hidden"), "never runs a recipe the person cannot see");
  assert.ok(!JSON.stringify(hidden.card).includes("hidden"), "never lists it");
  // a typo'd run is never a guess: it runs at once
  const typo = await startIntent(matchChatIntent("run the standup recipe"), ctx);
  assert.match(typo.reply, /^There is no recipe called "standup"/);
  assert.equal(writes().filter(([id]) => id === "recipes.run").length, 1);
});

test("a slate with no recipes anywhere still says so", async () => {
  const calls = [];
  const ctx = { shareId: "s9", typed: true, slate: { projectId: "p9" }, call: async (id, input) => { calls.push([id, input]); if (id === "recipes.list") return { recipes: [] }; if (id === "recipes.syncedOn") return { synced: [] }; if (id === "recipes.notesOn") return { recipes: [] }; return {}; } };
  const out = await startIntent(matchChatIntent("show the github sync status for diagram as code"), ctx);
  assert.equal(out.reply, 'This slate\'s project has no recipes yet. Say "make a recipe" to set one up.');
});

test("a restore confirmed in chat says when something of the version could not be kept", async () => {
  const press = async (answer) => {
    const ctx = { shareId: "s1", now: () => new Date("2026-12-04T12:00:00Z"), slate: { name: "Plan", nodes: [] }, call: async (id) => (id === "versions.list" ? { versions: [{ versionId: "v1", created: "2026-12-03T10:00:00Z", notes: 1 }] } : answer) };
    return (await pressCard((await startIntent(matchChatIntent("restore yesterday's version"), ctx)).card, { button: "confirm" }, ctx)).reply;
  };
  const plain = await press({ ok: true });
  assert.match(plain, /^Restored the version from /);
  assert.equal(await press({ ok: true, warnings: [LEFT_OUT] }), `${plain} ${LEFT_OUT}`);
  assert.equal(await press({ ok: true, warnings: [REPLACED, "for a program"] }), `${plain} Changes other people made just before were replaced. The slate as it was is in Versions.`);
});

test("the sign-off card says before the press that questions people sent stay out, also when they came onto the slate after it", async () => {
  const words = "Questions people sent from their phones aren't part of the signed version.";
  for (const there of [true, false]) {
    const sent = [];
    const ctx = { shareId: "s", call: async (id, input) => {
      if (id === "attestations.list") return { current: { canonicalVersion: there ? 2 : 1 }, attestations: [] };
      sent.push(input);
      if (input.withoutQuestions !== true) throw Object.assign(new Error("no"), { error: "questions_left_out" });
      return { ok: true, attestation: { verifyUrl: "https://app.example/verify/a" } };
    } };
    const { card } = await startIntent({ intent: "signoff", params: {} }, ctx);
    assert.equal(card.leftOut, there ? words : undefined);
    let out = await pressCard(card, { button: "signoff", values: { note: "Checked it" } }, ctx);
    if (!there) {
      assert.ok(out.reply.startsWith(words) && !out.closed, "nothing is signed before they read it");
      assert.deepEqual([out.card.leftOut, out.card.note], [words, "Checked it"]);
      out = await pressCard(out.card, { button: "signoff", values: {} }, ctx);
    }
    assert.equal(out.closed, true);
    assert.deepEqual(sent.map((input) => input.withoutQuestions), there ? [true] : [undefined, true]);
  }
});
