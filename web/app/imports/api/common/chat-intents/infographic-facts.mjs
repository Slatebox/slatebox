// The facts on an infographic slate, said in Ask Slatebox (conversational parity: the Facts and sources panel's Edit and
// Re-lay out from facts, by words). Two rows, read by the facilitation router (facilitation.mjs adds them to its rows):
//   infographic.fact      "change the 6 to 7 and cite NIST SP 800-61r3", "update the source for the 2025 fact"
//                         -> infographics.facts.update (one ordinary edit: the notes that show the number, and their cite)
//   infographic.relayout  "re-lay out from facts", "tidy the infographic layout"
//                         -> infographics.relayout (always a suggestion people keep or discard on the slate)
// Each pattern is anchored at both ends, so a drawing ask ("draw a timeline of facts", "make an infographic about
// 2025") matches nothing here and goes on to the drawing model. A fact edit is read only on a slate whose notes carry
// facts (ctx.factsHere): "change the 6 to 7" on any other slate stays a drawing edit.
// Pure (no Meteor): facilitation-run.mjs calls startFact / pressFactCard / startRelayout with its ctx
// ({ shareId, call(actionId, input) }). Tests: scripts/chat-intents-infographic-facts.test.mjs.
import { searchFold } from '../search-fold.mjs'

