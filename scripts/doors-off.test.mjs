// With none of the new settings, a server answers as it did before /mcp/google, HTTP Basic client sign-in, Meta's domain
// check and the Google Cloud and Azure connections existed. The same requests go to every address that work touches, and
// each answer (status, headers, body) is held to scripts/fixtures/doors-off.json, recorded by this file on e158f745b,
// the main it joined (since then the consent page says the team).
// Run three ways: no settings at all, web/app/settings.example.json as it comes, and that file with empty tokens.
//
// What answers differently on purpose, whatever the settings, is listed in ON_PURPOSE with the answer it gives now.
// To record again (only on a main without this work, or when an answer changed on purpose for another reason):
//   node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs scripts/doors-off.test.mjs --record
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import express from "express";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import * as types from "@modelcontextprotocol/sdk/types.js";
import * as errors from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { authorizationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/authorize.js";
import { tokenHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/token.js";
import { clientRegistrationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/register.js";
import { revocationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/revoke.js";
import { metadataHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/metadata.js";
import { renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { principalFromToken } from "../web/app/server/actions/principal.mjs";
import { createSuggestionStore } from "../web/app/server/agents/suggestions.mjs";
import { createApiTokenService } from "../web/app/server/api-token-core.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { mountDomainChallenges } from "../web/app/server/mcp/domain-challenge.mjs";
import { mountMcp } from "../web/app/server/mcp/endpoint.mjs";
import { createOAuthCore } from "../web/app/server/oauth/core.mjs";
import { mountOAuth } from "../web/app/server/oauth/routes.mjs";
import { createVault } from "../enterprise/server/credentials.mjs";
import { signInRoutes } from "../enterprise/server/routes.mjs";
import { createSignIn } from "../enterprise/server/signin.mjs";
import { loadMasterKey } from "../web/app/server/metering/vault.mjs";
import { memoryMeteorCollection } from "./action-test-stores.mjs";
import { makeExecWorld, memoryCollection } from "./exec-test-world.mjs";
import { memoryMongo } from "./memory-mongo.mjs";

const FIXTURE = new URL("./fixtures/doors-off.json", import.meta.url);
const RECORDING = process.argv.includes("--record");
const ORIGIN = "https://slatebox.test";
// How the app reads the new settings (mcp/meteor.js, oauth/meteor.js, enterprise/server/index.js); a main without them reads none.
const part = async (path, name, without) => (await import(path).catch(() => ({})))[name] ?? without;
const googleDoorOn = await part("../web/app/server/mcp/google.mjs", "googleDoorOn", () => false);
const basicClientAuthOn = await part("../web/app/server/oauth/basic-auth.mjs", "basicClientAuthOn", () => false);
const azureOffered = await part("../enterprise/server/infra/cloud-connect.mjs", "azureOffered", () => false);
const GOOGLE_SCOPES = await part("../web/app/server/oauth/core.mjs", "GOOGLE_SCOPES", null);

const EVERYTHING = "account:read slates:read slates:write slates:share slates:delete";
const RETURNS = { "an app": "http://127.0.0.1:7777/callback", "Gemini Enterprise": "https://vertexaisearch.cloud.google.com/oauth-redirect", Gemini: "https://oauth-redirect.googleusercontent.com/r/slatebox" };

// A server with these settings, over in-memory stores and with no clock or chance of its own.
async function serve(settings) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } });
  let clock = 1_800_000_000_000;
  const now = () => clock;
  const service = createApiTokenService({
    apiTokens: world.tokens, users: world.users, now,
    slates: { findOneAsync: async ({ shareId }) => world.slate(shareId) },
    slateAccess: { find: () => ({ fetchAsync: async () => [] }) },
  });
  const runs = memoryMongo();
  const newest = (sort = {}) => (a, b) => Object.entries(sort).map(([key, dir]) => ((a[key] ?? -Infinity) - (b[key] ?? -Infinity)) * dir).find(Boolean) ?? 0;
  world.deps.operationRuns = {
    findOneAsync: async (selector, options = {}) => (await runs.find(selector).toArray()).sort(newest(options.sort))[0] ?? null,
    insertAsync: (row) => runs.insertOne({ _id: `run-${runs.docs().length}`, ...row }),
    updateAsync: (selector, update) => runs.updateOne(selector, update),
  };
  const app = express();
  const stores = { clients: memoryMeteorCollection("client"), requests: memoryMeteorCollection("request"), codes: memoryMeteorCollection("code"), refreshFamily: memoryMeteorCollection("family") };
  const google = googleDoorOn(settings);
  const core = createOAuthCore({ ...stores, apiTokens: world.tokens, users: world.users, origin: ORIGIN, errors, now, google, basicAuth: basicClientAuthOn(settings) });
  mountDomainChallenges(app, { settings: () => settings });
  mountOAuth(app, { express, core, rateLimit: false, scopes: world.registry.neededScopes(), handlers: { authorizationHandler, tokenHandler, clientRegistrationHandler, revocationHandler, metadataHandler } });
  const bearer = (audience) => async (req) => principalFromToken(await service.authenticateApiRequest(req, { audience }));
  mountMcp(app, {
    express, sdk: { Server, StreamableHTTPServerTransport, ...types }, registry: world.registry, manifest: world.exec.manifest, tools: renderExecTool(world.exec.manifest),
    authenticate: bearer(core.urls.resource), appOrigin: ORIGIN, version: "1.0", resourceMetadata: core.urls.resourceMetadata,
    directory: { authenticate: bearer([core.urls.directoryResource, core.urls.resource]), resourceMetadata: core.urls.directoryResourceMetadata },
    google: core.google ? { authenticate: bearer([core.urls.googleResource, core.urls.resource]), resourceMetadata: core.urls.googleResourceMetadata, challengeScopes: GOOGLE_SCOPES } : null,
  });
  // The sign-ins of connected services, whose one return address the clouds use too.
  const rows = new Map();
  const rowStore = { get: async (id) => rows.get(id) ?? null, put: async (row) => void rows.set(row._id, row), insert: async (row) => void rows.set(row._id, row), update: async () => {}, claim: async () => null, takeByState: async () => null, remove: async () => {} };
  const noFetch = async () => { throw new Error("no address is asked"); };
  const master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64") });
  const signIn = createSignIn({ flows: rowStore, clients: rowStore, master, fetch: noFetch, origin: () => ORIGIN, natives: {}, refusals: {}, restarts: {}, now, vault: createVault({ store: rowStore, master, fetch: noFetch, now }) });
  const adminConsent = azureOffered(settings) ? () => ({ status: 200, ok: true, title: "Approved", message: "Approved" }) : null;
  for (const { method, path, handler } of signInRoutes({ signIn: () => signIn, origin: () => ORIGIN, ...(adminConsent && { adminConsent }) })) app[method.toLowerCase()](path, express.json(), handler);
  // Stands in for the app's own page, which Meteor serves for any other address.
  app.use((_req, res) => res.status(200).type("html").send("<!doctype html><p>app</p>"));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return {
    world, core, at: `http://127.0.0.1:${server.address().port}`,
    // From here on, agents' edits wait for a person.
    suggest() {
      world.deps.suggestions = createSuggestionStore({
        collection: memoryCollection(), controls: memoryCollection(), identify: world.presence.identify, findName: async () => "Ada",
        applyPlan: async () => { throw new Error("keep passes its own save"); }, newId: randomUUID, now: () => new Date(now()),
      });
      world.deps.agentOptions = { editDirectly: () => false };
    },
    tick: () => (clock += 1000),
    close: async () => { await new Promise((resolve) => server.close(resolve)); await world.close(); },
  };
}

/** Every answer of a server with these settings, by what was asked. */
async function answers(settings) {
  const door = await serve(settings);
  const seen = {};
  // Ids and secrets differ on every run: each is said as the order it was first seen in, so one that comes back is still
  // known. Counted anew for each part (apart), so an answer added to one part changes no other.
  const names = new Map();
  const apart = () => names.clear();
  const plain = (text) => String(text)
    .replaceAll(door.at, ORIGIN)
    .replace(/\b20\d\d-\d\d-\d\dT[\d:.]+Z/g, "<time>").replace(/"(client_id_issued_at|\w*[mM]s)":\d+(?:\.\d+)?/g, '"$1":"<time>"')
    .replace(/nonce-[^']+'/g, "nonce-*'").replace(/nonce="[^"]+"/g, 'nonce="*"')
    // The edges are those of a whole run of [A-Za-z0-9_-]: a random secret may start or end with - or _, or hold one early,
    // and \b would then cut it in two. A run of lowercase words alone is never an id and is compared as it is.
    .replace(/(?<![\w-])(?![a-z_-]+(?![\w-]))(?:[0-9a-f]{8}-[0-9a-f-]{27}|[A-Za-z]{2,6}_[\w-]{20,}|[\w-]{32,})(?![\w-])/g, (value) => names.get(value) ?? names.set(value, `<${names.size + 1}>`).get(value));
  const short = (text) => (text.length > 700 && !process.env.DOORS_WHOLE ? `sha256 ${createHash("sha256").update(text).digest("hex")}` : text);
  const HEADERS = ["content-type", "www-authenticate", "location", "allow", "cache-control", "content-security-policy", "access-control-allow-origin", "set-cookie"];
  const ask = async (name, path, { form, body, headers = {}, method = form || body ? "POST" : "GET" } = {}) => {
    door.tick();
    const response = await fetch(door.at + path, {
      method, redirect: "manual",
      headers: { ...(form && { "content-type": "application/x-www-form-urlencoded" }), ...(body && { "content-type": "application/json", accept: "application/json, text/event-stream" }), ...headers },
      ...((form || body) && { body: form ? new URLSearchParams(form) : JSON.stringify(body) }),
    });
    const text = await response.text();
    assert.ok(!(name in seen), `asked twice: ${name}`);
    // a long answer's hash is of the whole of it, with the ids that differ said plainly first
    seen[name] = [response.status, Object.fromEntries(HEADERS.filter((key) => response.headers.has(key)).map((key) => [key, plain(response.headers.get(key))])), short(plain(text))];
    let read = null;
    try { read = JSON.parse(text); } catch {}
    return { read, location: response.headers.get("location") };
  };
  try {
    for (const path of ["", "/mcp", "/mcp/apps", "/mcp/google"]) await ask(`GET protected resource metadata ${path || "/"}`, `/.well-known/oauth-protected-resource${path}`);
    for (const path of ["oauth-authorization-server", "oauth-authorization-server/mcp/google", "openid-configuration", "mcp/server-card.json", "openai-apps-challenge", "google-connected-apps", "google-connected-apps/more", "muse-challenge", "muse-challenge/0123456789abcdef", "microsoft-identity-association.json"])
      await ask(`GET /.well-known/${path}`, `/.well-known/${path}`);
    const hello = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } } };
    for (const path of ["/mcp", "/mcp?tools=all", "/mcp/apps", "/mcp/google", "/mcp/google/"]) {
      await ask(`GET ${path}`, path);
      await ask(`GET ${path} in a browser`, path, { headers: { accept: "text/html" } });
      await ask(`POST ${path} signed out`, path, { body: hello });
    }
    // The return address of every connected service, as each could be sent back to it.
    for (const query of ["", "?admin_consent=True&tenant=11111111-1111-4111-8111-111111111111", "?admin_consent=True&error=access_denied&error_description=no", "?code=c0de", "?code=c0de&state=s1", "?error=access_denied&state=s1"])
      await ask(`GET /connectors/oauth/callback${query}`, `/connectors/oauth/callback${query}`);
    await ask("POST /connectors/oauth/start", "/connectors/oauth/start", { body: { flow: "f1" } });
    await ask("GET /connectors/oauth/claim", "/connectors/oauth/claim");
    await ask("POST /connectors/oauth/again", "/connectors/oauth/again", { body: { flow: "f1" } });
    await ask("GET /oauth/mcp-client.json", "/oauth/mcp-client.json");

    // Registering: as Google's products do, and as others do.
    const clients = {};
    apart();
    for (const [who, redirect] of Object.entries(RETURNS)) clients[who] = (await ask(`register: ${who}`, "/oauth/register", { body: { client_name: who, redirect_uris: [redirect] } })).read;
    await ask("register: Gemini, naming openid", "/oauth/register", { body: { client_name: "Gemini", redirect_uris: [RETURNS.Gemini], scope: "openid slates:read" } });
    await ask("register: Gemini Enterprise, asking for Basic", "/oauth/register", { body: { client_name: "Gemini Enterprise", redirect_uris: [RETURNS["Gemini Enterprise"]], token_endpoint_auth_method: "client_secret_basic" } });

    // Signing in: what each is asked to allow, wherever it returns to, whatever it names.
    const verifier = "v".repeat(43);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const authorize = (who, { resource, scope }) => `/oauth/authorize?${new URLSearchParams({ response_type: "code", client_id: clients[who].client_id, redirect_uri: RETURNS[who], state: "s-1", code_challenge: challenge, code_challenge_method: "S256", ...(resource && { resource: ORIGIN + resource }), ...(scope && { scope }) })}`;
    const owner = door.world.users.docs.find(({ _id }) => _id === "owner");
    const allowed = async (name, who, wants) => {
      const { location } = await ask(`authorize: ${name}`, authorize(who, wants));
      const requestId = location && new URL(location, ORIGIN).searchParams.get("request");
      if (!requestId) return null;
      const page = await door.core.describeRequest(requestId, { userId: owner._id });
      const { expiresAt, ...shown } = page;
      assert.ok(expiresAt);
      seen[`consent: ${name}`] = JSON.parse(plain(JSON.stringify(shown)));
      return new URL((await door.core.decide({ requestId, user: owner, allow: true, teamId: owner.orgId ?? null })).redirectTo).searchParams.get("code");
    };
    for (const who of Object.keys(RETURNS))
      for (const resource of [null, "/mcp", "/mcp/apps", "/mcp/google"])
        for (const scope of [null, "slates:read slates:write", EVERYTHING, "openid slates:read", "openid"]) {
          apart();
          await allowed(`${who}, for ${resource ?? "no address"}, asking ${scope === EVERYTHING ? "everything" : scope ?? "nothing"}`, who, { resource, scope });
        }

    // Tokens: the client in the body, in a Basic header, in both; renewed twice; ended.
    for (const [who, client] of Object.entries(clients)) {
      apart();
      const redirect = RETURNS[who];
      const inBody = { client_id: client.client_id, client_secret: client.client_secret };
      const basic = { authorization: `Basic ${Buffer.from(`${client.client_id}:${client.client_secret}`).toString("base64")}` };
      const code = await allowed(`${who}, to use`, who, { scope: "slates:read slates:write slates:share" });
      const swap = { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirect };
      await ask(`token: ${who}, Basic only`, "/oauth/token", { form: swap, headers: basic });
      await ask(`token: ${who}, Basic and body`, "/oauth/token", { form: { ...swap, ...inBody, client_secret: "wrong" }, headers: basic });
      const { read: first } = await ask(`token: ${who}`, "/oauth/token", { form: { ...swap, ...inBody } });
      const renew = (refresh_token, more = {}) => ({ form: { grant_type: "refresh_token", refresh_token, ...inBody, ...more } });
      const { read: second } = await ask(`renew: ${who}`, "/oauth/token", renew(first.refresh_token));
      assert.notEqual(second.refresh_token, first.refresh_token);
      await ask(`renew: ${who}, asking for more`, "/oauth/token", renew(second.refresh_token, { scope: EVERYTHING }));
      const { read: third } = await ask(`renew: ${who}, asking for less`, "/oauth/token", renew(second.refresh_token, { scope: "slates:read" }));
      await ask(`revoke: ${who}, Basic only`, "/oauth/revoke", { form: { token: third.refresh_token }, headers: basic });
      await ask(`revoke: ${who}`, "/oauth/revoke", { form: { token: third.refresh_token, ...inBody } });
      await ask(`renew: ${who}, ended`, "/oauth/token", renew(third.refresh_token));
    }

    // The tools, for a connection that may edit: what is listed, and an edit, one that changes nothing, and undo, where
    // edits are saved at once and where they wait for a person.
    apart();
    const code = await allowed("an app, for its tools", "an app", { scope: "slates:read slates:write" });
    const { read: held } = await ask("token: for its tools", "/oauth/token", { form: { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: RETURNS["an app"], client_id: clients["an app"].client_id, client_secret: clients["an app"].client_secret } });
    const rpc = (name, path, method, params) => ask(name, path, { body: { jsonrpc: "2.0", id: 7, method, ...(params && { params }) }, headers: { authorization: `Bearer ${held.access_token}` } });
    for (const path of ["/mcp", "/mcp?tools=all", "/mcp/apps", "/mcp/google"]) await rpc(`tools/list at ${path}`, path, "tools/list");
    const calls = async (when) => {
      for (const path of ["/mcp", "/mcp/apps"]) {
        const slate = () => door.world.slate("demo");
        const edit = (operations) => ({ name: "edit_slate", arguments: { shareId: "demo", expectedRevision: slate().revision ?? 0, plan: { message: "Edit", operations } } });
        const id = `n${path.length}${when.length}`;
        await rpc(`${when}, ${path}: add a note`, path, "tools/call", edit([{ kind: "add_nodes", count: 1, ids: [id], text: "New", x: 900, y: 900 }]));
        await rpc(`${when}, ${path}: change nothing`, path, "tools/call", edit([{ kind: "update_nodes", target: { ids: ["welcome"] }, changes: { text: slate().nodes.find(({ options }) => options.id === "welcome").options.text } }]));
        await rpc(`${when}, ${path}: change a note`, path, "tools/call", edit([{ kind: "update_nodes", target: { ids: [id] }, changes: { text: "Newer" } }]));
        for (const nth of ["undo", "undo again"]) await rpc(`${when}, ${path}: ${nth}`, path, "tools/call", { name: "undo_my_edit", arguments: { shareId: "demo" } });
      }
    };
    await calls("saved at once");
    door.suggest();
    await calls("as suggestions");
    seen["the slate, after it all"] = short(JSON.stringify(door.world.slate("demo")));
    return seen;
  } finally {
    await door.close();
  }
}

