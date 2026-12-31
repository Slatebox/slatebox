// The actions behind Ask Slatebox's facilitation and slate controls (conversational parity unit 5), over the real
// registry and save core (the exec world): brand.get and brand.apply (a preview saves nothing), follow me and the
// view settings through slates.updateSettings, the sign-off and evidence handoffs (an agent queues a card and can
// never sign or send itself), and the person's own delete, restore and comment calls that the chat makes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeExecWorld, memoryCollection } from "./exec-test-world.mjs";
import { API_TOKEN_SCOPES } from "../web/app/server/api-token-core.mjs";
import { createPendingCards } from "../web/app/server/pending-cards/core.mjs";
import { createSlateVersions } from "../web/app/server/slate-versions/core.mjs";
import { brandKitFrom, brandPlan } from "../web/app/imports/api/common/brand-apply.mjs";
import { principalFromUser } from "../web/app/server/actions/principal.mjs";
import { removeSlates } from "../web/app/server/methods/slates-remove.mjs";

const KIT = {
  colors: [{ type: "color", value: { name: "Ink", value: "#102030", role: "primary" } }, { type: "color", value: { name: "Sand", value: "#f4e9d8", role: "neutral" } }],
  logo: { value: { name: "Square", url: "https://cdn.example.test/logo.png" } },
  preset: { value: { background: { colorValue: "#f4e9d8" }, categoryStyles: [{ backgroundColor: "#102030", foregroundColor: "#ffffff" }], noteStyles: [{ backgroundColor: "#ffd166", foregroundColor: "#000000" }], categoryFont: "Headings", noteFont: "Lora" } },
  fonts: { Headings: "Manrope" },
};

function world(t, { orgId = "team-1" } = {}) {
  const w = makeExecWorld();
  t.after(() => w.close());
  w.deps.loadUser = async (id) => ({ _id: id, orgId: id === "owner" ? orgId : null });
  w.deps.teamBrand = async (id) => (id === "team-1" ? KIT : {});
  w.deps.resolveSlateForUser = async (shareId, userId) => {
    const slate = w.slate(shareId);
    if (!slate) return null;
    const mine = slate.userId === userId;
    return { slate, canRead: mine || Boolean(slate.options?.isPublic), canEdit: mine };
  };
  let tick = 0;
  w.deps.pendingCards = createPendingCards({ collection: memoryCollection(), now: () => new Date(Date.parse("2026-12-04T12:00:00Z") + 1000 * tick++), appOrigin: () => "https://slatebox.test" });
  const person = (userId = "owner") => ({ kind: "person", userId, tokenId: null, tokenName: null, scopes: [...API_TOKEN_SCOPES] });
  const run = (principal, id, input) => w.registry.run(principal, id, input).then((r) => r.body ?? r);
  return { w, person, run };
}

test("brand.get reads the caller's own team kit, never another team's", async (t) => {
  const { w, person, run } = world(t);
  const kit = await run(person(), "brand.get", {});
  assert.equal(kit.teamId, "team-1");
  assert.equal(kit.hasKit, true);
  assert.deepEqual(kit.style.heading, { backgroundColor: "#102030", foregroundColor: "#ffffff" });
  assert.equal(kit.style.headingFont, "Manrope");
  assert.equal(kit.logo.url, "https://cdn.example.test/logo.png");
  const agent = await w.principalFor(["slates:read"], "owner");
  assert.equal((await run(agent, "brand.get", {})).teamId, "team-1", "an agent reads its person's kit");
  await assert.rejects(run(person(), "brand.get", { teamId: "team-2" }), { status: 403 });
  const none = await run(person("other"), "brand.get", {});
  assert.deepEqual([none.teamId, none.hasKit, none.style], [null, false, null]);
});

test("brand.get and brand.apply: a page that shows another team than the one open now is told so, and no kit is read", async (t) => {
  const { w, person } = world(t);
  const asked = [], kitOf = w.deps.teamBrand;
  w.deps.teamBrand = async (...team) => { asked.push(team); return kitOf(...team); };
  const session = (teamId) => ({ ...person(), kind: "agent", tokenId: "session:c1", ...(teamId !== undefined && { teamId }) });
  const calls = [["brand.get", {}], ["brand.apply", { shareId: "demo", mode: "preview" }], ["brand.apply", { shareId: "demo", mode: "save" }]];
  const before = JSON.stringify(w.slate("demo"));
  for (const [id, input] of calls) for (const other of ["team-2", null]) {
    for (const [who, options] of [[person(), { teamId: other }], [session(other), {}]]) {
      await assert.rejects(w.registry.run(who, id, input, options), { status: 409, code: "team_switched", message: /You switched to another team/ }, `${id} ${other}`);
    }
  }
  assert.deepEqual(asked, []);
  assert.equal(JSON.stringify(w.slate("demo")), before);
  // the team the page shows is the one open, or it names none (a page from before, the API, a tool)
  for (const [id, input] of calls.slice(0, 2)) for (const [who, options] of [[person(), { teamId: "team-1" }], [person(), {}], [session("team-1"), {}], [session(), {}]]) await w.registry.run(who, id, input, options);
  assert.deepEqual(asked, Array(8).fill(["team-1", "owner"]));
});

