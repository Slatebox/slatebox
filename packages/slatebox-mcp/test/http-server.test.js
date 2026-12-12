// src/http-server.js, the `slatebox-mcp --http` listener, on its own (posture-1213 coverage P2-7): it starts on
// port 0, an MCP client initializes over Streamable HTTP and lists tools, and every refusal it promises holds:
// loopback only, loopback Host and Origin only, its own bearer token only, /mcp only, POST only, a body cap.
import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { UsageError } from "../src/client/index.js";
import { LOOPBACK_HOST, sameToken, startHttp } from "../src/http-server.js";

const token = "sbx_fake_http_listener";

// a fresh MCP server per request, as src/mcp.js makes one; it records the tools mode each request asked for
function serverFactory() {
  const asked = [];
  const createServerForRequest = (tools) => {
    asked.push(tools);
    const server = new Server({ name: "fixture", version: "0.0.0" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [{ name: tools === "all" ? "every_tool" : "exec", description: "fixture", inputSchema: { type: "object", properties: {} } }],
    }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => ({ content: [{ type: "text", text: `ran ${request.params.name}` }] }));
    return server;
  };
  return { asked, createServerForRequest };
}

async function listening(t) {
  const factory = serverFactory();
  const http = await startHttp({ port: 0, token, createServerForRequest: factory.createServerForRequest });
  t.after(() => http.close());
  return { ...http, asked: factory.asked };
}

// one raw request, with whatever Host/Origin/Authorization a test gives
function raw(port, { method = "POST", path = "/mcp", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: LOOPBACK_HOST, port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => {
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, json, text });
      });
    });
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}
const INIT = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "0" } } });
const authed = { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" };

test("startHttp: binds 127.0.0.1 on port 0; an MCP client initializes and lists tools with the token", async (t) => {
  const http = await listening(t);
  assert.ok(http.port > 0);
  assert.equal(http.url, `http://127.0.0.1:${http.port}/mcp`);
  assert.equal(http.server.address().address, "127.0.0.1");

  const client = new Client({ name: "http-test", version: "0.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(http.url), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name), ["exec"]);
  const ran = await client.callTool({ name: "exec", arguments: {} });
  assert.equal(ran.content[0].text, "ran exec");
  await client.close();
  // no ?tools= in the address: the server's own mode (undefined)
  assert.ok(http.asked.length >= 2);
  assert.ok(http.asked.every((mode) => mode === undefined));
});

test("startHttp: /mcp?tools=all reaches the per-request server; an unknown mode is a 400", async (t) => {
  const http = await listening(t);
  const client = new Client({ name: "http-test", version: "0.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${http.url}?tools=%20ALL%20`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  assert.deepEqual((await client.listTools()).tools.map((tool) => tool.name), ["every_tool"]);
  await client.close();
  assert.ok(http.asked.includes("all"));

  const bad = await raw(http.port, { path: "/mcp?tools=everything", headers: authed, body: INIT });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, "invalid_request");
});

test("startHttp: refuses another interface and a missing token before listening", async () => {
  const { createServerForRequest } = serverFactory();
  await assert.rejects(startHttp({ host: "0.0.0.0", port: 0, token, createServerForRequest }), (error) => error instanceof UsageError && /127\.0\.0\.1 only/.test(error.message));
  await assert.rejects(startHttp({ port: 0, token: "", createServerForRequest }), (error) => error instanceof UsageError && /SLATEBOX_API_TOKEN/.test(error.message));
});

test("startHttp: a request whose Host or Origin is not loopback is refused (no DNS rebinding)", async (t) => {
  const http = await listening(t);
  for (const host of ["evil.example", `evil.example:${http.port}`, "127.0.0.1:1", `127.0.0.1.evil.example:${http.port}`]) {
    const res = await raw(http.port, { headers: { ...authed, host }, body: INIT });
    assert.equal(res.status, 403, host);
    assert.equal(res.json.error.code, "forbidden_host", host);
  }
  for (const origin of ["https://evil.example", `https://127.0.0.1:${http.port}`, `http://localhost:${http.port + 1}`, "null"]) {
    const res = await raw(http.port, { headers: { ...authed, origin }, body: INIT });
    assert.equal(res.status, 403, origin);
    assert.equal(res.json.error.code, "forbidden_origin", origin);
  }
  // loopback names and a loopback Origin on the same port are let through
  for (const host of [`localhost:${http.port}`, `127.0.0.1:${http.port}`, "127.0.0.1"]) {
    const res = await raw(http.port, { headers: { ...authed, host, origin: `http://localhost:${http.port}` }, body: INIT });
    assert.equal(res.status, 200, `${host}: ${res.text.slice(0, 200)}`);
  }
});

test("startHttp: only its own token, as a bearer token", async (t) => {
  const http = await listening(t);
  for (const authorization of [undefined, "", `Bearer ${token}x`, `Basic ${token}`, `bearer ${token}`, "Bearer "]) {
    const headers = { ...authed };
    if (authorization === undefined) delete headers.authorization; else headers.authorization = authorization;
    const res = await raw(http.port, { headers, body: INIT });
    assert.equal(res.status, 401, String(authorization));
    assert.equal(res.json.error.code, "unauthorized");
    assert.equal(res.headers["www-authenticate"], "Bearer");
  }
  assert.equal(http.asked.length, 0, "no MCP server was made for a refused request");
});

test("startHttp: /mcp only, POST only, JSON only, 128 KB at most", async (t) => {
  const http = await listening(t);
  const other = await raw(http.port, { path: "/admin", headers: authed, body: INIT });
  assert.equal(other.status, 404);
  assert.equal(other.json.error.code, "unknown_route");
  const get = await raw(http.port, { method: "GET", headers: authed });
  assert.equal(get.status, 405);
  assert.equal(get.headers.allow, "POST");
  const notJson = await raw(http.port, { headers: authed, body: "{not json" });
  assert.equal(notJson.status, 400);
  assert.equal(notJson.json.error.code, "invalid_json");
  const big = await raw(http.port, { headers: authed, body: JSON.stringify({ pad: "x".repeat(130 * 1024) }) });
  assert.equal(big.status, 413);
  assert.equal(big.json.error.code, "payload_too_large");
  assert.equal(http.asked.length, 0);
});

test("startHttp: close() stops the listener", async () => {
  const { createServerForRequest } = serverFactory();
  const http = await startHttp({ port: 0, token, createServerForRequest });
  await http.close();
  await assert.rejects(raw(http.port, { headers: authed, body: INIT }), (error) => error.code === "ECONNREFUSED");
});

test("sameToken: equal strings only, never an empty one", () => {
  assert.equal(sameToken(token, token), true);
  assert.equal(sameToken(`${token} `, token), false);
  assert.equal(sameToken("", token), false);
  assert.equal(sameToken(undefined, token), false);
  assert.equal(sameToken(["x"], token), false);
});
