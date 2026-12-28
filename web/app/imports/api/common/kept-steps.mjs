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
