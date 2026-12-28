// The address for Google's products, POST /mcp/google (server/mcp/google.mjs), against a local server: the sign-in and
// the calls as Gemini Enterprise and the Gemini app make them, and each rule of Google's Connected Apps policy the list
// was cut down for. /mcp and /mcp/apps are held to their recorded lists in mcp-lists-unchanged.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildClientManifest, renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { promotionalWords } from "../web/app/server/actions/agent-surface.mjs";
import { validate } from "../web/app/server/actions/schema.mjs";
import { GOOGLE_CODES, GOOGLE_INSTRUCTIONS, GOOGLE_TOOLS, googleDoorOn, googleRefusalWords, googleTools, textOn } from "../web/app/server/mcp/google.mjs";
import { isMcpPath } from "../web/app/server/mcp/endpoint.mjs";
import { DIRECTORY_SCOPES, GOOGLE_SCOPES, REFRESH_RACE_MS, REFRESH_TOKEN_SECONDS, returnsToGoogle } from "../web/app/server/oauth/core.mjs";
import { ENTERPRISE_REDIRECT, GEMINI_REDIRECT, basic, googleDoor } from "./google-door-world.mjs";

const registry = createAppRegistry();
const tools = renderExecTool(buildClientManifest(registry));
const entries = googleTools(tools);
const served = entries.map((entry) => entry.served);
const READS = ["list_slates", "get_slate", "export_mermaid"];
const ALL = ["list_slates", "get_slate", "create_flowchart", "create_mind_map", "create_mermaid_diagram", "copy_slate", "add_notes", "change_notes", "connect_notes", "disconnect_notes", "remove_notes", "undo_my_edit", "export_mermaid"];

// ---- the list --------------------------------------------------------------------------------

test("the setting is exactly true, or the address is off", () => {
  assert.equal(googleDoorOn({ mcp: { google: { enabled: true } } }), true);
  for (const settings of [undefined, {}, { mcp: {} }, { mcp: { google: {} } }, { mcp: { google: { enabled: false } } }, { mcp: { google: { enabled: "true" } } }]) assert.equal(googleDoorOn(settings), false);
  assert.ok(isMcpPath("/mcp/google") && isMcpPath("/mcp/google/") && !isMcpPath("/mcp/googles") && !isMcpPath("/mcp/view"));
});

test("a small, whole list: no runner, no way to look up operations, nothing that reaches the Slatebox agent, sharing or deleting", () => {
  assert.deepEqual(served.map((tool) => tool.name), ALL);
  const methods = new Set(entries.map(({ typed }) => typed.method));
  assert.deepEqual([...methods].sort(), ["slates.applyOperations", "slates.copy", "slates.create", "slates.exportMermaid", "slates.get", "slates.importMermaid", "slates.list", "slates.undo"]);
  // what each may need, from the actions themselves: the two scopes the address asks for and no other
  assert.deepEqual([...new Set([...methods].map((id) => registry.get(id).scope))].sort(), [...GOOGLE_SCOPES].sort());
  // Google: no dynamic discovery, no generic dispatcher, no agent to agent
  for (const tool of served) assert.doesNotMatch(tool.name, /exec|describe|agent|ask|command|schema|presentation|course|comment|invite|delete_slate/, tool.name);
});

test("marks: a read says read only; every write says destructive, creating included; nothing reaches the open web", () => {
  for (const { served: tool, typed } of entries) {
    const read = READS.includes(tool.name);
    assert.equal(registry.get(typed.method).kind === "read", read, tool.name);
    assert.deepEqual(tool.annotations, { title: tool.title, readOnlyHint: read, destructiveHint: !read, idempotentHint: read, openWorldHint: false }, tool.name);
    // never a milder mark than the same action carries on /mcp
    if (typed.annotations.destructiveHint) assert.equal(tool.annotations.destructiveHint, true, tool.name);
    if (tool.annotations.readOnlyHint) assert.equal(typed.annotations.readOnlyHint, true, tool.name);
  }
});

