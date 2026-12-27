// The slate world the undo tests share (import-undo.test.mjs, undo-exact.test.mjs, undo-random.test.mjs): a slate world
// as Slatebox Cloud runs it, and the calls they make on it.
import { createRequire } from "node:module";
import { createSuggestionStore } from "../web/app/server/agents/suggestions.mjs";
import { makeExecWorld, memoryCollection } from "./exec-test-world.mjs";
import { memoryMongo } from "./memory-mongo.mjs";

export const { applyPlanToJSON } = createRequire(new URL("../web/app/package.json", import.meta.url))("slateboxjs/operations");
export const person = { kind: "person", userId: "owner", tokenId: null, tokenName: null, scopes: ["slates:read", "slates:write"] };

/**
 * A slate world as Slatebox Cloud runs it: an agent's edits are suggestions, and run receipts can be read and marked.
 * Its slate has an id of its own, as every stored slate has: what the server remembers of a slate for a short time
 * (server/common/mermaid-guard.mjs) is kept by that id, so one test's slate is never answered with another's.
 */
let worlds = 0;
export function world(t) {
  const w = makeExecWorld();
  t.after(() => w.close());
  w.slate("demo")._id = `undo-slate-${++worlds}`;
  let n = 0;
  w.deps.appOrigin = () => "https://app.slatebox.test";
  w.deps.suggestions = createSuggestionStore({
    collection: memoryCollection(), controls: memoryCollection(), identify: w.presence.identify,
    applyPlan: async () => { throw new Error("not here"); }, findName: async () => "Ada", newId: () => `s${++n}`,
  });
  w.deps.agentOptions = { editDirectly: () => false };
  w.deps.resolveSlateForUser = async (shareId, userId) => {
    const slate = w.slate(shareId);
    return slate && { slate, canRead: slate.userId === userId, canEdit: slate.userId === userId };
  };
  const rows = memoryMongo();
  const sorted = (sort = {}) => (a, b) => {
    for (const [key, dir] of Object.entries(sort)) if ((a[key] ?? 0) !== (b[key] ?? 0)) return (a[key] ?? 0) < (b[key] ?? 0) ? -dir : dir;
    return 0;
  };
  Object.assign(w.deps.operationRuns, {
    findOneAsync: async (selector, options = {}) => (await rows.find(selector).toArray()).sort(sorted(options.sort))[0] ?? null,
    insertAsync: (row) => rows.insertOne({ _id: "run-" + rows.docs().length, ...row }),
    updateAsync: (selector, update) => rows.updateOne(selector, update),
  });
  return Object.assign(w, { runRows: rows });
}

/** A person lets this agent edit the slate itself: from here on its edits, and its imports, are saved, not suggested. */
export async function letEditDirectly(w, principal, shareId = "demo") {
  w.deps.agentOptions = { editDirectly: () => true };
  const slate = w.slate(shareId);
  const { agentId } = await w.presence.identify(principal, slate);
  await w.deps.suggestions.setMode(slate._id, agentId, "direct");
}

export const text = async (w, who, shareId = "demo") => (await w.registry.run(who, "slates.exportMermaid", { shareId, canonical: true })).body.mermaid;
export const sync = (w, who, base, mermaid, extra = {}) => w.registry.run(who, "slates.importMermaid", { shareId: "demo", sync: true, base, mermaid, ...extra });
export const undo = (w, who) => w.registry.run(who, "slates.undo", { shareId: "demo" });
export const redo = (w, who) => w.registry.run(who, "slates.redo", { shareId: "demo" });
export const without = (mermaid, name) => mermaid.split("\n").filter((line) => !line.includes(name)).join("\n");
export const ids = (w) => w.slate("demo").nodes.map((node) => node.options.id);
export const find = (w, id) => w.slate("demo").nodes.find((node) => node.options.id === id);
export const lines = (w) => w.slate("demo").nodes.flatMap((node) => node.relationships.associations.map((line) => line.id));