const re = (source) => new RegExp(`^(?:${source})$`, 'i')
const quoted = (value) => String(value ?? '').trim().replace(/^["“'‘]|["”'’]$/g, '').trim()

// a number as a slate prints it: "6", "62%", "$4.2M", "1,200", "207 days" is read as "207" and matched by its digits
const NUM = String.raw`[$€£]?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|percent|bn|million|billion|thousand)|[kKmM]\b)?`
const FACT_WORD = String.raw`(?:fact|number|figure|stat|statistic|value)`
// what may follow a new number: its source ("and cite NIST SP 800-61r3", ", source https://...", "per the IBM report")
const SOURCE_TAIL = String.raw`(?:\s*[,;]?\s*(?:and\s+)?(?:cite|citing|sourced?(?:\s+(?:it\s+)?(?:to|as|from))?|with\s+(?:the\s+)?source|per|according\s+to)\s+(?<source>.+))?`

const CHANGE = [
  re(String.raw`(?:change|update|set|correct|fix|edit)\s+(?:the\s+)?(?:${FACT_WORD}\s+)?(?<from>${NUM})(?:\s+${FACT_WORD})?\s+(?:to|into)\s+(?<to>${NUM})${SOURCE_TAIL}`),
  re(String.raw`replace\s+(?:the\s+)?(?<from>${NUM})(?:\s+${FACT_WORD})?\s+with\s+(?<to>${NUM})${SOURCE_TAIL}`),
  re(String.raw`(?:the\s+)?(?<from>${NUM})(?:\s+${FACT_WORD})?\s+should\s+(?:be|read|say)\s+(?<to>${NUM})${SOURCE_TAIL}`),
]
const SOURCE = [
  re(String.raw`(?:update|change|set|fix|correct|add|confirm|give)\s+(?:a\s+|the\s+)?(?:source|citation|reference)\s+(?:for|of|on|to)\s+(?:the\s+)?(?<from>.+?)(?:\s+${FACT_WORD})?(?:\s+(?:to|as|with)\s+(?<source>.+))?`),
  re(String.raw`cite\s+(?<source>.+?)\s+(?:for|on)\s+(?:the\s+)?(?<from>${NUM})(?:\s+${FACT_WORD})?`),
]
const RELAYOUT = [
  // "re-lay out the infographic (again) (from its facts)", "relayout this infographic"
  re(String.raw`(?:re-?\s?lay\s?-?out|relayout)\s+(?:the\s+|this\s+|my\s+)?infographic(?:\s+again)?(?:\s+(?:from|using)\s+(?:the\s+|its\s+)?facts)?`),
  // "re-lay out from facts", "re-layout the page from the facts"
  re(String.raw`(?:re-?\s?lay\s?-?out|relayout)(?:\s+(?:the|this|my)\s+(?:page|slate))?(?:\s+again)?\s+(?:from|using)\s+(?:the\s+|its\s+)?facts`),
  // "lay out the infographic again", "lay the infographic out again from its facts"
  re(String.raw`lay\s+(?:out\s+)?(?:the\s+|this\s+|my\s+)?infographic(?:\s+out)?\s+again(?:\s+(?:from|using)\s+(?:the\s+|its\s+)?facts)?`),
  re(String.raw`lay\s+(?:the|this|my)\s+(?:page|slate)\s+out\s+again\s+(?:from|using)\s+(?:the\s+|its\s+)?facts`),
  // "tidy the infographic layout", "tidy up the infographic", "clean up the infographic's layout"
  re(String.raw`(?:tidy|clean)(?:\s+up)?\s+(?:the\s+|this\s+|my\s+)?infographic(?:'?s)?(?:\s+layout)?(?:\s+up)?`),
  re(String.raw`(?:redo|fix|refresh|reflow)\s+(?:the\s+|this\s+|my\s+)?infographic(?:'?s)?\s+layout`),
]

/** A fact edit said in words -> { from, to, source } (to and source may be null), or null. */
export function factWords(words) {
  const said = String(words ?? '').trim()
  if (!said) return null
  for (const pattern of CHANGE) {
    const m = said.match(pattern)
    if (m) return { from: m.groups.from.trim(), to: m.groups.to.trim(), source: m.groups.source ? quoted(m.groups.source) : null }
  }
  for (const pattern of SOURCE) {
    const m = said.match(pattern)
    if (!m) continue
    const from = quoted(m.groups.from).replace(/^(?:the|a)\s+/i, '').trim()
    // "add a source for the diagram": only a number or a fact's own words name a fact (the run looks it up)
    if (!from || /^(?:this|it|that|slate|page|diagram|note|notes|board)$/i.test(from)) return null
    return { from, to: null, source: m.groups.source ? quoted(m.groups.source) : null }
  }
  return null
}

/** A re-layout said in words -> {} or null. */
export const relayoutWords = (words) => (RELAYOUT.some((pattern) => pattern.test(String(words ?? '').trim())) ? {} : null)

/** A source as said ("NIST SP 800-61r3", "https://csrc.nist.gov/pubs/sp/800/61/r3/final", "the IBM report (https://...)") -> infographics.facts.update's source. */
export function sourceFrom(said) {
  const words = quoted(said).replace(/^(?:the|a|an)\s+(?=\S)/i, '').trim()
  if (!words) return null
  const url = words.match(/https?:\/\/[^\s)<>"]+/i)
  if (url) {
    const ref = url[0].replace(/[.,;:]+$/, '')
    const title = words.replace(url[0], '').replace(/^[\s(),;:–—-]+|[\s(),;:–—-]+$/g, '').replace(/\s+(?:at|from)$/i, '').trim()
    return { kind: 'url', ref: ref.slice(0, 2000), ...(title && { title: title.slice(0, 200) }) }
  }
  return { kind: 'doc', title: words.slice(0, 200) }
}

export const INFOGRAPHIC_FACT_ROWS = [
  { intent: 'infographic.fact', actionId: 'infographics.facts.update', card: 'fact-change', mcpTool: 'update_slate_fact',
    match: (w, _raw, ctx) => (ctx?.factsHere === false ? null : factWords(w)) },
  { intent: 'infographic.relayout', actionId: 'infographics.relayout', card: 'infographic-relayout', mcpTool: 'relayout_infographic',
    match: (w) => relayoutWords(w) },
]

// ── running them ─────────────────────────────────────────────────────────────────────────────────

const key = (value) => String(value ?? '').toLowerCase().replace(/\s+/g, '')
const digitsOf = (value) => String(value ?? '').replace(/[^\d.]/g, '').replace(/^\.+|\.+$/g, '')
const short = (value, n = 80) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

/** The fact some words name: its number as printed (exactly, then by its digits), else the only one whose words hold them. -> { fact } | { many } | {} */
export function findFact(facts = [], said) {
  const want = String(said ?? '').trim().replace(/^(?:the|a)\s+/i, '')
  if (!want) return {}
  const one = (list) => (list.length === 1 ? { fact: list[0] } : list.length > 1 ? { many: list } : null)
  const exact = one(facts.filter((f) => key(f.display) === key(want)))
  if (exact) return exact
  const digits = digitsOf(want)
  if (digits && /^[$€£]?\d/.test(want)) {
    const byNumber = one(facts.filter((f) => digitsOf(f.display) === digits))
    if (byNumber) return byNumber
    return {}
  }
  return one(facts.filter((f) => searchFold(f.text).includes(searchFold(want)))) || {}
}

/** A source as the card shows it: { title, href? }, or null. */
export function sourceShown(source) {
  if (!source || typeof source !== 'object') return null
  const ref = String(source.ref ?? '').trim()
  const href = /^https?:\/\//i.test(ref) ? ref : null
  let host = ''
  if (href) { try { host = new URL(href).hostname.replace(/^www\./, '') } catch { host = href } }
  const title = String(source.title ?? '').trim() || host || ref
  return title ? { title: title.slice(0, 200), ...(href && { href }) } : null
}

const factShown = (fact) => ({ display: String(fact?.display ?? ''), status: ['sourced', 'unsourced', 'changed'].includes(fact?.status) ? fact.status : 'unsourced', source: sourceShown(fact?.source) })
const pickOf = (fact) => ({ id: String(fact.id), display: String(fact.display ?? ''), text: short(fact.text) })
const draftOf = (to, source) => {
  const s = source ? sourceFrom(source) : null
  return { display: to || '', sourceUrl: s?.kind === 'url' ? s.ref : '', sourceTitle: s?.title || '' }
}
const codeOf = (error) => error?.error || error?.code || null

/** What a new state says about its source, after the number. */
function statusWords(after) {
  if (after.status === 'sourced') return after.source ? ` Source confirmed: ${after.source.title}.` : ' Its source is confirmed.'
  if (after.status === 'changed') return ' Its source is not confirmed yet: add it on the card.'
  return ' It has no source yet: add one on the card.'
}

async function readFacts(ctx) {
  const read = await ctx.call('infographics.facts.get', { shareId: ctx.shareId })
  return { facts: Array.isArray(read?.facts) ? read.facts : [], revision: Number.isInteger(read?.revision) ? read.revision : 0 }
}

/** One fact changed through infographics.facts.update (read again once if the slate moved on), and the card that shows it. */
async function saveFact(ctx, fact, change, revision) {
  const input = { shareId: ctx.shareId, factId: String(fact.id), expectedRevision: revision }
  const display = String(change.display ?? '').trim().slice(0, 80)
  if (display && display !== fact.display) input.display = display
  if (change.source) input.source = change.source
  if (!('display' in input) && !('source' in input)) return { reply: `${fact.display} is already the number on the slate.`, card: null }
  let out
  try {
    out = await ctx.call('infographics.facts.update', input)
  } catch (error) {
    if (codeOf(error) !== 'slate_changed') throw error
    const again = await readFacts(ctx)
    out = await ctx.call('infographics.facts.update', { ...input, expectedRevision: again.revision })
  }
  const before = factShown(fact)
  const after = factShown(out?.fact ?? { ...fact, ...(input.display && { display: input.display }), status: input.source ? 'sourced' : 'changed', source: input.source })
  const what = input.display ? `${before.display} to ${after.display}` : `the source of ${after.display}`
  const said = out?.outcome === 'suggested' ? `Suggested changing ${what}: keep or discard it on the slate.` : `Changed ${what}.`
  return {
    reply: `${said}${statusWords(after)}`,
    card: { kind: 'fact-change', state: 'done', factId: String(fact.id), label: short(fact.text), before, after, outcome: out?.outcome || 'saved' },
  }
}

/** Answer infographic.fact: change the number and/or source, ask for the source, or ask which fact. */
export async function startFact(params, ctx) {
  const p = params || {}
  const { facts, revision } = await readFacts(ctx)
  if (!facts.length) return { reply: 'This slate has no cited facts to change. Facts come with a slate made as an infographic.', card: null }
  const { fact, many } = findFact(facts, p.from)
  if (!fact) {
    const list = (many?.length ? many : facts).slice(0, 40).map(pickOf)
    const reply = many?.length ? `More than one fact shows "${p.from}". Pick the one to change.` : `No fact on this slate shows "${p.from}". Pick the one to change.`
    return { reply, card: { kind: 'fact-change', state: 'pick', facts: list, draft: draftOf(p.to, p.source) } }
  }
  if (!p.to && !p.source) {
    const now = factShown(fact)
    return {
      reply: `Where does ${fact.display} come from? Give its source, then confirm it.`,
      card: { kind: 'fact-change', state: 'ask', factId: String(fact.id), label: short(fact.text), before: now, draft: { display: now.display, sourceUrl: now.source?.href || '', sourceTitle: now.source?.title || '' } },
    }
  }
  return await saveFact(ctx, fact, { display: p.to, source: p.source ? sourceFrom(p.source) : null }, revision)
}

/** A press on a fact-change card: Save (pick or ask), Confirm source (after a change), Cancel. */
export async function pressFactCard(card, press, ctx) {
  const { button, values = {} } = press || {}
  if (button === 'cancel') return { reply: 'Nothing changed.', card: null, closed: true }
  if (button !== 'save' && button !== 'confirm') return { reply: null, card }
  const factId = String(values.factId || card.factId || '')
  if (!factId) return { reply: 'Pick the fact to change first.', card }
  const url = String(values.sourceUrl ?? '').trim()
  const title = String(values.sourceTitle ?? '').trim()
  if (url && !/^https?:\/\/\S+$/i.test(url)) return { reply: 'A source address starts with http:// or https://.', card }
  const source = url ? { kind: 'url', ref: url.slice(0, 2000), ...(title && { title: title.slice(0, 200) }) } : title ? { kind: 'doc', title: title.slice(0, 200) } : null
  if (button === 'confirm' && !source) return { reply: 'Give the source first: its address or its title.', card }
  const { facts, revision } = await readFacts(ctx)
  const fact = facts.find((f) => String(f.id) === factId)
  if (!fact) return { reply: 'That fact is no longer on the slate.', card: null, closed: true }
  const display = button === 'confirm' ? '' : String(values.display ?? '').trim()
  const out = await saveFact(ctx, fact, { display, source }, revision)
  return { ...out, closed: !out.card }
}

/** Answer infographic.relayout: one suggestion, kept or discarded on the slate. */
export async function startRelayout(ctx) {
  const out = await ctx.call('infographics.relayout', { shareId: ctx.shareId })
  const preview = out?.outcome === 'preview'
  return {
    reply: preview ? 'Here is how the page would be laid out again from its facts.' : 'The agent laid the page out again from its facts as a suggestion. Keep or discard it on the slate: nothing changes until you keep it.',
    card: { kind: 'infographic-relayout', outcome: out?.outcome || 'suggested', detail: short(out?.message, 200) },
  }
}
