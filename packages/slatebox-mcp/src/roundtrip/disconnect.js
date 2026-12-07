// slatebox-mcp disconnect: take this project's round trip out. Removes only our marked entries.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { findRoot, readJson, readState, statePath, writeJsonAtomic } from "./hook.mjs";
import { deleteCredential } from "./credentials.js";
import { hasOurHooks, isOurStatusLine, unmergeClaude, unmergeCodex } from "./merge-settings.js";

export const disconnectHelp = `Usage: slatebox-mcp disconnect [--forget] [--sign-out]

Take the diagram round trip out of this project: removes the Slatebox hooks (only ours) from
.claude/settings.local.json, .claude/settings.json and .codex/hooks.json, puts back a status line
it wrapped, and turns the project's state off. Your slates stay on Slatebox.

  --forget     also delete this project's .slatebox/roundtrip.json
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
  const state = readState(root) ?? {};
  const removed = [];
  for (const rel of [".claude/settings.local.json", ".claude/settings.json"]) {
    const file = path.join(root, rel);
    const current = readJson(file);
    if (!current || !(hasOurHooks(current) || isOurStatusLine(current.statusLine))) continue;
    const restore = state.statusLineRestore?.file === rel ? state.statusLineRestore.value : null;
    writeJsonAtomic(file, unmergeClaude(current, { restoreStatusLine: restore }));
    removed.push(rel);
  }
  {
    const rel = ".codex/hooks.json";
    const file = path.join(root, rel);
    const current = readJson(file);
    if (current && hasOurHooks(current)) { writeJsonAtomic(file, unmergeCodex(current)); removed.push(rel); }
  }
  const file = statePath(root);
  if (values.forget) {
    // The literal state file, checked to sit inside the project.
    const resolved = path.resolve(file);
    if (resolved.startsWith(path.resolve(root) + path.sep) && path.basename(resolved) === "roundtrip.json") fs.unlinkSync(resolved);
  } else {
    writeJsonAtomic(file, { ...state, enabled: false, statusLineRestore: null });
  }
  if (values["sign-out"] && state.origin) deleteCredential(state.origin, io.env);
  io.stdout.write(`${removed.length ? `Removed the Slatebox hooks from ${removed.join(", ")}.` : "No Slatebox hooks were found in this project's settings."}
${values.forget ? "Deleted .slatebox/roundtrip.json." : "The round trip is off for this project."}${values["sign-out"] ? `\nSigned this computer out of ${state.origin}.` : ""}
Your slates stay on Slatebox. To end the sign-in, disconnect 'Slatebox CLI: diagrams' in Profile › Developer › Connected apps.
`);
  return 0;
}
