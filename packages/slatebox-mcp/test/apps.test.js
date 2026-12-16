// show_slate's MCP Apps view as the local server serves it: the same listing, the same CSP (your
// Slatebox only), the same HTML and the same result shape as the hosted /mcp (the app's
// web/app/server/mcp/slate-view.mjs), so a host draws it alike from either.
import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadGenerated } from "../src/generated.js";
import { createSlateboxMcpServer } from "../src/server.js";
import { createExec } from "../src/exec/index.js";
import * as local from "../src/apps.js";

const hosted = await import(new URL("../../../web/app/server/mcp/slate-view.mjs", import.meta.url));
const { SLATE_VIEWER_HTML } = await import(new URL("../../../web/app/server/mcp/slate-viewer-html.mjs", import.meta.url));
const generated = loadGenerated(new URL("../generated/", import.meta.url));
const ORIGIN = "https://boards.example.test";

const shown = {
  status: "completed", calls: [], logs: [],
  result: { shareId: "demo", name: "Demo", url: `${ORIGIN}/canvas/demo`, revision: 2, nodeCount: 1, canEdit: true,
    view: { token: "sbv_" + "a".repeat(32), expiresAt: 900000, url: `${ORIGIN}/mcp/view` }, picture: { name: "Demo", nodes: [], lines: [] } },
};

