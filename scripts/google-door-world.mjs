// A local server with Slatebox's own OAuth and MCP handlers over the in-memory exec world, for mcp-google.test.mjs and
// oauth-basic-auth.test.mjs: what a client of Google's sees over plain HTTP, sent the way Google's docs say it is sent.
import { createHash, randomBytes } from "node:crypto";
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
import { mountMcp } from "../web/app/server/mcp/endpoint.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { principalFromToken } from "../web/app/server/actions/principal.mjs";
import { createApiTokenService } from "../web/app/server/api-token-core.mjs";
import { GOOGLE_SCOPES, createOAuthCore } from "../web/app/server/oauth/core.mjs";
import { mountOAuth } from "../web/app/server/oauth/routes.mjs";
import { createSuggestionStore } from "../web/app/server/agents/suggestions.mjs";
import { createPrivateSlateOperation } from "../web/app/server/create-slate-api.mjs";
import { makeExecWorld, memoryCollection } from "./exec-test-world.mjs";
import { memoryMeteorCollection } from "./action-test-stores.mjs";
import { memoryMongo } from "./memory-mongo.mjs";

const handlers = { authorizationHandler, tokenHandler, clientRegistrationHandler, revocationHandler, metadataHandler };
const sdk = { Server, StreamableHTTPServerTransport, ...types };
const START = 1_800_000_000_000;

/** Gemini Enterprise's redirect address, and the Gemini app's (…/connected-apps/mcp/oauth, read 2026-12-21). */
export const ENTERPRISE_REDIRECT = "https://vertexaisearch.cloud.google.com/oauth-redirect";
export const GEMINI_REDIRECT = "https://oauth-redirect.googleusercontent.com/r/slatebox-test";

export const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};
/** RFC 6749 §2.3.1: the id and secret form-urlencoded, joined, base64. */
const form = (value) => new URLSearchParams({ v: value }).toString().slice(2);
export const basic = (id, secret) => `Basic ${Buffer.from(`${form(id)}:${form(secret)}`).toString("base64")}`;

/**
 * suggestions: true shows an agent's edits as suggestions, as Slatebox Cloud does; without it they are saved at once, as
 * on a server whose people let the connection edit directly. onWrite hears every save (server/slate-save.js).
 */
