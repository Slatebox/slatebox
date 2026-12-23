// versions.* (agent parity, gap 8): a slate's automatic versions (the Versions panel's Recent tab),
// declared once and served as an /api/v1 route, an exec method and an MCP tool (the app's panel keeps its
// Meteor methods, slates.getSnapshots), over the
// real registry and save core (the exec world) with the versions in memory. The slate's owner, or a
// manager of its project, lists, reads and restores their own versions; an agent gets exactly what its
// person gets. A restore replaces the notes, so it is destructive and held for a person's OK; an agent
// restores only by the rules its edits meet. Never on a workshop slate.
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeExecWorld } from "./exec-test-world.mjs";
import { boundActions } from "../web/app/server/actions/exec-binding.mjs";
import { buildClientManifest } from "../web/app/server/actions/client-render.mjs";
import { API_TOKEN_SCOPES } from "../web/app/server/api-token-core.mjs";
import { buildContract } from "../web/app/server/actions/contract.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { AUDIT_ACTIONS } from "../web/app/server/audit/events.mjs";
import { LEFT_OUT } from "../web/app/imports/api/common/left-out.mjs";
import { createSlateVersions, VERSION_WORDS } from "../web/app/server/slate-versions/core.mjs";

const note = (id, text) => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } });
const OLD = { options: { id: "slate-1", shareId: "elsewhere", userId: "intruder", isPublic: true, name: "Demo then", containerStyle: {} }, nodes: [note("old1", "Then"), note("old2", "Then too"), note("old3", "And this")] };

async function makeWorld(t, { role = null } = {}) {
  const world = makeExecWorld();
  t.after(() => world.close());
  const rows = [
    { _id: "v1", slateId: "slate-1", userId: "owner", snapshot: JSON.stringify(OLD), created: new Date("2026-11-29T10:00:00Z") },
    { _id: "v2", slateId: "slate-1", userId: "owner", snapshot: JSON.stringify({ ...OLD, nodes: [note("mid", "Middle")] }), created: new Date("2026-11-30T10:00:00Z") },
    { _id: "v3", slateId: "slate-1", userId: "other", snapshot: JSON.stringify(OLD), created: new Date("2026-11-30T11:00:00Z") },
    { _id: "vw", slateId: "slate-4", userId: "owner", snapshot: JSON.stringify(OLD), created: new Date("2026-11-30T11:00:00Z") },
    { _id: "vbad", slateId: "slate-1", userId: "owner", snapshot: "{not json", created: new Date("2026-11-28T10:00:00Z") },
  ];
  const match = (query) => (row) => Object.entries(query).every(([key, value]) => row[key] === value);
  const roles = [];
  world.deps.slateVersions = createSlateVersions({
    snapshots: {
      find: async (query, { skip, limit }) => rows.filter(match(query)).sort((a, b) => b.created - a.created).slice(skip, skip + limit),
      count: async (query) => rows.filter(match(query)).length,
      findOne: async (query) => rows.find(match(query)) || null,
    },
    projectRoleOf: async (slate, principal) => { roles.push([slate.shareId, principal.kind, principal.userId]); return role; },
    projectCan: (r, right) => right === "snapshotSlates" && ["manager", "owner"].includes(r),
    saveCore: world.deps.saveCore,
  });
  // a person in the app opens slates as their session may
  world.deps.resolveSlateForUser = async (shareId, userId) => {
    const slate = world.slate(shareId);
    if (!slate) return null;
    const mine = slate.userId === userId;
    return { slate, canRead: mine || Boolean(slate.options?.isPublic), canEdit: mine };
  };
  const as = async (userId, scopes = ["slates:read", "slates:write"]) => {
    const principal = await world.principalFor(scopes, userId);
    return (action, input = {}, options) => world.registry.run(principal, action, input, options).then((result) => result.body ?? result);
  };
  // a person, through the same core (as the panel's people meet its rule)
  const person = (userId) => (verb, input = {}) => {
    const principal = { kind: "person", userId, tokenId: null, tokenName: null, scopes: [...API_TOKEN_SCOPES] };
    const slate = world.slate(input.shareId);
    return world.deps.slateVersions[verb.split(".").pop()](principal, slate, input);
  };
  return { world, rows, roles, as, person };
}

