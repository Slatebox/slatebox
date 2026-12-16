// What the ChatGPT app review and the Claude directory both read on POST /mcp/apps (one shared surface, owner
// 2026-12-16), against OpenAI's app submission guidelines and Apps SDK reference (checked 2026-12-16):
// - a view's resource names the app's own origin (openai/widgetDomain, "required when submitting a plugin with UI")
//   and its "Open in Slatebox" link's target (openai/widgetCSP redirect_domains); the standard ui.csp is unchanged.
// - a refusal past a plan's limit explains what ran out or what is needed and links the plans page: no price, no
//   "Get Pro", no pay sheet action, no checkout link ("must not ... promote upgrades", "may explain plan requirements
//   and link to informational pages"). /mcp keeps the paid funnel's next step (meter-refusal-action-error.test.mjs).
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
import { renderExecTool } from "../web/app/server/actions/client-render.mjs";
import { problem } from "../web/app/server/actions/errors.mjs";
import { mountMcp } from "../web/app/server/mcp/endpoint.mjs";
import { DIRECTORY_PATH, PLANS_LINK, PLANS_URL, directoryError, directoryRefusalWords } from "../web/app/server/mcp/directory.mjs";
import { courseViewerMeta } from "../web/app/server/mcp/course-view.mjs";
import { viewerMeta } from "../web/app/server/mcp/slate-view.mjs";
import { usedUpDetails } from "../web/app/server/metering/refusal-pay.mjs";
import { agentUsedUpWords } from "../web/app/server/metering/agent-allowance.mjs";
import { resourceUpgradeWords } from "../web/app/imports/api/common/learn/public-course-caps.mjs";
import { EXEC_LIMITS } from "../web/app/server/exec/limits.mjs";
import { makeExecWorld } from "./exec-test-world.mjs";

const sdk = {
  Server, StreamableHTTPServerTransport, ListToolsRequestSchema, CallToolRequestSchema, ListPromptsRequestSchema,
  GetPromptRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema,
};
const ORIGIN = "https://app.slatebox.test";
// What a sentence that sells looks like: a price, "Get Pro", a balance or top-up to buy, an upgrade, the pay sheet.
const PITCH = /\$\s?\d|get (slatebox )?pro\b|top[- ]?up|add a balance|keep going|upgrade|pay=/i;