test("brand.apply: a preview answers the operations and saves nothing; save applies exactly them", async (t) => {
  const { w, person, run } = world(t);
  const before = structuredClone(w.slate("demo"));
  const preview = await run(person(), "brand.apply", { shareId: "demo", mode: "preview" });
  assert.equal(preview.mode, "preview");
  assert.ok(preview.operations.length >= 2);
  assert.deepEqual(preview.operations[0], { kind: "update_slate", changes: { background: { color: "#f4e9d8" } } });
  assert.deepEqual(preview.summary, { background: "#f4e9d8", headings: 1, notes: 1 });
  assert.deepEqual(w.slate("demo"), before, "a preview writes nothing");
  const saved = await run(person(), "brand.apply", { shareId: "demo", mode: "save", expectedRevision: preview.revision });
  assert.equal(saved.mode, "save");
  const after = w.slate("demo");
  assert.equal(after.options.containerStyle.backgroundColor, "#f4e9d8");
  const heading = after.nodes.find((n) => n.options.id === "welcome").options;
  const child = after.nodes.find((n) => n.options.id === "second").options;
  assert.deepEqual([heading.backgroundColor, heading.foregroundColor], ["#102030", "#ffffff"]);
  assert.deepEqual([child.backgroundColor, child.fontFamily], ["#ffd166", "Lora"]);
  // again: on brand already, nothing to do
  const again = await run(person(), "brand.apply", { shareId: "demo", mode: "preview" });
  assert.deepEqual(again.operations, []);
  assert.match(again.reason, /already/);
  // not theirs to edit
  await assert.rejects(run(person("other"), "brand.apply", { shareId: "demo", mode: "preview" }), (e) => [403, 404].includes(e.status));
  // a team with no kit: nothing, and why
  const bare = await run(person("other"), "brand.apply", { shareId: "theirs", mode: "preview" });
  assert.deepEqual(bare.operations, []);
  assert.match(bare.reason, /no brand kit/);
});

test("brand.apply on a slate of another team than theirs: nothing by itself, by hand or by an agent, and why; a member of both gets the slate's", async (t) => {
  const { w, person, run } = world(t), agent = await w.principalFor(["slates:read", "slates:write"], "owner"), TWO = ["team-1", "team-2"].map((orgId) => ({ orgId, via: "invite" }));
  const wears = async (slateTeam, user, who = person()) => { w.slate("demo").orgId = slateTeam; w.deps.loadUser = async (id) => ({ _id: id, ...user }); return run(who, "brand.apply", { shareId: "demo", mode: "preview" }); };
  for (const who of [person(), agent]) {
    const out = await wears("team-2", { orgId: "team-1" }, who);
    assert.equal(out.operations.length, 0);
    assert.match(out.reason, /^This slate isn’t your team’s, so your team’s brand doesn’t go on it by itself\./);
    assert.ok((await wears("team-1", { orgId: "team-1" }, who)).operations.length);
    // the other team is open: the slate's own kit still
    assert.ok((await wears("team-1", { orgId: "team-2", teams: TWO }, who)).operations.length);
    assert.match((await wears("team-2", { orgId: "team-1", teams: TWO }, who)).reason, /no brand kit yet/);
  }
});

test("brandPlan skips comments, pictures and locked notes; a colors-only kit still dresses a slate", () => {
  const slate = { options: { containerStyle: { backgroundColor: "#ffffff" } }, nodes: [
    { options: { id: "a", text: "A" }, relationships: { associations: [{ parentId: "a", childId: "b" }] } },
    { options: { id: "b", text: "B" }, relationships: { associations: [] } },
    { options: { id: "c", isComment: true }, relationships: { associations: [] } },
    { options: { id: "d", locked: true }, relationships: { associations: [] } },
    { options: { id: "e", image: "x.png" }, relationships: { associations: [] } },
  ] };
  const kit = brandKitFrom({ colors: KIT.colors });
  const plan = brandPlan(slate, kit);
  assert.deepEqual(plan.summary, { background: "#f4e9d8", headings: 1, notes: 0 });
  const touched = plan.operations.filter((o) => o.kind === "update_nodes").flatMap((o) => o.target.ids);
  assert.deepEqual(touched, ["a"]);
  assert.equal(plan.operations.find((o) => o.kind === "update_nodes").changes.foregroundColor, "#ffffff", "words readable on the fill");
});

