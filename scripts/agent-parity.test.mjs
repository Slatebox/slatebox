// Parity: what a person does in the app, an agent can do with the same rule and the same words,
// on every surface. An action is declared once; REST, the exec client, the hosted and local
// MCP typed tools and the CLI's exec all come from it, so these tests check the declarations and
// the rules of the actions added for parity (slates.list, slates.copy over HTTP, slates.delete,
// comments.*).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { API_TOKEN_SCOPES, createApiTokenService } from "../web/app/server/api-token-core.mjs";
import { principalFromUser } from "../web/app/server/actions/principal.mjs";
import { removeSlates } from "../web/app/server/methods/slates-remove.mjs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { boundActions } from "../web/app/server/actions/exec-binding.mjs";
import { ALWAYS_NAMED, bigLine, buildClientManifest, compactLine, execDescription, renderExecTool, DESCRIPTION_BUDGET, KEEP_WHOLE, TOOL_ONLY_TOOLSETS } from "../web/app/server/actions/client-render.mjs";
import { buildOpenApi } from "../web/app/server/actions/openapi.mjs";
import { slateListSelector, slateListEntry } from "../web/app/server/actions/slate-list.mjs";
import { createGate } from "../web/app/server/exec/gate.mjs";
import { isHeld, isTyped } from "./held-tools.mjs";

const note = (id, text) => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } });

function makeWorld(overrides = {}) {
  const slates = [
    { _id: "s-own", shareId: "own", userId: "ana", orgId: "org", lastSaved: 3000, options: { id: "s-own", name: "Roadmap", isPrivate: true }, nodes: [note("n1", "Goal")] },
    { _id: "s-pub", shareId: "pub", userId: "ben", orgId: "org", lastSaved: 2000, options: { id: "s-pub", name: "Public plan", isPublic: true }, nodes: [note("p1", "Idea")] },
    { _id: "s-priv", shareId: "priv", userId: "ben", orgId: "org", lastSaved: 1000, options: { id: "s-priv", name: "Ben's notes", isPrivate: true }, nodes: [note("b1", "Secret")] },
  ];
  const comments = [];
  const deleted = [];
  const grants = [];
  const service = createApiTokenService({
    apiTokens: { findOneAsync: async () => null, find: () => ({ fetchAsync: async () => [] }), insertAsync: async () => {}, updateAsync: async () => {}, countAsync: async () => 0 },
    users: { findOneAsync: async () => null },
    slates: { findOneAsync: async ({ shareId }) => slates.find((s) => s.shareId === shareId) ?? null },
    slateAccess: { find: ({ slateId }) => ({ fetchAsync: async () => grants.filter((g) => g.slateId === slateId) }) },
    now: () => 5000,
  });
  let seq = 0;
  const deps = {
    authorizeTokenForSlate: service.authorizeTokenForSlate,
    appOrigin: () => "https://app.example",
    loadUser: async (id) => ({ _id: id, orgId: "org" }),
    userName: async (id) => ({ ana: "Ana", ben: "Ben" })[id],
    newId: () => `new-${++seq}`,
    generateShareId: async () => `copy-${seq}`,
    async listSlates({ userId, orgId, scope, q, limit }) {
      const selector = slateListSelector({ userId, orgId, scope, isAdmin: false, grantedIds: [], q });
      if (!selector) return [];
      const parts = selector.$and ?? [selector];
      const matches = (row) => parts.every((part) => {
        if (part.userId?.$ne) return row.orgId === part.orgId && row.userId !== part.userId.$ne &&
          (row.options.isPublic || (row.options.isPrivate && part.$or[1]._id?.$in?.includes(row._id)));
        if (part.userId) return row.userId === part.userId;
        if (part["options.name"]) return new RegExp(part["options.name"].$regex, "i").test(row.options.name);
        return false;
      });
      return slates.filter(matches).sort((a, b) => b.lastSaved - a.lastSaved).slice(0, limit);
    },
    async deleteSlate(slate) { deleted.push(slate.shareId); return { deleted: true }; },
    async resolveSlateForUser(shareId, userId) {
      const slate = slates.find((s) => s.shareId === shareId);
      if (!slate) return null;
      const own = slate.userId === userId;
      return { slate, canRead: own || slate.options.isPublic === true, canEdit: own };
    },
    publishedPresentation: async () => null,
    saveCore: { create: async ({ row }) => { slates.push(row); return { revision: 1 }; } },
    comments: {
      list: async ({ slateId, nodeId }) => comments.filter((c) => c.slateId === slateId && (!nodeId || c.nodeId === nodeId)),
      add: async (row) => { const _id = `c${comments.length + 1}`; comments.push({ ...row, _id }); return _id; },
      resolve: async ({ slateId, nodeId, resolved }) => {
        const hit = comments.filter((c) => c.slateId === slateId && c.nodeId === nodeId);
        for (const c of hit) c.resolved = resolved;
        return hit.length;
      },
      get: async ({ slateId, commentId }) => comments.find((c) => c._id === commentId && c.slateId === slateId) ?? null,
      remove: async ({ commentId }) => { comments.splice(comments.findIndex((c) => c._id === commentId), 1); return 1; },
    },
  };
  Object.assign(deps, overrides);
  const registry = createAppRegistry({ deps, now: () => 7000 });
  const agent = (userId, scopes = ["slates:read", "slates:write", "slates:delete"]) => ({ kind: "agent", userId, tokenId: `t-${userId}`, tokenName: "Agent", scopes });
  return { slates, comments, deleted, grants, registry, agent };
}

