// Ask Slatebox transcripts, conversational parity unit 5: one per facilitation or slate-control action. Each
// says what a person would type, reads the reply and the card, presses the card's buttons, and checks the exact
// registry actions called (the ones MCP, exec and /api/v1 run) and that nothing else was.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ActionError, makeChat } from "./facilitation-harness.mjs";

const SHARE = "slate-1";
const note = (id, text, extra = {}) => ({ options: { id, text, ...extra }, relationships: { associations: [] } });
const NODES = [note("n1", "Pricing page"), note("n2", "Onboarding email"), note("c1", "a comment", { isComment: true })];
const view = { shareId: SHARE, round: { status: "open" }, timer: {} };

test("1. vote: start (5 minutes), then the timer, reveal and summarize", async () => {
  const chat = makeChat({ actions: { "votes.start": view, "timer.set": view, "votes.reveal": view, "votes.summarize": { asked: true, taskId: "t1" } } });
  const start = await chat.say("start a vote (5 minutes)");
  assert.equal(start.intent, "vote.start");
  assert.equal(start.mcpTool, "start_vote");
  assert.match(start.reply, /Started a dot vote with a 5-minute timer/);
  assert.equal(start.card.kind, "vote-timer");
  assert.deepEqual(chat.calls[0], { actionId: "votes.start", input: { shareId: SHARE, seconds: 300 } });
  await chat.say("set a 10 minute timer");
  assert.deepEqual(chat.calls[1], { actionId: "timer.set", input: { shareId: SHARE, action: "start", seconds: 600 } });
  const reveal = await chat.press("reveal");
  assert.match(reveal.reply, /Revealed the votes/);
  const sum = await chat.press("summarize");
  assert.match(sum.reply, /summary/);
  assert.deepEqual(chat.called, ["votes.start", "timer.set", "votes.reveal", "votes.summarize"]);
});

test("1b. a vote already running: starting another waits for Confirm, which replaces it", async () => {
  let first = true;
  const chat = makeChat({ actions: { "votes.start": (input) => { if (first) { first = false; throw new ActionError("vote_in_progress", "A vote is on."); } return view; } } });
  const out = await chat.say("start a vote");
  assert.equal(out.card.kind, "confirm");
  assert.deepEqual(chat.called, ["votes.start"]);
  await chat.press("confirm");
  assert.deepEqual(chat.calls[1], { actionId: "votes.start", input: { shareId: SHARE, replace: true } });
});

test("2. private round: start, reveal, cluster", async () => {
  const chat = makeChat({ actions: { "ideas.start": {}, "ideas.reveal": {}, "ideas.cluster": {} } });
  const out = await chat.say("start a private round on what went well");
  assert.equal(out.card.kind, "private-round");
  assert.deepEqual(chat.calls[0].input, { shareId: SHARE, prompt: "what went well" });
  await chat.press("reveal");
  await chat.press("cluster");
  assert.deepEqual(chat.called, ["ideas.start", "ideas.reveal", "ideas.cluster"]);
});

test("3. comments: add (pinned on the card, posted on Post), list, resolve", async () => {
  const comments = [{ commentId: "k1", noteId: "n1", author: "Ana", text: "Too long", yours: false, resolved: false }, { commentId: "k2", noteId: "n2", author: "Me", text: "Check", yours: true, resolved: false }];
  const chat = makeChat({ slate: { nodes: NODES }, actions: { "comments.add": { commentId: "k3" }, "comments.list": { comments }, "comments.resolve": { comments: 1 } } });
  const add = await chat.say("comment on Pricing page: shorten the headline");
  assert.equal(add.card.kind, "comment");
  assert.equal(add.card.noteId, "n1");
  assert.equal(add.card.notes.length, 2, "comments are not notes to pin to");
  assert.deepEqual(chat.called, [], "nothing posts until Post");
  await chat.press("post");
  assert.deepEqual(chat.calls[0], { actionId: "comments.add", input: { shareId: SHARE, noteId: "n1", text: "shorten the headline" } });
  const list = await chat.say("show comments");
  assert.equal(list.card.kind, "comments");
  assert.match(list.reply, /2 comments on this slate, 2 open/);
  await chat.say("resolve all comments");
  assert.deepEqual(chat.called, ["comments.add", "comments.list", "comments.list", "comments.resolve", "comments.resolve"]);
  assert.deepEqual(chat.calls.slice(3).map((c) => c.input.noteId), ["n1", "n2"]);
});

