// What the server does with a presentation's timetable (its form, and what of one can be played: presentation-timetable.read.mjs,
// the file a page imports): why one is refused, a row as it goes out or is copied, and one without what a board hides.
import { CALM } from './presentation-calm.mjs'
import { TALL_LISTS, TIMETABLE_MOST, TIMETABLE_VERSION, cleanTimetable, isObject } from './presentation-timetable.read.mjs'

export { TIMED_FEELS, TIMED_KINDS, TIMED_PARTS, TIMED_SCORES, TIMED_VOICES, TIMETABLE_MOST, TIMETABLE_VERSION, cleanTimetable, readTimetable } from './presentation-timetable.read.mjs'

export const TIMETABLE_PROBLEMS = Object.freeze({
  shape: 'That is not a timetable: it needs v, seconds and steps.',
  version: `This server knows timetables of version ${TIMETABLE_VERSION} only.`,
  size: 'That timetable is too large to save.',
  seconds: `A timetable needs its length in seconds, at most ${TIMETABLE_MOST.seconds}.`,
  steps: 'A timetable names every step of its presentation, once and in their order, by the step\'s sid.',
  alone: 'A timetable is saved by itself: send the name and everything else of the presentation in a change of their own. Nothing was saved.',
  times: `A step sets out when the one before it has landed, moves for at most ${TIMETABLE_MOST.move} seconds, and the first is there from the start.`,
  fast: `The picture may change at most ${CALM.changes} times in any one second: faster than that can make people ill. Give the steps more time.`,
})

/** A row as it goes out or is copied: its timetable cleaned, or gone where it does not fit its steps (any more). The row given is not changed. */
export function withTimetable(row, options) {
  if (!row || row.timetable === undefined) return row
  const { timetable, ...rest } = row, clean = cleanTimetable(timetable, row.deck?.steps ?? row.viewpoints, options)
  return clean ? { ...rest, timetable: clean } : rest
}
/** The timetable of a stored row for people who are sent its steps without their names: it calls them by their places. {} where there is none that fits. */
export function forVisitors(row) {
  const { timetable } = withTimetable(row)
  return timetable ? { timetable: { ...timetable, steps: timetable.steps.map((one, k) => ({ ...one, step: String(k) })) } } : {}
}

/** A timetable without what is drawn of these notes: a cue that names one goes with it. The same timetable back when none does. */
export function timetableWithout(timetable, hidden) {
  if (!isObject(timetable) || !hidden?.size) return timetable
  const has = (id) => hidden.has(String(id)), given = Array.isArray(timetable.cues) ? timetable.cues : []
  const cues = given.flatMap((cue) => {
    if (!isObject(cue)) return []
    if (cue.note != null && has(cue.note)) return []
    if (cue.on != null && has(cue.on)) return []
    if (!Array.isArray(cue.notes) || !cue.notes.some(has)) return [cue]
    const notes = cue.notes.filter((id) => !has(id))
    return notes.length ? [{ ...cue, notes }] : []
  })
  // the notes an upright screen is told of, and the one that is typed in at the end, are named here too
  const steps = (Array.isArray(timetable.steps) ? timetable.steps : []).map((step) => {
    const { tall, ...rest } = isObject(step) ? step : {}
    if (!isObject(tall) || !TALL_LISTS.some((key) => Array.isArray(tall[key]) && tall[key].some(has))) return step
    return { ...rest, tall: { ...tall, ...Object.fromEntries(TALL_LISTS.filter((key) => Array.isArray(tall[key])).map((key) => [key, tall[key].filter((id) => !has(id))])) } }
  })
  const ends = isObject(timetable.end) && has(timetable.end.note), same = (all, was) => all.length === was.length && all.every((one, k) => one === was[k])
  if (!ends && same(cues, given) && same(steps, timetable.steps ?? [])) return timetable
  const { end, ...rest } = timetable
  return { ...rest, ...(end && !ends && { end }), ...(Array.isArray(timetable.cues) && { cues }), ...(Array.isArray(timetable.steps) && { steps }) }
}

/**
 * A timetable that came back from a page or an agent that was given it without what a board hides, with that put back: `sent` as it
 * came, `stored` as it is kept whole, `hidden` the notes left out of what they had. A timetable that names one of those notes itself is
 * its writer's own word, and stays as it came.
 */
export function timetableWithLeftOut(sent, stored, hidden) {
  const given = timetableWithout(stored, hidden)
  if (!isObject(sent) || given === stored || timetableWithout(sent, hidden) !== sent) return sent
  const text = JSON.stringify, all = (value) => (Array.isArray(value) ? value : [])
  const cues = [...all(sent.cues)], theirs = cues.map((cue) => text(cue))
  for (const cue of all(stored.cues)) {
    const [left] = timetableWithout({ cues: [cue] }, hidden).cues
    if (left === cue) continue
    const at = left ? theirs.indexOf(text(left)) : -1
    if (at >= 0) { cues[at] = cue; theirs[at] = '' } else if (!left) cues.push(cue)
  }
  const was = new Map(all(stored.steps).map((step, k) => [step?.step, { step, left: given.steps?.[k] }]))
  const steps = all(sent.steps).map((step) => { const one = was.get(step?.step); return one && one.left !== one.step && text(step?.tall ?? null) === text(one.left?.tall ?? null) ? { ...step, tall: one.step.tall } : step })
  return { ...sent, cues, steps, ...(!sent.end && isObject(stored.end) && !given.end && { end: stored.end }) }
}
