// The fact sheet (docs/infographics-contract.md §2.1): the agent reads the sources and records every claim the
// infographic may print, each with the one source that says it (record_facts, surface infographic). Its answer is
// checked here, never trusted:
//   - a fact cites a source by its id (s1, s2 ...), never a free address, so no source can be made up;
//   - a number's quote must be in that source, word for word, and the printed number must be in the quote; a number
//     that is not there is unsourced (the person decides), whatever the agent said;
//   - a computed number is worked out again in code from the facts it names; a wrong one is an error, and the fact
//     is dropped (never printed);
//   - nothing the agent sends marks a fact approved: only the person does (create's approve list, the card's Use it).
// Pure: no Meteor, no model. pipeline.mjs sends the request; the tests read this file directly.
import { withOwnFacts } from '../own-facts.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'
import { CONFIG_DEFAULTS } from '../../imports/api/common/infographics/contract.mjs'
import { claimWords, holdsHalf, namesIn, productsIn } from './compare.mjs'
import { sharedParts } from './wire.mjs'

export const FACT_LIMITS = Object.freeze({
  sources: 8,
  sourceChars: 12000,
  totalChars: 48000,
  briefChars: 4000,
  quoteChars: 400,
  gaps: 3,
})
/** How a computed fact is worked out (source.method starts with one of these words). */
// change: the percent change from the first fact to the second ("percent change from f1 to f2").
export const METHODS = Object.freeze(['sum', 'difference', 'share', 'ratio', 'average', 'product', 'change'])
const METHOD_WORDS = Object.freeze({ sum: 'sum of', difference: 'difference of', share: 'share of', ratio: 'ratio of', average: 'average of', product: 'product of', change: 'percent change from' })
const ID = /^[A-Za-z0-9_-]{1,64}$/

export const FACTS_TOOL = Object.freeze({
  name: 'record_facts',
  parameters: {
    type: 'object',
    properties: {
      facts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'f1, f2 ...' },
            text: { type: 'string', description: 'The claim in one short plain sentence.' },
            value: { type: 'number', description: 'The number as a plain number, when the fact is one.' },
            unit: { type: 'string', description: '%, $, people, days ...' },
            display: { type: 'string', description: 'Exactly what is printed: 62%, $4.2M, 1 in 4.' },
            source: { type: 'string', description: 'The id of the source that says it, or computed, or none.' },
            quote: { type: 'string', description: 'The exact words of that source that hold the number, or that say what it says about a named product.' },
            from: { type: 'array', items: { type: 'string' }, description: 'computed: the fact ids it is worked out from.' },
            method: { type: 'string', enum: [...METHODS], description: 'computed: how.' },
          },
          required: ['id', 'text', 'display', 'source'],
        },
      },
      gaps: { type: 'array', items: { type: 'string' }, description: 'Up to three things asked about that no source answers.' },
    },
    required: ['facts'],
  },
})
const FACT = FACTS_TOOL.parameters.properties.facts.items
// What checkFacts needs of a fact by where it comes from: without these it is dropped or printed as unsourced.
export const FACT_NEEDS = Object.freeze({ source: ['quote'], computed: ['value', 'from', 'method'], none: [] })

/**
 * The fact sheet's schema with one form per kind of fact (wire.mjs says why): from a source given (by its id, with the
 * quote that says it), computed (its value, the facts it is worked out from and how), or in no source. FACTS_TOOL's own
 * parameters are the flat form of it.
 */