test("3b. removing a comment from the list waits for Confirm", async () => {
  const comments = [{ commentId: "k2", noteId: "n2", author: "Me", text: "Check", yours: true, resolved: false }];
  const chat = makeChat({ slate: { nodes: NODES }, actions: { "comments.list": { comments }, "comments.remove": { removed: true } } });
  await chat.say("show comments");
  const ask = await chat.press("remove", { commentId: "k2" });
  assert.equal(ask.card.kind, "confirm");
  assert.deepEqual(chat.called, ["comments.list"]);
  await chat.press("confirm");
  assert.deepEqual(chat.calls.at(-1), { actionId: "comments.remove", input: { shareId: SHARE, commentId: "k2" } });
});

test("3c. another person's comment: only for who holds \"Remove comments\" in the slate's team, asked first by name", async () => {
  const comments = [
    { commentId: "k1", noteId: "n1", author: "Ben Hale", text: "Too long", yours: false, resolved: false },
    { commentId: "k2", noteId: "n2", author: "Quinn Quie...", text: "Check", yours: false, resolved: false },
    { commentId: "k3", noteId: "n2", author: "Me Myself", text: "Mine", yours: true, resolved: false },
  ];
  const world = (removesOthers, more = {}) => makeChat({ slate: { nodes: NODES }, removesOthers, actions: { "comments.list": { comments }, "comments.remove": { removed: true }, ...more } });
  const goes = (card) => card.notes.flatMap((n) => n.comments).filter((c) => c.yours || c.removable).map((c) => c.commentId);
  for (const no of [undefined, async () => false, async () => { throw new Error("offline"); }, async () => "yes"]) {
    const chat = world(no);
    assert.deepEqual(goes((await chat.say("show comments")).card), ["k3"]);
    const said = await chat.say("remove Ben's comment");
    assert.equal(said.card, null);
    assert.match(said.reply, /^Only its author can remove that comment/);
    assert.equal(chat.called.includes("comments.remove"), false);
  }
  // the Slatebox agent's reply: whoever may edit the slate deletes it in the comments, so not "only its author"
  const replied = makeChat({ slate: { nodes: NODES }, actions: { "comments.list": { comments: [{ commentId: "k9", noteId: "n1", author: "Slatebox agent", text: "Done", yours: false, resolved: false }] } } });
  const about = await replied.say("remove the Slatebox agent's comment");
  assert.deepEqual([about.card, about.reply], [null, "If that is the Slatebox agent's own reply, whoever may edit this slate can delete it in the note's comments."]);
  const chat = world(async () => true);
  assert.deepEqual(goes((await chat.say("show comments")).card), ["k1", "k2", "k3"]);
  const ask = await chat.press("remove", { commentId: "k2" });
  assert.deepEqual([ask.card.kind, ask.card.title, ask.card.words], ["confirm", "Remove Quinn's comment?", "This can't be undone."]);
  assert.equal((await chat.press("cancel")).reply, "Nothing changed.");
  // said in one line: by the name, by the note, one's own
  for (const [words, title, commentId] of [["remove Ben's comment", "Remove Ben Hale's comment?", "k1"], ["delete ben hale's comment on Pricing page", "Remove Ben Hale's comment?", "k1"],
    ["delete the comment on Pricing page", "Remove Ben Hale's comment?", "k1"], ["delete my comment", "Remove your comment?", "k3"]]) {
    const removed = () => chat.called.filter((id) => id === "comments.remove").length, before = removed();
    const out = await chat.say(words);
    assert.equal(out.card.title, title, words);
    assert.equal(removed(), before, `${words}: nothing goes before Confirm`);
    await chat.press("confirm");
    assert.deepEqual(chat.calls.at(-1), { actionId: "comments.remove", input: { shareId: SHARE, commentId } });
  }
  // more than one, or none: the list, and nothing goes
  const before = chat.calls.filter((c) => c.actionId === "comments.remove").length;
  for (const words of ["remove the comment on Onboarding email", "remove Zed's comment"]) assert.equal((await chat.say(words)).card.kind, "comments", words);
  assert.equal(chat.calls.filter((c) => c.actionId === "comments.remove").length, before);
  // the right was taken away in between: the server's refusal is said
  const late = world(async () => true, { "comments.remove": () => { throw new ActionError("forbidden", "Only its author can remove a comment"); } });
  await late.say("remove Ben's comment");
  assert.match((await late.press("confirm")).reply, /Only its author/);
});