test("one contract: reads with slates:read, a restore with slates:write that is destructive (held for a person's OK) and idempotent; bound to agents", () => {
  const registry = createAppRegistry();
  const list = registry.get("versions.list");
  const get = registry.get("versions.get");
  const restore = registry.get("versions.restore");
  assert.deepEqual([list.kind, list.scope, list.mounts.http.method, list.mounts.http.path], ["read", "slates:read", "GET", "/slates/{shareId}/versions"]);
  assert.deepEqual([get.kind, get.scope, get.mounts.http.path], ["read", "slates:read", "/slates/{shareId}/versions/{versionId}"]);
  assert.deepEqual([restore.kind, restore.scope, restore.mounts.http.method, restore.mounts.http.path], ["write", "slates:write", "POST", "/slates/{shareId}/versions/{versionId}/restore"]);
  // Restated (conversational parity u5, 2026-12-04): Ask Slatebox lists and restores for its person ("show versions",
  // "restore yesterday's version", after its confirm card) through the same actions, so list and restore are Meteor
  // methods for a person too. get stays a token's only (no page calls it). Never a guest.
  for (const action of [list, restore]) {
    assert.deepEqual(action.principals, ["person", "agent"], `${action.id}: a person (Ask Slatebox) and their agent, never a guest`);
    assert.equal(action.mounts.ddp, true, "Ask Slatebox calls it");
  }
  assert.deepEqual(get.principals, ["agent"], "versions.get: a person's agent, never a guest");
  assert.equal(get.mounts.ddp, false, "no Meteor method no page calls");
  assert.equal(restore.destructive, true, "it replaces the notes there now");
  // held for a person's OK in a script as slates.delete is (the gate's removes rule); not confirm, which the gate
  // reads as widening who sees the slate: a restore keeps sharing and visibility as they are
  assert.equal(restore.confirm, false, "its hold says removes, never widens_access");
  assert.equal(registry.get("slates.delete").confirm, false);
  assert.equal(restore.idempotency, "optional", "a bound write declares idempotency, or the server does not start");
  assert.equal(restore.changesNoSlate, false);
  assert.equal(restore.audit.action, "slate.versionRestored");
  assert.ok(AUDIT_ACTIONS["slate.versionRestored"], "the activity log knows the entry");
  const bound = boundActions(registry).map((action) => action.id);
  for (const id of ["versions.list", "versions.get", "versions.restore"]) assert.ok(bound.includes(id), `${id} is an exec method and an MCP tool`);
  // the boot check (exec/system.mjs): the client manifest builds, every bound write declaring idempotency
  const manifest = buildClientManifest(registry);
  for (const name of ["versions.list", "versions.get", "versions.restore"]) assert.ok(JSON.stringify(manifest).includes(name), `${name} in the exec client`);
  const tools = Object.fromEntries(buildContract(registry).actions.filter((entry) => entry.id.startsWith("versions.")).map((entry) => [entry.id, entry.tool?.name]));
  assert.deepEqual(tools, { "versions.list": "list_slate_versions", "versions.get": "get_slate_version", "versions.restore": "restore_slate_version" });
});

