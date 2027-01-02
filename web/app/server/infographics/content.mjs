// The content JSON (docs/infographics-contract.md §2.2): the planning agent's answer (plan_infographic), a change to
// it (edit_infographic), or what infographics.create and update take. Checked here against schema.mjs and the fact
// rules before code lays it out: every number a section draws names a fact on the sheet, ids are unique, the kinds'
// own rules (AppA's checkContent) hold. Text is never rewritten: a key the schema does not know is left out, and a
// string that is too long is a problem sent back to the agent, never cut.
// Pure: no Meteor, no model.
import { labelFacts } from '../../imports/api/common/infographics/model.mjs'
import { defaultLayoutsFor } from '../../imports/api/common/infographics/compile.mjs'
import { needsOk, saysUnsourced } from '../../imports/api/common/infographics/components/parts.mjs'
import { CONTENT_SCHEMA, KIND_DATA_SCHEMAS } from '../../imports/api/common/infographics/schema.mjs'
import { CONFIG_DEFAULTS, DEFAULT_VARIANT_THEMES, LAYOUTS, SECTION_KINDS, THEME_IDS, VARIANT_COUNT, EMPHASIS, CONTENT_VERSION } from '../../imports/api/common/infographics/contract.mjs'
import { validate } from '../actions/schema.mjs'
import { iconForWords } from '../../imports/api/common/infographics/kit/index.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'
import { claimWords, holdsHalf, namesIn, productsIn } from './compare.mjs'
import { KINDS_HELP } from '../ai-control/prompts/infographic.mjs'
import { examplesFor, kindNeeds, sectionForms, sharedParts } from './wire.mjs'

// The plan's own schema (G1, 2026-12-03). It used to say only `data: object` and nothing about ids or lengths: a
// model that loops had room to (the Miro brief came back with ten title and hero sections, ids growing each time,
// until the answer hit its 8,000-token cap). Now every key a section's data may hold is named, with the lengths
// schema.mjs checks, so a model with constrained decoding (json_schema, req.js) cannot write past them.
// planSchema has one form per section kind, each requiring what its data needs (wire.mjs says why and how). flatPlanSchema
// is for a route that cannot take a choice of forms: one data object holds every kind's keys, says in words what each kind
// needs, and requires none. contentProblems checks each section against its own kind afterwards, whichever was sent.
// No array counts (minItems, maxItems) either (G2, 2026-12-03): Gemini on DeepInfra refuses any schema that has them,
// as structured output and as a tool's parameters alike (400, passed on as a 500). The counts are the prompt's to ask
// and normalizeContent's and contentProblems's to hold: too many sections are cut in code, too many items are a
// problem sent back for the one repair.
export const SECTION_ID_PATTERN = '^[a-z0-9][a-z0-9_-]{0,31}$'
const str = (maxLength) => ({ type: 'string', maxLength })
const strict = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const FACT = strict({ fact: str(64) }, ['fact'])
const array = (items) => ({ type: 'array', items })
const ITEM = strict({ label: str(80), note: str(160), icon: str(40), value: FACT, of: FACT, when: str(40), color: str(16) }, ['label'])
const DATA = { ...strict({
  items: array(ITEM), steps: array(strict({ ...ITEM.properties, svg: str(1200) }, ['label'])), events: array(ITEM), stages: array(ITEM),
  orientation: { type: 'string', enum: ['horizontal', 'vertical', 'road'] }, numbered: { type: 'boolean' }, ordered: { type: 'boolean' },
  max: FACT, total: FACT, value: FACT, highlight: { type: 'integer', minimum: 0, maximum: 11 },
  columns: array(strict({ label: str(60), highlight: { type: 'boolean' } }, ['label'])),
  rows: array(strict({ label: str(80), cells: array(strict({ mark: { type: 'string', enum: ['yes', 'partial', 'no', 'text'] }, text: str(60), value: FACT }, ['mark'])) }, ['label', 'cells'])),
  title: str(90), subtitle: str(160), kicker: str(40), text: str(160), note: str(200), concept: str(500), svg: str(5000),
  paper: str(7), pieces: array(str(6000)), labels: array(str(200)),
  sources: { type: 'boolean' }, credit: { type: 'boolean' },
}), description: `What each kind must have. ${kindNeeds()}.` }
// what the plan does not offer: ids the planner cannot know and pictures made elsewhere
const NOT_PLANNED = Object.freeze({ hero: ['sceneId', 'mode'], callout: ['target', 'number'] })
const PLAN_ID = { type: 'string', pattern: SECTION_ID_PATTERN, maxLength: 32 }
const VARIANT_ITEM = strict({ styleId: { type: 'string', enum: [...THEME_IDS] }, layout: { type: 'string', enum: [...LAYOUTS] }, why: str(120) }, ['styleId', 'layout'])

