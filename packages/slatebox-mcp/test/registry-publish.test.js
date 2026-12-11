// The official MCP Registry gets each release's server.json (agent-onramps, 2026-12-11): until then every registry
// publish was by hand, and the registry listed 0.20.3 while npm served 0.22.1. server.json names the package's own
// version, and .github/workflows/mcp-registry-publish.yml publishes it after the npm publish, with the owner's DNS key
// from the MCP_REGISTRY_KEY secret, passed only through the environment.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const manifest = JSON.parse(await read("../package.json"));
const server = JSON.parse(await read("../server.json"));
const workflow = await read("../../../.github/workflows/mcp-registry-publish.yml");
const npmPublish = await read("../../../.github/workflows/npm-publish-slatebox-mcp.yml");

test("server.json names this package's version, in both places, and its mcpName", () => {
  assert.equal(server.version, manifest.version);
  assert.equal(server.packages[0].identifier, manifest.name);
  assert.equal(server.packages[0].version, manifest.version);
  assert.equal(server.name, manifest.mcpName);
  assert.equal(server.name, "com.slatebox/slatebox");
});

test("the registry workflow runs after the npm publish succeeds, or by hand with a tag", () => {
  const npmName = npmPublish.match(/^name:\s*(.+)$/m)[1].trim();
  assert.match(workflow, new RegExp(`workflow_run:\\s*\\n\\s*workflows: \\['${npmName}'\\]\\s*\\n\\s*types: \\[completed\\]`));
  assert.match(workflow, /github\.event\.workflow_run\.conclusion == 'success'/);
  assert.match(workflow, /startsWith\(github\.event\.workflow_run\.head_branch, 'slatebox-mcp@'\)/);
  assert.match(workflow, /workflow_dispatch:\s*\n\s*inputs:\s*\n\s*tag:/);
  assert.match(workflow, /\^slatebox-mcp@\[0-9\]\+/, "only a release tag");
  // npm serves the version first: the registry checks the npm package's mcpName.
  assert.ok(workflow.indexOf('npm view "slatebox-mcp@$VERSION"') < workflow.indexOf("mcp-publisher publish"));
});

test("the key reaches mcp-publisher only through the environment; no key, nothing published and a notice", () => {
  assert.match(workflow, /MCP_PRIVATE_KEY: \$\{\{ secrets\.MCP_REGISTRY_KEY \}\}\s*\n\s*run: \.\/mcp-publisher login dns --domain slatebox\.com\s*$/m);
  // Every use of a secret is an environment variable's value, never part of a command.
  for (const line of workflow.split("\n").filter((l) => l.includes("secrets.")))
    assert.match(line, /^\s+[A-Z_]+: \$\{\{ secrets\.MCP_REGISTRY_KEY \}\}$/, `a secret outside env: ${line.trim()}`);
  assert.match(workflow, /MCP_REGISTRY_KEY is not set: nothing published/);
  const gated = workflow.split(/\n\s{6}- /).filter((step) => /mcp-publisher (login|publish)|npm view|actions\/checkout/.test(step));
  assert.ok(gated.length >= 4);
  for (const step of gated) assert.match(step, /if: steps\.key\.outputs\.set == 'true'/, step.split("\n")[0]);
  assert.match(workflow, /^permissions:\s*\n\s*contents: read\s*$/m, "read-only token");
  assert.match(workflow, /persist-credentials: false/);
});

test("the workflow checks server.json against the tag and the package, and pins mcp-publisher by checksum", () => {
  assert.match(workflow, /jq -r \.version packages\/slatebox-mcp\/package\.json/);
  assert.match(workflow, /jq -r \.version packages\/slatebox-mcp\/server\.json/);
  assert.match(workflow, /jq -r '\.packages\[0\]\.version' packages\/slatebox-mcp\/server\.json/);
  assert.match(workflow, /MCP_PUBLISHER_VERSION: v\d+\.\d+\.\d+/);
  assert.match(workflow, /MCP_PUBLISHER_SHA256: [0-9a-f]{64}/);
  assert.match(workflow, /sha256sum -c -/);
  assert.match(workflow, /working-directory: packages\/slatebox-mcp\s*\n\s*run: \.\.\/\.\.\/mcp-publisher publish/);
  // and checks that the registry lists the version afterward
  assert.match(workflow, /registry\.modelcontextprotocol\.io\/v0\/servers\?search=com\.slatebox\/slatebox&version=latest/);
});
