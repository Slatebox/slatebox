// describe: how an agent learns the generated `slatebox` client before writing an exec script.
// A port of describeClient in the app's web/app/server/actions/client-render.mjs, so the local
// and hosted describe tools answer alike (test/describe-parity.test.js holds them equal).
// Everything comes from generated/client.json.

export const DESCRIBE_BUDGET = 40000;

export class DescribeInputError extends Error {
  constructor(message) { super(message); this.code = "invalid_request"; this.status = 400; }
}

// The describe tool's inputSchema, checked here because this server serves raw JSON schemas.
function checkInput(input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) throw new DescribeInputError("describe takes an object.");
  const extra = Object.keys(input).filter((key) => key !== "query" && key !== "methods");
  if (extra.length) throw new DescribeInputError(`describe takes query and methods only, not ${extra.join(", ")}.`);
  if (input.query !== undefined && (typeof input.query !== "string" || input.query.length > 200)) throw new DescribeInputError("query is text of at most 200 characters.");
  if (input.methods !== undefined && (!Array.isArray(input.methods) || input.methods.length > 12 || input.methods.some((n) => typeof n !== "string" || n.length > 80)))
    throw new DescribeInputError("methods is a list of at most 12 method names.");
}

// The toolsets whose methods are typed tools only, never lines of the exec description (the app's
// server/actions/client-render.mjs TOOL_ONLY_TOOLSETS; test/describe-parity.test.js holds the two lists equal).
export const TOOL_ONLY_TOOLSETS = Object.freeze(["feedback", "organize", "drafting", "signoffs", "presenting", "team", "embeds", "facilitation", "exports", "safety", "cards", "infographics", "learning", "education", "classes"]);