test("words: no tool speaks of another, asks for the person's prompt, sells, or gives orders; US spelling, never AI", () => {
  const fields = (schema, path = "") => Object.entries(schema.properties ?? {}).flatMap(([name, value]) => [[path + name, value], ...fields(value, `${path + name}.`), ...(value.items ? fields(value.items, `${path + name}[].`) : [])]);
  for (const tool of served) {
    const all = fields(tool.inputSchema);
    const words = [tool.title, tool.description, ...all.map(([, value]) => value.description ?? "")].join("\n");
    for (const other of [...ALL, ...tools.typed.map((typed) => typed.name), "exec", "describe"].filter((name) => name !== tool.name))
      assert.ok(!new RegExp(`\\b${other}\\b`).test(words), `${tool.name} speaks of ${other}`);
    assert.doesNotMatch(words, /\bA\.?I\b|\bslates\.[a-z]|colour|organis|labell|behaviour/, tool.name);
    assert.doesNotMatch(words, /\b(always|never use|must|first call|before calling|instead of|prefer)\b/i, tool.name);
    assert.deepEqual(promotionalWords(words), [], tool.name);
    for (const [path, value] of all) {
      assert.doesNotMatch(path, /prompt|message|intent|conversation|history|context/i, `${tool.name}.${path}`);
      if (value.type !== "object" && !path.endsWith("Id") || value.description) assert.ok(value.description, `${tool.name}.${path} says what it is`);
    }
    assert.ok(tool.description.length < 700, `${tool.name}: ${tool.description.length}`);
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
  assert.doesNotMatch(GOOGLE_INSTRUCTIONS, new RegExp(`\\b(${ALL.join("|")}|AI|free)\\b`));
  assert.ok(GOOGLE_INSTRUCTIONS.length < 600);
});

test("schemas stay flat: one object, plain fields, at most one list of plain objects", () => {
  for (const { inputSchema, name } of served) {
    assert.doesNotMatch(JSON.stringify(inputSchema), /oneOf|anyOf|\$ref|x-validated-by/, name);
    const lists = Object.values(inputSchema.properties).filter((value) => value.type === "array");
    assert.ok(lists.length <= 1, name);
    for (const list of lists) for (const value of Object.values(list.items.properties ?? {})) assert.ok(!["object", "array"].includes(value.type), name);
  }
});

// Each tool's input is made into its typed tool's own; a field the typed tool stopped taking fails here, not in a chat.
const SAMPLES = {
  list_slates: { search: "plan", owner: "team", limit: 5 },
  get_slate: { shareId: "demo", search: "x", cursor: "c" },
  create_flowchart: { name: "Orders:", steps: "A -> B?\nB? ->|yes| C" },
  create_mind_map: { name: "Trip", outline: "Trip\n  Food" },
  create_mermaid_diagram: { name: "Flow", mermaid: "flowchart LR\n a --> b" },
  copy_slate: { shareId: "demo", name: "Copy" },
  add_notes: { shareId: "demo", revision: 1, nextTo: "welcome", direction: "below", notes: [{ id: "a", text: "One", color: "#112233", shape: "diamond" }, { id: "b", text: "Two", x: 1, y: 2, width: 200, height: 90 }] },
  change_notes: { shareId: "demo", revision: 1, notes: [{ id: "welcome", text: "Hi", color: "#ffffff" }] },
  connect_notes: { shareId: "demo", revision: 1, lines: [{ from: "a", to: "b", label: "yes" }] },
  disconnect_notes: { shareId: "demo", revision: 1, lines: [{ from: "a", to: "b" }] },
  remove_notes: { shareId: "demo", revision: 1, noteIds: ["a"], confirm: `cf_${"a".repeat(24)}`, idempotencyKey: "k" },
  undo_my_edit: { shareId: "demo" },
  export_mermaid: { shareId: "demo", format: "flowchart" },
};
test("every input here becomes one its typed tool takes", () => {
  for (const { served: tool, tool: own, typed } of entries) {
    const sample = SAMPLES[tool.name];
    assert.equal(validate(tool.inputSchema, sample), null, tool.name);
    assert.equal(validate(typed.inputSchema, own.args(sample)), null, tool.name);
  }
  assert.throws(() => googleTools({ typed: tools.typed.filter((typed) => typed.name !== "copy_slate") }), /copy_slate/);
});

test("a note's words stay readable on any color it is given", () => {
  assert.equal(textOn("#ffffff"), "#000000");
  assert.equal(textOn("#112233"), "#ffffff");
  assert.equal(textOn("#FFD54F"), "#000000");
});

// ---- off -------------------------------------------------------------------------------------

test("off: the address, its metadata and its resource do not exist", async (t) => {
  const door = await googleDoor(t, { google: false });
  assert.equal((await door.rpc("tools/list")).status, 404);
  assert.equal((await fetch(`${door.origin}/.well-known/oauth-protected-resource/mcp/google`)).status, 404);
  const client = (await door.register()).body;
  const refused = await door.signIn(client);
  assert.equal(refused.refused, "invalid_target");
  assert.doesNotMatch(refused.description, /google/);
  const apps = await (await fetch(`${door.origin}/.well-known/oauth-protected-resource/mcp/apps`)).json();
  assert.equal(apps.resource, `${door.origin}/mcp/apps`);
});

// ---- the sign-in and the calls, as Gemini Enterprise makes them ---------------------------------

test("Gemini Enterprise, end to end: register, sign in with Basic and PKCE, list, call, refresh, revoke", async (t) => {
  const door = await googleDoor(t);
  // 1. An unsigned call says where to sign in, and for what: reading and editing only.
  const unsigned = await door.rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "Google", version: "1" } });
  assert.equal(unsigned.status, 401);
  const challenge = unsigned.headers.get("www-authenticate");
  assert.match(challenge, /scope="slates:read slates:write"/);
  const metadataUrl = challenge.match(/resource_metadata="([^"]+)"/)[1];
  assert.equal(metadataUrl, `${door.origin}/.well-known/oauth-protected-resource/mcp/google`);
  const metadata = await (await fetch(metadataUrl)).json();
  assert.equal(metadata.resource, `${door.origin}/mcp/google`);
  assert.deepEqual(metadata.scopes_supported, ["slates:read", "slates:write"]);
  // 2. The administrator's client id and secret, once.
  const client = (await door.register({ token_endpoint_auth_method: "client_secret_basic" })).body;
  const authorization = basic(client.client_id, client.client_secret);
  // 3. The person signs in; the token request carries Basic and no client in the body.
  const { status, body: tokens } = await door.exchange(await door.signIn(client), {}, { authorization });
  assert.equal(status, 200);
  assert.equal(tokens.scope, "slates:read slates:write");
  const bearer = tokens.access_token;
  // 4. initialize and tools/list
  const started = await door.rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "Google", version: "1" } }, { bearer });
  assert.equal(started.status, 200);
  assert.equal(started.body.result.protocolVersion, "2025-11-25");
  assert.deepEqual(started.body.result.capabilities, { tools: {} });
  assert.equal(started.body.result.instructions, GOOGLE_INSTRUCTIONS);
  const listed = await door.rpc("tools/list", undefined, { bearer });
  assert.deepEqual(listed.body.result.tools, served);
  // 5. Draw, read, change, and hear about a removal before it happens.
  const drawn = await door.call(bearer, "create_mind_map", { name: "Trip", outline: "Trip to Rome\n  Food\n    Markets\n  Museums" });
  assert.equal(drawn.result.structuredContent, undefined, "Google reads the text only");
  assert.equal(drawn.result.content.length, 1);
  assert.equal(drawn.said.visibility, "private");
  assert.equal(drawn.said.url, `${door.origin}/canvas/${drawn.said.shareId}`);
  assert.equal(drawn.said.notes, 4);
  const id = drawn.said.shareId;
  const read = (await door.call(bearer, "get_slate", { shareId: id })).said;
  assert.deepEqual(read.notes.map((note) => note.text).sort(), ["Food", "Markets", "Museums", "Trip to Rome"]);
  assert.equal(read.lines.length, 3);
  assert.equal(read.canEdit, true);
  assert.deepEqual(Object.keys(read).sort(), ["canEdit", "lines", "name", "nextCursor", "noteCount", "notes", "revision", "shareId", "url", "visibility"]);
  const food = read.notes.find((note) => note.text === "Food").id;
  const added = (await door.call(bearer, "add_notes", { shareId: id, revision: read.revision, nextTo: food, direction: "below", notes: [{ id: "gelato", text: "Gelato", color: "#ffd54f" }, { id: "pizza", text: "Pizza" }] })).said;
  assert.equal(added.outcome, "saved");
  assert.deepEqual(added.added, ["gelato", "pizza"]);
  const joined = (await door.call(bearer, "connect_notes", { shareId: id, revision: added.revision, lines: [{ from: food, to: "gelato", label: "cold" }] })).said;
  assert.deepEqual(joined.connected, [`${food}->gelato`]);
  const changed = (await door.call(bearer, "change_notes", { shareId: id, revision: joined.revision, notes: [{ id: "pizza", text: "Pizza al taglio", color: "#112233" }] })).said;
  assert.deepEqual(changed.changed, ["pizza"]);
  const after = (await door.call(bearer, "get_slate", { shareId: id, search: "pizza" })).said;
  assert.deepEqual(after.notes.map(({ text, color }) => ({ text, color })), [{ text: "Pizza al taglio", color: "#112233" }]);
  assert.ok(door.world.slate(id).nodes.some((node) => node.options.text === "Pizza al taglio" && /fff/i.test(node.options.foregroundColor)), "white words on the dark note");
  // 6. Refresh with Basic: the same refresh token comes back, as Google asks, and still needs the secret.
  door.tick(REFRESH_RACE_MS / 1000 + 1);
  const refreshed = await door.token({ grant_type: "refresh_token", refresh_token: tokens.refresh_token }, { authorization });
  assert.equal(refreshed.status, 200);
  assert.equal(refreshed.body.refresh_token, tokens.refresh_token);
  assert.notEqual(refreshed.body.access_token, bearer);
  assert.equal((await door.token({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: client.client_id })).status, 400);
  assert.equal((await door.call(refreshed.body.access_token, "list_slates", {})).said.slates.length > 0, true);
  // It lasts 30 days from its last use, as the privacy policy says of every connected app.
  assert.equal(door.world.tokens.docs.find((doc) => doc.stableRefresh).refreshExpiresAt - door.now(), REFRESH_TOKEN_SECONDS * 1000);
  // 7. Disconnect.
  assert.equal((await door.revoke({ token: tokens.refresh_token }, { authorization })).status, 200);
  assert.equal((await door.rpc("tools/list", undefined, { bearer: refreshed.body.access_token })).status, 401);
});

