// Admin › AI control › Apps that sign in to Slatebox (web/app/server/actions/oauth-integrations.mjs):
// oauthIntegrations.get and oauthIntegrations.set, for a person who administers this server only,
// never a token; a new client secret is answered once and only its hash is kept; redirects are
// https without a fragment; every change and every refused try lands in the AI control audit trail.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { API_TOKEN_SCOPES, hashApiToken } from "../web/app/server/api-token-core.mjs";
import { createIntegrationClients } from "../web/app/server/oauth/integrations.mjs";

const REDIRECT = "https://zapier.com/dashboard/auth/oauth/return/App123CLIAPI/";

function world() {
  const docs = new Map();
  const rows = {
    get: async (id) => (docs.has(id) ? { ...docs.get(id) } : null),
    all: async () => [...docs.values()].map((doc) => ({ ...doc })),
    put: async (id, doc) => { docs.set(id, { ...doc, _id: id }); },
  };
  const recorded = [];
  const refused = [];
  const store = createIntegrationClients({ rows, cacheMs: 0, audit: async (entry) => { recorded.push(entry); } });
  const deps = {
    oauthIntegrations: store,
    aiControlAdmin: async (userId) => userId === "admin",
    aiControlStore: { refused: async (entry) => { refused.push(entry); } },
  };
  const registry = createAppRegistry({ deps });
  const person = (userId) => ({ kind: "person", userId, tokenId: null, tokenName: null, scopes: [...API_TOKEN_SCOPES] });
  const token = (userId) => ({ kind: "agent", userId, tokenId: "t1", tokenName: "cli", scopes: [...API_TOKEN_SCOPES] });
  return { docs, recorded, refused, registry, person, token };
}

test("only a person who administers this server reads or changes them; a token never does", async () => {
  const w = world();
  await assert.rejects(w.registry.run(w.person("someone"), "oauthIntegrations.get", {}), (error) => error.status === 403);
  await assert.rejects(w.registry.run(w.person("someone"), "oauthIntegrations.set", { integration: "zapier", redirects: [REDIRECT] }), (error) => error.status === 403);
  assert.equal(w.refused.length, 1, "the refused change is in the audit trail");
  for (const id of ["oauthIntegrations.get", "oauthIntegrations.set"])
    await assert.rejects(w.registry.run(w.token("admin"), id, { ...(id.endsWith("set") && { integration: "zapier", rotateSecret: true }) }), (error) => error.status === 403, id);
  for (const id of ["oauthIntegrations.get", "oauthIntegrations.set"]) {
    const action = w.registry.get(id);
    assert.deepEqual(action.principals, ["person"], id);
    assert.ok(!action.mounts.http, `${id}: no HTTP route`);
  }
  assert.equal(w.docs.size, 0, "nothing changed");
  const listed = await w.registry.run(w.person("admin"), "oauthIntegrations.get", {});
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.integrations.map((row) => [row.integration, row.clientId, row.enabled, row.hasSecret]), [["zapier", "slatebox-zapier", false, false], ["make", "slatebox-make", false, false]]);
});

test("a new secret is answered once, only its hash is kept, and it never comes back", async () => {
  const w = world();
  const admin = w.person("admin");
  const made = await w.registry.run(admin, "oauthIntegrations.set", { integration: "zapier", redirects: [REDIRECT], rotateSecret: true });
  const { secret } = made.body;
  assert.match(secret, /^sbs_/);
  assert.equal(w.docs.get("zapier").secretHash, hashApiToken(secret));
  assert.ok(!JSON.stringify([...w.docs.values()]).includes(secret), "never stored");
  assert.ok(!JSON.stringify(w.recorded).includes(secret), "never audited");
  const on = await w.registry.run(admin, "oauthIntegrations.set", { integration: "zapier", enabled: true });
  assert.equal(on.body.secret, undefined);
  assert.equal(on.body.integration.enabled, true);
  const listed = await w.registry.run(admin, "oauthIntegrations.get", {});
  const text = JSON.stringify(listed.body);
  assert.ok(!text.includes(secret) && !text.includes(w.docs.get("zapier").secretHash), "only the fingerprint");
  assert.match(listed.body.integrations[0].secretFingerprint, /^sha256:/);
  assert.deepEqual(listed.body.integrations[0].redirects, [REDIRECT]);
  assert.ok(w.recorded.length >= 2 && w.recorded.every((entry) => entry.action === "oauthIntegrations.set" && entry.actor.principal === "person"));
});

test("redirects must be https with no fragment; an unknown or not yet offered service is refused", async () => {
  const w = world();
  const admin = w.person("admin");
  for (const bad of ["http://zapier.com/cb", "https://zapier.com/cb#frag", "zapier://cb", "javascript:alert(1)"]) {
    await assert.rejects(w.registry.run(admin, "oauthIntegrations.set", { integration: "zapier", redirects: [bad] }), (error) => error.status === 400 && /not allowed/.test(error.message), bad);
  }
  await assert.rejects(w.registry.run(admin, "oauthIntegrations.set", { integration: "n8n", enabled: true }), (error) => error.status === 400, "n8n is not offered: the schema refuses it");
  await assert.rejects(w.registry.run(admin, "oauthIntegrations.set", { integration: "zapier", enabled: true }), (error) => error.status === 400 && /redirect/.test(error.message));
  assert.equal(w.docs.size, 0);
});
