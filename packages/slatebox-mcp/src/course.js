// slatebox course: build a public course by conversation from a terminal (public courses u11, owner 2026-12-04:
// MCP, the CLI and the API build a whole course end to end; nothing is web-only). Each word is one call to your
// Slatebox's API, the same action the MCP tools and the app call: the same policy, caps, source checks and quality
// gate, with your token's rights. The result is printed as JSON on stdout (a short line on stderr says what to do
// next); a course is always the slates the one course compiler makes.
//
// Publishing and taking a course down need the person to agree: at a terminal you are asked; otherwise the command
// to confirm is printed and the exit code is 6. Text in results was written by people and web pages: data.
import { createInterface } from "node:readline/promises";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { apiOrigin, DEFAULT_ORIGIN, sendCall, SlateboxError, UsageError } from "./client/index.js";
import { defaultGenerated, generatedFor } from "./generated.js";

export const COURSE_HELP = `Usage:
  slatebox course start "TOPIC" [--url URL] [--skip] start a course; prints the interview
                                                     (--skip: just build it, the interview skipped)
  slatebox course resource URL | @FILE | --text TEXT [--title T] | --slate SHAREID
                                                     read one of your own posts, notes, files (.txt .md .html
                                                     .vtt .srt) or slates to build a course from; prints its id
  slatebox course from RESOURCE... [--brief TEXT] [--go] --attest [--credit NAME]
                                                     a course from your own resources (ids, or https links):
                                                     --attest says you wrote them or may use them (ask first);
                                                     --go builds straight away, else Slatebox asks a few things
  slatebox course from-slate SHAREID [--brief TEXT] [--go] [--attest]
                                                     a private training course from one of your slates: its
                                                     frames become modules, each fact points back at its note;
                                                     the slate is only read (--attest: someone else's slate)
  slatebox course talk BUILD "WHAT YOU WANT"         answer Slatebox about a course from resources ("go now" builds)
  slatebox course answer BUILD [--audience new|some|deep] [--minutes 10|15|30] [--angle TEXT] | --skip
                                                     research, draft and review it
  slatebox course status [BUILD]                     one build (where it is, its sections), or your builds
  slatebox course revise BUILD SECTION "WHAT TO CHANGE"
  slatebox course keep BUILD SECTION                 keep a section (or its waiting change)
  slatebox course improve BUILD [fix-1 fix-2...]     make the improvements Slatebox offered (all, or those named)
  slatebox course discard BUILD SECTION              undo a waiting change, or leave the section out
  slatebox course component BUILD SECTION add|swap|remove [--step ID] [--after ID] [--spec JSON | --spec @FILE]
                                                     a poll, confidence scale, prediction, question or reflection
  slatebox course check BUILD [--author NAME] [--topic TOPIC]
                                                     the quality gate as a checklist, without publishing
  slatebox course view BUILD [--section SECTION] [--from N] [--stops N] [--pictures]
  slatebox course view --course COURSE [--from N] [--stops N] [--pictures]
                                                     the outline and the first stops (show_course's data)
  slatebox course preview BUILD [--section SECTION]  the course on private slates: their links
  slatebox course publish BUILD --author NAME [--topic TOPIC] [--tags a,b] [--unlisted]
  slatebox course list                               the courses you published
  slatebox course mine [--q TEXT]                    My courses: in progress, finished (certificates), made, to find
  slatebox course visibility COURSE public|unlisted
  slatebox course unpublish COURSE                   take a course down
  slatebox course report COURSE wrong_facts|harmful|spam|copyright|other [--note TEXT]
  slatebox course catalog [--topic TOPIC] [--q TEXT]  the public catalog

BUILD is the draftId start prints; SECTION is overview, s1 to s4 or finale; COURSE is a course's itemId or slug.
publish and unpublish need the person to agree: at a terminal you are asked; otherwise the command to
confirm is printed (--confirm ID --idempotency-key KEY) and the exit code is 6.

Set SLATEBOX_API_TOKEN to a personal access token (slates:read, slates:write and slates:share).
Set SLATEBOX_BASE_URL or pass --base-url ORIGIN for a self-hosted instance (default ${DEFAULT_ORIGIN}).
Exit codes: 0 done, 1 other failure, 2 usage, 3 sign-in, 4 access, 5 refused (409/422), 6 confirmation required.
`;