export function factsSchema(sourceIds = []) {
  const { source: _source, quote, from, method, ...rest } = FACT.properties
  // the prompt says what each of these is (infographic.facts), so the forms do not say it three times over
  const every = Object.fromEntries(Object.entries(rest).map(([key, { type }]) => [key, { type }]))
  const form = (source, own, needs) => ({
    type: 'object',
    properties: { ...every, source: { type: 'string', enum: source }, ...own },
    required: [...FACT.required, ...needs],
    additionalProperties: false,
  })
  const forms = [
    ...(sourceIds.length ? [form([...sourceIds], { quote }, FACT_NEEDS.source)] : []),
    form(['computed'], { from: { ...from, description: 'The fact ids it is worked out from; exactly 2 for difference, share, ratio and change.' }, method }, FACT_NEEDS.computed),
    form(['none'], {}, FACT_NEEDS.none),
  ]
  const { facts, gaps } = FACTS_TOOL.parameters.properties
  return sharedParts({ type: 'object', properties: { facts: { ...facts, items: { anyOf: forms } }, gaps }, required: ['facts'], additionalProperties: false })
}
export const factsTool = () => withOwnFacts({ ...FACTS_TOOL, description: promptText('tool.record_facts') }, { short: true })

// Asked with a topic and nothing to read, the agent held back every number it knew two times in three ("no source provides it"),
// and the page had none. The system prompt allows them; here it is said again where it counts.
export const TOPIC_ONLY = 'They gave no page or document, only these words. When the words name a public topic and do not ask for a page without numbers, record five to nine well-known numbers about it from what you know, each with source none and no quote, and say in its text what it counts and for which year or place: each is printed with a mark that it has no source yet, and the person decides. Write each number as the language they asked in writes it: in Spanish 2250 millones, never 2.25 billion. Never a number about their own team, work or company or about a named product: of those record only what they wrote.'

/**
 * The one request for the fact sheet. sources: [{ id, kind, ref?, title, text }] (sources.mjs); brief: the person's
 * words. → a req() payload (feature set by the caller).
 */
