// Merge and unmerge the round trip's hooks in a project's Claude Code and Codex settings. Our
// entries carry the marker argument --slatebox-roundtrip; everything else in the file is kept.
import { MARKER } from "./hook.mjs";

export const EVENTS = ["SessionStart", "UserPromptSubmit", "Stop"];
const EVENT_ARG = { SessionStart: "session-start", UserPromptSubmit: "user-prompt-submit", Stop: "stop" };

/** Single-quote for sh. */
export const shq = (s) => (/^[A-Za-z0-9_\/.:@%+=-]+$/.test(s) ? s : `'${String(s).replace(/'/g, `'\\''`)}'`);

const isOurs = (handler) =>
  Boolean(handler && ((Array.isArray(handler.args) && handler.args.includes(MARKER)) || (typeof handler.command === "string" && handler.command.includes(MARKER))));

/** Remove our handlers from a hooks object; drop groups and events left empty. */
function stripHooks(hooks) {
  if (!hooks || typeof hooks !== "object") return hooks;
  const out = {};
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) { out[event] = groups; continue; }
    // A group is dropped only when it held nothing but our handlers.
    const kept = [];
    for (const g of groups) {
      if (!g || !Array.isArray(g.hooks) || !g.hooks.some(isOurs)) { kept.push(g); continue; }
      const rest = g.hooks.filter((h) => !isOurs(h));
      if (rest.length) kept.push({ ...g, hooks: rest });
    }
    if (kept.length || !groups.some((g) => g?.hooks?.some?.(isOurs))) out[event] = kept;
  }
  return out;
}

/** A shell command that runs this person's own runtime, and does nothing where there is none. */
export const portableCommand = (event, harness) =>
  `f="\${XDG_CONFIG_HOME:-$HOME/.config}/slatebox/roundtrip/current/hook.mjs"; [ -f "$f" ] && exec node "$f" ${event} --harness ${harness} ${MARKER}; true`;

export function claudeHandlers({ node, hook, portable = false }) {
  const h = (event, extra) => portable
    ? { type: "command", command: portableCommand(EVENT_ARG[event], "claude"), ...extra }
    : { type: "command", command: node, args: [hook, EVENT_ARG[event], "--harness", "claude", MARKER], ...extra };
  return {
    SessionStart: h("SessionStart", { timeout: 5 }),
    UserPromptSubmit: h("UserPromptSubmit", { timeout: 5 }),
    // Not async: a host that exits after the turn (claude -p) cancels async hooks before they
    // run. The Stop hook detaches its worker itself, so the turn waits only for node to start.
    Stop: h("Stop", { timeout: 10 }),
  };
}

export function codexHandlers({ node, hook, portable = false }) {
  const cmd = (event) => portable ? portableCommand(EVENT_ARG[event], "codex") : [shq(node), shq(hook), EVENT_ARG[event], "--harness", "codex", MARKER].join(" ");
  return {
    SessionStart: { type: "command", command: cmd("SessionStart"), timeout: 5 },
    UserPromptSubmit: { type: "command", command: cmd("UserPromptSubmit"), timeout: 5, additionalContextLimit: 2000 },
    Stop: { type: "command", command: cmd("Stop"), timeout: 10 },
  };
}

export const ourStatusCommand = ({ node, hook }, wrapped) =>
  [shq(node), shq(hook), "statusline", MARKER, ...(wrapped ? ["--wrap", Buffer.from(wrapped, "utf8").toString("base64")] : [])].join(" ");

export const isOurStatusLine = (sl) => Boolean(sl && typeof sl.command === "string" && sl.command.includes(MARKER));

/**
 * Claude Code settings with our hooks (and status line). Idempotent: our old entries are removed
 * first. statusLine: { wrap: previous status line command | null } or false for --no-statusline.
 */
export function mergeClaude(settings, runtime, { statusLine = { wrap: null } } = {}) {
  const next = { ...(settings ?? {}) };
  const hooks = stripHooks(next.hooks ?? {});
  const ours = claudeHandlers(runtime);
  for (const event of EVENTS) hooks[event] = [...(hooks[event] ?? []), { hooks: [ours[event]] }];
  next.hooks = hooks;
  if (statusLine) next.statusLine = { type: "command", command: ourStatusCommand(runtime, statusLine.wrap), padding: 0 };
  return next;
}

/** Claude Code settings without our entries; a wrapped status line comes back from `restore`. */
export function unmergeClaude(settings, { restoreStatusLine } = {}) {
  const next = { ...(settings ?? {}) };
  if (next.hooks) {
    next.hooks = stripHooks(next.hooks);
    if (!Object.keys(next.hooks).length) delete next.hooks;
  }
  if (isOurStatusLine(next.statusLine)) {
    if (restoreStatusLine) next.statusLine = restoreStatusLine;
    else delete next.statusLine;
  }
  return next;
}

export function mergeCodex(config, runtime) {
  const next = { ...(config ?? {}) };
  const hooks = stripHooks(next.hooks ?? {});
  const ours = codexHandlers(runtime);
  for (const event of EVENTS) hooks[event] = [...(hooks[event] ?? []), { hooks: [ours[event]] }];
  next.hooks = hooks;
  return next;
}

export function unmergeCodex(config) {
  const next = { ...(config ?? {}) };
  if (next.hooks) {
    next.hooks = stripHooks(next.hooks);
    if (!Object.keys(next.hooks).length) delete next.hooks;
  }
  return next;
}

export const hasOurHooks = (config) =>
  Boolean(config?.hooks && Object.values(config.hooks).some((groups) => Array.isArray(groups) && groups.some((g) => g?.hooks?.some?.(isOurs))));

/** Lines to add to .git/info/exclude (only those missing). */
export function excludeAdditions(current, wanted) {
  const have = new Set(String(current ?? "").split(/\r?\n/).map((l) => l.trim()));
  return wanted.filter((w) => !have.has(w));
}
