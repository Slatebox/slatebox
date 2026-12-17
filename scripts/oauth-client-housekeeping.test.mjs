// Registered OAuth clients nobody uses (web/app/server/oauth/client-housekeeping.mjs) and Admin › AI control ›
// Registered agent apps (web/app/server/actions/oauth-clients.mjs): a client with no live connection and no sign-in in
// progress is removed `days` after its last use (30 by default, settings.oauth.unusedClientDays); a client with a live
// connection is never removed by any path; only a person who administers this server lists or removes them, never a
// token, and every removal and every refused try is in the AI control audit trail.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { API_TOKEN_SCOPES } from "../web/app/server/api-token-core.mjs";
import { UNUSED_CLIENT_DAYS, createClientHousekeeping, unusedClientDays } from "../web/app/server/oauth/client-housekeeping.mjs";
import { memoryMeteorCollection } from "./action-test-stores.mjs";
import { COLLECTIONS, createControlStore } from "../web/app/server/ai-control/store.mjs";
import { DEFAULT_REMOVE_REASON } from "../web/app/server/actions/oauth-clients.mjs";

const DAY = 24 * 60 * 60 * 1000;
const START = 1_800_000_000_000;

function world({ days = UNUSED_CLIENT_DAYS } = {}) {
  let clock = START;
  const now = () => clock;
  const clients = memoryMeteorCollection("client");
  const apiTokens = memoryMeteorCollection("token");
  const requests = memoryMeteorCollection("request");
  const codes = memoryMeteorCollection("code");
  const housekeeping = createClientHousekeeping({ clients, apiTokens, requests, codes, days, now, reserved: (id) => id.startsWith("slatebox-") });
  const client = (id, { ageDays = 0, name = "r31 walk agent" } = {}) =>
    clients.docs.push({ _id: id, client_name: name, redirect_uris: ["http://127.0.0.1:7777/callback"], token_endpoint_auth_method: "none", createdAt: clock - ageDays * DAY, registrationTokenHash: `hash-${id}`, secretHash: `secret-${id}` });
  // a connection of the client's: live unless revoked or its refresh token has lapsed
  const token = (clientId, { madeDaysAgo = 0, revokedDaysAgo = null, refreshEndsInDays = 30 } = {}) =>
    apiTokens.docs.push({ _id: `t-${apiTokens.docs.length + 1}`, kind: "oauth", clientId, userId: "u1", createdAt: clock - madeDaysAgo * DAY, revokedAt: revokedDaysAgo === null ? null : clock - revokedDaysAgo * DAY, refreshExpiresAt: clock + refreshEndsInDays * DAY });
  const ids = () => clients.docs.map((doc) => doc._id).sort();
  // every removal tried, by id: a client in use is never even taken out and put back
  const tried = [];
  const removeAsync = clients.removeAsync.bind(clients);
  clients.removeAsync = async (selector) => {
    tried.push(selector._id);
    return removeAsync(selector);
  };
  return { tried, clients, apiTokens, requests, codes, housekeeping, client, token, ids, tick: (d) => (clock += d * DAY), now };
}

test("settings.oauth.unusedClientDays: a whole number of days from 1 to 3650, otherwise 30", () => {
  assert.equal(UNUSED_CLIENT_DAYS, 30);
  assert.equal(unusedClientDays({}), 30);
  assert.equal(unusedClientDays(undefined), 30);
  assert.equal(unusedClientDays({ oauth: { unusedClientDays: 7 } }), 7);
  for (const bad of [0, -1, 1.5, "7", null, 4000]) assert.equal(unusedClientDays({ oauth: { unusedClientDays: bad } }), 30, String(bad));
});

test("a client that never got a token is removed 30 days after it registered, not before", async () => {
  const w = world();
  w.client("never-31", { ageDays: 31 });
  w.client("never-30", { ageDays: 30 });
  w.client("never-29", { ageDays: 29 });
  const { removed } = await w.housekeeping.sweep();
  assert.deepEqual(removed.sort(), ["never-30", "never-31"]);
  assert.deepEqual(w.ids(), ["never-29"]);
  w.tick(1);
  assert.deepEqual((await w.housekeeping.sweep()).removed, ["never-29"]);
  assert.deepEqual(w.ids(), []);
});

