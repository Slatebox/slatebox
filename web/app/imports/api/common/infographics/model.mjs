// Infographics model (owner AppA, A1): checks content against schema.mjs, reads and writes the
// slate's `infographic` record, and applies the fact rules. See docs/infographics-contract.md §2.
//
// The fact rules: every number drawn is a fact on the fact sheet (sections hold { fact } refs);
// a computed fact is worked out again here, in code, from the facts it names, and a mismatch is an
// error; parts reconcile with their total (the kinds' checks); a fact with no source is kept only
// once the person says yes (approved), and is flagged until then. Display strings are printed
// exactly as written: nothing here reformats a person's or a source's words.
import { RECORD_MAX_CHARS, RECORD_VERSION } from './contract.mjs'
import { CONTENT_SCHEMA, KIND_DATA_SCHEMAS, RECORD_SCHEMA } from './schema.mjs'
import { KINDS } from './components/index.mjs'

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

// ─── numbers and computed facts ──────────────────────────────────────

const SCALE = { k: 1e3, K: 1e3, m: 1e6, M: 1e6, b: 1e9, B: 1e9, bn: 1e9, mn: 1e6, million: 1e6, billion: 1e9, thousand: 1e3 }

/**
 * The number a display string shows ("62%" → 62, "$4.2M" → 4200000, "-23%" → -23, "1,200" →
 * 1200, "2.4" → 2.4), or null. Only reads; the display itself is never rewritten.
 */
export function parseNumber(display) {
  const text = String(display ?? '').replace(/[−–]/g, '-')
  const m = /(-)?\s*[$€£¥]?\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)\s*(bn|mn|million|billion|thousand|[kKmMbB])?\b/.exec(text)
  if (!m) return null
  let value = Number(m[2].replace(/,/g, ''))
  if (m[3]) value *= SCALE[m[3]] ?? 1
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

/** Every fact id a section draws. */
export function factsOf(section) {
  const out = []
  const walk = (v) => {
    if (!v || typeof v !== 'object') return
    if (Array.isArray(v)) return v.forEach(walk)
    if (typeof v.fact === 'string' && Object.keys(v).length === 1) out.push(v.fact)
    else Object.values(v).forEach(walk)
  }
  walk(section?.data)
  return out
}

/**
 * Checks content (CONTENT_SCHEMA, each section's data by KIND_DATA_SCHEMAS[kind]) and the fact
 * rules: every FACT_REF names a fact; computed facts recompute in code to their value; parts
 * reconcile with their total; display strings are kept exactly.
 * @returns {{ ok: boolean, errors: Array<{ path: string, message: string }>, unsourced: string[] }}
 *   unsourced: ids of facts with status unsourced and no approval (the person must say yes).
 */
