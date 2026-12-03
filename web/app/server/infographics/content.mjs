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

// The plan's own schema (G1, 2026-12-03). It used to say only `data: object` and nothing about ids or lengths: a
// model that loops had room to (the Miro brief came back with ten title and hero sections, ids growing each time,
// until the answer hit its 8,000-token cap). Now every key a section's data may hold is named, with the lengths and
// counts schema.mjs checks, so a model with constrained decoding (json_schema, req.js) cannot write past them. No
// oneOf or anyOf (schema.mjs: some providers' constrained decoding refuses them): one data object holds every kind's
// keys, and contentProblems checks each section against its own kind afterwards.
export const SECTION_ID_PATTERN = '^[a-z0-9][a-z0-9_-]{0,31}$'
const str = (maxLength) => ({ type: 'string', maxLength })
const strict = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const FACT = strict({ fact: str(64) }, ['fact'])
const array = (items, maxItems) => ({ type: 'array', items, maxItems })
const ITEM = strict({ label: str(80), note: str(160), icon: str(40), value: FACT, of: FACT, when: str(40), color: str(16) }, ['label'])
const DATA = strict({
  items: array(ITEM, 12), steps: array(ITEM, 8), events: array(ITEM, 10), stages: array(ITEM, 7),
  orientation: { type: 'string', enum: ['horizontal', 'vertical', 'road'] }, numbered: { type: 'boolean' },
  max: FACT, total: FACT, value: FACT, highlight: { type: 'integer', minimum: 0, maximum: 11 },
  columns: array(strict({ label: str(60), highlight: { type: 'boolean' } }, ['label']), 4),
  rows: array(strict({ label: str(80), cells: array(strict({ mark: { type: 'string', enum: ['yes', 'partial', 'no', 'text'] }, text: str(60), value: FACT }, ['mark']), 4) }, ['label', 'cells']), 10),
  title: str(90), subtitle: str(160), kicker: str(40), text: str(160), note: str(200), concept: str(200),
  sources: { type: 'boolean' }, credit: { type: 'boolean' },
})
const VARIANT_ITEM = strict({ styleId: { type: 'string', enum: [...THEME_IDS] }, layout: { type: 'string', enum: [...LAYOUTS] }, why: str(120) }, ['styleId', 'layout'])

/** The plan's JSON Schema: maxSections data sections, plus a title and a footer. */
export function planSchema(maxSections = CONFIG_DEFAULTS.maxSections) {
  return strict({
    title: str(90),
    subtitle: str(160),
    kicker: str(40),
    keyMessage: str(200),
    sections: {
      type: 'array',
      minItems: 2,
      maxItems: maxSections + 2,
      items: strict({
        id: { type: 'string', pattern: SECTION_ID_PATTERN, maxLength: 32 },
        kind: { type: 'string', enum: [...SECTION_KINDS] },
        heading: str(80),
        icon: str(40),
        emphasis: { type: 'string', enum: [...EMPHASIS] },
        data: DATA,
      }, ['id', 'kind', 'data']),
    },
    variants: array(VARIANT_ITEM, VARIANT_COUNT),
    lang: str(16),
  }, ['title', 'keyMessage', 'sections'])
}

export const PLAN_TOOL = Object.freeze({ name: 'plan_infographic', parameters: planSchema() })
export const planTool = (maxSections = CONFIG_DEFAULTS.maxSections) => ({ ...PLAN_TOOL, parameters: planSchema(maxSections), description: promptText('tool.plan_infographic') })

/**
 * The planning request: the fact sheet and the brief as data. The answer is the plan's JSON: as structured output
 * (responseFormat, json_schema) where the route can (req.js: an OpenAI-style connection), else the forced tool call.
 * Its cap is config.planMaxTokens (cost.mjs prices the run from it).
 */
