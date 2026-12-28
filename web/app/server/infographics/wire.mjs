// The infographic schemas as they go to a model (2026-12-21). With constrained decoding a model may leave out whatever
// its schema calls optional: a plan came back twice with a bar section and a process section that had no items and no
// steps, because one data object listed every kind's keys and required none. So the wire now has one form per section
// kind (anyOf), each with that kind's own data, made from KIND_DATA_SCHEMAS, the schemas contentProblems checks the
// answer against: what the check refuses for missing, the wire requires.
//
// What providers document for structured output and for a tool's parameters (read 2026-12-21):
//   OpenAI  anyOf below the root; 10 levels, 5,000 properties, 1,000 enum values, 120,000 characters of names and
//           values; in strict mode every key required (these requests are not strict: a section's note is optional).
//   Meta    the same limits for both; anyOf below the root, no oneOf or allOf; no cycles.
//   Gemini  anyOf on a node with no type beside it (else it is ignored); enum listed, const not; big schemas may be
//           refused. On DeepInfra it also refuses array counts, so they are said in words (answer-mode.mjs countsInWords).
// All three take $defs and $ref (Meta counts the schema with them written out).
// Hence: anyOf alone on its node, a kind as an enum of one, no oneOf, no counts. Each request keeps its flat schema
// beside this one (flatSchema) for a route that cannot take a choice of forms (answer-mode.mjs takesAnyOf, req.js).
// Pure: no Meteor, no model.
import { KIND_DATA_SCHEMAS, SECTION_SCHEMA } from '../../imports/api/common/infographics/schema.mjs'
import { countsInWords, countWords } from '../methods/ai/answer-mode.mjs'

const KINDS = Object.freeze(Object.keys(KIND_DATA_SCHEMAS))

// Only a required string needs saying that it may not be empty: left out where the key itself may be left out, and an
// empty list of required keys says nothing. Fewer words, the same rule for what must be there.
function plainer(node, required = false) {
  const { minLength, required: keys, ...rest } = node
  return {
    ...rest,
    ...(minLength !== undefined && (required || minLength > 1) && { minLength }),
    ...(node.properties && { properties: Object.fromEntries(Object.entries(node.properties).map(([key, child]) => [key, plainer(child, keys?.includes(key))])) }),
    ...(node.items && { items: plainer(node.items, true) }),
    ...(keys?.length && { required: keys }),
  }
}

const without = (schema, keys = []) => (keys.length ? { ...schema, properties: Object.fromEntries(Object.entries(schema.properties).filter(([key]) => !keys.includes(key))) } : schema)

/**
 * A section, as a choice of one form per kind. id: the id's own schema. leaveOut: { [kind]: optional data keys not
 * offered }. A key the check requires is always offered.
 */
export function sectionForms({ id = SECTION_SCHEMA.properties.id, leaveOut = {} } = {}) {
  return {
    anyOf: KINDS.map((kind) => {
      const data = KIND_DATA_SCHEMAS[kind]
      return {
        ...SECTION_SCHEMA,
        properties: {
          ...SECTION_SCHEMA.properties,
          heading: plainer(SECTION_SCHEMA.properties.heading),
          icon: plainer(SECTION_SCHEMA.properties.icon),
          id,
          kind: { type: 'string', enum: [kind] },
          data: plainer(countsInWords(without(data, (leaveOut[kind] || []).filter((key) => !data.required.includes(key))))),
        },
      }
    }),
  }
}

// The schemas inside a schema, with the name each is found under: a property's, a list's items, a choice's forms.
function* inside(node, name = 'part') {
  yield [node, name]
  for (const [key, child] of Object.entries(node.properties || {})) yield* inside(child, key)
  if (node.items) yield* inside(node.items, name)
  for (const form of node.anyOf || []) yield* inside(form, name)
}
const swap = (node, text, ref) => {
  if (JSON.stringify(node) === text) return ref
  return {
    ...node,
    ...(node.properties && { properties: Object.fromEntries(Object.entries(node.properties).map(([key, child]) => [key, swap(child, text, ref)])) }),
    ...(node.items && { items: swap(node.items, text, ref) }),
    ...(node.anyOf && { anyOf: node.anyOf.map((form) => swap(form, text, ref)) }),
  }
}

const WORTH_SHARING = 150

/**
 * The same schema with what it repeats said once, in $defs. Every call pays for its schema's words, and the money set
 * aside for a run is worked out from them (cost.mjs): thirteen forms written out in full are twice the flat schema.
 * A short part stays where it is, where it reads plainest.
 */
