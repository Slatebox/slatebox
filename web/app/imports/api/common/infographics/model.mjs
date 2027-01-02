// Infographics model (owner AppA, A1): checks content against schema.mjs, reads and writes the
// slate's `infographic` record, and applies the fact rules. See docs/infographics-contract.md §2.
//
// The fact rules: every number drawn is a fact on the fact sheet (sections hold { fact } refs);
// a computed fact is worked out again here, in code, from the facts it names, and a mismatch is an
// error; parts reconcile with their total (the kinds' checks); a fact with no source is kept only
// once the person says yes (approved), and is flagged until then. Display strings are printed
// exactly as written: nothing here reformats a person's or a source's words.
import { notePos } from 'slateboxjs/operations'
import { CITE_KEY, CITE_MAX_FACTS, CREDIT_TEXT, LEGACY_RECORD_VERSION, RECORD_MAX_CHARS, RECORD_VERSION, SLATE_KEY } from './contract.mjs'
import { CITE_SCHEMA, CONTENT_SCHEMA, KIND_DATA_SCHEMAS, LEGACY_RECORD_SCHEMA, RECORD_SCHEMA } from './schema.mjs'
import { KINDS } from './components/index.mjs'
import { isPictureFact } from '../picture-credit.mjs'
import { INFOGRAPHIC_PREFIX } from './prefix.mjs'

export { INFOGRAPHIC_PREFIX }

// ─── a small JSON Schema reader (the subset schema.mjs uses) ─────────

/** → [{ path, message }] for `value` against `schema`. */
export function validate(schema, value, path = '') {
  const errors = []
  const at = path || '(root)'
  if (!schema) return errors
  if (schema.type) {
    const ok = schema.type === 'integer' ? Number.isInteger(value)
      : schema.type === 'number' ? typeof value === 'number' && Number.isFinite(value)
        : schema.type === 'array' ? Array.isArray(value)
          : schema.type === 'object' ? value !== null && typeof value === 'object' && !Array.isArray(value)
            : typeof value === schema.type
    if (!ok) return [{ path: at, message: `must be ${schema.type === 'integer' ? 'a whole number' : schema.type === 'array' ? 'a list' : `a ${schema.type}`}` }]
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push({ path: at, message: `must be one of ${schema.enum.join(', ')}` })
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push({ path: at, message: `must be at least ${schema.minimum}` })
    if (schema.maximum !== undefined && value > schema.maximum) errors.push({ path: at, message: `must be at most ${schema.maximum}` })
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push({ path: at, message: schema.minLength === 1 ? 'must not be empty' : `must be at least ${schema.minLength} characters` })
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push({ path: at, message: `must be at most ${schema.maxLength} characters` })
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push({ path: at, message: 'is not in the expected form' })
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push({ path: at, message: `needs at least ${schema.minItems} items` })
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push({ path: at, message: `takes at most ${schema.maxItems} items` })
    if (schema.items) value.forEach((item, i) => errors.push(...validate(schema.items, item, `${path}[${i}]`)))
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of schema.required || []) if (value[key] === undefined) errors.push({ path: path ? `${path}.${key}` : key, message: 'is required' })
    for (const [key, item] of Object.entries(value)) {
      const sub = schema.properties?.[key]
      const p = path ? `${path}.${key}` : key
      if (sub) errors.push(...validate(sub, item, p))
      else if (schema.additionalProperties === false) errors.push({ path: p, message: 'is not a known field' })
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') errors.push(...validate(schema.additionalProperties, item, p))
    }
  }
  return errors
}

// The longest a text without a limit of its own (an id, a color) is read.
const PLAIN_TEXT_MAX = 200

/**
 * `value` cut to the lengths `schema` allows: a text to its maxLength, a list to its maxItems; anything else as it is.
 * (a slate's record is read this way before a page is laid out from it)
 * → value itself when nothing is over, else a copy.
 */
export function withinLimits(schema, value) {
  if (!schema) return value
  if (typeof value === 'string') {
    const max = schema.maxLength ?? PLAIN_TEXT_MAX
    return value.length > max ? value.slice(0, max) : value
  }
  if (Array.isArray(value)) {
    const kept = schema.maxItems !== undefined && value.length > schema.maxItems ? value.slice(0, schema.maxItems) : value
    const items = kept.map((item) => withinLimits(schema.items, item))
    return kept === value && items.every((item, i) => item === value[i]) ? value : items
  }
  if (!value || typeof value !== 'object') return value
  let out = value
  for (const [key, sub] of Object.entries(schema.properties || {})) {
    if (!Object.hasOwn(value, key)) continue
    const item = withinLimits(sub, value[key])
    if (item !== value[key]) out = { ...out, [key]: item }
  }
  return out
}