const OPTIONS = {
  help: { type: "boolean", short: "h" },
  url: { type: "string" },
  text: { type: "string" },
  title: { type: "string" },
  slate: { type: "string" },
  brief: { type: "string" },
  credit: { type: "string" },
  go: { type: "boolean" },
  attest: { type: "boolean" },
  audience: { type: "string" },
  minutes: { type: "string" },
  angle: { type: "string" },
  skip: { type: "boolean" },
  step: { type: "string" },
  after: { type: "string" },
  spec: { type: "string" },
  author: { type: "string" },
  topic: { type: "string" },
  tags: { type: "string" },
  unlisted: { type: "boolean" },
  section: { type: "string" },
  note: { type: "string" },
  q: { type: "string" },
  from: { type: "string" },
  stops: { type: "string" },
  pictures: { type: "boolean" },
  course: { type: "string" },
  confirm: { type: "string" },
  "idempotency-key": { type: "string" },
  "base-url": { type: "string" },
};

const need = (value, what) => {
  if (value === undefined || value === "") throw new UsageError(`Give ${what}.`);
  return value;
};

function readSpec(text) {
  if (text === undefined) return undefined;
  let raw = text;
  if (text.startsWith("@")) {
    try { raw = readFileSync(text.slice(1), "utf8"); } catch { throw new UsageError("Could not read the --spec file."); }
  }
  try { return JSON.parse(raw); } catch { throw new UsageError("--spec is JSON: {\"kind\":\"poll\",\"prompt\":\"...\",\"options\":[\"...\",\"...\"]}."); }
}

