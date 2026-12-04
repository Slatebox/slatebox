// The exec and describe commands: run a script against your Slatebox, or learn the client it
// uses. `run(argv, io)` returns the exit code, so the `slatebox` command (npm package slatebox)
// runs them in its own process, and `slatebox-mcp exec|describe` runs them here.
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { apiOrigin, createClient, DEFAULT_ORIGIN, SlateboxError, UsageError } from "./client/index.js";
import { runLocal, runRemote, summaryLine, withoutViewTokens } from "./exec/index.js";
import { ExecInputError, validateExecInput } from "./exec/result.js";
import { describe } from "./describe.js";
import { defaultGenerated, generatedFor } from "./generated.js";
import { runCourse } from "./course.js";

const help = `Usage:
  slatebox exec FILE | - | -e CODE  [--intent TEXT] [--preview] [--confirm ID]
                                    [--idempotency-key KEY] [--remote] [--json] [--base-url ORIGIN]
  slatebox describe [QUERY] [--area AREA] [--method NAME ...] [--json] [--served [--base-url ORIGIN]]
  slatebox course start "TOPIC" | answer | status | revise | keep | discard | component | check
                  | preview | publish | list | visibility | unpublish | report | catalog
  slatebox exec --help | slatebox course --help

(slatebox-mcp exec and slatebox-mcp describe are the same commands; slatebox-mcp course too.)

course builds a public course by conversation, one API call per word: start a topic, answer the
interview, keep, discard or revise sections, change a component, check, preview and publish.

exec runs a JavaScript or TypeScript script. The global \`slatebox\` is a typed client for
what your token may do: slatebox.slates.get({ shareId }), and so on. Top-level await and
return work; the returned value is printed as JSON. Use - to read the script from standard
input, or -e to pass it inline. describe lists the areas and their methods; describe --area AREA
or --method NAME prints their TypeScript declarations (this release's; nothing is sent). describe --served
lists what your Slatebox serves instead (GET /api/v1/client.json, never with your token): connect,
import, save to, recipes and Live where it runs them. A script run here uses those methods.

The script runs here, on your machine, with your rights: there is no sandbox. Each call it
makes through slatebox is checked by your Slatebox exactly as if you made it yourself, and
the rules below apply to those calls only: a script that reads your token and calls the API
some other way is not held or recorded. --remote sends the script to your Slatebox instead,
where it runs in a sealed runner and every rule holds for everything it does.

--preview runs every write as a preview and saves nothing: each write is sent as a preview, a
write that cannot be previewed is refused here, and nothing is sent to a Slatebox that does not
run exec scripts. A script that deletes notes,
rewrites more than 10 notes' text in all, changes notes someone else wrote, or shares more widely
is held for confirmation: on a terminal you are asked; otherwise the command to confirm is
printed. --idempotency-key reuses a run's key so its saved calls replay instead of repeating.

Set SLATEBOX_API_TOKEN to a personal access token. Set SLATEBOX_BASE_URL or pass
--base-url ORIGIN for a self-hosted instance (default ${DEFAULT_ORIGIN}).
Without --json: one summary line on stderr and the result as JSON on stdout.
With --json: the whole exec result on stdout.
Exit codes: 0 completed, 1 other failure, 2 usage, 3 sign-in, 4 access, 5 refused (409/422),
6 confirmation required, 7 the script failed.
`;

const exitFor = (status) => ({ 401: 3, 403: 4, 404: 4, 409: 5, 422: 5 })[status] ?? 1;