test("4. versions: list, pick one, Confirm, restored", async () => {
  const versions = [{ versionId: "v2", created: "2026-12-04T10:00:00Z", notes: 4 }, { versionId: "v1", created: "2026-12-03T09:00:00Z", notes: 3 }];
  const chat = makeChat({ actions: { "versions.list": { shareId: SHARE, count: 2, versions }, "versions.restore": { ok: true } } });
  const out = await chat.say("show versions");
  assert.equal(out.card.kind, "versions");
  const confirm = await chat.press("pick", { versionId: "v1" });
  assert.equal(confirm.card.kind, "confirm");
  assert.deepEqual(chat.called, ["versions.list"], "a restore never runs before Confirm");
  await chat.press("confirm");
  assert.deepEqual(chat.calls.at(-1), { actionId: "versions.restore", input: { shareId: SHARE, versionId: "v1" } });
  // "restore yesterday's version" goes straight to the confirm for yesterday's, and Cancel restores nothing
  const again = makeChat({ actions: { "versions.list": { shareId: SHARE, count: 2, versions } } });
  const y = await again.say("restore yesterday's version");
  assert.equal(y.card.kind, "confirm");
  assert.equal(y.card.action.input.versionId, "v1");
  const cancel = await again.press("cancel");
  assert.equal(cancel.reply, "Nothing changed.");
  assert.deepEqual(again.called, ["versions.list"]);
});

test("5. make a copy calls slates.copy (copy_slate) and links the copy", async () => {
  const chat = makeChat({ actions: { "slates.copy": { shareId: "copy-1", revision: 1 } } });
  const out = await chat.say("make a copy");
  assert.equal(out.mcpTool, "copy_slate");
  assert.deepEqual(chat.calls, [{ actionId: "slates.copy", input: { shareId: SHARE } }]);
  assert.deepEqual(out.card, { kind: "link", label: "Open the copy", href: "/canvas/copy-1" });
});

test("6. delete: a confirm card that names the trash; Confirm deletes, Cancel calls nothing", async () => {
  const chat = makeChat({ actions: { "slates.delete": { shareId: SHARE, deleted: true } } });
  const out = await chat.say("delete this slate");
  assert.equal(out.card.kind, "confirm");
  assert.match(out.card.words, /trash/);
  assert.match(out.card.words, /30 days/);
  assert.deepEqual(chat.called, []);
  const done = await chat.press("confirm");
  assert.match(done.reply, /trash for 30 days/);
  assert.deepEqual(chat.calls, [{ actionId: "slates.delete", input: { shareId: SHARE } }]);
  assert.deepEqual(chat.local, ["leaveSlate"]);
  const kept = makeChat({ actions: {} });
  await kept.say("delete this slate");
  await kept.press("cancel");
  assert.deepEqual(kept.called, [], "Cancel calls nothing");
});

test("7. restore from the trash: a picker, then trash.restore", async () => {
  const slates = [{ shareId: "old-1", name: "Q3 retro", purgeAt: "2026-12-30T00:00:00Z" }, { shareId: "old-2", name: "Roadmap", purgeAt: "2026-12-31T00:00:00Z" }];
  const chat = makeChat({ actions: { "trash.list": { slates }, "trash.restore": { shareId: "old-2", restored: true } } });
  const out = await chat.say("restore from trash");
  assert.equal(out.card.kind, "trash");
  await chat.press("restore", { shareId: "old-2" });
  assert.deepEqual(chat.calls.at(-1), { actionId: "trash.restore", input: { shareId: "old-2" } });
  // named: restored at once
  const named = makeChat({ actions: { "trash.list": { slates }, "trash.restore": { restored: true } } });
  await named.say("undelete Q3 retro");
  assert.deepEqual(named.calls.at(-1), { actionId: "trash.restore", input: { shareId: "old-1" } });
});

