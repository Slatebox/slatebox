// The steps of a presentation somebody changed by hand. A person's change is saved in `viewpoints` alone; the art direction and a
// worn style's deck still hold the steps as they were made. So wherever those play, the kept steps are the ones that play: how
// many, in which order, how long and with which words is theirs, and how each looks is the made step's. Pure, no Meteor.
import { HIDDEN_LINES, carried } from './hidden-lines.mjs'
import { liftField } from './presentation-lift.mjs'

/** Whether somebody changed, moved or took out a step of this presentation themselves (true: a library copy says only that, never what was changed). */
export const changedByHand = (row) => { const changed = row?.viewpointsManuallyChanged; return Boolean(changed === true || changed?.updated?.length || changed?.deleted?.length) }

export const stepNotes = (step) => [step?.nodeIds ?? []].flat().filter((id) => id !== null && id !== undefined).map(String)
const wordsOf = (step) => String(step?.narrative ?? '').trim()
const ENDS = ['title', 'cover', 'opening', 'finale']

/**
 * The steps that play for a kept row: `made`, the ones its direction or its worn style makes, or, when somebody changed its
 * steps, those steps with the look of the made step each of them is. there: the ids of the slate's notes, where notes may be
 * gone (they are left out, and a step left with none is too). → the steps; `made` itself when nobody changed any.
 */
export function ownSteps(row, made, there = null) {
  const kept = (Array.isArray(row?.viewpoints) ? row.viewpoints : []).filter((step) => step && typeof step === 'object')
  if (!changedByHand(row) || !kept.length || !made?.length) return made
  const here = (ids) => (there ? ids.filter((id) => there.has(id)) : ids)
  const steps = kept.map((step) => ({ step, ids: here(stepNotes(step)), had: stepNotes(step).length })).filter(({ ids, had }) => ids.length || !had)
  const looks = made.map((step) => ({ step, ids: here(stepNotes(step)) }))
  // One that shows everything (an opening, an overview, an ending) still does when a note was added since.
  const wide = (list) => { const all = new Set(list.flatMap(({ ids }) => ids)).size; return ({ ids }) => all > 1 && new Set(ids).size === all }
  const [allKept, allMade] = [wide(steps), wide(looks)]
  const alike = (a, b) => {
    const [x, y] = [a.step.layout, b.step.layout]
    // (the same step shown another way since: a suggestion kept, another picture. What opens, closes or shows everything is one of its own)
    if (x && y && x !== y) return same(a.ids, b.ids) && !allKept(a) && ![x, y].some((one) => ENDS.includes(one)) ? 2 : 0
    const shares = () => a.ids.some((id) => b.ids.includes(id)) && ((x && x === y) || (wordsOf(a.step) && wordsOf(a.step) === wordsOf(b.step)))
    // (the last: a step that was given another note since)
    const notes = same(a.ids, b.ids) ? 8 : allKept(a) && allMade(b) ? 6 : x && x === y && ENDS.includes(x) ? 4 : shares() ? 1 : 0
    return notes && notes + (x && x === y ? 2 : 0) + (wordsOf(a.step) === wordsOf(b.step) ? 1 : 0)
  }
  // The likest first; of equally like ones, the first kept step with the first made one.
  const pairs = steps.flatMap((a, i) => looks.map((b, j) => [alike(a, b), i, j])).filter(([like]) => like).sort((p, q) => q[0] - p[0] || p[1] - q[1] || p[2] - q[2])
  const look = new Map(), taken = new Set()
  for (const [, i, j] of pairs) if (!look.has(i) && !taken.has(j)) { look.set(i, j); taken.add(j) }
  // (a step shown twice has one look for both)
  for (const [, i, j] of pairs) if (!look.has(i)) look.set(i, j)
  const out = steps.map(({ step, ids, had }, i) => {
    if (!look.has(i)) return had === ids.length ? step : { ...step, nodeIds: ids }
    const { lift: _lift, [HIDDEN_LINES]: marks, ...from } = made[look.get(i)]
    const { narrative: _made, ...others } = marks || {}
    const held = { ...others, ...carried(step, { narrative: 'narrative' })[HIDDEN_LINES] }
    const own = !same(ids, looks[look.get(i)].ids)
    return { ...from, ...(own && { nodeIds: ids }), narrative: step.narrative ?? from.narrative ?? '', duration: step.duration || from.duration, ...liftField(step), ...(Object.keys(held).length && { [HIDDEN_LINES]: held }) }
  })
  return out.length ? out : made
}

