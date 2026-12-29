// The generated exec client: which actions it binds, the contract a bound action must meet,
// the declarations an agent reads, the exec tool description budget, describe, and the guest
// prelude's behaviour. No Meteor, no network.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import { createAppRegistry, actions as baseActions, components as appComponents } from "../web/app/server/actions/index.mjs";
import { createRegistry, defineAction } from "../web/app/server/actions/registry.mjs";
import { API_TOKEN_SCOPES } from "../web/app/server/api-token-core.mjs";
import { boundActions, NEVER_BOUND } from "../web/app/server/actions/exec-binding.mjs";
import {
  ALWAYS_NAMED, namesOnly, bigLine, buildClientManifest, compactLine, describeClient, wantsInstance, DESCRIBE_BUDGET, DESCRIBE_INDEX_BUDGET, DESCRIPTION_BUDGET, execDescription, renderClientFiles,
  renderDeclarations, renderExecTool, renderPrelude, RESERVED_WORDS, TOOL_ONLY_TOOLSETS, wrapScript,
} from "../web/app/server/actions/client-render.mjs";
import { methodsOfArea } from "../packages/slatebox-mcp/src/describe.js";
import { AREA_PURPOSES } from "../web/app/server/actions/agent-surface.mjs";
import { isHeld, isTyped } from "./held-tools.mjs";

const registry = createAppRegistry();
// Restated (3D on by default, 2026-12-25): a server's actions are the registry's, 3D's included, not the base list alone.
const appActions = registry.list();
assert.deepEqual(appActions.map((a) => a.id).filter((id) => !baseActions.some((a) => a.id === id)).sort(), ["presentations.setLift", "solids.check", "solids.export", "solids.picture"]);
const manifest = buildClientManifest(registry);
const AsyncFunction = (async () => {}).constructor;

// Runs the prelude + code the way a runner does, with a fake bridge.
async function runGuest(code, call = async (name, input) => ({ ok: true, value: { name, input } })) {
  const source = wrapScript(renderPrelude(manifest), code);
  return new AsyncFunction("__slatebox", source)({ call });
}

const writeAction = (overrides = {}) => defineAction({
  id: "things.write", title: "Write a thing", description: "Writes.", toolset: "things", kind: "write",
  scope: "slates:write", principals: ["agent"], mounts: { http: { method: "POST", path: "/things" } },
  input: { type: "object", properties: { name: { type: "string" } }, additionalProperties: false },
  output: { type: "object", properties: { ok: { type: "boolean" } } }, handler: () => ({}),
  ...overrides,
});
const registryWith = (...extra) =>
  createRegistry({ actions: [...appActions, ...extra], components: appComponents, scopes: API_TOKEN_SCOPES });