test("the Gemini app: a client that registers itself with Google's redirect, no scope named, the secret in the body", async (t) => {
  const door = await googleDoor(t);
  const client = (await door.register({ client_name: "Gemini", redirect_uris: [GEMINI_REDIRECT] })).body;
  const signed = await door.signIn(client, { redirect: GEMINI_REDIRECT, scope: null });
  const { status, body } = await door.exchange(signed, { client_id: client.client_id, client_secret: client.client_secret, resource: `${door.origin}/mcp/google` });
  assert.equal(status, 200);
  assert.equal(body.scope, "slates:read slates:write", "never sharing, which /mcp asks for by default");
  assert.equal((await door.rpc("tools/list", undefined, { bearer: body.access_token })).body.result.tools.length, ALL.length);
});

test("a token for this address opens nothing else; one for /mcp works here, as Gemini Enterprise names no resource", async (t) => {
  const door = await googleDoor(t);
  const client = (await door.register()).body;
  const secret = { client_id: client.client_id, client_secret: client.client_secret };
  const own = (await door.exchange(await door.signIn(client), secret)).body;
  assert.equal((await door.rpc("tools/list", undefined, { bearer: own.access_token, path: "/mcp" })).status, 401);
  assert.equal((await door.rpc("tools/list", undefined, { bearer: own.access_token, path: "/mcp/apps" })).status, 401);
  const plain = (await door.exchange(await door.signIn(client, { resource: null }), secret)).body;
  assert.equal((await door.rpc("tools/list", undefined, { bearer: plain.access_token })).status, 200);
  // that connection is one of Google's (its redirect address), so its refresh token stays too, as Google asks
  door.tick(REFRESH_RACE_MS / 1000 + 1);
  const again = (await door.token({ grant_type: "refresh_token", refresh_token: plain.refresh_token, ...secret })).body;
  assert.equal(again.refresh_token, plain.refresh_token);
  // one for /mcp/apps is another listing's
  const apps = (await door.exchange(await door.signIn(client, { resource: `${door.origin}/mcp/apps` }), secret)).body;
  assert.equal((await door.rpc("tools/list", undefined, { bearer: apps.access_token })).status, 401);
});

test("a public client's refresh token still changes on each use, here too", async (t) => {
  const door = await googleDoor(t);
  const client = (await door.register({ token_endpoint_auth_method: "none" })).body;
  const first = (await door.exchange(await door.signIn(client), { client_id: client.client_id })).body;
  const next = await door.token({ grant_type: "refresh_token", refresh_token: first.refresh_token, client_id: client.client_id });
  assert.equal(next.status, 200);
  assert.notEqual(next.body.refresh_token, first.refresh_token);
});

// Google's sign-in guide (developers.google.com/connected-apps/mcp/oauth, read 2026-12-22) says the console reads the
// permissions from the metadata's scopes_supported, and may ask for openid, profile and email of its own accord.
const EVERYTHING = "slates:read slates:write slates:share slates:delete ai:admin team:export audit:read";
const secretOf = (client) => ({ client_id: client.client_id, client_secret: client.client_secret });
/** The scopes the consent page of a new request shows, or the error the client is sent back with. */
async function asks(door, client, { redirect = ENTERPRISE_REDIRECT, ...options }) {
  const before = door.stores.requests.docs.length;
  const signed = await door.signIn(client, { redirect, ...options });
  if (signed.refused) return { refused: signed.refused };
  const request = door.stores.requests.docs[before];
  return { shown: request.scopes, resource: request.resource, signed };
}

test("more than its two permissions, asked of this address: those two are shown and given, never more, never an error", async (t) => {
  const door = await googleDoor(t);
  const supported = (await (await fetch(`${door.origin}/.well-known/oauth-authorization-server`)).json()).scopes_supported;
  assert.ok(supported.includes("ai:admin") && supported.includes("team:export"), "what a client that asks for all of them would send");
  const client = (await door.register()).body;
  for (const [scope, given] of [
    [supported.join(" "), "slates:read slates:write"],
    [EVERYTHING, "slates:read slates:write"],
    ["openid profile email slates:read", "slates:read"],
    ["ai:admin", "slates:read slates:write"],
    ["openid", "slates:read slates:write"],
    ["slates:write slates:share", "slates:write"],
  ]) {
    const asked = await asks(door, client, { scope });
    assert.equal(asked.shown?.join(" "), given, scope);
    const { status, body } = await door.exchange(asked.signed, secretOf(client));
    assert.equal(status, 200, scope);
    // the token answer says what was given, as RFC 6749 §3.3 has a server do when it gives less than was asked
    assert.equal(body.scope, given, scope);
    const row = door.world.tokens.docs.at(-1);
    assert.deepEqual([row.scopes.join(" "), row.grantedScopes?.join(" "), row.resource], [given, given, door.core.urls.googleResource], scope);
  }
  // a refresh that repeats the whole list is given what the person allowed, and no more
  const { body: tokens } = await door.exchange((await asks(door, client, { scope: EVERYTHING })).signed, secretOf(client));
  door.tick(REFRESH_RACE_MS / 1000 + 1);
  const refreshed = await door.token({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, scope: EVERYTHING, ...secretOf(client) });
  assert.equal(refreshed.status, 200, JSON.stringify(refreshed.body));
  assert.equal(refreshed.body.scope, "slates:read slates:write");
});

