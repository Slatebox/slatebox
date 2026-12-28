// Changing an infographic (docs/infographics-contract.md §8 update; the report's "chat edits change the section data,
// not pixels"): a patch to the content, from a caller that knows what it wants (infographics.update's sections,
// remove, order, theme ...) or from the agent reading the person's words (edit_infographic, surface infographic).
// The patch changes data only; code draws again what changed. A number the person types in becomes a fact whose
// source is the person, and only when their words hold it; otherwise it is unsourced and needs their yes.
// Pure: no Meteor, no model.
import { FRAME_IDS, LAYOUTS, THEME_IDS } from '../../imports/api/common/infographics/contract.mjs'
import { CONTENT_SCHEMA, KIND_DATA_SCHEMAS } from '../../imports/api/common/infographics/schema.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'
import { KINDS_HELP } from '../ai-control/prompts/infographic.mjs'
import { factRefs, pruneTo } from './content.mjs'
import { quoteHolds } from './facts.mjs'
import { countsInWords } from '../methods/ai/answer-mode.mjs'
import { kindNeeds, sectionForms, sharedParts } from './wire.mjs'

const SECTION = CONTENT_SCHEMA.properties.sections.items
const NEW_FACT = {
  type: 'object',
  properties: {
    id: { type: 'string' }, text: { type: 'string' }, value: { type: 'number' }, unit: { type: 'string' }, display: { type: 'string' },
    quote: { type: 'string', description: 'The person\'s exact words that give the number.' },
  },
  required: ['id', 'text', 'display'],
}

/** What a patch may hold (infographics.update's input and the edit_infographic tool's arguments). */
export const PATCH_PROPERTIES = Object.freeze({
  replace: { type: 'array', items: SECTION, maxItems: 12, description: 'Whole sections to put in place of the ones with the same id.' },
  add: { type: 'array', items: SECTION, maxItems: 6, description: 'New sections, added before the footer.' },
  remove: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 12, description: 'Ids of sections to take out.' },
  order: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 14, description: 'Every section id, in the new order.' },
  title: { type: 'string', maxLength: 90 },
  subtitle: { type: 'string', maxLength: 160 },
  kicker: { type: 'string', maxLength: 40 },
  keyMessage: { type: 'string', maxLength: 200 },
  styleId: { type: 'string', enum: [...THEME_IDS] },
  layout: { type: 'string', enum: [...LAYOUTS] },
  frame: { type: 'string', enum: [...FRAME_IDS] },
  newFacts: { type: 'array', items: NEW_FACT, maxItems: 8, description: 'Numbers the person gave, each with their words as quote.' },
})

// on the wire the array counts are words (answer-mode.mjs countsInWords: Gemini refuses the keywords); infographics.update
// and contentProblems hold them
const WIRE = countsInWords(PATCH_PROPERTIES)
const SUMMARY = { type: 'string', description: 'One short sentence: what you changed.' }
const lists = (section, fact) => ({ replace: { ...WIRE.replace, items: section }, add: { ...WIRE.add, items: section }, newFacts: { ...WIRE.newFacts, items: fact } })
const flatSection = { ...WIRE.replace.items, properties: { ...WIRE.replace.items.properties, data: { type: 'object', description: `What each kind must have. ${kindNeeds()}.` } } }

// A section the change replaces or adds has one form per kind, requiring what that kind's data needs (wire.mjs); a number the person gave comes with their words, without which it is unsourced (applyPatch).
export const EDIT_TOOL = Object.freeze({
  name: 'edit_infographic',
  parameters: sharedParts({
    type: 'object',
    properties: { ...WIRE, ...lists(sectionForms(), { ...NEW_FACT, required: [...NEW_FACT.required, 'quote'], additionalProperties: false }), summary: SUMMARY },
    required: ['summary'],
    additionalProperties: false,
  }),
})
/** The same with one form for every kind (answer-mode.mjs flatForm). */
export const FLAT_EDIT_SCHEMA = Object.freeze({ type: 'object', properties: { ...WIRE, ...lists(flatSection, NEW_FACT), summary: SUMMARY }, required: ['summary'] })