const planOf = (section) => strict({
  title: str(90),
  subtitle: str(160),
  kicker: str(40),
  keyMessage: str(200),
  sections: array(section),
  variants: array(VARIANT_ITEM),
  lang: str(16),
}, ['title', 'keyMessage', 'sections'])

/** The plan's JSON Schema, one form per section kind (the counts are the prompt's: maxSections data sections, plus a title and a footer). */
const PLAN_SCHEMA = sharedParts(planOf(sectionForms({ id: PLAN_ID, leaveOut: NOT_PLANNED })))
export const planSchema = () => PLAN_SCHEMA

/** The same with one form for every kind (answer-mode.mjs flatForm). */
export const flatPlanSchema = () => planOf(strict({
  id: PLAN_ID,
  kind: { type: 'string', enum: [...SECTION_KINDS] },
  heading: str(80),
  icon: str(40),
  emphasis: { type: 'string', enum: [...EMPHASIS] },
  data: DATA,
}, ['id', 'kind', 'data']))

export const PLAN_TOOL = Object.freeze({ name: 'plan_infographic', parameters: planSchema() })
export const planTool = () => ({ ...PLAN_TOOL, parameters: planSchema(), description: promptText('tool.plan_infographic') })

/**
 * The planning request: the fact sheet and the brief as data. The answer is the plan's JSON: as structured output
 * (responseFormat, json_schema) where the route can (req.js: an OpenAI-style connection), else the forced tool call.
 * Its cap is config.planMaxTokens (cost.mjs prices the run from it).
 */
