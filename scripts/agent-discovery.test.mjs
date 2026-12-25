// /llms.txt and /.well-known/mcp(.json) (server/mcp/agent-discovery.mjs), and the served OpenAPI
// document's servers (server/actions/http.mjs servedOpenApi). Review of the site work, 2026-11-30:
// app.slatebox.com answered /llms.txt and /.well-known/mcp with a 200 HTML page (the app's own), and
// /api/v1/openapi.json named its server as a relative /api/v1, so an agent reading either on its own
// got a broken file or no base address. Each case here failed on community/main 4596e0e0.
import assert from "node:assert/strict";
import express from "express";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { AGENT_DISCOVERY_PATHS, CORE_TOOLS, MCP_SERVER_CARD_FILE, llmsText, mountAgentDiscovery, serverCard } from "../web/app/server/mcp/agent-discovery.mjs";
import { SERVER_CARD_PATH } from "../web/app/server/mcp/endpoint.mjs";
import { mountHttp, servedOpenApi } from "../web/app/server/actions/http.mjs";
import { createAppRegistry } from "../web/app/server/actions/index.mjs";
import { buildOpenApi } from "../web/app/server/actions/openapi.mjs";
import { picturesOn } from "./pictures-on.mjs";

async function listen(t, app) {
  // Stands in for the app's own page, which Meteor serves after these routes.
  app.use((_req, res) => res.type("html").send("<!doctype html><p>app</p>"));
  const listening = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => listening.once("listening", resolve));
  t.after(() => new Promise((resolve) => listening.close(resolve)));
  return `http://127.0.0.1:${listening.address().port}`;
}

async function discovery(t, origin) {
  const app = express();
  mountAgentDiscovery(app, { origin: () => origin });
  return listen(t, app);
}

test("/llms.txt is plain text naming this server's MCP endpoint, API and OpenAPI document", async (t) => {
  const base = await discovery(t, "https://slatebox.example.org/");
  const response = await fetch(base + AGENT_DISCOVERY_PATHS.llms);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/plain/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  const text = await response.text();
  // Restated (3D on by default, 2026-12-25): a server nobody has set up says its 3D line too.
  assert.equal(text, llmsText("https://slatebox.example.org", { solids: true }));
  assert.match(text, /^- 3D: /m);
  assert.match(text, /^# Slatebox at slatebox\.example\.org\n/);
  for (const address of ["https://slatebox.example.org/mcp", "https://slatebox.example.org/api/v1", "https://slatebox.example.org/api/v1/openapi.json", "--base-url https://slatebox.example.org"])
    assert.ok(text.includes(address), address);
  // A self-hosted server describes itself, never Slatebox Cloud's endpoints.
  assert.ok(!text.includes("app.slatebox.com"));
  assert.ok(!/<html|<!doctype/i.test(text));
});

test("/.well-known/mcp and mcp.json are the same JSON server card, at this server's address", async (t) => {
  const base = await discovery(t, "https://app.slatebox.com");
  for (const path of [AGENT_DISCOVERY_PATHS.card, AGENT_DISCOVERY_PATHS.cardJson]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get("content-type"), /^application\/json/);
    const card = await response.json();
    assert.deepEqual(card, JSON.parse(JSON.stringify(serverCard("https://app.slatebox.com"))));
    assert.equal(card.name, "com.slatebox/slatebox");
    assert.deepEqual(card.remotes, [{ type: "streamable-http", url: "https://app.slatebox.com/mcp" }]);
    assert.equal(card.api.openapi, "https://app.slatebox.com/api/v1/openapi.json");
  }
});

