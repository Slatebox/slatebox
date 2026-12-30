// undo_my_edit at /mcp/google where edits wait for a person, as on Slatebox Cloud: exactly the last edit goes back, also
// when it changed notes of its own that still waited (server/agents/withdraw-suggestion.mjs), the answer names it, and
// when only something else can go back the person is asked first, told what would go.
import assert from "node:assert/strict";
import { test } from "node:test";
import { RATE_LIMITS } from "../web/app/server/actions/rate-limit.mjs";
import { SUGGESTION_LIMITS } from "../web/app/server/agents/suggestions.mjs";
import { takenBackBy } from "../web/app/server/agents/withdraw-suggestion.mjs";
import { googleDoor } from "./google-door-world.mjs";

async function connected(t, options = { suggestions: true }) {
  // no limit on calls in a minute: a run of edits here is longer than one a person makes
  const door = await googleDoor(t, { rateLimits: { ...RATE_LIMITS, perToken: 5000, perAccount: 5000 }, ...options });
  const client = (await door.register()).body;
  const token = (await door.exchange(await door.signIn(client), { client_id: client.client_id, client_secret: client.client_secret })).body.access_token;
  const { world } = door;
  let clock = 0;
  const tool = async (name, args = {}) => {
    world.setClock((clock += 1000));
    const revision = name === "undo_my_edit" ? {} : { revision: world.slate("demo").revision ?? 0 };
    const { said, error } = await door.call(token, name, { shareId: "demo", ...revision, ...args });
    assert.ok(said, JSON.stringify(error));
    return said;
  };
  // the person agrees to what was asked
  const agreed = async (name, args) => {
    const asked = await tool(name, args);
    return asked.status === "confirmation_required" ? tool(name, { ...args, confirm: asked.confirm, idempotencyKey: asked.idempotencyKey }) : asked;
  };
  const actions = () => world.deps.suggestions.list("slate-1");
  // everything that waits, whole: what an undo must bring back exactly
  const waiting = async () => (await actions()).flatMap((action) => action.items.filter((item) => item.state === "pending")).sort((a, b) => (a.id < b.id ? -1 : 1));
  const note = async (id) => (await waiting()).find((item) => item.kind === "add" && item.nodeId === id)?.node.options;
  // the person's Keep or Discard of one note
  const person = { kind: "person", userId: "owner", tokenId: null, tokenName: null, scopes: ["slates:read", "slates:write", "slates:delete"] };
  const decide = async (decision, id) => {
    const action = (await actions()).find(({ items }) => items.some((item) => item.nodeId === id && item.state === "pending"));
    const itemIds = action.items.filter((item) => item.nodeId === id && item.state === "pending").map((item) => item.id);
    return (await world.registry.run(person, "suggestions.decide", { shareId: "demo", decision, actionId: action._id, itemIds })).body;
  };
  return { ...door, tool, agreed, actions, waiting, note, decide };
}
const three = { notes: [{ id: "a", text: "Alpha", color: "#ffee00" }, { id: "b", text: "Beta", color: "#ffee00" }, { id: "c", text: "Gamma", color: "#ffee00" }] };

test("undo after a recolor of its own waiting note brings the color back, and the three notes stay", async (t) => {
  const { tool, waiting, note, world } = await connected(t);
  const saved = structuredClone(world.slate("demo"));
  await tool("add_notes", three);
  const before = await waiting();
  await tool("change_notes", { notes: [{ id: "b", color: "#ff0000" }] });
  assert.equal((await note("b")).backgroundColor, "#ff0000");
  const said = await tool("undo_my_edit");
  assert.deepEqual([said.outcome, said.tookBack, said.leftAsPeopleChangedIt], ["undone", ['the change to the note "Beta" (color)'], 0]);
  assert.deepEqual(await waiting(), before, "all three wait, as they were");
  // the one before it is the three notes
  const next = await tool("undo_my_edit");
  assert.deepEqual(next.tookBack, ['the new note "Alpha"', 'the new note "Beta"', 'the new note "Gamma"']);
  assert.deepEqual(await waiting(), []);
  assert.equal((await tool("undo_my_edit")).error, "nothing_to_undo");
  assert.deepEqual(world.slate("demo"), saved, "nothing was ever saved");
});

test("undo after a change of an older waiting note leaves the newer one, and names the change", async (t) => {
  const { tool, note } = await connected(t);
  await tool("add_notes", { notes: [{ id: "one", text: "One" }] });
  await tool("add_notes", { notes: [{ id: "two", text: "Two" }] });
  await tool("change_notes", { notes: [{ id: "one", text: "One changed" }] });
  assert.deepEqual((await tool("undo_my_edit")).tookBack, ['the change to the note "One" (words)']);
  assert.deepEqual([(await note("one")).text, (await note("two")).text], ["One", "Two"]);
});