// A number the person rewrote is stored as its note cites it, longer than an agent may write one (CITE_SCHEMA).
const FACTS = CONTENT_SCHEMA.properties.facts
const READ_SCHEMA = { ...CONTENT_SCHEMA, properties: { ...CONTENT_SCHEMA.properties,
  facts: { ...FACTS, items: { ...FACTS.items, properties: { ...FACTS.items.properties, display: { type: 'string', maxLength: 80 } } } } } }

/** A record's content within the contract's limits, each section's data by its kind. */
function readContent(content) {
  const read = withinLimits(READ_SCHEMA, content)
  if (!Array.isArray(read?.sections)) return read
  const sections = read.sections.map((section) => {
    const data = withinLimits(Object.hasOwn(KIND_DATA_SCHEMAS, section?.kind ?? '') ? KIND_DATA_SCHEMAS[section.kind] : null, section?.data)
    return data === section?.data ? section : { ...section, data }
  })
  return sections.every((section, i) => section === read.sections[i]) ? read : { ...read, sections }
}

// ─── numbers and computed facts ──────────────────────────────────────

const SCALE = { k: 1e3, m: 1e6, b: 1e9, bn: 1e9, mn: 1e6, million: 1e6, billion: 1e9, billions: 1e9, thousand: 1e3, tsd: 1e3, tausend: 1e3, mil: 1e3, mille: 1e3,
  mio: 1e6, millions: 1e6, millionen: 1e6, millones: 1e6, 'millón': 1e6, 'milhão': 1e6, 'milhões': 1e6, mrd: 1e9, milliarde: 1e9, milliarden: 1e9, milliard: 1e9, milliards: 1e9, 'bilhão': 1e9, 'bilhões': 1e9,
  tn: 1e12, trillion: 1e12, trillions: 1e12, billionen: 1e12, 'billón': 1e12, billones: 1e12, 'trilhão': 1e12, 'trilhões': 1e12 }
