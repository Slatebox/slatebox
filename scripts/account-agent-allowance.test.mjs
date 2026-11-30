// The free agent allowance on the account (agent parity 2, 2026-11-30): what is left today and when it starts again,
// on GET /api/v1/me (account.get, get_account) as ai.agentAllowance, from the meter's own count (metering/meteor.js
// agentAllowanceFor, the same as meter.agentAllowance and Profile → Credits). An agent tells its person what is left
// without a person opening the app. Null with no meter (a self-hosted server) or for anyone with the included amount.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createAccounts } from "../web/app/server/instance/account-summary.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), "utf8");
const NOW = Date.UTC(2026, 10, 30, 21, 15);
const users = { ana: { _id: "ana", emails: [{ address: "ana@example.com", verified: true }], profile: { firstName: "Ana" } }, gus: { _id: "gus", isAnonymous: true } };
const today = { ana: { tier: "member", perDay: 15, left: 9, low: false, words: "You have 9 free agent requests left today." } };

function world({ metered = true, allowance = today } = {}) {
  const asked = [];
  const accounts = createAccounts({
    settings: { public: { env: metered ? "cloud" : "selfhost" } },
    origin: "https://app.slatebox.example",
    findUser: async (id) => users[id] ?? null,
    findOrganization: async () => null,
    listClaims: async () => [],
    canGenerate: async () => true,
    agentAllowance: async (user) => { asked.push(user._id); return allowance[user._id] ?? null; },
    meterOn: () => metered,
    now: () => NOW,
  });
  return { registry: createAppRegistry({ deps: { accounts } }), asked };
}
const agent = (scopes = ["slates:read"]) => ({ kind: "agent", userId: "ana", tokenId: "t1", tokenName: "Agent", scopes });

test("account.get gives an agent its person's free agent requests left today, and when they start again (UTC midnight)", async () => {
  const w = world();
  const { body } = await w.registry.run(agent(), "account.get", {});
  assert.deepEqual(body.ai.agentAllowance, { tier: "member", perDay: 15, left: 9, low: false, words: "You have 9 free agent requests left today.", resetsAt: "2026-12-01T00:00:00.000Z" });
  assert.deepEqual(w.asked, ["ana"], "its own person's, never anyone else's");
  // paused for a reason other than the person's own count: said, with the reason
  const paused = world({ allowance: { ana: { tier: "member", perDay: 15, left: 0, low: true, paused: true, reason: "cloud", words: "Free agent requests are paused for today." } } });
  assert.deepEqual((await paused.registry.run(agent(), "account.get", {})).body.ai.agentAllowance, { tier: "member", perDay: 15, left: 0, low: true, words: "Free agent requests are paused for today.", paused: true, reason: "cloud", resetsAt: "2026-12-01T00:00:00.000Z" });
});

test("no meter (a self-hosted server) or the included amount: null, and the meter is not asked", async () => {
  const self = world({ metered: false });
  assert.equal((await self.registry.run(agent(), "account.get", {})).body.ai.agentAllowance, null);
  assert.deepEqual(self.asked, []);
  const included = world({ allowance: {} });
  assert.equal((await included.registry.run(agent(), "account.get", {})).body.ai.agentAllowance, null);
});

test("refused: a guest has no account to read; a visitor no token", async () => {
  const w = world();
  await assert.rejects(w.registry.run({ kind: "guest", userId: "gus" }, "account.get", {}), { status: 403, code: "registration_required" });
  await assert.rejects(w.registry.run({ kind: "visitor" }, "account.get", {}), (error) => error.status === 401 || error.status === 403);
  assert.deepEqual(w.asked, []);
});

test("the Meteor wiring: the meter's own count, the same as meter.agentAllowance", () => {
  const meter = app("server/metering/meteor.js");
  assert.match(meter, /async 'meter\.agentAllowance'\(\) \{\n    return agentAllowanceFor\(await Meteor\.userAsync\(\)\)/);
  assert.match(meter, /export async function agentAllowanceFor\(user\)/);
  assert.match(app("server/instance/meteor.js"), /agentAllowance: agentAllowanceFor,/);
  assert.match(app("server/actions/account-get.mjs"), /ai\.agentAllowance: left, perDay, resetsAt/);
  assert.doesNotMatch(app("server/actions/account-get.mjs"), /\bfree\b/i, "tool text carries no promotional words");
});