export function sharedParts(schema) {
  let root = schema
  const defs = {}
  for (;;) {
    const seen = new Map()
    for (const part of [root, ...Object.values(defs)]) {
      for (const [node, name] of inside(part)) {
        if (node.$ref) continue
        const text = JSON.stringify(node)
        const at = seen.get(text)
        if (at) at.times += 1
        else seen.set(text, { text, node, name, times: 1 })
      }
    }
    let best = null
    for (const part of seen.values()) {
      let name = part.name
      for (let n = 2; Object.hasOwn(defs, name); n += 1) name = `${part.name}${n}`
      const ref = { $ref: `#/$defs/${name}` }
      const saves = (part.times - 1) * part.text.length - part.times * JSON.stringify(ref).length - name.length - 4
      if (part.times > 1 && saves >= WORTH_SHARING && saves > (best?.saves ?? 0)) best = { ...part, name, ref, saves }
    }
    if (!best) return Object.keys(defs).length ? { ...root, $defs: defs } : root
    root = swap(root, best.text, best.ref)
    for (const key of Object.keys(defs)) defs[key] = swap(defs[key], best.text, best.ref)
    defs[best.name] = best.node
  }
}

/** What each kind's data must hold, in words, for the flat schema, which cannot say it: "bar: items (2 to 12 items)". */
export const kindNeeds = () => KINDS.filter((kind) => KIND_DATA_SCHEMAS[kind].required.length).map((kind) => {
  const { properties, required } = KIND_DATA_SCHEMAS[kind]
  return `${kind}: ${required.map((key) => { const n = countWords(properties[key]); return n ? `${key} (${n})` : key }).join(', ')}`
}).join('; ')

// ---------- a correct section of each kind, for the repair turn ----------

const EXAMPLES = Object.freeze({
  stat: (a) => ({ items: [{ label: 'Hybrid', value: a, icon: 'users' }] }),
  bar: (a, b) => ({ items: [{ label: 'Hybrid', value: a }, { label: 'Remote', value: b }] }),
  ring: (a) => ({ items: [{ label: 'Hybrid', value: a }] }),
  segmented: (a, b) => ({ items: [{ label: 'Hybrid', value: a }, { label: 'Remote', value: b }] }),
  process: () => ({ steps: [{ label: 'Collect requests', icon: 'document' }, { label: 'Pick the top three', icon: 'check' }] }),
  timeline: () => ({ events: [{ when: 'March 2026', label: 'Pilot starts' }, { when: 'June 2026', label: 'Everyone joins' }] }),
  comparison: (a, b) => ({ columns: [{ label: 'Plan A' }, { label: 'Plan B' }], rows: [{ label: 'Price', cells: [{ mark: 'yes', value: a }, { mark: 'no', value: b }] }] }),
  funnel: (a, b) => ({ stages: [{ label: 'Visited', value: a }, { label: 'Signed up', value: b }] }),
  title: () => ({ title: 'Remote work in 2026' }),
  callout: () => ({ text: 'Most teams now mix office and home.' }),
  legend: () => ({ items: [{ label: 'Hybrid', color: 'accent1' }] }),
  footer: () => ({ sources: true }),
  hero: () => ({ concept: 'A desk at home beside a desk in the office' }),
})

/** A small correct section of a kind. facts: two ids from the fact sheet. */
export function exampleSection(kind, facts = ['f1', 'f2']) {
  const [a, b = a] = facts.map((fact) => ({ fact }))
  return { id: `${kind}-1`, kind, data: EXAMPLES[kind](a, b) }
}

// contentProblems opens a problem with one section's data by its id and kind: "top-asks (process): ..."
const PROBLEM_KIND = new RegExp(`^[A-Za-z0-9_-]{1,64} \\((${KINDS.join('|')})\\): `)

/** What the repair turn is shown beside its problems: a correct section of each kind refused (three at most), or "". */
export function examplesFor(problems = []) {
  const kinds = [...new Set(problems.map((problem) => PROBLEM_KIND.exec(problem)?.[1]).filter(Boolean))].slice(0, 3)
  if (!kinds.length) return ''
  return `${kinds.length === 1 ? `A correct ${kinds[0]} section looks like this` : 'Correct sections of these kinds look like this'} (copy the shape only: your own words, and fact ids from the fact sheet): ${kinds.map((kind) => JSON.stringify(exampleSection(kind))).join(' ')}`
}