test("a client whose connections are all revoked or lapsed is removed 30 days after the last one ended", async () => {
  const w = world();
  w.client("revoked-long-ago", { ageDays: 200 });
  w.token("revoked-long-ago", { madeDaysAgo: 100, revokedDaysAgo: 40 });
  w.client("lapsed-long-ago", { ageDays: 200 });
  w.token("lapsed-long-ago", { madeDaysAgo: 100, refreshEndsInDays: -31 });
  w.client("revoked-lately", { ageDays: 200 });
  w.token("revoked-lately", { madeDaysAgo: 100, revokedDaysAgo: 40 });
  w.token("revoked-lately", { madeDaysAgo: 20, revokedDaysAgo: 5 });
  w.client("lapsed-lately", { ageDays: 200 });
  w.token("lapsed-lately", { madeDaysAgo: 60, refreshEndsInDays: -10 });
  assert.deepEqual((await w.housekeeping.sweep()).removed.sort(), ["lapsed-long-ago", "revoked-long-ago"]);
  assert.deepEqual(w.ids(), ["lapsed-lately", "revoked-lately"]);
  assert.equal(w.apiTokens.docs.length, 5, "the connection history stays");
  w.tick(25);
  assert.deepEqual((await w.housekeeping.sweep()).removed.sort(), ["lapsed-lately", "revoked-lately"]);
});

test("a client with a live connection is never removed, however old, by the sweep or by remove", async () => {
  const w = world();
  w.client("active", { ageDays: 900 });
  w.token("active", { madeDaysAgo: 800, revokedDaysAgo: 700 });
  w.token("active", { madeDaysAgo: 400, refreshEndsInDays: 10 });
  w.client("idle", { ageDays: 900 });
  for (let i = 0; i < 3; i += 1) {
    await w.housekeeping.sweep();
    w.tick(0.5);
  }
  assert.deepEqual(w.ids(), ["active"]);
  await assert.rejects(w.housekeeping.remove("active"), (error) => error.status === 409 && error.code === "in_use");
  assert.deepEqual(w.ids(), ["active"]);
  assert.deepEqual(w.tried, ["idle"], "the active client was never taken out, not even for a moment");
  // once its last connection lapses, it is unused again, and goes 30 days later
  w.tick(9);
  assert.deepEqual((await w.housekeeping.sweep()).removed, []);
  w.tick(30);
  assert.deepEqual((await w.housekeeping.sweep()).removed, ["active"]);
});

test("a client signing in right now (a request waiting for the person, or a code not yet exchanged) is kept", async () => {
  const w = world();
  w.client("asking", { ageDays: 90 });
  w.requests.docs.push({ _id: "r1", clientId: "asking", decidedAt: null, expiresAt: w.now() + 5 * 60 * 1000 });
  w.client("exchanging", { ageDays: 90 });
  w.codes.docs.push({ _id: "c1", clientId: "exchanging", usedAt: null, expiresAt: w.now() + 60 * 1000 });
  w.client("stale-request", { ageDays: 90 });
  w.requests.docs.push({ _id: "r2", clientId: "stale-request", decidedAt: null, expiresAt: w.now() - 1 });
  assert.deepEqual((await w.housekeeping.sweep()).removed, ["stale-request"]);
  await assert.rejects(w.housekeeping.remove("asking"), (error) => error.status === 409);
  await assert.rejects(w.housekeeping.remove("exchanging"), (error) => error.status === 409);
  assert.deepEqual(w.ids(), ["asking", "exchanging"]);
  assert.deepEqual(w.tried, ["stale-request"], "a client signing in is never taken out, not even for a moment");
});

test("a connection made while a client is being removed puts the client back", async () => {
  const w = world();
  w.client("racing", { ageDays: 60 });
  const removeAsync = w.clients.removeAsync.bind(w.clients);
  w.clients.removeAsync = async (selector) => {
    const removed = await removeAsync(selector);
    w.token("racing"); // the exchange lands between the check and the removal
    return removed;
  };
  assert.deepEqual((await w.housekeeping.sweep()).removed, []);
  assert.deepEqual(w.ids(), ["racing"]);
  const back = w.clients.docs[0];
  assert.equal(back.registrationTokenHash, "hash-racing", "put back whole");
  assert.equal(back.secretHash, "secret-racing");
});

test("the number of days is configurable, and Slatebox's own reserved ids are never touched", async () => {
  const w = world({ days: 7 });
  w.client("week-old", { ageDays: 7 });
  w.client("six-days", { ageDays: 6 });
  w.client("slatebox-viewer", { ageDays: 400 });
  assert.deepEqual((await w.housekeeping.sweep()).removed, ["week-old"]);
  assert.deepEqual(w.ids(), ["six-days", "slatebox-viewer"]);
  await assert.rejects(w.housekeeping.remove("slatebox-viewer"), (error) => error.status === 404);
  assert.equal(w.housekeeping.days, 7);
});

