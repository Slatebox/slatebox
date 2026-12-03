// The content JSON (docs/infographics-contract.md §2.2): the planning agent's answer (plan_infographic), a change to
// it (edit_infographic), or what infographics.create and update take. Checked here against schema.mjs and the fact
// rules before code lays it out: every number a section draws names a fact on the sheet, ids are unique, the kinds'
// own rules (AppA's checkContent) hold. Text is never rewritten: a key the schema does not know is left out, and a
// string that is too long is a problem sent back to the agent, never cut.
// Pure: no Meteor, no model.
import { defaultLayoutsFor } from '../../imports/api/common/infographics/compile.mjs'
import { CONTENT_SCHEMA, KIND_DATA_SCHEMAS } from '../../imports/api/common/infographics/schema.mjs'
import { CONFIG_DEFAULTS, DEFAULT_VARIANT_THEMES, LAYOUTS, SECTION_KINDS, THEME_IDS, VARIANT_COUNT, EMPHASIS, RECORD_VERSION } from '../../imports/api/common/infographics/contract.mjs'
import { validate } from '../actions/schema.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'
import { KINDS_HELP } from '../ai-control/prompts/infographic.mjs'

const SECTION_ITEM = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    kind: { type: 'string', enum: [...SECTION_KINDS] },
    heading: { type: 'string' },
    emphasis: { type: 'string', enum: [...EMPHASIS] },
    data: { type: 'object', description: 'The kind\'s data; every number is { "fact": "<id>" }.' },
  },
  required: ['id', 'kind', 'data'],
}
const VARIANT_ITEM = { type: 'object', properties: { styleId: { type: 'string', enum: [...THEME_IDS] }, layout: { type: 'string', enum: [...LAYOUTS] }, why: { type: 'string' } }, required: ['styleId', 'layout'] }

export const PLAN_TOOL = Object.freeze({
  name: 'plan_infographic',
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      subtitle: { type: 'string' },
      kicker: { type: 'string' },
      keyMessage: { type: 'string' },
      sections: { type: 'array', items: SECTION_ITEM },
      variants: { type: 'array', items: VARIANT_ITEM },
      lang: { type: 'string' },
    },
    required: ['title', 'keyMessage', 'sections'],
  },
})
export const planTool = () => ({ ...PLAN_TOOL, description: promptText('tool.plan_infographic') })