test("a method exists for each HTTP action an agent may call, except token management, exec itself, team moves, the activity log and the automation apps' presentation route", () => {
  const expected = appActions
    .filter((a) => a.mounts.http && a.principals.includes("agent"))
    .filter((a) => !/^apiTokens\./.test(a.id) && !/^exec\./.test(a.id) && !/^teamMove\./.test(a.id) && a.id !== "presentations.createForSlate" && !/^audit\./.test(a.id))
    .map((a) => a.id)
    // the client's own order (accounts.turnedOff before accounts.turnOn)
    .sort((a, b) => a.localeCompare(b));
  assert.deepEqual(manifest.methods.map((m) => m.name), expected);
  assert.ok(expected.includes("slates.applyOperations"));
  assert.equal(manifest.methods.some((m) => m.name.startsWith("apiTokens.")), false, "no token management in client.json");
  assert.equal(manifest.methods.some((m) => m.name.startsWith("exec.")), false, "no recursion");
  assert.ok(NEVER_BOUND.some((rule) => rule.test("apiTokens.create")));
  // A move uploads an archive's bytes, which no script can send (exec-binding.mjs).
  assert.ok(NEVER_BOUND.some((rule) => rule.test("teamMove.start")));
  // Restated (full parity, owner 2026-12-21): photos and found pictures are ordinary work, so a script has them. A photo is
  // sent by its public address; their typed tools wait for the directory review (scripts/held-tools.mjs).
  for (const id of ["slates.addPhoto", "pictures.search", "slates.addPicture"]) {
    assert.ok(expected.includes(id), id);
    assert.equal(registry.get(id).heldTool, true, id);
  }
  assert.equal(manifest.methods.some((m) => m.name.startsWith("teamMove.")), false, "no team moves in client.json");
  // The activity log is the team admin's record, pulled by a SIEM; a script never carries it into a model.
  assert.ok(NEVER_BOUND.some((rule) => rule.test("audit.list")));
  assert.equal(manifest.methods.some((m) => m.name.startsWith("audit.")), false, "no activity log in client.json");
  // POST /slates/{shareId}/presentation stays for the Zapier and Make apps; a script has presentations.create for it.
  assert.ok(NEVER_BOUND.some((rule) => rule.test("presentations.createForSlate")));
  assert.ok(manifest.methods.some((m) => m.name === "presentations.create"));
  assert.deepEqual(boundActions(registry).map((a) => a.id).sort((a, b) => a.localeCompare(b)), expected);
  // A DDP-only action is not reachable from a script until it has a route.
  const ddpOnly = defineAction({ ...writeAction(), id: "things.local", principals: ["person"], mounts: { ddp: true }, idempotency: "optional" });
  assert.equal(buildClientManifest(registryWith(ddpOnly)).methods.some((m) => m.name === "things.local"), false);
});

