// What the package says about itself when it is listed: the npm manifest, server.json for the
// official MCP Registry (registry.modelcontextprotocol.io) and the README's opening. Nothing here
// publishes anything; it pins what a publish would send so it cannot drift.
//
// Wording rules (MCP plan, "Off-model surfaces"): the comparison with Miro is allowed only in the
// README's opening, next to the not-affiliated line, and as one npm keyword. Never in a name,
// package, tool, slug, the npm or registry description, or anything the server sends an agent.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import Ajv from "ajv";
import addFormats from "ajv-formats";

const read = async (path) => readFile(new URL(path, import.meta.url), "utf8");
const manifest = JSON.parse(await read("../package.json"));
const server = JSON.parse(await read("../server.json").catch(() => "{}"));
const readme = await read("../README.md");
const packScript = await read("../../../scripts/pack-agent-tools.py");
const registrySchema = await read("./registry-server.schema.json");

// One description everywhere (agents A9): the app's constants, written here by scripts/sync-descriptions.mjs.
const { SLATEBOX_DESCRIPTION: DESCRIPTION, SLATEBOX_DESCRIPTION_SHORT, SLATEBOX_DESCRIPTION_SERVER } = await import("../../../web/app/imports/api/common/slatebox-description.mjs");
const KEYWORDS = [
  "mcp", "mcp-server", "modelcontextprotocol", "mind-map", "mindmap", "diagram", "flowchart", "whiteboard",
  "brainstorming", "retrospective", "project-planning", "gantt", "timeline", "presentation", "mermaid", "collaboration",
  "team-canvas", "open-source", "miro-alternative", "agents", "ai-agents", "claude", "chatgpt", "cursor", "self-hosted",
];
const REPOSITORY = "https://github.com/Slatebox/slatebox";
const HOMEPAGE = "https://docs.slatebox.com/developers/slateboxapi/mcp/";

test("the npm manifest carries the listing fields for a 0.4.0 or later release", () => {
  // 0.4.0 gave the `slatebox` command to the slatebox package; a 0.3.x version would reinstate the clash.
  // Any later version keeps it given away (the bin check below), so a minor or major release passes.
  const [major, minor] = manifest.version.split(".").map(Number);
  assert.match(manifest.version, /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/);
  assert.ok(major > 0 || minor >= 4, `${manifest.version} is below 0.4.0, which would give back the \`slatebox\` command`);
  assert.equal(manifest.mcpName, "com.slatebox/slatebox");
  assert.equal(manifest.description, DESCRIPTION);
  assert.deepEqual(manifest.keywords, KEYWORDS);
  assert.equal(manifest.homepage, HOMEPAGE);
  assert.deepEqual(manifest.repository, { type: "git", url: "git+" + REPOSITORY + ".git", directory: "packages/slatebox-mcp" });
  assert.deepEqual(manifest.bugs, { url: REPOSITORY + "/issues" });
  assert.equal(manifest.license, "MIT");
  assert.equal(manifest.name, "slatebox-mcp");
  assert.deepEqual(manifest.bin, { "slatebox-mcp": "src/cli.js" });
  // The `slatebox` command belongs to the npm package slatebox. Two packages naming one command
  // make npm refuse (or silently overwrite) the second install.
  assert.equal(Object.hasOwn(manifest.bin, "slatebox"), false, "slatebox-mcp must not name the slatebox command");
});

test("./commands and ./mcp are exported for the slatebox command to run in its own process", async () => {
  assert.equal(manifest.exports["./commands"], "./src/commands.js");
  assert.equal(manifest.exports["./mcp"], "./src/mcp.js");
  const commands = await import("slatebox-mcp/commands");
  assert.equal(typeof commands.run, "function");
  const mcp = await import("slatebox-mcp/mcp");
  assert.equal(typeof mcp.startMcp, "function");
  // help needs no token and no network, and returns its exit code instead of exiting.
  let out = "";
  const code = await commands.run(["exec", "--help"], { env: {}, stdout: { write: (t) => { out += t; } }, stderr: { write: () => {} } });
  assert.equal(code, 0);
  assert.match(out, /slatebox exec FILE/);
  let err = "";
  const bad = await commands.run(["nope"], { env: {}, stdout: { write: () => {} }, stderr: { write: (t) => { err += t; } } });
  assert.equal(bad, 2);
  assert.match(err, /Choose exec, describe or help/);
});

