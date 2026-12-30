// describe: how an agent learns the generated `slatebox` client before writing an exec script.
// A port of describeClient in the app's web/app/server/actions/client-render.mjs, so the local
// and hosted describe tools answer alike (test/describe-parity.test.js holds them equal).
// Everything comes from generated/client.json.
//
// Since the describe trim (2026-12-04): with no input, a short index (every area with its purpose and its methods'
// names and titles, the rules, limits and recipes); with area, q (or query) or methods, those methods whole, within
// DESCRIBE_BUDGET. include ["instance"] (or area "instance") adds the instance descriptor, which is large.

import { findMethods, nextFor } from "./describe-find.js";

// The most a detailed answer is, in characters (about 10,000 tokens), and the most the index is (about 6,000).
export const DESCRIBE_BUDGET = 40000;
export const DESCRIBE_INDEX_BUDGET = 24000;
export const DESCRIBE_INCLUDES = Object.freeze(["instance"]);

export class DescribeInputError extends Error {
  constructor(message) { super(message); this.code = "invalid_request"; this.status = 400; }
}

const KEYS = new Set(["area", "q", "query", "methods", "include"]);
const text = (value, max) => value === undefined || (typeof value === "string" && value.length <= max);

// The describe tool's inputSchema, checked here because this server serves raw JSON schemas.
function checkInput(input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) throw new DescribeInputError("describe takes an object.");
  const extra = Object.keys(input).filter((key) => !KEYS.has(key));
  if (extra.length) throw new DescribeInputError(`describe takes area, q, methods and include only, not ${extra.join(", ")}.`);
  if (!text(input.query, 200) || !text(input.q, 200)) throw new DescribeInputError("q is text of at most 200 characters.");
  if (!text(input.area, 80)) throw new DescribeInputError("area is text of at most 80 characters.");
  if (input.methods !== undefined && (!Array.isArray(input.methods) || input.methods.length > 12 || input.methods.some((n) => typeof n !== "string" || n.length > 80)))
    throw new DescribeInputError("methods is a list of at most 12 method names.");
  if (input.include !== undefined && (!Array.isArray(input.include) || input.include.some((item) => !DESCRIBE_INCLUDES.includes(item))))
    throw new DescribeInputError(`include is a list of ${DESCRIBE_INCLUDES.join(", ")}.`);
}

// The area a method is in: its name's first part (slates.applyOperations is in slates).
export const areaOf = (name) => String(name).split(".")[0];

// How to draw a slate that is read at first sight, in every answer that gives a method that draws one (the app's DRAWING_ADVICE).
export const DRAWING_ADVICE =
  "For a slate as a whole (a note or two added to one take its sizes and colors): a person opens it whole, on a laptop, where 2400 units show at 58%. So draw it wide, about 16:9 (up to 2400 x 1350), never one tall column; only a narrow flow may run downward. Title 48 bold, at most 30 letters a line; headings 34 bold; notes 24 or more; line labels 20. Say what must be read or decided, a few words a note, at most 15 notes in a view; the rest goes in a second group far to the right or on another slate. Give each kind of note one filled color (light fill, dark words, a border of the same color), the same all over; a pale group behind notes that belong together. What is read first stands top left, 40 below the title; what waits for a yes is the largest and strongest. Leave 40 between notes and 100 between groups, and lead lines round notes, never through them. Number in reading order.";
// The same in the index (the app's DRAWING_BRIEF).
export const DRAWING_BRIEF =
  'Before you draw, read this whole in describe({ methods: ["slates.create"] }). In short: wide, about 16:9 (up to 2400 x 1350); title 48, words in notes 24 or larger, at most 15 notes; one filled color for each kind.';
// Where the methods know 3D (solids.picture is among them only then): what a number as height needs, so it is one in 3D too (the app's DRAWING_HEIGHTS).
export const DRAWING_HEIGHTS =
  'When a number is to be seen as height ("each file as high as the lines it changed"), draw every note\'s height on one scale and give the note that same number as solid: { thickness }, so the same slate stands up when a person presses 3D. Only notes with a fill stand up.';
const DRAWING_METHODS = new Set(["slates.create", "slates.applyOperations", "slates.importMermaid", "slates.importDiagram"]);

// What the describe index tells an agent to do next.
export const DESCRIBE_NEXT =
  "describe({ area }) gives an area's methods with full declarations and types; describe({ q }) finds methods by words; describe({ methods }) gives named methods; learn.{assign, tally} stands for learn.assign and learn.tally; include [\"instance\"] adds this server's vocabularies. After a run that saves, give the person the slate link (the result's url, or forPerson.open).";

// Whether a describe input asks for the instance descriptor: only then is it read.
export const wantsInstance = (input) =>
  Boolean(input) && ((Array.isArray(input.include) && input.include.includes("instance")) || input.area === "instance");

const methodFlags = (method) =>
  [method.readOnly ? "read" : "write", method.destructive && "destructive", method.openWorld && "openWorld", method.confirm && "confirm"].filter(Boolean);

