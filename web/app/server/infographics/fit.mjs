// The page made to fit one engine plan (G1 run 3, 2026-12-03). A page compiles to one engine operation per note, and
// an engine plan takes at most 50 (slateboxjs/operations LIMITS.operationsPerPlan): the remote-work plan compiled to 88
// operations, so the preview and every landing of it were refused after the run had been paid for. The planner is
// asked for a page that fits (infographic.plan); what it still sends too big is made to fit here, in code, before any
// look is drawn: the least important parts left out, one at a time, until every look compiles to at most `max`
// operations. Nothing is rewritten: an item or a section is left out whole, and every step keeps the content valid
// (contentProblems). Pure.
import { DATA_KINDS } from '../../imports/api/common/infographics/contract.mjs'
import { contentProblems } from './content.mjs'

export const PLAN_OPERATIONS = 50

const LISTS = ['items', 'steps', 'events', 'stages', 'rows']
// The lists whose every entry is a stage of one whole (a process, a cycle, a funnel): cut short only once the rest has given.
const SEQUENCES = new Set(['steps', 'stages'])
const listKey = (section) => LISTS.find((key) => Array.isArray(section?.data?.[key])) || null
const isFrame = (section) => section.kind === 'title' || section.kind === 'hero' || section.kind === 'footer'
const isData = (section) => DATA_KINDS.includes(section.kind)

/** The most operations any look of the content compiles to. */
export function operationsNeeded(compileVariants, content, base) {
  return Math.max(0, ...compileVariants(content, base).map((v) => (v.operations || []).length))
}

// The steps that make a page smaller, least important first: a minor section, then a callout or a legend; then the
// last item of the longest list that is not a sequence (down to three), then the last data section that is not a
// sequence; then the last item of the longest list (down to three); then the last data section (one always stays);
// then lists down to two.
function steps(content, keep = new Map()) {
  const sections = content.sections
  const out = []
  const dataCount = sections.filter(isData).length
  const droppable = (s) => !isFrame(s) && !(isData(s) && dataCount <= 1)
  for (const test of [(s) => s.emphasis === 'minor', (s) => s.kind === 'callout' || s.kind === 'legend'])
    for (let i = sections.length - 1; i >= 0; i -= 1) if (droppable(sections[i]) && test(sections[i])) out.push({ drop: i })
  // a list that holds a count the person asked for (keep: section id → n) is trimmed below it only when nothing else
  // is left to give, and its section is never the one dropped
  const kept = (s) => keep.has(s?.id)
  const lists = sections
    .map((s, i) => ({ i, key: listKey(s), n: listKey(s) ? s.data[listKey(s)].length : 0, floor: keep.get(s.id) || 0 }))
    .filter((l) => l.key)
    .sort((a, b) => b.n - a.n || b.i - a.i)
  // A process or a cycle missing a stage is wrong, not shorter (the water cycle lost its 4th stage, PROD walk
  // 2026-12-07): every other list gives first, then the last data section that is not a sequence goes whole.
  for (const l of lists) if (!SEQUENCES.has(l.key) && l.n > Math.max(3, l.floor)) out.push({ trim: l.i, key: l.key })
  for (let i = sections.length - 1; i >= 0; i -= 1) if (isData(sections[i]) && droppable(sections[i]) && !kept(sections[i]) && !SEQUENCES.has(listKey(sections[i]))) { out.push({ drop: i }); break }
  for (const l of lists) if (l.n > Math.max(3, l.floor)) out.push({ trim: l.i, key: l.key })
  for (let i = sections.length - 1; i >= 0; i -= 1) if (isData(sections[i]) && droppable(sections[i]) && !kept(sections[i])) { out.push({ drop: i }); break }
  for (const l of lists) if (l.n > Math.max(2, l.floor)) out.push({ trim: l.i, key: l.key })
  for (const l of lists) if (l.floor && l.n > 2) out.push({ trim: l.i, key: l.key })
  return out
}