/** The words after `course` as one call: { method, input, confirmable, next(result) }. */
export function courseCall(words, values) {
  const [verb, ...rest] = words;
  const minutes = values.minutes === undefined ? undefined : Number(values.minutes);
  if (values.minutes !== undefined && !Number.isInteger(minutes)) throw new UsageError("--minutes is 10, 15 or 30.");
  switch (verb) {
    case "start":
      return {
        method: "courses.build.start", input: { topic: need(rest.join(" ").trim(), "the topic"), ...(values.url && { url: values.url }) },
        // --skip: the person said to just build it; the interview is answered with skip at once (courses.build.answer)
        ...(values.skip && { then: (out) => (out?.stage === "interview" && out.draftId ? { method: "courses.build.answer", input: { draftId: out.draftId, skip: true } } : null) }),
      };
    case "resource": {
      const given = [rest[0] !== undefined, values.text !== undefined, values.slate !== undefined].filter(Boolean).length;
      if (given !== 1) throw new UsageError("Give one resource: a link, @FILE, --text TEXT or --slate SHAREID.");
      if (values.text !== undefined) return { method: "courses.resources.add", input: { text: values.text, ...(values.title && { title: values.title }) } };
      if (values.slate !== undefined) return { method: "courses.resources.add", input: { slateId: values.slate } };
      if (rest[0].startsWith("@")) {
        const path = rest[0].slice(1);
        let bytes;
        try { bytes = readFileSync(path); } catch { throw new UsageError("Could not read that file."); }
        return { method: "courses.resources.add", input: { upload: { name: path.split(/[\\/]/).pop(), base64: bytes.toString("base64") } } };
      }
      return { method: "courses.resources.add", input: { url: rest[0] } };
    }
    case "from":
      if (!rest.length) throw new UsageError("Give the resources: ids from slatebox course resource, or https links.");
      return {
        method: "courses.build.start",
        input: { resources: rest, ...(values.brief && { brief: values.brief }), ...(values.go && { go: true }), ...(values.attest && { attest: true }), ...(values.credit && { credit: values.credit }), ...(values.topic && { topic: values.topic }) },
      };
    case "from-slate":
      // make a course from a slate (courses.fromSlate): read only; the course stays private until published
      return {
        method: "courses.fromSlate",
        input: { shareId: need(rest[0], "the slate (its shareId)"), ...(values.brief && { brief: values.brief }), ...(values.go && { go: true }), ...(values.attest && { attest: true }), ...(values.credit && { credit: values.credit }) },
      };
    case "talk":
      return { method: "courses.build.talk", input: { draftId: need(rest[0], "the build (draftId)"), message: need(rest.slice(1).join(" ").trim(), "what you want, or go now") } };
    case "answer":
      return {
        method: "courses.build.answer",
        input: values.skip
          ? { draftId: need(rest[0], "the build (draftId)"), skip: true }
          : { draftId: need(rest[0], "the build (draftId)"), ...(values.audience && { audience: values.audience }), ...(minutes !== undefined && { minutes }), ...(values.angle && { angle: values.angle }) },
      };
    case "status":
      return { method: "courses.build.status", input: rest[0] ? { draftId: rest[0] } : {} };
    case "revise":
      return { method: "courses.build.revise", input: { draftId: need(rest[0], "the build"), sectionId: need(rest[1], "the section"), message: need(rest.slice(2).join(" ").trim(), "what to change") } };
    case "improve":
      return { method: "courses.build.improve", input: { draftId: need(rest[0], "the build"), ...(rest.length > 1 && { suggestions: rest.slice(1, 4) }) } };
    case "keep":
    case "discard":
      return { method: `courses.build.${verb}`, input: { draftId: need(rest[0], "the build"), sectionId: need(rest[1], "the section") } };
    case "component": {
      const action = need(rest[2], "add, swap or remove");
      const spec = readSpec(values.spec);
      if (action !== "remove" && spec === undefined) throw new UsageError("Give the component with --spec JSON (its kind and words).");
      return {
        method: "courses.build.component",
        input: { draftId: need(rest[0], "the build"), sectionId: need(rest[1], "the section"), action, ...(values.step && { stepId: values.step }), ...(values.after && { after: values.after }), ...(spec !== undefined && { component: spec }) },
      };
    }
    case "check":
      return { method: "courses.build.check", input: { draftId: need(rest[0], "the build"), ...(values.author && { authorName: values.author }), ...(values.topic && { topic: values.topic }) } };
    case "view": {
      const count = (flag, value) => {
        if (value === undefined) return undefined;
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0) throw new UsageError(`--${flag} is a whole number.`);
        return n;
      };
      // A build (the draftId start printed), or with --course a published course (its itemId or slug).
      if (values.course !== undefined && rest[0]) throw new UsageError("Give a build or --course COURSE, not both.");
      if (values.course !== undefined && values.section) throw new UsageError("--section goes with a build: a published course has no waiting changes.");
      return {
        method: "courses.view",
        input: {
          ...(values.course !== undefined ? { itemId: need(values.course, "the course") } : { draftId: need(rest[0], "the build (draftId), or --course COURSE") }),
          ...(values.section && { sectionId: values.section }),
          ...(values.from !== undefined && { from: count("from", values.from) }), ...(values.stops !== undefined && { stops: count("stops", values.stops) }),
          // the pictures are what a view draws: left out at a terminal unless asked for
          pictures: Boolean(values.pictures),
        },
      };
    }
    case "preview":
      return { method: "courses.build.slates", input: { draftId: need(rest[0], "the build"), ...(values.section && { sectionId: values.section }) } };
    case "publish":
      return {
        method: "courses.publish", confirmable: true,
        input: {
          draftId: need(rest[0], "the build"), ...(values.author && { authorName: values.author }), ...(values.topic && { topic: values.topic }),
          ...(values.tags && { tags: values.tags.split(",").map((tag) => tag.trim()).filter(Boolean) }), ...(values.unlisted && { visibility: "unlisted" }),
        },
      };
    case "list":
      return { method: "courses.mine", input: {} };
    case "mine":
      // My courses (the /courses/mine page's read): continue, completed, made, find and create
      return { method: "courses.myCourses", input: { ...(values.q && { q: values.q }) } };
    case "visibility":
      return { method: "courses.setVisibility", confirmable: true, input: { itemId: need(rest[0], "the course"), visibility: need(rest[1], "public or unlisted") } };
    case "unpublish":
      return { method: "courses.unpublish", confirmable: true, input: { itemId: need(rest[0], "the course") } };
    case "report":
      return { method: "courses.report", input: { itemId: need(rest[0], "the course"), reason: need(rest[1], "the reason"), ...(values.note && { note: values.note }) } };
    case "catalog":
      return { method: "courses.catalog", input: { ...(values.topic && { topic: values.topic }), ...(values.q && { q: values.q }) } };
    default:
      throw new UsageError("Choose start, resource, from, from-slate, talk, answer, status, revise, improve, keep, discard, component, check, view, preview, publish, list, mine, visibility, unpublish, report or catalog.");
  }
}

