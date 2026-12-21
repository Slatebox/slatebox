// The directory profile, POST /mcp/apps (server/mcp/directory.mjs): what the Claude connector
// directory and the ChatGPT app directory list. Typed slate tools only (no exec, no describe),
// words that name only the tools it serves, the same hints and checks as /mcp's typed tools, and
// results without the run's own data (its id, call log and usage). /mcp itself is unchanged
// (mcp-endpoint.test.mjs); the OAuth side (its own protected resource) is in mcp-oauth.test.mjs.
import assert from "node:assert/strict";
import express from "express";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema, GetPromptRequestSchema, ListPromptsRequestSchema, ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { buildClientManifest, listedTools, renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { promotionalWords } from "../web/app/server/actions/agent-surface.mjs";
import { isMcpPath, mountMcp } from "../web/app/server/mcp/endpoint.mjs";
import {
  DIRECTORY_INSTRUCTIONS, DIRECTORY_PATH, DIRECTORY_PROMPTS, DIRECTORY_TOOLS, EDIT_PLAN_DESCRIPTION, directoryOutput, directoryResult, directoryTools,
} from "../web/app/server/mcp/directory.mjs";
import { VIEW_META_KEY, createSlateViews, slateViewModel, viewParentActive } from "../web/app/server/mcp/slate-view.mjs";
import { drawnSlate } from "../web/app/server/actions/slate-view.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { makeExecWorld, memoryCollection } from "./exec-test-world.mjs";

const sdk = {
  Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema,
  GetPromptRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema,
};
const ORIGIN = "https://app.slatebox.test";

// The public course tools the profile serves (u11): build, revise, components, check, preview, publish, manage.
const COURSE_TOOLS = [
  "start_course_build", "add_course_resource", "talk_course_build", "answer_course_interview", "get_course_build", "improve_course_build", "revise_course_section", "keep_course_section", "discard_course_section",
  "change_course_component", "check_course_build", "make_course_preview", "show_course", "publish_public_course", "list_my_courses",
  "set_course_visibility", "unpublish_course",
];
// Restated (show_course, 2026-12-05): the course drawn in the conversation, after make_course_preview.
// Restated (course-bar coaching, 2026-12-05): improve_course_build, the yes to a built course's coaching (owner: "we should
// make their work better in conversation, but not just refuse to build it").
// The curated slate tools, in the order tools/list answers them (G2 of the directory packs).
const PROFILE = [
  "list_slates", "get_slate", "create_slate", "import_mermaid", "import_diagram", "export_mermaid", "edit_slate", "show_slate",
  "copy_slate", "delete_slate", "undo_my_edit", "redo_my_edit", "list_comments", "add_comment", "resolve_comments", "remove_comment",
  "create_slate_invite", "revoke_slate_invite", "create_presentation", "get_presentation", "style_presentation",
  "list_components", "get_component", "search_icons", "list_shapes", "apply_shape",
  // public courses (owner 2026-12-04: a whole course by conversation through MCP, nothing web-only)
  ...COURSE_TOOLS,
];

const registry = createAppRegistry();
const manifest = buildClientManifest(registry);
const tools = renderExecTool(manifest);

async function setup(t, options = {}) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } });
  t.after(() => world.close());
  world.deps.appOrigin = () => ORIGIN;
  world.deps.slateViews = createSlateViews({ collection: memoryCollection(), parentActive: viewParentActive({ apiTokens: world.tokens, users: world.users }) });
  const app = express();
  mountMcp(app, {
    express, sdk, registry: world.registry, manifest: world.exec.manifest, tools: renderExecTool(world.exec.manifest),
    authenticate: world.authenticate, appOrigin: ORIGIN, version: "1.0",
    views: {
      views: world.deps.slateViews,
      readSlate: async (userId, shareId) => {
        const { slate, authorized } = await world.deps.authorizeTokenForSlate({ userId }, shareId, false);
        return authorized ? slate : null;
      },
      draw: (slate) => slateViewModel(drawnSlate(slate)),
      minIntervalMs: 0,
    },
    directory: { authenticate: world.authenticate, resourceMetadata: `${ORIGIN}/.well-known/oauth-protected-resource/mcp/apps` },
    ...options,
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const { token } = await world.mint();
  const connect = async (path = DIRECTORY_PATH, bearer = token) => {
    if (Array.isArray(bearer)) bearer = (await world.mint(bearer)).token;
    const client = new Client({ name: "test", version: "1.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(base + path), { requestInit: { headers: { Authorization: `Bearer ${bearer}` } } }));
    t.after(() => client.close());
    return client;
  };
  return { world, base, connect };
}

const runs = (world) => [...world.collections.runs.docs.values()];

test("tools/list on /mcp/apps is the curated slate tools only: no exec, no describe", async (t) => {
  const { connect } = await setup(t);
  const client = await connect();
  const { tools: listed } = await client.listTools();
  assert.deepEqual(listed.map((tool) => tool.name), PROFILE);
  assert.deepEqual(DIRECTORY_TOOLS.map((tool) => tool.name), PROFILE);
  // Restated (public courses, owner 2026-12-04): the 26 slate tools (20 to 30 as before) and the 13 course tools.
  const slateTools = listed.filter((tool) => !COURSE_TOOLS.includes(tool.name));
  assert.ok(slateTools.length >= 20 && slateTools.length <= 30, String(slateTools.length));
  assert.equal(listed.length - slateTools.length, COURSE_TOOLS.length);
  // publishing a course and taking one down are held for the person; reading builds and courses never writes
  const byName = new Map(listed.map((tool) => [tool.name, tool]));
  for (const name of ["publish_public_course", "unpublish_course"]) assert.match(byName.get(name).description, /Held for the person to agree first/, name);
  for (const name of ["get_course_build", "list_my_courses"]) assert.equal(byName.get(name).annotations.readOnlyHint, true, name);
  assert.equal(JSON.stringify(listed), JSON.stringify(directoryTools(tools).map(({ served }) => served)));
  assert.equal(client.getInstructions(), DIRECTORY_INSTRUCTIONS);
  // /mcp still serves exec and describe first, then the core typed tools (exec-first, 2026-12-04), and every typed tool
  // with ?tools=all; /mcp/apps is unchanged by either (it is in directory review).
  const full = await connect("/mcp");
  const all = (await full.listTools()).tools;
  assert.deepEqual(all.slice(0, 2).map((tool) => tool.name), ["exec", "describe"]);
  assert.equal(JSON.stringify(all), JSON.stringify(listedTools(tools, { typed: "core" })));
  const every = (await (await connect("/mcp?tools=all")).listTools()).tools;
  assert.equal(JSON.stringify(every), JSON.stringify(listedTools(tools, { typed: "all" })));
  const apps = (await (await connect("/mcp/apps?tools=all")).listTools()).tools;
  assert.deepEqual(apps.map((tool) => tool.name), PROFILE);
  assert.ok(isMcpPath("/mcp/apps") && isMcpPath("/mcp") && !isMcpPath("/mcp/view"));
});

test("each directory tool is /mcp's typed tool: the same name, title, input fields, hints and view", () => {
  const typed = new Map(tools.typed.map((tool) => [tool.name, tool]));
  for (const { served } of directoryTools(tools)) {
    const same = typed.get(served.name);
    assert.ok(same, served.name);
    assert.equal(served.title, same.title);
    assert.deepEqual(served.annotations, same.annotations, served.name);
    assert.deepEqual(Object.keys(served.inputSchema.properties), Object.keys(same.inputSchema.properties), served.name);
    assert.deepEqual(served.inputSchema.required ?? [], same.inputSchema.required ?? [], served.name);
    assert.equal(Boolean(served._meta), Boolean(same.ui), served.name);
    for (const hint of ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"])
      assert.equal(typeof served.annotations[hint], "boolean", `${served.name}.${hint}`);
  }
  // A name the profile lists that /mcp does not serve fails at once, never a tool that cannot run.
  assert.throws(() => directoryTools({ ...tools, typed: tools.typed.filter((tool) => tool.name !== "get_slate") }), /lists get_slate/);
});

test("the profile's words name only its own tools: no exec, describe, client method or promotional word", () => {
  const listed = directoryTools(tools).map(({ served }) => served);
  const names = new Set(listed.map((tool) => tool.name));
  const methods = manifest.methods.map((method) => method.name);
  const texts = [
    ["instructions", DIRECTORY_INSTRUCTIONS],
    ...listed.map((tool) => [tool.name, JSON.stringify({ title: tool.title, description: tool.description, inputSchema: tool.inputSchema })]),
    ...DIRECTORY_PROMPTS.map((prompt) => [`prompt ${prompt.name}`, JSON.stringify(prompt)]),
  ];
  // Any tool /mcp serves (or a workshop tool words elsewhere name) that the text names must be one this profile serves.
  const known = new Set([...tools.typed.map((tool) => tool.name), "undo_workshop_edit"]);
  const toolLike = (text) => [...text.matchAll(/\b([a-z]+_[a-z_]+)\b/g)].map((m) => m[1]).filter((word) => known.has(word));
  for (const [where, text] of texts) {
    assert.doesNotMatch(text, /\bexec\b|\bdescribe\b|exec script/, where);
    assert.deepEqual(methods.filter((id) => text.includes(id)), [], where);
    assert.deepEqual(promotionalWords(text), [], where);
    for (const word of toolLike(text)) assert.ok(names.has(word), `${where} names ${word}, which the profile does not serve`);
    assert.doesNotMatch(text, /\bAI\b/, `${where}: say agent`);
  }
  for (const tool of listed) assert.ok(tool.description.length <= 600, tool.name);
  assert.ok(!DIRECTORY_PROMPTS.some((prompt) => prompt.name === "install_slatebox"));
  // edit_slate's plan says what a plan is, from the operation kinds the client declares.
  const edit = listed.find((tool) => tool.name === "edit_slate");
  assert.equal(edit.inputSchema.properties.plan.description, EDIT_PLAN_DESCRIPTION);
  const kinds = /kind: "add_nodes"[^;]*;/.exec(manifest.types.CanvasPlan)[0].match(/"([a-z_]+)"/g).map((kind) => kind.slice(1, -1));
  for (const kind of kinds) assert.ok(EDIT_PLAN_DESCRIPTION.includes(kind), kind);
  assert.ok(EDIT_PLAN_DESCRIPTION.includes("add_component"));
});

test("exec and describe are not tools here", async (t) => {
  const { connect, world } = await setup(t);
  const client = await connect();
  const before = runs(world).length;
  for (const name of ["exec", "describe"]) {
    const answer = await client.callTool({ name, arguments: name === "exec" ? { intent: "x", code: "return 1" } : {} });
    assert.equal(answer.isError, true, name);
    assert.equal(answer.content[0].text, `unknown_tool: there is no tool ${name}.`);
  }
  assert.equal(runs(world).length, before, "nothing ran");
});

test("a directory call is /mcp's typed call; its result carries only what the caller acts on", async (t) => {
  const { connect, world } = await setup(t);
  const client = await connect();
  const full = await connect("/mcp");
  const read = await client.callTool({ name: "get_slate", arguments: { shareId: "demo" } });
  assert.equal(read.isError, false);
  assert.deepEqual(Object.keys(read.structuredContent), ["status", "result"]);
  const same = await full.callTool({ name: "get_slate", arguments: { shareId: "demo" } });
  assert.deepEqual(read.structuredContent.result, same.structuredContent.result);
  assert.equal(read.content[0].text, same.content[0].text);
  for (const key of ["execId", "calls", "usage", "logs", "mode", "idempotencyKey"]) assert.equal(key in read.structuredContent, false, key);
  // Audited as a run of its own, like any typed call.
  const run = runs(world).at(-2);
  assert.equal(run.surface, "mcp");
  assert.equal(run.intent, "Read a slate");

  // A write that removes notes is held; the hold says how to confirm; confirming saves.
  const args = { shareId: "demo", expectedRevision: 0, plan: { message: "Remove", operations: [{ kind: "delete_nodes", target: { ids: ["second"] } }] } };
  const held = await client.callTool({ name: "edit_slate", arguments: args });
  assert.equal(held.isError, false);
  assert.deepEqual(Object.keys(held.structuredContent), ["status", "confirmation", "idempotencyKey"]);
  assert.deepEqual(Object.keys(held.structuredContent.confirmation), ["id", "expiresAt", "reasons"]);
  assert.match(held.content[0].text, /held for the person to agree: removes on demo \(1\)/);
  assert.equal(world.slate("demo").nodes.length, 2);
  const { confirmation, idempotencyKey } = held.structuredContent;
  const saved = await client.callTool({ name: "edit_slate", arguments: { ...args, confirm: confirmation.id, idempotencyKey } });
  assert.equal(saved.isError, false, saved.content[0].text);
  assert.deepEqual(Object.keys(saved.structuredContent), ["status", "result"]);
  assert.equal(world.slate("demo").nodes.length, 1);

  // A refusal: the error's code, message and details, nothing about the run.
  const reader = await connect(DIRECTORY_PATH, ["slates:read"]);
  const refused = await reader.callTool({ name: "edit_slate", arguments: { shareId: "demo", expectedRevision: 1, plan: { message: "Add", operations: [{ kind: "add_nodes", count: 1, text: "No" }] } } });
  assert.equal(refused.isError, true);
  assert.deepEqual(Object.keys(refused.structuredContent), ["status", "error"]);
  assert.equal(refused.structuredContent.error.code, "insufficient_scope");
  assert.match(refused.content[0].text, /^edit_slate: insufficient_scope: /);
});

test("show_slate on /mcp/apps: the view gets its token and picture, the model the slate and no run data", async (t) => {
  const { connect } = await setup(t);
  const client = await connect();
  const shown = await client.callTool({ name: "show_slate", arguments: { shareId: "demo" } });
  assert.equal(shown.isError, false);
  assert.match(shown._meta[VIEW_META_KEY].token, /^sbv_/);
  assert.deepEqual(Object.keys(shown.structuredContent), ["status", "result"]);
  assert.equal(shown.structuredContent.result.shareId, "demo");
  assert.equal(JSON.stringify(shown.structuredContent).includes("sbv_"), false);
});

test("resources and prompts on /mcp/apps: the view and a slate as JSON or Mermaid; no client docs", async (t) => {
  const { connect } = await setup(t);
  const client = await connect();
  // Restated (show_course, 2026-12-05): the slate viewer and the course viewer.
  assert.deepEqual((await client.listResources()).resources.map((r) => r.uri), ["ui://slatebox/slate-viewer.html", "ui://slatebox/course-viewer.html"]);
  assert.match((await client.readResource({ uri: "ui://slatebox/course-viewer.html" })).contents[0].text, /Slatebox course/);
  assert.deepEqual((await client.listResourceTemplates()).resourceTemplates.map((r) => r.uriTemplate), ["slatebox://slates/{shareId}", "slatebox://slates/{shareId}/mermaid"]);
  assert.match((await client.readResource({ uri: "ui://slatebox/slate-viewer.html" })).contents[0].text, /<html/i);
  assert.equal(JSON.parse((await client.readResource({ uri: "slatebox://slates/demo" })).contents[0].text).shareId, "demo");
  await assert.rejects(() => client.readResource({ uri: "slatebox://client/slatebox.d.ts" }), /no resource/);
  await assert.rejects(() => client.readResource({ uri: "slatebox://client/guide.md" }), /no resource/);
  const { prompts } = await client.listPrompts();
  // Restated (2026-12-05): build_course, a course by conversation, added.
  assert.deepEqual(prompts.map((p) => p.name), ["mind_map", "flowchart", "project_plan", "presentation", "brainstorm", "build_course"]);
  const filled = await client.getPrompt({ name: "presentation", arguments: { topic: "our roadmap", style: "neon" } });
  assert.match(filled.messages[0].content.text, /Draw it with import_mermaid\. .*with style_presentation\.$/);
  await assert.rejects(() => client.getPrompt({ name: "install_slatebox", arguments: {} }), /no prompt/);
});

test("/mcp/apps asks for a token with its own resource metadata, and is not served when typed tools are off", async (t) => {
  const { base } = await setup(t);
  const unsigned = await fetch(base + DIRECTORY_PATH, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(unsigned.status, 401);
  assert.match(unsigned.headers.get("www-authenticate"), /resource_metadata="https:\/\/app\.slatebox\.test\/\.well-known\/oauth-protected-resource\/mcp\/apps"/);
  assert.match(unsigned.headers.get("www-authenticate"), /scope="slates:read slates:write slates:share"/);
  assert.equal((await fetch(base + DIRECTORY_PATH)).status, 405);
  const off = await setup(t, { typedTools: false });
  assert.equal((await fetch(off.base + DIRECTORY_PATH, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 404);
});

test("directoryOutput keeps the result, the hold or the error; a pending call keeps its idempotencyKey", () => {
  const run = { execId: "e1", mode: "save", idempotencyKey: "k1", logs: ["x"], usage: { calls: 1, maxCalls: 64 } };
  assert.deepEqual(directoryOutput({ ...run, status: "completed", result: { shareId: "a" }, calls: [{ n: 1, method: "slates.get", ok: true, status: 200, ms: 3 }] }),
    { status: "completed", result: { shareId: "a" } });
  assert.deepEqual(directoryOutput({ ...run, status: "completed", result: "long", truncated: { chars: 9 }, calls: [] }),
    { status: "completed", result: "long", truncated: { chars: 9 } });
  assert.deepEqual(directoryOutput({ ...run, status: "confirmation_required", confirmation: { id: "cf_1", expiresAt: "t", reasons: [{ rule: "removes" }] }, calls: [] }),
    { status: "confirmation_required", confirmation: { id: "cf_1", expiresAt: "t", reasons: [{ rule: "removes" }] }, idempotencyKey: "k1" });
  assert.deepEqual(directoryOutput({ ...run, status: "failed", error: { code: "not_found", message: "No.", line: 1, column: 2 }, calls: [] }),
    { status: "failed", error: { code: "not_found", message: "No." } });
  assert.deepEqual(directoryOutput({ ...run, status: "failed", error: { code: "timeout", message: "Slow.", details: { s: 1 } }, calls: [{ n: 1, method: "slates.applyOperations", pending: true }] }),
    { status: "failed", error: { code: "timeout", message: "Slow.", details: { s: 1 } }, idempotencyKey: "k1" });
});

test("the profile's descriptions name each tool's side effects, and never ask for a call the person did not want", () => {
  const listed = new Map(directoryTools(tools).map(({ served }) => [served.name, served]));
  const words = (name) => listed.get(name).description;
  // import_mermaid can delete and overwrite with sync: it says so, and its hints say destructive.
  assert.match(words("import_mermaid"), /With sync, .*notes the diagram drops are deleted/);
  assert.equal(listed.get("import_mermaid").annotations.destructiveHint, true);
  assert.ok(listed.get("import_diagram").inputSchema.properties.url);
  assert.match(words("import_diagram"), /public HTTPS URL/);
  assert.equal(listed.get("import_diagram").annotations.openWorldHint, true);
  assert.equal(listed.get("import_mermaid").annotations.readOnlyHint, false);
  assert.match(words("add_comment"), /starts with "@Slatebox" asks the Slatebox agent to act on the slate/);
  assert.match(words("create_presentation"), /Counts toward the person's agent use; each call saves a new version/);
  assert.match(words("edit_slate"), /suggestions for people to keep or discard/);
  assert.match(words("create_slate_invite"), /a changed role applies to everyone who already has the link/);
  // ...and its hints say so too (OpenAI plugin review, 2026-11-30): destructive, open world.
  assert.equal(listed.get("create_slate_invite").annotations.destructiveHint, true);
  assert.equal(listed.get("create_slate_invite").annotations.openWorldHint, true);
  // A comment the team sees live, from anyone the slate is shared with: open world, but only added.
  assert.equal(listed.get("add_comment").annotations.openWorldHint, true);
  assert.equal(listed.get("add_comment").annotations.destructiveHint, false);
  for (const name of ["revoke_slate_invite", "delete_slate", "remove_comment"])
    assert.equal(listed.get(name).annotations.destructiveHint, true, name);
  // Course tools (OpenAI plugin review rescan, 2026-12-04): keeping or throwing away a waiting change, a new preview
  // (it deletes the last one's slates), publishing, visibility and a take-down are destructive; publishing and
  // visibility put the course on the open web. Their words say what is replaced or made public.
  for (const name of ["keep_course_section", "discard_course_section", "make_course_preview", "publish_public_course", "set_course_visibility", "unpublish_course"])
    assert.equal(listed.get(name).annotations.destructiveHint, true, name);
  for (const name of ["publish_public_course", "set_course_visibility"]) assert.equal(listed.get(name).annotations.openWorldHint, true, name);
  for (const name of ["start_course_build", "answer_course_interview"]) assert.equal(listed.get(name).annotations.openWorldHint, true, name);
  // a waiting change is only added: revising and changing a component build on it and delete nothing
  for (const name of ["revise_course_section", "change_course_component", "check_course_build"]) assert.equal(listed.get(name).annotations.destructiveHint, false, name);
  assert.match(words("keep_course_section"), /replaces the section as it was \(the earlier version cannot be brought back\)/);
  assert.match(words("discard_course_section"), /Throw away a section's waiting change for good/);
  assert.doesNotMatch(words("discard_course_section"), /Nothing is lost/);
  assert.match(words("make_course_preview"), /A new preview deletes the last preview's slates/);
  assert.match(words("publish_public_course"), /public on the open web at once/);
  assert.match(words("publish_public_course"), /replaces the one learners play/);
  assert.match(words("set_course_visibility"), /public course catalog on the open web/);
  assert.match(words("unpublish_course"), /cannot be published again from the same build/);
  // show_slate is for when the person wants to see the slate, not after every change.
  assert.match(words("show_slate"), /when the person wants to see the slate/);
  for (const [name, tool] of listed) assert.doesNotMatch(tool.description, /\b(after (creating|editing|every)|always call|each time)\b/i, name);
  // No promise of board edits this profile cannot make.
  assert.doesNotMatch(words("get_component"), /edits it takes/);
  assert.doesNotMatch(EDIT_PLAN_DESCRIPTION, /workshop_edits|undo_workshop_edit/);
});

test("a directory result drops ids no tool in the profile takes, and keeps the ones callers use next", async (t) => {
  // Unit: each tool's dropped keys; ids for follow-up calls stay.
  assert.deepEqual(directoryResult("undo_my_edit", { ok: true, shareId: "a", revision: 3, undone: "run_1", operations: [{ kind: "add_nodes" }], left: ["n1"] }),
    { ok: true, shareId: "a", revision: 3, left: ["n1"] });
  assert.deepEqual(directoryResult("redo_my_edit", { ok: true, shareId: "a", revision: 4, redone: "run_1", operations: [] }), { ok: true, shareId: "a", revision: 4 });
  assert.deepEqual(directoryResult("edit_slate", { ok: true, shareId: "a", revision: 2, receiptId: "workshop-00", created: ["n2"] }), { ok: true, shareId: "a", revision: 2, created: ["n2"] });
  assert.deepEqual(directoryResult("add_comment", { commentId: "c1", agentTask: "t1" }), { commentId: "c1" });
  assert.deepEqual(directoryResult("get_slate", { shareId: "a", undone: "kept for tools that name it" }), { shareId: "a", undone: "kept for tools that name it" });
  assert.equal(directoryResult("list_slates", undefined), null);
  assert.deepEqual(directoryResult("list_slates", [{ shareId: "a" }]), [{ shareId: "a" }]);
  assert.deepEqual(directoryOutput({ execId: "e", status: "completed", result: { commentId: "c1", agentTask: "t1" }, calls: [] }, "add_comment"),
    { status: "completed", result: { commentId: "c1" } });

  // End to end: a "@Slatebox" comment on /mcp/apps answers without the internal task id, in
  // structuredContent and in the text; /mcp keeps it. An edit answers its shareId and revision.
  const { connect, world } = await setup(t);
  let tasks = 0;
  let comments = 0;
  world.deps.userName = async () => "Ada";
  world.deps.comments = { ...world.deps.comments, add: async () => `comment_${++comments}` };
  world.deps.agentTasks = {
    labelOf: async () => "Owner",
    store: { create: async () => ({ _id: `task_${++tasks}` }) },
  };
  const client = await connect();
  const asked = await client.callTool({ name: "add_comment", arguments: { shareId: "demo", noteId: "welcome", text: "@Slatebox sort these notes" } });
  assert.equal(asked.isError, false, asked.content[0].text);
  assert.equal(tasks, 1, "the agent was asked");
  assert.ok(asked.structuredContent.result.commentId);
  assert.equal("agentTask" in asked.structuredContent.result, false);
  assert.doesNotMatch(asked.content[0].text, /agentTask|task_1/);
  const full = await connect("/mcp");
  const fullAsked = await full.callTool({ name: "add_comment", arguments: { shareId: "demo", noteId: "welcome", text: "@Slatebox and again" } });
  assert.equal(fullAsked.structuredContent.result.agentTask, "task_2");
  const add = await client.callTool({ name: "edit_slate", arguments: { shareId: "demo", expectedRevision: world.slate("demo").revision ?? 0, plan: { message: "Add", operations: [{ kind: "add_nodes", count: 1, ids: ["third"], text: "Third", shape: "rectangle" }] } } });
  assert.equal(add.isError, false, add.content[0].text);
  assert.ok(add.structuredContent.result.shareId && Number.isInteger(add.structuredContent.result.revision));
  assert.equal("receiptId" in add.structuredContent.result, false);
});

test("delete_slate says the slate goes to the trash for 30 days; protect_slate_invite is destructive (it can take access away)", async () => {
  const { DIRECTORY_TOOLS } = await import("../web/app/server/mcp/directory.mjs").catch(() => ({}));
  const src = (await import("node:fs")).readFileSync(new URL("../web/app/server/mcp/directory.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /delete_slate',\n\s+description: '[^']*cannot be undone/);
  assert.match(src, /moves to the trash for 30 days/);
  const gen = JSON.parse((await import("node:fs")).readFileSync(new URL("../web/app/server/actions/generated/exec-tool.json", import.meta.url), "utf8"));
  const protect = gen.typed.find((tool) => tool.name === "protect_slate_invite");
  assert.equal(protect.annotations.destructiveHint, true);
  void DIRECTORY_TOOLS;
});

test("a browser opening /mcp/apps gets the directory app's setup page; other GETs are still 405", async (t) => {
  const { base } = await setup(t);
  const page = await fetch(base + DIRECTORY_PATH, { headers: { accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7" } });
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /^text\/html/);
  assert.doesNotMatch(page.headers.get("content-security-policy"), /script-src/);
  const html = await page.text();
  assert.doesNotMatch(html, /<script/i);
  assert.match(html, /<h1>Slatebox app for agent directories<\/h1>/);
  assert.match(html, /<code class="url">https:\/\/app\.slatebox\.test\/mcp\/apps<\/code>/);
  // app.slatebox.test is not Slatebox Cloud, so the page names no directory listing (scripts/agent-onramps.test.mjs holds Cloud's).
  assert.doesNotMatch(html, /connector directory/);
  assert.match(html, /ChatGPT.s apps/);
  assert.match(html, /use the full server, <code>https:\/\/app\.slatebox\.test\/mcp<\/code>/);
  for (const words of [/npx -y slatebox-mcp/, /signs you in with OAuth/, /use-from-your-agent\//, /compare\/whiteboard-mcp-server\//, /\/new\?ref=mcp/]) assert.match(html, words);
  assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/, ""), /\bAI\b/);
  for (const accept of [undefined, "text/event-stream", "*/*"]) {
    const get = await fetch(base + DIRECTORY_PATH, accept ? { headers: { accept } } : {});
    assert.equal(get.status, 405, String(accept));
    assert.equal(get.headers.get("allow"), "POST");
  }
  const off = await setup(t, { typedTools: false });
  assert.equal((await fetch(off.base + DIRECTORY_PATH, { headers: { accept: "text/html" } })).status, 404);
});

// Tool-hint guard (OpenAI plugin review findings, 2026-12-08): what a host is served over the wire, on /mcp/apps and on
// /mcp with every typed tool, carries each action's declared hints (its flags, then tool.annotations), and any tool whose
// words say it deletes, takes down, replaces, throws away or publishes to the open web, or that a change it makes is kept
// ("revises the section it names, kept at once": the earlier text is gone), is destructive, or is listed in
// HINT_JUSTIFIED with why it is not.
const SAYS_LOSS = /\b(delet\w*|take[sn]? (?:\w+ )?down|replac\w*|cannot be brought back|throw(?:s|n)? away|overwrit\w*|for good|remov\w*|open web)\b/i;
// A change and, in the same sentence, that it is kept (improve_course_build, OpenAI plugin review 2026-12-08).
const SAYS_KEPT_CHANGE = /\b(revis\w*|rewrit\w*|chang\w*|edit\w*|redraw\w*|redo\w*|redone|reword\w*|restyl\w*|updat\w*)\b[^.;]{0,120}?\b(kept|keeps|stays|saved)\b/i;
const saysLoss = (words) => words.match(SAYS_LOSS)?.[0] || words.match(SAYS_KEPT_CHANGE)?.[0];
// Not destructive though their words match SAYS_LOSS or SAYS_KEPT_CHANGE, and why. A name here that no longer matches, or
// is now destructive, fails.
const HINT_JUSTIFIED = {
  change_course_component: "a waiting change people keep or discard; the section is unchanged until kept",
  update_infographic: "always a suggestion people keep or discard",
  ask_agent: "holds removals for a person to agree",
  propose_project_organization: "a proposal; it never deletes or renames",
  refine_smart_component: "it removes nothing (an edit that would remove a card is held for a person), and a saved change has a receipt to undo it",
  start_team_import: "an import kept hidden until confirmed; discard deletes only the import",
  restore_slate: "it undoes a delete",
  move_slate_to_project: "a course step is taken out only when removeCourseStep says so, and moving takes nothing away",
  rate_course: "a learner's own rating, sent again",
  answer_check: "a learner's own placements, sent again",
  answer_course_step: "a learner's own answer, sent again",
  add_private_idea: "the person's own idea, taken back before it is revealed",
  add_exercise_idea: "the person's own idea, taken back before it is revealed",
  cast_vote: "the person's own dot, taken back",
  cast_exercise_vote: "the person's own dot, taken back",
  refresh_ideas_for_you: "made-for-you suggestions drawn again; nothing the person made",
  show_room_join_card: "it draws its own join card again",
  draft_course_step: "a draft that changes nothing until kept; a drafted question without a source is thrown away, not anything the person made",
  revise_course_section: "the change waits as a pending revision; keep_course_section (destructive) is what replaces the section",
  revise_course_step: "a new draft that changes nothing until learn.build.apply keeps it",
  propose_course_outline: "a plan that changes nothing until learn.build.apply keeps it",
  relayout_infographic: "one suggestion; nothing changes until a person keeps it",
};
const expectedHints = (title, action) => {
  const said = action.tool?.annotations || {};
  const readOnlyHint = action.readOnly && said.readOnlyHint !== false;
  return {
    title,
    readOnlyHint,
    destructiveHint: !readOnlyHint && (Boolean(action.destructive) || said.destructiveHint === true),
    idempotentHint: said.idempotentHint === false ? false : readOnlyHint || Boolean(action.idempotent),
    openWorldHint: Boolean(action.openWorld) || said.openWorldHint === true,
  };
};

test("tools/list on /mcp/apps and /mcp serves every tool's declared hints, and words of loss are destructive", async (t) => {
  const { world, connect } = await setup(t);
  const methodOf = new Map(tools.typed.map((tool) => [tool.name, tool.method]));
  const apps = (await (await connect(DIRECTORY_PATH)).listTools()).tools;
  const all = (await (await connect("/mcp?tools=all")).listTools()).tools;
  const matched = new Set();
  for (const [label, listed] of [["/mcp/apps", apps], ["/mcp", all]]) {
    for (const tool of listed) {
      if (tool.name === "exec" || tool.name === "describe") continue;
      const action = world.registry.get(methodOf.get(tool.name));
      assert.ok(action, `${label} ${tool.name}`);
      assert.deepEqual(tool.annotations, expectedHints(tool.title, action), `${label} ${tool.name}`);
      const said = saysLoss(tool.description);
      if (tool.annotations.readOnlyHint || !said) continue;
      if (tool.annotations.destructiveHint) continue;
      assert.ok(HINT_JUSTIFIED[tool.name], `${label} ${tool.name} says "${said}" but is not destructiveHint: mark it destructive or justify it in HINT_JUSTIFIED`);
      matched.add(tool.name);
    }
  }
  assert.deepEqual([...matched].sort(), Object.keys(HINT_JUSTIFIED).sort(), "HINT_JUSTIFIED lists only tools that still need it");
  // The five OpenAI flagged (rescan of 2026-12-04, and again on 2026-12-08), improve_course_build (flagged 2026-12-08), and
  // three found by this audit.
  const byName = new Map(all.map((tool) => [tool.name, tool]));
  const appsByName = new Map(apps.map((tool) => [tool.name, tool]));
  for (const name of ["keep_course_section", "make_course_preview", "publish_public_course", "set_course_visibility", "unpublish_course", "improve_course_build"])
    assert.equal(appsByName.get(name).annotations.destructiveHint, true, `/mcp/apps ${name}`);
  for (const name of ["remove_room_ask", "sync_lti_class", "make_infographic_hero"]) assert.equal(byName.get(name).annotations.destructiveHint, true, name);
});
