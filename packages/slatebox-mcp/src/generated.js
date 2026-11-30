// Reads the files generated from the Slatebox action registry (exec-plan 3.3). The package
// never lists actions by hand: every client method, the exec and describe tool definitions,
// the rules, limits, recipes and the guest prelude come from here, so an action the app adds
// appears without a package edit.
import { readFileSync } from "node:fs";

const DEFAULT_DIR = new URL("../generated/", import.meta.url);

// guest-client.js declares `export const PRELUDE = "<json string>"` and TRAILER likewise.
function readConstant(text, name) {
  const match = new RegExp(`export const ${name} = ("(?:[^"\\\\]|\\\\.)*")`).exec(text);
  if (!match) throw new Error(`guest-client.js does not export ${name}.`);
  return JSON.parse(match[1]);
}

export function loadGenerated(dir = DEFAULT_DIR) {
  const read = (name) => readFileSync(new URL(name, dir), "utf8");
  const manifest = JSON.parse(read("client.json"));
  const tools = JSON.parse(read("exec-tool.json"));
  const guest = read("guest-client.js");
  const methods = new Map(manifest.methods.map((method) => [method.name, method]));
  return { manifest, methods, tools, prelude: readConstant(guest, "PRELUDE"), trailer: readConstant(guest, "TRAILER") };
}

let cached;
export function defaultGenerated() {
  cached ??= loadGenerated();
  return cached;
}

// The Slatebox you talk to may serve more than this release carried: a newer server, or the recipes,
// integrations and Live actions a server runs when its enterprise code does. It says which at
// GET /api/v1/client.json (the methods a token may call there, and their typed tools), as data only.
// Those methods become this client's, checked here first: a name of the client's form, a route under
// /api/v1 on that same server, a typed tool that calls one of them. The prelude that runs a script
// stays this package's own; only its list of method names changes. Anything else, or no answer, and
// the package's own generated files are used as they are.
const METHOD_NAME = /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/;
const ROUTE_PATH = /^\/api\/v1(\/(\{[A-Za-z][A-Za-z0-9]*\}|[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*))+$/;
const HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const TOOL_NAME = /^[a-z][a-z0-9_]{0,63}$/;
const NAMES_LIST = /for\(const n of (\[[^\]]*\])\)/;

function servedMethod(method) {
  if (!method || typeof method !== "object" || typeof method.name !== "string" || !METHOD_NAME.test(method.name)) return false;
  const http = method.http;
  if (!http || !HTTP_METHODS.has(http.method) || typeof http.path !== "string" || !ROUTE_PATH.test(http.path)) return false;
  if (!Array.isArray(http.pathParams) || !Array.isArray(http.queryParams) || !Array.isArray(http.bodyParams)) return false;
  const placeholders = [...http.path.matchAll(/\{([A-Za-z][A-Za-z0-9]*)\}/g)].map((match) => match[1]);
  return placeholders.length === http.pathParams.length && placeholders.every((name) => http.pathParams.includes(name));
}

/** The package's generated files with a server's own methods and typed tools (GET /api/v1/client.json), checked. */
export function withServedClient(base, served) {
  if (!served || typeof served !== "object" || !Array.isArray(served.methods)) return base;
  const methods = served.methods.filter(servedMethod);
  if (!methods.length) return base;
  const names = new Set(methods.map((method) => method.name));
  if (!NAMES_LIST.test(base.prelude)) return base;
  const prelude = base.prelude.replace(NAMES_LIST, () => `for(const n of ${JSON.stringify([...names])})`);
  // the package's own exec and describe are never a served tool's name: a server cannot shadow them
  const own = new Set([base.tools?.exec?.name, base.tools?.describe?.name, "exec", "describe"].filter(Boolean));
  const typed = Array.isArray(served.typed)
    ? served.typed.filter((tool) => tool && typeof tool.name === "string" && TOOL_NAME.test(tool.name) && !own.has(tool.name) && names.has(tool.method) && tool.inputSchema && typeof tool.inputSchema === "object")
    : base.tools.typed;
  return {
    ...base,
    manifest: { ...base.manifest, methods },
    methods: new Map(methods.map((method) => [method.name, method])),
    tools: { ...base.tools, typed },
    prelude,
    served: true,
  };
}

/**
 * The client for the Slatebox at origin: its own methods when it says them (withServedClient), else this
 * package's. Never throws; a server that is not there or too old to say costs at most timeoutMs.
 */
export async function generatedFor(origin, { fetchImpl = fetch, base = defaultGenerated(), timeoutMs = 5000 } = {}) {
  try {
    const response = await fetchImpl(new URL("/api/v1/client.json", origin), { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } });
    if (!response.ok) return base;
    return withServedClient(base, await response.json());
  } catch {
    return base;
  }
}