function parse(argv) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, allowPositionals: true, options: {
      help: { type: "boolean", short: "h" },
      e: { type: "string", short: "e" },
      intent: { type: "string" },
      preview: { type: "boolean" },
      confirm: { type: "string" },
      "idempotency-key": { type: "string" },
      remote: { type: "boolean" },
      json: { type: "boolean" },
      "base-url": { type: "string" },
      method: { type: "string", multiple: true },
      area: { type: "string" },
      served: { type: "boolean" },
    } });
  } catch {
    throw new UsageError("Unknown option or missing option value.");
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;
  if (values.help || command === "help" || command === undefined) return { command: "help" };
  if (command === "describe") {
    if (rest.length > 1) throw new UsageError("describe takes at most one QUERY. Quote a query with spaces.");
    for (const name of ["e", "intent", "preview", "confirm", "idempotency-key", "remote"])
      if (values[name] !== undefined) throw new UsageError(`--${name} goes with exec.`);
    if (values["base-url"] !== undefined && !values.served) throw new UsageError("--base-url goes with exec, or with describe --served.");
    return { command, query: rest[0], area: values.area, methods: values.method, json: values.json, served: Boolean(values.served), baseUrl: values["base-url"] };
  }
  if (values.served !== undefined) throw new UsageError("--served goes with describe.");
  if (command !== "exec") throw new UsageError("Choose exec, describe or help.");
  if (values.method !== undefined || values.area !== undefined) throw new UsageError("--method and --area go with describe.");
  if (values.e !== undefined && rest.length) throw new UsageError("Pass FILE, - or -e CODE, not more than one.");
  if (values.e === undefined && rest.length !== 1) throw new UsageError("Pass the script as FILE, - for standard input, or -e CODE.");
  return {
    command,
    source: values.e !== undefined ? { inline: values.e } : { file: rest[0] },
    intent: values.intent,
    mode: values.preview ? "preview" : "save",
    confirm: values.confirm,
    idempotencyKey: values["idempotency-key"],
    remote: Boolean(values.remote),
    json: Boolean(values.json),
    baseUrl: values["base-url"],
  };
}

function readCode(source) {
  if (source.inline !== undefined) return source.inline;
  try { return readFileSync(source.file === "-" ? 0 : source.file, "utf8"); }
  catch { throw new UsageError(source.file === "-" ? "Could not read the script from standard input." : "Could not read the script file."); }
}

const shellQuote = (text) => (/^[A-Za-z0-9_./:=@%+-]+$/.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`);

/** The same command with --confirm and --idempotency-key set: what a person runs to confirm. */
function confirmCommand(name, argv, id, key) {
  const kept = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--confirm" || arg === "--idempotency-key") { i += 1; continue; }
    if (arg.startsWith("--confirm=") || arg.startsWith("--idempotency-key=")) continue;
    kept.push(arg);
  }
  return [name, ...kept, "--confirm", id, "--idempotency-key", key].map(shellQuote).join(" ");
}

async function ask(io, question) {
  const rl = createInterface({ input: io.stdin, output: io.stderr });
  try { return (await rl.question(question)).trim().toLowerCase(); } finally { rl.close(); }
}

async function main(argv, io) {
  const args = parse(argv);
  if (args.command === "help") { io.stdout.write(help); return 0; }
  // help and describe stay offline: describe lists this release's methods (the MCP server's describe tool, and
  // exec run against a server, use the server's own). Nothing is asked of a server before the usage is checked.
  // describe --served is the one describe that asks: the methods your Slatebox serves (GET /api/v1/client.json, a
  // public read sent without the token), enterprise ones included where it runs them; this release's when it does
  // not answer.
  if (args.command === "describe") {
    const generated = args.served
      ? await generatedFor(apiOrigin(args.baseUrl ?? io.env.SLATEBOX_BASE_URL ?? DEFAULT_ORIGIN), { fetchImpl: io.fetch ?? fetch })
      : defaultGenerated();
    if (args.served && !generated.served) io.stderr.write("Your Slatebox did not say what it serves: this release's methods.\n");
    const input = Object.fromEntries(Object.entries({ query: args.query, area: args.area, methods: args.methods }).filter(([, v]) => v !== undefined));
    const out = await describe(input, { generated });
    if (args.json) io.stdout.write(JSON.stringify(out, null, 2) + "\n");
    else if (out.areas)
      io.stdout.write(out.areas.map((a) => `# ${a.area}${a.purpose ? ": " + a.purpose : ""}\n` + Object.entries(a.methods).map(([name, title]) => `${name.padEnd(28)} ${title ?? generated.methods.get(name)?.title ?? ""}`.trimEnd()).join("\n")).join("\n\n") + "\n");
    else if (out.methods.some((m) => m.dts)) io.stdout.write(out.methods.map((m) => m.dts).join("\n\n") + "\n\n" + out.types + "\n" + (out.more ? `\n${out.next}\n${out.more.join(" ")}\n` : ""));
    // A tool-only method's index entry carries no title (describe.js keeps the index in budget); the listing takes it
    // from the client itself, so no line reads "undefined".
    else if (out.methods.length) io.stdout.write(out.methods.map((m) => `${m.name.padEnd(28)} ${m.title ?? generated.methods.get(m.name)?.title ?? ""}`.trimEnd()).join("\n") + "\n");
    else io.stdout.write((out.next ?? "No method matches.") + "\n");
    return 0;
  }
  const token = io.env.SLATEBOX_API_TOKEN;
  if (!token) throw new UsageError("Set SLATEBOX_API_TOKEN to a personal access token.");
  const baseUrl = apiOrigin(args.baseUrl ?? io.env.SLATEBOX_BASE_URL ?? DEFAULT_ORIGIN);
  const code = readCode(args.source);
  const intent = args.intent ?? `slatebox exec ${args.source.inline !== undefined ? "-e" : args.source.file}`.slice(0, 200);
  // A script run here uses the methods the Slatebox it talks to serves (GET /api/v1/client.json: its recipes,
  // integrations and Live where it runs them), or this release's when it does not answer. --remote runs on the
  // server, which has its own: nothing is asked first.
  validateExecInput({ code, intent, mode: args.mode ?? "save", confirm: args.confirm, idempotencyKey: args.idempotencyKey });
  const generated = args.remote ? defaultGenerated() : await generatedFor(baseUrl, { fetchImpl: io.fetch ?? fetch });
  const run = (extra = {}) => {
    const input = { code, intent, mode: args.mode, confirm: args.confirm, idempotencyKey: args.idempotencyKey, baseUrl, token, ...extra };
    return args.remote ? runRemote(input) : runLocal({ ...input, generated });
  };
  // The result is printed for whoever ran it (often an agent): no view token in it.
  let result = withoutViewTokens(await run());
  if (result.status === "confirmation_required") {
    const { id, reasons } = result.confirmation;
    io.stderr.write(summaryLine(result) + "\n");
    for (const reason of reasons)
      io.stderr.write(`  call ${reason.n}: ${reason.rule}${reason.shareId ? " on " + reason.shareId : ""}${reason.count !== undefined ? ` (${reason.count})` : ""}\n`);
    if (io.stdin?.isTTY && io.stderr?.isTTY && args.source.file !== "-") {
      if ((await ask(io, "Save anyway? [y/N] ")) === "y") result = withoutViewTokens(await run({ confirm: id, idempotencyKey: result.idempotencyKey }));
    } else {
      io.stderr.write("To save, run:\n  " + confirmCommand(io.name, argv, id, result.idempotencyKey) + "\n");
      if (args.source.file === "-") io.stderr.write("  with the same script on standard input.\n");
      if (args.json) io.stdout.write(JSON.stringify(result, null, 2) + "\n");
      return 6;
    }
  }
  if (args.json) {
    io.stdout.write(JSON.stringify(result, null, 2) + "\n");
  } else {
    io.stderr.write(summaryLine(result) + "\n");
    if (result.status === "completed") io.stdout.write(JSON.stringify(result.result ?? null, null, 2) + "\n");
    else if (result.logs?.length) io.stderr.write(result.logs.join("\n") + "\n");
  }
  return { completed: 0, failed: 7, confirmation_required: 6 }[result.status] ?? 1;
}