test("Google naming no address: never shown an administration permission; reading and editing at most, on /mcp and here", async (t) => {
  const door = await googleDoor(t);
  const redirects = [
    ENTERPRISE_REDIRECT, GEMINI_REDIRECT,
    "https://oauth-redirect-sandbox.googleusercontent.com/r/slatebox-test", "https://oauth-redirect-test.googleusercontent.com/r/slatebox-test",
    "https://oauth-redirect.googleusercontent.com/a/slatebox-test", "https://oauth-redirect-sandbox.googleusercontent.com/a/slatebox-test",
  ];
  const client = (await door.register({ client_name: "Gemini", redirect_uris: redirects, scope: EVERYTHING })).body;
  assert.ok(client.client_id, "the six addresses and the whole list register");
  for (const redirect of redirects) {
    for (const scope of [EVERYTHING, null]) {
      const asked = await asks(door, client, { redirect, scope, resource: null });
      assert.deepEqual(asked.shown, [...GOOGLE_SCOPES], `${redirect} ${scope}`);
      assert.equal(asked.resource, door.core.urls.resource, "its token is still /mcp's");
    }
  }
  const { body } = await door.exchange((await asks(door, client, { redirect: GEMINI_REDIRECT, scope: EVERYTHING, resource: null })).signed, secretOf(client));
  assert.equal(body.scope, "slates:read slates:write");
  for (const path of ["/mcp/google", "/mcp"]) assert.equal((await door.rpc("tools/list", undefined, { bearer: body.access_token, path })).status, 200, path);
});

test("Google naming no address: Slatebox never offers to add sharing or deleting to it later", async (t) => {
  for (const resource of [null, undefined]) {
    const door = await googleDoor(t);
    const client = (await door.register({ redirect_uris: [GEMINI_REDIRECT] })).body;
    await door.exchange(await door.signIn(client, { redirect: GEMINI_REDIRECT, scope: "slates:read slates:write", resource }), secretOf(client));
    const connection = door.world.tokens.docs.find((row) => row.kind === "oauth");
    assert.deepEqual(connection.scopes, ["slates:read", "slates:write"]);
    assert.deepEqual(await door.core.connectionsMissingAccess("owner"), [], "no Update access notice");
    const user = door.world.users.docs.find((doc) => doc._id === "owner");
    for (const scopes of [undefined, ["slates:share"], ["slates:delete", "ai:admin"]])
      await assert.rejects(door.core.requestUpdate({ user, connectionId: connection._id, scopes }), (error) => ["nothing_to_add", "not_offered"].includes(error.code));
  }
  // one that may only read is still offered editing, and that alone
  const door = await googleDoor(t);
  const client = (await door.register({ redirect_uris: [GEMINI_REDIRECT] })).body;
  await door.exchange(await door.signIn(client, { redirect: GEMINI_REDIRECT, scope: "slates:read", resource: null }), secretOf(client));
  assert.deepEqual((await door.core.connectionsMissingAccess("owner")).map((row) => row.missing), [["slates:write"]]);
  // another app's connection is offered sharing as before
  const other = await googleDoor(t);
  const app = (await other.register({ redirect_uris: ["https://app.example/callback"] })).body;
  await other.exchange(await other.signIn(app, { redirect: "https://app.example/callback", scope: "slates:read slates:write", resource: null }), secretOf(app));
  assert.deepEqual((await other.core.connectionsMissingAccess("owner")).map((row) => row.missing), [["slates:share"]]);
});

test("Google registering with openid, email or profile: taken with the permissions Slatebox has; from anyone else refused as before", async (t) => {
  const door = await googleDoor(t);
  for (const [scope, registered] of [
    ["openid email profile", "slates:read slates:write"],
    ["slates:read openid", "slates:read"],
    ["openid slates:read slates:write", "slates:read slates:write"],
    ["slates:read slates:write", "slates:read slates:write"],
  ])
    for (const redirect of [GEMINI_REDIRECT, ENTERPRISE_REDIRECT]) {
      const { status, body } = await door.register({ redirect_uris: [redirect], scope });
      assert.deepEqual([status, body.scope], [201, registered], scope);
      // and it signs in asking for the same again
      const { body: token } = await door.exchange(await door.signIn(body, { redirect, scope, resource: null }), secretOf(body));
      assert.equal(token.scope, registered, scope);
    }
  assert.equal((await door.register({ redirect_uris: [GEMINI_REDIRECT] })).body.scope, undefined, "none named, none said");
  assert.equal((await door.register({ redirect_uris: [GEMINI_REDIRECT], scope: "openid drive" })).body.error, "invalid_client_metadata");
  for (const redirects of [["https://app.example/callback"], [GEMINI_REDIRECT, "https://app.example/callback"], ["https://oauth-redirect.googleusercontent.com.example/r/x"]])
    assert.equal((await door.register({ redirect_uris: redirects, scope: "openid slates:read" })).body.error, "invalid_client_metadata", String(redirects));
  const off = await googleDoor(t, { google: false });
  assert.equal((await off.register({ redirect_uris: [GEMINI_REDIRECT], scope: "openid slates:read" })).body.error, "invalid_client_metadata");
});

test("no other client's sign-in changes, with the address on or off", async (t) => {
  const elsewhere = "http://127.0.0.1:7777/callback";
  // Looks like Google's and is not: another host, another path, plain http, or the name in front of someone's own domain.
  const lookalikes = [
    "https://oauth-redirect.googleusercontent.com.example.com/r/x", "https://vertexaisearch.cloud.google.com/other",
    "https://oauth-redirect.googleusercontent.com/b/x", "https://lh3.googleusercontent.com/r/x",
  ];
  const seen = {};
  for (const google of [true, false]) {
    const door = await googleDoor(t, { google });
    const client = (await door.register({ client_name: "Another agent", redirect_uris: [elsewhere, ...lookalikes] })).body;
    const { resource: mcp, directoryResource: apps } = door.core.urls;
    const answers = [];
    for (const redirect of [elsewhere, ...lookalikes])
      for (const resource of [null, mcp, apps])
        for (const scope of [EVERYTHING, "slates:read slates:share", "openid slates:read", null]) {
          const { shown, refused } = await asks(door, client, { redirect, resource, scope });
          answers.push([redirect, resource && new URL(resource).pathname, scope, shown?.join(" ") ?? refused]);
        }
    seen[google] = answers;
    const of = (resource, scope) => answers.find((row) => row[0] === elsewhere && row[1] === resource && row[2] === scope)[3];
    for (const resource of [null, "/mcp"]) {
      assert.equal(of(resource, EVERYTHING), EVERYTHING, "a client that asks for them all is shown them all");
      assert.equal(of(resource, "openid slates:read"), "invalid_scope");
      assert.equal(of(resource, null), "slates:read slates:write slates:share");
    }
    // the other directories' address gives what it takes and no more, whoever asks (scripts/mcp-oauth.test.mjs)
    assert.equal(of("/mcp/apps", EVERYTHING), DIRECTORY_SCOPES.join(" "));
    assert.equal(of("/mcp/apps", "openid slates:read"), "slates:read");
    assert.equal(of("/mcp/apps", "slates:read slates:share"), "slates:read slates:share");
    // Google's own, naming /mcp itself, is one of /mcp's clients like any other
    const own = (await door.register()).body;
    assert.equal((await asks(door, own, { resource: mcp, scope: "slates:read slates:share" })).shown.join(" "), "slates:read slates:share");
    // and off, one that names no address is as it was before there was a /mcp/google
    if (!google) assert.equal((await asks(door, own, { resource: null, scope: EVERYTHING })).shown.join(" "), EVERYTHING);
    // their refresh tokens change on each use, as before
    const { body } = await door.exchange((await asks(door, client, { redirect: elsewhere, resource: null, scope: "slates:read" })).signed, secretOf(client));
    const next = await door.token({ grant_type: "refresh_token", refresh_token: body.refresh_token, ...secretOf(client) });
    assert.notEqual(next.body.refresh_token, body.refresh_token);
    const wider = await door.token({ grant_type: "refresh_token", refresh_token: next.body.refresh_token, scope: "slates:read slates:share", ...secretOf(client) });
    assert.equal(wider.body.error, "invalid_scope");
  }
  assert.deepEqual(seen.true, seen.false);
});

