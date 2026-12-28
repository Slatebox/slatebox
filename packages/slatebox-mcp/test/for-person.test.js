// For the person (agent-onramps, 2026-12-11): the local server answers a run that saved a change exactly as the hosted
// /mcp does: the slate's link and the share line in the text, forPerson in structuredContent (agent-surface.mjs).
import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadGenerated } from "../src/generated.js";
import { SELF_HOST_LINE, createSlateboxMcpServer, execToolResult, withSelfHostOnce } from "../src/server.js";
import * as local from "../src/typed-tools.js";

const hosted = await import(new URL("../../../web/app/server/actions/agent-surface.mjs", import.meta.url));
const generated = loadGenerated(new URL("../generated/", import.meta.url));
const ORIGIN = "https://slates.example.org";
const saved = (result, method = "slates.create", mode = "save") => ({
  execId: "x1", status: "completed", mode: "save", idempotencyKey: "k", logs: [], usage: { calls: 1, maxCalls: 64 },
  calls: [{ n: 1, method, mode, ok: true, status: 200, ms: 3 }], result,
});

const shared = () => saved({
  linkId: "L1", shareId: "a1", links: [{ label: "View slate", kind: "view", url: `${ORIGIN}/s/L1` }, { label: "Edit in Slatebox", kind: "edit", url: `${ORIGIN}/canvas/a1` }],
  say: `[View slate](${ORIGIN}/s/L1). Anyone with these links can open them until the link is turned off.`,
}, "links.share");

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
  // a slate's links (links.*): the answer's own sentence, and never the slate's address in its place
  shared(),
  saved({ made: { linkId: "L1" }, both: [shared().result, { ...shared().result, say: "[View slate](two). Done." }] }, "links.share"),
  saved("cut", "links.share"),
  saved({ ...shared().result, links: [{ label: "View slate", kind: "view", url: "https://other.example.com/s/L1" }] }, "links.share"),
  saved(shared().result, "links.get", "read"),
  saved({ linkId: "L1", off: true, slateId: "a1", shareId: "a1", say: "The link is off. The slate stays." }, "links.turnOff"),
  saved({ shareId: "a1" }, "links.turnOff"),
  { ...saved({ shareId: "a1", url: `${ORIGIN}/canvas/a1` }, "links.turnOff"), calls: [{ n: 1, method: "slates.create", mode: "save", ok: true }, { n: 2, method: "links.turnOff", mode: "save", ok: true }] },
  saved({ shareId: "a1", url: `${ORIGIN}/canvas/a1`, course: { quickRunUrl: `${ORIGIN}/library/e/play?run=quick` } }),
];

test("forPerson, its lines and the typed tool text match the hosted server's, case by case", () => {
  const tool = generated.tools.typed.find((t) => t.name === "create_slate");
  for (const output of cases)
    for (const origin of [ORIGIN, null])
      for (const via of ["tool", "exec"])
        for (const canShare of [undefined, true, false, null])
          for (const offer of [undefined, true, false])
            for (const made of [undefined, null, "private", "project"]) {
          const label = JSON.stringify({ output: output.result, origin, via, canShare, offer, made });
          const o = { origin, via, ...(canShare !== undefined && { canShare }), ...(offer !== undefined && { offer }), ...(made !== undefined && { made }) };
          assert.deepEqual(local.forPerson(output, o), hosted.forPerson(output, o), label);
          assert.deepEqual(local.forPersonLines(local.forPerson(output, o)), hosted.forPersonLines(hosted.forPerson(output, o)), label);
          assert.equal(local.typedToolText(tool, output, o), hosted.typedToolText(tool, output, o), label);
        }
  for (const key of ["LINK_MADE", "LINK_OFF"]) assert.equal(local[key], hosted[key], key);
  assert.equal(local.PERSON_LINKS_MAX, hosted.PERSON_LINKS_MAX);
  assert.equal(local.OFFER_SAY_INVITE, hosted.OFFER_SAY_INVITE);
  assert.equal(local.OFFER_SAY_SHARE, hosted.OFFER_SAY_SHARE);
  // agent-made-slate-landing (2026-12-16): the sentence the agent passes on, and what a typed tool's call made
  for (const key of ["TELL_PRIVATE", "TELL_INVITE", "TELL_SHARE", "TELL_PROJECT", "TELL_INVITED"]) assert.equal(local[key], hosted[key], key);
  for (const name of ["create_slate", "copy_slate", "import_mermaid", "import_diagram", "create_presentation", "edit_slate", "create_slate_invite"])
    for (const args of [{}, { shareId: "s1" }, { projectId: "p1" }, { shareId: "s1", projectId: "p1" }, null, undefined])
      assert.equal(local.madeAccess(name, args), hosted.madeAccess(name, args), `${name} ${JSON.stringify(args)}`);
  assert.match(local.typedToolText(tool, cases[0], { origin: ORIGIN, made: "private" }), /\ntell them: Your slate is ready: https:\/\/slates\.example\.org\/canvas\/a1\. It is private for now\./);
  assert.deepEqual(local.offeredShareIds([`${ORIGIN}/canvas/a1`, `${ORIGIN}/canvas/b2?x=1`]), hosted.offeredShareIds([`${ORIGIN}/canvas/a1`, `${ORIGIN}/canvas/b2?x=1`]));
  assert.match(local.typedToolText(tool, cases[6], { origin: ORIGIN }), /for the person \(hand them this link first\): Quick run, about 10 minutes: https:\/\/slates\.example\.org\/library\/a\/play\?run=quick/);
});

