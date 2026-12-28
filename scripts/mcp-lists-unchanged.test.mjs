// /mcp and /mcp/apps list exactly what they did before /mcp/google existed: other companies' reviewers read those
// lists (2026-12-21). The hashes are of { tools, instructions } as tools/list and initialize answer them, for the
// open source registry and the Cloud one, recorded on 4a8f2b6df, the main this work started from. The requests are made
// to a mounted server with the Google address off and on, so its setting cannot reach another list.
// (/mcp's own two are also what the 3D work recorded on dbd27b878. import_diagram's openWorldHint changed on purpose
// between the two, in bb44a9f48, so /mcp/apps and ?tools=all differ from that record.)
// (?tools=all recorded again on main b632c04b3, whose 2.70.16 says in new words when a slate's version is kept.)
//
// If a list changed on purpose for another reason, and its reviewers may see it, print new hashes with --record.
import "./enterprise-resolve.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import express from "express";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import * as types from "@modelcontextprotocol/sdk/types.js";
import { enterpriseActions } from "./advertised-surface.mjs";

const { createAppRegistry } = await import("../web/app/server/actions/index.mjs");
const { buildClientManifest, listedManifest, renderExecTool } = await import("../web/app/server/actions/client-render.mjs");
const { mountMcp } = await import("../web/app/server/mcp/endpoint.mjs");

const APPS = "946adc13cf140eb1c042b6ef440a41371ae64715e2d4698f16ecf0836f3e49fd";
const RECORDED = {
  "open source": { "/mcp": "5d93678b9c1bd247bea6527dbf20b8e57449a57dba664c7b084d08c256b25779", "/mcp?tools=all": "30b4f4c8c20b3ebd73ad2c023b47466d652f28b3e28e5dcf40f7dc88911d8b03", "/mcp/apps": APPS },
  Cloud: { "/mcp": "adf5a4f72d28ba2d5753f1ca0ee45e0a2c3f130e0f944d855ca91664aec27753", "/mcp?tools=all": "c96411230138d94ac293844006325d3a35e17f467aae60f4007e96862d6dacb6", "/mcp/apps": APPS },
};
const EDITIONS = { "open source": () => [], Cloud: () => enterpriseActions("cloud") };

async function lists(extraActions, google) {
  const registry = createAppRegistry({ extraActions });
  const manifest = listedManifest(buildClientManifest(registry), registry.turnedOn);
  const app = express();
  const door = { authenticate: async () => ({ kind: "agent", userId: "u", scopes: ["slates:read"] }) };
  mountMcp(app, {
    express, sdk: { Server, StreamableHTTPServerTransport, ...types }, registry, manifest, tools: renderExecTool(manifest),
    ...door, appOrigin: "https://app.slatebox.com", version: "1.0", directory: door, google: google ? door : null,
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const ask = async (path, method, params) => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params && { params }) }),
      });
      return (await response.json()).result;
    };
    const found = {};
    for (const path of ["/mcp", "/mcp?tools=all", "/mcp/apps"]) {
      const { tools } = await ask(path, "tools/list");
      const { instructions } = await ask(path, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } });
      assert.ok(tools.length > 1 && instructions.length > 100, path);
      found[path] = createHash("sha256").update(JSON.stringify({ tools, instructions })).digest("hex");
    }
    return found;
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

if (process.argv.includes("--record")) {
  for (const [name, extra] of Object.entries(EDITIONS)) console.log(name, JSON.stringify(await lists(extra(), false), null, 2));
} else {
  for (const [name, extra] of Object.entries(EDITIONS))
    for (const google of [false, true])
      test(`${name}: /mcp and /mcp/apps are as recorded, the Google address ${google ? "on" : "off"}`, async () => {
        assert.deepEqual(await lists(extra(), google), RECORDED[name]);
      });
}