function apply(content, step) {
  const s = content.sections[step.drop ?? step.trim]
  if (step.drop !== undefined) return { content: { ...content, sections: content.sections.filter((_, i) => i !== step.drop) }, left: { section: s } }
  const trimmed = { ...s, data: { ...s.data, [step.key]: s.data[step.key].slice(0, -1) } }
  return { content: { ...content, sections: content.sections.map((x, i) => (i === step.trim ? trimmed : x)) }, left: { from: s.id, key: step.key } }
}

// ---------- what was left out, in plain words (never an id) ----------

// A section with no heading is named by what it shows; an item by what its list holds.
const SECTION_WORDS = Object.freeze({
  stat: 'a set of figures', bar: 'a bar chart', ring: 'a ring chart', segmented: 'a breakdown', process: 'a list of steps',
  timeline: 'a timeline', comparison: 'a comparison', funnel: 'a funnel', callout: 'a side note', legend: 'the legend',
})
const ITEM_WORDS = Object.freeze({ steps: ['step', 'steps'], events: ['event', 'events'], stages: ['stage', 'stages'], rows: ['row', 'rows'], items: ['item', 'items'] })
const clean = (words) => String(words ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
/** A section in the person's words: its heading as written, else what it shows. */
export const sectionWords = (section) => clean(section?.heading) || SECTION_WORDS[section?.kind] || 'a section'

/**
 * What fit left out, in page order: whole sections by their headings, and the items cut from a section that stays as
 * a count ("2 steps from The steps"). → [phrase] ([] when nothing was left out)
 */
export function leftOutList(original, left, kept) {
  const order = new Map((original?.sections || []).map((s, i) => [s.id, i]))
  const keptIds = new Set((kept?.sections || []).map((s) => s.id))
  const phrases = []
  for (const s of left.filter((l) => l.section).map((l) => l.section)) phrases.push({ at: order.get(s.id) ?? 0, words: sectionWords(s) })
  const cut = new Map()
  for (const l of left) if (l.from && keptIds.has(l.from)) cut.set(l.from, { key: l.key, n: (cut.get(l.from)?.n || 0) + 1 })
  for (const [id, { key, n }] of cut) {
    const section = original.sections[order.get(id)]
    const [one, many] = ITEM_WORDS[key] || ITEM_WORDS.items
    phrases.push({ at: order.get(id) ?? 0, words: `${n === 1 ? `one ${one}` : `${n} ${many}`} from ${sectionWords(section)}` })
  }
  return phrases.sort((a, b) => a.at - b.at).map((p) => p.words)
}

/** The line the person reads when fit left something out; '' when nothing was. */
export function leftOutWords(list) {
  if (!list?.length) return ''
  return `Left out: ${list.join(', ')}. Ask for a second page to include ${list.length === 1 ? 'it' : 'them'}.`
}

/**
 * The content, made small enough that every look compiles to at most `max` operations.
 * compileVariants: the compiler's (compile.mjs, or a test's); base: its options; check: { checkContent, maxSections }.
 * → { content, fixed: [what was left out, in plain words], leftOut: [phrase], fits, operations }
 */
export function fitOperations(content, compileVariants, base, { max = PLAN_OPERATIONS, checkContent, maxSections, keep = new Map() } = {}) {
  let current = content
  let needed = operationsNeeded(compileVariants, current, base)
  const left = []
  while (needed > max) {
    let next = null
    for (const step of steps(current, keep)) {
      const tried = apply(current, step)
      if (contentProblems(tried.content, { checkContent, maxSections }).length) continue
      next = tried
      break
    }
    if (!next) break
    current = next.content
    left.push(next.left)
    needed = operationsNeeded(compileVariants, current, base)
  }
  const leftOut = leftOutList(content, left, current)
  const fixed = leftOut.length ? [`${leftOutWords(leftOut)} The page holds ${max} notes.`] : []
  return { content: current, fixed, leftOut, fits: needed <= max, operations: needed }
}