test("the list says each client's use and when it would go, and never a secret or a hash", async () => {
  const w = world();
  w.client("unused", { ageDays: 3, name: "r31 walk agent" });
  w.client("in-use", { ageDays: 50, name: "Claude" });
  w.token("in-use", { madeDaysAgo: 1 });
  const { days, clients } = await w.housekeeping.list();
  assert.equal(days, 30);
  const byId = Object.fromEntries(clients.map((row) => [row.clientId, row]));
  assert.equal(byId.unused.canRemove, true);
  assert.equal(byId.unused.liveConnections, 0);
  assert.equal(byId.unused.removableAt, w.now() - 3 * DAY + 30 * DAY);
  assert.equal(byId["in-use"].canRemove, false);
  assert.equal(byId["in-use"].liveConnections, 1);
  assert.equal(byId["in-use"].removableAt, null);
  const text = JSON.stringify(clients);
  assert.ok(!/hash-|secret-/.test(text), "no secret or hash in the list");
});

// ---- the admin actions ------------------------------------------------------------------------

function admin() {
  const w = world();
  const recorded = [];
  const refused = [];
  const deps = {
    oauthClients: w.housekeeping,
    aiControlAdmin: async (userId) => userId === "admin",
    aiControlStore: { refused: async (entry) => { refused.push(entry); }, record: async (entry) => { recorded.push(entry); } },
  };
  const registry = createAppRegistry({ deps });
  const person = (userId) => ({ kind: "person", userId, tokenId: null, tokenName: null, scopes: [...API_TOKEN_SCOPES] });
  const agent = (userId) => ({ kind: "agent", userId, tokenId: "t1", tokenName: "cli", scopes: [...API_TOKEN_SCOPES] });
  return { ...w, recorded, refused, registry, person, agent };
}

test("only a person who administers this server lists or removes registered apps; a token never does, even an administrator's", async () => {
  const w = admin();
  w.client("walk-1", { ageDays: 2 });
  await assert.rejects(w.registry.run(w.person("someone"), "oauthClients.list", {}), (error) => error.status === 403);
  await assert.rejects(w.registry.run(w.person("someone"), "oauthClients.remove", { clientId: "walk-1" }), (error) => error.status === 403);
  assert.equal(w.refused.length, 1, "the refused removal is in the audit trail");
  assert.equal(w.refused[0].action, "oauthClients.remove");
  assert.equal(w.refused[0].target.id, "walk-1");
  for (const id of ["oauthClients.list", "oauthClients.remove"]) {
    await assert.rejects(w.registry.run(w.agent("admin"), id, id.endsWith("remove") ? { clientId: "walk-1" } : {}), (error) => error.status === 403, id);
    const action = w.registry.get(id);
    assert.deepEqual(action.principals, ["person"], id);
    assert.ok(!action.mounts.http, `${id}: no HTTP route`);
  }
  assert.deepEqual(w.ids(), ["walk-1"], "nothing removed");
  assert.equal(w.recorded.length, 0);
  const listed = await w.registry.run(w.person("admin"), "oauthClients.list", {});
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.clients.map((row) => row.clientId), ["walk-1"]);
});

test("an administrator removes an unused app, and the removal is audited with who and what", async () => {
  const w = admin();
  w.client("walk-1", { ageDays: 2 });
  const answer = await w.registry.run(w.person("admin"), "oauthClients.remove", { clientId: "walk-1" });
  assert.equal(answer.status, 200);
  assert.equal(answer.body.removed.clientId, "walk-1");
  assert.deepEqual(w.ids(), []);
  assert.equal(w.recorded.length, 1);
  const [entry] = w.recorded;
  assert.equal(entry.action, "oauthClients.remove");
  assert.deepEqual(entry.target, { kind: "oauth-client", id: "walk-1" });
  assert.equal(entry.actor.userId, "admin");
  assert.equal(entry.actor.principal, "person");
  assert.equal(entry.before.name, "r31 walk agent");
  assert.ok(!JSON.stringify(entry).includes("hash-walk-1"), "no hash in the audit trail");
});