test("below or beside the paths: 404 JSON or 405, never the app's page", async (t) => {
  const base = await discovery(t, "https://app.slatebox.com");
  const below = await fetch(base + "/llms.txt/more");
  assert.equal(below.status, 404);
  assert.match(below.headers.get("content-type"), /^application\/json/);
  const post = await fetch(base + "/.well-known/mcp", { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD");
  // Anything else still reaches the app.
  assert.match(await (await fetch(base + "/canvas/new")).text(), /<p>app<\/p>/);
});

test("the served OpenAPI document names this server's absolute API base", async (t) => {
  // with every part turned on: a server leaves the routes of the design studio and of the museums' pictures out while they are off (studio-gate.test.mjs)
  // (cutting out a photo is on where its files have a folder)
  t.after(picturesOn());
  for (const [name, value] of [["SLATEBOX_DESIGN", "1"], ["SLATEBOX_PHOTO_LINKS", "1"], ["SLATEBOX_CUTOUT_DIR", "/srv/cutout"]]) {
    const was = process.env[name];
    process.env[name] = value;
    t.after(() => { if (was === undefined) delete process.env[name]; else process.env[name] = was; });
  }
  const registry = createAppRegistry();
  const doc = buildOpenApi(registry);
  assert.deepEqual(doc.servers, [{ url: "/api/v1" }], "the generated document keeps the relative base");
  assert.deepEqual(servedOpenApi(doc, "https://app.slatebox.com/").servers, [{ url: "https://app.slatebox.com/api/v1" }]);
  assert.deepEqual(servedOpenApi(doc, "http://localhost:3000").servers, [{ url: "http://localhost:3000/api/v1" }]);
  // Unknown or odd origins (a path prefix, nothing at all) keep the relative base rather than guess.
  for (const origin of [undefined, "", "https://example.org/slatebox", "not a url"]) assert.equal(servedOpenApi(doc, origin), doc, String(origin));

  const app = express();
  mountHttp(app, registry, { express, authenticate: async () => null, origin: () => "https://slatebox.example.org" });
  const base = await listen(t, app);
  const served = await (await fetch(base + "/api/v1/openapi.json")).json();
  assert.deepEqual(served.servers, [{ url: "https://slatebox.example.org/api/v1" }]);
  assert.deepEqual({ ...served, servers: doc.servers }, JSON.parse(JSON.stringify(doc)));
});

test("/.well-known/mcp/server-card.json reaches the MCP server card route mounted after discovery; other paths below still 404", async (t) => {
  assert.equal(MCP_SERVER_CARD_FILE, SERVER_CARD_PATH);
  const app = express();
  mountAgentDiscovery(app, { origin: () => "https://app.slatebox.com" });
  // stands in for mountMcp's card route, which apiHooks.js mounts after discovery
  app.get(SERVER_CARD_PATH, (_req, res) => res.status(200).json({ toolList: { typedInAll: 1 } }));
  const base = await listen(t, app);
  const card = await fetch(base + SERVER_CARD_PATH);
  assert.equal(card.status, 200);
  assert.deepEqual(await card.json(), { toolList: { typedInAll: 1 } });
  const other = await fetch(base + "/.well-known/mcp/elsewhere.json");
  assert.equal(other.status, 404);
  assert.match(other.headers.get("content-type"), /^application\/json/);
});

// 2026-12-16 (aeo/agent-answers-1216): /llms.txt said "about ten core typed tools are listed (create_slate,
// import_mermaid, edit_slate, show_slate and others)" while tools/list names eleven by default; the README had been
// corrected (packages/slatebox-mcp/test/packaging.test.js) and this file had not. It names the manifest's core list now.
test("/llms.txt names exactly the core typed tools the manifest lists by default, and how many", () => {
  const manifest = JSON.parse(readFileSync(new URL("../packages/slatebox-mcp/generated/exec-tool.json", import.meta.url), "utf8"));
  const core = manifest.typed.filter((tool) => tool.core).map((tool) => tool.name);
  assert.deepEqual([...CORE_TOOLS], core);
  const text = llmsText("https://app.slatebox.com");
  const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  assert.ok(text.includes(`these ${words[core.length] ?? core.length} core typed tools are listed: `), "the count of core tools");
  const said = text.match(/core typed tools are listed: ([^;]*);/)?.[1] ?? "";
  assert.deepEqual(said.split(/, | and /), core);
  assert.doesNotMatch(text, /about ten|and others\)/);
});

// 3D is a switch: /llms.txt names its methods where it is on and is the same file as before where it is off.
test("/llms.txt says what an agent can do in 3D only where 3D is on, and calls none of it a tool", async (t) => {
  const app = express();
  let on = false;
  mountAgentDiscovery(app, { origin: () => "https://slatebox.example.org", solids: () => on });
  const base = await listen(t, app);
  const read = async () => (await fetch(base + "/llms.txt")).text();
  const off = await read();
  assert.equal(off, llmsText("https://slatebox.example.org"));
  assert.doesNotMatch(off, /\b3D\b|solids\.|space3d|view=3d/);
  on = true;
  const line = (await read()).split("\n").find((l) => l.startsWith("- 3D: "));
  for (const word of ["solids.check", "solids.picture", "solids.export", "presentations.setLift", "space3d", "https://slatebox.example.org/canvas/<shareId>?view=3d", "methods, not listed tools", "Flat parts. No bends, no toolpaths.", "Words are not in files yet."]) assert.ok(line.includes(word), word);
  assert.ok(!line.includes("app.slatebox.com"));
  assert.equal((await read()).split("\n").filter((l) => !l.startsWith("- 3D: ")).join("\n"), off);
});

// 2026-12-16: the Slatebox connector is published in Claude's connector directory. Slatebox Cloud's /llms.txt says so,
// with the directory's address and the custom connector only for every tool; a self-hosted server is in no directory.
test("/llms.txt on Slatebox Cloud adds Claude from the connector directory; a self-hosted server's does not", () => {
  const cloud = llmsText("https://app.slatebox.com");
  const line = cloud.split("\n").find((l) => l.startsWith("- Claude: "));
  assert.equal(line, "- Claude: add the Slatebox connector from Claude's connector directory (Settings, then Connectors): https://claude.ai/directory?q=slatebox. It connects to https://app.slatebox.com/mcp/apps, the slate tools; for every tool, add https://app.slatebox.com/mcp as a custom connector instead.");
  assert.doesNotMatch(cloud, /in review|not (yet )?listed|isn.t listed/i);
  const own = llmsText("https://slatebox.example.org");
  assert.doesNotMatch(own, /^- Claude: |connector directory/m);
});