test("undo after a removal of its own waiting note brings the note and its line back", async (t) => {
  const { tool, agreed, waiting } = await connected(t);
  await tool("add_notes", { notes: [{ id: "one", text: "One" }, { id: "two", text: "Two" }] });
  await tool("connect_notes", { lines: [{ from: "one", to: "two" }, { from: "welcome", to: "one" }] });
  const before = await waiting();
  assert.equal(before.length, 4);
  await agreed("remove_notes", { noteIds: ["one"] });
  assert.deepEqual((await waiting()).map((item) => item.nodeId), ["two"], "its lines went with it");
  const said = await tool("undo_my_edit");
  assert.deepEqual(said.tookBack.toSorted(), ['the removal of the line from "One" to "Two"', 'the removal of the line from "Welcome!" to "One"', 'the removal of the note "One"']);
  assert.deepEqual(await waiting(), before);
});

test("undo after a move puts the note back in its place and size", async (t) => {
  const { tool, waiting, note } = await connected(t);
  await tool("add_notes", { notes: [{ id: "one", text: "One", x: 400, y: 300, width: 200, height: 90 }] });
  const before = await waiting();
  await tool("change_notes", { notes: [{ id: "one", x: 900, y: 700, width: 320 }] });
  assert.deepEqual([(await note("one")).xPos, (await note("one")).width], [900, 320]);
  assert.deepEqual((await tool("undo_my_edit")).tookBack, ['the change to the note "One" (position, size)']);
  assert.deepEqual(await waiting(), before);
});

test("two undos in a row take back the last edit, then the one before it", async (t) => {
  const { tool, note, waiting } = await connected(t);
  await tool("add_notes", three);
  await tool("change_notes", { notes: [{ id: "b", color: "#ff0000" }] });
  // one edit of a waiting note and of a note that is saved: one undo takes back both
  await tool("change_notes", { notes: [{ id: "b", text: "Better" }, { id: "welcome", text: "Hello" }] });
  assert.equal((await waiting()).length, 4);
  assert.deepEqual((await tool("undo_my_edit")).tookBack.toSorted(), ['the change to the note "Beta" (words)', 'the change to the note "Welcome!" (words)']);
  assert.deepEqual([(await note("b")).text, (await note("b")).backgroundColor, (await waiting()).length], ["Beta", "#ff0000", 3]);
  assert.deepEqual((await tool("undo_my_edit")).tookBack, ['the change to the note "Beta" (color)']);
  assert.deepEqual([(await note("b")).backgroundColor, (await waiting()).length], ["#ffee00", 3]);
});

test("what a person kept stays: another note of the edit undone, and one the last edit changed", async (t) => {
  const { tool, decide, note, waiting, world } = await connected(t);
  await tool("add_notes", three);
  await tool("change_notes", { notes: [{ id: "b", color: "#ff0000" }] });
  // the person keeps a: the recolor of b is still exactly the last edit
  await decide("keep", "a");
  assert.deepEqual((await tool("undo_my_edit")).tookBack, ['the change to the note "Beta" (color)']);
  assert.equal((await note("b")).backgroundColor, "#ffee00");
  // now only the first edit is left, and a of it was kept: the rest goes only if the person agrees
  const asked = await tool("undo_my_edit");
  assert.equal(asked.status, "confirmation_required");
  assert.deepEqual(asked.reasons, ['Someone already kept or discarded part of this edit, and that part stays. This would take back the rest: the new note "Beta" and the new note "Gamma".']);
  assert.equal((await waiting()).length, 2, "nothing went yet");
  const done = await tool("undo_my_edit", { confirm: asked.confirm, idempotencyKey: asked.idempotencyKey });
  assert.deepEqual([done.outcome, done.tookBack, done.leftAsPeopleChangedIt], ["undone", ['the new note "Beta"', 'the new note "Gamma"'], 1]);
  assert.deepEqual(await waiting(), []);
  assert.ok(world.slate("demo").nodes.some((node) => node.options.id === "a"), "a is the person's");
});

