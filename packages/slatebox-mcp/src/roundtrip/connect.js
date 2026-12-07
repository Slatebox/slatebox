// slatebox-mcp connect: show this project's coding-agent diagrams on Slatebox (opt-in, per project,
// safe to run again). Writes project-level hooks for Claude Code (.claude/settings.local.json, or
// settings.json with --shared) and Codex (.codex/hooks.json), never anything under ~/.claude or ~/.codex.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { api, configDir, DEFAULT_ORIGIN, readJson, readState, stopWorker, VERSION, writeJsonAtomic, writeState } from "./hook.mjs";
import { mergeClaude, mergeCodex, excludeAdditions, isOurStatusLine } from "./merge-settings.js";
import { readSecretFromTty, signIn, SignInError } from "./signin.js";
import { emptyState } from "./state.js";

export const LEAVES = [
  "the text of the ```mermaid blocks your agent writes, after local redaction of secret-shaped text",
  "the slate name: the repo name plus the topic (only the topic with --private-names)",
  "at sign-in only, this computer's host name, as the device label",
];

export const connectHelp = `Usage: slatebox-mcp connect [--base-url ORIGIN] [--project ID|NAME] [--namespace KEY]
                            [--claude] [--codex] [--shared] [--no-statusline] [--private-names]
                            [--plugin] [--demo] [--yes]

Show your coding agent's Mermaid diagrams on a Slatebox slate, updated in place, and send the
agent a short note of what you changed there with your next message. Per project, opt-in, safe
to run again. Claude Code and Codex (both unless --claude or --codex).

  --base-url ORIGIN   your Slatebox (or SLATEBOX_BASE_URL; default ${DEFAULT_ORIGIN})
  --project ID|NAME   the project the slates go in (default: "Diagrams: <repo>", made if needed)
  --namespace KEY     name this repo differently (default: its origin remote, host/owner/repo)
  --shared            write .claude/settings.json (committed) instead of settings.local.json, with
                      commands that work for each teammate who runs connect (no status line)
  --no-statusline     leave Claude Code's status line alone
  --private-names     name slates by topic only, without the repo name
  --plugin            the Slatebox plugin provides the hooks: write the project's state only
  --demo              draw one sample diagram now
  --yes               no questions

What leaves your machine:
${LEAVES.map((l, i) => `  ${i + 1}. ${l}`).join("\n")}
Never your prompts, transcripts, tool output, file contents, paths or branch names.
Off: SLATEBOX_ROUNDTRIP=off, or slatebox-mcp disconnect.
`;

const git = (cwd, args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
};

/** The repository root (else cwd); refuses the home folder and /. */
export function repoRoot(cwd, env = process.env) {
  const top = git(cwd, ["rev-parse", "--show-toplevel"]) || path.resolve(cwd);
  const real = fs.realpathSync(top);
  const home = fs.realpathSync(env.HOME || os.homedir());
  if (real === "/" || real === home) throw new SignInError("Run connect inside a project folder, not your home folder or /.", 2);
  return real;
}

/** host/owner/repo, lowercased, from a git remote URL (ssh or https, no credentials, no .git). */
export function normalizeRemote(remote) {
  if (!remote) return null;
  const u = remote.trim();
  const scp = /^(?:[^@/\s]+@)?([\w.-]+):(?!\/)(.+)$/.exec(u);
  if (scp && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) return `${scp[1]}/${scp[2]}`.replace(/\.git$/i, "").replace(/\/+$/, "").toLowerCase();
  try {
    const p = new URL(u);
    if (!p.hostname) return null;
    return `${p.hostname}${p.pathname}`.replace(/\.git$/i, "").replace(/\/+$/, "").toLowerCase();
  } catch {
    return null;
  }
}

export const repoKeyOf = (root) => normalizeRemote(git(root, ["remote", "get-url", "origin"])) || path.basename(root).toLowerCase();

function wrapOf(command) {
  const m = /--wrap\s+'?([A-Za-z0-9+/=]+)'?/.exec(command || "");
  return m ? Buffer.from(m[1], "base64").toString("utf8") : null;
}

