// describe: how an agent learns the generated `slatebox` client before writing an exec script.
// A port of describeClient in the app's web/app/server/actions/client-render.mjs, so the local
// and hosted describe tools answer alike (test/describe-parity.test.js holds them equal).
// Everything comes from generated/client.json.
//
// Since the describe trim (2026-12-04): with no input, a short index (every area with its purpose and its methods'
// names and titles, the rules, limits and recipes); with area, q (or query) or methods, those methods whole, within
// DESCRIBE_BUDGET. include ["instance"] (or area "instance") adds the instance descriptor, which is large.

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

// What the describe index tells an agent to do next.
export const DESCRIBE_NEXT =
  "describe({ area }) gives an area's methods with full declarations and types; describe({ q }) finds methods by words; describe({ methods }) gives named methods; include [\"instance\"] adds this server's vocabularies. After a run that saves, give the person the slate link (the result's url, or forPerson.open).";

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

function describeIndex(manifest) {
  const areas = new Map();
  for (const method of manifest.methods) {
    const area = areaOf(method.name);
    if (!areas.has(area)) areas.set(area, { area, ...(manifest.areas?.[area] && { purpose: manifest.areas[area] }), methods: {} });
    areas.get(area).methods[method.name] = method.title;
  }
  return {
    contract: manifest.contract,
    rules: manifest.rules,
    limits: manifest.limits,
    areas: [...areas.values()],
    recipes: manifest.recipes,
    // "what can you make?": the kinds whose methods this client lists (the app's start-goals.mjs listedMakes)
    ...(Array.isArray(manifest.makes) && { makes: listedMakes(manifest.makes, manifest.methods.map((method) => method.name)) }),
    next: DESCRIBE_NEXT,
  };
}

function describeDetail(manifest, chosen, extra = {}) {
  const base = { contract: manifest.contract, rules: manifest.rules, methods: [], types: "", errors: manifest.errors, limits: manifest.limits, ...extra };
  const entries = chosen.map(detailedEntry);
  const build = (count) => {
    const out = { ...base, methods: entries.slice(0, count) };
    const shown = new Set(out.methods.map((entry) => entry.name));
    const typeNames = new Set(chosen.filter((method) => shown.has(method.name)).flatMap((method) => method.types));
    out.types = [manifest.errorDeclaration, ...[...typeNames].sort().map((name) => manifest.types[name])].join("\n\n");
    const more = entries.slice(count).map((entry) => entry.name);
    if (more.length) {
      out.more = more;
      out.next = `${more.length} more did not fit: describe({ methods: [...] }) with up to 12 of the names in more.`;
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

const matchesWords = (method, words) => {
  const hay = `${method.name} ${method.title} ${method.summary}`.toLowerCase();
  return words.some((word) => hay.includes(word));
};

export function describeClient(manifest, input = {}, { instance } = {}) {
  const { methods: names, area } = input || {};
  const q = typeof input?.q === "string" && input.q.trim() ? input.q : input?.query;
  const words = typeof q === "string" ? q.toLowerCase().split(/\s+/).filter(Boolean) : [];
  const withInstance = wantsInstance(input) && instance ? { instance } : {};
  if (Array.isArray(names) && names.length) {
    const wanted = new Set(names);
    return describeDetail(manifest, manifest.methods.filter((method) => wanted.has(method.name)), withInstance);
  }
  if (typeof area === "string" && area.trim()) {
    const prefix = area.trim();
    const inArea = manifest.methods.filter((method) => method.name === prefix || method.name.startsWith(prefix + "."));
    const chosen = words.length ? inArea.filter((method) => matchesWords(method, words)) : inArea;
    const known = inArea.length ? {} : { next: `There is no area ${prefix.slice(0, 40)}. Areas: ${Object.keys(manifest.areas ?? {}).join(", ")}.` };
    return describeDetail(manifest, chosen, { ...known, ...withInstance });
  }
  if (words.length) return describeDetail(manifest, manifest.methods.filter((method) => matchesWords(method, words)).slice(0, 12), withInstance);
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
