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
const listKey = (section) => LISTS.find((key) => Array.isArray(section?.data?.[key])) || null
const isFrame = (section) => section.kind === 'title' || section.kind === 'hero' || section.kind === 'footer'
const isData = (section) => DATA_KINDS.includes(section.kind)

/** The most operations any look of the content compiles to. */
export function operationsNeeded(compileVariants, content, base) {
  return Math.max(0, ...compileVariants(content, base).map((v) => (v.operations || []).length))
}

// The steps that make a page smaller, least important first: a minor section, then a callout or a legend; then the
// last item of the longest list (down to three); then the last data section (one always stays); then lists down to two.
function steps(content) {
  const sections = content.sections
  const out = []
  const dataCount = sections.filter(isData).length
  const droppable = (s) => !isFrame(s) && !(isData(s) && dataCount <= 1)
  for (const test of [(s) => s.emphasis === 'minor', (s) => s.kind === 'callout' || s.kind === 'legend'])
    for (let i = sections.length - 1; i >= 0; i -= 1) if (droppable(sections[i]) && test(sections[i])) out.push({ drop: i })
  const lists = sections
    .map((s, i) => ({ i, key: listKey(s), n: listKey(s) ? s.data[listKey(s)].length : 0 }))
    .filter((l) => l.key)
    .sort((a, b) => b.n - a.n || b.i - a.i)
  for (const l of lists) if (l.n > 3) out.push({ trim: l.i, key: l.key })
  for (let i = sections.length - 1; i >= 0; i -= 1) if (isData(sections[i]) && droppable(sections[i])) { out.push({ drop: i }); break }
  for (const l of lists) if (l.n > 2) out.push({ trim: l.i, key: l.key })
  return out
}

function apply(content, step) {
  const s = content.sections[step.drop ?? step.trim]
  if (step.drop !== undefined) return { content: { ...content, sections: content.sections.filter((_, i) => i !== step.drop) }, said: `section ${s.id}` }
  const list = s.data[step.key]
  const label = String(list[list.length - 1]?.label ?? '').slice(0, 40)
  const trimmed = { ...s, data: { ...s.data, [step.key]: list.slice(0, -1) } }
  return { content: { ...content, sections: content.sections.map((x, i) => (i === step.trim ? trimmed : x)) }, said: `${label ? `"${label}"` : 'an item'} from ${s.id}` }
}

/**
 * The content, made small enough that every look compiles to at most `max` operations.
 * compileVariants: the compiler's (compile.mjs, or a test's); base: its options; check: { checkContent, maxSections }.
 * → { content, fixed: [what was left out, in plain words], fits, operations }
 */
export function fitOperations(content, compileVariants, base, { max = PLAN_OPERATIONS, checkContent, maxSections } = {}) {
  let current = content
  let needed = operationsNeeded(compileVariants, current, base)
  const left = []
  while (needed > max) {
    let next = null
    for (const step of steps(current)) {
      const tried = apply(current, step)
      if (contentProblems(tried.content, { checkContent, maxSections }).length) continue
      next = tried
      break
    }
    if (!next) break
    current = next.content
    left.push(next.said)
    needed = operationsNeeded(compileVariants, current, base)
  }
  const fixed = left.length ? [`Left out ${left.join(', ')} so the page fits in ${max} notes.`] : []
  return { content: current, fixed, fits: needed <= max, operations: needed }
}