// What answers in another way on purpose, with no setting at all.
const APPS_TAKES = "slates:read slates:write slates:share slates:delete";
const notFound = (name, now) => assert.deepEqual([now[name][0], now[name][1]["content-type"]], [404, "application/json; charset=utf-8"], name);
const ON_PURPOSE = {
  // Google's domain token has an address of its own, which says 404 until there is a token, as openai-apps-challenge does.
  "GET /.well-known/google-connected-apps": notFound,
  "GET /.well-known/google-connected-apps/more": notFound,
  // So does Meta's, whose token is part of the address.
  "GET /.well-known/muse-challenge": notFound,
  "GET /.well-known/muse-challenge/0123456789abcdef": notFound,
  // An app that asks /mcp/apps for more than it takes is given what it takes; it was turned away before.
  ...Object.fromEntries(Object.keys(RETURNS).flatMap((who) => [["everything", APPS_TAKES], ["openid slates:read", "slates:read"]].flatMap(([asking, given]) => [
    [`authorize: ${who}, for /mcp/apps, asking ${asking}`, (name, now, then) => {
      assert.match(then[name][1].location, /error=invalid_scope/, name);
      assert.match(now[name][1].location, /^\/oauth\/consent\?request=/, name);
    }],
    [`consent: ${who}, for /mcp/apps, asking ${asking}`, (name, now, then) => {
      assert.equal(then[name], undefined, name);
      assert.equal(now[name].scopes.join(" "), given, name);
    }],
  ]))),
};

if (RECORDING) {
  const seen = await answers({});
  writeFileSync(FIXTURE, `${JSON.stringify(seen, null, 1)}\n`);
  console.log(`${Object.keys(seen).length} answers recorded`);
} else {
  const then = JSON.parse(readFileSync(FIXTURE, "utf8"));
  const example = JSON.parse(readFileSync(new URL("../web/app/settings.example.json", import.meta.url), "utf8"));
  const blank = structuredClone(example);
  blank.mcp.domainChallenges.google = "   ";
  blank.mcp.domainChallenges.muse = "   ";
  for (const [name, settings] of Object.entries({ "no settings": {}, "the example settings": example, "blank tokens": blank }))
    test(`${name}: every address answers as it did before`, async () => {
      const now = await answers(settings);
      for (const [asked, holds] of Object.entries(ON_PURPOSE)) holds(asked, now, then);
      const rest = (all) => Object.fromEntries(Object.entries(all).filter(([asked]) => !Object.hasOwn(ON_PURPOSE, asked)));
      assert.deepEqual(rest(now), rest(then));
      assert.ok(Object.keys(rest(then)).length > 150, "and there were many");
    });
}