// A write answers with the mode it ran in; these compare what it did.
const body = (result) => { const { mode: _mode, ...rest } = result.body ?? result; return rest; };

test("every action a token may call is on every surface: an HTTP route in OpenAPI, an exec client method, a typed MCP tool and a CLI name", () => {
  const registry = createAppRegistry();
  const manifest = buildClientManifest(registry);
  const tools = renderExecTool(manifest);
  const openapi = buildOpenApi(registry);
  const methods = new Set(manifest.methods.map((m) => m.name));
  const typed = new Map(tools.typed.map((t) => [t.method, t]));
  for (const action of boundActions(registry)) {
    const route = openapi.paths[action.mounts.http.path]?.[action.mounts.http.method.toLowerCase()];
    assert.equal(route?.["x-slatebox"].action, action.id, `${action.id}: OpenAPI`);
    assert.ok(methods.has(action.id), `${action.id}: exec client`);
    // Restated (AI control S2): the admin toolset (spec 4) is hidden from everyone's MCP tool list;
    // an administrator reaches it through exec (and so MCP's exec tool and the CLI) and describe.
    // Restated (3D on by default, 2026-12-25): so do 3D's methods, whose typed tools wait for the directories' review (NOT_YET_TYPED).
    if (!isTyped({ name: action.id, toolset: action.toolset })) assert.ok(!typed.has(action.id), `${action.id}: no typed MCP tool`);
    else assert.ok(typed.has(action.id), `${action.id}: typed MCP tool`);
    assert.equal("cli" in action, false, `${action.id}: no CLI name (the CLI reaches it through slatebox exec)`);
  }
  // Every method is listed in exec's own description, within its budget. Restated (shared library): with the library's
  // 20 methods every index line no longer fits, so the renderer names a namespace's methods in one line (compactLine),
  // the largest namespaces first and never the slates methods; every other method keeps its whole index line.
  // Restated (AI control S2): the admin toolset's methods are in describe instead, never in the description.
  // Restated (send feedback): so are a tool-only toolset's (TOOL_ONLY_TOOLSETS: feedback.send), which keep their typed tool.
  // Restated (agent surface 2026-12-14): trash and exports (ALWAYS_NAMED) are tool-only but always named in one line, and
  // a folded namespace may fold further to its count and the describe call that lists it (bigLine), still named.
  const description = tools.exec.description;
  const namespaceOf = (name) => name.slice(0, name.lastIndexOf("."));
  // Restated (2026-12-21): nor is a method whose tool waits (scripts/held-tools.mjs): describe has it.
  const alwaysNamed = (method) => method.toolset !== "admin" && !isHeld(method.tool.name) && ALWAYS_NAMED.includes(namespaceOf(method.name));
  const offDescription = (method) => !alwaysNamed(method) && (method.toolset === "admin" || isHeld(method.tool.name) || TOOL_ONLY_TOOLSETS.includes(method.toolset));
  const listed = manifest.methods.filter((method) => !offDescription(method));
  const lines = description.split("\n");
  const compacted = new Set(listed.map((m) => namespaceOf(m.name)).filter((namespace) => {
    const own = listed.filter((m) => namespaceOf(m.name) === namespace);
    return lines.includes(compactLine(namespace, own.map((m) => m.name))) || lines.includes(bigLine(namespace, own.length));
  }));
  for (const namespace of ALWAYS_NAMED) {
    const own = listed.filter((m) => namespaceOf(m.name) === namespace).map((m) => m.name);
    assert.ok(own.length && lines.includes(compactLine(namespace, own)), namespace + " is named in one line");
  }
  for (const method of manifest.methods) {
    if (offDescription(method)) assert.ok(!description.includes(method.index) && !description.includes(method.name + ")") && (isHeld(method.tool.name) || !compacted.has(namespaceOf(method.name))), method.name);
    else assert.ok(description.includes(method.index) || compacted.has(namespaceOf(method.name)), method.name);
  }
  assert.ok(manifest.methods.some((method) => method.toolset === "admin"));
  for (const namespace of KEEP_WHOLE) assert.equal(compacted.has(namespace), false, namespace + " keeps its whole lines");
  assert.ok(!description.includes(" more in describe"), "no method is left out");
  assert.ok(description.length <= DESCRIPTION_BUDGET);
});

