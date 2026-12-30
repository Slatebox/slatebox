// HTTP Basic for a client's id and secret at /oauth/token and /oauth/revoke (server/oauth/basic-auth.mjs, RFC 6749
// §2.3.1), which Gemini Enterprise uses unless its administrator changes it. Off, nothing changes; on, it is one more
// way to prove who the client is, and never a way around a secret, PKCE or the client a code was made for.
import assert from "node:assert/strict";
import { test } from "node:test";
import { basicClientAuthOn, basicCredentials } from "../web/app/server/oauth/basic-auth.mjs";
import { REFRESH_RACE_MS } from "../web/app/server/oauth/core.mjs";
import { basic, googleDoor, pkce } from "./google-door-world.mjs";

const confidential = async (door, metadata = { token_endpoint_auth_method: "client_secret_basic" }) => {
  const { status, body } = await door.register(metadata);
  assert.equal(status, 201);
  return body;
};
const invalidClient = (answer, words) => {
  assert.equal(answer.status, 401, words);
  assert.equal(answer.body.error, "invalid_client", words);
  assert.match(answer.headers.get("www-authenticate"), /^Basic realm="Slatebox"/, words);
  assert.equal(answer.headers.get("cache-control"), "no-store", words);
  assert.equal(answer.headers.get("access-control-allow-origin"), "*", words);
  assert.equal(answer.body.access_token, undefined, words);
};

test("the header is read as RFC 6749 writes it: form-urlencoded, then base64; another scheme is not ours", () => {
  assert.deepEqual(basicCredentials(basic("id one", "s:e%c+r&t é")), { clientId: "id one", secret: "s:e%c+r&t é" });
  assert.deepEqual(basicCredentials("basic " + Buffer.from("a:b:c").toString("base64")), { clientId: "a", secret: "b:c" });
  assert.deepEqual(basicCredentials("Basic " + Buffer.from("a:").toString("base64")), { clientId: "a", secret: "" });
  for (const other of [undefined, "", "Bearer abc", "Basically abc"]) assert.equal(basicCredentials(other), null, String(other));
  for (const bad of ["Basic", "Basic ", "Basic !!!", "Basic " + Buffer.from("no-colon").toString("base64"), "Basic " + Buffer.from(":secret").toString("base64"), "Basic " + Buffer.from("a%zz:b").toString("base64"), "Basic " + "A".repeat(5000)])
    assert.deepEqual(basicCredentials(bad), { malformed: true }, bad.slice(0, 30));
});

test("the setting is exactly true, or it is off", () => {
  assert.equal(basicClientAuthOn({ oauth: { basicClientAuth: true } }), true);
  for (const settings of [undefined, {}, { oauth: {} }, { oauth: { basicClientAuth: false } }, { oauth: { basicClientAuth: "true" } }]) assert.equal(basicClientAuthOn(settings), false);
});

test("on: the metadata names it, a client may register for it, and a client that names no method still gets client_secret_post", async (t) => {
  const door = await googleDoor(t);
  const metadata = await (await fetch(`${door.origin}/.well-known/oauth-authorization-server`)).json();
  assert.deepEqual(metadata.token_endpoint_auth_methods_supported, ["none", "client_secret_post", "client_secret_basic"]);
  assert.deepEqual(metadata.revocation_endpoint_auth_methods_supported, ["none", "client_secret_post", "client_secret_basic"]);
  const client = await confidential(door);
  assert.equal(client.token_endpoint_auth_method, "client_secret_basic");
  assert.ok(client.client_secret);
  assert.equal((await confidential(door, {})).token_endpoint_auth_method, "client_secret_post");
  assert.equal((await door.register({ token_endpoint_auth_method: "private_key_jwt" })).status, 400);
});

test("off: the metadata, registration and the endpoints are as they were", async (t) => {
  const door = await googleDoor(t, { basicAuth: false });
  const metadata = await (await fetch(`${door.origin}/.well-known/oauth-authorization-server`)).json();
  assert.deepEqual(metadata.token_endpoint_auth_methods_supported, ["none", "client_secret_post"]);
  assert.deepEqual(metadata.revocation_endpoint_auth_methods_supported, ["none", "client_secret_post"]);
  const refused = await door.register({ token_endpoint_auth_method: "client_secret_basic" });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error_description, /may be none or client_secret_post\.$/);
  const client = await confidential(door, {});
  const signed = await door.signIn(client);
  const ignored = await door.exchange(signed, {}, { authorization: basic(client.client_id, client.client_secret) });
  assert.equal(ignored.status, 400, "the header is not read, so there is no client_id");
  const { status, body } = await door.exchange(signed, { client_id: client.client_id, client_secret: client.client_secret });
  assert.equal(status, 200);
  assert.ok(body.access_token);
});

test("the right id and secret in the header sign in, refresh and revoke, with nothing about the client in the body", async (t) => {
  const door = await googleDoor(t);
  const client = await confidential(door);
  const authorization = basic(client.client_id, client.client_secret);
  const signed = await door.signIn(client);
  const first = await door.exchange(signed, {}, { authorization });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.token_type, "Bearer");
  assert.equal(first.body.scope, "slates:read slates:write");
  door.tick(REFRESH_RACE_MS / 1000 + 1);
  const again = await door.token({ grant_type: "refresh_token", refresh_token: first.body.refresh_token }, { authorization });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.notEqual(again.body.access_token, first.body.access_token);
  assert.equal((await door.rpc("tools/list", undefined, { bearer: again.body.access_token })).status, 200);
  assert.equal((await door.revoke({ token: again.body.refresh_token }, { authorization })).status, 200);
  assert.equal((await door.rpc("tools/list", undefined, { bearer: again.body.access_token })).status, 401);
  // the same client_id beside the header, as some libraries send it, is not a second way to authenticate
  const beside = await door.exchange(await door.signIn(client), { client_id: client.client_id }, { authorization });
  assert.equal(beside.status, 200);
});