test("the owner's agent lists the owner's own versions, newest first, paged, metadata only", async (t) => {
  const w = await makeWorld(t);
  const owner = await w.as("owner");
  const page = await owner("versions.list", { shareId: "demo" });
  assert.equal(page.count, 3, "the owner's three, never another person's");
  assert.deepEqual(page.versions.map((v) => v.versionId), ["v2", "v1", "vbad"]);
  assert.deepEqual(page.versions[0], { versionId: "v2", created: "2026-11-30T10:00:00.000Z", notes: 1 });
  assert.equal(page.versions[2].notes, 0, "an unreadable version lists with no notes");
  assert.deepEqual((await owner("versions.list", { shareId: "demo", skip: 1, limit: 1 })).versions.map((v) => v.versionId), ["v1"]);
  await assert.rejects(owner("versions.list", { shareId: "demo", limit: 51 }), { status: 400, code: "invalid_request" });
  const one = await owner("versions.get", { shareId: "demo", versionId: "v1" });
  assert.equal(one.slate.nodes.length, 3);
  assert.equal(one.slate.options.name, "Demo then");
  // the same answer the person gets from the same rule
  assert.deepEqual(await w.person("owner")("versions.list", { shareId: "demo", skip: 0, limit: 20 }), page);
});

test("refused: no scope (403), not theirs (403/404), another person's version (404), a guest, a workshop slate (409)", async (t) => {
  const w = await makeWorld(t);
  const readOnly = await w.as("owner", ["slates:read"]);
  await assert.rejects(readOnly("versions.restore", { shareId: "demo", versionId: "v1" }), { status: 403, code: "insufficient_scope" });
  const noScope = await w.as("owner", ["profile:read"]);
  await assert.rejects(noScope("versions.list", { shareId: "demo" }), { status: 403, code: "insufficient_scope" });
  // someone else's agent: the slate is not theirs to read at all, or (a public slate they may read) not theirs to manage
  const other = await w.as("other");
  await assert.rejects(other("versions.list", { shareId: "demo" }), (error) => [403, 404].includes(error.status));
  await assert.rejects(other("versions.restore", { shareId: "demo", versionId: "v3" }), (error) => [403, 404].includes(error.status));
  await assert.rejects(w.person("other")("versions.list", { shareId: "open" }), { status: 403, code: "forbidden", message: VERSION_WORDS.notManaged });
  // the owner never reads another person's version of their slate
  const owner = await w.as("owner");
  await assert.rejects(owner("versions.get", { shareId: "demo", versionId: "v3" }), { status: 404, code: "version_not_found" });
  await assert.rejects(owner("versions.restore", { shareId: "demo", versionId: "v3" }), { status: 404, code: "version_not_found" });
  // a guest never calls these (Restated, conversational parity u5: a person's session does, for Ask Slatebox, by the
  // panel's rule: another person's session is refused as their agent is)
  await assert.rejects(w.world.registry.run({ kind: "guest", userId: "g1", scopes: [] }, "versions.list", { shareId: "demo" }), { status: 403 });
  await assert.rejects(w.world.registry.run({ kind: "person", userId: "other", scopes: [...API_TOKEN_SCOPES] }, "versions.restore", { shareId: "demo", versionId: "v1" }), (error) => [403, 404].includes(error.status));
  // a workshop slate's history is its workshop's revisions
  await assert.rejects(owner("versions.list", { shareId: "workshop" }), { status: 409, code: "workshop_slate" });
  await assert.rejects(owner("versions.restore", { shareId: "workshop", versionId: "vw" }), { status: 409, code: "workshop_slate" });
  // an unreadable version is never restored over the slate
  await assert.rejects(owner("versions.restore", { shareId: "demo", versionId: "vbad" }), { status: 422, code: "version_unreadable" });
  assert.equal(w.world.slate("demo").nodes.length, 2, "nothing was saved by any refusal");
});

test("a project manager manages the versions they made of a project slate; an editor does not", async (t) => {
  const manager = await makeWorld(t, { role: "manager" });
  manager.world.slate("demo").projectId = "p1";
  manager.rows.push({ _id: "vm", slateId: "slate-1", userId: "other", snapshot: JSON.stringify(OLD), created: new Date("2026-11-30T12:00:00Z") });
  const page = await manager.person("other")("versions.list", { shareId: "open" }).catch((e) => e);
  assert.equal(page.status, 403, "a slate outside any project: its owner only");
  manager.world.slate("open").projectId = "p1";
  const listed = await manager.person("other")("versions.list", { shareId: "open" });
  assert.deepEqual(listed.versions, [], "their own versions of that slate: none yet");
  assert.ok(manager.roles.some(([shareId, kind, userId]) => shareId === "open" && kind === "person" && userId === "other"), "asked the project rule for this person");
  const editor = await makeWorld(t, { role: "editor" });
  editor.world.slate("open").projectId = "p1";
  await assert.rejects(editor.person("other")("versions.list", { shareId: "open" }), { status: 403, code: "forbidden" });
});