// Agent surface audit 2026-12-14 (C1): PROD registers the enterprise actions too, and its 32 recipes.* methods (more than
// COMPACT_MAX, so never folded into braces) filled the budget with whole lines; the alphabetical tail was cut, so the
// hosted exec description named no slates, shapes or trash method and folded presentations. The case above builds the
// open-source registry only, so it passed. This one builds the registry the way the hosted server does.
test("with the enterprise actions, the exec description keeps slates, shapes and presentations whole, names trash and exports, and fits", async () => {
  await import("./enterprise-resolve.mjs");
  const { fullRegistry } = await import("./advertised-surface.mjs");
  const manifest = buildClientManifest(fullRegistry("cloud"));
  assert.ok(manifest.methods.filter((m) => m.name.startsWith("recipes.") && m.name.split(".").length === 2).length > 24, "recipes is above COMPACT_MAX");
  const description = renderExecTool(manifest).exec.description;
  assert.ok(description.length <= DESCRIPTION_BUDGET, String(description.length));
  for (const marker of ["slates.applyOperations(", "slates.importMermaid(", "slates.get(", "shapes.apply(", "presentations.create(", "trash.", "exports."])
    assert.ok(description.includes(marker), marker);
  for (const namespace of KEEP_WHOLE) assert.ok(!description.includes(namespace + ".{"), namespace + " is not folded");
  const namespaceOf = (name) => name.slice(0, name.lastIndexOf("."));
  const listed = manifest.methods.filter((m) => m.toolset !== "admin" && !isHeld(m.tool.name) && !TOOL_ONLY_TOOLSETS.includes(m.toolset));
  // every KEEP_WHOLE method has its whole line: none of them is left to "more in describe"
  for (const method of listed.filter((m) => KEEP_WHOLE.includes(namespaceOf(m.name)))) assert.ok(description.includes(method.index), method.name);
  // the KEEP_WHOLE areas come first, then trash and exports, so a cut reaches only the alphabetical rest
  const lines = description.split("\n").slice(1);
  const whole = listed.filter((m) => KEEP_WHOLE.includes(namespaceOf(m.name)));
  const order = [...KEEP_WHOLE].flatMap((namespace) => whole.filter((m) => namespaceOf(m.name) === namespace).map((m) => m.index));
  assert.deepEqual(lines.slice(0, order.length), order);
  assert.deepEqual(lines.slice(order.length, order.length + 2).map((line) => line.slice(0, line.indexOf(".{"))), ["trash", "exports"]);
  // a namespace above COMPACT_MAX never spends the budget on whole lines
  assert.ok(!lines.some((line) => line.startsWith("recipes.activate(")), "recipes folds");
  // a tighter budget still cuts only the tail
  const tight = execDescription(manifest, 3200);
  assert.ok(tight.length <= 3200);
  for (const marker of ["slates.applyOperations(", "shapes.apply(", "presentations.setStyle(", "trash.{", "exports.{"]) assert.ok(tight.includes(marker), marker);
});

// Agent surface audit 2026-12-14 (C6) asked to drop import_mermaid's destructiveHint because drawing only adds. It has a
// mode that deletes: sync reads a diagram back onto its slate and removes the notes and lines it dropped. The hint
// follows that mode: destructive while sync exists, and create_slate (which only makes a new slate) stays additive.
test("import_mermaid is destructive only because sync deletes; create_slate stays additive", () => {
  const registry = createAppRegistry();
  const mermaid = registry.get("slates.importMermaid");
  const syncs = Boolean(mermaid.input?.properties?.sync) && Boolean(mermaid.output?.properties?.deleted);
  const typed = new Map(renderExecTool(buildClientManifest(registry)).typed.map((tool) => [tool.name, tool]));
  assert.equal(typed.get("import_mermaid").annotations.destructiveHint, syncs, "import_mermaid's destructiveHint follows its sync mode");
  assert.equal(syncs, true, "sync still deletes; if it goes, import_mermaid is additive and its hint drops");
  assert.equal(typed.get("create_slate").annotations.destructiveHint, false);
  assert.equal(typed.get("create_slate").annotations.readOnlyHint, false);
});

