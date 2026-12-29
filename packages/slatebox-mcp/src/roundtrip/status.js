// slatebox-mcp status: what the round trip does in this project. No network unless --check.
import path from "node:path";
import { parseArgs } from "node:util";
import { api, findRoot, readCredentials, readJson, readState, VERSION } from "./hook.mjs";
import { hasOurHooks, isOurStatusLine } from "./merge-settings.js";

export const statusHelp = `Usage: slatebox-mcp status [--json] [--check]

What the diagram round trip does in this project: your Slatebox, the sign-in and when it ends,
the project, which hooks are in place, and this repo's slates with their last sync and error.
Nothing is sent unless --check, which asks your Slatebox whether the sign-in still works.
`;

export async function status(argv, io = {}) {
  io = { env: process.env, cwd: process.cwd(), stdout: process.stdout, stderr: process.stderr, fetchImpl: globalThis.fetch, ...io };
  let values;
  try {
    ({ values } = parseArgs({ args: argv, options: { json: { type: "boolean" }, check: { type: "boolean" }, help: { type: "boolean", short: "h" } } }));
  } catch (error) {
    io.stderr.write(`${error.message}\n\n${statusHelp}`);
    return 2;
  }
  if (values.help) { io.stdout.write(statusHelp); return 0; }
  const { env } = io;
  const root = findRoot(io.cwd, env);
  const state = root ? readState(root, env) : null;
  if (!state) {
    if (values.json) io.stdout.write(JSON.stringify({ connected: false }) + "\n");
    else io.stdout.write("This project is not connected to Slatebox. Run slatebox-mcp connect.\n");
    return 0;
  }
  const stored = readCredentials(env).origins[state.origin];
  const tokenKind = env.SLATEBOX_API_TOKEN ? "env" : stored?.kind ?? null;
  const expiresAt = env.SLATEBOX_API_TOKEN ? null : stored?.expiresAt ?? null;
  const daysLeft = expiresAt ? Math.floor((Date.parse(expiresAt) - Date.now()) / 86_400_000) : null;
  const wiring = {
    mode: state.wiring,
    claudeLocal: hasOurHooks(readJson(path.join(root, ".claude/settings.local.json"))),
    claudeShared: hasOurHooks(readJson(path.join(root, ".claude/settings.json"))),
    statusLine: [".claude/settings.local.json", ".claude/settings.json"].some((f) => isOurStatusLine(readJson(path.join(root, f))?.statusLine)),
    codex: hasOurHooks(readJson(path.join(root, ".codex/hooks.json"))),
  };
  let check = null;
  if (values.check) {
    const token = env.SLATEBOX_API_TOKEN || stored?.token;
    if (!token) check = { ok: false, status: 401 };
    else {
      try {
        const r = await api(state.origin, token, "GET", "/me", { signal: AbortSignal.timeout(10_000), fetchImpl: io.fetchImpl });
        check = { ok: r.status === 200, status: r.status };
      } catch { check = { ok: false, status: 0 }; }
    }
  }
  const slates = Object.entries(state.slates ?? {}).map(([key, s]) => ({
    key, url: s.url ?? null, kind: s.kind ?? null, syncable: Boolean(s.syncable), syncedAt: s.syncedAt ?? null,
    lastError: s.lastError?.code ?? null, deletedByOwner: Boolean(s.deletedByOwner), previous: s.previous ?? [],
  }));
  const report = {
    connected: true, enabled: Boolean(state.enabled), off: String(env.SLATEBOX_ROUNDTRIP ?? "").toLowerCase() === "off",
    origin: state.origin, accountId: state.accountId ?? null, tokenKind, expiresAt, project: { id: state.projectId, name: state.projectName, shared: Boolean(state.projectShared) },
    repoKey: state.repoKey, names: state.names, wiring, runtime: { installed: state.runtimeVersion ?? null, package: VERSION },
    slates, pending: Object.keys(state.pending ?? {}).length, authError: state.authError?.code ?? null, check,
  };
  if (values.json) { io.stdout.write(JSON.stringify(report, null, 2) + "\n"); return 0; }
  const out = [];
  out.push(`Slatebox diagram round trip: ${report.enabled ? (report.off ? "on, but SLATEBOX_ROUNDTRIP=off is set" : "on") : "off (run connect to turn it on)"}`);
  out.push(`  Slatebox:  ${state.origin}`);
  out.push(`  Sign-in:   ${tokenKind ? `${tokenKind === "env" ? "SLATEBOX_API_TOKEN" : tokenKind === "oauth" ? "device sign-in" : "personal access token"}${expiresAt ? `, ends ${expiresAt.slice(0, 10)}` : ""}` : "none on this computer (run connect)"}`);
  if (daysLeft !== null && daysLeft < 7) out.push(`  Warning:   the sign-in ends in ${Math.max(0, daysLeft)} day(s); run connect again to renew it.`);
  if (report.authError) out.push(`  Warning:   the last diagram could not be sent (${report.authError}); run connect again.`);
  if (check) out.push(`  Check:     ${check.ok ? "the sign-in works" : `refused (${check.status || "no answer"})`}`);
  out.push(`  Project:   ${state.projectName ?? "?"}${state.projectShared ? " (shared: only your comments go back to the agent)" : ""}`);
  out.push(`  Repo:      ${state.repoKey} (slates named ${state.names === "topic" ? "by topic only" : "repo · topic"})`);
  if (state.wiring === "plugin") out.push("  Hooks:     from the Slatebox plugin");
  else {
    out.push(`  Claude:    ${wiring.claudeLocal ? ".claude/settings.local.json" : wiring.claudeShared ? ".claude/settings.json" : "no hooks"}${wiring.statusLine ? " + status line" : ""}`);
    out.push(`  Codex:     ${wiring.codex ? ".codex/hooks.json (trust the 3 Slatebox hooks once in Codex with /hooks)" : state.codex === "printed" ? "printed, not written (.codex/hooks.json is committed)" : "no hooks"}`);
    if (state.runtimeVersion && state.runtimeVersion !== VERSION) out.push(`  Runtime:   hooks run ${state.runtimeVersion}; this is ${VERSION}: run connect again to update`);
  }
  out.push(`  Pending:   ${report.pending}`);
  out.push(slates.length ? "  Slates:" : "  Slates:    none yet (they appear when your agent writes a ```mermaid block)");
  for (const s of slates) {
    out.push(`    ${s.key}  ${s.url ?? "(not drawn)"}  ${s.kind ?? ""}${s.syncable ? "" : " (drawn once per change)"}  ${s.syncedAt ? `synced ${s.syncedAt}` : ""}${s.lastError ? `  last error ${s.lastError}` : ""}${s.deletedByOwner ? "  deleted, or not shared with you any more: not redrawn" : ""}`);
    if (s.previous.length) out.push(`      earlier slates for this key: ${s.previous.length}`);
  }
  io.stdout.write(out.join("\n") + "\n");
  return 0;
}