export function checkContent(content) {
  const errors = validate(CONTENT_SCHEMA, content)
  if (!content || typeof content !== 'object' || !Array.isArray(content.facts) || !Array.isArray(content.sections)) {
    return { ok: false, errors: errors.length ? errors : [{ path: '(root)', message: 'is not infographic content' }], unsourced: [] }
  }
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
      if (shown != null && !closeEnough(shown, fact.value, fact.display)) errors.push({ path: `facts[${i}].value`, message: `the display "${fact.display}" shows ${shown}, but the value is ${fact.value}` })
    }
  })
  const seenSections = new Set()
  content.sections.forEach((section, i) => {
    if (!section || typeof section !== 'object') return
    if (seenSections.has(section.id)) errors.push({ path: `sections[${i}].id`, message: `${section.id} is used twice` })
    seenSections.add(section.id)
    const schema = KIND_DATA_SCHEMAS[section.kind]
    if (schema) errors.push(...validate(schema, section.data, `sections[${i}].data`))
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
  const unsourced = content.facts.filter((fact) => fact && fact.status === 'unsourced' && fact.approved !== true).map((fact) => fact.id)
  return { ok: errors.length === 0, errors, unsourced }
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

/** The slate's record, or null (slate.options.infographic, version RECORD_VERSION). */
export function readRecord(slate) {
  const record = slate?.options?.infographic
  return record && record.v === RECORD_VERSION ? record : null
}

/** Checks a record (RECORD_SCHEMA, its content, its size). → { ok, errors } */
export function checkRecord(record) {
  const errors = validate(RECORD_SCHEMA, record)
  if (record?.content) errors.push(...checkContent(record.content).errors.map((e) => ({ path: `content.${e.path}`, message: e.message })))
  if (JSON.stringify(record ?? null).length > RECORD_MAX_CHARS) errors.push({ path: '(root)', message: `is longer than ${RECORD_MAX_CHARS} characters` })
  return { ok: errors.length === 0, errors }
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
 * Where a note is bound: { sectionId, slot, index } from its stored part (engine `part`, read back
 * as options.sbPart) or, before the engine stores parts, from its id. null for a free note.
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

const sectionById = (content, id) => (content.sections || []).find((s) => s.id === id)

/**
 * Write-back: a person edited a note's text. → { content, sectionId, factId?, confirm? } with the
 * section's data (or a fact's display and value) changed, or null when the note is not bound (a
 * free note) or its slot holds no words of the content.
 *
 * A number typed into a bound value becomes the fact's new display, exactly as typed; its value is
 * read from it. When the number changed, the fact keeps its source only if the person says so
 * (`keepSource: true`); otherwise its status falls to unsourced (flagged until approved) and the
 * result carries `confirm: { factId, source }` for the "keep the source?" question. Computed facts
 * worked out from it are worked out again.
 */
export function writeBack(record, note, newText, { keepSource = false } = {}) {
  if (!record?.content) return null
  const binding = bindingOf(record, note)
  if (!binding) return null
  const content = structuredClone(record.content)
  const text = String(newText ?? '')
  if (binding.slot === 'heading') {
    const section = sectionById(content, binding.sectionId)
    if (!section) return null
    section.heading = text
    return { content, sectionId: binding.sectionId }
  }
  const section = sectionById(content, binding.sectionId)
  const kindId = section?.kind ?? (binding.sectionId === 'title' ? 'title' : binding.sectionId === 'footer' ? 'footer' : null)
  const kind = KINDS[kindId]
  if (!kind) return null
  const data = section?.data ?? (kindId === 'title' ? { title: content.title, subtitle: content.subtitle, kicker: content.kicker } : {})
  const bound = kind.bindings(data, content.facts || [])[`${binding.slot}-${binding.index}`]
  if (!bound) return null
  if (bound.content) {
    content[bound.content] = text
    if (section?.data) section.data[bound.content] = text
    return { content, sectionId: binding.sectionId }
  }
  if (bound.fact) {
    const fact = content.facts.find((f) => f.id === bound.fact)
    if (!fact) return null
    const before = fact.value
    const value = parseNumber(text)
    fact.display = text
    const changed = Number.isFinite(before) ? value == null || Math.abs(value - before) > 1e-9 : value != null
    if (value != null) fact.value = value
    else delete fact.value
    let confirm = null
    // A new number keeps its source only when the person says the source still holds.
    if (changed && fact.status !== 'unsourced' && !keepSource) {
      confirm = { factId: fact.id, source: fact.source }
      fact.status = 'unsourced'
      fact.source = { kind: 'none' }
      delete fact.approved
    }
    if (changed) recompute(content)
    return { content, sectionId: binding.sectionId, factId: fact.id, ...(confirm ? { confirm } : {}) }
  }
  if (!section) return null
  const next = kind.writeBack(section.data, { slot: binding.slot, index: binding.index }, text, content.facts || [])
  if (!next) return null
  section.data = next
  return { content, sectionId: binding.sectionId }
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
      const written = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/.exec(String(fact.display))
      const digits = (written?.[0].split('.')[1] || '').length
      // "$11k" is 11 written for 11,000: the new number is written at the same scale.
      const raw = written ? Number(written[0].replace(/,/g, '')) : null
      const parsed = parseNumber(fact.display)
      const scale = raw && parsed ? Math.abs(parsed / raw) : 1
      const shown = (Math.abs(result.value) / scale).toFixed(digits)
      fact.value = result.value
      fact.display = written ? String(fact.display).replace(written[0], shown).replace(/-(?=[$€£¥]?\s*\d)/, result.value < 0 ? '-' : '') : String(result.value)
      if (result.value < 0 && !/-/.test(fact.display)) fact.display = `-${fact.display}`
      moved = true
    }
    if (!moved) break
  }
  return content
}