test("the parity actions are declared on the token surfaces with the app's scopes", () => {
  const registry = createAppRegistry();
  const want = {
    "slates.list": ["GET", "/slates", "slates:read", "list_slates"],
    "slates.copy": ["POST", "/slates/{shareId}/copy", "slates:write", "copy_slate"],
    "slates.delete": ["DELETE", "/slates/{shareId}", "slates:delete", "delete_slate"],
    "comments.list": ["GET", "/slates/{shareId}/comments", "slates:read", "list_comments"],
    "comments.add": ["POST", "/slates/{shareId}/comments", "slates:write", "add_comment"],
    "comments.resolve": ["POST", "/slates/{shareId}/comments/resolve", "slates:write", "resolve_comments"],
    "comments.remove": ["DELETE", "/slates/{shareId}/comments/{commentId}", "slates:delete", "remove_comment"],
  };
  for (const [id, [method, path, scope, tool]] of Object.entries(want)) {
    const action = registry.get(id);
    assert.deepEqual([action.mounts.http.method, action.mounts.http.path, action.scope, action.tool.name], [method, path, scope, tool], id);
    assert.ok(action.principals.includes("agent"), id);
  }
  // The app's own Copy still reaches it as a Meteor method.
  assert.equal(registry.get("slates.copy").mounts.ddp, true);
  assert.equal(registry.get("slates.delete").destructive, true);
  assert.equal(registry.get("comments.remove").destructive, true);
});

test("slates.list lists your own slates, newest first, or your team's that you may open, and filters by name", async () => {
  const { registry, agent, grants } = makeWorld();
  const mine = body(await registry.run(agent("ana", ["slates:read"]), "slates.list", {}));
  assert.deepEqual(mine.slates.map((s) => [s.shareId, s.owner, s.visibility]), [["own", "you", "private"]]);
  assert.equal(mine.slates[0].url, "https://app.example/canvas/own");
  const team = body(await registry.run(agent("ana", ["slates:read"]), "slates.list", { scope: "team" }));
  assert.deepEqual(team.slates.map((s) => s.shareId), ["pub"], "a teammate's private slate stays out until it is shared");
  grants.push({ slateId: "s-priv", userId: "ana" });
  const named = body(await registry.run(agent("ben"), "slates.list", { q: "PLAN" }));
  assert.deepEqual(named.slates.map((s) => s.shareId), ["pub"]);
  await assert.rejects(registry.run(agent("ana", []), "slates.list", {}), { code: "insufficient_scope" });
});

test("the team list follows the Slates page rule: public, and private ones shared with you or all for an admin", () => {
  const base = { userId: "ana", orgId: "org", scope: "team" };
  assert.deepEqual(slateListSelector({ ...base, grantedIds: ["s1"] }), {
    orgId: "org", userId: { $ne: "ana" }, $or: [{ "options.isPublic": true }, { "options.isPrivate": true, _id: { $in: ["s1"] } }],
  });
  assert.deepEqual(slateListSelector({ ...base, isAdmin: true }).$or[1], { "options.isPrivate": true });
  assert.equal(slateListSelector({ ...base, orgId: null }), null, "no team, no team list");
  const { $regex, $options } = slateListSelector({ userId: "ana", q: "a.b" }).$and[1]["options.name"];
  const found = (name) => new RegExp($regex, $options).test(name);
  assert.deepEqual([found("Plan A.B"), found("axb")], [true, false], "the typed words, never a pattern of the person's");
  assert.equal(slateListEntry({ shareId: "x", userId: "ana", options: { isUnlisted: true } }, "ana", "https://a.example").visibility, "unlisted");
});

test("slates.copy over HTTP copies by the app's rule: your own or a public slate, never a private one of someone else's", async () => {
  const { registry, agent, slates } = makeWorld();
  const made = body(await registry.run(agent("ana"), "slates.copy", { shareId: "pub", name: "Mine now" }));
  const copy = slates.find((s) => s.shareId === made.shareId);
  assert.equal(copy.userId, "ana");
  assert.equal(copy.options.name, "Mine now");
  assert.equal(copy.options.isPrivate, true);
  await assert.rejects(registry.run(agent("ana"), "slates.copy", { shareId: "priv" }), { code: "not_found" });
  await assert.rejects(registry.run(agent("ana", ["slates:read"]), "slates.copy", { shareId: "pub" }), { code: "insufficient_scope" });
});