/**
 * Run `exec`, `describe` or `help`.
 * @param {string[]} argv the words after the command name, e.g. ["exec", "-e", "return 1"]
 * @param {{env?: object, stdin?: any, stdout?: any, stderr?: any, name?: string}} [io]
 * @returns {Promise<number>} the exit code
 */
export async function run(argv, io = {}) {
  const env = io.env ?? process.env;
  const token = env.SLATEBOX_API_TOKEN;
  const redact = (text) => (token ? text.replaceAll(token, "[redacted]") : text);
  // A script or an untrusted endpoint could echo the token; it never reaches the terminal.
  const guard = (stream) => ({
    isTTY: stream.isTTY,
    write: (chunk, ...rest) => stream.write(typeof chunk === "string" ? redact(chunk) : chunk, ...rest),
  });
  const name = io.name ?? "slatebox";
  const streams = { name, env, fetch: io.fetch, stdin: io.stdin ?? process.stdin, stdout: guard(io.stdout ?? process.stdout), stderr: guard(io.stderr ?? process.stderr) };
  try {
    if (argv[0] === "course") return await runCourse(argv.slice(1), streams);
    return await main(argv, streams);
  } catch (error) {
    const api = error instanceof SlateboxError;
    const status = api ? `HTTP ${error.status} ${error.code}: ` : "";
    streams.stderr.write(`${name}: ${status}${error.message}\n`);
    if (api && error.details !== undefined) streams.stderr.write(JSON.stringify(error.details, null, 2) + "\n");
    const usage = error instanceof UsageError || error instanceof ExecInputError;
    if (usage) streams.stderr.write(`Run ${name} ${argv[0] === "course" ? "course" : "exec"} --help for usage.\n`);
    return usage ? 2 : api ? exitFor(error.status) : 1;
  }
}

export { help };