// The start of a summary, what the describe index shows so the index of every method stays within the budget: its
// first sentence, and the next one too when the first is short (under 60 characters), cut at a word to at most
// INDEX_SUMMARY_MAX characters (a query or methods give the whole summary). 120 since agent parity (2026-11-30): with
// project folders, smart components, sign-offs and recipes bound, 160 no longer kept the index of every method in the budget.
// 100 since dot voting (2026-11-30): with agent parity 2 and the seven votes.* and timer.set methods bound, 120
// came to 40,800. 90 since sharing safety (2026-11-30): with export and the four invites.protect and trash.* methods
// bound, 100 came to 40,348. 80 since private ideas (2026-11-30): with the six ideas.* methods bound, 90 came to
// 40,670. 76 since walkthroughs (2026-12-01): with list_walkthroughs, get_walkthrough and delete_walkthrough
// bound, 80 came to 40,354. 74 since empty the trash (2026-12-02): with empty_trash (trash.purgeAll) bound, 76 came
// to 40,033. 68 since course certificates (Learn U4, 2026-12-03): with list_certificates, get_certificate,
// assign_course, unassign_course and course_report bound, 74 came to 40,343.
// 57 since the course builder and group exercises (Learn U5, 2026-12-03).
// 54 since library items in projects (Learn U1, 2026-12-03): with add_library_item_to_project and list_project_items
// bound, 57 came to 40,180.
// 34 since Learn and Join by phone together (2026-12-03): with the eighteen rooms.* methods bound beside Learn,
// 54 came to 42,076 (34 gives 39,998). The index is at its floor: the next method needs a structural cut, not a shorter summary.
// to 40,033. 72 since Classes copy forward (2026-12-03): with copy_class_forward bound and set_classroom_policy's
// studentSignIn, 74 came to 40,130.
const SENTENCES = /[^]*?[.!?](?=\s+[A-Z("“]|$)/g;
export const INDEX_SUMMARY_MAX = 34;
export function firstSentence(text) {
  const whole = String(text ?? "");
  const [first = whole, second = ""] = whole.match(SENTENCES) ?? [];
  const start = (first.length < 60 ? first + second : first).trim();
  if (start.length <= INDEX_SUMMARY_MAX) return start;
  const cut = start.slice(0, INDEX_SUMMARY_MAX);
  return (cut.lastIndexOf(" ") > 0 ? cut.slice(0, cut.lastIndexOf(" ")) : cut).trimEnd();
}

// A method's flags. The index leaves out the one its kind already says (a read reads, a write writes); a write
// that changes nothing still says read.
const describedFlags = (method, detailed) =>
  [
    method.readOnly ? "read" : "write",
    method.destructive && "destructive",
    method.openWorld && "openWorld",
    method.confirm && "confirm",
  ].filter((flag, index) => Boolean(flag) && (detailed || index > 0 || flag !== method.kind));

// What the describe index gives as a method's index: its inputs, "({kind,text})". The index line
// ("name({inputs}): title") would say the name and the title again, which the entry already gives.
const inputsOf = (method) => {
  const call = method.index.endsWith(`: ${method.title}`) ? method.index.slice(0, -(method.title.length + 2)) : method.index;
  return call.startsWith(method.name + "(") ? call.slice(method.name.length) : call;
};

export function describeClient(manifest, input = {}, { instance } = {}) {
  const { query, methods: names } = input || {};
  let chosen = manifest.methods;
  let detailed = false;
  if (Array.isArray(names) && names.length) {
    const wanted = new Set(names);
    chosen = manifest.methods.filter((method) => wanted.has(method.name));
    detailed = true;
  } else if (typeof query === "string" && query.trim()) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    chosen = manifest.methods
      .filter((method) => {
        const hay = `${method.name} ${method.title} ${method.summary}`.toLowerCase();
        return words.some((word) => hay.includes(word));
      })
      .slice(0, 12);
    detailed = true;
  }
  const typeNames = new Set(detailed ? chosen.flatMap((method) => method.types) : []);
  const out = {
    contract: manifest.contract,
    rules: manifest.rules,
    methods: chosen.map((method) => ({
      name: method.name,
      // A tool-only method gives no title in the index either: its typed tool carries its own title and description,
      // and its name says what it is (education, 2026-12-03: with education.get, .verify and .request bound beside Learn
      // and Join by phone, the index came to 40,421 at the summary floor; this cut, not a shorter summary, keeps it in budget).
      // A query or methods give the title as for every method.
      ...((detailed || !TOOL_ONLY_TOOLSETS.includes(method.toolset)) && { title: method.title }),
      // The index (no methods, no query) gives each method's first sentence; a query or methods give the whole summary.
      // A tool-only method gives none in the index (the hosted describe, 2026-12-02); a query or methods give it whole.
      // (a tool-only method's index entry leaves the empty summary out: Learn U5, 2026-12-03)
      ...((detailed || !TOOL_ONLY_TOOLSETS.includes(method.toolset)) && { summary: detailed ? method.summary : firstSentence(method.summary) }),
      // A tool-only method leaves its kind out of the index as well: its typed tool's annotations say whether it reads or
      // writes (readOnlyHint, destructiveHint) (public courses, 2026-12-04: the builder page's courses.build.try beside u11's
      // course tools took the index to 40,024 at the summary floor; this cut, not a shorter summary or a bigger budget,
      // keeps it in). A query or methods give it as for every method.
      ...((detailed || !TOOL_ONLY_TOOLSETS.includes(method.toolset)) && { kind: method.kind }),
      // The index leaves out a method's flags when it has none beyond its kind; a query or methods always give them.
      ...((detailed || describedFlags(method, detailed).length) && { flags: describedFlags(method, detailed) }),
      // A tool-only method leaves its scope out of the index too: its typed tool states it and a refusal names it (patch2,
      // 2026-12-03: Google Classroom beside Learn, Join, education, LTI and Classes took the index to 40,249 at the summary
      // floor; this cut, not a shorter summary or a bigger budget, keeps it in). A query or methods give it as for every method.
      ...((detailed || !TOOL_ONLY_TOOLSETS.includes(method.toolset)) && { scope: method.scope }),
      // The index names modes only where a write does more than save (preview); a query or methods always do.
      ...((detailed || method.modes.some((mode) => mode !== "save")) && { modes: method.modes }),
      // The index gives each method's inputs; a query or methods give its declaration.
      ...(detailed ? { dts: method.dts } : { index: inputsOf(method) }),
    })),
    types: [manifest.errorDeclaration, ...[...typeNames].sort().map((name) => manifest.types[name])].join("\n\n"),
    errors: manifest.errors,
    limits: manifest.limits,
    ...(!detailed && { recipes: manifest.recipes }),
    ...(instance && { instance }),
  };
  const text = JSON.stringify(out);
  if (text.length > DESCRIBE_BUDGET) {
    out.types = out.types.slice(0, Math.max(0, out.types.length - (text.length - DESCRIBE_BUDGET) - 200));
    out.truncated = true;
  }
  return out;
}

/**
 * The describe tool. instance: an async function returning the instance descriptor once the
 * client binds instance.describe (wave 2, P08); until then the field is left out.
 */
export async function describe(input = {}, { generated, instance } = {}) {
  checkInput(input ?? {});
  let descriptor;
  if (instance && generated.methods.has("instance.describe")) {
    try { descriptor = await instance(); } catch { /* optional: describe still answers */ }
  }
  return describeClient(generated.manifest, input, { instance: descriptor });
}