test("which addresses are Google's own", () => {
  for (const yes of [ENTERPRISE_REDIRECT, GEMINI_REDIRECT]) assert.equal(returnsToGoogle(yes), true, yes);
  for (const no of ["", "not an address", "http://vertexaisearch.cloud.google.com/oauth-redirect", "https://vertexaisearch.cloud.google.com:8443/oauth-redirect", "https://oauth-redirect.googleusercontent.com/r/", "https://evil.example/?https://oauth-redirect.googleusercontent.com/r/x"])
    assert.equal(returnsToGoogle(no), false, no);
});

// ---- the calls -------------------------------------------------------------------------------

const connected = async (t, { scope = "slates:read slates:write", ...options } = {}) => {
  const door = await googleDoor(t, options);
  const client = (await door.register()).body;
  const { body } = await door.exchange(await door.signIn(client, { scope }), { client_id: client.client_id, client_secret: client.client_secret });
  return { ...door, bearer: body.access_token };
};

test("a removal is held with its reason, changes nothing, and goes through once with what the answer gave", async (t) => {
  const { call, bearer, world } = await connected(t);
  const args = { shareId: "demo", revision: 0, noteIds: ["second"] };
  const held = (await call(bearer, "remove_notes", args)).said;
  assert.deepEqual(Object.keys(held).sort(), ["confirm", "expires", "idempotencyKey", "reasons", "status"]);
  assert.equal(held.status, "confirmation_required");
  assert.deepEqual(held.reasons, ["This removes notes or lines from the slate."]);
  assert.equal(world.slate("demo").nodes.length, 2);
  // agreeing to one change is not agreeing to another
  const other = await call(bearer, "remove_notes", { ...args, noteIds: ["welcome"], confirm: held.confirm, idempotencyKey: held.idempotencyKey });
  assert.notEqual(other.said?.outcome, "saved");
  assert.equal(world.slate("demo").nodes.length, 2);
  const again = (await call(bearer, "remove_notes", args)).said;
  const done = (await call(bearer, "remove_notes", { ...args, confirm: again.confirm, idempotencyKey: again.idempotencyKey })).said;
  assert.equal(done.outcome, "saved");
  assert.deepEqual(done.removed, ["second"]);
  assert.equal(world.slate("demo").nodes.length, 1);
});

test("removing a line is held too; the notes stay", async (t) => {
  const { call, bearer, world } = await connected(t);
  const args = { shareId: "demo", revision: 0, lines: [{ from: "welcome", to: "second" }] };
  const held = (await call(bearer, "disconnect_notes", args)).said;
  assert.equal(held.status, "confirmation_required");
  const done = (await call(bearer, "disconnect_notes", { ...args, confirm: held.confirm, idempotencyKey: held.idempotencyKey })).said;
  assert.deepEqual(done.disconnected, ["welcome->second"]);
  assert.equal(world.slate("demo").nodes.length, 2);
});

// Connecting, disconnecting, removing and changing with input that is right in itself: on another person's private slate and
// on another team's, nothing is found and nothing is changed, and an answer got on one's own slate opens neither.
for (const suggestions of [true, false]) test(`no tool reaches another person's private slate or another team's lines (${suggestions ? "edits wait" : "edits are saved at once"})`, async (t) => {
  const { call, bearer, world } = await connected(t, { suggestions });
  const drawn = world.slate("demo");
  const like = (more) => ({ ...structuredClone(drawn), lastSaved: 1000, ...more, options: { ...structuredClone(drawn.options), isPublic: false, isPrivate: true } });
  world.slates.push(like({ _id: "slate-private", shareId: "private", userId: "other" }), like({ _id: "slate-team", shareId: "otherteam", userId: "other", orgId: "org-elsewhere" }));
  const right = {
    connect_notes: { lines: [{ from: "second", to: "welcome" }] },
    disconnect_notes: { lines: [{ from: "welcome", to: "second" }] },
    remove_notes: { noteIds: ["second"] },
    change_notes: { notes: [{ id: "welcome", text: "Changed" }] },
    add_notes: { notes: [{ id: "fresh", text: "Added" }] },
  };
  const ownRevision = async () => (await call(bearer, "get_slate", { shareId: "demo" })).said.revision;
  // refused, and in the words a slate that does not exist gets: nobody learns that there is one
  const answerOf = async (name, args) => {
    const { said, result, error } = await call(bearer, name, args);
    assert.ok(error || result?.isError === true, `${name} is refused: ${JSON.stringify(said)}`);
    assert.match(JSON.stringify(error ?? said), args.confirm ? /no slate with that id|confirmation was used already/i : /no slate with that id/i, name);
    return { said, error };
  };
  const before = structuredClone(world.slates.filter((slate) => slate.userId === "other"));
  for (const [name, input] of Object.entries(right)) {
    // held first where it takes something away: the key that answer gives, for the slates that are not theirs
    const own = (await call(bearer, name, { shareId: "demo", revision: await ownRevision(), ...input })).said;
    assert.equal(own.error, undefined, `${name} takes this input: ${JSON.stringify(own)}`);
    assert.equal(own.status === "confirmation_required", ["disconnect_notes", "remove_notes"].includes(name), `${name}: ${JSON.stringify(own)}`);
    for (const shareId of ["private", "otherteam"]) {
      const revision = world.slate(shareId).revision ?? 0;
      for (const held of [{}, ...(own.confirm ? [{ confirm: own.confirm, idempotencyKey: own.idempotencyKey }] : [])]) {
        assert.deepEqual(await answerOf(name, { shareId, revision, ...input, ...held }), await answerOf(name, { shareId: "nosuchslate", revision, ...input, ...held }), `${name} on ${shareId}`);
      }
    }
  }
  for (const [name, input] of [["get_slate", {}], ["export_mermaid", {}], ["copy_slate", { name: "Mine" }], ["undo_my_edit", {}]]) {
    for (const shareId of ["private", "otherteam"]) assert.deepEqual(await answerOf(name, { shareId, ...input }), await answerOf(name, { shareId: "nosuchslate", ...input }), `${name} on ${shareId}`);
  }
  assert.deepEqual(world.slates.filter((slate) => slate.userId === "other"), before, "as they were");
  if (suggestions) assert.ok((await pendingOn(world)).every((action) => action.slateId === undefined || action.slateId === "slate-1"));
});