test("exec and a typed tool on the local server hand the person the link", async (t) => {
  // two slates: the team offer is made once per slate (agent-slate-share-loop), so each call hands over its own
  let shareId = "a1";
  const exec = async () => saved({ shareId, revision: 3 }, "slates.applyOperations");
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
  shareId = "b2";
  const typed = await client.callTool({ name: "edit_slate", arguments: { shareId: "b2", plan: { expectedRevision: 2, operations: [] } } });
  assert.deepEqual(typed.structuredContent.forPerson.open, [`${ORIGIN}/canvas/b2`]);
  // the core list leaves create_slate_invite out, so the share line names the exec call the host can make
  assert.match(typed.content[0].text, /share: Offer to bring their team in: slatebox\.slates\.issueInvite/);
  assert.doesNotMatch(typed.content[0].text, /create_slate_invite/);
  // a run that saved nothing: as before
  assert.equal(execToolResult(saved({ shareId: "a1" }, "slates.get", null), { origin: ORIGIN }).structuredContent.forPerson, undefined);
});

test("a link made or turned off: the text the model reads is that sentence, and the team offer is kept for the next save", async (t) => {
  let answer = shared();
  const client = await connected(t, { exec: async () => answer });
  const run = () => client.callTool({ name: "exec", arguments: { intent: "Share", code: "return 1" } });
  const lead = async () => (await run()).content[0].text.split("\nresult: ")[0];
  const made = await lead();
  assert.ok(made.includes(`for the person (put this in your reply as it is): ${answer.result.say}`), made);
  assert.doesNotMatch(made.replace(answer.result.say, ""), /\/canvas\/|share: |for the person \(show/);
  answer = saved({ linkId: "L1", off: true, say: "The link is off: it no longer opens for anyone. The slate stays." }, "links.turnOff");
  const off = await lead();
  assert.ok(off.includes(answer.result.say), off);
  assert.doesNotMatch(off, /https?:|share: /);
  answer = saved({ shareId: "a1", revision: 3 }, "slates.applyOperations");
  assert.match(await lead(), /share: /, "the offer was not used up");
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

// agent-made-slate-landing (2026-12-16): the local server tells the agent, as the hosted one does, who can open what the call
// made: a new slate is private, a new slate in a project is the project's, an edit of an existing slate claims nothing.
test("the local server's typed tools say who can open the slate the call made", async (t) => {
  const exec = async () => saved({ shareId: "a1", url: `${ORIGIN}/canvas/a1` });
  const server = createSlateboxMcpServer({ exec, generated, origin: ORIGIN, typedTools: "all" });
  const client = new Client({ name: "for-person-test", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  t.after(async () => { await client.close(); await server.close(); });
  const made = await client.callTool({ name: "create_slate", arguments: { kind: "diagram", brief: "Flow:\na -> b" } });
  assert.match(made.content[0].text, /\ntell them: Your slate is ready: https:\/\/slates\.example\.org\/canvas\/a1\. It is private for now\./);
  assert.equal(made.structuredContent.forPerson.tell.startsWith("Your slate is ready:"), true);
  const project = await client.callTool({ name: "import_mermaid", arguments: { mermaid: "mindmap\n  root", projectId: "p1" } });
  assert.match(project.content[0].text, /\ntell them: Your slate is ready: .*\. People in the project can open it\./);
  const edit = await client.callTool({ name: "edit_slate", arguments: { shareId: "a1", plan: { expectedRevision: 2, operations: [] } } });
  assert.match(edit.content[0].text, /\ntell them: Open the slate here: https:\/\/slates\.example\.org\/canvas\/a1\.\n/);
});

// mcp-to-people (2026-12-13): 577 MCP calls in 7 days, and people opened none of the agent-made slates. Every saved
// result says to put the link in the reply and how to draw it with show_slate; the first one in a session says once
// how to run Slatebox yourself.
const connected = async (t, options) => {
  const server = createSlateboxMcpServer({ generated, origin: ORIGIN, ...options });
  const client = new Client({ name: "for-person-test", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
};

test("a saved result tells the agent to give the link and names show_slate's view of that slate", async (t) => {
  const client = await connected(t, { exec: async () => saved({ shareId: "a1", revision: 3 }, "slates.applyOperations") });
  // the first result on the slate adds the team offer to the say line; the next gives the link alone (once per slate)
  for (const [call, say] of [
    [{ name: "exec", arguments: { intent: "Edit", code: "return 1" } }, `${local.PERSON_SAY} ${local.OFFER_SAY_INVITE}`],
    [{ name: "edit_slate", arguments: { shareId: "a1", plan: { expectedRevision: 2, operations: [] } } }, local.PERSON_SAY],
  ]) {
    const reply = await client.callTool(call);
    assert.equal(reply.structuredContent.forPerson.say, say, call.name);
    assert.deepEqual(reply.structuredContent.forPerson.view, { tool: "show_slate", arguments: { shareId: "a1" } }, call.name);
    assert.match(reply.content[0].text, /\nsay: Give the person this link in your reply, so they can open the slate and work on it\./, call.name);
    assert.match(reply.content[0].text, /\nview: call show_slate with shareId "a1" to draw the slate here/, call.name);
  }
});

test("with typed tools off, show_slate is not listed: the link and the say line, no view hint", async (t) => {
  const client = await connected(t, { exec: async () => saved({ shareId: "a1", revision: 3 }, "slates.applyOperations"), typedTools: "off" });
  assert.ok(!(await client.listTools()).tools.some((tool) => tool.name === "show_slate"));
  const reply = await client.callTool({ name: "exec", arguments: { intent: "Edit", code: "return 1" } });
  assert.deepEqual(reply.structuredContent.forPerson.open, [`${ORIGIN}/canvas/a1`]);
  assert.equal(reply.structuredContent.forPerson.view, undefined);
  assert.match(reply.content[0].text, /\nsay: Give the person this link/);
  assert.doesNotMatch(reply.content[0].text, /show_slate/);
});

test("the first result that hands the person a slate says once how to run Slatebox yourself; reads and refusals never do", async (t) => {
  let output = saved({ shareId: "a1" }, "slates.get", null);
  const session = {};
  const client = await connected(t, { exec: async () => output, session });
  const read = await client.callTool({ name: "exec", arguments: { intent: "Read", code: "return 1" } });
  assert.doesNotMatch(read.content[0].text, /npx slatebox/, "a read hands the person nothing: not yet");
  output = saved({ shareId: "a1", revision: 2 }, "slates.applyOperations");
  const first = await client.callTool({ name: "exec", arguments: { intent: "Edit", code: "return 1" } });
  assert.ok(first.content[0].text.endsWith(SELF_HOST_LINE), "said after the result, once");
  assert.match(SELF_HOST_LINE, /free and open source \(MIT\)\. `npx slatebox install` runs your own Slatebox with one command/);
  assert.match(SELF_HOST_LINE, /`npx slatebox` lists its commands/);
  assert.equal(session.selfHostSaid, true);
  const second = await client.callTool({ name: "edit_slate", arguments: { shareId: "a1", plan: { expectedRevision: 2, operations: [] } } });
  assert.doesNotMatch(second.content[0].text, /npx slatebox/, "never twice in a session");
  // --http makes a server per request with the same session: still said once
  const again = await connected(t, { exec: async () => output, session });
  assert.doesNotMatch((await again.callTool({ name: "exec", arguments: { intent: "Edit", code: "return 1" } })).content[0].text, /npx slatebox/);
  // a fresh session hears it once
  const fresh = await connected(t, { exec: async () => output });
  assert.match((await fresh.callTool({ name: "exec", arguments: { intent: "Edit", code: "return 1" } })).content[0].text, /npx slatebox install/);
  // a refusal or a failed run never carries it
  assert.equal(withSelfHostOnce({ content: [{ type: "text", text: "x" }], isError: true }, {}).content[0].text, "x");
});

test("the README says how to run Slatebox yourself: npx slatebox install, npx slatebox, and the one docker run", async () => {
  const { readFileSync } = await import("node:fs");
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.match(readme, /## Run Slatebox yourself/);
  assert.match(readme, /npx slatebox install/);
  assert.match(readme, /docker run -d --name slatebox -p 7070:7070 -v slatebox-data:\/data ghcr\.io\/slatebox\/slatebox/);
  assert.match(readme, /show_slate/);
});

test("a saved slate that also names a quick run keeps both says: the slate's own, and the quick run's beside it", () => {
  for (const surface of [local, hosted]) {
    const both = cases[cases.length - 1];
    const next = surface.forPerson(both, { origin: ORIGIN });
    const slateOnly = surface.forPerson(cases[0], { origin: ORIGIN });
    assert.equal(next.say, slateOnly.say, "the saved slate's say is not overwritten");
    assert.equal(next.quickRunSay, local.QUICK_RUN_SAY);
    assert.deepEqual(next.quickRuns, [`${ORIGIN}/library/e/play?run=quick`]);
    const lines = surface.forPersonLines(next);
    assert.ok(lines.includes(`say: ${slateOnly.say}`), lines.join("\n"));
    assert.ok(lines.includes(`say: ${local.QUICK_RUN_SAY}`), lines.join("\n"));
    const readOnly = surface.forPerson(cases[6], { origin: ORIGIN });
    assert.equal(readOnly.say, local.QUICK_RUN_SAY, "a read naming quick runs says the quick run's line");
  }
});

// agent-slates-opened (2026-12-13): every OAuth connection that week held slates:read and slates:write only, and the share
// line named an invite call those tokens are refused (403 insufficient_scope). A token that cannot share is never told to.
test("the share line names the invite call only for a token that may share; else the person shares from the slate", () => {
  for (const surface of [local, hosted]) {
    for (const via of ["tool", "exec"]) {
      const without = surface.forPerson(cases[0], { origin: ORIGIN, via, canShare: false });
      assert.equal(without.share, surface.SHARE_BY_PERSON);
      assert.doesNotMatch(surface.forPersonLines(without).join("\n"), /issueInvite|create_slate_invite/);
      assert.match(without.share, /presses Share on the slate/);
      const holding = surface.forPerson(cases[0], { origin: ORIGIN, via, canShare: true });
      assert.match(holding.share, via === "exec" ? /slatebox\.slates\.issueInvite/ : /create_slate_invite/);
      const unknown = surface.forPerson(cases[0], { origin: ORIGIN, via, canShare: null });
      assert.match(unknown.share, /If that answers insufficient_scope, the person presses Share on the slate/);
    }
    // after an invite was made, the line says to send it, whatever the scope
    assert.equal(surface.forPerson(cases[2], { origin: ORIGIN, canShare: false }).share, surface.INVITED_SHARE);
  }
});

test("the local server learns in the session whether its token may share, from an invite call's answer", async (t) => {
  let next = saved({ shareId: "a1", revision: 3 }, "slates.applyOperations");
  const exec = async () => next;
  const server = createSlateboxMcpServer({ exec, generated, origin: ORIGIN });
  const client = new Client({ name: "for-person-share-test", version: "1.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  t.after(async () => { await client.close(); await server.close(); });
  const run = () => client.callTool({ name: "exec", arguments: { intent: "Edit", code: "return 1" } });
  // not known yet: both ways
  assert.match((await run()).content[0].text, /issueInvite.*If that answers insufficient_scope/);
  // an invite refused for the scope: from then on, the person's way only
  next = { ...saved({ shareId: "a1", revision: 4 }, "slates.applyOperations"), calls: [
    { n: 1, method: "slates.applyOperations", mode: "save", ok: true, status: 200, ms: 3 },
    { n: 2, method: "slates.issueInvite", mode: "save", ok: false, status: 403, code: "insufficient_scope", ms: 2 },
  ] };
  await run();
  // the next slate handed over (a1 had its offer already): the person's way only
  next = saved({ shareId: "b2", revision: 5 }, "slates.applyOperations");
  const after = await run();
  assert.doesNotMatch(after.content[0].text, /issueInvite/);
  assert.match(after.content[0].text, /share: To bring their team in, the person presses Share on the slate/);
  assert.equal(after.structuredContent.forPerson.share, local.SHARE_BY_PERSON);
});

test("learnShare: an invite that worked says yes, one refused for the scope says no, anything else leaves it", async () => {
  const { learnShare } = await import("../src/server.js");
  const session = {};
  assert.equal(learnShare(session, { calls: [{ method: "slates.issueInvite", ok: false, code: "slate_not_found" }] }), null);
  assert.equal(learnShare(session, { calls: [{ method: "slates.issueInvite", ok: false, code: "insufficient_scope" }] }), false);
  assert.equal(learnShare(session, { calls: [{ method: "slates.create", ok: true }] }), false);
  assert.equal(learnShare(session, { calls: [{ method: "slates.issueInvite", ok: true }] }), true);
});

// agent-slate-share-loop (2026-12-14): PROD, 7 days, agents made 21 slates, owners hand-edited 13, and 0 were shared. The
// say line now asks the agent to offer the team a way in, once per slate in a session: an invite it can make, or (no
// slates:share) the person's Share step. Later results on the same slate give the link only; a new slate gets its offer.
test("the team offer: once per slate in a session, in the say line, invite or Share by what the token may do", async (t) => {
  let next = saved({ shareId: "a1", revision: 3 }, "slates.applyOperations");
  const session = {};
  const client = await connected(t, { exec: async () => next, session });
  const run = () => client.callTool({ name: "exec", arguments: { intent: "Edit", code: "return 1" } });
  const first = await run();
  assert.equal(first.structuredContent.forPerson.say, `${local.PERSON_SAY} ${local.OFFER_SAY_INVITE}`);
  assert.match(first.content[0].text, /\nsay: [^\n]*Then ask once whether they want their team on it/);
  assert.match(first.content[0].text, /\nshare: /);
  // the same slate again, by exec or a typed tool: the link, no offer, no share line
  for (const again of [await run(), await client.callTool({ name: "edit_slate", arguments: { shareId: "a1", plan: { expectedRevision: 3, operations: [] } } })]) {
    assert.equal(again.structuredContent.forPerson.say, local.PERSON_SAY);
    assert.equal(again.structuredContent.forPerson.share, undefined);
    assert.doesNotMatch(again.content[0].text, /\nshare: |Then ask once|Then tell them once/);
    assert.deepEqual(again.structuredContent.forPerson.open, [`${ORIGIN}/canvas/a1`]);
  }
  // --http: a new server with the same session remembers the slate
  const other = await connected(t, { exec: async () => next, session });
  assert.equal((await other.callTool({ name: "exec", arguments: { intent: "Edit", code: "return 1" } })).structuredContent.forPerson.share, undefined);
  // a new slate gets its own offer
  next = saved({ shareId: "b2", url: `${ORIGIN}/canvas/b2` });
  assert.match((await run()).structuredContent.forPerson.say, /Then ask once/);
  // an invite made on an offered slate still says to send it
  next = saved({ shareId: "a1", url: `${ORIGIN}/canvas/key` }, "slates.issueInvite");
  assert.equal((await run()).structuredContent.forPerson.share, local.INVITED_SHARE);
  // a token without slates:share: the offer points to Share on the slate
  assert.equal(local.forPerson(saved({ shareId: "c3" }, "slates.applyOperations"), { origin: ORIGIN, canShare: false }).say, `${local.PERSON_SAY} ${local.OFFER_SAY_SHARE}`);
  assert.match(local.OFFER_SAY_SHARE, /Share on the slate/);
  for (const words of [local.OFFER_SAY_INVITE, local.OFFER_SAY_SHARE]) {
    assert.doesNotMatch(words, /\bAI\b/);
    assert.match(words, /once/);
  }
});
