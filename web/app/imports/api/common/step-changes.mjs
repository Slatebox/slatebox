// Which steps a presentation has, changed by hand: some taken off, one more on notes a person chose, or a step that shows other
// notes. Each is one change with one way back (`put`), in all the forms the row is kept in. What a step looks like in a
// deck (its frame, what it lights) comes with the change (`look`: presentationBake.mjs cameraDeck). Pure: the page shows it
// and the server saves it with these same functions.
//
//   { take: { id, steps: [{ step, notes, sid? }] } }          those steps go
//   { make: { id, step, notes, sid?, as, nodeIds, look } }    one more after that step, called `as`
//   { show: { id, step, notes, sid?, nodeIds, look } }        that step shows these notes
//   { put: id }                                               the change of that name is taken back
import { cleanLift, placesInDirection, stepOfChange, STEPS_MOST } from './presentation-lift.mjs'
import { keepNotes, notesForSteps, withLeftOver } from './speaker-notes.mjs'
import { haveIds, idField, newStepId, placeOfId, stepId } from './step-ids.mjs'

/** The most notes a person can put on one step. */
export const STEP_NOTES_MOST = 500
const TIME = 3200
const FORMS = ['viewpoints', 'deck', 'direction']
const listOf = (row, form) => (form === 'viewpoints' ? row?.viewpoints : row?.[form]?.steps)
const stepsOf = (row) => (row?.deck?.steps?.length ? row.deck.steps : row?.viewpoints || [])
const idsOf = (list) => [...new Set((Array.isArray(list) ? list : []).filter((id) => typeof id === 'string' || typeof id === 'number').map(String).filter((id) => id && id.length <= 128))].slice(0, STEP_NOTES_MOST)
/** What of a step says which notes it shows, and how: it goes with them. The rest (its words, time and scene) stays. */
const SHOWS = Object.freeze({
  viewpoints: ['nodeIds', 'x', 'y', 'width', 'height', 'layout'],
  deck: ['nodeIds', 'layout', 'box', 'lit', 'own', 'hide', 'camera', 'reveal', 'phone', 'dim', 'credits', 'kicker', 'deep'],
  direction: ['nodeIds', 'layout', 'kicker', 'headline', 'headlines', 'quote', 'number', 'numberLabel', 'detail', 'image', 'images', 'roll'],
})
const only = (step, keys) => Object.fromEntries(keys.filter((key) => step?.[key] !== undefined).map((key) => [key, step[key]]))
const without = (step, keys) => Object.fromEntries(Object.entries(step).filter(([key]) => !keys.includes(key)))
const withForms = (row, lists) => {
  const out = Object.fromEntries(FORMS.filter((form) => lists[form]).map((form) => [form, form === 'viewpoints' ? lists[form] : { ...row[form], steps: lists[form] }]))
  const steps = stepsOf({ ...row, ...out })
  // (a presenter's notes go by the step's name; those of a step that went wait for it)
  return { ...out, ...(row.speakerNotes?.length && { speakerNotes: withLeftOver(keepNotes(steps, notesForSteps(steps, row.speakerNotes)), steps, row.speakerNotes) }) }
}
/** Where a step stands in each form the row has: { viewpoints, deck?, direction? }, -1 where a form has none for it. */
const placesOf = (row, at) => ({ viewpoints: at, ...(row.deck?.steps && { deck: at }), ...(row.direction?.steps && { direction: placesInDirection(row)[at] ?? -1 }) })

/** What its steps' frames were made for: the style it wears, '' for a deck of none, null where it has no deck. */
const styleOf = (row) => (row.deck?.steps ? row.deck.style?.id ?? '' : null)

/** What a step made or changed here looks like in each form. In a talk its direction composes, the steps that play say what they are too (asKept). */
function shownAs(form, { nodeIds, look }, row) {
  if (form === 'direction') return { layout: 'group', nodeIds }
  if (form === 'viewpoints') return { nodeIds, ...(row.direction?.steps && !row.deck?.steps && { layout: 'group' }) }
  return { ...only(look, SHOWS.deck.filter((key) => !['kicker', 'deep', 'phone', 'credits'].includes(key))), layout: 'group', nodeIds }
}

const PROBLEMS = { changed: 'presentation_changed', last: 'last_step', full: 'too_many_steps', none: 'no_notes', gone: 'nothing_kept', worked: 'step_worked_on', style: 'other_style' }