test("what can be put right is said in the result, in words that name no tool or field of ours", async (t) => {
  const { call, bearer } = await connected(t);
  await call(bearer, "change_notes", { shareId: "demo", revision: 0, notes: [{ id: "welcome", text: "Hello" }] });
  for (const [name, args, error, words] of [
    ["get_slate", {}, "invalid_request", /shareId is required/],
    ["get_slate", { shareId: "nope" }, "not_found", /no slate with that id/],
    ["get_slate", { shareId: "demo", include: "full" }, "invalid_request", /not a field/],
    ["add_notes", { shareId: "demo", revision: 1, notes: [{ id: "a", text: "x", x: 5 }] }, "invalid_request", /x or y alone/],
    ["add_notes", { shareId: "demo", revision: 1, notes: [{ id: "welcome", text: "x" }] }, "id_taken", /already has one of the ids/],
    ["change_notes", { shareId: "demo", revision: 1, notes: [{ id: "welcome" }] }, "invalid_request", /nothing to change/],
    ["change_notes", { shareId: "demo", revision: 0, notes: [{ id: "welcome", text: "Later" }] }, "slate_changed", /someone changed the same notes/],
    ["remove_notes", { shareId: "demo", revision: 1, noteIds: ["ghost"] }, "invalid_operation_plan", /Item 1 references notes that are not in the slate/],
    ["create_mermaid_diagram", { name: "S", mermaid: "sequenceDiagram\n A->>B: hi" }, "mermaid_unsupported", /./],
    ["undo_my_edit", { shareId: "many" }, null, /./],
    ["exec", { code: "return 1" }, "unknown_tool", /no tool with that name/],
    ["ask_agent", { shareId: "demo" }, "unknown_tool", /no tool with that name/],
    ["edit_slate", { shareId: "demo" }, "unknown_tool", /no tool with that name/],
  ]) {
    const { status, result, said } = await call(bearer, name, args);
    assert.equal(status, 200, name);
    if (error === null) continue;
    assert.equal(result.isError, true, name);
    assert.deepEqual(Object.keys(said), ["status", "error", "message"], name);
    assert.equal(said.error, error, `${name}: ${JSON.stringify(said)}`);
    assert.match(said.message, words, name);
    assert.doesNotMatch(said.message, /slates\.|get_slate|expectedRevision|exec|script|Operation/, name);
  }
});

test("what cannot be put right is Google's own error: past a limit, not allowed, failed, too slow, unavailable", async (t) => {
  const { call, bearer, world } = await connected(t);
  const run = world.registry.run.bind(world.registry);
  const answers = async (error) => {
    world.registry.run = async (principal, id, args) => (id === "exec.run" ? { body: { status: "failed", error, calls: [], logs: [] } } : run(principal, id, args));
    return (await call(bearer, "list_slates", {})).error;
  };
  assert.deepEqual(await answers({ code: "rate_limited", status: 429, message: "Too many requests." }), { code: GOOGLE_CODES.rateLimited, message: "Too many requests." });
  assert.equal((await answers({ code: "forbidden", status: 403, message: "You may not." })).code, GOOGLE_CODES.denied);
  // a plan refusal says what ran out, without a price or a way to buy
  const plan = await answers({ code: "allowance_used", status: 402, message: "Today's drafts are used up. Get Slatebox Pro for $8 a month." });
  assert.equal(plan.code, GOOGLE_CODES.denied);
  assert.equal(plan.message, "Today's drafts are used up.");
  assert.deepEqual(await answers({ code: "internal_error", status: 500, message: "secret detail" }), { code: GOOGLE_CODES.failed, message: "Slatebox could not complete the request." });
  assert.equal((await answers({ code: "timeout", message: "The script ran past its time limit." })).code, GOOGLE_CODES.tooSlow);
  assert.equal((await answers({ code: "exec_unavailable", status: 503, message: "Scripts cannot run." })).code, GOOGLE_CODES.unavailable);
  world.registry.run = async () => { throw new Error("boom: secret detail"); };
  assert.deepEqual((await call(bearer, "list_slates", {})).error, { code: GOOGLE_CODES.failed, message: "Slatebox could not complete the request." });
  assert.equal(googleRefusalWords({ message: "Read it with slates.get." }), "Slatebox refused this request.");
});