test("8. move to a project: the picker, then projects.moveSlate", async () => {
  const projects = [{ projectId: "p1", name: "Launch", kind: "drive", role: "owner" }, { projectId: "p2", name: "Hiring", kind: "drive", role: "editor" }];
  const chat = makeChat({ actions: { "projects.list": { projects }, "projects.moveSlate": { moved: true } } });
  const out = await chat.say("move this to project Launch");
  assert.equal(out.card.kind, "project-picker");
  assert.equal(out.card.selected, "p1");
  assert.deepEqual(chat.called, ["projects.list"], "nothing moves before Move");
  await chat.press("move");
  assert.deepEqual(chat.calls.at(-1), { actionId: "projects.moveSlate", input: { shareId: SHARE, projectId: "p1" } });
});

test("9. sync with Linear: what it would change first (dryRun), synced only on Confirm; not connected answers with the connect card", async () => {
  const chat = makeChat({ actions: { "linear.status": { connected: true }, "cards.sync": { pushed: 2, pulled: 1, conflicts: 0, cards: [] } } });
  const ask = await chat.say("sync with Linear");
  assert.equal(ask.card.kind, "confirm", "an outward write waits for the click");
  assert.match(ask.card.words, /2 issues change status in Linear and 1 card moves here/);
  assert.deepEqual(chat.calls, [{ actionId: "linear.status", input: {} }, { actionId: "cards.sync", input: { shareId: SHARE, dryRun: true } }], "only the dry run");
  const out = await chat.press("confirm");
  assert.match(out.reply, /2 cards moved its issue, 1 issue moved its card/);
  assert.deepEqual(chat.calls.at(-1), { actionId: "cards.sync", input: { shareId: SHARE } });
  const cancel = makeChat({ actions: { "linear.status": { connected: true }, "cards.sync": { pushed: 1, pulled: 0, conflicts: 0, cards: [] } } });
  await cancel.say("sync the cards with linear");
  await cancel.press("cancel");
  assert.ok(cancel.calls.every((c) => c.actionId !== "cards.sync" || c.input.dryRun === true), "Cancel syncs nothing");
  const same = makeChat({ actions: { "linear.status": { connected: true }, "cards.sync": { pushed: 0, pulled: 0, conflicts: 0, cards: [] } } });
  const nothing = await same.say("sync linear");
  assert.equal(nothing.card, null);
  assert.match(nothing.reply, /already match/);
  const off = makeChat({ actions: { "linear.status": { connected: false } } });
  const connect = await off.say("sync with linear");
  assert.equal(connect.card.kind, "connect");
  assert.equal(connect.card.url, "/integrations?connect=linear");
  assert.deepEqual(off.called, ["linear.status"], "nothing synced");
  // bind: the card, then cards.bind
  const bind = makeChat({ actions: { "linear.status": { connected: true }, "cards.bind": { card: { identifier: "ENG-212" } } } });
  const b = await bind.say("bind the card Fix login to ENG-212");
  assert.equal(b.card.kind, "linear-bind");
  await bind.press("bind");
  assert.deepEqual(bind.calls.at(-1), { actionId: "cards.bind", input: { shareId: SHARE, card: "Fix login", vendor: "linear", issue: "ENG-212" } });
  // a new issue has the words the person saw: a card that says something else is shown first
  let now = "Fix login and more";
  const make = makeChat({ actions: { "linear.status": { connected: true }, "cards.bind": (input) => {
    if (input.title !== now) throw Object.assign(new Error(`This card says “${now}” now.`), { error: "card_changed", details: { details: { words: now } } });
    return { card: { identifier: "ENG-300" } };
  } } });
  await make.say("bind the cards to linear");
  const other = await make.press("bind", { card: "Fix login", create: true, team: "ENG", issue: "" });
  assert.equal(other.failed, true);
  assert.deepEqual([other.card.kind, other.card.card, other.card.create, other.card.team], ["linear-bind", now, true, "ENG"]);
  const done = await make.press("bind", { card: other.card.card, create: true, team: "ENG", issue: "" });
  assert.match(done.reply, /ENG-300/);
  assert.deepEqual(make.calls.at(-1).input, { shareId: SHARE, card: now, vendor: "linear", create: true, title: now, team: "ENG" });
});

