// slatebox describe --served (conversational parity U6, 2026-12-04): the one describe that asks a server. It lists
// what your Slatebox serves (GET /api/v1/client.json, sent without the token): connect, import, save to, recipes and
// Live where it runs them. Plain describe stays offline (served-client.test.js); no answer falls back to this
// release's methods, and says so.
import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultGenerated } from "../src/generated.js";
import { run } from "../src/commands.js";

const base = defaultGenerated();
const route = (method, path, pathParams = [], bodyParams = []) => ({ method, path, pathParams, queryParams: [], bodyParams });
const like = (name, http, extra = {}) => ({ ...base.manifest.methods[0], name, id: name, title: name, summary: `${name} summary.`, dts: `declare namespace slatebox { /** ${name} */ }`, http, ...extra });
const served = {
  methods: [...base.manifest.methods, like("canva.designs", route("GET", "/api/v1/canva/designs"), { title: "Canva designs" }), like("places.list", route("GET", "/api/v1/places"), { title: "List what connected agents offer in a Slatebox menu" })],
  typed: base.tools.typed,
};
const out = () => { let text = ""; return { write: (chunk) => { text += chunk; }, get text() { return text; } }; };

test("describe --served lists what the server serves, asked without the token, at the base URL", async () => {
  const asked = [];
  const fetchStub = async (url, init) => { asked.push({ url: String(url), init }); return new Response(JSON.stringify(served)); };
  const stdout = out();
  const stderr = out();
  const env = { SLATEBOX_API_TOKEN: "sbx_t", SLATEBOX_BASE_URL: "https://slatebox.example" };
  assert.equal(await run(["describe", "--served"], { env, fetch: fetchStub, stdout, stderr }), 0);
  assert.match(stdout.text, /canva\.designs/);
  assert.equal(stderr.text, "");
  assert.doesNotMatch(stdout.text, /undefined/, "every line has its title, tool-only methods included");
  assert.equal(asked.length, 1);
  assert.equal(asked[0].url, "https://slatebox.example/api/v1/client.json");
  assert.equal(asked[0].init.headers.authorization, undefined, "the token is never sent for it");
  // --base-url names another Slatebox
  const other = out();
  assert.equal(await run(["describe", "--served", "--base-url", "https://other.example", "--method", "places.list"], { env: {}, fetch: fetchStub, stdout: other, stderr: out() }), 0);
  assert.equal(asked[1].url, "https://other.example/api/v1/client.json");
  assert.match(other.text, /places\.list/);
});

test("describe --served with no answer lists this release's methods and says so", async () => {
  const stdout = out();
  const stderr = out();
  assert.equal(await run(["describe", "--served"], { env: {}, fetch: async () => { throw new Error("offline"); }, stdout, stderr }), 0);
  assert.match(stderr.text, /did not say what it serves/);
  assert.doesNotMatch(stdout.text, /canva\.designs/);
  assert.match(stdout.text, /slates\.get/);
});

test("--served goes with describe; --base-url goes with exec or describe --served", async () => {
  for (const argv of [["exec", "-e", "1", "--served"], ["describe", "--base-url", "https://slatebox.example"]]) {
    const stderr = out();
    assert.equal(await run(argv, { env: {}, fetch: async () => { throw new Error("nothing is sent"); }, stdout: out(), stderr }), 2, argv.join(" "));
  }
});