/** The planning request: the fact sheet and the brief as data. */
export function planRequest({ brief, facts, config = CONFIG_DEFAULTS }) {
  const sheet = facts.map(({ id, text, display, unit, status, source }) => ({ id, text, display, ...(unit && { unit }), status, source: source?.title || source?.kind }))
  return {
    system: promptText('infographic.plan', { minSections: 2, maxSections: config.maxSections, kinds: KINDS_HELP, themes: THEME_IDS.join(', '), layouts: LAYOUTS.join(', ') }),
    prompts: [{ role: 'user', content: [{ type: 'text', text: promptText('infographic.plan.facts', { brief: JSON.stringify(String(brief || '').slice(0, 4000)), facts: JSON.stringify(sheet).replace(/```/g, '``​`') }) }] }],
    functions: [planTool()],
    function_call: { name: PLAN_TOOL.name },
    allowPlainText: true,
    maxTokens: 8000,
  }
}

/** A retry turn after a check failed: the agent's answer and what was wrong with it. */
export function retryTurns(request, answer, problems, tool) {
  return {
    ...request,
    prompts: [
      ...request.prompts,
      { role: 'assistant', content: [{ type: 'text', text: JSON.stringify(answer ?? {}).slice(0, 20000) }] },
      { role: 'user', content: [{ type: 'text', text: promptText('infographic.retry', { problems: problems.slice(0, 12).join(' ').slice(0, 2000), tool }) }] },
    ],
  }
}

// ---------- checking ----------

/** The value with every key its schema does not declare left out (objects with additionalProperties false). */
export function pruneTo(schema, value) {
  if (!schema || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return schema.type === 'array' ? value.map((item) => pruneTo(schema.items, item)) : value
  if (schema.type !== 'object' || !schema.properties) return value
  const out = {}
  for (const [key, v] of Object.entries(value)) {
    if (schema.properties[key]) out[key] = pruneTo(schema.properties[key], v)
    else if (schema.additionalProperties !== false) out[key] = v
  }
  return out
}

/** Every { fact } reference in a value, with where it is. */
export function factRefs(value, path = '') {
  if (!value || typeof value !== 'object') return []
  if (Array.isArray(value)) return value.flatMap((v, i) => factRefs(v, `${path}[${i}]`))
  if (Object.keys(value).length === 1 && typeof value.fact === 'string') return [{ fact: value.fact, path }]
  return Object.entries(value).flatMap(([k, v]) => factRefs(v, path ? `${path}.${k}` : k))
}

/** Three variants: the agent's (valid, different), filled from the defaults. */
export function fillVariants(given = [], sections = []) {
  const out = []
  const key = (v) => `${v.styleId}/${v.layout}`
  for (const v of given) if (THEME_IDS.includes(v?.styleId) && LAYOUTS.includes(v?.layout) && !out.some((o) => key(o) === key(v))) out.push({ styleId: v.styleId, layout: v.layout, ...(typeof v.why === 'string' && v.why.trim() && { why: v.why.trim().slice(0, 120) }) })
  // the defaults: one look per default theme, each in its own layout, then any theme not used yet
  // the compiler's own defaults (stack, bands, then grid, or road for a page led by a process or a timeline)
  const layouts = defaultLayoutsFor({ sections })
  const defaults = [...DEFAULT_VARIANT_THEMES, ...THEME_IDS.filter((t) => !DEFAULT_VARIANT_THEMES.includes(t))].map((styleId, i) => ({ styleId, layout: layouts[i] || LAYOUTS[i % LAYOUTS.length] }))
  for (const pick of defaults) {
    if (out.length >= VARIANT_COUNT) break
    if (!out.some((o) => o.styleId === pick.styleId)) out.push(pick)
  }
  return out.slice(0, VARIANT_COUNT)
}

/**
 * Content from the agent's plan and the fact sheet: the sheet's facts the sections use (in the sheet's order; the
 * agent never writes a fact here), the variants filled to three. → content (not yet checked)
 */
export function contentFrom(raw, sheetFacts) {
  const sections = (Array.isArray(raw?.sections) ? raw.sections : []).map((s) => pruneTo(CONTENT_SCHEMA.properties.sections.items, s))
    .map((s) => (s && typeof s === 'object' && KIND_DATA_SCHEMAS[s.kind] ? { ...s, data: pruneTo(KIND_DATA_SCHEMAS[s.kind], s.data ?? {}) } : s))
  const used = new Set(factRefs(sections).map((r) => r.fact))
  const content = {
    v: RECORD_VERSION,
    title: typeof raw?.title === 'string' ? raw.title.trim() : '',
    ...(typeof raw?.subtitle === 'string' && raw.subtitle.trim() && { subtitle: raw.subtitle.trim() }),
    ...(typeof raw?.kicker === 'string' && raw.kicker.trim() && { kicker: raw.kicker.trim() }),
    keyMessage: typeof raw?.keyMessage === 'string' ? raw.keyMessage.trim() : '',
    facts: sheetFacts.filter((f) => used.has(f.id)),
    sections,
    variants: fillVariants(raw?.variants, sections),
    ...(typeof raw?.lang === 'string' && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(raw.lang) && { lang: raw.lang }),
  }
  return content
}

/**
 * Problems with content, as plain strings (empty when it may be laid out): the schemas, unique ids, every fact
 * reference on the sheet, at most maxSections, then the kinds' own rules (checkContent, AppA's model.mjs, when built).
 */
export function contentProblems(content, { checkContent = null, maxSections = CONFIG_DEFAULTS.maxSections } = {}) {
  const problems = []
  const top = validate(CONTENT_SCHEMA, content)
  if (top) problems.push(top.message)
  const sections = Array.isArray(content?.sections) ? content.sections : []
  if (sections.length > maxSections + 2) problems.push(`Use at most ${maxSections} sections besides the title and footer.`)
  const ids = new Set()
  for (const [i, section] of sections.entries()) {
    if (!section || typeof section !== 'object') continue
    if (ids.has(section.id)) problems.push(`Section id ${section.id} is used twice.`)
    ids.add(section.id)
    const schema = KIND_DATA_SCHEMAS[section.kind]
    const wrong = schema && validate(schema, section.data, {}, `sections[${i}].data`)
    if (wrong) problems.push(`${section.id} (${section.kind}): ${wrong.message}`)
  }
  const facts = new Set((content?.facts || []).map((f) => f.id))
  for (const ref of factRefs(sections)) if (!facts.has(ref.fact)) problems.push(`${ref.path} names fact ${ref.fact}, which is not on the fact sheet.`)
  if (!problems.length && typeof checkContent === 'function') {
    try {
      const checked = checkContent(content)
      for (const e of checked?.errors || []) problems.push(`${e.path}: ${e.message}`)
    } catch (error) {
      // AppA's model is not built in this tree yet: the schema and fact checks above stand alone
      if (!/not built yet/.test(error?.message || '')) throw error
    }
  }
  return problems
}

/** Every distinct source of the facts content prints, for the footer and the speaker notes. */
export function sourcesUsed(content) {
  const seen = new Map()
  for (const f of content?.facts || []) {
    const s = f.source || {}
    if (s.kind === 'computed' || s.kind === 'none') continue
    const key = `${s.kind}|${s.ref || ''}|${s.title || ''}`
    if (!seen.has(key)) seen.set(key, { kind: s.kind, ...(s.ref && { ref: s.ref }), ...(s.title && { title: s.title }) })
  }
  return [...seen.values()]
}