test("10. sign off: the SignOffCard; only its click calls slates.attest", async () => {
  const chat = makeChat({ actions: { "slates.attest": { ok: true, attestation: { attestationId: "a".repeat(20), verifyUrl: "https://slatebox.test/verify/a" } } } });
  const out = await chat.say("mark as reviewed");
  assert.equal(out.card.kind, "sign-off");
  assert.equal(out.mcpTool, "request_sign_off", "an outside agent asks with the handoff tool, it never signs");
  assert.deepEqual(chat.called, ["attestations.list"], "saying it signs nothing: it only reads whether the save log can tell if they changed the slate");
  await chat.press("signoff", { note: "Checked the numbers" });
  assert.deepEqual(chat.calls.slice(1), [{ actionId: "slates.attest", input: { shareId: SHARE, note: "Checked the numbers" } }]);
});

test("10b. a card an agent left: the person's click attests and answers the card; Not now sets it aside", async () => {
  const chat = makeChat({ actions: { "slates.attest": { ok: true, attestation: {} }, "pendingCards.resolve": { resolved: true } } });
  const out = await chat.pending({ cardId: "pc1", kind: "signoff", by: "Claude", fields: { note: "Q4 plan" } });
  assert.equal(out.card.kind, "sign-off");
  assert.equal(out.card.note, "Q4 plan");
  await chat.press("signoff", { note: "Q4 plan" });
  assert.deepEqual(chat.called, ["attestations.list", "slates.attest", "pendingCards.resolve"]);
  assert.deepEqual(chat.calls[2].input, { cardId: "pc1", outcome: "done" });
  const later = makeChat({ actions: { "pendingCards.resolve": { resolved: true } } });
  await later.pending({ cardId: "pc2", kind: "signoff", by: "Claude", fields: {} });
  await later.press("cancel");
  assert.deepEqual(later.calls.slice(1), [{ actionId: "pendingCards.resolve", input: { cardId: "pc2", outcome: "dismissed" } }]);
});

test("11. send to Vanta: the EvidenceCard; only its click calls evidence.send", async () => {
  const attestationId = "b".repeat(20);
  const chat = makeChat({ actions: {
    "attestations.list": { attestations: [{ attestationId, reviewedAt: "2026-12-03T10:00:00Z" }] },
    "evidence.destinations": { enabled: true, ready: true, destinations: [{ id: "vanta", name: "Vanta", connected: true }, { id: "drata", name: "Drata", connected: false }] },
    "evidence.send": { sent: true, destinationName: "Vanta", url: "https://app.vanta.com/doc/1" },
  } });
  const out = await chat.say("send to Vanta");
  assert.equal(out.card.kind, "evidence");
  assert.equal(out.card.destination, "vanta");
  assert.deepEqual(chat.called, ["attestations.list", "evidence.destinations"], "nothing sent yet");
  await chat.press("send", { target: "DCF-12" });
  assert.deepEqual(chat.calls.at(-1), { actionId: "evidence.send", input: { destination: "vanta", attestationId, target: "DCF-12" } });
  // a tool not connected: the connect card, nothing sent
  const off = makeChat({ actions: { "attestations.list": { attestations: [{ attestationId }] }, "evidence.destinations": { enabled: true, destinations: [{ id: "drata", name: "Drata", connected: false }] } } });
  const c = await off.say("send this to Drata");
  assert.equal(c.card.kind, "connect");
  assert.ok(!off.called.includes("evidence.send"));
});

test("12. each settings toggle, follow me included, saves through slates.updateSettings and offers Undo", async () => {
  const cases = [
    ["turn on grid", { showGrid: true }, { showGrid: false }],
    ["snap to objects", { snapToObjects: true }, { snapToObjects: false }],
    ["mind map mode", { mindMapMode: true }, { mindMapMode: false }],
    ["turn on auto-size", { autoResize: true }, { autoResize: false }],
    ["turn on follow me", { followMe: true }, { followMe: false }],
    ["make the background dark", { background: { color: "#1f2430" } }, { background: { color: "#ffffff" } }],
    ["set the line color to red", { defaultLineColor: "#d64545" }, { defaultLineColor: "#333333" }],
  ];
  for (const [said, change, before] of cases) {
    const chat = makeChat({ actions: { "slates.updateSettings": { revision: 2 } } });
    const out = await chat.say(said);
    assert.equal(out.intent, "settings", said);
    assert.equal(out.mcpTool, "update_slate_settings");
    assert.equal(out.card.kind, "settings-changed", said);
    assert.deepEqual(chat.calls[0], { actionId: "slates.updateSettings", input: { shareId: SHARE, ...change } }, said);
    assert.deepEqual(chat.local[0], { applySettings: change }, "drawn on this page");
    await chat.press("undo");
    assert.deepEqual(chat.calls[1], { actionId: "slates.updateSettings", input: { shareId: SHARE, ...before } }, said + ": Undo puts it back");
  }
  // turning one off
  const off = makeChat({ slate: { options: { viewPort: { showGrid: true } } }, actions: { "slates.updateSettings": {} } });
  await off.say("hide the grid");
  assert.deepEqual(off.calls[0].input, { shareId: SHARE, showGrid: false });
});

