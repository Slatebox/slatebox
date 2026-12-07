// slatebox-mcp disconnect: take this project's round trip out. Removes only our marked entries.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { findRoot, readJson, readState, statePath, writeJsonAtomic, writeState } from "./hook.mjs";
import { deleteCredential } from "./credentials.js";
import { hasOurHooks, isOurStatusLine, unmergeClaude, unmergeCodex } from "./merge-settings.js";

export const disconnectHelp = `Usage: slatebox-mcp disconnect [--forget] [--sign-out]

Take the diagram round trip out of this project: removes the Slatebox hooks (only ours) from
.claude/settings.local.json, .claude/settings.json and .codex/hooks.json, puts back a status line
it wrapped, and turns the project's state off. Your slates stay on Slatebox.

  --forget     also delete this project's round trip state (kept in your config folder)
  --sign-out   also delete this computer's Slatebox sign-in for that Slatebox
`;

export async function disconnect(argv, io = {}) {
  io = { env: process.env, cwd: process.cwd(), stdout: process.stdout, stderr: process.stderr, ...io };
  let values;
  try {
    ({ values } = parseArgs({ args: argv, options: { forget: { type: "boolean" }, "sign-out": { type: "boolean" }, help: { type: "boolean", short: "h" } } }));
  } catch (error) {
    io.stderr.write(`${error.message}\n\n${disconnectHelp}`);
    return 2;
  }
  if (values.help) { io.stdout.write(disconnectHelp); return 0; }
  const root = findRoot(io.cwd, io.env);
  if (!root) { io.stdout.write("This project is not connected to Slatebox.\n"); return 0; }
  const state = readState(root, io.env) ?? {};
  // A settings file connect made and that now holds nothing goes away again.
  const tidy = (rel, file, value) => {
    if (!Object.keys(value).length && (state.createdFiles ?? []).includes(rel)) {
      const resolved = path.resolve(file);
      if (resolved.startsWith(path.resolve(root) + path.sep)) { fs.unlinkSync(resolved); return; }
    }
    writeJsonAtomic(file, value);
  };
  const removed = [];
  for (const rel of [".claude/settings.local.json", ".claude/settings.json"]) {
    const file = path.join(root, rel);
    const current = readJson(file);
    if (!current || !(hasOurHooks(current) || isOurStatusLine(current.statusLine))) continue;
    const restore = state.statusLineRestore?.file === rel ? state.statusLineRestore.value : null;
    tidy(rel, file, unmergeClaude(current, { restoreStatusLine: restore }));
    removed.push(rel);
  }
  {
    const rel = ".codex/hooks.json";
    const file = path.join(root, rel);
    const current = readJson(file);
    if (current && hasOurHooks(current)) { tidy(rel, file, unmergeCodex(current)); removed.push(rel); }
  }
  const file = statePath(root, io.env);
  if (values.forget) {
    // The literal state file, checked to sit in the person's own config folder.
    const resolved = path.resolve(file);
    if (path.basename(resolved) === "state.json" && resolved.includes(`${path.sep}slatebox${path.sep}roundtrip${path.sep}projects${path.sep}`)) fs.unlinkSync(resolved);
  } else {
    writeState(root, { ...state, enabled: false, statusLineRestore: null }, io.env);
  }
  if (values["sign-out"] && state.origin) deleteCredential(state.origin, io.env);
  io.stdout.write(`${removed.length ? `Removed the Slatebox hooks from ${removed.join(", ")}.` : "No Slatebox hooks were found in this project's settings."}
${values.forget ? "Deleted this project's round trip state." : "The round trip is off for this project."}${values["sign-out"] ? `\nSigned this computer out of ${state.origin}.` : ""}
Your slates stay on Slatebox. To end the sign-in, disconnect 'Slatebox CLI: diagrams' in Profile › Developer › Connected apps.
`);
  return 0;
}