export function factsRequest({ brief, sources, maxFacts, maxTokens = CONFIG_DEFAULTS.factsMaxTokens }) {
  const schema = withOwnFacts({ parameters: factsSchema(sources.map((s) => s.id)) }, { short: true }).parameters
  const shown = sources.map((s) => ({ id: s.id, kind: s.kind, title: s.title, text: s.text }))
  const tool = factsTool(), onlyTopic = sources.length > 0 && sources.every(({ kind }) => kind === 'person')
  return {
    system: promptText('infographic.facts', { maxFacts }),
    prompts: [{ role: 'user', content: [{ type: 'text', text: promptText('infographic.sources', { brief: JSON.stringify(String(brief || '').slice(0, FACT_LIMITS.briefChars)), sources: JSON.stringify(shown).replace(/```/g, '``​`') }) }, ...(onlyTopic ? [{ type: 'text', text: TOPIC_ONLY }] : [])] }],
    functions: [{ ...tool, parameters: schema }],
    function_call: { name: FACTS_TOOL.name },
    // Reasoning routes can accept structured data even when they cannot
    // combine a forced function with reasoning. Other routes keep the tool.
    responseFormat: { type: 'json_schema', json_schema: { name: FACTS_TOOL.name, schema } },
    flatSchema: tool.parameters,
    allowPlainText: true,
    // the answer's cap (config.factsMaxTokens), on every route: cost.mjs prices the run from it
    maxTokens,
    capAnswer: true,
  }
}

// ---------- reading what the agent sent ----------

/** Words compared loosely: case, runs of spaces, curly quotes and dashes, thousands separators kept. */
export const loose = (text) => String(text ?? '')
  .normalize('NFKC')
  .toLowerCase()
  .replace(/[‘’‚‛]/g, "'")
  .replace(/[“”„‟]/g, '"')
  .replace(/[‐-―−]/g, '-')
  .replace(/ /g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

/** The numbers printed in a display string, as written ("$4.2M" → ["4.2"], "1 in 4" → ["1", "4"]). */
export const numbersIn = (display) => (String(display ?? '').match(/\d[\d,]*(?:\.\d+)?/g) || [])

const stripCommas = (text) => text.replace(/(\d),(?=\d{3}\b)/g, '$1')

const NUMBER_WORDS = Object.freeze({ zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, dozen: 12 })
const WORD_RE = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join('|')})\\b`, 'g')

/** The numbers a text names, as digits or as the words zero to twenty ("five steps", "top 3"). */
export function numbersNamed(text) {
  const t = stripCommas(loose(text))
  const out = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number)
  for (const m of t.matchAll(WORD_RE)) out.push(NUMBER_WORDS[m[1]])
  return out.filter((n) => Number.isFinite(n))
}

/**
 * Whether a fact's number is the person's own, written in their brief ("in five steps", "the top 3"): every number
 * it prints, or its value when it prints only words, is one the brief names. Such a number is sourced from the
 * person (kind person), never an unsourced claim they must approve (PROD 2026-12-03: "five steps" asked for an OK).
 */
export function fromBrief(fact, brief) {
  if (!brief) return false
  const named = new Set(numbersNamed(brief))
  if (!named.size) return false
  const printed = numbersNamed(fact.display)
  const wanted = printed.length ? printed : (typeof fact.value === 'number' ? [fact.value] : [])
  return wanted.length > 0 && wanted.every((n) => named.has(n))
}

/** Whether every number printed in `display` is in `quote`, and `quote` is in `text`: the fact is where it says. */
export function quoteHolds({ display, quote, text }) {
  const q = loose(quote)
  if (!q || q.length < 2) return false
  const body = loose(text)
  if (!body.includes(q) && !stripCommas(body).includes(stripCommas(q))) return false
  const numbers = numbersIn(display)
  const inQuote = stripCommas(q)
  return numbers.every((n) => {
    const plain = stripCommas(n)
    // a whole number is found as a whole number ("62" is not found in "1620")
    return new RegExp(`(^|[^\\d.])${plain.replace('.', '\\.')}(?![\\d]|\\.\\d)`).test(inQuote)
  })
}

const decimals = (n) => {
  const text = String(n)
  if (/e/i.test(text)) return 6
  const dot = text.indexOf('.')
  return dot < 0 ? 0 : text.length - dot - 1
}

/** A computed value from its inputs, or null when the method cannot take them. */
export function compute(method, values) {
  if (!values.length || values.some((v) => typeof v !== 'number' || !Number.isFinite(v))) return null
  switch (method) {
    case 'sum': return values.reduce((a, b) => a + b, 0)
    case 'product': return values.reduce((a, b) => a * b, 1)
    case 'average': return values.reduce((a, b) => a + b, 0) / values.length
    case 'difference': return values.length === 2 ? values[0] - values[1] : null
    case 'share': return values.length === 2 && values[1] !== 0 ? (values[0] / values[1]) * 100 : null
    case 'ratio': return values.length === 2 && values[1] !== 0 ? values[0] / values[1] : null
    case 'change': return values.length === 2 && values[0] !== 0 ? ((values[1] - values[0]) / values[0]) * 100 : null
    default: return null
  }
}

/** Whether a stated value is the computed one, to the precision it is written in (or within half a percent). */
export function sameNumber(stated, computed) {
  if (typeof stated !== 'number' || typeof computed !== 'number') return false
  const step = 0.5 * 10 ** -decimals(stated)
  const diff = Math.abs(stated - computed)
  return diff <= step + 1e-9 || (computed !== 0 && diff / Math.abs(computed) <= 0.005)
}

/** The method words a computed fact's source carries ("sum of f2, f3 and f4"), and back. */
export const methodText = (method, from) => (method === 'change' && from.length === 2
  ? `${METHOD_WORDS.change} ${from[0]} to ${from[1]}`
  : `${METHOD_WORDS[method]} ${from.length > 1 ? `${from.slice(0, -1).join(', ')} and ${from.at(-1)}` : from[0]}`)
export function parseMethod(text) {
  const t = String(text || '').trim()
  if (/^percent change from\b/.test(t)) return 'change'
  const match = /^(sum|difference|share|ratio|average|product) of\b/.exec(t)
  return match ? match[1] : null
}

const clean = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max) : '')
const hasNumber = (fact) => typeof fact.value === 'number' || /\d/.test(fact.display)

/**
 * Whether a word fact that names Slatebox or a product it is compared with is where it says: its quote is in the source
 * word for word, each product it names is named by the quote or by the source itself (a slatebox.com compare page is
 * about its product), and the quote holds at least half of what the fact says about them. A fact that names no such
 * product is not read here. infographic content prints a sentence about a product only when such a fact backs it
 * (content.mjs claimBacked), so this is what keeps those sentences to what a source says.
 */
export function productClaimHolds(fact, quote, source) {
  const products = productsIn()
  const named = namesIn(products, fact?.text)
  if (!named.length) return true
  const q = loose(quote)
  if (q.length < 2 || !loose(source?.text).includes(q)) return false
  const about = `${quote} ${source?.title ?? ''} ${source?.ref ?? ''}`
  const page = String(source?.ref ?? '').toLowerCase()
  if (!named.every((p) => namesIn([p], about).length || (p.slug && page.includes(`slatebox.com/compare/${p.slug}`)))) return false
  return holdsHalf(claimWords(products, fact.text), quote)
}

/**
 * The agent's record_facts answer, checked against the sources. → {
 *   facts:    FACT_SCHEMA rows (status sourced, computed or unsourced; never approved),
 *   checks:   { [factId]: why it is unsourced, in plain words },
 *   dropped:  [{ id, why }] facts that cannot be printed at all (a wrong computation, no words),
 *   problems: the same as strings, for one retry,
 *   gaps:     what no source answers,
 * }
 */
export function checkFacts(raw, sources, { maxFacts = 40, brief = '' } = {}) {
  const byId = new Map(sources.map((s) => [s.id, s]))
  const rows = Array.isArray(raw?.facts) ? raw.facts : []
  const facts = []
  const checks = {}
  const dropped = []
  const seen = new Set()
  const pending = []
  for (const item of rows.slice(0, maxFacts * 2)) {
    if (!item || typeof item !== 'object') continue
    const id = clean(item.id, 64)
    if (!ID.test(id) || seen.has(id)) { dropped.push({ id: id || '(no id)', why: 'Its id is missing or used twice.' }); continue }
    const text = clean(item.text, 300)
    const display = clean(item.display, 40)
    if (!text || !display) { dropped.push({ id, why: 'It has no words or nothing to print.' }); continue }
    seen.add(id)
    const fact = { id, text, display }
    if (typeof item.value === 'number' && Number.isFinite(item.value)) fact.value = item.value
    const unit = clean(item.unit, 24)
    if (unit) fact.unit = unit
    const cited = clean(item.source, 64)
    if (cited === 'computed') {
      pending.push({ fact, from: Array.isArray(item.from) ? item.from.map((f) => clean(f, 64)).filter((f) => ID.test(f)).slice(0, 12) : [], method: METHODS.includes(item.method) ? item.method : null })
      facts.push(fact)
      continue
    }
    const source = byId.get(cited)
    if (!source && fromBrief(fact, brief)) {
      // a number the person wrote in their own brief is theirs: sourced from them, never an OK to ask for
      fact.source = { kind: 'person', title: 'Your request' }
      fact.status = 'sourced'
    } else if (!source) {
      fact.source = { kind: 'none' }
      fact.status = 'unsourced'
      checks[id] = cited && cited !== 'none' ? 'It names a source that was not given.' : 'No source given says it.'
    } else {
      fact.source = { kind: source.kind, ...(source.ref && { ref: source.ref.slice(0, 2000) }), title: source.title.slice(0, 200) }
      if (hasNumber(fact) && !quoteHolds({ display, quote: clean(item.quote, FACT_LIMITS.quoteChars), text: source.text })) {
        if (fromBrief(fact, brief)) { fact.source = { kind: 'person', title: 'Your request' }; fact.status = 'sourced'; facts.push(fact); continue }
        fact.source = { kind: 'none', title: `Not found in ${source.title}`.slice(0, 200) }
        fact.status = 'unsourced'
        checks[id] = `The number was not found in ${source.title}.`
      } else if (!hasNumber(fact) && !productClaimHolds(fact, clean(item.quote, FACT_LIMITS.quoteChars), source)) {
        // a sentence about a named product is only as good as the source words it copies (TEST v2.10.11: "Excalidraw and
        // tldraw grant complete self-hosting freedom" was recorded against the person's own brief, which says no such thing)
        dropped.push({ id, why: `What it says about ${namesIn(productsIn(), text).map((p) => p.label).join(' and ')} is not in ${source.title}: copy the source's exact words into quote, or leave it out.` })
        continue
      } else fact.status = 'sourced'
    }
    facts.push(fact)
  }
  // computed facts, once every fact is known: worked out again in code
  const known = new Map(facts.map((f) => [f.id, f]))
  const wrong = new Set()
  for (const { fact, from, method } of pending) {
    const inputs = from.map((f) => known.get(f))
    let why = null
    if (!method) why = 'It is computed but does not say how.'
    else if (!from.length || inputs.some((f) => !f || f === fact || typeof f.value !== 'number')) why = 'It is computed from facts that are not on the sheet or have no number.'
    else if (typeof fact.value !== 'number') why = 'It is computed but gives no value.'
    else {
      const result = compute(method, inputs.map((f) => f.value))
      if (result === null) why = `${method} cannot be worked out from ${from.join(', ')}.`
      else if (!sameNumber(fact.value, result)) why = `${methodText(method, from)} is ${+result.toFixed(4)}, not ${fact.value}.`
    }
    if (why) { wrong.add(fact.id); dropped.push({ id: fact.id, why }); continue }
    fact.source = { kind: 'computed', from, method: methodText(method, from) }
    // worked out from an unsourced number, it is no better than that number
    if (inputs.some((f) => f.status === 'unsourced')) {
      fact.status = 'unsourced'
      checks[fact.id] = 'It is worked out from a number no source gives.'
    } else fact.status = 'computed'
  }
  const kept = facts.filter((f) => !wrong.has(f.id) && f.status).slice(0, maxFacts)
  const gaps = (Array.isArray(raw?.gaps) ? raw.gaps : []).map((g) => clean(g, 200)).filter(Boolean).slice(0, FACT_LIMITS.gaps)
  return { facts: kept, checks, dropped, problems: dropped.map((d) => `${d.id}: ${d.why}`), gaps }
}

/** The ids of facts the person must say yes to before they are printed: unsourced and not approved. */
export const needsApproval = (facts) => facts.filter((f) => f.status === 'unsourced' && f.approved !== true).map((f) => f.id)

/** Whether the caller speaks as the person (not an agent, an MCP client or exec acting for them). */
export const speaksForPerson = (principal) => principal?.kind === 'person' || principal?.kind === 'guest'

/**
 * Facts an agent typed itself (content, not a fact sheet the server made from sources it read): no approval rides
 * in with them, and a source the server never read is no source, so every number waits for the person's yes.
 */
export function agentFacts(facts = []) {
  return facts.map((f) => {
    const { approved: _ignored, ...rest } = f || {}
    if (rest.status === 'unsourced') return rest
    return { ...rest, status: 'unsourced' }
  })
}

/** Approvals stripped: only the approve list of a call the person makes (or Keeps) sets them. */
export const withoutApprovals = (facts = []) => facts.map((f) => {
  const { approved: _ignored, ...rest } = f || {}
  return rest
})

/** The facts with the person's yes (approve: ids) on the unsourced ones. Only a person's list sets approved. */
export function withApprovals(facts, approve = []) {
  const yes = new Set(approve)
  return facts.map((f) => (f.status === 'unsourced' && yes.has(f.id) ? { ...f, approved: true } : f))
}