test("a connection that may only read is asked for editing, and never for more than this address takes", async (t) => {
  const { call, bearer, world } = await connected(t, { scope: "slates:read" });
  assert.equal((await call(bearer, "get_slate", { shareId: "demo" })).status, 200);
  const refused = await call(bearer, "change_notes", { shareId: "demo", revision: 0, notes: [{ id: "welcome", text: "No" }] });
  assert.equal(refused.status, 403);
  const challenge = refused.headers.get("www-authenticate");
  assert.match(challenge, /error="insufficient_scope"/);
  assert.match(challenge, /scope="slates:read slates:write"/);
  assert.match(challenge, /oauth-protected-resource\/mcp\/google"/);
  assert.equal(world.slate("demo").nodes[0].options.text, "Welcome!");
});

test("the flowchart, copy, undo and Mermaid tools answer what they made", async (t) => {
  const { call, bearer, world, origin, counted } = await connected(t);
  const flow = (await call(bearer, "create_flowchart", { name: "Orders", steps: "Placed -> Paid?\nPaid? ->|yes| Ship" })).said;
  assert.deepEqual(world.created[0].body, { kind: "diagram", brief: "Name: Orders\nPlaced -> Paid?\nPaid? ->|yes| Ship" });
  assert.equal(flow.name, "Orders");
  assert.equal(flow.notes, 3);
  const drawn = (await call(bearer, "create_mermaid_diagram", { name: "Flow", mermaid: "flowchart LR\n a[One] --> b[Two]" })).said;
  assert.equal(drawn.kind, "flowchart");
  assert.equal(drawn.notes, 2);
  const text = (await call(bearer, "export_mermaid", { shareId: drawn.shareId })).said;
  assert.match(text.mermaid, /flowchart LR/);
  const copy = (await call(bearer, "copy_slate", { shareId: "theirs", name: "Mine" })).said;
  assert.equal(copy.url, `${origin}/canvas/${copy.shareId}`);
  assert.equal(world.slate(copy.shareId).userId, "owner");
  assert.deepEqual((await call(bearer, "list_slates", { search: "demo" })).said.slates.map((slate) => Object.keys(slate).sort()), [["name", "shareId", "updated", "url", "visibility"]]);
  // counted by name, as every tool call is, and never what was asked
  assert.ok(counted.some((row) => row.tool === "create_flowchart" && row.surface === "mcp"));
  assert.doesNotMatch(JSON.stringify(counted), /Placed|Orders/);
});

// A flowchart is drawn by the operation the app runs (create-slate-api.mjs), from the name and the steps as one text.
test("a flowchart's name is its name: arrows, opening words and 120 characters draw no extra notes, and the answer says what was saved", async (t) => {
  const { call, bearer, world } = await connected(t);
  const steps = "Placed -> Paid?\nPaid? ->|yes| Ship it";
  const long = "Order handling from the first call to the last parcel, for every country we ship to, with refunds and returns included too";
  assert.ok(long.length > 120);
  for (const [name, saved] of [
    ["Lead -> Customer", "Lead to Customer"],
    ["Lead → Customer", "Lead to Customer"],
    ["Lead --> Trial => Customer", "Lead to Trial to Customer"],
    ["Customer <- Lead <-> Agent", "Customer to Lead to Agent"],
    ["-> Orders ->", "Orders"],
    ["Flowchart", "Flowchart"],
    ["Draw a flowchart", "Draw a flowchart"],
    ["Flowchart: Orders", "Flowchart: Orders"],
    ["Orders:", "Orders:"],
    ["Name: Orders", "Name: Orders"],
    ["1. Orders", "1. Orders"],
    ["- Orders", "- Orders"],
    ["# Orders", "# Orders"],
    ["Paid?", "Paid?"],
    ["Yes | No", "Yes / No"],
    ["Orders <new>", "Orders ‹new›"],
    ["  Orders\n  of  the\tday ", "Orders of the day"],
    ["Bestellungen für Zürich 日本 🚚", "Bestellungen für Zürich 日本 🚚"],
    [long.slice(0, 120), long.slice(0, 120)],
    [`${"a".repeat(119)}🚚`.slice(0, 120), "a".repeat(119)],
    ["a->".repeat(40), Array(40).fill("a").join(" to ").slice(0, 120).trim()],
  ]) {
    const { said } = await call(bearer, "create_flowchart", { name, steps });
    assert.equal(said.name, saved, JSON.stringify(name));
    const slate = world.slate(said.shareId);
    assert.equal(slate.options.name, saved, "the name on the slate");
    assert.deepEqual(slate.nodes.map((node) => node.options.text).sort(), ["Paid?", "Placed", "Ship it"], JSON.stringify(name));
    assert.equal(said.notes, 3);
  }
  for (const name of [" ", "->", "→ →"]) {
    const { said } = await call(bearer, "create_flowchart", { name, steps });
    assert.deepEqual([said.error, said.message], ["invalid_request", "name has no words in it."], JSON.stringify(name));
  }
});

test("the other new slates answer the name they were saved with", async (t) => {
  const { call, bearer, world } = await connected(t);
  for (const [tool, args] of [["create_mind_map", { outline: "Trip\n  Food" }], ["create_mermaid_diagram", { mermaid: "flowchart LR\n a --> b" }], ["copy_slate", { shareId: "demo" }]]) {
    for (const [name, saved] of [["  Lead ->  Customer\n", "Lead -> Customer"], ["x".repeat(200), "x".repeat(200)]]) {
      const { said } = await call(bearer, tool, { ...args, name });
      assert.equal(said.name, saved, tool);
      assert.equal(world.slate(said.shareId).options.name, saved, tool);
    }
    assert.equal((await call(bearer, tool, { ...args, name: "  " })).said.error, "invalid_request", tool);
  }
});

// ---- as Slatebox Cloud shows an agent's edits: suggestions, until a person keeps them ------------
const textsOf = (world, id = "demo") => Object.fromEntries(world.slate(id).nodes.map((node) => [node.options.id, node.options.text]));
const pendingOn = async (world, id = "slate-1") => (await world.deps.suggestions.list(id)).filter((action) => action.items.some((item) => item.state === "pending"));

test("on Slatebox Cloud an edit waits on the slate: it is saved when a person keeps it, and not before; a new slate is saved at once", async (t) => {
  const { call, bearer, world, decide } = await connected(t, { suggestions: true });
  const before = structuredClone(world.slate("demo").nodes);
  const added = (await call(bearer, "add_notes", { shareId: "demo", revision: 0, notes: [{ id: "idea", text: "Idea" }] })).said;
  assert.equal(added.outcome, "suggested");
  assert.deepEqual(world.slate("demo").nodes, before);
  assert.ok(!(await call(bearer, "get_slate", { shareId: "demo" })).said.notes.some((note) => note.id === "idea"), "a read shows what is saved");
  const [waiting] = await pendingOn(world);
  await decide("demo", "keep", waiting._id);
  assert.equal(textsOf(world).idea, "Idea");
  // a removal is held first, then waits as every edit does
  const removal = { shareId: "demo", revision: world.slate("demo").revision ?? 0, noteIds: ["idea"] };
  const held = (await call(bearer, "remove_notes", removal)).said;
  assert.equal(held.status, "confirmation_required");
  const removed = (await call(bearer, "remove_notes", { ...removal, confirm: held.confirm, idempotencyKey: held.idempotencyKey })).said;
  assert.equal(removed.outcome, "suggested");
  assert.equal(textsOf(world).idea, "Idea");
  const drawn = (await call(bearer, "create_flowchart", { name: "New", steps: "A -> B" })).said;
  assert.equal(world.slate(drawn.shareId).nodes.length, 2);
  assert.equal((await pendingOn(world, world.slate(drawn.shareId)._id)).length, 0);
});

test("undo on Slatebox Cloud: the newest edit still waiting is withdrawn, one at a time, and nothing is saved", async (t) => {
  const { call, bearer, world, decide } = await connected(t, { suggestions: true });
  const before = structuredClone(world.slate("demo"));
  await call(bearer, "add_notes", { shareId: "demo", revision: 0, notes: [{ id: "one", text: "One" }] });
  world.setClock(1000);
  await call(bearer, "change_notes", { shareId: "demo", revision: 0, notes: [{ id: "welcome", text: "Hello" }] });
  assert.equal((await pendingOn(world)).length, 2);
  world.setClock(2000);
  const first = (await call(bearer, "undo_my_edit", { shareId: "demo" })).said;
  assert.deepEqual([first.outcome, first.shareId, first.leftAsPeopleChangedIt], ["undone", "demo", 0]);
  const [left] = await pendingOn(world);
  assert.deepEqual(left.items.map((item) => item.nodeId), ["one"], "the change went, the older note still waits");
  assert.equal((await call(bearer, "undo_my_edit", { shareId: "demo" })).said.outcome, "undone");
  assert.equal((await pendingOn(world)).length, 0);
  assert.deepEqual(world.slate("demo"), before, "nothing was ever saved");
  // none left: said in words that fit, not as an edit "not made"
  const none = (await call(bearer, "undo_my_edit", { shareId: "demo" })).said;
  assert.deepEqual([none.error, none.message], ["nothing_to_undo", "This connection has no edit here that it may take back. The people on the slate can undo a saved edit there."]);
  // what a person kept is theirs: this connection does not take it back
  await call(bearer, "add_notes", { shareId: "demo", revision: 0, notes: [{ id: "kept", text: "Kept" }] });
  await decide("demo", "keep", (await pendingOn(world))[0]._id);
  assert.equal((await call(bearer, "undo_my_edit", { shareId: "demo" })).said.error, "nothing_to_undo");
  assert.equal(textsOf(world).kept, "Kept");
});

test("undo withdraws this connection's own suggestions only, and not while people paused agents", async (t) => {
  const { call, bearer, world, ...door } = await connected(t, { suggestions: true });
  const other = (await door.register({ client_name: "Another" })).body;
  const theirs = (await door.exchange(await door.signIn(other), secretOf(other))).body.access_token;
  await call(theirs, "add_notes", { shareId: "demo", revision: 0, notes: [{ id: "theirs", text: "Theirs" }] });
  assert.equal((await call(bearer, "undo_my_edit", { shareId: "demo" })).said.error, "nothing_to_undo");
  await call(bearer, "add_notes", { shareId: "demo", revision: 0, notes: [{ id: "mine", text: "Mine" }] });
  const owner = { kind: "person", userId: "owner", tokenId: null, tokenName: null };
  await world.deps.suggestions.pause("slate-1", true, owner);
  assert.equal((await call(bearer, "undo_my_edit", { shareId: "demo" })).said.error, "agents_paused");
  assert.equal((await pendingOn(world)).length, 2);
  await world.deps.suggestions.pause("slate-1", false, owner);
  assert.equal((await call(bearer, "undo_my_edit", { shareId: "demo" })).said.outcome, "undone");
  assert.deepEqual((await pendingOn(world)).map((action) => action.items[0].nodeId), ["theirs"]);
});

test("the same call on /mcp is still refused: only this address withdraws a suggestion", async (t) => {
  const { world } = await connected(t, { suggestions: true });
  const agent = await world.principalFor(["slates:read", "slates:write"]);
  await world.registry.run(agent, "slates.applyOperations", { shareId: "demo", expectedRevision: 0, plan: { message: "Add", operations: [{ kind: "add_nodes", count: 1, shape: "rectangle", text: "Idea" }] } });
  await assert.rejects(world.registry.run(agent, "slates.undo", { shareId: "demo" }), { status: 409 });
  assert.equal((await pendingOn(world)).length, 1);
});

test("undo where edits are saved at once: the notes go back to what they were, newest edit first, and a person's change since stays", async (t) => {
  for (const suggestions of [false, true]) {
    const { call, bearer, world, letEditDirectly } = await connected(t, { suggestions });
    const another = await world.principalFor(["slates:read", "slates:write"]);
    if (suggestions) await letEditDirectly("slate-1");
    const before = textsOf(world);
    const edit = async (name, args, at) => {
      world.setClock(at);
      const { said } = await call(bearer, name, { shareId: "demo", revision: world.slate("demo").revision ?? 0, ...args });
      assert.equal(said.outcome, "saved", JSON.stringify(said));
    };
    await edit("change_notes", { notes: [{ id: "welcome", text: "Hello" }, { id: "second", text: "Next" }] }, 1000);
    await edit("change_notes", { notes: [{ id: "second", text: "Third" }] }, 2000);
    assert.deepEqual(textsOf(world), { welcome: "Hello", second: "Third" });
    world.setClock(3000);
    assert.equal((await call(bearer, "undo_my_edit", { shareId: "demo" })).said.outcome, "undone");
    assert.deepEqual(textsOf(world), { welcome: "Hello", second: "Next" });
    // someone else rewrote one of the two notes: that one stays theirs
    await world.registry.run(another, "slates.applyOperations", {
      shareId: "demo", expectedRevision: world.slate("demo").revision, plan: { message: "Rename", operations: [{ kind: "update_nodes", target: { ids: ["welcome"] }, changes: { text: "Ada's words" } }] },
    });
    world.setClock(4000);
    const last = (await call(bearer, "undo_my_edit", { shareId: "demo" })).said;
    assert.deepEqual([last.outcome, last.leftAsPeopleChangedIt], ["undone", 1]);
    assert.deepEqual(textsOf(world), { welcome: "Ada's words", second: before.second });
    assert.equal((await call(bearer, "undo_my_edit", { shareId: "demo" })).said.error, "nothing_to_undo");
  }
});

test("undo of an added note removes it, so the person is asked first", async (t) => {
  const { call, bearer, world } = await connected(t);
  await call(bearer, "add_notes", { shareId: "demo", revision: 0, notes: [{ id: "extra", text: "Extra" }] });
  assert.equal(textsOf(world).extra, "Extra");
  const held = (await call(bearer, "undo_my_edit", { shareId: "demo" })).said;
  assert.equal(held.status, "confirmation_required");
  assert.deepEqual(held.reasons, ["This removes notes or lines from the slate."]);
  assert.equal(textsOf(world).extra, "Extra");
  const done = (await call(bearer, "undo_my_edit", { shareId: "demo", confirm: held.confirm, idempotencyKey: held.idempotencyKey })).said;
  assert.equal(done.outcome, "undone");
  assert.equal(textsOf(world).extra, undefined);
});

test("an edit left as a suggestion says so and never reads as saved; an undo says what stayed", () => {
  const answerOf = (name) => GOOGLE_TOOLS.find((tool) => tool.name === name).answer;
  const report = { created: ["a"], updated: [], deleted: [], connected: [], disconnected: [], warnings: ["Operation 2 matched no notes."] };
  assert.deepEqual(answerOf("add_notes")({ shareId: "s", revision: 3, outcome: "suggested", report, message: "Suggested on the slate: ..." }, {}, "https://app.slatebox.test"), {
    shareId: "s", url: "https://app.slatebox.test/canvas/s", outcome: "suggested", revision: 3, added: ["a"], warnings: ["Item 2 matched no notes."],
  });
  assert.deepEqual(answerOf("undo_my_edit")({ shareId: "s", revision: 4, message: "Undid your last edit.", undone: "run", left: [{ kind: "note", id: "a" }] }, {}, "https://app.slatebox.test"), {
    shareId: "s", url: "https://app.slatebox.test/canvas/s", outcome: "undone", revision: 4, leftAsPeopleChangedIt: 1,
  });
});

test("only POST, only this server's own pages, and no page for a browser", async (t) => {
  const { origin, rpc, bearer } = await connected(t);
  const get = await fetch(`${origin}/mcp/google`, { headers: { accept: "text/html", authorization: `Bearer ${bearer}` } });
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("allow"), "POST");
  assert.equal((await rpc("tools/list", undefined, { bearer, headers: { origin: "https://elsewhere.example" } })).status, 403);
  assert.ok((await rpc("prompts/list", undefined, { bearer })).body.error, "tools only");
  assert.ok((await rpc("resources/list", undefined, { bearer })).body.error, "tools only");
  assert.equal((await rpc("tools/list", undefined, { bearer: "sbo_wrong" })).status, 401);
  assert.equal(ENTERPRISE_REDIRECT, "https://vertexaisearch.cloud.google.com/oauth-redirect");
});