test("when the last edit was kept, an earlier one goes only if the person agrees to exactly that", async (t) => {
  const { tool, agreed, decide, waiting, world } = await connected(t);
  await tool("add_notes", { notes: [{ id: "one", text: "One" }] });
  await tool("add_notes", { notes: [{ id: "two", text: "Two" }] });
  await decide("keep", "two");
  const asked = await tool("undo_my_edit");
  assert.deepEqual([asked.status, asked.reasons], ["confirmation_required", ['Someone already kept or discarded the last edit, so that one stays as it is. This would take back an earlier edit: the new note "One".']]);
  // the agreement was for what was said: once something else would go, it is asked again
  await tool("add_notes", { notes: [{ id: "three", text: "Three" }, { id: "four", text: "Four" }] });
  await decide("keep", "three");
  const stale = await tool("undo_my_edit", { confirm: asked.confirm, idempotencyKey: asked.idempotencyKey });
  assert.deepEqual([stale.status, stale.reasons], ["confirmation_required", ['Someone already kept or discarded part of this edit, and that part stays. This would take back the rest: the new note "Four".']]);
  assert.equal((await waiting()).length, 2);
  for (const went of ['the new note "Four"', 'the new note "One"']) assert.deepEqual((await agreed("undo_my_edit")).tookBack, [went]);
  assert.deepEqual(await waiting(), []);
  assert.ok(world.slate("demo").nodes.some((node) => node.options.id === "two"));
});

test("a note someone discarded since is not brought back, nor a line to it", async (t) => {
  const { tool, agreed, decide, waiting } = await connected(t);
  await tool("add_notes", { notes: [{ id: "one", text: "One" }, { id: "two", text: "Two" }] });
  await tool("connect_notes", { lines: [{ from: "one", to: "two" }] });
  await agreed("remove_notes", { noteIds: ["one"] });
  await decide("discard", "two");
  assert.equal((await tool("undo_my_edit")).outcome, "undone");
  assert.deepEqual((await waiting()).map((item) => item.nodeId), ["one"], "no line that ends nowhere");
});

test("past what is kept step by step, the person is asked and told that later changes go too", async (t) => {
  const { tool, note, waiting } = await connected(t);
  await tool("add_notes", { notes: [{ id: "one", text: "One" }] });
  for (let at = 0; at <= SUGGESTION_LIMITS.folds; at += 1) await tool("change_notes", { notes: [{ id: "one", text: `Take ${at}` }] });
  for (let at = SUGGESTION_LIMITS.folds - 1; at >= 0; at -= 1) {
    assert.equal((await tool("undo_my_edit")).outcome, "undone");
    assert.equal((await note("one")).text, `Take ${at}`);
  }
  const asked = await tool("undo_my_edit");
  assert.deepEqual(asked.reasons, ['The last edit cannot be taken back by itself. This would take back, with every later change to it: the new note "Take 0".']);
  assert.equal((await waiting()).length, 1);
});

test("an edit in two suggestions, one of them changed too often since: the person is asked, and told what goes", async (t) => {
  const { tool, note, waiting } = await connected(t);
  await tool("add_notes", { notes: [{ id: "a", text: "Alpha" }] });
  await tool("add_notes", { notes: [{ id: "b", text: "Beta" }] });
  await tool("change_notes", { notes: [{ id: "a", text: "Alpha 0" }, { id: "b", text: "Better" }] });
  // exactly the limit: what the edit of both did to a is what is no longer kept
  for (let at = 1; at <= SUGGESTION_LIMITS.folds; at += 1) await tool("change_notes", { notes: [{ id: "a", text: `Alpha ${at}` }] });
  for (let at = SUGGESTION_LIMITS.folds - 1; at >= 0; at -= 1) {
    assert.equal((await tool("undo_my_edit")).outcome, "undone");
    assert.equal((await note("a")).text, `Alpha ${at}`);
  }
  const asked = await tool("undo_my_edit");
  assert.deepEqual([asked.status, asked.reasons], ["confirmation_required", ['Part of this edit was changed too often since to be taken back, and that part stays. This would take back the rest: the change to the note "Beta" (words).']]);
  assert.deepEqual([(await note("a")).text, (await note("b")).text], ["Alpha 0", "Better"], "nothing went yet");
  const done = await tool("undo_my_edit", { confirm: asked.confirm, idempotencyKey: asked.idempotencyKey });
  assert.deepEqual([done.outcome, done.tookBack], ["undone", ['the change to the note "Beta" (words)']]);
  assert.deepEqual([(await note("a")).text, (await note("b")).text], ["Alpha 0", "Beta"]);
  assert.equal((await waiting()).length, 2);
});

test("a later edit that is no longer kept step by step stays, and the person is asked before an earlier one goes", async (t) => {
  const { tool, note } = await connected(t);
  await tool("add_notes", { notes: [{ id: "a", text: "Alpha" }] });
  await tool("add_notes", { notes: [{ id: "b", text: "Beta" }] });
  for (let at = 0; at <= SUGGESTION_LIMITS.folds; at += 1) await tool("change_notes", { notes: [{ id: "a", text: `Alpha ${at}` }] });
  for (let at = 0; at < SUGGESTION_LIMITS.folds; at += 1) await tool("undo_my_edit");
  const asked = await tool("undo_my_edit");
  assert.deepEqual([asked.status, asked.reasons], ["confirmation_required", ['A later edit was changed too often since to be taken back, and it stays. This would take back an earlier edit: the new note "Beta".']]);
  assert.equal((await note("a")).text, "Alpha 0");
});