async function setup(t, refusal, { wrapRegistry = (registry) => registry } = {}) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } });
  t.after(() => world.close());
  world.deps.appOrigin = () => ORIGIN;
  // check_course_build's server side answers with the refusal under test (a plan's limit)
  world.deps.publicCourses = { ...(world.deps.publicCourses || {}), check: () => { throw refusal(); } };
  const app = express();
  mountMcp(app, {
    express, sdk, registry: wrapRegistry(world.registry), manifest: world.exec.manifest, tools: renderExecTool(world.exec.manifest),
    authenticate: world.authenticate, appOrigin: ORIGIN, version: "1.0",
    directory: { authenticate: world.authenticate, resourceMetadata: `${ORIGIN}/.well-known/oauth-protected-resource/mcp/apps` },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const { token } = await world.mint();
  const connect = async (path) => {
    const client = new Client({ name: "test", version: "1.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(base + path), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    t.after(() => client.close());
    return client;
  };
  return { connect };
}

const SOLD = { proAvailable: true, topUpsAvailable: true, ownKeysAvailable: false };
const USED_UP = usedUpDetails({ pay: { action: "pro", also: "topup" }, flags: SOLD, limit: "agent", origin: ORIGIN });
const USED_UP_WORDS = agentUsedUpWords("member", 15, { ownKeys: false });

test("both views name the app's own origin for ChatGPT (widgetDomain, redirect_domains); the standard CSP is unchanged", async (t) => {
  const { connect } = await setup(t, () => new Error("unused"));
  const client = await connect(DIRECTORY_PATH);
  const listed = (await client.listResources()).resources;
  assert.equal(listed.length, 2);
  for (const { uri, _meta } of listed) {
    assert.equal(_meta["openai/widgetDomain"], ORIGIN, uri);
    assert.deepEqual(_meta["openai/widgetCSP"].redirect_domains, [ORIGIN], uri);
    // the standard key carries no domain (its format differs per host) and no new allowance
    assert.equal("domain" in _meta.ui, false, uri);
    assert.deepEqual(_meta.ui.csp.resourceDomains, [], uri);
    assert.deepEqual(_meta.ui.csp.frameDomains, [], uri);
    const read = (await client.readResource({ uri })).contents[0];
    assert.deepEqual(read._meta, _meta, uri);
  }
  // the slate view still connects only to this server; the course view to nothing
  assert.deepEqual(viewerMeta(ORIGIN)["openai/widgetCSP"].connect_domains, [ORIGIN]);
  assert.deepEqual(courseViewerMeta(ORIGIN)["openai/widgetCSP"].connect_domains, []);
  assert.deepEqual(courseViewerMeta(ORIGIN).ui.csp.connectDomains, []);
  // no origin, no domain keys (never a made-up one)
  assert.equal("openai/widgetDomain" in viewerMeta(null), false);
  assert.equal("redirect_domains" in courseViewerMeta()["openai/widgetCSP"], false);
});

test("a used-up allowance on /mcp/apps says what ran out and links the plans page: no price, no Get Pro, no checkout", async (t) => {
  assert.match(USED_UP_WORDS, /\$\d|keep going/); // the app's own words do sell: this is what is cut
  const { connect } = await setup(t, () => problem(402, "pro", USED_UP_WORDS, { details: USED_UP }));
  const apps = await connect(DIRECTORY_PATH);
  const refused = await apps.callTool({ name: "check_course_build", arguments: { draftId: "d1" } });
  assert.equal(refused.isError, true);
  const { error } = refused.structuredContent;
  assert.equal(error.code, "pro");
  assert.equal(error.message, "You've used today's 15 free agent requests. They come back tomorrow.");
  assert.equal("pay" in error.details, false);
  assert.deepEqual(error.details.next, [PLANS_LINK]);
  assert.equal(error.details.allowance, "used-up");
  const text = refused.content[0].text;
  assert.doesNotMatch(text, PITCH);
  assert.match(text, new RegExp(`next step for the person \\(pass these on\\): What each plan includes: ${PLANS_URL.replace(/[.]/g, "\\.")}`));
  assert.doesNotMatch(JSON.stringify(refused.structuredContent), PITCH);
  // /mcp (not listed in a directory) keeps the paid funnel's next step, unchanged
  const full = await connect("/mcp?tools=all");
  const same = await full.callTool({ name: "check_course_build", arguments: { draftId: "d1" } });
  assert.match(same.content[0].text, /pay=pro/);
  assert.match(same.content[0].text, /keep going/);
});

test("a plan refusal thrown before the run starts is told without a pitch on /mcp/apps too", async (t) => {
  // registry.run itself refuses (the catch path in endpoint.mjs, not a failed run's output)
  const wrapRegistry = (registry) => Object.assign(Object.create(registry), {
    run: async () => { throw problem(402, "pro", USED_UP_WORDS, { details: USED_UP }); },
  });
  const { connect } = await setup(t, () => new Error("unused"), { wrapRegistry });
  const refused = await (await connect(DIRECTORY_PATH)).callTool({ name: "check_course_build", arguments: { draftId: "d1" } });
  assert.equal(refused.isError, true);
  assert.equal(refused.content[0].text, "check_course_build: pro: You've used today's 15 free agent requests. They come back tomorrow.");
  const full = await (await connect("/mcp?tools=all")).callTool({ name: "check_course_build", arguments: { draftId: "d1" } });
  assert.match(full.content[0].text, /keep going/);
});

test("a feature a plan includes is explained without a pitch (course from your own posts)", async (t) => {
  const words = resourceUpgradeWords({ tier: "member" });
  assert.match(words, /Get Pro/);
  const { connect } = await setup(t, () => problem(402, "course_resource_upgrade", words, { details: { upgrade: true, tier: "member" } }));
  const refused = await (await connect(DIRECTORY_PATH)).callTool({ name: "check_course_build", arguments: { draftId: "d1" } });
  const { error } = refused.structuredContent;
  assert.equal(error.message, "Making a course from your own posts and files is part of Slatebox Pro. You have used your free try. Taking courses is always free.");
  assert.deepEqual(error.details, { tier: "member", next: [PLANS_LINK] });
  // the code is the contract's own name for the refusal (unchanged); the words after it do not sell
  assert.doesNotMatch(refused.content[0].text.replace("check_course_build: course_resource_upgrade: ", ""), PITCH);
});

test("directoryRefusalWords and directoryError: only the pitch goes; other errors are untouched", () => {
  // the plans page itself, as the rest of the app links it: /pricing/ is a 301 to it (reviewers follow the link)
  assert.equal(PLANS_URL, "https://slatebox.com/plans/");
  assert.equal(directoryRefusalWords("You've used today's free agent requests. Get Pro or add a balance."), "You've used today's free agent requests.");
  assert.equal(directoryRefusalWords("Confirm your email to get 10 more today. Past those, keep going with Slatebox Pro, $7.50 a month, or a balance."), "Confirm your email to get 10 more today.");
  assert.equal(directoryRefusalWords("It comes back tomorrow, or keep going with Pro or your own key."), "It comes back tomorrow.");
  assert.equal(directoryRefusalWords("Slatebox's agent comes with Slatebox Pro, $8 a month, or a balance. Get Pro or top up in your profile."), "This is past what your plan includes here.");
  // confirm your email and your own key are not checkout: they stay, with the plans page after them
  const verify = usedUpDetails({ pay: { action: "verify" }, flags: { ownKeysAvailable: true }, limit: "agent", origin: ORIGIN });
  const kept = directoryError({ code: "verify", status: 402, message: "m", details: verify });
  assert.deepEqual(kept.details.next.map((link) => link.offer), ["verify", "own-key", "plans"]);
  // not a plan refusal: the same object
  const other = { code: "not_found", status: 404, message: "No slate demo.", details: { shareId: "demo" } };
  assert.equal(directoryError(other), other);
  const scope = { code: "insufficient_scope", status: 403, message: "Needs slates:write.", details: { requiredScope: "slates:write" } };
  assert.equal(directoryError(scope), scope);
});