test("an action added later appears in the client without touching the renderer", () => {
  const later = writeAction({ idempotency: "optional", modes: ["save", "preview"] });
  const next = buildClientManifest(registryWith(later));
  const method = next.methods.find((m) => m.name === "things.write");
  assert.ok(method);
  assert.deepEqual(method.modes, ["save", "preview"]);
  // Restated (agent teammates): the index is compact so every method fits the budget. mode is
  // not listed per method; the rules say any write previews with mode "preview".
  assert.match(method.index, /^things\.write\(\{name\?\}\): Write a thing$/);
  assert.match(method.dts, /declare namespace slatebox\.things \{/);
  assert.match(method.dts, /function write\(input: \{/);
});

test("a bound write without an idempotency policy fails the generator and names the action", () => {
  assert.throws(() => buildClientManifest(registryWith(writeAction())), /Action things\.write: a write bound into the exec client must declare idempotency/);
});

test("a bound action whose output is not an object with properties fails the generator", () => {
  const bad = writeAction({ idempotency: "optional", output: { type: "array", items: { type: "string" } } });
  assert.throws(() => buildClientManifest(registryWith(bad)), /Action things\.write: a bound action's output must be an object/);
  // A nested bare object is allowed (rendered as a record).
  const nested = writeAction({ idempotency: "optional", output: { type: "object", properties: { extra: { type: "object" } } } });
  const method = buildClientManifest(registryWith(nested)).methods.find((m) => m.name === "things.write");
  assert.match(method.dts, /extra\?: Record<string, unknown>;/);
});

test("a recursive schema fails the generator", () => {
  const loop = writeAction({ idempotency: "optional", input: { type: "object", properties: { node: { $ref: "#/components/schemas/Loop" } }, additionalProperties: false } });
  const reg = createRegistry({
    actions: [...appActions, loop], scopes: API_TOKEN_SCOPES,
    components: { ...appComponents, Loop: { type: "object", properties: { child: { $ref: "#/components/schemas/Loop" } } } },
  });
  assert.throws(() => buildClientManifest(reg), /Recursive schema #\/components\/schemas\/Loop/);
});

test("the declarations keep the registry's named types and put mode in the input", () => {
  const dts = renderDeclarations(manifest);
  const apply = manifest.methods.find((m) => m.name === "slates.applyOperations");
  // (Restated 2026-11-22, library merged onto connected cards: the plan takes the library's
  // WorkshopEditsPlan, WorkshopUndoPlan and AddComponentPlan beside main's WorkshopLinePlan.)
  // Restated (board reshape in place, 2026-12-06): applyOperations takes a WorkshopReshapePlan too (reshape a board by chat).
  // Restated (a board can be deleted, 2026-12-29): and a DeleteBoardPlan.
  assert.match(apply.dts, /plan: CanvasPlan \| WorkshopEditsPlan \| WorkshopUndoPlan \| WorkshopMovePlan \| PresentationOrderPlan \| WorkshopLinePlan \| WorkshopReshapePlan \| MapAuthoringPlan \| AddComponentPlan \| DeleteBoardPlan;/);
  assert.match(apply.dts, /mode\?: "save" \| "preview";/);
  assert.match(apply.dts, /@scope slates:write @modes save\|preview @destructive/);
  assert.deepEqual(apply.types, ["AddComponentPlan", "CanvasPlan", "DeleteBoardPlan", "MapAuthoringPlan", "PresentationOrderPlan", "Workshop", "WorkshopEditsPlan", "WorkshopLinePlan", "WorkshopMovePlan", "WorkshopReshapePlan", "WorkshopUndoPlan"]);
  assert.match(dts, /^interface CanvasPlan \{/m);
  assert.match(dts, /^interface Workshop \{/m);
  assert.match(dts, /declare class SlateboxError extends Error/);
  assert.equal(/idempotencyKey/i.test(dts), false, "keys are derived; no idempotencyKey in the guest API");
  const get = manifest.methods.find((m) => m.name === "slates.get");
  // Restated (wave 2, P07): the read takes note selection and paging.
  // Restated (agent teammates): past four optional fields the index shows "…"; the declaration
  // keeps every one, paging included.
  assert.equal(get.index, "slates.get({shareId,include?,fields?,ids?,…}): Read a slate");
  for (const field of ["within", "groupId", "q", "match", "limit", "cursor"]) assert.match(get.dts, new RegExp(`\\b${field}\\?:`), field);
  assert.deepEqual(get.modes, []);
  // Every type a method names is declared.
  for (const method of manifest.methods) for (const name of method.types) assert.ok(manifest.types[name], name);
});

// types: [] and typeRoots: [] keep the check to the declarations alone: automatic @types discovery walks up
// from the checkout and picks up any ~/node_modules/@types it meets (2026-12-11: two Mac-only failures).
test("the declarations are valid TypeScript (checked when TypeScript is installed)", async (t) => {
  let ts;
  try { ts = createRequire(import.meta.url)("typescript"); } catch { return t.skip("typescript is not installed here"); }
  const host = ts.createCompilerHost({ noEmit: true, strict: true, lib: ["lib.es2022.d.ts"], types: [], typeRoots: [] });
  const files = { "/slatebox.d.ts": renderDeclarations(manifest) };
  const read = host.readFile.bind(host);
  host.readFile = (name) => files[name] ?? read(name);
  host.fileExists = ((exists) => (name) => name in files || exists(name))(host.fileExists.bind(host));
  host.getSourceFile = ((get) => (name, lang) => name in files ? ts.createSourceFile(name, files[name], lang) : get(name, lang))(host.getSourceFile.bind(host));
  const program = ts.createProgram(["/slatebox.d.ts"], { noEmit: true, strict: true, lib: ["lib.es2022.d.ts"], types: [], typeRoots: [] }, host);
  const diagnostics = ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
  assert.deepEqual(diagnostics, []);
});

// 2026-12-03: methods named by reserved words (slates.delete, projects.delete, team.export, library.export,
// infographics.export, walkthroughs.delete) were declared as `function delete(...)`, which is not TypeScript; the test
// above skipped wherever TypeScript was not installed, so no sweep saw it. Checked here without TypeScript too.
test("a method named by a reserved word is declared under a stand-in and exported as itself", async (t) => {
  const reserved = manifest.methods.filter((m) => RESERVED_WORDS.has(m.name.slice(m.name.lastIndexOf(".") + 1)));
  assert.ok(reserved.some((m) => m.name === "slates.delete") && reserved.some((m) => m.name === "team.export"), reserved.map((m) => m.name).join());
  for (const method of manifest.methods) {
    const fn = method.name.slice(method.name.lastIndexOf(".") + 1);
    if (RESERVED_WORDS.has(fn)) {
      assert.ok(method.dts.includes(`\n  function ${fn}_(input: `), method.name);
      assert.ok(method.dts.endsWith(`\n  export { ${fn}_ as ${fn} };\n}`), method.name);
    } else {
      assert.ok(method.dts.includes(`\n  function ${fn}(input: `), method.name);
      assert.ok(!method.dts.includes("\n  export {"), method.name);
    }
  }
  let ts;
  try { ts = createRequire(import.meta.url)("typescript"); } catch { return t.skip("typescript is not installed here"); }
  // a script calls slatebox.slates.delete by its own name; the stand-in is not part of slatebox.slates
  const files = {
    "/slatebox.d.ts": renderDeclarations(manifest),
    "/use.ts": '/// <reference path="/slatebox.d.ts" />\nexport async function f() { await slatebox.slates.delete({ shareId: "a" } as any); await slatebox.team.export({} as any); }\n',
    "/stand-in.ts": '/// <reference path="/slatebox.d.ts" />\nexport const g = () => slatebox.slates.delete_;\n',
  };
  const options = { noEmit: true, strict: true, lib: ["lib.es2022.d.ts"], types: [], typeRoots: [] };
  const host = ts.createCompilerHost(options);
  const read = host.readFile.bind(host);
  host.readFile = (name) => files[name] ?? read(name);
  host.fileExists = ((exists) => (name) => name in files || exists(name))(host.fileExists.bind(host));
  host.getSourceFile = ((get) => (name, lang) => name in files ? ts.createSourceFile(name, files[name], lang) : get(name, lang))(host.getSourceFile.bind(host));
  const diagnosticsOf = (root) => ts.getPreEmitDiagnostics(ts.createProgram([root], options, host)).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
  assert.deepEqual(diagnosticsOf("/use.ts"), []);
  assert.ok(diagnosticsOf("/stand-in.ts").some((m) => /delete_/.test(m)), "the stand-in is not part of slatebox.slates");
});

test("the exec description stays within 3,500 characters and sends the rest to describe", () => {
  const tool = renderExecTool(manifest);
  assert.ok(tool.exec.description.length <= DESCRIPTION_BUDGET, `${tool.exec.description.length}`);
  // Every method stays named in the description: its own line, or, once every line no longer fits, its
  // namespace's one line (the busiest namespaces first; the canvas methods, slates.*, keep theirs longest).
  // Restated (AI control S2): the admin toolset's methods are in describe instead (spec 4), never in the description.
  // Restated (send feedback): a tool-only toolset's methods (TOOL_ONLY_TOOLSETS: feedback.send) are typed tools and in
  // describe, never lines of the description: an agent calls send_feedback on its own, never inside a canvas script.
  // Restated (agent surface 2026-12-14): trash and exports (ALWAYS_NAMED) are tool-only but always named in one line, and
  // a folded namespace may fold further to its count and the describe call that lists it (bigLine).
  const namespaceOf = (name) => name.slice(0, name.lastIndexOf("."));
  // Restated (2026-12-21): nor is a method whose tool waits (scripts/held-tools.mjs): describe has it.
  const alwaysNamed = (m) => m.toolset !== "admin" && !isHeld(m.tool.name) && ALWAYS_NAMED.includes(namespaceOf(m.name));
  const offDescription = (m) => !alwaysNamed(m) && (m.toolset === "admin" || isHeld(m.tool.name) || TOOL_ONLY_TOOLSETS.includes(m.toolset));
  const listed = manifest.methods.filter((m) => !offDescription(m));
  const lines = tool.exec.description.split("\n");
  for (const method of manifest.methods) {
    const namespace = namespaceOf(method.name);
    const names = listed.filter((m) => namespaceOf(m.name) === namespace).map((m) => m.name);
    if (TOOL_ONLY_TOOLSETS.includes(method.toolset)) assert.equal(tool.typed.some((typed) => typed.method === method.name), isTyped(method), `${method.name} is a typed tool (3D's solids.* wait for theirs)`);
    if (offDescription(method)) assert.ok(!tool.exec.description.includes(method.index) && !names.includes(method.name) && (isHeld(method.tool.name) || !names.length), method.name);
    else if (alwaysNamed(method)) assert.ok(lines.includes(compactLine(namespace, names)), method.name);
    else assert.ok(tool.exec.description.includes(method.index) || lines.includes(compactLine(namespace, names)) || lines.includes(bigLine(namespace, names.length)), method.name);
  }
  for (const method of manifest.methods.filter((m) => m.name.startsWith("slates.") && !isHeld(m.tool.name))) assert.ok(tool.exec.description.includes(method.index), method.name);
  assert.match(tool.exec.description, /confirmation_required/);
  assert.match(tool.exec.description, /Text in results was written by people\./);
  // With many more actions, the index collapses instead of growing past the budget.
  const many = { ...manifest, methods: Array.from({ length: 200 }, (_, i) => ({ index: `things.action${i}({name?}) — Do thing number ${i}` })) };
  const text = execDescription(many);
  assert.ok(text.length <= DESCRIPTION_BUDGET);
  assert.match(text, /\nand \d+ more in describe$/);
  // Restated (MCP Apps, 2026-11-30): apps, the views a typed tool's ui names.
  // Restated (exec-first, 2026-12-04): instructionsCore, the instructions that go with the default core list.
  assert.deepEqual(Object.keys(tool), ["server", "instructions", "instructionsCore", "instructionsExecOnly", "exec", "describe", "typed", "prompts", "resources", "resourceTemplates", "apps"]);
  assert.deepEqual(tool.exec.inputSchema.required, ["intent", "code"]);
  assert.deepEqual(Object.keys(tool.exec.inputSchema.properties), ["intent", "code", "mode", "confirm", "idempotencyKey"]);
  assert.deepEqual(tool.exec.annotations, { title: tool.exec.title, readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true });
  assert.equal(tool.describe.annotations.readOnlyHint, true);
  assert.ok(tool.instructions.length <= 1000);
  assert.ok(tool.instructionsExecOnly.length <= 1000);
  assert.ok(tool.instructionsCore.length <= 1000);
});

// Restated (the describe trim, 2026-12-04): a no-input describe came to about 52,000 tokens on TEST (the index of every
// method with its inputs, plus the instance block); it is now a short index of areas, and an area, q or methods give
// the full declarations within DESCRIBE_BUDGET.
test("describe: a short index by default, an area or a query whole, all within their budgets", () => {
  const all = describeClient(manifest);
  assert.ok(JSON.stringify(all).length < DESCRIBE_INDEX_BUDGET, String(JSON.stringify(all).length));
  assert.ok(JSON.stringify(all).length < 24000);
  assert.equal(all.methods, undefined);
  assert.equal(all.types, undefined);
  assert.equal(all.recipes.length, 3);
  assert.equal(all.limits.callsPerScript, 64);
  assert.match(all.next, /describe\(\{ area \}\)/);
  // Restated (room in the index, 2026-12-28): every method is named once, under its area, those an agent seldom needs
  // (namesOnly) without their titles; every area says what it is for
  const named = all.areas.flatMap(methodsOfArea);
  assert.deepEqual(named.map(([name]) => name).sort(), manifest.methods.map((m) => m.name).sort());
  for (const [name, title] of named) assert.equal(title, namesOnly(name) ? undefined : manifest.methods.find((m) => m.name === name).title, name);
  for (const area of all.areas) assert.ok(area.purpose && AREA_PURPOSES[area.area] === area.purpose, area.area);
  for (const area of all.areas) for (const [name] of methodsOfArea(area)) assert.ok(name === area.area || name.startsWith(area.area + "."), name);
  assert.deepEqual(Object.keys(manifest.areas), all.areas.map((area) => area.area));
  const one = describeClient(manifest, { methods: ["slates.applyOperations"] });
  assert.equal(one.methods.length, 1);
  assert.match(one.methods[0].dts, /function applyOperations/);
  assert.match(one.types, /interface CanvasPlan/);
  assert.equal(one.recipes, undefined);
  assert.ok(one.errors.some((e) => e.code === "confirmation_required"));
  const found = describeClient(manifest, { query: "invitation" });
  assert.ok(found.methods.length >= 1 && found.methods.length <= 12);
  // Restated (2026-12-21): or in the words people ask for it by (an invitation is also a thing to design).
  assert.ok(found.methods.every((m) => /invit/i.test(m.name + m.title + m.summary + (manifest.methods.find((x) => x.name === m.name).words ?? ""))));
  assert.deepEqual(describeClient(manifest, { q: "invitation" }), found);
  const comments = describeClient(manifest, { area: "comments" });
  assert.deepEqual(comments.methods.map((m) => m.name), manifest.methods.filter((m) => m.name.startsWith("comments.")).map((m) => m.name));
  assert.ok(comments.methods.every((m) => m.dts && m.summary === manifest.methods.find((x) => x.name === m.name).summary));
  const prompts = describeClient(manifest, { area: "ai.prompts" });
  assert.ok(prompts.methods.length && prompts.methods.every((m) => m.name.startsWith("ai.prompts.")));
  assert.deepEqual(describeClient(manifest, { area: "slates", q: "mermaid" }).methods.map((m) => m.name).sort(),
    manifest.methods.filter((m) => m.name.startsWith("slates.") && /mermaid/i.test(m.name + " " + m.title + " " + m.summary)).map((m) => m.name).sort());
  assert.match(describeClient(manifest, { area: "nope" }).next, /There is no area nope\. Areas: account, /);
  // every area within the budget, whole or with the rest named in more
  for (const area of all.areas) {
    const detail = describeClient(manifest, { area: area.area });
    assert.ok(JSON.stringify(detail).length <= DESCRIBE_BUDGET, area.area);
    assert.deepEqual([...detail.methods.map((m) => m.name), ...(detail.more ?? [])].sort(), methodsOfArea(area).map(([name]) => name).sort(), area.area);
    if (detail.more) assert.match(detail.next, /more did not fit/);
  }
  for (const out of [one, found, comments, prompts]) assert.ok(JSON.stringify(out).length <= DESCRIBE_BUDGET);
});

test("describe gives the instance only when asked for", () => {
  const instance = { contract: "1.0" };
  assert.equal(describeClient(manifest, {}, { instance }).instance, undefined);
  assert.equal(describeClient(manifest, { area: "slates" }, { instance }).instance, undefined);
  assert.deepEqual(describeClient(manifest, { include: ["instance"] }, { instance }).instance, instance);
  assert.deepEqual(describeClient(manifest, { area: "instance" }, { instance }).instance, instance);
  assert.deepEqual(describeClient(manifest, { area: "instance" }, { instance }).methods.map((m) => m.name), ["instance.describe"]);
  assert.equal(wantsInstance({}), false);
  assert.equal(wantsInstance({ q: "instance" }), false);
  assert.equal(wantsInstance({ include: ["instance"] }), true);
});

test("a detailed describe gives each method whole: title, summary, kind, flags, scope, modes, declaration", () => {
  const detailed = describeClient(manifest, { methods: ["slates.copy"] }).methods[0];
  const whole = manifest.methods.find((m) => m.name === "slates.copy");
  assert.deepEqual([detailed.title, detailed.summary, detailed.kind, detailed.modes, detailed.dts, detailed.index], ["Copy slate", whole.summary, "write", ["save"], whole.dts, undefined]);
  assert.deepEqual(detailed.flags, ["write"]);
});

test("the guest prelude is one line, so the caller's code starts on line 2", () => {
  const prelude = renderPrelude(manifest);
  assert.equal(prelude.includes("\n"), false);
  assert.equal(wrapScript(prelude, "return 1").split("\n")[1], "return 1");
});

test("the guest client takes one plain object, returns values and throws SlateboxError", async () => {
  const seen = [];
  const call = async (name, input) => {
    seen.push([name, input]);
    if (name === "slates.get") return { ok: true, value: { shareId: input.shareId } };
    return { ok: false, error: { code: "move_refused", status: 409, message: "No.", details: { legalLaneIds: ["a"] } } };
  };
  const ok = await runGuest('const s = await slatebox.slates.get({ shareId: "demo" }); console.log("read", s); return s;', call);
  assert.deepEqual(ok, { ok: true, json: '{"shareId":"demo"}', logs: ['read {"shareId":"demo"}'] });
  const two = await runGuest('return await slatebox.slates.get({ shareId: "demo" }, 2);', call);
  assert.equal(two.error.code, "invalid_request");
  assert.match(two.error.message, /one object argument/);
  const notPlain = await runGuest('return await slatebox.slates.get(["demo"]);', call);
  assert.equal(notPlain.error.code, "invalid_request");
  const refused = await runGuest('try { await slatebox.slates.applyOperations({ shareId: "demo", plan: {} }) } catch (e) { return { name: e.name, code: e.code, status: e.status, lanes: e.details.legalLaneIds, isError: e instanceof SlateboxError } }', call);
  assert.deepEqual(JSON.parse(refused.json), { name: "SlateboxError", code: "move_refused", status: 409, lanes: ["a"], isError: true });
  const uncaught = await runGuest('console.log("before"); await slatebox.slates.applyOperations({ shareId: "demo", plan: {} });', call);
  assert.deepEqual(uncaught.logs, ["before"], "logs survive a failed script");
  assert.equal(uncaught.error.code, "move_refused");
  assert.equal(uncaught.error.status, 409);
  assert.deepEqual(uncaught.error.details, { legalLaneIds: ["a"] });
  assert.equal(seen.length, 3, "refused calls never reach the bridge");
  assert.equal((await runGuest("return () => 1")).error.code, "result_not_json");
  assert.equal((await runGuest("const a = {}; a.a = a; return a")).error.code, "result_not_json");
  assert.deepEqual(await runGuest("const x = 1;"), { ok: true, json: null, logs: [] });
  assert.equal((await runGuest('throw new Error("boom")')).error.code, "script_error");
  // The client is frozen: a script cannot swap a method for something else.
  const frozen = await runGuest('try { slatebox.slates.get = 1 } catch {} return typeof slatebox.slates.get', call);
  assert.equal(frozen.json, '"function"');
  // Logs are cut at 16 KiB.
  const loud = await runGuest('for (let i = 0; i < 400; i++) console.log("x".repeat(100)); return 1');
  assert.ok(loud.logs.join("\n").length <= 16 * 1024 + 40);
  assert.match(loud.logs.at(-1), /logs cut at 16 KiB/);
});

test("the generated client files are pinned in the app and in the MCP package", async () => {
  const files = renderClientFiles(registry);
  for (const dir of ["../web/app/server/actions/generated/", "../packages/slatebox-mcp/generated/"])
    for (const [name, text] of Object.entries(files))
      assert.equal(await readFile(new URL(dir + name, import.meta.url), "utf8"), text,
        `${dir}${name} is stale. Regenerate with: node scripts/generate-action-contract.mjs`);
  const guest = await import("../web/app/server/actions/generated/guest-client.js");
  assert.equal(guest.default, renderPrelude(manifest));
  assert.equal(guest.wrap("return 1"), wrapScript(renderPrelude(manifest), "return 1"));
});

// Every edit names its revision, and describe says so:
// in the rules, in applyOperations' declaration, and in every recipe that edits a canvas.
test("describe shows that a canvas edit needs expectedRevision", () => {
  const all = describeClient(manifest, {});
  assert.match(all.rules, /A canvas plan carries `expectedRevision`, the `revision` the slate was read at/);
  const apply = manifest.methods.find((m) => m.name === "slates.applyOperations");
  assert.match(apply.dts, /Required with a canvas plan: the slate revision you read/);
  const edits = all.recipes.filter((recipe) => /applyOperations\(\{[\s\S]*kind: "(add_nodes|update_nodes)"/.test(recipe.code) || /plan, (expectedRevision|mode)/.test(recipe.code));
  assert.equal(edits.length, 2);
  for (const recipe of edits) assert.match(recipe.code, /expectedRevision: revision/);
});