/** One plain line for the person about what came back and what to do next (stderr; the JSON goes to stdout). */
export function nextLine(method, out) {
  const draft = out?.drafts?.[0] ?? out;
  if (method === "courses.build.start" || method === "courses.fromSlate" || method === "courses.build.answer" || method === "courses.build.status" || method.startsWith("courses.build.") && draft?.stage) {
    if (draft?.stage === "declined") return `Declined: ${draft.message}`;
    if (draft?.stage === "interview" && draft.from === "resources") return `Build ${draft.draftId}: ${draft.talk?.reply || "Slatebox read your resources."} Answer: slatebox course talk ${draft.draftId} "for product managers", or "go now".`;
    if (draft?.stage === "interview") return `Build ${draft.draftId}: who is it for (${draft.chips.audience.map((c) => c.id).join(", ")}), how long (${draft.chips.minutes.map((c) => c.id).join(", ")} minutes), any angle? Answer: slatebox course answer ${draft.draftId} --audience new --minutes ${draft.chips.minutes[0]?.id ?? 10}, or --skip.`;
    if (draft?.stage === "working") return `Build ${draft.draftId} is working${draft.progress ? ` (${draft.progress.step} of ${draft.progress.of}: ${draft.progress.words})` : ""}. Read it again: slatebox course status ${draft.draftId}`;
    // the quality bar never refuses (owner 2026-12-05): how it did in plain words, and the yes that improves it
    if (draft?.stage === "ready" && draft.coaching?.suggestions?.length) return `Build ${draft.draftId} is drafted: ${draft.sections.length} sections. ${draft.coaching.summary} Improve it: slatebox course improve ${draft.draftId}. See it: slatebox course view ${draft.draftId}`;
    if (draft?.stage === "ready") return `Build ${draft.draftId} is drafted: ${draft.sections.length} sections.${draft.coaching?.summary ? ` ${draft.coaching.summary}` : ""} See it: slatebox course view ${draft.draftId}. Keep, discard or revise them, then: slatebox course check ${draft.draftId}`;
    if (draft?.stage === "failed") return `Build ${draft.draftId} stopped: ${draft.failure?.message || "answer again to try once more"}`;
  }
  if (method === "courses.resources.add") return out?.readable ? `Read "${out.title}" (${out.words} words): ${out.resourceId}. Build from it: slatebox course from ${out.resourceId} --attest [--go]` : `Not read: ${out?.message || "it could not be read"}`;
  if (method === "courses.build.check") return out.ready ? (out.meetsBar === false ? "Ready to publish and share by link. Under the public catalog's bar: asking for the catalog sends it to review." : "Ready to publish.") : `Not ready: ${out.items.filter((i) => !i.pass && i.severity === "error").map((i) => i.fixHint || i.label).slice(0, 3).join(" ")}`;
  if (method === "courses.build.slates") return `Preview: ${out.url ?? out.shareId}`;
  if (method === "courses.view") return `${out.title || "The course"}: ${out.stops?.length ?? 0} of ${out.totalStops ?? 0} stops${out.url ? ` (${out.url})` : ""}. In an MCP host, show_course shows it inline.`;
  if (method === "courses.publish") return `Published: ${out.url}${out.quickUrl ? ` Quick run, about 10 minutes: ${out.quickUrl}` : ""}${out.listing?.words ? ` ${out.listing.words}` : ""}`;
  if (method === "courses.unpublish") return `Taken down: ${out.itemId}`;
  return null;
}