function addExcludes(root, lines) {
  const rel = git(root, ["rev-parse", "--git-path", "info/exclude"]);
  if (!rel) return [];
  const file = path.resolve(root, rel);
  const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const add = excludeAdditions(current, lines);
  if (add.length) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, (current && !current.endsWith("\n") ? "\n" : "") + "# Slatebox diagram round trip (local only)\n" + add.join("\n") + "\n");
  }
  return add;
}

const tracked = (root, rel) => spawnSync("git", ["ls-files", "--error-unmatch", rel], { cwd: root, stdio: "ignore" }).status === 0;

/** Copy the hook runtime beside the credentials (no npx on every prompt): <version>/ and current/. */
export function installRuntime(env = process.env) {
  const src = fileURLToPath(new URL("./hook.mjs", import.meta.url));
  let dest = null;
  for (const name of [VERSION, "current"]) {
    const dir = path.join(configDir(env), "roundtrip", name);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.copyFileSync(src, path.join(dir, "hook.mjs"));
    fs.writeFileSync(path.join(dir, "version.json"), JSON.stringify({ version: VERSION }) + "\n");
    dest ??= path.join(dir, "hook.mjs");
  }
  return dest;
}

/**
 * The node the hooks run: plain `node` from PATH when it is new enough, so an upgrade of Homebrew's
 * or nvm's node (which removes the old versioned folder) does not stop the hooks; else this node.
 */
export function stableNode(execPath, env = process.env) {
  const r = spawnSync("node", ["-p", "process.versions.node"], { env, encoding: "utf8", timeout: 5000 });
  const [major, minor] = String(r.stdout || "").trim().split(".").map(Number);
  return r.status === 0 && (major > 22 || (major === 22 && minor >= 13)) ? "node" : execPath;
}

