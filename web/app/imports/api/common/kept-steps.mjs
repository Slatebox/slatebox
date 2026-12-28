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
  const same = (a, b) => a.length === b.length && a.every((id) => b.includes(id))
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
/**
 * The art direction as it may leave with a public copy: it still holds the steps as they were made, so of one that somebody took
 * out nothing is left but its place, and one whose words they changed has the new ones. What plays is the same (ownSteps). →
 * the direction; the row's own when nobody changed a step.
 */
export function directionGivenOut(row) {
  const direction = row?.direction, kept = (Array.isArray(row?.viewpoints) ? row.viewpoints : []).filter((step) => step && typeof step === 'object')
  if (!changedByHand(row) || !kept.length || !Array.isArray(direction?.steps)) return direction
  const says = (words) => kept.some((step) => wordsOf(step) === String(words ?? '').trim())
  // (an opening and an ending are no steps of the direction: its title and its closing line)
  const free = kept.filter((step) => !ENDS.includes(step.layout)), now = new Map()
  const same = (a, b) => a.length === b.length && a.every((id) => b.includes(id))
  const fits = [
    (made, step) => same(stepNotes(made), stepNotes(step)) && LINES.some((line) => made[line] && String(made[line]).trim() === wordsOf(step)),
    (made, step) => same(stepNotes(made), stepNotes(step)),
    (made, step) => wordsOf(step) && LINES.some((line) => String(made[line] ?? '').trim() === wordsOf(step)),
  ]
  for (const fit of fits) direction.steps.forEach((made, at) => {
    const found = now.has(at) ? -1 : free.findIndex((step) => fit(made, step))
    if (found >= 0) now.set(at, free.splice(found, 1)[0])
  })
  const steps = direction.steps.map((made, at) => {
    const step = now.get(at)
    if (step) return { ...made, ...Object.fromEntries(LINES.filter((line) => made[line]).map((line) => [line, step.narrative ?? ''])) }
    const bare = Object.fromEntries(BARE.filter((key) => made[key] !== undefined).map((key) => [key, made[key]]))
    // (a quote and a big number are nothing without their words)
    return { ...bare, layout: ['quote', 'bigNumber'].includes(made.layout) ? 'hero' : made.layout, kicker: '', caption: '' }
  })
  const opens = kept.some((step) => ['title', 'cover', 'opening'].includes(step.layout)) || says(direction.title), ends = kept.some((step) => step.layout === 'finale') || says(direction.closing)
  const { cover, ...rest } = direction
  return {
    ...rest, steps,
    ...(opens ? cover && { cover } : { title: String(row.name ?? ''), kicker: '', subtitle: '' }),
    ...(!ends && { closing: '', cta: '' }),
  }
}

/** A presentation as anybody but its author gets it: its steps as they play, without what they were made as or a list of what was changed. */
export const asItPlays = (row) => (changedByHand(row) ? { ...row, viewpointsManuallyChanged: true, ...(row.direction && { direction: directionGivenOut(row) }) } : row)