// "1,200.5", "1.200.000", "1.200,5", "1 200" (fr), "1,55", "2.4", ".5"
const DIGITS = "\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?(?![.,]?\\d)|\\d{1,3}(?:\\.\\d{3})+,\\d+|\\d{1,3}(?:\\.\\d{3}){2,}(?!\\d)|\\d{1,3}(?:[ \\u00a0\\u202f'’]\\d{3})+(?:[.,]\\d+)?(?!\\d)|\\d+,\\d{1,2}(?!,?\\d)|\\d+(?:\\.\\d+)?|\\.\\d+"
const NUMBER = new RegExp(`(?:(-)\\s*(?:[$€£¥]\\s*)?)?(${DIGITS})(\\s*)(?:(mil (?:millones|milh[õo]es))(?![\\p{L}\\p{N}_])|(${Object.keys(SCALE).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{N}_]))?`, 'iu')
// its decimals after the last point or comma, and what stands between thousands left out
const plainDigits = (digits) => {
  if (/^\d+,\d{1,2}$/.test(digits) || /\.\d{3}.*,\d+$|[ \u00a0\u202f'’]\d{3},\d+$/.test(digits)) return digits.replace(/[.\s'’]/g, '').replace(',', '.')
  return digits.replace(/^\d{1,3}(?:\.\d{3}){2,}$/, (all) => all.replace(/\./g, '')).replace(/[,\s'’]/g, '')
}

const DISPLAY_MAX = 80

/**
 * The number a display string shows ("62%" → 62, "$4.2M" → 4200000, "-23%" → -23, "1,200" →
 * 1200, "2.4" → 2.4, "1,55 °C" → 1.55, "0.20 m" → 0.2, "1.200.000" → 1200000, "37,4 Milliarden" → 37.4e9), or null. Only reads; the display itself is never rewritten. A display is at most 80 letters
 * (schema.mjs), so only the first 80 are read: the pattern's time grows far faster than the text.
 */
export function parseNumber(display) {
  const text = String(display ?? '').slice(0, DISPLAY_MAX).replace(/[−–]/g, '-')
  const m = NUMBER.exec(text)
  if (!m) return null
  let value = Number(plainDigits(m[2]))
  // ("0.20 m" is a length, "$4.2 m" is money)
  if (m[4]) value *= 1e9
  else if (m[5] && !(m[5] === 'm' && m[3] && !/[$€£¥]/.test(text))) value *= SCALE[m[5].toLowerCase()]
  return m[1] ? -value : value
}

const METHODS = [
  { re: /^(sum|total|add)/i, fn: (v) => v.reduce((a, b) => a + b, 0) },
  { re: /^(difference|minus|subtract)/i, fn: (v) => v.slice(1).reduce((a, b) => a - b, v[0]) },
  { re: /^(percent change|change)/i, fn: (v) => (v[0] ? ((v[1] - v[0]) / v[0]) * 100 : NaN) },
  { re: /^(share|percent|percentage|ratio as a percent)/i, fn: (v) => (v[1] ? (v[0] / v[1]) * 100 : NaN) },
  { re: /^(ratio|divide|quotient)/i, fn: (v) => (v[1] ? v[0] / v[1] : NaN) },
  { re: /^(product|multiply|times)/i, fn: (v) => v.reduce((a, b) => a * b, 1) },
  { re: /^(average|mean)/i, fn: (v) => v.reduce((a, b) => a + b, 0) / v.length },
]
/** The method names a computed fact's `method` may start with (read in code, never trusted). */
export const COMPUTE_METHODS = Object.freeze(['sum', 'difference', 'percent change', 'share', 'ratio', 'product', 'average'])

/** Work a computed fact out from its `from` facts. → { value } or { error }. */
export function computeFact(fact, facts) {
  const from = fact.source?.from || []
  const method = METHODS.find((m) => m.re.test(String(fact.source?.method || '').trim()))
  if (!method) return { error: `The method "${fact.source?.method || ''}" cannot be checked in code; start it with one of: ${COMPUTE_METHODS.join(', ')}.` }
  if (!from.length) return { error: 'A computed fact names the facts it was worked out from.' }
  const values = []
  for (const id of from) {
    const source = facts.get(id)
    if (!source) return { error: `It is worked out from ${id}, which is not on the fact sheet.` }
    if (!Number.isFinite(source.value)) return { error: `It is worked out from ${id}, which has no number.` }
    values.push(source.value)
  }
  const value = method.fn(values)
  return Number.isFinite(value) ? { value } : { error: 'The computation has no answer (a division by zero?).' }
}

/** Half a unit of the last decimal a number is written with: what rounding may hide. */
const roundingOf = (n) => 0.5 * 10 ** -((String(n).split('.')[1] || '').length)

// ─── content ─────────────────────────────────────────────────────────

/** fact id → fact. */
export const factMap = (content) => new Map((content?.facts || []).map((fact) => [fact.id, fact]))

// The planning schema stores a caption as one line. Only its payload can
// refer to a source, never the geometry, colour or SVG that surrounds it.
export function labelFacts(data) {
  if (!Array.isArray(data?.labels)) return []
  return data.labels.flatMap(line => [...String(line).slice(String(line).indexOf('|') + 1).matchAll(/\{([a-zA-Z0-9_-]+)\}/g)].map(m => m[1]))
}

/** Every fact id a section draws. */
export function factsOf(section) {
  const out = []
  const walk = (v) => {
    if (!v || typeof v !== 'object') return
    if (Array.isArray(v)) return v.forEach(walk)
    if (typeof v.fact === 'string' && Object.keys(v).length === 1) out.push(v.fact)
    else Object.values(v).forEach(walk)
  }
  if (section?.kind === 'hero') out.push(...labelFacts(section.data))
  walk(section?.data)
  return out
}

/**
 * Checks content (CONTENT_SCHEMA, each section's data by KIND_DATA_SCHEMAS[kind]) and the fact
 * rules: every FACT_REF names a fact; computed facts recompute in code to their value; parts
 * reconcile with their total; display strings are kept exactly. Content its schema refuses (a text or a list past its
 * limit) is not read further: the fact rules run only on content of a known size, and a kind's own check only on data
 * its schema takes.
 * @returns {{ ok: boolean, errors: Array<{ path: string, message: string }>, unsourced: string[] }}
 *   unsourced: ids of facts with status unsourced and no approval (the person must say yes).
 */
export function checkContent(content) {
  const errors = validate(CONTENT_SCHEMA, content)
  if (!content || typeof content !== 'object' || !Array.isArray(content.facts) || !Array.isArray(content.sections)) {
    return { ok: false, errors: errors.length ? errors : [{ path: '(root)', message: 'is not infographic content' }], unsourced: [] }
  }
  const unsourced = content.facts.filter((fact) => fact && fact.status === 'unsourced' && fact.approved !== true).map((fact) => fact.id)
  if (errors.length) return { ok: false, errors, unsourced }
  const facts = factMap(content)
  const seenFacts = new Set()
  content.facts.forEach((fact, i) => {
    if (!fact || typeof fact !== 'object') return
    if (seenFacts.has(fact.id)) errors.push({ path: `facts[${i}].id`, message: `${fact.id} is on the fact sheet twice` })
    seenFacts.add(fact.id)
    const kind = fact.source?.kind
    if (fact.status === 'sourced' && !['url', 'document', 'slate', 'person'].includes(kind)) errors.push({ path: `facts[${i}].status`, message: 'a sourced fact names a url, document, slate or person' })
    if (fact.status === 'sourced' && !fact.source?.ref && !fact.source?.title) errors.push({ path: `facts[${i}].source`, message: 'a sourced fact says where it is from (ref or title)' })
    if (fact.status === 'computed' || kind === 'computed') {
      if (fact.status !== 'computed' || kind !== 'computed') errors.push({ path: `facts[${i}].status`, message: 'a computed fact has status computed and source kind computed' })
      if (!Number.isFinite(fact.value)) errors.push({ path: `facts[${i}].value`, message: 'a computed fact has its number' })
      else {
        const result = computeFact(fact, facts)
        if (result.error) errors.push({ path: `facts[${i}].source`, message: result.error })
        else if (Math.abs(result.value - fact.value) > roundingOf(fact.value) + 1e-9) {
          errors.push({ path: `facts[${i}].value`, message: `worked out in code (${fact.source.method}): ${Math.round(result.value * 1e6) / 1e6}, not ${fact.value}` })
        }
      }
    }
    // The number drawn must be the number printed.
    if (Number.isFinite(fact.value) && typeof fact.display === 'string') {
      const shown = parseNumber(fact.display)
      if (!showsValue(fact)) errors.push({ path: `facts[${i}].value`, message: `the display "${fact.display}" shows ${shown}, but the value is ${fact.value}` })
    }
  })
  const seenSections = new Set()
  content.sections.forEach((section, i) => {
    if (!section || typeof section !== 'object') return
    if (seenSections.has(section.id)) errors.push({ path: `sections[${i}].id`, message: `${section.id} is used twice` })
    seenSections.add(section.id)
    const schema = KIND_DATA_SCHEMAS[section.kind]
    const refused = schema ? validate(schema, section.data, `sections[${i}].data`) : []
    if (refused.length) return errors.push(...refused)
    for (const id of factsOf(section)) {
      if (!facts.has(id)) errors.push({ path: `sections[${i}].data`, message: `names ${id}, which is not on the fact sheet` })
    }
    const kind = KINDS[section.kind]
    if (kind?.check && section.data && typeof section.data === 'object') {
      try {
        for (const e of kind.check(section.data, { facts })) errors.push({ path: `sections[${i}].data.${e.path}`, message: e.message })
      } catch (error) {
        errors.push({ path: `sections[${i}].data`, message: `could not be checked (${error.message})` })
      }
    }
  })
  return { ok: errors.length === 0, errors, unsourced }
}

/** Whether what a fact prints is its value (or it prints no number, or has no value). */
export function showsValue({ display, value }) {
  const shown = Number.isFinite(value) ? parseNumber(display) : null
  return shown == null || closeEnough(shown, value, display) || otherReading(display, shown, value) !== 1
}

/** "1.234 km" is 1,234 in one language and 1.234 in another, and so is "1,234 t": how many times the number read the value is, where that is why they differ. Else 1. */
function otherReading(display, shown, value) {
  const way = /(?<![\d.,])\d{1,3}([.,])\d{3}(?![.,]?\d)/.exec(String(display))?.[1]
  const times = way === '.' ? 1000 : way === ',' ? 0.001 : 1
  return shown && Math.abs(shown * times - value) <= Math.abs(value) * 1e-9 ? times : 1
}

/** A display's number may be rounded or scaled (12% of a 0.12 share; 4.2M of 4,213,000). */
function closeEnough(shown, value, display) {
  if (Math.abs(shown - value) <= roundingOf(shown) + 1e-9) return true
  // "$4.2M" for 4,213,000: the shown number is the value rounded at the display's precision.
  const digits = (String(display).match(/\d+(?:\.(\d+))?/)?.[1] || '').length
  const scaleOf = /\d\s*(k|K)\b/.test(display) ? 1e3 : /\d\s*(m|M|mn|million)\b/.test(display) ? 1e6 : /\d\s*(b|B|bn|billion)\b/.test(display) ? 1e9 : 1
  if (scaleOf > 1 && Math.abs(shown - value) <= 0.5 * 10 ** -digits * scaleOf + 1e-9) return true
  // A share written as a percentage of a 0..1 value.
  if (/%/.test(display) && Math.abs(shown / 100 - value) <= roundingOf(shown) / 100 + 1e-9) return true
  return false
}

// ─── the record ──────────────────────────────────────────────────────

/** A short stable hash of any JSON value (FNV-1a, base 36): the content hash provenance keeps. */
export function hashOf(value) {
  const text = JSON.stringify(value ?? null)
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return `fnv1a-${(h >>> 0).toString(36)}-${text.length.toString(36)}`
}

/**
 * The slate's provenance record (slate.options.infographic, v2), or null. Inert: nothing draws or lays out a slate
 * from it. A v1 record (a locked page and a live write-back, before native slates) reads as null here: only the
 * migration reads it (readLegacyRecord).
 */
export function readRecord(slate) {
  const record = slate?.options?.[SLATE_KEY]
  return record && record.v === RECORD_VERSION && record.provenance && typeof record.provenance === 'object' ? record : null
}

/** A v1 record, or null (the migration's input). */
export function readLegacyRecord(slate) {
  const record = slate?.options?.[SLATE_KEY]
  return record && record.v === LEGACY_RECORD_VERSION && record.content ? record : null
}

/** The provenance of a slate (v2), or null. */
export const provenanceOf = (slate) => readRecord(slate)?.provenance ?? null

/**
 * A v2 record. look: { styleId, layout, frame, seed?, box?, prefix? }; from: { itemId, version? } for a library copy;
 * builtAt: an ISO time (left out when not given, so a built-in's content hash is the same on every start).
 */
export function provenanceRecord({ content, look, builtAt, from, hero, prompts }) {
  const provenance = { contentHash: hashOf(content), look: { ...look }, content }
  if (builtAt) provenance.builtAt = String(builtAt).slice(0, 40)
  if (from?.itemId) provenance.from = { itemId: String(from.itemId), ...(Number.isInteger(from.version) && from.version >= 1 ? { version: from.version } : {}) }
  if (hero) provenance.hero = hero
  if (Array.isArray(prompts) && prompts.length) provenance.prompts = prompts.slice(0, 8)
  return { v: RECORD_VERSION, provenance }
}

/**
 * Which notes are the infographic's that view (recordView) is of → (options) => boolean. A slate may hold several, and its
 * record is of the one made last: a note of another one, its picture too (whose id says nothing), is never this one's to
 * move, redraw or take out.
 */
export function ownNotes(slate, view) {
  const prefix = view?.prefix
  if (!prefix) return () => true
  const all = (slate?.nodes || []).map((n) => n?.options).filter((o) => o?.id)
  const named = (o) => String(o.id).startsWith(`${prefix}-`)
  const mine = (o) => named(o) || o.id === view.hero?.noteId
  const others = (o) => !mine(o) && INFOGRAPHIC_PREFIX.test(String(o.id))
  // another one's page, also where it was pasted (its notes take new ids)
  const otherPage = (o) => o.sbPart?.slot === 'backdrop' && !named(o)
  if (!all.some(others) && !(all.some(named) && all.some(otherPage))) return () => true
  const page = all.find((o) => o.id === `${prefix}-frame`)
  const kept = view.frame?.box
  const box = page ? boxOfNote(page) : kept ? { x: kept.x, y: kept.y, width: kept.w, height: kept.h } : null
  return (o) => mine(o) || (!others(o) && Boolean(box) && overlapsBox(boxOfNote(o), box))
}

/**
 * Where each section is on the slate now: { [sectionId]: { groupId, box } } from its notes' parts (the bounds of the
 * notes that are still there). A person's moves are the truth. own: ownNotes.
 */
export function sectionsOnSlate(slate, own = () => true) {
  const out = {}
  for (const node of slate?.nodes || []) {
    const o = node?.options || {}
    const section = o.sbPart?.section
    if (!section || section === 'page' || !own(o)) continue
    const { x, y } = notePos(o, 0)
    const w = Number(o.width) || 0
    const h = Number(o.height) || 0
    const have = out[section]
    if (!have) {
      out[section] = { groupId: o.groupId || null, box: { x, y, w, h } }
      continue
    }
    const x2 = Math.max(have.box.x + have.box.w, x + w)
    const y2 = Math.max(have.box.y + have.box.h, y + h)
    have.box.x = Math.min(have.box.x, x)
    have.box.y = Math.min(have.box.y, y)
    have.box.w = x2 - have.box.x
    have.box.h = y2 - have.box.y
    if (!have.groupId && o.groupId) have.groupId = o.groupId
  }
  return out
}

/**
 * What an agent re-lays out from: { content, styleId, layout, seed, frame: { preset, box, noteId }, prefix, sections,
 * hero?, prompts?, from?, builtAt? } from v2 provenance (or a v1 record, for the migration), or null. sections: where
 * each section's notes are on the slate now (sectionsOnSlate).
 */
export function recordView(slate) {
  const record = readRecord(slate)
  if (record) {
    const p = record.provenance
    const look = p.look || {}
    const view = {
      v: RECORD_VERSION, content: readContent(p.content), styleId: look.styleId, layout: look.layout, seed: look.seed ?? 1,
      frame: { preset: look.frame, box: look.box || null, ...(look.prefix && { noteId: `${look.prefix}-frame` }) }, prefix: look.prefix || null,
      sections: {}, contentHash: p.contentHash,
      ...(p.hero && { hero: p.hero }), ...(p.prompts && { prompts: p.prompts }), ...(p.from && { from: p.from }), ...(p.builtAt && { builtAt: p.builtAt }),
    }
    return { ...view, sections: sectionsOnSlate(slate, ownNotes(slate, view)) }
  }
  const legacy = readLegacyRecord(slate)
  if (!legacy) return null
  return {
    v: LEGACY_RECORD_VERSION, content: readContent(legacy.content), styleId: legacy.styleId, layout: legacy.layout, seed: legacy.seed ?? 1,
    frame: { preset: legacy.frame?.preset, box: legacy.frame?.box || null, ...(legacy.frame?.noteId && { noteId: legacy.frame.noteId }) },
    prefix: String(legacy.frame?.noteId || '').replace(/-frame$/, '') || null,
    sections: { ...(legacy.sections || {}), ...sectionsOnSlate(slate) },
    ...(legacy.hero && { hero: legacy.hero }), ...(legacy.prompts && { prompts: legacy.prompts }),
  }
}

/** A view (recordView, perhaps with a new hero or content) as the v2 record a slate stores. */
export function recordFromView(view) {
  const box = view.frame?.box
  return provenanceRecord({
    content: view.content,
    look: { styleId: view.styleId, layout: view.layout, frame: view.frame?.preset, ...(Number.isInteger(view.seed) ? { seed: view.seed } : {}), ...(box ? { box: { x: box.x, y: box.y, w: Math.max(1, box.w), h: Math.max(1, box.h) } } : {}), ...(view.prefix ? { prefix: view.prefix } : {}) },
    builtAt: view.builtAt, from: view.from, hero: view.hero, prompts: view.prompts,
  })
}

/** Checks a record (RECORD_SCHEMA v2 or LEGACY_RECORD_SCHEMA v1, its content, its size). → { ok, errors } */
export function checkRecord(record) {
  const legacy = record?.v === LEGACY_RECORD_VERSION
  const errors = validate(legacy ? LEGACY_RECORD_SCHEMA : RECORD_SCHEMA, record)
  const content = legacy ? record?.content : record?.provenance?.content
  if (content) errors.push(...checkContent(content).errors.map((e) => ({ path: `${legacy ? '' : 'provenance.'}content.${e.path}`, message: e.message })))
  if (JSON.stringify(record ?? null).length > RECORD_MAX_CHARS) errors.push({ path: '(root)', message: `is longer than ${RECORD_MAX_CHARS} characters` })
  return { ok: errors.length === 0, errors }
}

// ─── facts on the notes (cite) ───────────────────────────────────────

/** A fact sheet source as a cite source: an address (url), else words naming a document, slate or person (doc). */
export function citeSource(source) {
  if (!source || source.kind === 'none' || source.kind === 'computed') return null
  const ref = String(source.ref || '').slice(0, 2000)
  const title = String(source.title || '').slice(0, 200)
  if (source.kind === 'url' && /^https?:\/\//.test(ref)) return { kind: 'url', ref, ...(title && { title }) }
  // a slate is named by its title, never its shareId (the author's own, often private, slate)
  if (source.kind === 'slate') return { kind: 'doc', title: title || 'A slate' }
  if (!ref && !title) return null
  return { kind: 'doc', ...(ref && { ref }), ...(title && { title }) }
}

/** A fact of the fact sheet as a cited fact on a note. */
export function citeFact(fact, facts = new Map()) {
  let source = citeSource(fact.source)
  // a computed fact cites what it was worked out from
  if (!source && fact.status === 'computed') {
    const first = (fact.source?.from || []).map((id) => facts.get(id)).find((f) => citeSource(f?.source))
    if (first) source = citeSource(first.source)
  }
  const status = fact.status === 'unsourced' || !source ? 'unsourced' : 'sourced'
  return {
    id: fact.id, text: String(fact.text || fact.display || fact.id).slice(0, 300), display: String(fact.display ?? '').slice(0, 80) || String(fact.value ?? ''),
    ...(Number.isFinite(fact.value) ? { value: fact.value } : {}), status, ...(source ? { source } : {}),
  }
}

/** A note's cite value for fact ids (null when it cites none). */
export function citeFor(ids, content) {
  const facts = factMap(content)
  const list = [...new Set(ids)].map((id) => facts.get(id)).filter(Boolean).slice(0, CITE_MAX_FACTS).map((f) => citeFact(f, facts))
  return list.length ? { facts: list } : null
}

/** Checks a cite value against CITE_SCHEMA. → [{ path, message }] */
export const checkCite = (cite) => validate(CITE_SCHEMA, cite, CITE_KEY)

/** A stored note's cite (engine stores it on options.cite), or null. */
export function citeOfNode(node) {
  const o = node?.options || node || {}
  const cite = o[CITE_KEY] ?? o.sbCite ?? null
  return cite && Array.isArray(cite.facts) ? cite : null
}

/**
 * Every fact a slate's notes cite, gathered: [{ id, text, display, value?, status, source, noteIds }] in the order
 * first met. Where a note carries no cite (an engine before E1 stores none), a slate with provenance falls back to
 * its fact sheet and the note's part (section, slot, index): the note shows that fact when its text shows its display.
 */
export function citesOf(slate) {
  const out = new Map()
  const add = (fact, noteId) => {
    const have = out.get(fact.id)
    if (have) {
      if (noteId && !have.noteIds.includes(noteId)) have.noteIds.push(noteId)
      return
    }
    out.set(fact.id, { ...fact, noteIds: noteId ? [noteId] : [] })
  }
  const nodes = slate?.nodes || []
  let cited = false
  for (const node of nodes) {
    const cite = citeOfNode(node)
    const facts = (cite?.facts || []).filter((fact) => fact?.id && !isPictureFact(fact))
    if (!facts.length) continue
    cited = true
    // a found picture's credit (picture-credit.mjs) is no fact of the slate
    for (const fact of facts) add(fact, node.options?.id)
  }
  if (cited) return [...out.values()]
  const record = recordView(slate)
  if (!record?.content?.facts) return []
  const facts = factMap(record.content)
  // Each fact is looked for only in the sections that show it (its section's data names it), in a note that prints
  // values (never a step badge, a source or citation line, the credit or a chart mark), and only as a whole number
  // (showsDisplay): "6" is never found in "800-61", nor "4" in "2004".
  const sectionsOf = new Map()
  for (const section of record.content.sections || []) {
    for (const id of factsOf(section)) sectionsOf.set(id, [...(sectionsOf.get(id) || []), section.id])
  }
  for (const node of nodes) {
    const o = node?.options || {}
    const text = String(o.text ?? '')
    if (!text || !o.sbPart?.section || !showsFacts(o)) continue
    for (const fact of record.content.facts) {
      if (!fact?.display || !(sectionsOf.get(fact.id) || []).includes(o.sbPart.section)) continue
      if (showsDisplay(text, fact.display)) add(citeFact(fact, facts), o.id)
    }
  }
  // A fact no note shows any more (its number was edited as words) is still listed, with its source and no notes, so
  // no number on the sheet loses its source.
  for (const fact of record.content.facts) if (fact?.id && !out.has(fact.id)) add(citeFact(fact, facts), null)
  return [...out.values()]
}

/** The roles of notes that never print a fact's value (a step's number, a source line, the credit, chart marks). */
const NOT_FACT_ROLES = new Set(['badge', 'source', 'footer', 'chart-mark', 'art', 'hero', 'card', 'frame', 'background', 'backdrop', 'icon', 'divider', 'legend', 'title'])
/** The slots of notes that never print a fact's value, whatever their role. */
const NOT_FACT_SLOTS = new Set(['number', 'badge', 'flag', 'sources', 'cite', 'mark', 'credit', 'backdrop'])
/** Whether a note (its options) is one that prints facts: by its stored role and its part's slot. */
export const showsFacts = (options) => !NOT_FACT_ROLES.has(String(options?.sbRole ?? options?.role ?? '')) && !NOT_FACT_SLOTS.has(String(options?.sbPart?.slot ?? options?.part?.slot ?? ''))

const escapeRegExp = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/**
 * A fact's printed number as a whole in some words: never part of a longer number or word ("6" is not in "800-61",
 * "4" is not in "2004" or "4.5", "2" is not in "v2"). → a global RegExp, or null for an empty display.
 */
export function displayPattern(display) {
  const d = String(display ?? '')
  if (!d.trim()) return null
  return new RegExp(`(?<![\\p{L}\\p{N}]|\\p{N}[.,])${escapeRegExp(d)}(?![\\p{L}\\p{N}]|[.,]\\p{N})`, 'gu')
}
/** Whether words print a fact's display as a whole (displayPattern). */
export const showsDisplay = (text, display) => {
  const re = displayPattern(display)
  return Boolean(re && re.test(String(text ?? '')))
}
/** Words with each whole printing of one display (displayPattern) changed to another; every other character kept. */
export const replaceDisplay = (text, from, to) => {
  const re = displayPattern(from)
  return re ? String(text ?? '').replace(re, () => String(to)) : String(text ?? '')
}

// ─── notes and their binding ─────────────────────────────────────────

/** A compiled note's id: <group>--<slot>-<index>. → { groupId, slot, index } or null. */
export function parseNoteId(id) {
  const m = /^(.+)--([a-z]+)-(\d+)$/.exec(String(id || ''))
  return m ? { groupId: m[1], slot: m[2], index: Number(m[3]) } : null
}

/** The section a group id belongs to in a record, or null. */
export const sectionOfGroup = (record, groupId) => Object.entries(record?.sections || {}).find(([, s]) => s.groupId === groupId)?.[0] ?? null

/**
 * Where a note was placed: { sectionId, slot, index } from its stored part (engine `part`, read back as
 * options.sbPart) or, before the engine stores parts, from its id. null for a free note. layout: a compile's layout
 * map ({ sections: { [id]: { groupId } } }). Read only (Present, a re-layout): nothing writes a note's edit back.
 */
export function bindingOf(record, note) {
  const options = note?.options || note || {}
  const part = options.sbPart
  if (part && typeof part === 'object' && typeof part.section === 'string' && record?.sections?.[part.section]) {
    return { sectionId: part.section, slot: part.slot, index: Number(part.index) || 0, manual: part.manual === true }
  }
  const parsed = parseNoteId(options.id)
  if (!parsed) return null
  const sectionId = sectionOfGroup(record, parsed.groupId)
  return sectionId ? { sectionId, slot: parsed.slot, index: parsed.index, manual: false } : null
}

/**
 * Computed facts worked out again after a fact changed: the new value, and the display with its
 * number replaced at the same precision (the words around it kept as written).
 */
export function recompute(content) {
  const facts = factMap(content)
  for (let pass = 0; pass < 4; pass += 1) {
    let moved = false
    for (const fact of content.facts) {
      if (fact.status !== 'computed') continue
      const result = computeFact(fact, facts)
      if (result.error || Math.abs(result.value - (fact.value ?? NaN)) <= roundingOf(fact.value ?? 0) + 1e-9) continue
      const written = new RegExp(DIGITS).exec(String(fact.display)), plain = written && plainDigits(written[0])
      const comma = Boolean(plain?.includes('.')) && /,\d+$/.test(written[0])
      const digits = (plain?.split('.')[1] || '').length
      // "$11k" is 11 written for 11,000: the new number is written at the same scale.
      const raw = written ? Number(plain) : null
      const parsed = parseNumber(fact.display)
      const scale = raw && parsed ? Math.abs(parsed / raw) * otherReading(fact.display, parsed, fact.value) : 1
      const shown = (Math.abs(result.value) / scale).toFixed(digits).replace('.', comma ? ',' : '.')
      fact.value = result.value
      fact.display = written ? String(fact.display).replace(written[0], shown).replace(/-(?=[$€£¥]?\s*\d)/, result.value < 0 ? '-' : '') : String(result.value)
      if (result.value < 0 && !/-/.test(fact.display)) fact.display = `-${fact.display}`
      moved = true
    }
    if (!moved) break
  }
  return content
}

// ─── the credit ──────────────────────────────────────────────────────

/** Whether a stored note is an infographic's credit ("Made as a slate in Slatebox"). */
export const isCreditNote = (options) => options?.sbPart?.slot === 'credit' || /--credit-\d+$/.test(String(options?.id || '')) || Boolean(options?.text === CREDIT_TEXT && options?.sbPart)

/**
 * A stored slate (or slate row) with its credit linked to `url` (an http(s) address), in the engine's link shape
 * ({ show, type: 'url', data }). Returns a copy; a slate with no credit, or a url that is not http(s), is returned as is.
 */
export function linkCredit(slate, url) {
  if (!/^https?:\/\/\S+$/.test(String(url || ''))) return slate
  return {
    ...slate,
    nodes: (slate?.nodes || []).map((node) => (isCreditNote(node?.options) ? { ...node, options: { ...node.options, link: { show: true, type: 'url', data: url } } } : node)),
  }
}

// ─── where an export crops ───────────────────────────────────────────

export const boxOfNote = (o) => ({ ...notePos(o, 0), width: Number(o.width) || 0, height: Number(o.height) || 0 })
const overlapsBox = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
const union = (boxes) => {
  if (!boxes.length) return null
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y }
}

/**
 * The box an export of a slate crops to (§12: the section groups' bounds, never a record's frame): the notes placed in
 * sections (their parts or groups), with every note a person added that reaches into them; a slate with no sections,
 * every note. → { x, y, width, height } or null for an empty slate.
 */
export function exportBounds(slate) {
  const notes = (slate?.nodes || []).map((n) => n?.options).filter((o) => o && Number(o.width) > 0 && Number(o.height) > 0)
  const placed = notes.filter((o) => o.sbPart?.section || o.groupId)
  const groups = union(placed.map(boxOfNote))
  if (!groups) return union(notes.map(boxOfNote))
  return union([groups, ...notes.filter((o) => !placed.includes(o)).map(boxOfNote).filter((b) => overlapsBox(b, groups))])
}