/** The agent's request for a patch from the person's words. */
export function editRequest({ content, instructions }) {
  return {
    system: promptText('infographic.edit', { themes: THEME_IDS.join(', '), layouts: LAYOUTS.join(', '), frames: FRAME_IDS.join(', '), kinds: KINDS_HELP }),
    prompts: [{ role: 'user', content: [{ type: 'text', text: promptText('infographic.edit.request', { content: JSON.stringify(content).replace(/```/g, '``​`'), instructions: JSON.stringify(String(instructions).slice(0, 2000)) }) }] }],
    functions: [{ ...EDIT_TOOL, description: promptText('tool.edit_infographic') }],
    function_call: { name: EDIT_TOOL.name },
    // Reasoning routes can accept structured data even when they cannot
    // combine a forced function with reasoning. Other routes keep the tool.
    responseFormat: { type: 'json_schema', json_schema: { name: EDIT_TOOL.name, schema: EDIT_TOOL.parameters } },
    flatSchema: FLAT_EDIT_SCHEMA,
    allowPlainText: true,
    maxTokens: 6000,
  }
}

const sectionOf = (s) => (s && typeof s === 'object' ? { ...pruneTo(SECTION, s), ...(KIND_DATA_SCHEMAS[s.kind] && { data: pruneTo(KIND_DATA_SCHEMAS[s.kind], s.data ?? {}) }) } : s)

/**
 * content with the patch applied. instructions: the person's words, when the numbers in newFacts came from them.
 * → { content, look: { styleId?, layout?, frame? }, changed: { sections: Set<id>, all: boolean }, notes: string[] }
 *   all: a change the whole page is drawn again for (sections added, removed or reordered, the title, a new look).
 */
export function applyPatch(content, patch = {}, { instructions = '' } = {}) {
  const next = structuredClone(content)
  const notes = []
  const changed = new Set()
  let all = false
  const byId = new Map(next.sections.map((s, i) => [s.id, i]))
  for (const raw of patch.replace || []) {
    const s = sectionOf(raw)
    if (!byId.has(s?.id)) { notes.push(`There is no section ${s?.id} to change.`); continue }
    const before = next.sections[byId.get(s.id)]
    next.sections[byId.get(s.id)] = s
    changed.add(s.id)
    if (before.kind !== s.kind) all = true
  }
  if (patch.remove?.length) {
    const gone = new Set(patch.remove)
    next.sections = next.sections.filter((s) => !gone.has(s.id))
    all = true
  }
  if (patch.add?.length) {
    const footer = next.sections.findIndex((s) => s.kind === 'footer')
    const added = patch.add.map(sectionOf).filter((s) => s?.id && !next.sections.some((o) => o.id === s.id))
    next.sections.splice(footer < 0 ? next.sections.length : footer, 0, ...added)
    if (added.length) all = true
  }
  if (patch.order?.length) {
    const rank = new Map(patch.order.map((id, i) => [id, i]))
    next.sections = [...next.sections].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999))
    all = true
  }
  for (const key of ['title', 'subtitle', 'kicker', 'keyMessage']) {
    if (typeof patch[key] === 'string' && patch[key].trim() && patch[key].trim() !== next[key]) {
      next[key] = patch[key].trim()
      all = true
    }
  }
  for (const raw of patch.newFacts || []) {
    const fact = { id: String(raw.id || '').slice(0, 64), text: String(raw.text || '').trim().slice(0, 300), display: String(raw.display || '').trim().slice(0, 40) }
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(fact.id) || !fact.text || !fact.display) continue
    if (typeof raw.value === 'number' && Number.isFinite(raw.value)) fact.value = raw.value
    if (typeof raw.unit === 'string' && raw.unit.trim()) fact.unit = raw.unit.trim().slice(0, 24)
    const theirs = instructions && quoteHolds({ display: fact.display, quote: raw.quote, text: instructions })
    fact.source = theirs ? { kind: 'person', ref: 'the person who asked', title: 'Your words' } : { kind: 'none' }
    fact.status = theirs ? 'sourced' : 'unsourced'
    const at = next.facts.findIndex((f) => f.id === fact.id)
    if (at >= 0) next.facts[at] = fact
    else next.facts.push(fact)
  }
  // only the facts the sections still draw stay on the sheet the infographic carries
  const used = new Set(factRefs(next.sections).map((r) => r.fact))
  next.facts = next.facts.filter((f) => used.has(f.id))
  const look = {}
  for (const key of ['styleId', 'layout', 'frame']) if (patch[key]) look[key] = patch[key]
  if (Object.keys(look).length) all = true
  return { content: next, look, changed: { sections: changed, all }, notes }
}
