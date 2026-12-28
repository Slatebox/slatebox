// Automation services that sign in to Slatebox (web/app/server/oauth/integrations.mjs): Zapier (and Make, the same design) as a
// pre-registered confidential OAuth client of Slatebox's own authorization server (core.mjs), off
// until an administrator turns it on. Authorization code with PKCE S256 and its client secret
// (client_secret_post, form-encoded), tokens bound to /api/v1/integrations/zapier and taken there for
// its actions only (never /mcp), a 401 for an expired access token (so the service refreshes on its
// own), and a stable refresh token: refreshes racing all succeed, and only Disconnect ends it.
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes } from "node:crypto";
import express from "express";
import { test } from "node:test";
import * as errors from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { authorizationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/authorize.js";
import { tokenHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/token.js";
import { clientRegistrationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/register.js";
import { revocationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/revoke.js";
import { metadataHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/metadata.js";
import { mountHttp } from "../web/app/server/actions/http.mjs";
import { gatedRegistry } from "../web/app/server/exec/system.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { principalFromToken } from "../web/app/server/actions/principal.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { API_TOKEN_SCOPES, createApiTokenService, hashApiToken } from "../web/app/server/api-token-core.mjs";
import { REFRESH_RACE_MS, createOAuthCore } from "../web/app/server/oauth/core.mjs";
import { mountOAuth } from "../web/app/server/oauth/routes.mjs";
import { apiAudiences } from "../web/app/server/oauth/viewer.mjs";
import {
  AUTOMATION_ACTIONS, AUTOMATION_SCOPES, INTEGRATIONS, OFFERED_INTEGRATIONS, createIntegrationClients, integrationAudiences, integrationOfClientId,
} from "../web/app/server/oauth/integrations.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";
import { memoryMeteorCollection } from "./action-test-stores.mjs";

const handlers = { authorizationHandler, tokenHandler, clientRegistrationHandler, revocationHandler, metadataHandler };
const START = 1_800_000_000_000;
const ZAPIER = INTEGRATIONS.zapier.clientId;
const REDIRECT = "https://zapier.com/dashboard/auth/oauth/return/App123CLIAPI/";
const MAKE = INTEGRATIONS.make.clientId;
const MAKE_REDIRECT = "https://www.make.com/oauth/cb/app";

const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

// The oauthIntegrations documents, in memory.
function memoryRows(seed = []) {
  const docs = new Map(seed.map((doc) => [doc._id, { ...doc }]));
  return {
    docs,
    get: async (id) => (docs.has(id) ? { ...docs.get(id) } : null),
    all: async () => [...docs.values()].map((doc) => ({ ...doc })),
    put: async (id, doc) => { docs.set(id, { ...doc, _id: id }); },
  };
}

async function setup(t, { on = true, available = () => true, integration = "zapier", redirect = REDIRECT } = {}) {
  const clientId = INTEGRATIONS[integration].clientId;
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } });
  t.after(() => world.close());
  world.users.docs.push({ _id: "guest", isAnonymous: true });
  let clock = START;
  const now = () => clock;
  const service = createApiTokenService({
    apiTokens: world.tokens,
    users: world.users,
    slates: { findOneAsync: async ({ shareId }) => world.slate(shareId) },
    slateAccess: { find: () => ({ fetchAsync: async () => [] }) },
    now,
  });
  world.deps.listSlates = async ({ userId }) => world.slates.filter((slate) => slate.userId === userId);
  world.deps.appOrigin = () => "https://slatebox.test";
  world.deps.loadUser = async (userId) => world.users.docs.find((doc) => doc._id === userId) || null;
  const app = express();
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const family = memoryMeteorCollection("family");
  const insertFamily = family.insertAsync.bind(family);
  family.insertAsync = async (doc) => {
    if (doc._id && family.docs.some((d) => d._id === doc._id)) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
    return insertFamily(doc);
  };
  const stores = { clients: memoryMeteorCollection("client"), requests: memoryMeteorCollection("request"), codes: memoryMeteorCollection("code"), refreshFamily: family };
  const rows = memoryRows();
  const audited = [];
  const integrations = createIntegrationClients({ rows, available, now, cacheMs: 0, audit: async (entry) => { audited.push(entry); } });
  let secret = null;
  if (on) {
    const made = await integrations.set({ actor: { userId: "admin", principal: "person" }, integration, redirects: [redirect], rotateSecret: true });
    secret = made.secret;
    await integrations.set({ actor: { userId: "admin", principal: "person" }, integration, enabled: true });
  }
  const core = createOAuthCore({ ...stores, apiTokens: world.tokens, users: world.users, origin, errors, now, integrations });
  mountOAuth(app, { express, handlers, core, rateLimit: false, scopes: world.registry.neededScopes() });
  // /api/v1 as server/actions/mount.js authenticates it: the audiences of the services that are on now.
  const authenticate = async (req) => {
    const audiences = apiAudiences({ origin, viewer: null, integrations: await integrations.enabled() });
    return principalFromToken(await service.authenticateApiRequest(req, { audience: Object.keys(audiences) }), { audiences });
  };
  mountHttp(app, gatedRegistry(world.registry, world.exec.gate), { express, authenticate });
  const mcpPrincipal = async (bearer) =>
    principalFromToken(await service.authenticateApiRequest({ headers: { authorization: `Bearer ${bearer}` } }, { audience: core.urls.resource }));

  const json = async (response) => ({ status: response.status, headers: response.headers, body: await response.json().catch(() => null) });
  const authorize = async (params) => {
    const response = await fetch(`${origin}/oauth/authorize?${new URLSearchParams(params)}`, { redirect: "manual" });
    return { status: response.status, location: response.headers.get("location"), body: response.status === 400 ? await response.json() : null };
  };
  const tokenRequest = async (params) =>
    json(await fetch(`${origin}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams(params) }));
  const requestIdOf = (location) => new URL(location, origin).searchParams.get("request");
  const user = (id) => world.users.docs.find((doc) => doc._id === id);

  // The service's sign-in (Zapier unless told): its authorize URL, the person's consent, then the code exchange with its secret.
  async function signIn({ scope = AUTOMATION_SCOPES.join(" "), as = "owner", clientSecret = secret, withVerifier = true } = {}) {
    const { verifier, challenge } = pkce();
    const started = await authorize({ response_type: "code", client_id: clientId, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: "S256", state: "zap-1", scope });
    if (started.status !== 302 || !requestIdOf(started.location)) return { started };
    const requestId = requestIdOf(started.location);
    const shown = await core.describeRequest(requestId);
    const decided = await core.decide({ requestId, user: user(as), allow: true, teamId: null });
    const back = new URL(decided.redirectTo);
    const tokens = await tokenRequest({
      grant_type: "authorization_code", code: back.searchParams.get("code"), redirect_uri: redirect, client_id: clientId,
      ...(clientSecret !== null && { client_secret: clientSecret }), ...(withVerifier && { code_verifier: verifier }),
    });
    return { started, shown, back, tokens: tokens.body, status: tokens.status };
  }
  const refresh = (refreshToken, extra = {}) => tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId, client_secret: secret, ...extra });
  const api = async (path, bearer, { method = "GET", body } = {}) =>
    json(await fetch(`${origin}/api/v1${path}`, {
      method,
      headers: { ...(bearer && { authorization: `Bearer ${bearer}` }), ...(body !== undefined && { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
  return { world, core, origin, stores, rows, integrations, audited, secret: () => secret, authorize, tokenRequest, signIn, refresh, api, mcpPrincipal, user, tick: (ms) => (clock += ms), now };
}

// ---- the policy ---------------------------------------------------------------------------------

test("Zapier's sign-in may call only its actions, each one the registry has and a token may call", () => {
  const registry = createAppRegistry();
  const enterpriseOnly = new Set(["recipes.mine", "recipes.list", "recipes.runs", "recipes.hooks.add", "recipes.hooks.remove"]);
  for (const id of AUTOMATION_ACTIONS) {
    if (enterpriseOnly.has(id)) continue; // recipes are enterprise/ actions (enterprise/server/recipes/actions.mjs)
    const action = registry.get(id);
    assert.ok(action, id);
    assert.ok(action.principals.includes("agent"), id);
    assert.ok(action.mounts.http, id);
    assert.ok(action.scope === null || AUTOMATION_SCOPES.includes(action.scope), `${id}: ${action.scope}`);
    // An edit plan may remove notes (an agent's plan lands as a suggestion unless the slate lets it
    // edit directly); nothing else it may call removes anything.
    if (id !== "slates.applyOperations") assert.equal(action.destructive, false, `${id} never deletes`);
  }
  for (const scope of AUTOMATION_SCOPES) assert.ok(API_TOKEN_SCOPES.includes(scope), scope);
  for (const never of ["slates.delete", "slates.issueInvite", "slates.updateSettings", "apiTokens.list", "exec.run", "projects.delete", "projects.share"])
    assert.equal(AUTOMATION_ACTIONS.includes(never), false, never);
  assert.deepEqual(OFFERED_INTEGRATIONS, ["zapier", "make"], "n8n's id is kept, not offered yet");
  assert.equal(integrationOfClientId("slatebox-n8n").offered, false);
  assert.equal(integrationOfClientId("slatebox-make"), INTEGRATIONS.make);
  assert.deepEqual(integrationAudiences("https://app.slatebox.com", [INTEGRATIONS.zapier, INTEGRATIONS.make]), {
    "https://app.slatebox.com/api/v1/integrations/zapier": { actions: [...AUTOMATION_ACTIONS], refusal: INTEGRATIONS.zapier.refusal, firstParty: "zapier" },
    "https://app.slatebox.com/api/v1/integrations/make": { actions: [...AUTOMATION_ACTIONS], refusal: INTEGRATIONS.make.refusal, firstParty: "make" },
  });
  // Make signs in as Zapier does: the same confidential client, scopes and actions, its own name and resource.
  const { zapier, make } = INTEGRATIONS;
  for (const key of ["scopes", "defaultScopes", "actions", "confidential", "rotateRefresh", "refreshDays", "offered"]) assert.deepEqual(make[key], zapier[key], key);
  assert.equal(make.clientId, "slatebox-make");
  assert.equal(make.name, "Make");
  assert.equal(make.resourcePath, "/api/v1/integrations/make");
  assert.match(make.refusal, /^This sign-in is for Make\./);
});

// ---- 1. off means unknown -------------------------------------------------------------------------

test("a service that is off, not offered or unknown has no client, and its id is never a registered one", async (t) => {
  const { core, authorize } = await setup(t, { on: false });
  assert.equal(await core.provider.clientsStore.getClient(ZAPIER), undefined);
  assert.equal(await core.provider.clientsStore.getClient("slatebox-n8n"), undefined);
  assert.equal(await core.provider.clientsStore.getClient("slatebox-unknown"), undefined);
  const started = await authorize({ response_type: "code", client_id: ZAPIER, redirect_uri: REDIRECT, code_challenge: pkce().challenge, code_challenge_method: "S256" });
  assert.equal(started.status, 400);
  assert.equal(started.body.error, "invalid_client");
  // Not on Slatebox Cloud (available false): none listed, none on, none to turn on.
  const off = createIntegrationClients({ rows: memoryRows([{ _id: "zapier", enabled: true, redirects: [REDIRECT], secretHash: hashApiToken("s") }]), available: () => false, cacheMs: 0 });
  assert.equal(await off.client(ZAPIER), null);
  assert.deepEqual(await off.enabled(), []);
  assert.deepEqual(await off.list(), { integrations: [] });
  await assert.rejects(off.set({ actor: { userId: "a", principal: "person" }, integration: "zapier", enabled: false }), /no service/);
});

test("turned off after people connected: its tokens stop working on /api/v1 and stop refreshing", async (t) => {
  const { signIn, api, refresh, integrations } = await setup(t);
  const { tokens } = await signIn();
  assert.equal((await api("/me", tokens.access_token)).status, 200);
  await integrations.set({ actor: { userId: "admin", principal: "person" }, integration: "zapier", enabled: false });
  assert.equal((await api("/me", tokens.access_token)).status, 401);
  assert.equal((await refresh(tokens.refresh_token)).body.error, "invalid_client", "the client itself is unknown now");
});

// ---- 2. the client secret -----------------------------------------------------------------------

test("the code exchange needs the client secret: none, or a wrong one, is invalid_client", async (t) => {
  const { signIn } = await setup(t);
  for (const clientSecret of [null, "sbs_wrong", ""]) {
    const { tokens, status } = await signIn({ clientSecret });
    assert.ok([400, 401].includes(status), `${clientSecret}: ${status}`);
    assert.equal(tokens.error, "invalid_client", `${clientSecret}`);
  }
});

// ---- 3. tokens bound to the integration resource ------------------------------------------------

test("the right secret and the PKCE verifier give tokens bound to /api/v1/integrations/zapier", async (t) => {
  const { signIn, world, origin, stores, secret } = await setup(t);
  const { back, tokens, status } = await signIn();
  assert.equal(status, 200, JSON.stringify(tokens));
  assert.equal(back.searchParams.get("state"), "zap-1");
  assert.match(tokens.access_token, /^sbo_/);
  assert.match(tokens.refresh_token, /^sbr_/);
  assert.equal(tokens.expires_in, 3600);
  assert.deepEqual(tokens.scope.split(" "), [...AUTOMATION_SCOPES]);
  assert.equal(stores.clients.docs.length, 0, "nothing was registered");
  const row = world.tokens.docs.find((doc) => doc.tokenHash === hashApiToken(tokens.access_token));
  assert.equal(row.kind, "oauth");
  assert.equal(row.clientId, ZAPIER);
  assert.equal(row.name, "Zapier", "its pointer and Connected apps say Zapier");
  assert.equal(row.resource, `${origin}/api/v1/integrations/zapier`);
  assert.equal(row.refreshExpiresAt - row.createdAt, 90 * 24 * 60 * 60 * 1000, "90 days");
  // Only the secret's hash is kept, never the secret.
  assert.ok(!JSON.stringify(world.tokens.docs).includes(secret()));
  // Without the verifier the code is refused (PKCE is required).
  const noVerifier = await signIn({ withVerifier: false });
  assert.equal(noVerifier.status, 400);
});

// ---- 4. never /mcp ------------------------------------------------------------------------------

test("a Zapier token never opens /mcp, and an MCP token never opens Zapier's actions", async (t) => {
  const { signIn, mcpPrincipal, api, core, world } = await setup(t);
  const { tokens } = await signIn();
  assert.equal(await mcpPrincipal(tokens.access_token), null);
  await world.tokens.insertAsync({ userId: "owner", kind: "oauth", name: "An MCP app", clientId: "c1", prefix: "p", tokenHash: hashApiToken("sbo_mcp_token"), scopes: [...API_TOKEN_SCOPES], resource: core.urls.resource, createdAt: START, expiresAt: START + 3600_000, refreshExpiresAt: START + 86400_000, revokedAt: null });
  assert.equal((await api("/me", "sbo_mcp_token")).status, 401);
  // The resource names the integration's, so asking for /mcp at authorize is refused.
  const { authorize, origin } = await setup(t);
  const started = await authorize({ response_type: "code", client_id: ZAPIER, redirect_uri: REDIRECT, code_challenge: pkce().challenge, code_challenge_method: "S256", resource: `${origin}/mcp` });
  assert.equal(new URL(started.location).searchParams.get("error"), "invalid_target");
});

// ---- 5. its actions only ------------------------------------------------------------------------

test("a Zapier token calls its actions, and everything else is refused with its own words", async (t) => {
  const { signIn, api, world } = await setup(t);
  const { tokens } = await signIn();
  const bearer = tokens.access_token;
  const me = await api("/me", bearer);
  assert.equal(me.status, 200);
  const list = await api("/slates", bearer);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal((await api("/slates/demo", bearer)).status, 200);
  const refused = (result, what) => {
    assert.equal(result.status, 403, `${what}: ${result.status} ${JSON.stringify(result.body)}`);
    assert.equal(result.body.error.code, "token_not_for_this", what);
    assert.equal(result.body.error.message, INTEGRATIONS.zapier.refusal, what);
  };
  refused(await api("/slates/demo", bearer, { method: "DELETE" }), "slates.delete");
  refused(await api("/tokens", bearer), "apiTokens.list");
  refused(await api("/exec", bearer, { method: "POST", body: { intent: "x", code: "1" } }), "exec.run");
  refused(await api("/slates", bearer, { method: "POST", body: { brief: "x" } }), "slates.create");
  assert.ok(world.registry.get("slates.create"), "a real action, refused for this token only");
});

// ---- 6. an expired access token is 401 ----------------------------------------------------------

test("an expired access token answers 401 (never 403), so Zapier refreshes on its own", async (t) => {
  const { signIn, api, tick } = await setup(t);
  const { tokens } = await signIn();
  tick(3601 * 1000);
  const expired = await api("/me", tokens.access_token);
  assert.equal(expired.status, 401);
});

// ---- 7. a stable refresh token ------------------------------------------------------------------

test("refresh keeps the refresh token and slides it; a new access token each hour", async (t) => {
  const { signIn, refresh, api, tick, world } = await setup(t);
  const { tokens } = await signIn();
  tick(3601 * 1000);
  const next = await refresh(tokens.refresh_token);
  assert.equal(next.status, 200, JSON.stringify(next.body));
  assert.equal(next.body.refresh_token, tokens.refresh_token, "the same refresh token");
  assert.notEqual(next.body.access_token, tokens.access_token);
  assert.equal(next.body.expires_in, 3600);
  assert.equal((await api("/me", next.body.access_token)).status, 200);
  const row = world.tokens.docs.find((doc) => doc.clientId === ZAPIER);
  assert.equal(row.refreshExpiresAt, START + 3601 * 1000 + 90 * 24 * 60 * 60 * 1000, "slid 90 days from this refresh");
  // A month later, refreshed again: still alive (it slides), the old refresh token still the one.
  tick(30 * 24 * 60 * 60 * 1000);
  const later = await refresh(tokens.refresh_token);
  assert.equal(later.status, 200);
  assert.equal(later.body.refresh_token, tokens.refresh_token);
  // A refresh may not add a scope the person did not grant; narrowing is fine.
  assert.equal((await refresh(tokens.refresh_token, { scope: "slates:delete" })).body.error, "invalid_scope");
  const narrow = await refresh(tokens.refresh_token, { scope: "slates:read" });
  assert.equal(narrow.status, 200);
  assert.equal(narrow.body.scope, "slates:read");
});

test("refreshes racing with one refresh token all succeed with the same access token, and the connection lives", async (t) => {
  const { signIn, refresh, api, tick, world } = await setup(t);
  const { tokens } = await signIn();
  tick(3601 * 1000);
  const answers = await Promise.all([refresh(tokens.refresh_token), refresh(tokens.refresh_token), refresh(tokens.refresh_token)]);
  for (const answer of answers) {
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.equal(answer.body.refresh_token, tokens.refresh_token);
  }
  assert.equal(new Set(answers.map((a) => a.body.access_token)).size, 1, "one access token for all of them");
  assert.equal((await api("/me", answers[0].body.access_token)).status, 200);
  const row = world.tokens.docs.find((doc) => doc.clientId === ZAPIER);
  assert.equal(row.revokedAt, null, "never treated as reuse");
  // Soon after, again: the same access token, with what is left of its hour.
  tick(10 * 1000);
  const again = await refresh(tokens.refresh_token);
  assert.equal(again.body.access_token, answers[0].body.access_token);
  assert.equal(again.body.expires_in, 3590);
  // Past the race window: a new one, and the one before stops working.
  tick(REFRESH_RACE_MS);
  const fresh = await refresh(tokens.refresh_token);
  assert.notEqual(fresh.body.access_token, answers[0].body.access_token);
  assert.equal((await api("/me", fresh.body.access_token)).status, 200);
  assert.equal((await api("/me", answers[0].body.access_token)).status, 401);
});

test("a leaked refresh token alone never yields an access token: deriving one needs the server's record", async (t) => {
  const { signIn, refresh, tick } = await setup(t);
  const { tokens } = await signIn();
  tick(3601 * 1000);
  const next = (await refresh(tokens.refresh_token)).body;
  // Whoever has only the refresh token tries the derivation for every serial the connection could be at.
  const guesses = [];
  for (let serial = 0; serial < 50; serial += 1) {
    const mac = (label) => createHmac("sha256", tokens.refresh_token).update(`${label}:${serial}`).digest();
    guesses.push(`sbo_${mac("prefix").subarray(0, 4).toString("hex")}_${mac("access").toString("base64url")}`);
  }
  assert.equal(guesses.includes(tokens.access_token), false, "the first access token");
  assert.equal(guesses.includes(next.access_token), false, "a refreshed access token");
});

test("self-registered clients still rotate their refresh tokens, and a reused one still ends the connection", async (t) => {
  const { core, authorize, tokenRequest, user, origin } = await setup(t);
  const registered = await core.provider.clientsStore.registerClient({ client_name: "An agent", redirect_uris: ["http://127.0.0.1:7777/callback"], token_endpoint_auth_method: "none" });
  const { verifier, challenge } = pkce();
  const started = await authorize({ response_type: "code", client_id: registered.client_id, redirect_uri: "http://127.0.0.1:7777/callback", code_challenge: challenge, code_challenge_method: "S256", scope: "slates:read" });
  const decided = await core.decide({ requestId: new URL(started.location, origin).searchParams.get("request"), user: user("owner"), allow: true, teamId: null });
  const code = new URL(decided.redirectTo).searchParams.get("code");
  const first = (await tokenRequest({ grant_type: "authorization_code", client_id: registered.client_id, code, code_verifier: verifier, redirect_uri: "http://127.0.0.1:7777/callback" })).body;
  const next = (await tokenRequest({ grant_type: "refresh_token", client_id: registered.client_id, refresh_token: first.refresh_token })).body;
  assert.notEqual(next.refresh_token, first.refresh_token, "rotated");
  assert.equal((await tokenRequest({ grant_type: "refresh_token", client_id: registered.client_id, refresh_token: first.refresh_token })).body.error, "invalid_grant");
  assert.equal((await tokenRequest({ grant_type: "refresh_token", client_id: registered.client_id, refresh_token: next.refresh_token })).body.error, "invalid_grant", "the whole connection ended");
});

// ---- 8. Disconnect ends it ----------------------------------------------------------------------

test("Zapier shows under Profile › Developer › Connected apps, and Disconnect ends its access and its refresh", async (t) => {
  const { signIn, api, refresh, world } = await setup(t);
  const { tokens } = await signIn();
  const person = { kind: "person", userId: "owner", tokenId: null, tokenName: null, scopes: [...API_TOKEN_SCOPES] };
  const listed = (await world.registry.run(person, "apiTokens.list", {})).body.tokens;
  const row = listed.find((r) => r.kind === "oauth" && r.name === "Zapier");
  assert.ok(row, JSON.stringify(listed));
  for (const hidden of ["tokenHash", "refreshHash", "clientId", "resource"]) assert.equal(hidden in row, false, hidden);
  await world.registry.run(person, "apiTokens.revoke", { tokenId: row._id });
  assert.equal((await api("/me", tokens.access_token)).status, 401);
  assert.equal((await refresh(tokens.refresh_token)).body.error, "invalid_grant");
});

// ---- 9. no registration takes its id --------------------------------------------------------------

test("no registration can take a slatebox- client id", async (t) => {
  const { core } = await setup(t);
  for (const id of [ZAPIER, "slatebox-n8n", "slatebox-anything"])
    await assert.rejects(core.provider.clientsStore.registerClient({ client_id: id, redirect_uris: ["https://evil.example/cb"], token_endpoint_auth_method: "none" }), /taken/, id);
  const client = await core.provider.clientsStore.getClient(ZAPIER);
  assert.deepEqual(client.redirect_uris, [REDIRECT]);
  assert.equal(client.token_endpoint_auth_method, "client_secret_post");
  assert.match(client.client_secret, /^[0-9a-f]{64}$/, "the secret's hash, which routes.mjs compares against");
});

// ---- 10. its scopes only -------------------------------------------------------------------------

test("Zapier may ask for its own scopes only, and back to its own redirect only", async (t) => {
  const { signIn, authorize } = await setup(t);
  for (const scope of ["slates:delete", "slates:share", "ai:admin", "team:export", "slates:read slates:delete"]) {
    const { started } = await signIn({ scope });
    assert.equal(new URL(started.location).searchParams.get("error"), "invalid_scope", scope);
  }
  const elsewhere = await authorize({ response_type: "code", client_id: ZAPIER, redirect_uri: "https://evil.example/cb", code_challenge: pkce().challenge, code_challenge_method: "S256" });
  assert.equal(elsewhere.status, 400);
  assert.equal(elsewhere.location, null);
  // No scope named: its whole list.
  const all = await signIn({ scope: "" });
  assert.deepEqual(all.tokens.scope.split(" "), [...AUTOMATION_SCOPES]);
});

// ---- 11. the consent page -----------------------------------------------------------------------

test("the consent page shows Zapier as verified, going back to zapier.com, with its scopes", async (t) => {
  const { signIn } = await setup(t);
  const { shown } = await signIn();
  assert.deepEqual(shown.client, { name: "Zapier", redirectHost: "zapier.com", verified: true });
  assert.deepEqual(shown.scopes, [...AUTOMATION_SCOPES]);
});

// ---- the store ----------------------------------------------------------------------------------

test("the store: a secret is made once and kept only as its hash; on needs a redirect and a secret; https only", async () => {
  const rows = memoryRows();
  const audited = [];
  const store = createIntegrationClients({ rows, cacheMs: 0, audit: async (entry) => { audited.push(entry); } });
  const actor = { userId: "admin", principal: "person", via: "ddp" };
  await assert.rejects(store.set({ actor, integration: "zapier", enabled: true }), /redirect address/);
  await store.set({ actor, integration: "zapier", redirects: [REDIRECT] });
  await assert.rejects(store.set({ actor, integration: "zapier", enabled: true }), /client secret/);
  const made = await store.set({ actor, integration: "zapier", rotateSecret: true });
  assert.match(made.secret, /^sbs_[A-Za-z0-9_-]{43}$/);
  const stored = rows.docs.get("zapier");
  assert.equal(stored.secretHash, hashApiToken(made.secret));
  assert.ok(!JSON.stringify([...rows.docs.values()]).includes(made.secret), "the secret itself is never stored");
  assert.ok(!JSON.stringify(audited).includes(made.secret), "nor audited");
  assert.ok(!JSON.stringify(audited).includes(stored.secretHash), "nor its hash");
  assert.equal(made.integration.hasSecret, true);
  assert.match(made.integration.secretFingerprint, /^sha256:[0-9a-f]{8}…/);
  assert.equal("secretHash" in made.integration, false);
  const listed = await store.list();
  assert.deepEqual(listed.integrations.map((row) => [row.integration, row.enabled]), [["zapier", false], ["make", false]], "every offered service, Make off until it is set up");
  assert.equal(JSON.stringify(listed).includes(stored.secretHash), false);
  assert.equal("secret" in (await store.set({ actor, integration: "zapier", enabled: true })), false, "shown once: only when made");
  assert.equal((await store.client(ZAPIER)).secretHash, stored.secretHash);
  // A new secret: the old one's hash is gone at once.
  const again = await store.set({ actor, integration: "zapier", rotateSecret: true });
  assert.notEqual(again.secret, made.secret);
  assert.equal((await store.client(ZAPIER)).secretHash, hashApiToken(again.secret));
  for (const bad of ["http://zapier.com/cb", "https://zapier.com/cb#x", "zapier://cb", "javascript:alert(1)", ""])
    await assert.rejects(store.set({ actor, integration: "zapier", redirects: [bad] }), /not allowed|Enter the redirect/, bad);
  await assert.rejects(store.set({ actor, integration: "zapier", redirects: Array.from({ length: 11 }, (_, k) => `https://zapier.com/${k}`) }), /up to 10/);
  await assert.rejects(store.set({ actor, integration: "n8n", enabled: true }), /no service/, "not offered yet");
  await assert.rejects(store.set({ actor, integration: "zapier" }), /Turn the service on/);
  assert.ok(audited.every((entry) => entry.action === "oauthIntegrations.set" && entry.target.id === "zapier"));
});

// ---- Make ----------------------------------------------------------------------------------------

test("Make signs in as slatebox-make: verified consent back to make.com, tokens bound to /api/v1/integrations/make, its actions only", async (t) => {
  const { signIn, api, world, origin, refresh } = await setup(t, { integration: "make", redirect: MAKE_REDIRECT });
  const { shown, tokens, status } = await signIn();
  assert.equal(status, 200, JSON.stringify(tokens));
  assert.deepEqual(shown.client, { name: "Make", redirectHost: "www.make.com", verified: true });
  assert.deepEqual(tokens.scope.split(" "), [...AUTOMATION_SCOPES]);
  const row = world.tokens.docs.find((doc) => doc.tokenHash === hashApiToken(tokens.access_token));
  assert.equal(row.clientId, MAKE);
  assert.equal(row.name, "Make", "Connected apps say Make");
  assert.equal(row.resource, `${origin}/api/v1/integrations/make`);
  assert.equal((await api("/me", tokens.access_token)).status, 200);
  assert.equal((await api("/slates", tokens.access_token)).status, 200);
  const refused = await api("/tokens", tokens.access_token);
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error.code, "token_not_for_this");
  assert.equal(refused.body.error.message, INTEGRATIONS.make.refusal);
  // A stable refresh token, as Zapier's.
  const again = await refresh(tokens.refresh_token);
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(again.body.refresh_token, tokens.refresh_token);
});

test("Make and Zapier are separate: one on does not turn the other on, and neither takes the other's redirect", async (t) => {
  const { core, authorize } = await setup(t, { integration: "make", redirect: MAKE_REDIRECT });
  assert.equal(await core.provider.clientsStore.getClient(ZAPIER), undefined, "Zapier stays off");
  const wrong = await authorize({ response_type: "code", client_id: MAKE, redirect_uri: REDIRECT, code_challenge: pkce().challenge, code_challenge_method: "S256" });
  assert.equal(wrong.status, 400, "Zapier's redirect is not Make's");
});