test("follow me and the view settings save through slates.updateSettings, as the engine's update_slate stores them", async (t) => {
  const { w, person, run } = world(t);
  await run(person(), "slates.updateSettings", { shareId: "demo", followMe: true, showGrid: true, snapToObjects: true, mindMapMode: true, autoResize: true, background: { color: "#1f2430" }, defaultLineColor: "#d64545" });
  const o = w.slate("demo").options;
  assert.equal(o.followMe, true);
  assert.equal(o.viewPort.showGrid, true);
  assert.equal(o.viewPort.snapToObjects, true);
  assert.equal(o.mindMapMode, true);
  assert.equal(o.autoResizeNodesBasedOnText, true);
  assert.equal(o.containerStyle.backgroundColor, "#1f2430");
  assert.equal(o.defaultLineColor, "#d64545");
  await run(person(), "slates.updateSettings", { shareId: "demo", followMe: false });
  assert.equal(w.slate("demo").options.followMe, false);
  // an agent toggles it too (update_slate_settings), on a slate its person may edit
  const agent = await w.principalFor(["slates:read", "slates:write"], "owner");
  await run(agent, "slates.updateSettings", { shareId: "demo", followMe: true });
  assert.equal(w.slate("demo").options.followMe, true);
  await assert.rejects(run(person("other"), "slates.updateSettings", { shareId: "demo", followMe: true }), { status: 404 });
  await assert.rejects(run(person(), "slates.updateSettings", { shareId: "demo", background: { color: "dark" } }), { status: 400 });
  // a color no canvas reads is refused before anything is saved
  const { revision } = w.slate("demo");
  for (const bad of [{ background: { color: "rgb(10,20)" } }, { defaultLineColor: "rgb(10,20)" }])
    await assert.rejects(run(person(), "slates.updateSettings", { shareId: "demo", ...bad }), { status: 400 });
  assert.equal(w.slate("demo").revision, revision);
  await assert.rejects(run(person(), "slates.updateSettings", { shareId: "demo" }), { status: 400 });
});

test("an agent asks for a sign-off or a send: a card for its person, never the act itself", async (t) => {
  const { w, person, run } = world(t);
  const agent = await w.principalFor(["slates:read", "slates:write"], "owner");
  const asked = await run(agent, "signoffs.request", { shareId: "demo", note: "Q4 numbers" });
  assert.equal(asked.pending, true);
  assert.match(asked.url, /^https:\/\/slatebox\.test\/canvas\/demo\?card=/);
  const again = await run(agent, "signoffs.request", { shareId: "demo", note: "Q4 numbers" });
  assert.equal(again.cardId, asked.cardId, "the same ask answers the card already waiting");
  // it hears what its person will read: how many questions from phones a sign-off leaves out
  assert.equal(again.notice, undefined);
  w.deps.attestations = { list: async (who, { shareId }) => (who.kind === "agent" && shareId === "demo" ? { current: { canonicalVersion: 2, leftOut: { questions: 3 } } } : null) };
  assert.equal((await run(agent, "signoffs.request", { shareId: "demo", note: "Q4 numbers" })).notice, "3 questions people sent from their phones aren't part of the signed version.");
  const send = await run(agent, "evidence.request", { shareId: "demo", destination: "vanta", target: "DCF-12" });
  assert.equal(send.pending, true);
  // the agent can never sign or send itself
  await assert.rejects(run(agent, "slates.attest", { shareId: "demo", note: "x" }), { status: 403 });
  assert.deepEqual(w.registry.get("slates.attest").principals, ["person"]);
  assert.equal(w.registry.get("evidence.request").principals.includes("person"), false);
  // the person sees both cards in Ask Slatebox, and answering one takes it away
  const listed = await run(person(), "pendingCards.list", { shareId: "demo" });
  assert.deepEqual(listed.cards.map((c) => [c.kind, c.fields]), [["signoff", { note: "Q4 numbers" }], ["evidence", { destination: "vanta", target: "DCF-12" }]]);
  assert.equal((await run(person("other"), "pendingCards.resolve", { cardId: asked.cardId, outcome: "done" })).resolved, false, "not theirs");
  assert.equal((await run(person(), "pendingCards.resolve", { cardId: asked.cardId, outcome: "done" })).resolved, true);
  assert.equal((await run(person(), "pendingCards.list", { shareId: "demo" })).cards.length, 1);
  // a token cannot read or answer the person's cards, and a slate it may not edit gets no card
  await assert.rejects(run(agent, "pendingCards.list", { shareId: "demo" }), { status: 403 });
  const stranger = await w.principalFor(["slates:read", "slates:write"], "other");
  await assert.rejects(run(stranger, "signoffs.request", { shareId: "demo" }), (e) => [403, 404].includes(e.status));
});