test("13. undo and redo are the person's own canvas history", async () => {
  const chat = makeChat({ actions: {} });
  const u = await chat.say("undo that");
  assert.equal(u.mcpTool, "undo_my_edit");
  await chat.press("redo");
  await chat.say("redo");
  assert.deepEqual(chat.local, ["undo", "redo", "redo"]);
  assert.deepEqual(chat.called, []);
});

test("14. recipes: pause mine, run one now, list", async () => {
  const recipes = [{ instanceId: "r1", name: "Living architecture", state: "active" }, { instanceId: "r2", name: "Standup board", state: "paused" }];
  const actions = { "recipes.pauseMine": { paused: true }, "recipes.mine": { paused: false, count: 2 }, "recipes.list": { recipes }, "recipes.run": { runId: "run1", state: "queued" }, "recipes.pause": {} };
  const chat = makeChat({ slate: { projectId: "p1" }, actions });
  const pause = await chat.say("pause my recipes");
  assert.deepEqual(chat.calls[0], { actionId: "recipes.pauseMine", input: { paused: true } });
  assert.equal(pause.card.kind, "recipe-status");
  await chat.say("run the living architecture recipe now");
  assert.deepEqual(chat.calls.find((c) => c.actionId === "recipes.run").input, { instanceId: "r1", reason: "Asked in Ask Slatebox" });
  const list = await chat.say("list my recipes");
  assert.equal(list.card.recipes.length, 2);
  await chat.press("pause", { instanceId: "r1" });
  assert.deepEqual(chat.calls.at(-1), { actionId: "recipes.pause", input: { instanceId: "r1" } });
  // "make a recipe" stays with the recipe card and its install wizard
  const make = makeChat();
  assert.equal((await make.say("make this a recipe")).route, "drawing");
});

test("15. submit to the library: the publish card, then library.submit", async () => {
  const chat = makeChat({ actions: { "library.submit": { status: "submitted" } } });
  const out = await chat.say("submit this to the library");
  assert.equal(out.card.kind, "publish");
  assert.deepEqual(chat.called, [], "the person agrees first");
  await chat.press("submit", { title: "Launch plan", summary: "A four-week launch", withPresentation: false });
  assert.deepEqual(chat.calls, [{ actionId: "library.submit", input: { kind: "slate", shareId: SHARE, title: "Launch plan", summary: "A four-week launch", withPresentation: false } }]);
  assert.match(out.reply, /for review/);
});

test("15b. an infographic is public at once: the card and the answer say so, and never promise a review", async () => {
  const words = "Published. It is in the library under New now; search engines and agents list it once an administrator indexes it.";
  const chat = makeChat({ slate: { name: "Heat pumps", options: { infographic: { v: 2 } } }, actions: { "library.submit": { status: "published", listing: { state: "listed", words } } } });
  const out = await chat.say("submit this to the library");
  assert.equal(out.card.atOnce, true);
  assert.doesNotMatch(out.reply, /review|approved/i);
  assert.deepEqual(chat.called, [], "the person agrees first");
  const done = await chat.press("submit", { title: "Heat pumps", summary: "What one costs" });
  assert.equal(done.reply, words);
});

test("16. apply our brand kit: a preview (nothing saved), then Keep applies it; Discard does not", async () => {
  const ops = [{ kind: "update_slate", changes: { background: { color: "#102030" } } }];
  const chat = makeChat({ actions: { "brand.apply": (input) => (input.mode === "preview" ? { mode: "preview", operations: ops, summary: { background: "#102030", headings: 0, notes: 2 }, revision: 7 } : { mode: "save", operations: ops, revision: 8 }) } });
  const out = await chat.say("apply our brand kit");
  assert.equal(out.card.kind, "brand-preview");
  assert.deepEqual(chat.calls, [{ actionId: "brand.apply", input: { shareId: SHARE, mode: "preview" } }]);
  await chat.press("keep");
  assert.deepEqual(chat.calls[1], { actionId: "brand.apply", input: { shareId: SHARE, mode: "save", expectedRevision: 7 } });
  const nope = makeChat({ actions: { "brand.apply": { mode: "preview", operations: ops, summary: {}, revision: 1 } } });
  await nope.say("apply our brand kit");
  await nope.press("discard");
  assert.deepEqual(nope.called, ["brand.apply"], "Discard saves nothing");
});