const detailedEntry = (method) => ({
  name: method.name,
  title: method.title,
  summary: method.summary,
  kind: method.kind,
  flags: methodFlags(method),
  scope: method.scope,
  modes: method.modes,
  dts: method.dts,
});

// A kind of thing Slatebox makes, listed only when every method it uses is here (infographics.* while they are off is not).
function listedMakes(makes, methods) {
  const have = new Set(methods);
  return makes.filter((make) => Array.isArray(make?.methods) && make.methods.every((name) => have.has(name)))
    .map((make) => ({ id: make.id, label: make.label, say: make.say, methods: [...make.methods] }));
}

// What an agent seldom needs is named without its title, in one string: "learn.{answer, assign}" (the app's NAMES_ONLY).
export const NAMES_ONLY = Object.freeze(["accounts", "ai", "classes", "classroom", "learn", "library.review", "ltiClasses", "ltiPlatforms", "personal", "photoLinks", "profile", "projects.organize", "rosters", "teamImports", "versions", "walkthroughs"]);
// Of those, the ones whose title says what the name does not: without it agents picked another method.
export const TITLED = Object.freeze(["learn.publicCourses.today", "learn.report", "library.review.feature"]);
/** The part of NAMES_ONLY a method is named in without its title; undefined for a method with its title. */
export const namesOnly = (name) => TITLED.includes(name) ? undefined : NAMES_ONLY.find((part) => name.startsWith(`${part}.`));

/** Every method an area of the index names, whole: [name, title], the title undefined where the index gives the name only. */
export function methodsOfArea(area) {
  const [, part, names] = /^(.+)\.\{(.+)\}$/.exec(area?.names ?? "") ?? [];
  return [...Object.entries(area?.methods ?? {}), ...(part ? names.split(", ").map((name) => [`${part}.${name}`, undefined]) : [])];
}

function describeIndex(manifest) {
  const areas = new Map(), brief = {};
  for (const method of manifest.methods) {
    const area = areaOf(method.name);
    if (!areas.has(area)) areas.set(area, { area, ...(manifest.areas?.[area] && { purpose: manifest.areas[area] }), methods: {} });
    const entry = areas.get(area), part = namesOnly(method.name);
    if (part) (brief[part] ??= []).push(method.name.slice(part.length + 1));
    else entry.methods[method.name] = method.title;
  }
  for (const [part, names] of Object.entries(brief)) {
    areas.get(areaOf(part)).names = `${part}.{${names.join(", ")}}`;
  }
  return {
    contract: manifest.contract,
    rules: manifest.rules,
    limits: manifest.limits,
    areas: [...areas.values()],
    drawing: DRAWING_BRIEF,
    recipes: manifest.recipes,
    // "what can you make?": the kinds whose methods this client lists (the app's start-goals.mjs listedMakes)
    ...(Array.isArray(manifest.makes) && { makes: listedMakes(manifest.makes, manifest.methods.map((method) => method.name)) }),
    next: DESCRIBE_NEXT,
  };
}

function describeDetail(manifest, chosen, extra = {}) {
  const base = { contract: manifest.contract, rules: manifest.rules, ...(chosen.some((method) => DRAWING_METHODS.has(method.name)) && { drawing: DRAWING_ADVICE, ...(manifest.methods.some((method) => method.name === "solids.picture") && { drawingHeights: DRAWING_HEIGHTS }) }), methods: [], types: "", errors: manifest.errors, limits: manifest.limits, ...extra };
  const entries = chosen.map(detailedEntry);
  const build = (count) => {
    const out = { ...base, methods: entries.slice(0, count) };
    const shown = new Set(out.methods.map((entry) => entry.name));
    const typeNames = new Set(chosen.filter((method) => shown.has(method.name)).flatMap((method) => method.types));
    out.types = [manifest.errorDeclaration, ...[...typeNames].sort().map((name) => manifest.types[name])].join("\n\n");
    const more = entries.slice(count).map((entry) => entry.name);
    if (more.length) {
      out.more = more;
      out.next = `${more.length} more did not fit: describe({ methods: [...] }) with up to 12 of the names in more.${extra.next ? ` ${extra.next}` : ""}`;
    }
    const over = JSON.stringify(out).length - DESCRIBE_BUDGET;
    if (over > 0) {
      out.types = out.types.slice(0, Math.max(0, out.types.length - over - 200));
      out.truncated = true;
    }
    return out;
  };
  let count = entries.length;
  let out = build(count);
  while (count > 1 && JSON.stringify({ ...out, types: "" }).length > DESCRIBE_BUDGET) out = build(--count);
  return out;
}

const FOUND_NOTHING = "No method has those words. Try other words, or describe({}) for every area and its methods.";
const foundOr = (chosen, next = null) => (next || !chosen.length ? { next: next ?? FOUND_NOTHING } : {});

