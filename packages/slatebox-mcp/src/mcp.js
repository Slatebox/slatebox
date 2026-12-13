// The MCP server: exec and describe, one typed tool per client method, prompts
// and resources.
//   stdio (default)                 for agent hosts that start a command
//   --http [--port N]               loopback Streamable HTTP at http://127.0.0.1:N/mcp
//   --typed-tools core|all|off      which typed tools are listed (default core, about ten; or
//                                   SLATEBOX_MCP_TYPED_TOOLS). exec and describe are always listed;
//                                   every typed tool answers by name. With --http, /mcp?tools= too.
// SLATEBOX_API_TOKEN is your personal access token; SLATEBOX_BASE_URL (or --base-url) your
// Slatebox origin. A script runs in this process with your rights: there is no sandbox.
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { apiOrigin, createClient, DEFAULT_ORIGIN, UsageError } from "./client/index.js";
import { createExec } from "./exec/index.js";
import { defaultGenerated, generatedFor } from "./generated.js";
import { createSlateboxMcpServer } from "./server.js";
import { startHttp } from "./http-server.js";
import { typedToolsMode } from "./typed-tools.js";

export const DEFAULT_HTTP_PORT = 3917;

/** `slatebox-mcp --help` (and `slatebox mcp --help`, with that name). */
export function mcpHelp(name = "slatebox-mcp") {
  return `Usage: ${name} [--base-url ORIGIN] [--typed-tools core|all|off] [--http [--port N]]
       ${name === "slatebox-mcp" ? "slatebox-mcp exec | describe ...   (the same as slatebox exec | describe; see slatebox-mcp exec --help)" : "slatebox exec | describe ...       (see slatebox exec --help)"}

The Slatebox MCP server: exec and describe, one typed tool per client method, prompts and resources.

  (no option)            stdio, for agent hosts that start a command
  --http [--port N]      loopback Streamable HTTP at http://127.0.0.1:N/mcp (default port ${DEFAULT_HTTP_PORT});
                         needs SLATEBOX_API_TOKEN, sent as the bearer token
  --typed-tools core|all|off
                         which typed tools are listed: core (the default, about ten),
                         all, or off (or SLATEBOX_MCP_TYPED_TOOLS); exec and describe
                         are always listed, every typed tool answers by name, and
                         describe lists every method; with --http, /mcp?tools=all too
  --base-url ORIGIN      your Slatebox (or SLATEBOX_BASE_URL; default ${DEFAULT_ORIGIN})
  --help                 this text

Your coding agent's diagrams on Slatebox (Claude Code and Codex, per project, opt-in):
  ${name === "slatebox-mcp" ? "slatebox-mcp" : "npx slatebox-mcp"} connect [--base-url ORIGIN] [--yes] ...
                         the agent's \`\`\`mermaid blocks appear on a slate, updated in place;
                         your edits there come back with your next message
  ${name === "slatebox-mcp" ? "slatebox-mcp" : "npx slatebox-mcp"} status [--json] [--check]    what it does here
  ${name === "slatebox-mcp" ? "slatebox-mcp" : "npx slatebox-mcp"} disconnect [--forget]        take it out (your slates stay)

SLATEBOX_API_TOKEN is your personal access token (Profile > Developer in your Slatebox). Without
one the prompts and the client docs work and every tool says it needs a token. A script runs in
this process with your rights: there is no sandbox.
`;
}

/** What every tool answers when the server started without a token. */
function tokenRequired() {
  return Object.assign(new Error("No Slatebox token: set SLATEBOX_API_TOKEN to a personal access token from your Slatebox and restart this server. The prompts work without one."), { code: "sign_in_required", status: 401 });
}

/**
 * Start the MCP server (stdio, or loopback HTTP with --http). `slatebox-mcp` and `slatebox mcp`
 * both call this. It resolves once the server is connected; the process then lives as long as the
 * transport does.
 * @param {string[]} argv options after the command name
 * @param {{env?: object, stderr?: any}} [io]
 */
export async function startMcp(argv = [], io = {}) {
  const env = io.env ?? process.env;
  const stderr = io.stderr ?? process.stderr;
  let values;
  try {
    ({ values } = parseArgs({ args: argv, options: {
      http: { type: "boolean" }, port: { type: "string" }, host: { type: "string" }, "base-url": { type: "string" },
      "typed-tools": { type: "string" },
    } }));
  } catch {
    throw new UsageError("Usage: slatebox-mcp [--base-url ORIGIN] [--typed-tools core|all|off] [--http [--port N]]");
  }
  const typedOption = values["typed-tools"] ?? env.SLATEBOX_MCP_TYPED_TOOLS;
  const typedTools = typedToolsMode(typedOption);
  if (!typedTools) throw new UsageError("--typed-tools (or SLATEBOX_MCP_TYPED_TOOLS) is core, all or off.");
  const token = env.SLATEBOX_API_TOKEN;
  const baseUrl = apiOrigin(values["base-url"] || env.SLATEBOX_BASE_URL || DEFAULT_ORIGIN);
  const generated = defaultGenerated();
  if (!token) {
    // No Slatebox yet: the prompts and the client docs still work;
    // every tool answers that it needs a token. The HTTP server always needs one: it is the bearer.
    if (values.http) throw new UsageError("Set SLATEBOX_API_TOKEN to a personal access token.");
    if (values.port !== undefined || values.host !== undefined) throw new UsageError("--port and --host go with --http.");
    stderr.write("SLATEBOX_API_TOKEN is not set: the prompts and the client docs work; the tools need a personal access token.\n");
    const exec = async () => { throw tokenRequired(); };
    await createSlateboxMcpServer({ exec, generated, typedTools, origin: baseUrl }).connect(new StdioServerTransport());
    return;
  }
  // With a token: the methods and typed tools this Slatebox serves (its recipes, integrations and Live too), checked.
  const served = await generatedFor(baseUrl);
  const client = createClient({ baseUrl, token, generated: served });
  const exec = createExec({ baseUrl, token, generated: served });
  const instance = client.instance?.describe ? () => client.instance.describe({}) : undefined;
  // asked: the state a --http request names in its address (/mcp?tools=all), else this server's.
  // One session for this process: the run-it-yourself line is said once, not on every --http request's server.
  const session = {};
  const createServerForRequest = (asked) => createSlateboxMcpServer({ exec, generated: served, instance, typedTools: asked || typedTools, origin: baseUrl, session });
  if (!values.http) {
    if (values.port !== undefined || values.host !== undefined) throw new UsageError("--port and --host go with --http.");
    await createServerForRequest().connect(new StdioServerTransport());
    return;
  }
  const port = values.port === undefined ? DEFAULT_HTTP_PORT : Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UsageError("--port is a port number.");
  const listening = await startHttp({ host: values.host ?? "127.0.0.1", port, token, createServerForRequest });
  stderr.write(`Slatebox MCP listening at ${listening.url} (loopback only; send your Slatebox token as the bearer token)\n`);
}

