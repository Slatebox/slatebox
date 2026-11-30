// A token holds only what this server can use (agent parity 2, 2026-11-30): the token form in Profile → Developer
// offers, apiTokens.create mints, and an app's sign-in (OAuth) asks for only the scopes some action here checks
// (the registry's neededScopes). A self-hosted server without the enterprise code has no recipes or Live, so it
// offers no recipes:* or live:* permission; Cloud and an enterprise install offer them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as errors from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { API_TOKEN_SCOPES, ENTERPRISE_ONLY_SCOPES } from "../web/app/server/api-token-core.mjs";
import { createOAuthCore } from "../web/app/server/oauth/core.mjs";
import { recipeActions } from "../enterprise/server/recipes/actions.mjs";
import { memoryMeteorCollection } from "./action-test-stores.mjs";

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), "utf8");

function tokenWorld(registryOptions = {}) {
  const minted = [];
  const deps = {
    apiTokens: {
      countActiveApiTokens: async () => 0,
      createApiToken: async (input) => { minted.push(input); return { id: "t" + minted.length, token: "sbx_x_y", prefix: "x", name: input.name || "Slatebox API", scopes: input.scopes, createdAt: 1, lastUsedAt: null, revokedAt: null }; },
      listApiTokens: async () => [],
    },
  };
  const registry = createAppRegistry({ deps, ...registryOptions });
  deps.tokenScopes = () => registry.neededScopes();
  return { registry, minted };
}
const person = { kind: "person", userId: "ana" };

test("a server without the enterprise code offers and mints no recipes or Live token", async () => {
  const { registry, minted } = tokenWorld();
  const listed = (await registry.run(person, "apiTokens.list", {})).body;
  for (const scope of ENTERPRISE_ONLY_SCOPES) assert.equal(listed.scopes.includes(scope), false, scope);
  assert.deepEqual(listed.scopes, API_TOKEN_SCOPES.filter((scope) => !ENTERPRISE_ONLY_SCOPES.includes(scope)), "every other permission is offered");
  await assert.rejects(registry.run(person, "apiTokens.create", { name: "Recipes", scopes: ["slates:read", "recipes:write"] }), (error) => error.status === 400 && error.code === "invalid_request" && error.details.scopes.join() === "recipes:write");
  assert.equal(minted.length, 0, "nothing minted");
  await registry.run(person, "apiTokens.create", { name: "Slates", scopes: ["slates:read", "slates:write"] });
  assert.deepEqual(minted.map((input) => input.scopes), [["slates:read", "slates:write"]]);
  // a token never mints: the action is a signed-in person's
  await assert.rejects(registry.run({ kind: "agent", userId: "ana", tokenId: "t9", scopes: ["slates:read"] }, "apiTokens.create", { scopes: ["slates:read"] }), { status: 403, code: "session_required" });
});

test("a server with the recipes code offers and mints recipes tokens", async () => {
  const { registry, minted } = tokenWorld({ extraActions: recipeActions(() => ({})) });
  const listed = (await registry.run(person, "apiTokens.list", {})).body;
  for (const scope of ["recipes:read", "recipes:write", "recipes:run"]) assert.ok(listed.scopes.includes(scope), scope);
  await registry.run(person, "apiTokens.create", { name: "Recipes", scopes: ["recipes:write"] });
  assert.deepEqual(minted.at(-1).scopes, ["recipes:write"]);
});

test("the token form lists only what the server offers; the Meteor wiring reads the registry", () => {
  const form = app("imports/ui/components/profile/DeveloperAccess.jsx");
  assert.match(form, /tokenPermissions\.filter\(\(\{ scope \}\) => !offered \|\| offered\.includes\(scope\)\)\.map/);
  assert.match(form, /if \(Array\.isArray\(listed\.scopes\)\) setOffered\(listed\.scopes\)/);
  assert.match(app("server/actions/mount.js"), /deps\.tokenScopes = \(\) => registry\.neededScopes\(\)/);
  assert.match(app("server/oauth/meteor.js"), /offeredScopes: \(\) => registry\.neededScopes\(\)/);
});

test("an app's sign-in may ask only for what the server offers", async () => {
  const stores = { clients: memoryMeteorCollection("client"), requests: memoryMeteorCollection("request"), codes: memoryMeteorCollection("code"), refreshFamily: memoryMeteorCollection("family") };
  const origin = "https://slatebox.example";
  const oss = createAppRegistry();
  const core = createOAuthCore({ ...stores, apiTokens: memoryMeteorCollection("tokens"), users: memoryMeteorCollection("users"), origin, errors, offeredScopes: () => oss.neededScopes() });
  const ask = (scopes) => core.provider.authorize({ client_id: "c1" }, { scopes, redirectUri: "http://127.0.0.1:7777/cb", codeChallenge: "x", resource: new URL(core.urls.resource) }, { redirect: () => {} });
  await assert.rejects(ask(["slates:read", "recipes:read"]), (error) => error instanceof errors.InvalidScopeError && /Unknown scope recipes:read/.test(error.message) && !/recipes:read/.test(error.message.split("offers")[1]));
  await assert.rejects(ask(["live:write"]), errors.InvalidScopeError);
  await ask(["slates:read"]);
  assert.equal(stores.requests.docs.length, 1, "an offered scope goes on to the consent page");
});
