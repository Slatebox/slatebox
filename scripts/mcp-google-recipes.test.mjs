// What Google is told about recipes and synced cards (docs/google-connected-apps.md): no tool at /mcp/google starts one,
// but one that somebody turned on for a slate hears of every saved edit of it, and an edit made through the address
// counts once it is saved: at once where the connection edits directly, or when a person keeps it.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/mcp-google-recipes.test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { recipeHooks, setRecipeHooks, setSyncedCardsHook } from "../web/app/server/recipes-hooks.mjs";
import { createSlateSaveListener } from "../enterprise/server/recipes/slate-saves.mjs";
import { createSyncedCards } from "../enterprise/server/synced-cards/service.mjs";
import { SPEC_WRITE_KINDS } from "../web/app/imports/api/common/recipe-spec.mjs";
import { googleDoor } from "./google-door-world.mjs";

// The app's own rule for telling recipes of a save (server/slate-save.js, which needs Meteor).
const TELLS = "if (change.kind === 'saved' && change.slate?.shareId) recipeHooks.slateSaved({ shareId: change.slate.shareId, actor: change.actor || null })";

/** A door whose saves are told as the app tells them, with a recipe and a synced card on the slate "demo". */
async function watched(t, options = {}) {
  assert.ok(readFileSync(new URL("../web/app/server/slate-save.js", import.meta.url), "utf8").includes(TELLS), "server/slate-save.js tells recipes of a save this way");
  const started = [];
  const synced = [];
  const listener = createSlateSaveListener({
    store: { instances: { find: ({ watchSlates }) => ({ toArray: async () => (watchSlates === "demo" ? [{ _id: "recipe-1", triggers: [{ kind: "slate_saved" }] }] : []) }) } },
    queue: { slateSaved: async (id, shareId) => { started.push(`${id}:${shareId}`); return true; } },
  });
  const cards = createSyncedCards({
    store: { bindings: { countForShare: async (shareId) => (shareId === "demo" ? 1 : 0) } }, slates: {}, linear: {}, principalFor: () => null,
    later: (run) => synced.push(run),
  });
  setRecipeHooks({ slateSaved: listener.slateSaved });
  setSyncedCardsHook(cards.slateSaved);
  t.after(() => { setRecipeHooks({ slateSaved: async () => 0 }); setSyncedCardsHook(null); });
  const door = await googleDoor(t, { ...options, onWrite: async (change) => {
    if (change.kind === "saved" && change.slate?.shareId) await recipeHooks.slateSaved({ shareId: change.slate.shareId, actor: change.actor || null });
  } });
  const client = (await door.register()).body;
  const bearer = (await door.exchange(await door.signIn(client), { client_id: client.client_id, client_secret: client.client_secret })).body.access_token;
  return { ...door, bearer, started, synced };
}
const note = { shareId: "demo", revision: 0, notes: [{ id: "idea", text: "Idea" }] };

test("an edit saved at once starts the recipe and the synced card someone turned on for that slate", async (t) => {
  const { call, bearer, started, synced } = await watched(t);
  assert.equal((await call(bearer, "add_notes", note)).said.outcome, "saved");
  assert.deepEqual(started, ["recipe-1:demo"]);
  assert.equal(synced.length, 1);
});

test("a suggestion starts neither; a person keeping it starts both", async (t) => {
  const { call, bearer, started, synced, world, decide } = await watched(t, { suggestions: true });
  assert.equal((await call(bearer, "add_notes", note)).said.outcome, "suggested");
  assert.deepEqual([started.length, synced.length], [0, 0]);
  // withdrawing one saves nothing, so it starts nothing
  assert.equal((await call(bearer, "undo_my_edit", { shareId: "demo" })).said.outcome, "undone");
  assert.deepEqual([started.length, synced.length], [0, 0]);
  await call(bearer, "add_notes", note);
  const action = (await world.deps.suggestions.list("slate-1")).find((one) => one.items.some((item) => item.state === "pending"));
  await decide("demo", "keep", action._id);
  assert.deepEqual(started, ["recipe-1:demo"]);
  assert.equal(synced.length, 1);
});

test("a read, a new slate, a copy and an edit of a slate nobody set one up for start nothing", async (t) => {
  const { call, bearer, started, synced } = await watched(t);
  await call(bearer, "get_slate", { shareId: "demo" });
  await call(bearer, "export_mermaid", { shareId: "demo" });
  assert.ok((await call(bearer, "create_flowchart", { name: "New", steps: "A -> B" })).said.shareId);
  assert.ok((await call(bearer, "copy_slate", { shareId: "demo" })).said.shareId);
  assert.equal((await call(bearer, "add_notes", { ...note, shareId: "many" })).said.outcome, "saved");
  assert.deepEqual([started.length, synced.length], [0, 0]);
});

test("a card on a board is read as a note but never changed here, so an edit cannot itself move an issue", async (t) => {
  const { call, bearer, world } = await watched(t);
  const before = structuredClone(world.slate("workshop").creative.model);
  const card = (await call(bearer, "get_slate", { shareId: "workshop" })).said.notes.find((one) => one.text === "Token").id;
  for (const [name, args] of [["change_notes", { notes: [{ id: card, text: "Moved" }] }], ["change_notes", { notes: [{ id: card, x: 330, y: 138 }] }], ["remove_notes", { noteIds: [card] }]]) {
    const { result, said } = await call(bearer, name, { shareId: "workshop", revision: 0, ...args });
    assert.equal(result.isError, true, name);
    assert.equal(said.error, "no_match", name);
  }
  assert.deepEqual(world.slate("workshop").creative.model, before);
});

test("docs/google-connected-apps.md names every change outside Slatebox a saved edit can lead to", async () => {
  const recipes = new URL("../enterprise/recipes/", import.meta.url);
  const manifests = [];
  for (const name of readdirSync(recipes)) {
    const file = new URL(`${name}/manifest.mjs`, recipes);
    if (existsSync(file)) manifests.push(Object.values(await import(file.href)).find((value) => value?.id && value.triggers));
  }
  assert.ok(manifests.length > 10 && manifests.every((manifest) => manifest?.id));
  // A built-in that a saved slate starts, or that runs after another recipe did, and a recipe built from words.
  const started = manifests.filter(({ triggers }) => triggers.some(({ kind }) => kind === "slate_saved" || kind === "recipe_event"));
  assert.deepEqual(started.map(({ id }) => id), ["github-mermaid-sync"]);
  const SAID = { "github.pull_request": "open a pull request on GitHub", "github.commit": "commit straight to a branch there, the default branch included", "slack.post": "post in a Slack channel" };
  const kinds = [...new Set([...started.flatMap(({ writes }) => writes.map(({ kind }) => kind)), ...SPEC_WRITE_KINDS])].sort();
  assert.deepEqual(kinds, Object.keys(SAID).sort(), "a new kind of change: say so in the doc, and tell Google");
  const doc = readFileSync(new URL("../docs/google-connected-apps.md", import.meta.url), "utf8").replace(/\s+/g, " ");
  for (const words of [...Object.values(SAID), "to a web address"]) assert.ok(doc.includes(words), words);
});
