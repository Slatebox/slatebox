// docs/connector-tools.md, the tool documentation app directories read: every tool on /mcp/apps marked read, write or
// sensitive write (connector-tools.mjs). The marks never understate a tool: a read changes nothing and needs only the
// read permission, and whatever Slatebox always asks to confirm, reaches other people, or removes with no way back, is sensitive.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildClientManifest, renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { DIRECTORY_TOOLS, directoryTools } from "../web/app/server/mcp/directory.mjs";
import { DIRECTORY_SCOPES } from "../web/app/server/oauth/core.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";
import { REMOVES, SENSITIVE, SIDE_EFFECTS, connectorTools, renderConnectorToolsDoc } from "./connector-tools.mjs";

const registry = createAppRegistry();
const tools = connectorTools(registry);
const served = directoryTools(renderExecTool(buildClientManifest(registry)));
const hints = new Map(served.map((tool) => [tool.served.name, tool.served.annotations]));
const named = (mark) => tools.filter((tool) => tool.mark === mark);

test("the page is current (node scripts/generate-agent-tools-doc.mjs)", () => {
  assert.equal(readFileSync(new URL("../docs/connector-tools.md", import.meta.url), "utf8"), renderConnectorToolsDoc(tools));
});

test("every tool /mcp/apps serves has one mark, and the marks agree with the hints it serves", () => {
  assert.deepEqual(tools.map((tool) => tool.name), DIRECTORY_TOOLS.map((tool) => tool.name));
  for (const tool of tools) assert.equal(hints.get(tool.name).readOnlyHint, tool.mark === "read", tool.name);
  for (const name of [...Object.keys(SENSITIVE), ...Object.keys(REMOVES), ...Object.keys(SIDE_EFFECTS)]) {
    const tool = tools.find((item) => item.name === name);
    assert.ok(tool, `${name} is not on /mcp/apps`);
    assert.notEqual(tool.mark, "read", name);
  }
});

test("nothing is understated: what Slatebox always asks to confirm, shares, deletes or publishes is sensitive", () => {
  for (const tool of tools)
    if (tool.mark !== "read" && (tool.held || ["slates:share", "slates:delete"].includes(tool.scope))) assert.equal(tool.mark, "sensitive write", tool.name);
});