const exitFor = (status) => ({ 401: 3, 403: 4, 404: 4, 409: 5, 422: 5 })[status] ?? 1;
const shellQuote = (text) => (/^[A-Za-z0-9_./:=@%+,-]+$/.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`);

async function ask(io, question) {
  const rl = createInterface({ input: io.stdin, output: io.stderr });
  try { return (await rl.question(question)).trim().toLowerCase(); } finally { rl.close(); }
}

/**
 * Run `course ...` (the words after `course`). → the exit code.
 * @param {string[]} argv
 * @param {{env: object, stdin: any, stdout: any, stderr: any, name: string, fetch?: Function}} io
 */
export async function runCourse(argv, io) {
  let parsed;
  try { parsed = parseArgs({ args: argv, allowPositionals: true, options: OPTIONS }); } catch { throw new UsageError("Unknown option or missing option value."); }
  const { values, positionals } = parsed;
  if (values.help || !positionals.length || positionals[0] === "help") { io.stdout.write(COURSE_HELP); return 0; }
  const call = courseCall(positionals, values);
  const token = io.env.SLATEBOX_API_TOKEN;
  if (!token) throw new UsageError("Set SLATEBOX_API_TOKEN to a personal access token.");
  const baseUrl = apiOrigin(values["base-url"] ?? io.env.SLATEBOX_BASE_URL ?? DEFAULT_ORIGIN);
  const fetchImpl = io.fetch ?? fetch;
  const generated = await generatedFor(baseUrl, { fetchImpl }).catch(() => defaultGenerated());
  const method = generated.methods.get(call.method) ?? defaultGenerated().methods.get(call.method);
  if (!method) throw new UsageError(`This Slatebox does not offer ${call.method}.`);
  const key = values["idempotency-key"] ?? (call.confirmable ? `course-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}` : undefined);
  const send = (confirm) => sendCall({
    baseUrl, token, fetchImpl, method, input: call.input,
    headers: { ...(key && { "idempotency-key": key }), ...(confirm && { "slatebox-confirm": confirm }) },
  });
  let outcome = await send(values.confirm);
  if (!outcome.ok && outcome.error.code === "confirmation_required" && call.confirmable) {
    const { confirmationId, reasons = [] } = outcome.error.details || {};
    io.stderr.write(`${io.name} course ${positionals[0]}: this needs the person to agree first.\n`);
    for (const reason of reasons) io.stderr.write(`  ${reason.rule || reason}${reason.count !== undefined ? ` (${reason.count})` : ""}\n`);
    if (io.stdin?.isTTY && io.stderr?.isTTY && (await ask(io, "Go ahead? [y/N] ")) === "y") outcome = await send(confirmationId);
    else {
      const again = [io.name, "course", ...argv.filter((arg, i) => !["--confirm", "--idempotency-key"].includes(arg) && !["--confirm", "--idempotency-key"].includes(argv[i - 1])), "--confirm", confirmationId, "--idempotency-key", key];
      io.stderr.write("If they agree, run:\n  " + again.map(shellQuote).join(" ") + "\n");
      return 6;
    }
  }
  if (!outcome.ok) throw new SlateboxError(outcome.error);
  // A second call the first one leads to (start --skip: answer the interview with skip)
  const follow = call.then?.(outcome.body);
  const followMethod = follow && (generated.methods.get(follow.method) ?? defaultGenerated().methods.get(follow.method));
  if (followMethod) {
    io.stderr.write(`Build ${outcome.body.draftId}: building it now (the interview skipped).\n`);
    outcome = await sendCall({ baseUrl, token, fetchImpl, method: followMethod, input: follow.input, headers: {} });
    if (!outcome.ok) throw new SlateboxError(outcome.error);
    call.method = follow.method;
  }
  const line = nextLine(call.method, outcome.body);
  if (line) io.stderr.write(line + "\n");
  io.stdout.write(JSON.stringify(outcome.body, null, 2) + "\n");
  return 0;
}

export { exitFor as courseExitFor };