/**
 * A change to which steps there are, made to a row. kept: what `put` takes back (`gone` of the change of that name).
 * → { set: the fields that hold steps, gone: what takes it back, step: where to look at now } or { problem }: a key of
 * STEP_PROBLEMS. Nothing of the row given is changed.
 */
export function changeSteps(row, change, kept = null) {
  const steps = stepsOf(row)
  if ('put' in change) return !kept ? { problem: PROBLEMS.gone } : kept.style !== styleOf(row) ? { problem: PROBLEMS.style } : putBack(row, kept)
  const [kind] = ['take', 'make', 'show'].filter((key) => change[key]), one = change[kind]
  if (!one) return { problem: PROBLEMS.changed }
  if (kind === 'take') {
    const off = [...new Set((one.steps || []).map((each) => stepOfChange(steps, each)))].sort((a, b) => a - b)
    if (!off.length || off[0] < 0 || off.length !== one.steps.length) return { problem: PROBLEMS.changed }
    if (off.length >= steps.length) return { problem: PROBLEMS.last }
    return { ...takenOff(row, off, one.id), step: Math.min(off[0], steps.length - off.length - 1) }
  }
  const at = stepOfChange(steps, one), nodeIds = idsOf(one.nodeIds)
  if (at < 0) return { problem: PROBLEMS.changed }
  if (!nodeIds.length) return { problem: PROBLEMS.none }
  if (row.deck?.steps && !one.look?.box) return { problem: PROBLEMS.none }
  const places = placesOf(row, at)
  if (kind === 'show') {
    const before = {}, lists = {}
    for (const form of FORMS) {
      const place = places[form], list = listOf(row, form)
      if (!(place >= 0) || !list?.[place]) continue
      before[form] = only(list[place], SHOWS[form])
      lists[form] = list.map((step, k) => (k === place ? { ...without(step, SHOWS[form]), ...shownAs(form, { nodeIds, look: one.look }, row) } : step))
    }
    return { set: withForms(row, lists), gone: { id: one.id, kind, style: styleOf(row), step: at, ...idField(steps[at]), before, nodeIds }, step: at }
  }
  if (steps.length >= STEPS_MOST) return { problem: PROBLEMS.full }
  // (a closer look belongs to the step before it, so one more comes after them all; and an ending stays the last)
  let after = at
  while (steps[after + 1]?.deep) after += 1
  if (steps[after].layout === 'finale' && after) after -= 1
  const sid = stepId({ sid: one.as }) || (haveIds(steps) ? newStepId() : ''), lift = cleanLift(one.lift), lists = {}
  const now = placesOf(row, after)
  for (const form of FORMS) {
    const list = listOf(row, form), place = now[form]
    if (!Array.isArray(list) || place === undefined) continue
    // (a form that has no step like the one before it, a title of a style's say: after the last one that comes before)
    const behind = place >= 0 ? place : placesInDirection(row).slice(0, after + 1).findLast((k) => k >= 0) ?? -1
    const step = { ...shownAs(form, { nodeIds, look: one.look }, row), [form === 'direction' ? 'caption' : 'narrative']: '', duration: TIME, ...(sid && { sid }), ...(lift && { lift }) }
    lists[form] = [...list.slice(0, behind + 1), form === 'deck' ? { reveal: 'fade', kicker: '', ...step } : step, ...list.slice(behind + 1)]
  }
  return { set: withForms(row, lists), gone: { id: one.id, kind, style: styleOf(row), step: after + 1, ...(sid && { sid }), nodeIds }, step: after + 1 }
}

function takenOff(row, off, id) {
  const steps = stepsOf(row), all = off.map((at) => placesOf(row, at)), lists = {}, before = {}
  for (const form of FORMS) {
    const list = listOf(row, form)
    if (!Array.isArray(list)) continue
    const places = new Set(all.map((one) => one[form]).filter((place) => place >= 0))
    lists[form] = list.filter((_step, k) => !places.has(k))
    before[form] = { order: list.map(stepId), steps: [...places].sort((a, b) => a - b).map((at) => ({ at, step: structuredClone(list[at]) })) }
  }
  return { set: withForms(row, lists), gone: { id, kind: 'take', style: styleOf(row), step: off[0], names: off.map((at) => stepId(steps[at])), before } }
}