test("slates.delete deletes only the owner's slate", async () => {
  const { registry, agent, deleted } = makeWorld();
  await assert.rejects(registry.run(agent("ana"), "slates.delete", { shareId: "pub" }), (error) => error.status === 403);
  assert.deepEqual(deleted, []);
  assert.deepEqual(body(await registry.run(agent("ana"), "slates.delete", { shareId: "own" })), { shareId: "own", deleted: true });
  assert.deepEqual(deleted, ["own"]);
});

test("comments: anyone who may open the slate reads, adds and resolves; only the author removes", async () => {
  const { registry, agent, comments, grants } = makeWorld();
  // a public slate with no link row is read by everyone but its owner: commenting needs a link that gives it
  await assert.rejects(registry.run(agent("ana"), "comments.add", { shareId: "pub", noteId: "p1", text: "x" }), (error) => error.status === 403 && error.code === "comment_role_required");
  assert.equal(comments.length, 0);
  grants.push({ slateId: "s-pub", type: "public", slateAccessPermissionId: "COMMENT" });
  const added = body(await registry.run(agent("ana"), "comments.add", { shareId: "pub", noteId: "p1", text: "  Who owns this?  " }));
  assert.deepEqual({ ...added, commentId: undefined }, { commentId: undefined, noteId: "p1", author: "Ana", yours: true, text: "Who owns this?", resolved: false, created: new Date(7000).toISOString() });
  assert.equal(comments[0].slateId, "s-pub");
  assert.equal(comments[0].createdByUserId, "ana");

  const read = body(await registry.run(agent("ben", ["slates:read"]), "comments.list", { shareId: "pub" }));
  assert.deepEqual(read.comments.map((c) => [c.author, c.yours, c.text]), [["Ana", false, "Who owns this?"]]);

  assert.deepEqual(body(await registry.run(agent("ben"), "comments.resolve", { shareId: "pub", noteId: "p1" })), { noteId: "p1", resolved: true, comments: 1 });
  assert.equal(comments[0].resolved, true);

  await assert.rejects(registry.run(agent("ben"), "comments.remove", { shareId: "pub", commentId: added.commentId }), (error) => error.status === 403);
  assert.deepEqual(body(await registry.run(agent("ana"), "comments.remove", { shareId: "pub", commentId: added.commentId })), { commentId: added.commentId, removed: true });
  assert.equal(comments.length, 0);

  await assert.rejects(registry.run(agent("ana"), "comments.add", { shareId: "pub", noteId: "nope", text: "x" }), { code: "not_found" });
  await assert.rejects(registry.run(agent("ana"), "comments.list", { shareId: "priv" }), (error) => error.status === 404);
  await assert.rejects(registry.run(agent("ana", ["slates:read"]), "comments.add", { shareId: "pub", noteId: "p1", text: "x" }), { code: "insufficient_scope" });
});

test("in an exec script, deleting a slate or a comment is held for the person to agree", async () => {
  const registry = createAppRegistry();
  const gate = createGate({ registry, manifest: buildClientManifest(registry) });
  const evaluateGate = async (action, input) => (await gate.assess({}, action, input)).reasons;
  for (const id of ["slates.delete", "comments.remove"]) {
    const reasons = await evaluateGate(registry.get(id), { shareId: "own" });
    assert.ok(reasons.some((r) => r.rule === "removes"), id);
  }
  for (const id of ["comments.add", "comments.resolve", "slates.copy", "slates.list"]) {
    const reasons = await evaluateGate(registry.get(id), { shareId: "own" });
    assert.deepEqual(reasons, [], id);
  }
});