const openUrl = (url) => {
  if (!/^https?:\/\//.test(url)) return;
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? null : "xdg-open";
  if (cmd) spawn(cmd, [url], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
};

async function chooseProject(origin, token, { values, repoName, io, ask }) {
  const listed = await api(origin, token, "GET", "/projects", { signal: AbortSignal.timeout(15_000), fetchImpl: io.fetchImpl });
  if (listed.status !== 200) throw new SignInError(`Could not list your projects (${listed.status}).`);
  const drives = (listed.body?.projects ?? []).filter((p) => p.kind !== "folder" && ["owner", "manager", "editor"].includes(p.role));
  const defaultName = `Diagrams: ${repoName}`.slice(0, 120);
  const create = async (name) => {
    const r = await api(origin, token, "POST", "/projects", { body: { name }, signal: AbortSignal.timeout(15_000), fetchImpl: io.fetchImpl });
    if (r.status >= 300) throw new SignInError(`Could not make the project "${name}" (${r.body?.error?.code ?? r.status}).`);
    return { projectId: r.body.projectId, name: r.body.name ?? name, role: "owner" };
  };
  if (values.project) {
    const want = values.project;
    const found = drives.find((p) => p.projectId === want) || drives.find((p) => p.name.toLowerCase() === want.toLowerCase());
    if (found) return found;
    if (values.yes || !ask) return create(want);
    throw new SignInError(`No project you can edit is called "${want}".`, 2);
  }
  const existing = drives.find((p) => p.name === defaultName);
  if (values.yes || !ask) return existing ?? create(defaultName);
  io.stdout.write(`\nWhere should the diagrams go?\n  0. ${existing ? `${defaultName} (yours)` : `Create "${defaultName}"`}\n`);
  const choices = drives.filter((p) => p !== existing).slice(0, 20);
  choices.forEach((p, i) => io.stdout.write(`  ${i + 1}. ${p.name}${p.role === "owner" ? "" : ` (shared with you, ${p.role})`}\n`));
  const answer = (await ask("Number [0]: ")).trim();
  const n = answer === "" ? 0 : Number(answer);
  if (n > 0 && choices[n - 1]) return choices[n - 1];
  return existing ?? create(defaultName);
}

/** → exit code. io: { env, cwd, stdout, stderr, fetchImpl, isTTY, readSecret, ask, openUrl, sleep, execPath } */
export async function connect(argv, io = {}) {
  const isTTY = io.isTTY ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  io = { env: process.env, cwd: process.cwd(), stdout: process.stdout, stderr: process.stderr, fetchImpl: globalThis.fetch, isTTY, execPath: process.execPath, openUrl: isTTY && !(io.env ?? process.env).SLATEBOX_NO_BROWSER ? openUrl : null, ...io };
  let values;
  try {
    ({ values } = parseArgs({ args: argv, options: {
      "base-url": { type: "string" }, project: { type: "string" }, namespace: { type: "string" },
      claude: { type: "boolean" }, codex: { type: "boolean" }, shared: { type: "boolean" }, "no-statusline": { type: "boolean" },
      "private-names": { type: "boolean" }, plugin: { type: "boolean" }, demo: { type: "boolean" }, yes: { type: "boolean", short: "y" },
      help: { type: "boolean", short: "h" },
    } }));
  } catch (error) {
    io.stderr.write(`${error.message}\n\n${connectHelp}`);
    return 2;
  }
  if (values.help) { io.stdout.write(connectHelp); return 0; }
  const { env, stdout } = io;
  let rl = null;
  const ask = io.ask ?? (io.isTTY && !values.yes ? async (q) => { rl ??= createInterface({ input: process.stdin, output: process.stdout }); return rl.question(q); } : null);
  try {
    let origin;
    try { origin = new URL(values["base-url"] || env.SLATEBOX_BASE_URL || DEFAULT_ORIGIN).origin; } catch { throw new SignInError("--base-url must be an http(s) address, such as https://app.slatebox.com.", 2); }
    const root = repoRoot(io.cwd, env);
    const repoKey = (values.namespace || repoKeyOf(root)).toLowerCase().slice(0, 200);
    const repoName = repoKey.split("/").pop();

    const auth = await signIn(origin, { ...io, readSecret: io.readSecret ?? (io.isTTY ? (q) => readSecretFromTty(q) : null) });
    const project = await chooseProject(origin, auth.token, { values, repoName, io, ask });
    const projectShared = project.role !== "owner";

    const both = !values.claude && !values.codex;
    const doClaude = both || values.claude;
    const doCodex = both || values.codex;
    const previous = readState(root, env) ?? {};
    const notes = [];
    const excludes = [];
    let statusLineRestore = previous.statusLineRestore ?? null;
    let codexPrinted = null;
    const wiring = values.plugin ? "plugin" : "project";
    const createdFiles = [...(previous.createdFiles ?? [])];

    if (!values.plugin) {
      const hook = installRuntime(env);
      // A committed file (--shared) names no one's home folder: a shell command finds each
      // teammate's own runtime, and does nothing for a teammate who has not run connect.
      const runtime = values.shared ? { node: "node", hook, portable: true } : { node: stableNode(io.execPath, env), hook };
      if (doClaude) {
        const rel = values.shared ? ".claude/settings.json" : ".claude/settings.local.json";
        const file = path.join(root, rel);
        const current = readJson(file) ?? (fs.existsSync(file) ? null : {});
        if (current === null) throw new SignInError(`${rel} is not valid JSON; fix it and run connect again.`, 2);
        let statusLine = false;
        // Never in a committed file: a status line command is personal (and may hold paths or tokens).
        if (!values["no-statusline"] && !values.shared) {
          const other = readJson(path.join(root, ".claude/settings.json"));
          const user = readJson(path.join(env.HOME || os.homedir(), ".claude", "settings.json"));
          let wrap = null;
          if (isOurStatusLine(current.statusLine)) wrap = wrapOf(current.statusLine.command);
          else if (current.statusLine?.command) { wrap = current.statusLine.command; statusLineRestore = { file: rel, value: current.statusLine }; }
          else if (other?.statusLine?.command && !isOurStatusLine(other.statusLine)) wrap = other.statusLine.command;
          else if (user?.statusLine?.command) wrap = user.statusLine.command;
          statusLine = { wrap };
        }
        if (!fs.existsSync(file)) createdFiles.push(rel);
        writeJsonAtomic(file, mergeClaude(current, runtime, { statusLine }));
        if (!values.shared) excludes.push(".claude/settings.local.json");
        notes.push(`Claude Code: hooks in ${rel}${statusLine ? " and a status-line link to your slate (if it is not clickable, set FORCE_HYPERLINK=1)" : ""}.`);
      }
      if (doCodex) {
        const rel = ".codex/hooks.json";
        const file = path.join(root, rel);
        const existed = fs.existsSync(file);
        const current = existed ? readJson(file) : {};
        if (current === null) throw new SignInError(`${rel} is not valid JSON; fix it and run connect again.`, 2);
        const merged = mergeCodex(current, runtime);
        if (existed && tracked(root, rel) && !values.shared) {
          codexPrinted = JSON.stringify(merged, null, 2);
          notes.push(`Codex: ${rel} is committed, so it was left alone. Add these hooks yourself, or run connect again with --shared:\n${codexPrinted}`);
        } else {
          writeJsonAtomic(file, merged);
          if (!existed) { excludes.push(rel); createdFiles.push(rel); }
          notes.push(`Codex: hooks in ${rel}. Open Codex in this folder, run /hooks, and trust the 3 Slatebox hooks (Codex runs project hooks only in trusted projects).`);
        }
      }
    } else {
      notes.push("The Slatebox plugin provides the hooks; this project now has its state.");
    }

    const state = {
      ...emptyState(), ...previous, version: 1, enabled: true, origin, accountId: auth.account?.id ?? null,
      projectId: project.projectId, projectName: project.name, projectShared, repoKey, wiring,
      names: values["private-names"] ? "topic" : "repo", statusLineRestore,
      runtimeVersion: values.plugin ? null : VERSION,
      claude: values.plugin ? null : doClaude ? (values.shared ? "settings.json" : "settings.local.json") : null,
      codex: values.plugin ? null : doCodex ? (codexPrinted ? "printed" : "hooks.json") : null,
      createdFiles: [...new Set(createdFiles)],
    };
    state.slates ??= {};
    state.pending ??= {};
    state.sessions ??= {};
    writeState(root, state, env);
    if (excludes.length) addExcludes(root, excludes);

    let demoUrl = null;
    if (values.demo) {
      const demo = "```mermaid\n%% slate: slatebox-demo\nflowchart LR\n  agent[Your coding agent] --> slate[Your slate]\n  slate --> edits[You drag, rename, comment]\n  edits --> agent\n```";
      await stopWorker({ root, harness: "cli", sessionKey: null, message: demo }, { fetchImpl: io.fetchImpl, env: { ...env, SLATEBOX_API_TOKEN: auth.token } });
      const s = readState(root, env)?.slates?.["slatebox-demo"];
      demoUrl = s?.url ?? null;
      if (!demoUrl) notes.push(`The demo diagram was not drawn${s?.lastError ? ` (${s.lastError.code})` : ""}.`);
    }

    const who = auth.account?.name || auth.account?.email || auth.account?.id || "your account";
    stdout.write(`\nConnected ${repoKey} to Slatebox.
  Slatebox: ${origin}
  Account:  ${who} (${auth.kind === "env" ? "SLATEBOX_API_TOKEN" : auth.kind === "oauth" ? "device sign-in" : "personal access token"})
  Project:  ${project.name}
${projectShared ? "\nThis project is shared with you. v1 sends the agent only your own edits; on a shared project, structural edits are not sent, only your comments.\n" : ""}
What leaves your machine:
${LEAVES.map((l, i) => `  ${i + 1}. ${l}`).join("\n")}

${notes.map((n) => `- ${n}`).join("\n")}
${demoUrl ? `\nDemo slate: ${demoUrl}\n` : ""}
Check it with slatebox-mcp status; turn it off with slatebox-mcp disconnect (or SLATEBOX_ROUNDTRIP=off).
`);
    return 0;
  } catch (error) {
    io.stderr.write(`${error instanceof SignInError ? error.message : `connect failed: ${error.message}`}\n`);
    return error.exitCode ?? 1;
  } finally {
    rl?.close();
  }
}