// What a step of an art direction looks like without a word or a picture on it.
const BARE = ['layout', 'nodeIds', 'sid', 'roll', 'duration']
const LINES = ['caption', 'narrative', 'detailLine']
const trimmed = (words) => String(words ?? '').trim()
const same = (a, b) => a.length === b.length && a.every((id) => b.includes(id))
/** Each of `made` with the one of `kept` it is, the likest first and each once. like(made, step): how much, 0 for not at all. → Map(index → step) */
function pairedUp(made, kept, like) {
  const pairs = made.flatMap((one, at) => kept.map((step, k) => [like(one, step), at, k])).filter(([much]) => much).sort((p, q) => q[0] - p[0] || p[1] - q[1] || p[2] - q[2])
  const found = new Map(), taken = new Set()
  for (const [, at, k] of pairs) if (!found.has(at) && !taken.has(k)) { found.set(at, kept[k]); taken.add(k) }
  return found
}
/**
 * The art direction as it may leave with a public copy: it still holds the steps as they were made, so of one that somebody took
 * out nothing is left but its place, and one whose words they changed has the new ones. What plays is the same (ownSteps). →
 * the direction; the row's own when nobody changed a step.
 */
export function directionGivenOut(row) {
  const direction = row?.direction, points = Array.isArray(row?.viewpoints) ? row.viewpoints : [], worn = row?.deck?.steps
  // (in a worn style its deck has the same steps, and says more of each)
  const kept = points.map((step, at) => (worn?.length === points.length ? { ...worn[at], ...step } : step)).filter((step) => step && typeof step === 'object')
  if (!changedByHand(row) || !kept.length || !Array.isArray(direction?.steps)) return direction
  // An opening and an ending are no steps of the direction (its title and its closing line), and a closer look is the second
  // half of the step it looks into (its detail).
  const deep = kept.filter((step) => step.deep), free = kept.filter((step) => !step.deep && !ENDS.includes(step.layout))
  // (a step about one note may be shown on another it names, where the first has no room: the words are that one's then)
  const instead = (made, step) => (made.layout === 'focus' && !same(stepNotes(made), stepNotes(step)) && stepNotes(step).length === 1 && Array.isArray(made.alternates) ? made.alternates.find((one) => String(one?.id) === stepNotes(step)[0]) : undefined)
  const now = pairedUp(direction.steps, free, (made, step) => {
    const spare = instead(made, step), notes = spare || same(stepNotes(made), stepNotes(step)), says = wordsOf(step) && (spare ? trimmed(spare.detailLine) === wordsOf(step) : LINES.some((line) => trimmed(made[line]) === wordsOf(step)))
    // (its kicker is nobody's to change: another one is another step)
    const kicker = trimmed(made.kicker), other = kicker && step.kicker !== undefined && trimmed(step.kicker) !== kicker
    return (!notes && !says) || other ? 0 : (notes ? 8 : 0) + (kicker && step.kicker !== undefined ? 4 : 0) + (says ? 2 : 0) + (made.layout === step.layout ? 1 : 0)
  })
  const looks = pairedUp(direction.steps, deep, (made, step) => {
    if (!made.detail || !stepNotes(step).every((id) => stepNotes(made).includes(id))) return 0
    const at = direction.steps.indexOf(made), main = now.get(at)
    return 1 + (trimmed(made.detail.caption) === wordsOf(step) ? 4 : 0) + (main && kept[kept.indexOf(main) + 1] === step ? 2 : 0)
  })
  const steps = direction.steps.map((made, at) => {
    const step = now.get(at), look = looks.get(at)
    // (its small print is on the slate's picture all the while, but where it shows on that step alone)
    const detail = made.detail && (look ? { ...made.detail, ...(trimmed(made.detail.caption) && { caption: look.narrative ?? '' }) } : step && { ...made.detail, caption: '', ...(direction.pushIns === true && { fine: '' }) })
    const spare = step && instead(made, step)
    if (spare) return { ...made, alternates: made.alternates.map((one) => (one === spare && one.detailLine ? { ...one, detailLine: step.narrative ?? '' } : one)) }
    if (step) return { ...made, ...Object.fromEntries(LINES.filter((line) => made[line]).map((line) => [line, step.narrative ?? ''])), ...(detail && { detail }) }
    const bare = Object.fromEntries(BARE.filter((key) => made[key] !== undefined).map((key) => [key, made[key]]))
    // (a quote and a big number are nothing without their words)
    return { ...bare, layout: ['quote', 'bigNumber'].includes(made.layout) ? 'hero' : made.layout, kicker: '', caption: '', ...(detail && { detail }) }
  })
  const says = (words) => trimmed(words) && kept.some((step) => wordsOf(step) === trimmed(words))
  const opens = kept.some((step) => ['title', 'cover', 'opening'].includes(step.layout)) || says(direction.title), ending = kept.find((step) => step.layout === 'finale')
  // (an ending that never showed the line has no kicker for it either)
  const closing = !ending ? (says(direction.closing) ? direction.closing : '') : wordsOf(ending) || trimmed(ending.kicker) ? ending.narrative ?? '' : direction.closing
  const { cover, ...rest } = direction
  return {
    ...rest, steps,
    ...(opens ? cover && { cover } : { title: String(row.name ?? ''), kicker: '', subtitle: '' }),
    ...(direction.closing && closing !== direction.closing && { closing }), ...(!ending && !closing && { closing: '', cta: '' }),
  }
}