test("an administrator cannot remove an app with a live connection; the try is audited and the app stays", async () => {
  const w = admin();
  w.client("claude", { ageDays: 300, name: "Claude" });
  w.token("claude", { madeDaysAgo: 3 });
  await assert.rejects(w.registry.run(w.person("admin"), "oauthClients.remove", { clientId: "claude" }), (error) => error.status === 409);
  assert.deepEqual(w.ids(), ["claude"]);
  assert.equal(w.recorded.length, 0);
  assert.equal(w.refused.length, 1);
  assert.equal(w.refused[0].target.id, "claude");
  await assert.rejects(w.registry.run(w.person("admin"), "oauthClients.remove", { clientId: "no-such-app" }), (error) => error.status === 404);
});

test("clients in use never hold the sweep at its first batch: the walk goes on by client id, run after run", async () => {
  const w = world();
  for (const id of ["a-live", "b-live", "c-live"]) {
    w.client(id, { ageDays: 300 });
    w.token(id, { madeDaysAgo: 1 });
  }
  w.client("d-unused", { ageDays: 300 });
  w.client("e-unused", { ageDays: 300 });
  // one page of 2 a run: the first run sees only clients in use, the next ones go on from there
  const first = await w.housekeeping.sweep({ limit: 2 });
  assert.deepEqual(first.removed, []);
  assert.equal(first.next, "b-live");
  const second = await w.housekeeping.sweep({ limit: 2, after: first.next });
  assert.deepEqual(second.removed, ["d-unused"]);
  const third = await w.housekeeping.sweep({ limit: 2, after: second.next });
  assert.deepEqual(third.removed, ["e-unused"]);
  assert.equal(third.next, null, "the walk got to the end: the next run starts over");
  // several pages in one run reach the end too
  w.client("f-unused", { ageDays: 300 });
  assert.deepEqual(await w.housekeeping.sweep({ limit: 2, pages: 5 }), { removed: ["f-unused"], next: null });
  assert.deepEqual(w.ids(), ["a-live", "b-live", "c-live"]);
});

// r33 TEST walk 2026-12-17: Admin › Registered agent apps › Remove answered internal_error after removing the app: AI
// control's audit store refuses a removal without a reason ("Say why: this change needs a reason."), and the action sent
// none. Here the real store keeps the record.
function storeCollection() {
  const docs = new Map();
  return {
    docs,
    async findOne(query) { const doc = docs.get(query._id); return doc ? structuredClone(doc) : null; },
    async replaceOne(query, doc) { docs.set(query._id, structuredClone(doc)); return { matchedCount: 1 }; },
    async deleteOne(query) { return { deletedCount: docs.delete(query._id) ? 1 : 0 }; },
    async insertOne(doc) { docs.set(doc._id, structuredClone(doc)); return { insertedId: doc._id }; },
    async findOneAndUpdate(query, update, options = {}) {
      let doc = docs.get(query._id);
      if (!doc) {
        if (!options.upsert) return null;
        doc = { _id: query._id, ...(update.$setOnInsert || {}) };
      }
      for (const [key, by] of Object.entries(update.$inc || {})) doc[key] = (doc[key] || 0) + by;
      Object.assign(doc, update.$set || {});
      docs.set(query._id, doc);
      return structuredClone(doc);
    },
  };
}

test("a removal is kept in the real AI control audit trail, with the person's reason or the default one", async () => {
  const w = admin();
  const collections = Object.fromEntries(Object.keys(COLLECTIONS).map((key) => [key, storeCollection()]));
  let n = 0;
  const store = createControlStore({ collections, newId: () => `row${++n}` });
  const registry = createAppRegistry({ deps: { oauthClients: w.housekeeping, aiControlAdmin: async (userId) => userId === "admin", aiControlStore: store } });
  w.client("walk-1", { ageDays: 2 });
  w.client("walk-2", { ageDays: 2 });
  const first = await registry.run(w.person("admin"), "oauthClients.remove", { clientId: "walk-1" });
  assert.equal(first.status, 200);
  const second = await registry.run(w.person("admin"), "oauthClients.remove", { clientId: "walk-2", reason: "  a test walk left it  " });
  assert.equal(second.status, 200);
  assert.deepEqual(w.ids(), []);
  const audit = [...collections.audit.docs.values()].filter((row) => row.action === "oauthClients.remove");
  assert.deepEqual(audit.map((row) => [row.target?.id, row.reason]), [["walk-1", DEFAULT_REMOVE_REASON], ["walk-2", "a test walk left it"]]);
});