test("a restore puts the version's notes and settings back as one saved edit, keeping the slate's identity, sharing and owner", async (t) => {
  const w = await makeWorld(t);
  const owner = await w.as("owner");
  const before = w.world.slate("demo");
  const revision = before.revision ?? 0;
  const done = await owner("versions.restore", { shareId: "demo", versionId: "v1" }, { idempotencyKey: "restore-1" });
  assert.deepEqual({ ...done, revision: undefined, mode: undefined }, { ok: true, shareId: "demo", versionId: "v1", revision: undefined, notes: 3, mode: undefined });
  assert.ok(done.revision > revision, "saved as an edit: the revision went up");
  const after = w.world.slate("demo");
  assert.deepEqual(after.nodes.map((n) => n.options.id), ["old1", "old2", "old3"]);
  assert.equal(after.options.name, "Demo then", "the version's settings");
  assert.equal(after.shareId, "demo");
  assert.equal(after.userId, "owner", "never the owner a version names");
  assert.equal(after.options.isPublic, undefined, "never the visibility a version names");
  assert.notEqual(after.options.shareId, "elsewhere");
  // sent again with the same key it answers as before and saves nothing more
  const again = await owner("versions.restore", { shareId: "demo", versionId: "v1" }, { idempotencyKey: "restore-1" });
  assert.equal(again.revision, done.revision);
  assert.equal(w.world.slate("demo").revision, done.revision, "no second save");
});

test("an agent restores by the rules its edits meet: not while people paused agents, and only where it edits directly", async (t) => {
  const w = await makeWorld(t);
  const owner = await w.as("owner");
  const mode = { paused: true, mode: "suggest" };
  w.world.deps.suggestions = { controlsOf: async () => ({ paused: mode.paused }), modeOf: async () => mode.mode };
  await assert.rejects(owner("versions.restore", { shareId: "demo", versionId: "v1" }), { status: 423, code: "agents_paused" });
  mode.paused = false;
  await assert.rejects(owner("versions.restore", { shareId: "demo", versionId: "v1" }), { status: 409, code: "needs_direct_edit" });
  assert.equal(w.world.slate("demo").nodes.length, 2, "nothing saved");
  // the reads are never held back
  assert.equal((await owner("versions.list", { shareId: "demo" })).count, 3);
  mode.mode = "direct";
  assert.equal((await owner("versions.restore", { shareId: "demo", versionId: "v2" })).notes, 1);
});

test("a restore says, once, when drawings of the version could not be kept; the rest of it is back", async (t) => {
  const w = await makeWorld(t);
  const cut = (id) => { const made = note(id, "Kept"); made.options.svgContent = `<g id="g">${'<rect width="9" height="9"/>'.repeat(520)}</g>${'<use href="#g"/>'.repeat(520)}`; return made; };
  w.rows.push({ _id: "vcut", slateId: "slate-1", userId: "owner", snapshot: JSON.stringify({ ...OLD, nodes: [cut("c1"), cut("c2"), note("c3", "Plain")] }), created: new Date("2026-11-27T10:00:00Z") });
  const owner = await w.as("owner");
  const back = await owner("versions.restore", { shareId: "demo", versionId: "vcut" });
  assert.deepEqual(back.warnings, [LEFT_OUT]);
  assert.deepEqual(w.world.slate("demo").nodes.map((n) => [n.options.text, n.options.svgContent]), [["Kept", undefined], ["Kept", undefined], ["Plain", undefined]]);
  assert.equal("warnings" in (await owner("versions.restore", { shareId: "demo", versionId: "v1" })), false, "nothing left out, nothing said");
});