async function connected(t, answer) {
  const fetchImpl = async (url) => {
    if (new URL(url).pathname === "/api/v1/instance")
      return new Response(JSON.stringify({ view: "account", limits: { exec: { callsPerScript: 64 } } }), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
  };
  const exec = createExec({ baseUrl: ORIGIN, token: "sbx_mcp_secret", fetchImpl, generated });
  const server = createSlateboxMcpServer({ exec, generated, origin: ORIGIN });
  const client = new Client({ name: "apps-test", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}

test("the package's view settings and result shape answer exactly as the app's", () => {
  assert.deepEqual(local.viewerMeta(ORIGIN), hosted.viewerMeta(ORIGIN));
  assert.deepEqual(local.viewerMeta(null), hosted.viewerMeta(null));
  assert.deepEqual(local.toolUiMeta(hosted.VIEWER_URI), hosted.toolUiMeta(hosted.VIEWER_URI));
  assert.deepEqual(local.listedApps(ORIGIN, generated.tools.apps), hosted.listedApps(ORIGIN));
  const tool = generated.tools.typed.find((t) => t.name === "show_slate");
  assert.deepEqual(local.uiToolResult(tool, shown), hosted.uiToolResult(tool, shown));
  assert.equal(local.uiToolResult(tool, { status: "failed", error: { code: "not_found" } }), null);
  assert.equal(local.VIEW_META_KEY, hosted.VIEW_META_KEY);
  assert.equal(local.viewerHtml(), SLATE_VIEWER_HTML);
});

// show_course (2026-12-05): a course drawn in the conversation, the same from the package as from the hosted /mcp.
test("the package's course view answers exactly as the app's: its settings, its result shape and its document", async () => {
  const course = await import(new URL("../../../web/app/server/mcp/course-view.mjs", import.meta.url));
  const { COURSE_VIEWER_HTML } = await import(new URL("../../../web/app/server/mcp/course-viewer-html.mjs", import.meta.url));
  assert.equal(local.COURSE_VIEWER_URI, course.COURSE_VIEWER_URI);
  assert.equal(local.COURSE_META_KEY, course.COURSE_META_KEY);
  assert.deepEqual(local.courseViewerMeta(), course.courseViewerMeta());
  assert.deepEqual(local.appMeta(ORIGIN, course.COURSE_VIEWER_URI), hosted.appMeta(ORIGIN, course.COURSE_VIEWER_URI));
  assert.deepEqual(local.toolUiMeta(course.COURSE_VIEWER_URI), hosted.toolUiMeta(course.COURSE_VIEWER_URI));
  const tool = generated.tools.typed.find((t) => t.name === "show_course");
  assert.equal(tool.ui, course.COURSE_VIEWER_URI);
  for (const result of [
    { kind: "draft", draftId: "d1", title: "Moon", stage: "ready", totalStops: 9, outline: [], stops: [{ index: 0 }], next: {}, pictures: { k: { nodes: [] } } },
    { kind: "draft", draftId: "d1", title: "Moon", stage: "interview", totalStops: 0, outline: [], stops: [], next: {}, pictures: {} },
    { kind: "published", itemId: "c1", title: "Moon", stage: "published", url: ORIGIN + "/library/moon", totalStops: 9, outline: [], stops: [{ index: 0 }], next: {}, pictures: {} },
  ]) {
    const output = { status: "completed", calls: [], logs: [], result };
    assert.deepEqual(local.uiToolResult(tool, output), hosted.uiToolResult(tool, output));
    assert.equal("pictures" in local.uiToolResult(tool, output).structuredContent.result, false);
  }
  assert.equal(local.viewerHtml(course.COURSE_VIEWER_URI), COURSE_VIEWER_HTML);
});

test("the local server lists show_course with its view and serves the course viewer, which connects nowhere", async (t) => {
  const client = await connected(t, shown.result);
  const listed = (await client.listTools()).tools.find((tool) => tool.name === "show_course");
  assert.deepEqual(listed._meta.ui, { resourceUri: "ui://slatebox/course-viewer.html", visibility: ["model", "app"] });
  const resource = (await client.listResources()).resources.find((r) => r.uri === "ui://slatebox/course-viewer.html");
  assert.deepEqual(resource._meta.ui.csp.connectDomains, []);
  const read = await client.readResource({ uri: "ui://slatebox/course-viewer.html" });
  assert.equal(read.contents[0].text, local.viewerHtml("ui://slatebox/course-viewer.html"));
  // Restated (OpenAI app review, 2026-12-16): ChatGPT's keys name your Slatebox as the app's domain and the "Open in
  // Slatebox" link's target; the view still connects nowhere.
  assert.deepEqual(read.contents[0]._meta, local.courseViewerMeta(ORIGIN));
  assert.deepEqual(read.contents[0]._meta["openai/widgetCSP"].connect_domains, []);
});

test("the local server lists show_slate with its view and serves the view with your Slatebox as its one origin", async (t) => {
  const client = await connected(t, shown.result);
  const show = (await client.listTools()).tools.find((tool) => tool.name === "show_slate");
  assert.deepEqual(show._meta.ui, { resourceUri: "ui://slatebox/slate-viewer.html", visibility: ["model", "app"] });
  const listed = (await client.listResources()).resources.find((r) => r.uri === "ui://slatebox/slate-viewer.html");
  assert.equal(listed.mimeType, "text/html;profile=mcp-app");
  assert.deepEqual(listed._meta.ui.csp.connectDomains, [ORIGIN]);
  const read = await client.readResource({ uri: "ui://slatebox/slate-viewer.html" });
  assert.equal(read.contents[0].text, SLATE_VIEWER_HTML);
  assert.deepEqual(read.contents[0]._meta, local.viewerMeta(ORIGIN));
});

test("a show_slate result keeps the token and the picture out of what the model reads", async (t) => {
  const client = await connected(t, shown.result);
  const result = await client.callTool({ name: "show_slate", arguments: { shareId: "demo" } });
  assert.equal(result._meta["com.slatebox/view"].token, shown.result.view.token);
  const modelSees = JSON.stringify({ content: result.content, structuredContent: result.structuredContent });
  assert.equal(modelSees.includes("sbv_"), false);
  assert.equal("picture" in result.structuredContent.result, false);
});

test("an exec script that returns or logs slates.view gets no view token: its result is text the model reads", async (t) => {
  const client = await connected(t, shown.result);
  const ran = await client.callTool({ name: "exec", arguments: { intent: "Show", code: 'const v = await slatebox.slates.view({ shareId: "demo" }); console.log(v.view.token); return { token: v.view.token, all: v, text: "it was " + v.view.token }' } });
  const modelSees = JSON.stringify(ran);
  assert.equal(modelSees.includes("sbv_"), false, modelSees.slice(0, 400));
  assert.equal(ran.structuredContent.result.token, "[view token removed]");
  // show_slate itself still hands its view the token.
  const shownResult = await client.callTool({ name: "show_slate", arguments: { shareId: "demo" } });
  assert.equal(shownResult._meta["com.slatebox/view"].token, shown.result.view.token);
});
