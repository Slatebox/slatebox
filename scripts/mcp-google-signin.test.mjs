// Which token opens which address, whose request counts as Google's, and secrets with odd letters in the Basic header
// (server/oauth/core.mjs, server/mcp/google.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { REFRESH_RACE_MS } from "../web/app/server/oauth/core.mjs";
import { hashApiToken, createApiTokenService } from "../web/app/server/api-token-core.mjs";
import { basic, googleDoor, GEMINI_REDIRECT, ENTERPRISE_REDIRECT } from "./google-door-world.mjs";
const S = (c) => ({ client_id: c.client_id, client_secret: c.client_secret });
const APP = "https://app.example/callback";
const EVERY = "slates:read slates:write slates:share slates:delete ai:admin team:export audit:read";

test("every token on every address, for Google's client and another app's, every resource", async (t) => {
  const door = await googleDoor(t, { rateLimits: undefined });
  const u = door.core.urls, seen = [];
  const say = [];
  for (const [who, redirect] of [["google", GEMINI_REDIRECT], ["app", APP]]) for (const [res, resource] of [["none", null], ["mcp", u.resource], ["apps", u.directoryResource], ["google", u.googleResource], ["all", `${door.origin}/mcp?tools=all`]]) {
    const client = (await door.register({ redirect_uris: [redirect], client_name: "x" })).body;
    if (res === "apps") {
      const wide = await door.signIn(client, { redirect, scope: EVERY, resource });
      assert.equal(wide.refused, "invalid_scope", who);
    }
    const scope = res === "apps" ? "slates:read slates:write slates:share slates:delete" : EVERY;
    const signed = await door.signIn(client, { redirect, scope, resource });
    if (signed.refused) { say.push(`${who} ${res}: refused ${signed.refused}`); continue; }
    const { body } = await door.exchange(signed, S(client));
    const opens = [];
    for (const path of ["/mcp", "/mcp?tools=all", "/mcp/apps", "/mcp/google"]) if ((await door.rpc("tools/list", undefined, { bearer: body.access_token, path })).status === 200) opens.push(path);
    const row = door.world.tokens.docs.at(-1);
    say.push(`${who} ${res}: ${body.scope} | opens ${opens.join(" ")} | org ${row.orgId} user ${row.userId}`);
    // refresh never widens
    door.tick(REFRESH_RACE_MS / 1000 + 1);
    const again = await door.token({ grant_type: "refresh_token", refresh_token: body.refresh_token, scope: EVERY, ...S(client) });
    if (again.status === 200) assert.ok(again.body.scope.split(" ").every((s) => body.scope.split(" ").includes(s)), again.body.scope);
    // refresh with another resource
    const r2 = await door.token({ grant_type: "refresh_token", refresh_token: again.body?.refresh_token || body.refresh_token, resource: u.directoryResource, ...S(client) });
    say.push(`   refresh asking /mcp/apps: ${r2.status} ${r2.body.error || ""} row ${door.world.tokens.docs.at(-1).resource.replace(door.origin, "")}`);
  }
  const opened = Object.fromEntries(say.filter((line) => line.includes("| opens ")).map((line) => [line.split(":")[0], line.match(/opens ([^|]*?) \|/)?.[1]]));
  // one for a narrow address opens that one only; one for /mcp opens the narrower ones too, as it always did
  for (const who of ["google", "app"]) {
    assert.equal(opened[`${who} google`], "/mcp/google", who);
    assert.equal(opened[`${who} apps`], "/mcp/apps", who);
  }
  assert.ok(say.filter((line) => line.includes("refresh asking /mcp/apps")).every((line) => /: 400 /.test(line) || / apps$/.test(say[say.indexOf(line) - 1].split(":")[0])), say.join("\n"));
});
test("a client with Google's address and its own: only its own request decides; a name does not", async (t) => {
  const door = await googleDoor(t);
  const client = (await door.register({ client_name: "Gemini Enterprise", redirect_uris: [APP, ENTERPRISE_REDIRECT] })).body;
  const a = (await door.exchange(await door.signIn(client, { redirect: APP, scope: EVERY.split(" ").slice(0, 4).join(" "), resource: null }), S(client))).body;
  const b = (await door.exchange(await door.signIn(client, { redirect: ENTERPRISE_REDIRECT, scope: EVERY, resource: null }), S(client))).body;
  assert.equal(a.scope, EVERY.split(" ").slice(0, 4).join(" "));
  assert.equal(b.scope, "slates:read slates:write");
  // code of one redirect at the exchange with the other
  const signed = await door.signIn(client, { redirect: ENTERPRISE_REDIRECT, scope: EVERY, resource: null });
  assert.equal((await door.exchange({ ...signed, redirect: APP }, S(client))).status, 400);
});
test("odd secrets in the header", async (t) => {
  const door = await googleDoor(t);
  const odd = ["a:b", ":", "a%b", "a+b", "a b", "ü€😀", "%2B", "a%zz", "x".repeat(200), "\u0000x", "=", "a&b=c", '"', "\\", "é", "e\u0301"];
  const redo = async (client, how) => { for (const r of door.world.tokens.docs) if (r.kind === "oauth") r.revokedAt ||= 1; const s = await door.signIn(client); return door.exchange(s, {}, { authorization: how }); };
  for (const secret of odd) {
    const client = (await door.register({ token_endpoint_auth_method: "client_secret_basic" })).body;
    const row = door.stores.clients.docs.find((r) => r._id === client.client_id); row.secretHash = hashApiToken(secret);
    const ok = await redo(client, basic(client.client_id, secret));
    assert.equal(ok.status, 200, JSON.stringify(secret) + JSON.stringify(ok.body));
    for (const wrong of [secret + " ", " " + secret, secret + "\u0000", "", row.secretHash, client.client_secret, secret.normalize("NFC") === secret ? secret + "x" : secret.normalize("NFC")])
      if (wrong !== secret) { const no = await redo(client, basic(client.client_id, wrong)); assert.equal(no.status, 401, JSON.stringify([secret, wrong])); assert.equal(no.body.access_token, undefined); }
    // and in the body, as before; the stored hash in the body never works
    assert.equal((await door.exchange(await door.signIn(client), { client_id: client.client_id, client_secret: row.secretHash })).status >= 400, true, "hash as secret");
    const s = await door.signIn(client); assert.equal((await door.exchange(s, { client_id: client.client_id, client_secret: secret })).status, 200, "body " + JSON.stringify(secret));
  }
  // odd bodies beside the header
  const client = (await door.register({ token_endpoint_auth_method: "client_secret_basic" })).body, other = (await door.register()).body;
  const good = basic(client.client_id, client.client_secret);
  for (const extra of [{ client_secret: "" }, { client_id: other.client_id }, { client_id: "" }]) { const s = await door.signIn(client); const r = await door.exchange(s, extra, { authorization: good }); assert.equal(r.status, 400, JSON.stringify(extra)); assert.equal(r.body.error, "invalid_request"); }
  // the code of another client, a refresh token of another client
  const theirs = await door.signIn(other); assert.equal((await door.exchange(theirs, {}, { authorization: good })).status, 400);
  const tokens = (await door.exchange(await door.signIn(other), S(other))).body;
  assert.equal((await door.token({ grant_type: "refresh_token", refresh_token: tokens.refresh_token }, { authorization: good })).status, 400);
  await door.revoke({ token: tokens.access_token }, { authorization: good });
  assert.equal((await door.rpc("tools/list", undefined, { bearer: tokens.access_token })).status, 200, "another client's revoke ends nothing");
  // two headers, joined by a comma; a repeated body field
  assert.equal((await redo(client, `${good}, ${good}`)).status, 401);
  // a public client with the header of a secret, and a client that is a public one with an empty secret and wrong PKCE
  const pub = (await door.register({ token_endpoint_auth_method: "none" })).body;
  const s = await door.signIn(pub); assert.equal((await door.exchange({ ...s, verifier: "x".repeat(50) }, {}, { authorization: basic(pub.client_id, "") })).status, 400);
});