/** A presentation as anybody but its author gets it: its steps as they play, without what they were made as or a list of what was changed. */
export const asItPlays = (row) => (changedByHand(row) ? { ...row, viewpointsManuallyChanged: true, ...(row.direction && { direction: directionGivenOut(row) }) } : row)

/**
 * A row whose steps somebody changed before a step had a name, in the terms of today: what they wrote or timed themselves says so
 * on its step (`hand`), so a new style keeps it, and a step they took out is out of the art direction too, so none brings it
 * back. The deck of a style it wears has the steps as they were made too: it gets theirs. → the fields that change ({ viewpoints?, deck?, direction? })
 */
export function keptBefore(row) {
  const points = Array.isArray(row?.viewpoints) ? row.viewpoints : [], written = Array.isArray(row?.viewpointsManuallyChanged?.updated) ? row.viewpointsManuallyChanged.updated : []
  if (!changedByHand(row) || !points.length) return {}
  const viewpoints = points.map((step) => {
    const mine = written.find((one) => same(stepNotes(one), stepNotes(step)) && wordsOf(one) === wordsOf(step))
    return mine && !step.hand ? { ...step, hand: ['words', ...(mine.duration && mine.duration === step.duration ? ['time'] : [])] } : step
  })
  const own = row.deck?.steps?.length ? ownSteps(row, row.deck.steps) : null, marked = viewpoints.filter((step) => step && typeof step === 'object')
  const deck = own && { deck: { ...row.deck, steps: own.map((step, at) => (own.length === marked.length && marked[at].hand ? { ...step, hand: marked[at].hand } : step)) } }
  const steps = row.direction?.steps
  if (!Array.isArray(steps)) return { viewpoints, ...deck }
  const bare = directionGivenOut(row).steps, shown = points.filter((step) => step && typeof step === 'object')
  // (one that says and shows nothing of what is kept; one without a word, as in a style the slate wears, by its notes)
  const out = (ids) => [row.viewpointsManuallyChanged.deleted ?? []].flat().some((step) => same(stepNotes(step), ids)) && !shown.some((step) => same(stepNotes(step), ids))
  const left = steps.filter((made, at) => { const ids = stepNotes(made), says = LINES.map((line) => trimmed(made[line])).filter(Boolean); return says.length ? bare[at].caption !== '' || shown.some((step) => same(stepNotes(step), ids) || (stepNotes(step).some((id) => ids.includes(id)) && (step.layout === made.layout || says.includes(wordsOf(step))))) : !out(ids) })
  return { viewpoints, ...deck, ...(left.length && left.length < steps.length && { direction: { ...row.direction, steps: left } }) }
}