// A plain write names what it removes and the tool on this same list that brings it back, or it removes nothing.
const understated = (tool, names) => {
  if (tool.mark !== "write") return null;
  if (!tool.removes) return hints.get(tool.name).destructiveHint ? "its hint says it removes something, and the page does not say what" : null;
  if (!tool.removes.back) return "what it removes cannot be brought back";
  const way = [...tool.removes.back.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((match) => match[1]);
  return way.length && way.every((name) => names.has(name)) ? null : "its way back is no tool on this list";
};

test("a tool whose removal cannot be undone is never a plain write", () => {
  const names = new Set(tools.map((tool) => tool.name));
  for (const tool of tools) {
    if (tool.mark !== "read") assert.ok(Object.hasOwn(REMOVES, tool.name), `${tool.name} does not say what it removes`);
    assert.equal(understated(tool, names), null, tool.name);
  }
  // the rule bites: each sensitive tool with no way back, and each destructive one that says nothing, fails as a plain write
  const noWayBack = tools.filter((tool) => tool.removes && !tool.removes.back);
  assert.ok(noWayBack.length >= 10);
  for (const tool of noWayBack) assert.ok(understated({ ...tool, mark: "write" }, names), tool.name);
  for (const tool of tools.filter((item) => item.mark !== "read" && hints.get(item.name).destructiveHint)) assert.ok(understated({ ...tool, mark: "write", removes: null }, names), tool.name);
  assert.ok(understated({ ...tools.find((tool) => tool.name === "import_mermaid"), removes: { takes: "Notes.", back: "`restore_notes` brings them back." } }, names));
});

// (scripts/import-undo.test.mjs tries the way back of a sync, an edit and a new shape on a slate.)

test("read only at sign-in is one permission: every read needs only it, every other tool another", () => {
  assert.ok(named("read").length > 0);
  for (const tool of tools) {
    assert.equal(tool.scope === "slates:read", tool.mark === "read", `${tool.name} needs ${tool.scope}`);
    assert.ok(DIRECTORY_SCOPES.includes(tool.scope), tool.name);
  }
  assert.deepEqual([...new Set(tools.map((tool) => tool.scope))].sort(), [...DIRECTORY_SCOPES].sort());
});

// The least a call needs to pass its input checks, so that what refuses it is the permission.
const LEAST = {
  create_slate: { brief: "A -> B" }, import_mermaid: { mermaid: "graph TD; A-->B" }, import_diagram: { text: "graph TD; A-->B" },
  edit_slate: { shareId: "demo", plan: { message: "Add", operations: [{ kind: "add_nodes", count: 1, text: "No" }] } },
  copy_slate: { shareId: "demo" }, delete_slate: { shareId: "demo" }, undo_my_edit: { shareId: "demo" }, redo_my_edit: { shareId: "demo" },
  add_comment: { shareId: "demo", noteId: "welcome", text: "Hi" }, resolve_comments: { shareId: "demo", noteId: "welcome" },
  remove_comment: { shareId: "demo", commentId: "c1" }, create_slate_invite: { shareId: "demo", role: "read" },
  revoke_slate_invite: { shareId: "demo", inviteId: "i1" }, create_presentation: { topic: "Launch" },
  style_presentation: { shareId: "demo", style: "calm" }, apply_shape: { shareId: "demo", ids: ["welcome"], shape: "ellipse" },
  start_course_build: { topic: "Mermaid" }, add_course_resource: { text: "Words" }, talk_course_build: { draftId: "d1", message: "Go" },
  answer_course_interview: { draftId: "d1" }, improve_course_build: { draftId: "d1" },
  revise_course_section: { draftId: "d1", sectionId: "s1", message: "Shorter" }, keep_course_section: { draftId: "d1", sectionId: "s1" },
  discard_course_section: { draftId: "d1", sectionId: "s1" }, change_course_component: { draftId: "d1", sectionId: "s1", action: "add" },
  check_course_build: { draftId: "d1" }, make_course_preview: { draftId: "d1" }, publish_public_course: { draftId: "d1" },
  set_course_visibility: { itemId: "i1", visibility: "unlisted" }, unpublish_course: { itemId: "i1" },
};

test("a connection allowed only to read is refused by every write and sensitive write, and saves nothing", async (t) => {
  const world = makeExecWorld();
  t.after(() => world.close());
  const { token } = await world.mint(["slates:read"]);
  const principal = await world.authenticate({ headers: { authorization: `Bearer ${token}` } });
  const before = JSON.stringify(world.slate("demo"));
  const writes = served.filter(({ served: tool }) => !tool.annotations.readOnlyHint);
  assert.deepEqual(Object.keys(LEAST).sort(), writes.map(({ served: tool }) => tool.name).sort());
  for (const { served: tool, typed } of writes)
    await assert.rejects(world.registry.run(principal, typed.method, LEAST[tool.name], { idempotencyKey: `read-only-${tool.name}` }), { code: "insufficient_scope" }, tool.name);
  assert.equal(JSON.stringify(world.slate("demo")), before);
  assert.ok((await world.registry.run(principal, "slates.get", { shareId: "demo" })).body);
});

// Everything tools/list answers on /mcp/apps, descriptions and hints included (plan-grammar.test.mjs pins the names and
// input schemas). ChatGPT is reviewing this listing and Claude's directory carries it: a change needs a resubmission first.
const APPS_LIST_SHA256 = "3d6c4b5cf3e452b3b05aa348771ff0ab8653378d58da12fe59ce44cb0505ff0b";
test("tools/list on /mcp/apps is the reviewed listing, byte for byte", () => {
  assert.equal(createHash("sha256").update(JSON.stringify(served.map((tool) => tool.served))).digest("hex"), APPS_LIST_SHA256);
});

// The descriptions are the served ones and stay as they are while the listing is in review; the page's own words say what
// "held" means: a confirmation the agent sends back, which the server cannot tell from the person's yes.
test("the page never promises that a call waits for the person: it says what the server can and cannot know", () => {
  const own = renderConnectorToolsDoc(tools.map((tool) => ({ ...tool, description: "" }))).replace(/\s+/g, " ");
  assert.doesNotMatch(own, /(waits?|held|holds?)( every call)? (for|until) (the|a) person( to)? agrees?(?!, this is what it means)/i);
  assert.match(own, /It cannot see whether the person was asked/);
});

test("the page keeps to the product's words: no price, no other company's agent", () => {
  assert.doesNotMatch(renderConnectorToolsDoc(tools), /\bAI\b|\$\s?\d|\b(Claude|ChatGPT|Muse|Meta|Gemini)\b/);
});