test("wrong credentials: one answer for a wrong secret, an unknown client and a header that cannot be read", async (t) => {
  const door = await googleDoor(t);
  const client = await confidential(door);
  const signed = await door.signIn(client);
  const answers = [];
  for (const [words, authorization] of [
    ["wrong secret", basic(client.client_id, `${client.client_secret}x`)],
    ["empty secret", basic(client.client_id, "")],
    ["the stored hash is not the secret", basic(client.client_id, door.stores.clients.docs.find((doc) => doc._id === client.client_id).secretHash)],
    ["unknown client", basic("0".repeat(32), client.client_secret)],
    ["another client's secret", basic(client.client_id, (await confidential(door)).client_secret)],
    ["not base64", "Basic %%%"],
    ["no colon", `Basic ${Buffer.from(client.client_id).toString("base64")}`],
    ["nothing after Basic", "Basic"],
  ]) {
    const answer = await door.exchange(signed, {}, { authorization });
    invalidClient(answer, words);
    answers.push(JSON.stringify(answer.body));
    invalidClient(await door.revoke({ token: "sbr_x" }, { authorization }), `revoke, ${words}`);
  }
  assert.equal(new Set(answers).size, 1, "nothing in the answer tells them apart");
  // a refused attempt spends nothing: the code still works for its own client
  assert.equal((await door.exchange(signed, {}, { authorization: basic(client.client_id, client.client_secret) })).status, 200);
});

test("mixed credentials: a secret in both places, or two different clients, is invalid_request", async (t) => {
  const door = await googleDoor(t);
  const client = await confidential(door);
  const other = await confidential(door);
  const authorization = basic(client.client_id, client.client_secret);
  const signed = await door.signIn(client);
  for (const [words, body] of [
    ["the right secret twice", { client_id: client.client_id, client_secret: client.client_secret }],
    ["the header right, the body wrong", { client_id: client.client_id, client_secret: "wrong" }],
    ["a secret alone in the body", { client_secret: client.client_secret }],
    ["an empty secret in the body", { client_secret: "" }],
    ["another client in the body", { client_id: other.client_id }],
  ]) {
    for (const answer of [await door.exchange(signed, body, { authorization }), await door.revoke({ token: "sbr_x", ...body }, { authorization })]) {
      assert.equal(answer.status, 400, words);
      assert.equal(answer.body.error, "invalid_request", words);
      assert.equal(answer.body.access_token, undefined, words);
    }
  }
  // a wrong header is not rescued by a right body
  assert.equal((await door.exchange(signed, { client_id: client.client_id, client_secret: client.client_secret }, { authorization: basic(client.client_id, "wrong") })).status, 400);
  invalidClient(await door.exchange(signed, { client_id: client.client_id }, { authorization: basic(client.client_id, "wrong") }), "right id, wrong header");
});

test("missing credentials: no header and no secret is refused as before; the body still works", async (t) => {
  const door = await googleDoor(t);
  const client = await confidential(door);
  const signed = await door.signIn(client);
  assert.equal((await door.exchange(signed)).status, 400);
  const idOnly = await door.exchange(signed, { client_id: client.client_id });
  assert.equal(idOnly.status, 400);
  assert.equal(idOnly.body.error, "invalid_client");
  assert.equal((await door.exchange(signed, { client_id: client.client_id }, { authorization: "Bearer something" })).status, 400);
  assert.equal((await door.exchange(signed, { client_id: client.client_id, client_secret: client.client_secret })).status, 200);
});

test("the header never replaces PKCE or the client a code or a refresh token belongs to", async (t) => {
  const door = await googleDoor(t);
  const client = await confidential(door);
  const other = await confidential(door);
  const authorization = basic(client.client_id, client.client_secret);
  const theirs = basic(other.client_id, other.client_secret);
  const signed = await door.signIn(client);
  assert.equal((await door.exchange({ ...signed, verifier: pkce().verifier }, {}, { authorization })).body.error, "invalid_grant");
  assert.equal((await door.token({ grant_type: "authorization_code", code: signed.code, redirect_uri: signed.redirect }, { authorization })).status, 400, "no verifier");
  assert.equal((await door.exchange(signed, {}, { authorization: theirs })).body.error, "invalid_grant");
  const { body } = await door.exchange(signed, {}, { authorization });
  assert.equal((await door.token({ grant_type: "refresh_token", refresh_token: body.refresh_token }, { authorization: theirs })).body.error, "invalid_grant");
});

test("a public client may name itself in the header, and a secret it does not have is refused", async (t) => {
  const door = await googleDoor(t);
  const client = await confidential(door, { token_endpoint_auth_method: "none" });
  assert.equal(client.client_secret, undefined);
  const signed = await door.signIn(client);
  invalidClient(await door.exchange(signed, {}, { authorization: basic(client.client_id, "anything") }), "a made-up secret");
  assert.equal((await door.exchange({ ...signed, verifier: pkce().verifier }, {}, { authorization: basic(client.client_id, "") })).body.error, "invalid_grant", "PKCE still decides");
  assert.equal((await door.exchange(signed, {}, { authorization: basic(client.client_id, "") })).status, 200);
});