export function planRequest({ brief, facts, config = CONFIG_DEFAULTS }) {
  const sheet = facts.map(({ id, text, display, unit, status, source }) => ({ id, text, display, ...(unit && { unit }), status, source: source?.title || source?.kind }))
  const tool = planTool()
  return {
    system: promptText('infographic.plan', { minSections: 2, maxSections: config.maxSections, kinds: KINDS_HELP, themes: THEME_IDS.join(', '), layouts: LAYOUTS.join(', ') }),
    prompts: [{ role: 'user', content: [{ type: 'text', text: promptText('infographic.plan.facts', { brief: JSON.stringify(String(brief || '').slice(0, 4000)), facts: JSON.stringify(sheet).replace(/```/g, '``​`') }) }] }],
    functions: [tool],
    function_call: { name: PLAN_TOOL.name },
    responseFormat: { type: 'json_schema', json_schema: { name: PLAN_TOOL.name, schema: tool.parameters } },
    flatSchema: flatPlanSchema(),
    allowPlainText: true,
    // an answer that is not JSON goes back once, from the pipeline (pipeline.mjs planContent: a plan cut off at its cap
    // is asked for shorter), never three times at the whole cap inside req.js
    shapeRetries: 1,
    maxTokens: config.planMaxTokens ?? CONFIG_DEFAULTS.planMaxTokens,
    capAnswer: true,
  }
}

// ---------- what is safely fixable ----------

const ID_OK = /^[A-Za-z0-9_-]{1,64}$/
const slug = (value) => String(value ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|(?<![-_])[-_]+$/g, '').slice(0, 32).replace(/[-_]+$/, '')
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

/** A retry turn after a check failed: the agent's answer, what was wrong with it, and a correct section of each kind refused. */
export function retryTurns(request, answer, problems, tool) {
  const examples = examplesFor(problems)
  return {
    ...request,
    prompts: [
      ...request.prompts,
      { role: 'assistant', content: [{ type: 'text', text: JSON.stringify(answer ?? {}).slice(0, 20000) }] },
      { role: 'user', content: [{ type: 'text', text: promptText('infographic.retry', { problems: problems.slice(0, 12).join(' ').slice(0, 2000), tool }) }, ...(examples ? [{ type: 'text', text: examples }] : [])] },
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
  if (Array.isArray(value.labels)) return labelFacts(value).map(fact => ({ fact, path: path + '.labels' }))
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

/** The facts a page carries: those a section draws, and those with no source whose number a sentence of it prints. */
export function factsOnPage({ title, subtitle, kicker, keyMessage, sections }, sheet) {
  const used = new Set(factRefs(sections).map((r) => r.fact))
  const words = (value) => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(words) : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, one]) => (['svg', 'pieces'].includes(key) ? [] : words(one))) : [])
  const said = [title, subtitle, kicker, keyMessage, ...words((sections ?? []).map(({ heading, data }) => [heading, data]))].filter((text) => /\d/.test(String(text ?? '')))
  const others = sheet.filter((fact) => !needsOk(fact))
  return sheet.filter((fact) => used.has(fact.id) || (said.length && needsOk(fact) && said.some((text) => saysUnsourced(text, new Map([...others, fact].map((one) => [one.id, one]))))))
}

/**
 * Content from the agent's plan and the fact sheet: the sheet's facts the sections use (in the sheet's order; the
 * agent never writes a fact here), the variants filled to three. → content (not yet checked)
 */
export function contentFrom(raw, sheetFacts) {
  const sections = (Array.isArray(raw?.sections) ? raw.sections : []).map((s) => pruneTo(CONTENT_SCHEMA.properties.sections.items, s))
    .map((s) => (s && typeof s === 'object' && KIND_DATA_SCHEMAS[s.kind] ? { ...s, data: pruneTo(KIND_DATA_SCHEMAS[s.kind], s.data ?? {}) } : s))
  const content = {
    v: CONTENT_VERSION,
    title: typeof raw?.title === 'string' ? raw.title.trim() : '',
    ...(typeof raw?.subtitle === 'string' && raw.subtitle.trim() && { subtitle: raw.subtitle.trim() }),
    ...(typeof raw?.kicker === 'string' && raw.kicker.trim() && { kicker: raw.kicker.trim() }),
    keyMessage: typeof raw?.keyMessage === 'string' ? raw.keyMessage.trim() : '',
    sections,
    variants: fillVariants(raw?.variants, sections),
    ...(typeof raw?.lang === 'string' && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(raw.lang) && { lang: raw.lang }),
  }
  return { ...content, facts: factsOnPage(content, sheetFacts) }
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
  // (the picture at the head is the server's, first-look.mjs withScene: a full plan is not refused for it)
  if (sections.filter((section) => !(section?.kind === 'hero' && section.data?.sceneId)).length > maxSections + 2) problems.push(`Use at most ${maxSections} sections besides the title and footer.`)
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
      // named as the schema's own problems are, by the section's id and kind
      const where = (path) => { const s = sections[/^sections\[(\d+)\]\.data\b/.exec(path)?.[1]]; return s ? `${s.id} (${s.kind}): ` : '' }
      for (const e of checked?.errors || []) problems.push(`${where(String(e.path))}${e.path}: ${e.message}`)
    } catch (error) {
      // AppA's model is not built in this tree yet: the schema and fact checks above stand alone
      if (!/not built yet/.test(error?.message || '')) throw error
    }
  }
  return problems
}

// ---------- icons ----------

// the kinds whose every item wears an icon (infographic.plan asks for one on every stat item, bar item and step)
const ITEM_ICONS = Object.freeze({ stat: 'items', bar: 'items', process: 'steps' })
const ITEM_LISTS = ['items', 'steps', 'events', 'stages']

/**
 * Content whose icon words all name an icon the page draws (G2, 2026-12-03: G1's pages had one or two icons). An icon
 * word the kit has no key for becomes the icon of its words or of the item's label (kit iconForWords: the kit's icons,
 * their aliases and the architecture roles' Noun Project icons), else it is left out; a stat item, bar item or step
 * with no icon takes its label's when it has one. → { content, iconed: how many icons were found }
 */
export function withIcons(content) {
  let iconed = 0
  // an item that must wear an icon and whose words name none takes its section's (TEST v2.10.11: a toolchain's steps
  // were drawn as empty circles), else a plain one
  let fallback = null
  const fix = (entry, label, fill) => {
    if (!entry || typeof entry !== 'object') return entry
    const given = typeof entry.icon === 'string' && entry.icon.trim() ? entry.icon : null
    if (!given && !fill) return entry
    const key = (given && iconForWords(given)) || iconForWords(label) || (fill && (iconForWords(entry.note) || fallback)) || null
    if (key === given) return entry
    const { icon: _old, ...rest } = entry
    if (!key) return rest
    iconed += 1
    return { ...rest, icon: key }
  }
  const sections = (content?.sections || []).map((section) => {
    if (!section || typeof section !== 'object') return section
    let next = typeof section.icon === 'string' ? fix(section, section.heading, false) : section
    fallback = (typeof next.icon === 'string' && iconForWords(next.icon)) || iconForWords(next.heading) || 'check'
    const data = next.data
    if (data && typeof data === 'object') {
      const lists = Object.fromEntries(ITEM_LISTS.filter((key) => Array.isArray(data[key])).map((key) => [key, data[key].map((item) => fix(item, item?.label, ITEM_ICONS[section.kind] === key))]))
      if (Object.keys(lists).length) next = { ...next, data: { ...data, ...lists } }
    }
    return next
  })
  return { content: { ...content, sections }, iconed }
}

// ---------- claims about products ----------

const BACKED_STATUS = new Set(['sourced', 'computed'])
export const UNSOURCED_CELL = Object.freeze({ mark: 'text', text: '\u2014' })

/**
 * Content with every comparison verdict no fact backs left out, before it is laid out (G2, 2026-12-03: the Miro vs
 * Slatebox plan printed "Miro: No agent-built boards", which no source said). A comparison's columns name products,
 * teams or options; a cell says something about one of them, so it cites the fact that says it (value: { fact }, a
 * sourced or worked-out fact, or one the person said yes to). A cell that does not is printed as a dash; a row left
 * with no backed cell, and a comparison left with no row, are left out. → { content, dropped: ['Miro: Agent-built boards', ...] }
 */
export function dropUnsourcedClaims(content) {
  const facts = new Map((content?.facts || []).map((f) => [f.id, f]))
  const backed = (cell) => {
    const fact = facts.get(cell?.value?.fact)
    return Boolean(fact && (BACKED_STATUS.has(fact.status) || fact.approved === true))
  }
  const dropped = []
  const sections = (content?.sections || []).flatMap((section) => {
    if (section?.kind !== 'comparison' || !Array.isArray(section.data?.rows)) return [section]
    const columns = Array.isArray(section.data.columns) ? section.data.columns : []
    const rows = section.data.rows.map((row) => ({
      ...row,
      cells: (Array.isArray(row?.cells) ? row.cells : []).map((cell, i) => {
        if (backed(cell)) return cell
        dropped.push(`${columns[i]?.label ?? `column ${i + 1}`}: ${row?.label ?? ''}`.slice(0, 120))
        return { ...UNSOURCED_CELL }
      }),
    })).filter((row) => row.cells.some(backed))
    return rows.length ? [{ ...section, data: { ...section.data, rows } }] : []
  })
  if (!dropped.length) return { content, dropped }
  // the facts the page still prints, in the sheet's order
  const used = new Set(factRefs(sections).map((r) => r.fact))
  return { content: { ...content, sections, facts: (content.facts || []).filter((f) => used.has(f.id)) }, dropped }
}

// ---------- sentences about products ----------

// productsIn, namesIn and claimWords live in compare.mjs (facts.mjs checks a product fact's quote with them too)
export { productsIn }

/**
 * Whether a sentence that names a product says what a backed fact on the sheet says: for EACH product it names, a fact
 * (sourced, worked out, or one the person said yes to) that names that product and holds at least half of the
 * sentence's own words.
 * A sentence that only names products ("Slatebox vs tldraw") says nothing about them and needs no fact.
 */
export function claimBacked(products, text, facts, cited = null) {
  const named = namesIn(products, text)
  if (!named.length) return true
  const words = claimWords(products, text)
  if (!words.length) return true
  const backedFacts = (facts || []).filter((f) => BACKED_STATUS.has(f?.status) || f?.approved === true)
  const pool = cited ? backedFacts.filter((f) => f.id === cited) : backedFacts
  // every product it names is backed by a fact about that product: a fact about Slatebox never vouches for what the
  // same sentence says about tldraw ("Slatebox and tldraw are both MIT licensed" needs a fact naming tldraw too)
  return named.every((product) => pool.some((f) => {
    const said = `${f.text ?? ''} ${f.display ?? ''}`
    return namesIn([product], said).length > 0 && holdsHalf(words, said)
  }))
}

/**
 * Content with every sentence about a named product that the fact sheet does not back left out (TEST v2.10.11:
 * "Excalidraw and tldraw grant complete self-hosting freedom", "Choose Slatebox for database diagrams, Excalidraw for
 * UI mockups" were printed with no source). Read: the key message and subtitle, each section's heading, every item's
 * label and note, a callout's words. An item that says something unbacked is left out (a list left too short, and a
 * callout, go whole); a heading or subtitle is left out; a key message falls back to the title. The title and the
 * comparison's own cells (dropUnsourcedClaims) are not read here. sheet: the whole fact sheet (default: content.facts).
 * → { content, dropped: [the words left out] }
 */
export function dropUnbackedProductClaims(content, sheet = content?.facts) {
  if (!content || typeof content !== 'object') return { content, dropped: [] }
  const products = productsIn()
  // the whole fact sheet backs a sentence (content.facts holds only the facts a section draws as a number)
  const facts = [...(sheet || []), ...(content.facts || [])]
  const ok = (text, cited) => claimBacked(products, text, facts, null) || (cited ? claimBacked(products, text, facts, cited) : false)
  const dropped = []
  const say = (text) => { dropped.push(String(text ?? '').slice(0, 120)); return false }
  const MIN = { process: 2, timeline: 2, funnel: 2, stat: 1, bar: 2, ring: 1, segmented: 2 }
  const sections = (content.sections || []).flatMap((section) => {
    if (!section || typeof section !== 'object') return [section]
    let next = section
    if (typeof next.heading === 'string' && !ok(next.heading)) {
      say(next.heading)
      const { heading: _h, ...rest } = next
      next = rest
    }
    const data = next.data
    if (!data || typeof data !== 'object') return [next]
    if (next.kind === 'callout') {
      if (ok(`${data.text ?? ''} ${data.note ?? ''}`, data.value?.fact)) return [next]
      say(data.text)
      return []
    }
    const key = ITEM_LISTS.find((k) => Array.isArray(data[k]))
    if (!key || next.kind === 'comparison') return [next]
    const items = data[key].filter((item) => ok(`${item?.label ?? ''}. ${item?.note ?? ''}`, item?.value?.fact) || say(item?.label ?? item?.note ?? ''))
    if (items.length === data[key].length) return [next]
    return items.length >= (MIN[next.kind] ?? 1) ? [{ ...next, data: { ...data, [key]: items } }] : []
  })
  let out = { ...content, sections }
  if (typeof out.subtitle === 'string' && !ok(out.subtitle)) {
    say(out.subtitle)
    const { subtitle: _s, ...rest } = out
    out = rest
  }
  if (typeof out.keyMessage === 'string' && !ok(out.keyMessage)) {
    say(out.keyMessage)
    out = { ...out, keyMessage: out.title }
  }
  return { content: dropped.length ? out : content, dropped }
}

/**
 * A timeline whose pills say what its labels say (TEST v2.10.11: "Classroom Boards" over "Classroom boards"): an event
 * with no date of its own is numbered instead, so the label is printed once. → { content, fixed }
 */
export function tidyTimelines(content) {
  let fixed = 0
  const same = (a, b) => String(a ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '') === String(b ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  const sections = (content?.sections || []).map((s) => {
    if (s?.kind !== 'timeline' || !Array.isArray(s.data?.events)) return s
    if (!s.data.events.some((e) => same(e?.when, e?.label))) return s
    const events = s.data.events.map((e, i) => (same(e?.when, e?.label) ? (fixed += 1, { ...e, when: String(i + 1) }) : e))
    return { ...s, data: { ...s.data, events } }
  })
  return { content: fixed ? { ...content, sections } : content, fixed }
}

// A cell, label or name as compared: case, spacing and punctuation aside.
const sameWords = (a, b) => {
  const plain = (v) => String(v ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  return plain(a) !== '' && plain(a) === plain(b)
}

/**
 * The comparison cells that only repeat a header: a text cell whose words are its own row's label or a column's label
 * (PROD 2026-12-06: on thin input a comparison filled its Key goal and Responsibility cells with the phase names that
 * headed its columns; edges B26). → [{ section, row, column, text }]
 */
export function headerCells(content) {
  const out = []
  for (const section of content?.sections || []) {
    if (section?.kind !== 'comparison' || !Array.isArray(section.data?.rows)) continue
    const columns = Array.isArray(section.data.columns) ? section.data.columns : []
    for (const row of section.data.rows) {
      ;(Array.isArray(row?.cells) ? row.cells : []).forEach((cell, i) => {
        if (cell?.mark !== 'text') return
        const text = String(cell.text ?? '').trim()
        if (sameWords(text, row?.label) || columns.some((c) => sameWords(text, c?.label))) out.push({ section: section.id, row: String(row?.label ?? ''), column: String(columns[i]?.label ?? `column ${i + 1}`), text })
      })
    }
  }
  return out
}

/**
 * A comparison whose cells say something: a cell that only repeats a header (headerCells) is printed as a dash, a row
 * left with nothing but dashes is left out, and a comparison left with no row goes. → { content, fixed: n cells }
 */
export function tidyComparisons(content) {
  if (!headerCells(content).length) return { content, fixed: 0 }
  let fixed = 0
  const says = (cell) => !(cell?.mark === 'text' && String(cell.text ?? '').trim() === UNSOURCED_CELL.text)
  const sections = (content?.sections || []).flatMap((section) => {
    if (section?.kind !== 'comparison' || !Array.isArray(section.data?.rows)) return [section]
    const columns = Array.isArray(section.data.columns) ? section.data.columns : []
    const rows = section.data.rows.map((row) => ({
      ...row,
      cells: (Array.isArray(row?.cells) ? row.cells : []).map((cell) => {
        if (cell?.mark !== 'text') return cell
        const text = String(cell.text ?? '').trim()
        if (!(sameWords(text, row?.label) || columns.some((c) => sameWords(text, c?.label)))) return cell
        fixed += 1
        return { ...UNSOURCED_CELL }
      }),
    })).filter((row) => row.cells.some(says))
    return rows.length ? [{ ...section, data: { ...section.data, rows } }] : []
  })
  // the facts the page still prints, in the sheet's order
  const used = new Set(factRefs(sections).map((r) => r.fact))
  return { content: { ...content, sections, facts: (content.facts || []).filter((f) => used.has(f.id)) }, fixed }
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