test("an edit that changes nothing says so, and is not an edit to undo", async (t) => {
  for (const options of [{ suggestions: true }, {}]) {
    const { tool } = await connected(t, options);
    const landed = options.suggestions ? "suggested" : "saved";
    assert.equal((await tool("add_notes", { notes: [{ id: "a", text: "Alpha", color: "#ffee00" }] })).outcome, landed);
    const same = await tool("change_notes", { notes: [{ id: "a", color: "#ffee00" }] });
    assert.deepEqual([same.outcome, same.changed], ["unchanged", undefined], landed);
    // half of it changes something: that is an edit
    const half = await tool("change_notes", { notes: [{ id: "a", color: "#ffee00", text: "Beta" }] });
    assert.equal(half.outcome, landed);
    assert.deepEqual((await tool("undo_my_edit")).tookBack, [options.suggestions ? 'the change to the note "Alpha" (words)' : 'the change to the note "a" (words)']);
  }
});

test("any run of edits goes back one at a time, each to exactly what waited before it", async (t) => {
  const { tool, agreed, waiting } = await connected(t);
  let seed = 20261222;
  const random = (below) => (seed = (seed * 48271) % 2147483647) % below;
  const colors = ["#ff0000", "#00ff00", "#0000ff", "#ffee00"];
  const states = [];
  let made = 0;
  for (let step = 0; step < 45; step += 1) {
    const before = await waiting();
    const mine = before.filter((item) => item.kind === "add").map((item) => item.nodeId);
    const pick = () => mine[random(mine.length)];
    const what = mine.length < 2 ? 0 : random(6);
    if (what === 0) await tool("add_notes", { notes: [{ id: `n${(made += 1)}`, text: `Note ${made}` }, { id: `n${(made += 1)}`, text: `Note ${made}` }] });
    else if (what === 1) await tool("change_notes", { notes: [{ id: pick(), color: colors[random(4)] }] });
    else if (what === 2) await tool("change_notes", { notes: [{ id: pick(), x: random(2000), y: random(2000) }, { id: "welcome", text: `Hello ${step}` }] });
    else if (what === 3) await agreed("remove_notes", { noteIds: [pick()] });
    else if (what === 4) await tool("connect_notes", { lines: [{ from: pick(), to: random(2) ? "welcome" : "second" }] });
    else await tool("change_notes", { notes: [{ id: pick(), text: `Words ${step}` }, { id: pick(), shape: "ellipse" }] });
    // an edit that changed nothing is no edit
    if (JSON.stringify(await waiting()) !== JSON.stringify(before)) states.push(before);
  }
  assert.ok(states.length > 30, String(states.length));
  for (const before of states.reverse()) {
    const said = await tool("undo_my_edit");
    assert.equal(said.outcome, "undone", JSON.stringify(said));
    assert.ok(said.tookBack.length);
    assert.deepEqual(await waiting(), before);
  }
  assert.equal((await tool("undo_my_edit")).error, "nothing_to_undo");
});

test("where edits are saved at once the answer names what went back too", async (t) => {
  const { tool, world } = await connected(t, {});
  await tool("change_notes", { notes: [{ id: "welcome", color: "#ffee00" }] });
  await tool("change_notes", { notes: [{ id: "welcome", text: "Hello", color: "#ff0000" }] });
  const said = await tool("undo_my_edit");
  assert.deepEqual([said.outcome, said.tookBack], ["undone", ['the change to the note "welcome" (words, color)']]);
  assert.equal(world.slate("demo").nodes.find((node) => node.options.id === "welcome").options.text, "Welcome!");
  assert.deepEqual(takenBackBy([
    { kind: "delete_nodes", target: { ids: ["n1"] } },
    { kind: "add_nodes", ids: ["n2"], text: "<b>Plan</b>\nfor May" }, { kind: "update_nodes", target: { ids: ["n2"] }, changes: { backgroundColor: "#fff" } },
    { kind: "connect_nodes", from: { ids: ["n2"] }, to: { ids: ["n3"] } }, { kind: "disconnect_nodes", connectionIds: ["l1"] }, { kind: "update_slate" },
  ]), ['the new note "n1"', 'the removal of the note "Plan for May"', 'the removal of the line from "n2" to "n3"', "a new line"]);
  assert.equal(takenBackBy([{ kind: "delete_nodes", target: { ids: Array.from({ length: 23 }, (_, at) => `n${at}`) } }]).at(-1), "3 more");
});