test("server.json is valid for the MCP Registry and matches the package", () => {
  const schema = JSON.parse(registrySchema);
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  assert.ok(validate(server), JSON.stringify(validate.errors, null, 2));
  assert.equal(server.$schema, "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json");
  assert.equal(server.name, manifest.mcpName, "the registry checks mcpName in the npm package against this name");
  assert.equal(server.title, "Slatebox");
  assert.equal(server.description, SLATEBOX_DESCRIPTION_SHORT);
  assert.equal(server.description, "Free, open-source (MIT) team canvas for people and agents: an online whiteboard and diagram canvas.");
  assert.ok(server.description.length <= 100);
  assert.equal(server.version, manifest.version);
  assert.equal(server.websiteUrl, "https://slatebox.com");
  assert.deepEqual(server.repository, { url: REPOSITORY, source: "github", subfolder: "packages/slatebox-mcp" });

  assert.equal(server.packages.length, 1);
  const [pkg] = server.packages;
  assert.equal(pkg.registryType, "npm");
  assert.equal(pkg.identifier, manifest.name);
  assert.equal(pkg.version, manifest.version);
  assert.deepEqual(pkg.transport, { type: "stdio" });
  const env = Object.fromEntries(pkg.environmentVariables.map((v) => [v.name, v]));
  assert.equal(env.SLATEBOX_API_TOKEN.isSecret, true);
  assert.equal(env.SLATEBOX_API_TOKEN.isRequired, true);
  assert.equal(env.SLATEBOX_BASE_URL.isSecret, false);
  assert.equal(env.SLATEBOX_BASE_URL.default, "https://app.slatebox.com");

  assert.deepEqual(server.remotes, [{ type: "streamable-http", url: "https://app.slatebox.com/mcp" }]);
  for (const icon of server.icons) assert.match(icon.src, /^https:\/\/app\.slatebox\.com\//);
});

test("Miro is named only in the README's opening, beside the not-affiliated line", async () => {
  const opening = readme.split(/^## /m)[0];
  assert.ok(opening.startsWith(`# slatebox-mcp: Slatebox MCP server and CLI\n\n**${DESCRIPTION}**`), "the README opens with the one description, in bold");
  assert.match(opening, /An open-source alternative to whiteboard tools such as Miro\./);
  assert.match(opening, /Not affiliated with or endorsed by Miro\. Miro is a trademark of its owner\./);
  assert.ok(readme.indexOf("Miro") < readme.indexOf("no sandbox"), "the product opening sits above the no-sandbox warning");
  assert.doesNotMatch(readme.slice(opening.length), /Miro/, "Miro appears only in the opening");
  assert.doesNotMatch(readme, /\b(better|only) (than|alternative)\b/i);

  const named = [manifest.name, manifest.description, manifest.mcpName, ...Object.keys(manifest.bin), server.name, server.title, server.description];
  for (const value of named) assert.doesNotMatch(value, /miro/i, value);
  assert.deepEqual(manifest.keywords.filter((k) => /miro/i.test(k)), ["miro-alternative"]);

  // Nothing the server sends an agent: the sources and the generated tool text.
  for (const dir of ["../src/", "../src/client/", "../src/exec/", "../generated/"]) {
    for (const entry of await readdir(new URL(dir, import.meta.url), { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      // typed-tools.js keeps the list of words the tool text is scanned for; that list is not tool text.
      const source = (await read(dir + entry.name)).replace(/PROMOTIONAL_WORDS = Object\.freeze\(\[[^\]]*\]\)/, "");
      assert.doesNotMatch(source, /\bMiro\b/i, dir + entry.name);
    }
  }
});

test("the README leads with connecting to the hosted endpoint, and installs this version", () => {
  const opening = readme.split(/^## /m)[0];
  assert.match(opening, /https:\/\/app\.slatebox\.com\/mcp/);
  assert.ok(readme.indexOf("https://app.slatebox.com/mcp") < readme.indexOf("## Install"), "the hosted address comes before installing");
  const named = [...readme.matchAll(/slatebox-mcp@(\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?)/g)].map((m) => m[1]);
  assert.ok(named.length > 0, "the README installs slatebox-mcp@<version>");
  for (const version of named) assert.equal(version, manifest.version);
  assert.ok(readme.includes(`npm install --global slatebox-mcp@${manifest.version}`), "installs this version from npm");
});

// npm is the one download. The README once sent people to docs.slatebox.com/assets/downloads for
// archives the release never copied there (0.4.1 and 0.5.x answered 404). Every other link is
// checked live after each publish (scripts/check-readme-links.mjs in npm-publish-slatebox-mcp.yml).
test("the README downloads nothing but npm, and every link it has is one the publish checks", async () => {
  assert.doesNotMatch(readme, /assets\/downloads|\.tgz\b|\.sha256\b|curl -f/, "no archive download outside npm");
  const { readmeLinks } = await import("../../../scripts/check-readme-links.mjs");
  const links = readmeLinks(readme);
  assert.ok(links.includes(`https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp@${manifest.version}`));
  assert.ok(links.includes("https://app.slatebox.com/mcp"));
  for (const link of links) assert.doesNotMatch(link, /127\.0\.0\.1|localhost|\.example\.com/, "placeholders are not checked");
});

test("npm pack would publish exactly the public files the release archive holds", async () => {
  const listed = JSON.parse(
    await new Promise((resolve, reject) =>
      execFile("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: new URL("..", import.meta.url) }, (error, stdout) =>
        error ? reject(error) : resolve(stdout))),
  );
  const packed = listed[0].files.map((f) => f.path).sort();
  const archive = [...packScript.match(/PUBLIC_FILES = \{([\s\S]*?)\n\}/)[1].matchAll(/^\s+"([^"]+)": 0o/gm)].map((m) => m[1]).sort();
  assert.deepEqual(packed, archive);
  assert.equal(listed[0].name, "slatebox-mcp");
  assert.equal(listed[0].version, manifest.version);
  for (const path of packed) assert.doesNotMatch(path, /^(test|fixtures)\/|server\.schema/);
  const modes = Object.fromEntries(listed[0].files.map((f) => [f.path, f.mode]));
  assert.equal(modes["src/cli.js"] & 0o111, 0o111, "slatebox-mcp is executable");
  assert.equal(modes["src/slatebox.js"], undefined, "the old slatebox executable is gone");
});


// The repository's own README is the GitHub page, and directory listings (LobeHub, Glama, mcp.so)
// summarize its first lines: line 1 is the slatebox.com positioning ("Free, open-source team canvas
// with agents") and, wherever Miro is named, the not-affiliated line follows.
// The line is compared as a reader sees it: a link around words (<a href>…</a> or […](…)) is the owner's to add
// (README 2026-12-18 links Slatebox to slatebox.com); the words themselves, and any other markup, are exact.
const withoutLinks = (line) => line.replace(/<a\s[^>]*>(.*?)<\/a>/g, "$1").replace(/(?<!!)\[([^\]]*)\]\([^)]*\)/g, "$1");
const POSITIONING = "**Slatebox is a free, open-source (MIT) team canvas for people and agents.**";

test("the repository README opens with the positioning line and the not-affiliated line", async () => {
  const root = await read("../../../README.md");
  assert.equal(withoutLinks(root.split("\n")[0]), POSITIONING);
  const opening = root.split(/^## /m).slice(0, 2).join("## ");
  assert.match(opening, /A free, open-source alternative to whiteboard tools such as Miro, for teams and classrooms\./);
  assert.match(opening, /Not affiliated with or endorsed by Miro\. Miro is a trademark of its owner\./);
  assert.equal(root.match(/Miro/g).length, opening.match(/Miro/g).length, "Miro appears only in the opening");
});

test("the positioning line may carry a link, never other words", () => {
  for (const same of [POSITIONING, POSITIONING.replace("Slatebox", '<a href="https://slatebox.com">Slatebox</a>'), POSITIONING.replace("Slatebox", "[Slatebox](https://slatebox.com)")]) assert.equal(withoutLinks(same), POSITIONING);
  for (const other of [
    POSITIONING.replace("Slatebox", '<a href="https://slatebox.com">Slate</a>'), POSITIONING.replace("Slatebox", "[Slatebox Cloud](https://slatebox.com)"),
    POSITIONING.replace("free, ", ""), POSITIONING.replaceAll("**", ""), POSITIONING.replace("Slatebox", "<b>Slatebox</b>"), POSITIONING + ' <a href="https://slatebox.com">Try it</a>',
  ]) assert.notEqual(withoutLinks(other), POSITIONING, other);
});

// agents A9: the registry, npm, both READMEs and the app's cards say the same thing, from one constant. The app's cards
// (/.well-known/mcp, the MCP server card and serverInfo) import it; the files here are written by sync-descriptions.mjs.
test("one description: server.json, the npm manifest, both READMEs and the app's cards come from slatebox-description.mjs", async () => {
  const { drift } = await import("../../../scripts/sync-descriptions.mjs");
  assert.deepEqual(await drift(), [], "run node scripts/sync-descriptions.mjs");
  assert.ok(DESCRIPTION.startsWith("Slatebox is the free, open-source (MIT) team canvas for people and agents"));
  assert.ok(SLATEBOX_DESCRIPTION_SHORT.length <= 100);
  const { serverCard } = await import("../../../web/app/server/mcp/agent-discovery.mjs");
  assert.equal(serverCard("https://app.slatebox.com").description, SLATEBOX_DESCRIPTION_SHORT);
  const generated = JSON.parse(await read("../generated/exec-tool.json"));
  // what the server sends an agent carries no promotional word: the same sentence without "Free"
  assert.equal(generated.server.description, SLATEBOX_DESCRIPTION_SERVER);
  assert.equal(SLATEBOX_DESCRIPTION_SERVER, SLATEBOX_DESCRIPTION_SHORT.replace("Free, open-source", "Open-source"));
});

// CI 2026-12-12: github.com answered 429 to every attempt from an Actions runner and the README check went red on a
// link that was fine. A throttled link is "not checked" (a warning); a dead one (404, 410, 5xx) still fails.
test("the link check: 429 on every attempt is not checked, a dead link still fails", async () => {
  const { verdict } = await import("../../../scripts/check-readme-links.mjs");
  assert.equal(verdict(200), "ok");
  assert.equal(verdict(405), "ok");
  assert.equal(verdict(429), "unchecked");
  for (const dead of [404, 410, 500, 403, "ENOTFOUND"]) assert.equal(verdict(dead), "fail", String(dead));
  // claude.ai refuses scripts with 403 (the Slatebox plugin's directory page, 2026-12-14): not checked, never passing;
  // its 404 still fails, and a 403 from any other host still fails.
  const { verdictFor } = await import("../../../scripts/check-readme-links.mjs");
  const plugin = "https://claude.ai/customize/plugins/id/60024c4a-0427-4e68-850c-b95535c21a3e%40anthropic-plugin-directory?via=directory";
  assert.equal(verdictFor(plugin, 403), "unchecked");
  assert.equal(verdictFor(plugin, 200), "ok");
  assert.equal(verdictFor(plugin, 404), "fail");
  assert.equal(verdictFor("https://slatebox.com/plans/", 403), "fail");
  assert.equal(verdictFor("https://evil.example.org/claude.ai/x", 403), "fail");
});

// Agent surface audit 2026-12-14 (C4): the published README said "about ten core typed tools" (it lists eleven, with
// show_course), "six prompts" (seven, with build_course) and "26 typed slate tools" at /mcp/apps (43). The counts are
// written from the manifest (scripts/readme-counts.mjs, run by scripts/generate-action-contract.mjs).
test("the README's tool, prompt and /mcp/apps counts are the manifest's", async () => {
  const { readmeFacts, renderReadme, countWord } = await import("../scripts/readme-counts.mjs");
  const { listedTools } = await import("../../../web/app/server/actions/client-render.mjs");
  const { DIRECTORY_TOOLS } = await import("../../../web/app/server/mcp/directory.mjs");
  const tools = JSON.parse(await read("../generated/exec-tool.json"));
  const facts = readmeFacts(tools, DIRECTORY_TOOLS.map((tool) => tool.name));
  assert.equal(renderReadme(readme, facts), readme, "run node packages/slatebox-mcp/scripts/readme-counts.mjs");
  const span = (name) => [...readme.matchAll(new RegExp(`<!-- gen:${name} -->([\\s\\S]*?)<!-- /gen:${name} -->`, "g"))].map((m) => m[1]);
  // the core list is what tools/list answers by default, past exec and describe
  const core = listedTools(tools, { typed: "core" }).slice(2).map((tool) => tool.name);
  assert.deepEqual([...span("core-names")[0].matchAll(/`([a-z_]+)`/g)].map((m) => m[1]).sort(), [...core].sort());
  for (const said of span("core-count")) assert.equal(said, countWord(core.length));
  assert.equal(span("prompt-count")[0], countWord(tools.prompts.length));
  assert.equal(span("prompt-names")[0].split(", ").length, tools.prompts.length);
  assert.equal(span("apps-count")[0], String(DIRECTORY_TOOLS.length));
  assert.doesNotMatch(readme, /about ten core|six prompts|26 typed slate tools/);
});