export function planRequest({ brief, facts, config = CONFIG_DEFAULTS }) {
  const sheet = facts.map(({ id, text, display, unit, status, source }) => ({ id, text, display, ...(unit && { unit }), status, source: source?.title || source?.kind }))
  const tool = planTool(config.maxSections)
  return {
    system: promptText('infographic.plan', { minSections: 2, maxSections: config.maxSections, kinds: KINDS_HELP, themes: THEME_IDS.join(', '), layouts: LAYOUTS.join(', ') }),
    prompts: [{ role: 'user', content: [{ type: 'text', text: promptText('infographic.plan.facts', { brief: JSON.stringify(String(brief || '').slice(0, 4000)), facts: JSON.stringify(sheet).replace(/```/g, '``​`') }) }] }],
    functions: [tool],
    function_call: { name: PLAN_TOOL.name },
    responseFormat: { type: 'json_schema', json_schema: { name: PLAN_TOOL.name, schema: tool.parameters } },
    allowPlainText: true,
    maxTokens: config.planMaxTokens ?? CONFIG_DEFAULTS.planMaxTokens,
    capAnswer: true,
  }
}

// ---------- what is safely fixable ----------

const ID_OK = /^[A-Za-z0-9_-]{1,64}$/
const slug = (value) => String(value ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 32).replace(/[-_]+$/, '')
const filled = (value) => typeof value === 'string' && value.trim().length > 0

/** A title from the person's words: their first sentence, cut at a word within 90 characters. */
export function titleFromTopic(topic) {
  const first = String(topic ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?:])\s/)[0].replace(/[.:]$/, '')
  if (first.length <= 90) return first
  const cut = first.slice(0, 90)
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 40)).replace(/[\s,;:-]+$/, '')
}

// When the sections are too many, the least important go first: a minor section, then a callout or a legend, then
// the last data section. The first title, the first hero and the footer stay.
function dropOrder(sections) {
  const keep = (s) => s.kind === 'footer' || s.kind === 'title' || s.kind === 'hero'
  const order = []
  for (const test of [(s) => s.emphasis === 'minor', (s) => s.kind === 'callout' || s.kind === 'legend', () => true])
    for (let i = sections.length - 1; i >= 0; i -= 1) if (!keep(sections[i]) && test(sections[i]) && !order.includes(i)) order.push(i)
  return order
}

/**
 * The plan with what code can fix safely fixed, before it is checked (G1: the Miro brief failed on ids, a count and a
 * missing title, all fixable): a section id with characters ids may not hold becomes a slug (and a callout's target
 * follows it), ids made unique, a missing title from the person's topic, one title section and one hero (a title
 * section without its words takes the title, a hero without its concept the heading or the title), and at most
 * maxSections sections besides the title and the footer (the least important dropped). Words are never rewritten.
 * → { content, fixed: [what was fixed, in plain words] }
 */
export function normalizeContent(content, { topic = '', maxSections = CONFIG_DEFAULTS.maxSections } = {}) {
  const fixed = []
  if (!content || typeof content !== 'object') return { content, fixed }
  let sections = (Array.isArray(content.sections) ? content.sections : []).filter((s) => s && typeof s === 'object' && SECTION_KINDS.includes(s.kind))
  if (sections.length < (content.sections?.length || 0)) fixed.push('left out sections of no known kind')
  let title = typeof content.title === 'string' ? content.title.trim() : ''
  if (!title) {
    title = sections.find((s) => s.kind === 'title' && filled(s.data?.title))?.data.title.trim() || titleFromTopic(topic)
    if (title) fixed.push('gave the infographic a title from the topic')
  }
  // ids: a slug where the agent's has characters ids may not hold, then unique
  const renamed = new Map()
  const seen = new Set()
  sections = sections.map((s, i) => {
    let id = ID_OK.test(String(s.id ?? '')) ? s.id : slug(s.id) || `${s.kind}-${i + 1}`
    for (let n = 2; seen.has(id); n += 1) id = `${String(id).replace(/-\d+$/, '')}-${n}`
    seen.add(id)
    if (id !== s.id) {
      // a callout follows an illegal id to its slug; a repeated legal id keeps pointing at the first section that has it
      if (typeof s.id === 'string' && !ID_OK.test(s.id) && !renamed.has(s.id)) renamed.set(s.id, id)
      fixed.push(`renamed section ${JSON.stringify(String(s.id ?? '')).slice(0, 40)} to ${id}`)
    }
    return id === s.id ? s : { ...s, id }
  })
  if (renamed.size) sections = sections.map((s) => (s.kind === 'callout' && renamed.has(s.data?.target) ? { ...s, data: { ...s.data, target: renamed.get(s.data.target) } } : s))
  // one title section and one hero, each with its words
  const firstOf = (kind) => sections.findIndex((s) => s.kind === kind)
  const extra = sections.filter((s, i) => (s.kind === 'title' || s.kind === 'hero') && i !== firstOf(s.kind))
  if (extra.length) {
    sections = sections.filter((s) => !extra.includes(s))
    fixed.push(`left out ${extra.length} repeated title or hero ${extra.length === 1 ? 'section' : 'sections'}`)
  }
  sections = sections.map((s) => {
    if (s.kind === 'title' && !filled(s.data?.title) && title) {
      fixed.push(`gave section ${s.id} the title`)
      return { ...s, data: { ...(s.data || {}), title } }
    }
    const concept = filled(s.heading) ? s.heading.trim() : title
    if (s.kind === 'hero' && !filled(s.data?.concept) && concept) {
      fixed.push(`gave section ${s.id} its picture's subject`)
      return { ...s, data: { ...(s.data || {}), concept: concept.slice(0, 200) } }
    }
    return s
  })
  // at most maxSections besides the title and the footer
  const limit = maxSections + 2
  if (sections.length > limit) {
    const drop = new Set(dropOrder(sections).slice(0, sections.length - limit))
    const dropped = sections.filter((_, i) => drop.has(i))
    sections = sections.filter((_, i) => !drop.has(i))
    if (dropped.length) fixed.push(`left out ${dropped.map((s) => s.id).join(', ')} to keep ${maxSections} sections`)
  }
  return { content: { ...content, title, sections }, fixed }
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