test("17. words the person did not type (starter, library entry, voice agent) never run an action by themselves", async () => {
  const recipes = [{ instanceId: "r1", name: "Living architecture", state: "active" }];
  const actions = {
    "votes.start": {}, "votes.reveal": {}, "ideas.reveal": {}, "timer.set": {}, "slates.copy": { shareId: "copy-1" }, "slates.updateSettings": {},
    "comments.list": { comments: [{ commentId: "k1", noteId: "n1", text: "hm", resolved: false }] }, "comments.resolve": {},
    "recipes.pauseMine": {}, "recipes.mine": { paused: true, count: 1 }, "recipes.list": { recipes }, "recipes.run": {},
    "trash.list": { slates: [{ shareId: "old-1", name: "Roadmap" }] }, "trash.restore": {},
    "linear.status": { connected: true }, "cards.sync": { pushed: 1, pulled: 0, conflicts: 0, cards: [] },
  };
  const said = ["start a vote", "reveal the votes", "reveal the ideas", "set a 5 minute timer", "make a copy", "turn on the grid", "resolve all comments",
    "pause my recipes", "run the living architecture recipe", "undelete Roadmap", "undo", "redo", "sync with linear"];
  for (const words of said) {
    const chat = makeChat({ typed: false, slate: { nodes: NODES, projectId: "p1" }, actions });
    const out = await chat.say(words);
    assert.equal(out.card?.kind, "confirm", `${words}: a Confirm card`);
    const writes = chat.calls.filter((c) => !/\.(?:status|list|mine)$/.test(c.actionId) && !(c.actionId === "cards.sync" && c.input.dryRun));
    assert.deepEqual(writes, [], `${words}: nothing saved before the click`);
    assert.deepEqual(chat.local, [], `${words}: nothing done on the page before the click`);
    await chat.press("cancel");
    assert.deepEqual(chat.calls.filter((c) => !/\.(?:status|list|mine)$/.test(c.actionId) && !(c.actionId === "cards.sync" && c.input.dryRun)), [], `${words}: Cancel calls nothing`);
  }
  // the person's click runs it as said
  const chat = makeChat({ typed: false, actions });
  await chat.say("start a vote (5 minutes)");
  assert.deepEqual(chat.calls, []);
  await chat.press("confirm");
  assert.deepEqual(chat.calls, [{ actionId: "votes.start", input: { shareId: SHARE, seconds: 300 } }]);
  // reads and cards are unchanged: a list is still a list
  const read = makeChat({ typed: false, actions: { "versions.list": { versions: [] } } });
  assert.equal((await read.say("show versions")).card, null);
  assert.deepEqual(read.called, ["versions.list"]);
});

test("18. a stored Confirm card runs only the actions it may, on this slate", async () => {
  const chat = makeChat({ actions: { "slates.attest": {}, "slates.delete": {}, "evidence.send": {} } });
  const { pressCard } = await import("../../web/app/imports/api/common/chat-intents/facilitation-run.mjs");
  const ctx = { shareId: SHARE, call: async (actionId) => { chat.calls.push({ actionId }); return {}; }, local: {} };
  for (const action of [{ actionId: "slates.attest", input: { shareId: SHARE, note: "x" } }, { actionId: "evidence.send", input: {} }, { actionId: "slates.delete", input: { shareId: "someone-elses" } }]) {
    const out = await pressCard({ kind: "confirm", action, done: "done" }, { button: "confirm" }, ctx);
    assert.equal(out.card, null);
  }
  const rerun = await pressCard({ kind: "confirm", rerun: { intent: "signoff", params: {} } }, { button: "confirm" }, ctx);
  assert.equal(rerun.card, null);
  assert.deepEqual(chat.calls, [], "a person-only or foreign action never runs from a stored card");
});