export function describeClient(manifest, input = {}, { instance } = {}) {
  const { methods: names, area } = input || {};
  const q = typeof input?.q === "string" && input.q.trim() ? input.q : input?.query;
  const asked = typeof q === "string" && q.trim().length > 0;
  const withInstance = wantsInstance(input) && instance ? { instance } : {};
  if (Array.isArray(names) && names.length) {
    const wanted = new Set(names);
    return describeDetail(manifest, manifest.methods.filter((method) => wanted.has(method.name)), withInstance);
  }
  if (typeof area === "string" && area.trim()) {
    const prefix = area.trim();
    const inArea = manifest.methods.filter((method) => method.name === prefix || method.name.startsWith(prefix + "."));
    const chosen = asked ? findMethods(inArea, q) : inArea;
    const known = inArea.length ? foundOr(chosen) : { next: `There is no area ${prefix.slice(0, 40)}. Areas: ${Object.keys(manifest.areas ?? {}).join(", ")}.` };
    return describeDetail(manifest, chosen, { ...known, ...withInstance });
  }
  if (asked) {
    const chosen = findMethods(manifest.methods, q).slice(0, 12);
    return describeDetail(manifest, chosen, { ...foundOr(chosen, nextFor(q)), ...withInstance });
  }
  return { ...describeIndex(manifest), ...withInstance };
}

/**
 * The describe tool. instance: an async function returning the instance descriptor; read only when the input asks for
 * it (include ["instance"], or area "instance") and the client binds instance.describe.
 */
export async function describe(input = {}, { generated, instance } = {}) {
  checkInput(input ?? {});
  let descriptor;
  if (instance && wantsInstance(input) && generated.methods.has("instance.describe")) {
    try { descriptor = await instance(); } catch { /* optional: describe still answers */ }
  }
  return describeClient(generated.manifest, input ?? {}, { instance: descriptor });
}

// ---- the index as text --------------------------------------------------------------------------------------------
// `slatebox describe` with nothing asked, as text: the same index the MCP describe tool answers
// (describeClient with no input: the rules, the limits, the example scripts, what it makes, then every area), in the
// order a caller needs it. Before (CLI 0.7.0) it printed only the areas, alphabetically: account, agentTasks, then
// 23 lines of model settings before slates, the area most callers need, at line 333; no rules, limits or examples.
//
// The areas most callers want come first (slates: diagrams, flows and mind maps; presentations; shapes; boards), then
// the rest as the index lists them. Each method line stays "name  title", as before.

/** The areas listed first, in this order; any not in the index is skipped. */
export const FIRST_AREAS = Object.freeze(["slates", "presentations", "shapes", "components", "smartComponents", "infographics", "courses", "comments"]);

const MAX_EXAMPLES = 3;
const methodLine = (name, title) => `${name.padEnd(28)} ${title ?? ""}`.trimEnd();

/** The index's areas with FIRST_AREAS first, the rest after in their own order. */
export function orderedAreas(areas) {
  const list = Array.isArray(areas) ? areas : [];
  const first = FIRST_AREAS.map((name) => list.find((a) => a.area === name)).filter(Boolean);
  return [...first, ...list.filter((a) => !FIRST_AREAS.includes(a.area))];
}

const limitsLine = (limits) =>
  Object.entries(limits && typeof limits === "object" ? limits : {}).map(([key, value]) => `${key} ${value}`).join(", ");

/**
 * The index as text. `index` is describeClient's answer with no input; `titleOf(name)` the title of a method the
 * index lists without one (a tool-only method: describe.js keeps the index in budget), so no line reads "undefined".
 */
export function describeIndexText(index, { titleOf = () => "" } = {}) {
  const out = [];
  out.push(`Slatebox client${index.contract ? ` (contract ${index.contract})` : ""}: what an exec script can call as \`slatebox.<area>.<method>(input)\`.`);
  out.push("");
  if (index.rules) out.push("Rules", String(index.rules), "");
  const limits = limitsLine(index.limits);
  if (limits) out.push("Limits", limits, "");
  const examples = (Array.isArray(index.recipes) ? index.recipes : []).filter((r) => r && typeof r.code === "string").slice(0, MAX_EXAMPLES);
  if (examples.length) {
    out.push("Examples");
    for (const example of examples) out.push(`// ${example.title ?? "Example"}`, example.code.trimEnd(), "");
  }
  const makes = Array.isArray(index.makes) ? index.makes : [];
  if (makes.length) {
    out.push("What it makes");
    for (const make of makes) out.push(`- ${make.label}${make.say ? `: "${make.say}"` : ""}${make.methods?.length ? ` (${make.methods.join(", ")})` : ""}`);
    out.push("");
  }
  const areas = orderedAreas(index.areas).map((a) =>
    `# ${a.area}${a.purpose ? ": " + a.purpose : ""}\n` + methodsOfArea(a).map(([name, title]) => methodLine(name, title ?? titleOf(name))).join("\n"));
  out.push(areas.join("\n\n"));
  if (index.next) out.push("", String(index.next));
  return out.join("\n") + "\n";
}