/** Whether somebody has written on a step made here, or given it other notes: it isn't taken off without a word. */
const workedOn = (row, at, { nodeIds }) => {
  const step = stepsOf(row)[at], point = row.viewpoints?.[at]
  return Boolean(String(step.narrative ?? '').trim() || String(point?.narrative ?? '').trim() || notesForSteps(stepsOf(row), row.speakerNotes)[at])
    || JSON.stringify(idsOf(step.nodeIds).sort()) !== JSON.stringify([...nodeIds].sort())
}
function putBack(row, gone) {
  const steps = stepsOf(row)
  if (gone.kind === 'take') {
    if (steps.length + gone.names.length > STEPS_MOST) return { problem: PROBLEMS.full }
    const lists = {}
    for (const form of FORMS) {
      const list = listOf(row, form), was = gone.before[form]
      if (!Array.isArray(list) || !was) continue
      const next = [...list]
      for (const { at, step } of was.steps) {
        if (stepId(step) && placeOfId(next, stepId(step)) >= 0) continue // (it is there again already)
        // behind the last step still there that it stood after, whatever came or went since
        const known = was.order.every(Boolean), left = known ? was.order.slice(0, at).findLast((name) => placeOfId(next, name) >= 0) : null
        next.splice(known ? (left ? placeOfId(next, left) + 1 : 0) : Math.min(at, next.length), 0, structuredClone(step))
      }
      lists[form] = next
    }
    const now = lists.deck ?? lists.viewpoints, at = gone.names[0] ? placeOfId(now, gone.names[0]) : gone.step
    return { set: withForms(row, lists), step: at < 0 ? 0 : at }
  }
  const at = stepId(gone) ? placeOfId(steps, stepId(gone)) : gone.step
  if (at < 0 || !steps[at]) return { problem: PROBLEMS.changed }
  if (gone.kind === 'make') {
    if (steps.length < 2) return { problem: PROBLEMS.last }
    if (workedOn(row, at, gone)) return { problem: PROBLEMS.worked }
    const { set } = takenOff(row, [at], '')
    return { set, step: Math.max(0, at - 1) }
  }
  // (shown other notes once more since, by somebody else)
  if (JSON.stringify(idsOf(steps[at].nodeIds).sort()) !== JSON.stringify([...gone.nodeIds].sort())) return { problem: PROBLEMS.changed }
  const places = placesOf(row, at), lists = {}
  for (const form of FORMS) {
    const place = places[form], list = listOf(row, form)
    if (!(place >= 0) || !gone.before[form]) continue
    lists[form] = list.map((step, k) => (k === place ? { ...without(step, SHOWS[form]), ...gone.before[form] } : step))
  }
  return { set: withForms(row, lists), step: at }
}

export const STEP_PROBLEMS = Object.freeze({
  presentation_changed: 'This presentation changed somewhere else.',
  last_step: 'A presentation keeps at least one step.',
  too_many_steps: `A presentation has at most ${STEPS_MOST} steps.`,
  no_notes: 'Choose at least one note that is on the slate.',
  nothing_kept: 'What was deleted is not kept any more.',
  other_style: 'This presentation has another style since, so this cannot be taken back.',
  step_worked_on: 'Somebody has written on this step since. Delete it yourself if you don\'t need it.',
})
/** What was taken off a presentation, newest last, as its row keeps it for the server alone: so many changes, and so much of them. */
const KEPT_MOST = 50, KEPT_CHARS = 400_000
/** Of a change that was taken back only its name stays (`back`), for the last so many: sent once more, it is known. */
const BACK_MOST = 20
const listed = (list) => (Array.isArray(list) ? list : []), isBack = (one) => one?.back === true
export function keptGone(list, gone) {
  const all = [...listed(list).filter((one) => !isBack(one) && one?.id !== gone.id), gone].slice(-KEPT_MOST)
  while (all.length > 1 && JSON.stringify(all).length > KEPT_CHARS) all.shift()
  return [...listed(list).filter(isBack), ...all]
}
/** The same once the change of this name was taken back. */
export const keptBack = (list, id) => [...[...listed(list).filter(isBack), { id, back: true }].slice(-BACK_MOST), ...listed(list).filter((one) => !isBack(one) && one?.id !== id)]
/** Whether a change was made already: a page whose connection broke before the answer sends it again. */
export function madeAlready(list, change) {
  const [one] = Object.values(change), id = 'put' in change ? change.put : one?.id, known = id && listed(list).find((each) => each?.id === id)
  return Boolean(known) && (!('put' in change) || isBack(known))
}