export async function googleDoor(t, { google = true, basicAuth = true, rateLimits, suggestions = false, onWrite = null } = {}) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 }, rateLimits, onWrite });
  t.after(() => world.close());
  let clockMs = 0;
  const setWorldClock = world.setClock;
  world.setClock = (ms) => setWorldClock((clockMs = ms));
  let clock = START;
  const now = () => clock;
  const service = createApiTokenService({
    apiTokens: world.tokens, users: world.users,
    slates: { findOneAsync: async ({ shareId }) => world.slate(shareId) },
    slateAccess: { find: () => ({ fetchAsync: async () => [] }) },
    now,
  });
  const app = express();
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  // What server/actions/mount.js wires and the exec world does not: the account, its slates and new ids.
  let made = 0;
  Object.assign(world.deps, {
    loadUser: async (id) => world.users.docs.find((user) => user._id === id) || null,
    listSlates: async ({ userId, scope, q, limit = 25 }) =>
      world.slates.filter((slate) => (scope === "mine" ? slate.userId === userId : slate.userId !== userId) && (!q || slate.options.name.toLowerCase().includes(q.toLowerCase())))
        .slice(0, limit),
    appOrigin: () => origin,
    generateShareId: async () => `made${(made += 1)}`,
    newId: () => randomBytes(8).toString("hex"),
    resolveSlateForUser: async (shareId, userId) => {
      const slate = world.slate(shareId);
      return slate ? { slate, canRead: slate.userId === userId || slate.options.isPublic === true, canEdit: slate.userId === userId } : null;
    },
    publishedPresentation: async () => null,
    teamNoteLook: async () => null,
  });
  // The slate a brief draws, named and saved by the operation the app runs (the exec world only notes the request).
  const createRuns = memoryMongo();
  const drawSlate = createPrivateSlateOperation({
    users: { findOne: async ({ _id }) => world.users.docs.find((user) => user._id === _id && !user.isAnonymous) ?? null },
    slates: { findOne: async ({ _id, userId }) => world.slates.find((slate) => slate._id === _id && slate.userId === userId) ?? null },
    runs: createRuns, saveCore: world.saveCore, withTransaction: (action) => action(undefined),
    generateShareId: world.deps.generateShareId, appOrigin: () => origin, now: () => 2000 + clockMs,
  });
  world.deps.createPrivateSlate = async (request) => {
    world.created.push({ userId: request.token.userId, key: request.key, body: request.body });
    return drawSlate(request);
  };
  // Saved runs, newest first when asked, as slates.undo looks for a caller's own (a Meteor collection in the app).
  const runs = memoryMongo();
  const newestFirst = (sort = {}) => (a, b) => Object.entries(sort).map(([key, dir]) => ((a[key] ?? -Infinity) - (b[key] ?? -Infinity)) * dir).find(Boolean) ?? 0;
  world.deps.operationRuns = {
    findOneAsync: async (selector, options = {}) => (await runs.find(selector).toArray()).sort(newestFirst(options.sort))[0] ?? null,
    insertAsync: (row) => runs.insertOne({ _id: `run-${runs.docs().length}`, ...row }),
    updateAsync: (selector, update) => runs.updateOne(selector, update),
  };
  let direct = false;
  if (suggestions) {
    let suggested = 0;
    world.deps.suggestions = createSuggestionStore({
      collection: memoryCollection(), controls: memoryCollection(), identify: world.presence.identify,
      applyPlan: async () => { throw new Error("keep passes its own save"); },
      findName: async () => "Ada", newId: () => `s${(suggested += 1)}`, now: () => new Date(2000 + clockMs),
    });
    world.deps.agentOptions = { editDirectly: () => direct };
  }
  // The owner's "Edit directly" on a slate, for every connection there is so far.
  const letEditDirectly = async (slateId) => {
    direct = true;
    for (const { _id: tokenId, userId, name, kind, clientId } of world.tokens.docs) {
      const { agentId } = await world.presence.identify({ kind: "agent", userId, tokenId, tokenName: name, tokenKind: kind, clientId }, { _id: slateId });
      await world.deps.suggestions.setMode(slateId, agentId, "direct");
    }
  };
  const stores = { clients: memoryMeteorCollection("client"), requests: memoryMeteorCollection("request"), codes: memoryMeteorCollection("code"), refreshFamily: memoryMeteorCollection("family") };
  const core = createOAuthCore({ ...stores, apiTokens: world.tokens, users: world.users, origin, errors, now, google, basicAuth });
  mountOAuth(app, { express, handlers, core, rateLimit: false, scopes: world.registry.neededScopes() });
  const bearer = (audience) => async (req) => principalFromToken(await service.authenticateApiRequest(req, { audience }));
  const counted = [];
  mountMcp(app, {
    express, sdk, registry: world.registry, manifest: world.exec.manifest, tools: renderExecTool(world.exec.manifest),
    authenticate: bearer(core.urls.resource), appOrigin: origin, version: "1.0", resourceMetadata: core.urls.resourceMetadata,
    usage: { call: async (row) => counted.push(row), first: async () => {}, connection: async () => {}, outcome: async (row) => counted.push({ ended: row.status, tool: row.tool }) },
    directory: { authenticate: bearer([core.urls.directoryResource, core.urls.resource]), resourceMetadata: core.urls.directoryResourceMetadata },
    google: core.google ? { authenticate: bearer([core.urls.googleResource, core.urls.resource]), resourceMetadata: core.urls.googleResourceMetadata, challengeScopes: GOOGLE_SCOPES } : null,
  });
  // Stands in for the app's own page, which Meteor serves for any other address.
  app.use((_req, res) => res.status(404).type("html").send("<!doctype html><p>app</p>"));

  const json = async (response) => ({ status: response.status, headers: response.headers, body: await response.json().catch(() => null) });
  const register = async (metadata = {}) =>
    json(await fetch(`${origin}/oauth/register`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "Gemini Enterprise", redirect_uris: [ENTERPRISE_REDIRECT], ...metadata }),
    }));
  const post = (path) => async (params, headers = {}) =>
    json(await fetch(origin + path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(params) }));
  const token = post("/oauth/token");
  const revoke = post("/oauth/revoke");

  // The person's part: the sign-in link, Allow on the consent page, and back to the client with a code.
  async function signIn(client, { redirect = ENTERPRISE_REDIRECT, scope = "slates:read slates:write", resource = core.urls.googleResource, as = "owner", prove = pkce() } = {}) {
    const started = await fetch(`${origin}/oauth/authorize?${new URLSearchParams({
      response_type: "code", client_id: client.client_id, redirect_uri: redirect, state: "s-1",
      code_challenge: prove.challenge, code_challenge_method: "S256", ...(scope && { scope }), ...(resource && { resource }),
    })}`, { redirect: "manual" });
    const to = new URL(started.headers.get("location"), origin);
    const requestId = to.searchParams.get("request");
    if (!requestId) return { refused: to.searchParams.get("error"), description: to.searchParams.get("error_description") };
    const decided = await core.decide({ requestId, user: world.users.docs.find((doc) => doc._id === as), allow: true, teamId: null });
    return { code: new URL(decided.redirectTo).searchParams.get("code"), verifier: prove.verifier, redirect };
  }
  const exchange = (signed, params = {}, headers = {}) =>
    token({ grant_type: "authorization_code", code: signed.code, code_verifier: signed.verifier, redirect_uri: signed.redirect, ...params }, headers);

  // One JSON-RPC message as Google's servers send it.
  let id = 0;
  const rpc = async (method, params, { bearer: value, path = "/mcp/google", headers = {} } = {}) => {
    id += 1;
    return json(await fetch(origin + path, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "Google", ...(value && { authorization: `Bearer ${value}` }), ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, ...(params && { params }) }),
    }));
  };
  // tools/call, its text read as the JSON it is.
  const call = async (value, name, args, options = {}) => {
    const { status, headers, body } = await rpc("tools/call", { name, arguments: args }, { bearer: value, ...options });
    const text = body?.result?.content?.[0]?.text;
    return { status, headers, error: body?.error, result: body?.result, said: text === undefined ? undefined : JSON.parse(text) };
  };
  // The person's Keep and Discard on the slate.
  const decide = async (shareId, decision, actionId) => (await world.registry.run({ kind: "person", userId: "owner", tokenId: null, tokenName: null, scopes: ["slates:read", "slates:write", "slates:delete"] }, "suggestions.decide", { shareId, decision, actionId })).body;
  return { world, decide, core, stores, origin, register, token, revoke, signIn, exchange, rpc, call, counted, now, letEditDirectly, tick: (seconds) => (clock += seconds * 1000) };
}
