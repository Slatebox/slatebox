// The package's describe is a port of the app's describeClient (the hosted /mcp describe):
// for the same input both answer the same, so an agent learns the same client either way.
import assert from "node:assert/strict";
import test from "node:test";
import { describe as describeLocal, describeClient, DESCRIBE_BUDGET, DESCRIBE_INDEX_BUDGET, DESCRIBE_INCLUDES, DESCRIBE_NEXT } from "../src/describe.js";
import { defaultGenerated } from "../src/generated.js";

const hosted = await import(new URL("../../../web/app/server/actions/client-render.mjs", import.meta.url));
const { DESCRIBE_INCLUDES: hostedIncludes } = await import(new URL("../../../web/app/server/actions/exec-schemas.mjs", import.meta.url));
const generated = defaultGenerated();
const size = (value) => JSON.stringify(value).length;

test("local describe answers exactly as the hosted describe does", async () => {
  for (const input of [{}, { methods: ["slates.applyOperations"] }, { methods: ["slates.get", "slates.create"] },
    { query: "invitation" }, { q: "invitation" }, { query: "preview save" }, { query: "nothing-matches" }, { methods: ["apiTokens.create"] },
    { area: "slates" }, { area: "comments" }, { area: "learn" }, { area: "ai.prompts" }, { area: "slates", q: "mermaid" }, { area: "nope" }]) {
    assert.deepEqual(await describeLocal(input, { generated }), hosted.describeClient(generated.manifest, input), JSON.stringify(input));
    assert.deepEqual(describeClient(generated.manifest, input), hosted.describeClient(generated.manifest, input));
  }
  const instance = { view: "account", canvas: { ops: [] } };
  for (const input of [{ include: ["instance"] }, { area: "instance" }, { area: "comments", include: ["instance"] }])
    assert.deepEqual(describeClient(generated.manifest, input, { instance }), hosted.describeClient(generated.manifest, input, { instance }), JSON.stringify(input));
});

test("the package's describe constants are the app's", () => {
  assert.equal(DESCRIBE_BUDGET, hosted.DESCRIBE_BUDGET);
  assert.equal(DESCRIBE_INDEX_BUDGET, hosted.DESCRIBE_INDEX_BUDGET);
  assert.equal(DESCRIBE_NEXT, hosted.DESCRIBE_NEXT);
  assert.deepEqual(DESCRIBE_INCLUDES, hostedIncludes);
});

test("the index is short and names every method; detail stays within the budget", async () => {
  const index = await describeLocal({}, { generated });
  assert.ok(size(index) < DESCRIBE_INDEX_BUDGET, String(size(index)));
  assert.equal(index.methods, undefined);
  assert.equal(index.instance, undefined);
  const named = index.areas.flatMap((area) => Object.keys(area.methods));
  assert.deepEqual(named.sort(), generated.manifest.methods.map((m) => m.name).sort());
  for (const area of index.areas) assert.ok(area.purpose, area.area);
  for (const area of index.areas) {
    const detail = await describeLocal({ area: area.area }, { generated });
    assert.ok(size(detail) <= DESCRIBE_BUDGET, `${area.area} ${size(detail)}`);
    assert.equal(detail.methods.length + (detail.more?.length ?? 0), Object.keys(area.methods).length, area.area);
  }
});

test("the instance is read only when asked for", async () => {
  let reads = 0;
  const instance = async () => { reads += 1; return { view: "account" }; };
  const gen = { ...generated, methods: new Map([...generated.methods, ["instance.describe", {}]]) };
  assert.equal((await describeLocal({}, { generated: gen, instance })).instance, undefined);
  assert.equal((await describeLocal({ q: "slate" }, { generated: gen, instance })).instance, undefined);
  assert.equal(reads, 0);
  assert.deepEqual((await describeLocal({ include: ["instance"] }, { generated: gen, instance })).instance, { view: "account" });
  assert.deepEqual((await describeLocal({ area: "instance" }, { generated: gen, instance })).instance, { view: "account" });
  assert.equal(reads, 2);
});

test("describe refuses input its schema does not allow", async () => {
  for (const input of [{ extra: 1 }, { query: 3 }, { q: 3 }, { query: "x".repeat(201) }, { area: "x".repeat(81) }, { methods: "slates.get" },
    { methods: Array(13).fill("slates.get") }, { include: ["everything"] }, { include: "instance" }]) {
    await assert.rejects(() => describeLocal(input, { generated }), (e) => e.code === "invalid_request", JSON.stringify(input));
  }
});
