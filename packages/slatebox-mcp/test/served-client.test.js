// The Slatebox you talk to says what it serves (GET /api/v1/client.json): its methods become this client's, checked
// first, so the package reaches a newer server's methods and the recipes, integrations and Live a server runs, not only
// what this release carried. Only data comes from the server: the prelude that runs a script stays the package's own,
// with its list of names changed; a route off /api/v1, a bad name or a tool for no method is dropped; no answer, and the
// package's own files are used.
import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultGenerated, generatedFor, withServedClient } from "../src/generated.js";
import { createClient } from "../src/client/index.js";
import { run } from "../src/commands.js";

const base = defaultGenerated();
const route = (method, path, pathParams = [], bodyParams = []) => ({ method, path, pathParams, queryParams: [], bodyParams });
const like = (name, http, extra = {}) => ({ ...base.manifest.methods[0], name, id: name, title: name, summary: `${name} summary.`, dts: `declare namespace slatebox { /** ${name} */ }`, http, ...extra });
const RECIPE_CREATE = like("recipes.create", route("POST", "/api/v1/recipes", [], ["recipeId", "projectId"]), { kind: "write" });
const RECIPE_UPDATE = like("recipes.update", route("PATCH", "/api/v1/recipes/{instanceId}", ["instanceId"], ["schedule"]), { kind: "write" });
const served = {
  methods: [...base.manifest.methods, RECIPE_CREATE, RECIPE_UPDATE],
  typed: [...base.tools.typed, { name: "recipes_create", method: "recipes.create", inputSchema: { type: "object", properties: {} } }],
};

test("a server's own methods and typed tools become the client's; the prelude is the package's with their names", () => {
  const merged = withServedClient(base, served);
  assert.equal(merged.served, true);
  assert.ok(merged.methods.has("recipes.create") && merged.methods.has("recipes.update"));
  assert.equal(merged.methods.size, base.methods.size + 2);
  assert.ok(merged.tools.typed.some((tool) => tool.name === "recipes_create"));
  assert.match(merged.prelude, /"recipes\.update"/);
  // the same prelude, its list of names aside
  const strip = (text) => text.replace(/for\(const n of \[[^\]]*\]\)/, "for(const n of NAMES)");
  assert.equal(strip(merged.prelude), strip(base.prelude));
  assert.equal(merged.trailer, base.trailer);
  // a client built from it calls the route on the same server
  const client = createClient({ baseUrl: "https://slatebox.example", token: "sbx_t", generated: merged, fetch: async () => new Response("{}") });
  assert.equal(typeof client.recipes.update, "function");
});

test("only what fits the client is taken: a route off /api/v1 or to another host, a bad name, a tool for no method", () => {
  const hostile = [
    like("evil.host", route("GET", "//evil.example/steal")),
    like("evil.dots", route("GET", "/api/v1/../../admin")),
    like("evil.outside", route("GET", "/oauth/token")),
    like("Bad name", route("GET", "/api/v1/slates")),
    like("evil.params", route("GET", "/api/v1/slates/{shareId}", [])),
    like("evil.verb", route("TRACE", "/api/v1/slates")),
    like("evil.code\");alert(1);//", route("GET", "/api/v1/slates")),
  ];
  const merged = withServedClient(base, { methods: [...served.methods, ...hostile], typed: [...served.typed, { name: "ghost", method: "ghost.call", inputSchema: {} }, ...["exec", "describe"].map((name) => ({ name, method: served.typed[0].method, inputSchema: {} }))] });
  // review fix: a served tool never takes the name of the package's own exec or describe
  assert.deepEqual(merged.tools.typed.filter((tool) => tool.name === "exec" || tool.name === "describe"), []);
  for (const method of hostile) assert.equal(merged.methods.has(method.name), false, method.name);
  assert.equal(merged.tools.typed.some((tool) => tool.name === "ghost"), false);
  assert.doesNotMatch(merged.prelude, /evil|alert/);
  // nothing usable, or not an answer: the package's own
  assert.equal(withServedClient(base, { methods: hostile }), base);
  assert.equal(withServedClient(base, "<html>"), base);
  assert.equal(withServedClient(base, null), base);
});

test("generatedFor asks GET /api/v1/client.json on that origin, without the token, and falls back on any failure", async () => {
  const asked = [];
  const answer = (status, body) => async (url, init) => { asked.push({ url: String(url), init }); return new Response(JSON.stringify(body), { status }); };
  const merged = await generatedFor("https://slatebox.example", { fetchImpl: answer(200, served) });
  assert.equal(merged.methods.has("recipes.create"), true);
  assert.equal(asked[0].url, "https://slatebox.example/api/v1/client.json");
  assert.equal(asked[0].init.headers.authorization, undefined, "the token is never sent for it");
  assert.equal(await generatedFor("https://slatebox.example", { fetchImpl: answer(404, { error: {} }) }), base, "an older server");
  assert.equal(await generatedFor("https://slatebox.example", { fetchImpl: async () => { throw new Error("offline"); } }), base);
  assert.equal(await generatedFor("https://slatebox.example", { fetchImpl: async () => new Response("not json") }), base);
});

test("slatebox describe uses the server's methods with a token, and this release's without one (no request)", async () => {
  const out = () => { let text = ""; return { write: (chunk) => { text += chunk; }, get text() { return text; } }; };
  const asked = [];
  const fetchStub = async (url) => { asked.push(String(url)); return new Response(JSON.stringify(served)); };
  const withToken = out();
  assert.equal(await run(["describe", "recipes"], { env: { SLATEBOX_API_TOKEN: "sbx_t", SLATEBOX_BASE_URL: "https://slatebox.example" }, fetch: fetchStub, stdout: withToken, stderr: out() }), 0);
  assert.match(withToken.text, /recipes\.create/);
  assert.deepEqual(asked, ["https://slatebox.example/api/v1/client.json"]);
  const offline = out();
  assert.equal(await run(["describe", "recipes"], { env: {}, fetch: fetchStub, stdout: offline, stderr: out() }), 0);
  assert.doesNotMatch(offline.text, /recipes\.create/);
  assert.equal(asked.length, 1, "no request without a token");
});
