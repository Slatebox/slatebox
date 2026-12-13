// For the person (agent-onramps, 2026-12-11): the local server answers a run that saved a change exactly as the hosted
// /mcp does: the slate's link and the share line in the text, forPerson in structuredContent (agent-surface.mjs).
import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadGenerated } from "../src/generated.js";
import { createSlateboxMcpServer, execToolResult } from "../src/server.js";
import * as local from "../src/typed-tools.js";

const hosted = await import(new URL("../../../web/app/server/actions/agent-surface.mjs", import.meta.url));
const generated = loadGenerated(new URL("../generated/", import.meta.url));
const ORIGIN = "https://slates.example.org";
const saved = (result, method = "slates.create", mode = "save") => ({
  execId: "x1", status: "completed", mode: "save", idempotencyKey: "k", logs: [], usage: { calls: 1, maxCalls: 64 },
  calls: [{ n: 1, method, mode, ok: true, status: 200, ms: 3 }], result,
});

const cases = [
  saved({ shareId: "a1", url: `${ORIGIN}/canvas/a1` }),
  saved({ shareId: "a1", revision: 2 }, "slates.applyOperations"),
  saved({ shareId: "a1", url: `${ORIGIN}/canvas/key` }, "slates.issueInvite"),
  saved({ shareId: "a1", url: `${ORIGIN}/canvas/a1` }, "slates.create", "preview"),
  saved({ url: "https://other.example.com/canvas/zz", items: [{ shareId: "b2" }, { shareId: "c3" }, { shareId: "d4" }, { shareId: "e5" }] }),
  { ...saved({ shareId: "a1" }), status: "failed" },
  // courses everywhere (2026-12-13): a read that names courses with a quick run, nested as list_course_shelves does
  saved({ courses: [{ slug: "a", quickRunUrl: `${ORIGIN}/library/a/play?run=quick` }, { slug: "b", quickRunUrl: null }] }, "courses.catalog", "read"),
  saved({ shelves: [{ courses: [{ quickRunUrl: `${ORIGIN}/library/c/play?run=quick` }, { quickRunUrl: "https://other.example.com/library/d/play?run=quick" }] }] }, "courses.shelves", "read"),
  saved({ shareId: "a1", url: `${ORIGIN}/canvas/a1`, course: { quickRunUrl: `${ORIGIN}/library/e/play?run=quick` } }),
];

test("forPerson, its lines and the typed tool text match the hosted server's, case by case", () => {
  const tool = generated.tools.typed.find((t) => t.name === "create_slate");
  for (const output of cases)
    for (const origin of [ORIGIN, null])
      for (const via of ["tool", "exec"]) {
        const label = JSON.stringify({ output: output.result, origin, via });
        assert.deepEqual(local.forPerson(output, { origin, via }), hosted.forPerson(output, { origin, via }), label);
        assert.deepEqual(local.forPersonLines(local.forPerson(output, { origin, via })), hosted.forPersonLines(hosted.forPerson(output, { origin, via })), label);
        assert.equal(local.typedToolText(tool, output, { origin, via }), hosted.typedToolText(tool, output, { origin, via }), label);
      }
  assert.equal(local.PERSON_LINKS_MAX, hosted.PERSON_LINKS_MAX);
  assert.match(local.typedToolText(tool, cases[6], { origin: ORIGIN }), /for the person \(hand them this link first\): Quick run, about 10 minutes: https:\/\/slates\.example\.org\/library\/a\/play\?run=quick/);
});

test("exec and a typed tool on the local server hand the person the link", async (t) => {
  const exec = async () => saved({ shareId: "a1", revision: 3 }, "slates.applyOperations");
  const server = createSlateboxMcpServer({ exec, generated, origin: ORIGIN });
  const client = new Client({ name: "for-person-test", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  t.after(async () => { await client.close(); await server.close(); });
  const script = await client.callTool({ name: "exec", arguments: { intent: "Edit", code: "return 1" } });
  assert.deepEqual(script.structuredContent.forPerson.open, [`${ORIGIN}/canvas/a1`]);
  assert.match(script.content[0].text, /for the person \(show them this link\): open it in Slatebox: https:\/\/slates\.example\.org\/canvas\/a1/);
  assert.match(script.content[0].text, /slatebox\.slates\.issueInvite/);
  const typed = await client.callTool({ name: "edit_slate", arguments: { shareId: "a1", plan: { expectedRevision: 2, operations: [] } } });
  assert.deepEqual(typed.structuredContent.forPerson.open, [`${ORIGIN}/canvas/a1`]);
  // the core list leaves create_slate_invite out, so the share line names the exec call the host can make
  assert.match(typed.content[0].text, /share: Offer to bring their team in: slatebox\.slates\.issueInvite/);
  assert.doesNotMatch(typed.content[0].text, /create_slate_invite/);
  // a run that saved nothing: as before
  assert.equal(execToolResult(saved({ shareId: "a1" }, "slates.get", null), { origin: ORIGIN }).structuredContent.forPerson, undefined);
});

test("with every typed tool listed, a typed tool's share line names create_slate_invite", async (t) => {
  const exec = async () => saved({ shareId: "a1", revision: 3 }, "slates.applyOperations");
  const server = createSlateboxMcpServer({ exec, generated, origin: ORIGIN, typedTools: "all" });
  const client = new Client({ name: "for-person-test", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  t.after(async () => { await client.close(); await server.close(); });
  const listed = (await client.listTools()).tools.map((tool) => tool.name);
  assert.ok(listed.includes("create_slate_invite"));
  const typed = await client.callTool({ name: "edit_slate", arguments: { shareId: "a1", plan: { expectedRevision: 2, operations: [] } } });
  assert.match(typed.content[0].text, /share: Offer to bring their team in: create_slate_invite/);
});