test("Ask Slatebox's person calls: delete (owner only), comments, and restoring a version run as the person", async (t) => {
  const { w, person, run } = world(t);
  const deleted = [];
  w.deps.deleteSlate = async (slate) => { deleted.push(slate.shareId); };
  await assert.rejects(run(person("other"), "slates.delete", { shareId: "open" }), { status: 403 });
  const gone = await run(person(), "slates.delete", { shareId: "demo" });
  assert.deepEqual([gone.shareId, gone.deleted], ["demo", true]);
  assert.deepEqual(deleted, ["demo"]);
  await assert.rejects(w.registry.run({ kind: "guest", userId: "g", scopes: [] }, "slates.delete", { shareId: "many" }), { status: 403 });

  const rows = [];
  w.deps.comments = {
    list: async ({ slateId }) => rows.filter((r) => r.slateId === slateId),
    resolve: async ({ slateId, nodeId, resolved }) => { let n = 0; for (const r of rows) if (r.slateId === slateId && r.nodeId === nodeId) { r.resolved = resolved; n++; } return n; },
    get: async ({ commentId }) => rows.find((r) => r._id === commentId) || null,
    remove: async ({ commentId }) => { rows.splice(rows.findIndex((r) => r._id === commentId), 1); },
  };
  rows.push({ _id: "k1", slateId: "slate-3", nodeId: "n1", text: "Mine", createdByUserId: "owner", createdByUserName: "Ada", resolved: false });
  assert.equal((await run(person(), "comments.list", { shareId: "many" })).comments.length, 1);
  assert.equal((await run(person(), "comments.resolve", { shareId: "many", noteId: "n1" })).comments, 1);
  await assert.rejects(run(person("other"), "comments.remove", { shareId: "many", commentId: "k1" }), (e) => [403, 404].includes(e.status));
  const removed = await run(person(), "comments.remove", { shareId: "many", commentId: "k1" });
  assert.deepEqual([removed.commentId, removed.removed], ["k1", true]);

  w.deps.slateVersions = createSlateVersions({
    snapshots: {
      keep: async () => {}, drop: async () => {},
      find: async () => [{ _id: "v1", slateId: "slate-3", userId: "owner", snapshot: JSON.stringify({ options: { name: "Then" }, nodes: [{ options: { id: "old", text: "Then" }, relationships: { associations: [] } }] }), created: new Date("2026-12-03T10:00:00Z") }],
      count: async () => 1,
      findOne: async (q) => (q._id === "v1" || q.slateId === "slate-3" ? { _id: "v1", slateId: "slate-3", userId: "owner", snapshot: JSON.stringify({ options: { name: "Then" }, nodes: [{ options: { id: "old", text: "Then" }, relationships: { associations: [] } }] }), created: new Date("2026-12-03T10:00:00Z") } : null),
    },
    projectRoleOf: async () => null,
    projectCan: () => false,
    saveCore: w.deps.saveCore,
  });
  assert.equal((await run(person(), "versions.list", { shareId: "many" })).versions[0].versionId, "v1");
  const restored = await run(person(), "versions.restore", { shareId: "many", versionId: "v1" });
  assert.equal(restored.ok, true);
  assert.deepEqual(w.slate("many").nodes.map((n) => n.options.id), ["old"]);
});

// Regression (parity wave-1, 2026-12-04): the web's Delete became slates.delete, which named no guest, so a
// visitor's own slate answered "Slate(s) are not deletable". A guest deletes the slates it made; only those.
test("a guest deletes its own slate through slates.delete (and the web batch), never another's", async (t) => {
  const { w, run } = world(t);
  const deleted = [];
  w.deps.deleteSlate = async (slate) => { deleted.push(slate.shareId); };
  const guest = (userId) => principalFromUser({ _id: userId, isAnonymous: true }, API_TOKEN_SCOPES);
  assert.equal(guest("owner").kind, "guest");
  // (not told whether it is there: slate-access.mjs, one answer for a slate they can't open)
  await assert.rejects(run(guest("visitor"), "slates.delete", { shareId: "demo" }), { status: 404 });
  assert.deepEqual(deleted, []);
  const gone = await run(guest("owner"), "slates.delete", { shareId: "demo" });
  assert.deepEqual([gone.shareId, gone.deleted], ["demo", true]);
  // The Slates page and canvas menu path (methods/slates-remove.mjs): one deleted, answered as such.
  const rows = async (ids) => ids.map((id) => ({ _id: id, shareId: id }));
  assert.deepEqual(await removeSlates({ registry: w.registry, slateRows: rows }, guest("owner"), ["demo"]), { deleted: 1 });
  await assert.rejects(removeSlates({ registry: w.registry, slateRows: rows }, guest("visitor"), ["demo"]), { status: 403 });
  assert.deepEqual(deleted, ["demo", "demo"]);
});