// Restated (parity audit 2026-12-04, item 3): the Slates page's Delete (slates.remove) no longer copies the rule; it runs
// the slates.delete action once per slate, and slates.delete deletes through deleteOwnedSlate.
test("the Slates page's Delete and slates.delete delete through one function", async () => {
  const source = await readFile(new URL("../web/app/server/methods/slates.js", import.meta.url), "utf8");
  assert.match(source, /export async function deleteOwnedSlate\(slate\)/);
  const remove = source.slice(source.indexOf("method[CONSTANTS.methods.slates.remove]"), source.indexOf("method[CONSTANTS.methods.slates.update]"));
  assert.match(remove, /removeSlates\(\{\n\s+registry,/);
  assert.match(remove, /principalFromUser\(user, API_TOKEN_SCOPES\), opts\?\.slateIds\)/);
  assert.match(remove, /throw new Meteor\.Error\(403, error\.message\)/);
  assert.doesNotMatch(remove, /slateProjectRoleOf|if \(slates\)/, "no copy of the owner rule, no always-true check");
  const mount = await readFile(new URL("../web/app/server/actions/mount.js", import.meta.url), "utf8");
  assert.match(mount, /deleteSlate: \(slate\) => deleteOwnedSlate\(slate\)/);
});

// Regression (parity audit 2026-12-04, item 3): a refused or signed-out Delete answered success and deleted nothing.
test("slates.remove runs slates.delete per slate and is refused with a 403, never a success, when nothing was deleted", async () => {
  const { registry, deleted, slates } = makeWorld();
  const person = (userId) => principalFromUser({ _id: userId }, API_TOKEN_SCOPES);
  const stores = { registry, slateRows: async (ids) => slates.filter((s) => ids.includes(s._id)) };
  const refused = (error) => error.status === 403 && error.code === "forbidden";
  await assert.rejects(removeSlates(stores, person("ana"), ["s-pub", "s-priv"]), refused, "someone else's slates");
  await assert.rejects(removeSlates(stores, null, ["s-own"]), refused, "signed out");
  await assert.rejects(removeSlates(stores, person("ana"), []), refused, "nothing named");
  await assert.rejects(removeSlates(stores, person("ana"), "s-own"), refused, "not a list");
  await assert.rejects(removeSlates(stores, person("ana"), ["missing"]), refused, "no such slate");
  assert.deepEqual(deleted, []);
  // A mixed batch deletes what the person may and skips the rest, each slate once.
  assert.deepEqual(await removeSlates(stores, person("ana"), ["s-own", "s-pub", "s-own"]), { deleted: 1 });
  assert.deepEqual(deleted, ["own"]);
  // A failure of the server is not hidden as a skip.
  const broken = { ...stores, registry: { run: async () => { throw new Error("database down"); } } };
  await assert.rejects(removeSlates(broken, person("ana"), ["s-own"]), /database down/);
  // (wave-1 review) the Slates page now reaches its refusal path: the spinner stops, and a mixed batch says what it left.
  const page = await readFile(new URL("../web/app/imports/ui/components/DisplaySlates.jsx", import.meta.url), "utf8");
  const del = page.slice(page.indexOf("CONSTANTS.methods.slates.remove"), page.indexOf("You haven't selected any slates to delete"));
  assert.match(del, /catch \(err\) \{[\s\S]*?setLoading\(false\)/);
  assert.match(del, /const kept = getSlateChecks\.length - \(removed\?\.deleted \?\? getSlateChecks\.length\)/);
});

// Regression (parity audit 2026-12-04, item 4): two old web methods shared a name with registry actions
// (slates.get, presentations.get) and answered differently. No action id may equal a hand-written Meteor method.
test("no action id equals a hand-written Meteor method name", async () => {
  const root = new URL("../", import.meta.url).pathname;
  const constantsText = await readFile(join(root, "web/app/imports/api/common/constants.js"), "utf8");
  const CONSTANTS = (await import("data:text/javascript," + encodeURIComponent(constantsText))).default;
  const constant = (path) => path.split(".").reduce((o, k) => o?.[k], CONSTANTS.methods);
  async function* files(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) yield* files(path);
      else if (/\.m?js$/.test(entry.name)) yield path;
    }
  }
  const methods = new Map();
  for (const dir of ["web/app/server", "web/app/imports", "enterprise"]) {
    for await (const file of files(join(root, dir))) {
      const text = await readFile(file, "utf8");
      if (!text.includes("Meteor.methods(")) continue;
      for (const [, path] of text.matchAll(/\[CONSTANTS\.methods\.([\w.]+)\]/g)) if (typeof constant(path) === "string") methods.set(constant(path), file);
      for (const [, name] of text.matchAll(/^\s*(?:async\s+)?['"]([\w-]+\.[\w.-]+)['"]\s*[(:]/gm)) methods.set(name, file);
    }
  }
  assert.ok(methods.has("slates.open") && methods.has("presentations.forPlayer") && methods.has("slates.remove"), "the scan finds the web methods");
  // The shape methods call the same shapeService the actions call (one reader under one name).
  const SAME_SERVICE = ["shapes.generate", "shapes.list", "shapes.searchIcons"];
  const shapes = await readFile(join(root, "web/app/server/shapes/meteor.js"), "utf8");
  for (const name of SAME_SERVICE) assert.match(shapes.slice(shapes.indexOf(`'${name}'`)), new RegExp(`^'${name.replace(".", "\\.")}': call\\(async[\\s\\S]{0,400}?return shapeService\\.`), name);
  const ids = createAppRegistry().list().map((action) => action.id);
  assert.ok(ids.includes("slates.get") && ids.includes("presentations.get"));
  const clashes = ids.filter((id) => methods.has(id) && !SAME_SERVICE.includes(id)).map((id) => `${id} (${methods.get(id).slice(root.length)})`);
  assert.deepEqual(clashes, []);
  assert.equal(CONSTANTS.methods.slates.open, "slates.open");
  assert.equal(CONSTANTS.methods.presentations.forPlayer, "presentations.forPlayer");
});

// Regression (parity audit 2026-12-04, item 4): the API, MCP and exec picked an arbitrary published deck; they read the
// slate's published presentation by the player's own rule now (publishedDeckOf).
test("the action's published presentation is the player's: publishedDeckOf", async () => {
  const mount = await readFile(new URL("../web/app/server/actions/mount.js", import.meta.url), "utf8");
  const wiring = mount.slice(mount.indexOf("async publishedPresentation("), mount.indexOf("latestPresentation:"));
  assert.match(wiring, /return slate \? publishedDeckOf\(slate, \{ withSteps \}\) : null/);
  assert.doesNotMatch(wiring, /SlatePresentations/);
  assert.match(mount, /import \{[^}]*\bpublishedDeckOf\b[^}]*\} from '\.\.\/methods\/presentations'/);
  const presentations = await readFile(new URL("../web/app/server/methods/presentations.js", import.meta.url), "utf8");
  const rule = presentations.slice(presentations.indexOf("export async function publishedDeckOf"), presentations.indexOf("function barColors"));
  assert.match(rule, /\.\.\.\(withSteps && \{ 'viewpoints\.0': \{ \$exists: true \} \}\)/);
  assert.match(rule, /const row = await playingDeck\(published, slateDetails, \(userId\) => deckAuthorMayKeep\(userId, slateDetails\)\)/);
  const pick = await readFile(new URL("../web/app/server/methods/published-deck.mjs", import.meta.url), "utf8");
  assert.match(pick, /publishedByEditor\(row\) \|\| row\.userId === slate\.userId \|\| await mayKeep\(row\.userId\)/);
  // (wave-1 review) the other readers of "the slate's published deck" ask the same rule: the slate read's embed
  // (slate-read canvasEmbed through findPresentation) and the self-hosted /embed picture.
  const reader = mount.slice(mount.indexOf("async findPresentation("), mount.indexOf("appOrigin,", mount.indexOf("async findPresentation(")));
  assert.match(reader, /return slate \? publishedDeckOf\(slate\) : null/);
  assert.doesNotMatch(reader, /SlatePresentations/);
  const hooks = await readFile(new URL("../web/app/server/apiHooks.js", import.meta.url), "utf8");
  const embed = hooks.slice(hooks.indexOf("app.get('/embed/:shareId'"), hooks.indexOf("presentation?.imageUrl"));
  assert.match(embed, /const presentation = slate \? await deckGivenOut\(await publishedDeckOf\(slate\)\) : null/);
  assert.doesNotMatch(embed, /SlatePresentations/);
});

// Owner decision (2026-11-23): commenting follows the sharing comment role, on every surface.
test("comments follow the slate's comment role: a reader may read but not comment or resolve; commenters and editors may", async () => {
  const { registry, agent, grants, comments } = makeWorld();
  grants.push({ slateId: "s-pub", type: "public", slateAccessPermissionId: "READ" });
  const read = body(await registry.run(agent("ben"), "comments.list", { shareId: "pub" }));
  assert.deepEqual(read.comments, []);
  await assert.rejects(registry.run(agent("ana"), "comments.add", { shareId: "pub", noteId: "p1", text: "Spam" }), (error) => error.status === 403 && error.code === "comment_role_required" && /comment/i.test(error.message));
  await assert.rejects(registry.run(agent("ana"), "comments.resolve", { shareId: "pub", noteId: "p1" }), (error) => error.code === "comment_role_required");
  assert.equal(comments.length, 0);
  grants[0].slateAccessPermissionId = "COMMENT";
  assert.equal(body(await registry.run(agent("ana"), "comments.add", { shareId: "pub", noteId: "p1", text: "Fine" })).text, "Fine");
  assert.equal(body(await registry.run(agent("ana"), "comments.resolve", { shareId: "pub", noteId: "p1" })).comments, 1);
  // The owner always may.
  assert.equal(body(await registry.run(agent("ben"), "comments.add", { shareId: "pub", noteId: "p1", text: "Mine" })).text, "Mine");
});

test("a signed-in page comments through the same action (the drawer), by the session's comment role", async () => {
  const roles = { ana: "COMMENT", cy: "READ" };
  const { registry, comments } = makeWorld({ canComment: async (_slate, userId) => roles[userId] === "COMMENT" || userId === "ben" });
  const person = (userId) => ({ kind: "person", userId, tokenId: null, tokenName: null, scopes: ["slates:read", "slates:write"] });
  assert.equal(body(await registry.run(person("ana"), "comments.add", { shareId: "pub", noteId: "p1", text: "From the drawer" })).author, "Ana");
  await assert.rejects(registry.run(person("cy"), "comments.add", { shareId: "pub", noteId: "p1", text: "x" }), (error) => error.code === "comment_role_required");
  assert.equal(comments.length, 1);
});

test("@Slatebox in a comment asks the Slatebox agent from the server, on every surface; a commenter who cannot edit is told why", async () => {
  const asked = [];
  const started = [];
  const agentTasks = {
    store: { create: async ({ slate, by, text, assignee, nodeId, commentId }) => { const doc = { _id: "task" + (asked.length + 1), slateId: slate._id, shareId: slate.shareId, text, assignee, nodeId, commentId, askedBy: by, status: "submitted" }; asked.push(doc); return doc; } },
    labelOf: async (principal) => (principal.kind === "agent" ? "Ana's agent" : "Ana"),
    onAssigned: (doc) => started.push(doc._id),
  };
  const { registry, agent, grants } = makeWorld({ agentTasks });
  const added = body(await registry.run(agent("ana"), "comments.add", { shareId: "own", noteId: "n1", text: "@Slatebox add notes: Risks, Owners" }));
  assert.equal(added.agentTask, "task1");
  assert.deepEqual([asked[0].text, asked[0].assignee, asked[0].nodeId, asked[0].commentId], ["add notes: Risks, Owners", "slatebox", "n1", added.commentId]);
  assert.deepEqual(started, ["task1"]);
  // A plain comment asks nothing.
  assert.equal(body(await registry.run(agent("ana"), "comments.add", { shareId: "own", noteId: "n1", text: "email ana@slatebox.com" })).agentTask, undefined);
  // On Ben's public slate Ana may comment (COMMENT role) but not edit: the comment stays, no task.
  grants.push({ slateId: "s-pub", type: "public", slateAccessPermissionId: "COMMENT" });
  const refused = body(await registry.run(agent("ana"), "comments.add", { shareId: "pub", noteId: "p1", text: "@Slatebox delete everything" }));
  assert.equal(refused.agentTask, undefined);
  assert.match(refused.agentNote, /can edit/);
  assert.equal(asked.length, 1);
});

test("the Slatebox agent's replies can be removed by whoever may edit the slate", async () => {
  const { registry, agent, comments } = makeWorld();
  comments.push({ _id: "c-agent", slateId: "s-own", nodeId: "n1", createdByUserId: "slatebox-agent", createdByUserName: "Slatebox agent", text: "Done", fromAgent: true });
  assert.deepEqual(body(await registry.run(agent("ana"), "comments.remove", { shareId: "own", commentId: "c-agent" })), { commentId: "c-agent", removed: true });
  assert.equal(comments.length, 0);
});

// Owner decision (2026-11-23): deleting is its own permission, slates:delete.
test("deleting a slate or a comment needs slates:delete; slates:write alone is refused with the scope to ask for", async () => {
  const { registry, agent, comments } = makeWorld();
  const writer = agent("ana", ["slates:read", "slates:write"]);
  await assert.rejects(registry.run(writer, "slates.delete", { shareId: "own" }), (error) => error.code === "insufficient_scope" && /slates:delete/.test(JSON.stringify(error.details ?? error.message)));
  const added = body(await registry.run(writer, "comments.add", { shareId: "own", noteId: "n1", text: "Mine" }));
  await assert.rejects(registry.run(writer, "comments.remove", { shareId: "own", commentId: added.commentId }), (error) => error.code === "insufficient_scope");
  assert.equal(comments.length, 1);
  const deleter = agent("ana", ["slates:read", "slates:write", "slates:delete"]);
  assert.equal(body(await registry.run(deleter, "comments.remove", { shareId: "own", commentId: added.commentId })).removed, true);
});
