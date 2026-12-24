// A presentation step shown in 3D (docs/3d.md): the one optional key `lift` on a step, the same on a saved deck's
// viewpoints[], direction.steps[] and deck.steps[]. {} is 3D at its move's own angle; absent is flat. Pure, no Meteor:
// the page and the server clean, read and change it with these same functions.
//
//   lift: { move?, turn?, tilt?, lens?, spread?, look?, exact?, shadow?, calm?, off?, near?, x?, y?, light?, space?, glide?, set? }
//     move    'rise' | 'follow' | 'layers' | 'hold' | 'stand'; absent, rise. A name this release does not know is kept (a
//             server one release behind must not erase it) and plays as rise.
//     turn    -180..180 degrees round the slate; tilt 0 (from above) to 90 (level) to 180 (from below); lens and spread 0..1;
//             each only where somebody chose it
//     look    the light: 'day' | 'dusk' | 'night' | 'paper' | 'drafting'; absent, from the deck's style. Kept like move.
//     exact   true: the heights on this step are numbers. Nothing is raised, lowered, rounded or squashed, and flat to 3D
//             scales every height by one factor. 'deck', on any step: on all of them. Kept while the step is off.
//     shadow  false: this step casts no shadow, whatever its look. No other value is kept
//     calm    true: fades to the finished 3D picture, nothing travels
//     off     true: kept, but shown flat (what turning 3D off writes, so what was chosen comes back)
//   and what a person sets by hand (a scene):
//     near    .5..2.5 times the size that fits; x, y -1..1: how far the picture is moved, in halves of the frame that fits
//     light   { from, high, strength, warmth }, only what was touched: from 0..359 round the slate (0 its right, 90 its top,
//             180 its left), high 25..86 degrees over it, strength 0..2 (1 is the look's), warmth -1..1
//     space   what is behind: { name: 'stars' | 'paper' | 'drafting' }, { color } or { gradient }; absent, the slate's own
//     glide   how the talk gets here: { cut: true } or { ms, feel: 'smooth' | 'soft' | 'swoop' }
//     set     true: planning the talk again leaves this scene alone
// Beside it, in a deck with a lift, a step's own, hide and lit travel too (stepFields).
// Never stored: the frame, heights or lists of notes. They come from the step, the move and the look, so a scene fits any
// screen. No address is ever kept.
import { cleanGradient } from '../../ui/components/presentations/presentationBackground.mjs'
import { keepNotes, notesForSteps, stepKey } from './speaker-notes.mjs'

export const LIFT_MOVES = Object.freeze(['rise', 'follow', 'layers', 'hold', 'stand'])
export const LIFT_LOOKS = Object.freeze(['day', 'dusk', 'night', 'paper', 'drafting'])
export const LIFT_SPACES = Object.freeze(['stars', 'paper', 'drafting'])
export const LIFT_FEELS = Object.freeze(['smooth', 'soft', 'swoop'])
/** The shortest and longest way to a step, in milliseconds. */
export const GLIDE_RANGE = Object.freeze([300, 6000])
const RANGES = Object.freeze({ tilt: [0, 180], lens: [0, 1], spread: [0, 1], near: [0.5, 2.5], x: [-1, 1], y: [-1, 1] })
const LIGHT = Object.freeze({ high: [25, 86], strength: [0, 2], warmth: [-1, 1] })
const NAME = /^[a-z-]{1,24}$/
const HEX = /^#[0-9a-f]{6}$/i

const own = (raw, key) => (raw && typeof raw === 'object' && !Array.isArray(raw) && Object.prototype.hasOwnProperty.call(raw, key) ? raw[key] : undefined)
const two = (value) => Math.round(value * 100) / 100 + 0
/** A turn the short way: -180..180. */
export const wrapTurn = (degrees) => { const at = two((((degrees + 180) % 360) + 360) % 360 - 180); return at === -180 ? 180 : at }
const round = (degrees) => two(((degrees % 360) + 360) % 360) % 360
const some = (one) => (Object.keys(one).length ? one : null)
const ranged = (raw, ranges, out) => {
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const value = own(raw, key)
    if (typeof value === 'number' && !Number.isNaN(value)) out[key] = two(Math.min(max, Math.max(min, value)))
  }
  return out
}
function cleanLight(raw) {
  const out = {}
  if (Number.isFinite(own(raw, 'from'))) out.from = round(raw.from)
  return some(ranged(raw, LIGHT, out))
}
function cleanSpace(raw) {
  const kinds = ['name', 'color', 'gradient'].filter((key) => own(raw, key) !== undefined)
  if (kinds.length !== 1) return null
  const value = raw[kinds[0]]
  if (kinds[0] === 'gradient') { const gradient = cleanGradient(value); return gradient && { gradient } }
  if (typeof value !== 'string' || !(kinds[0] === 'name' ? NAME : HEX).test(value)) return null
  return { [kinds[0]]: value.toLowerCase() }
}
function cleanGlide(raw) {
  if (own(raw, 'cut') === true) return { cut: true }
  const [ms, feel] = [own(raw, 'ms'), own(raw, 'feel')]
  return some({
    ...(typeof ms === 'number' && !Number.isNaN(ms) && { ms: Math.round(Math.min(GLIDE_RANGE[1], Math.max(GLIDE_RANGE[0], ms))) }),
    ...(typeof feel === 'string' && NAME.test(feel) && { feel }),
  })
}

/** A lift made safe to keep: known keys, numbers in their range at two decimals. → the lift ({} is one), or null. */
export function cleanLift(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out = {}
  const exact = own(raw, 'exact')
  if (exact === true || exact === 'deck') out.exact = exact
  if (own(raw, 'shadow') === false) out.shadow = false
  for (const key of ['move', 'look']) {
    const name = own(raw, key)
    if (typeof name === 'string' && NAME.test(name)) out[key] = name
  }
  if (Number.isFinite(own(raw, 'turn'))) out.turn = wrapTurn(raw.turn)
  ranged(raw, RANGES, out)
  for (const [key, clean] of [['light', cleanLight], ['space', cleanSpace], ['glide', cleanGlide]]) {
    const kept = clean(own(raw, key))
    if (kept) out[key] = kept
  }
  for (const key of ['calm', 'off', 'set']) if (own(raw, key) === true) out[key] = true
  return out
}

/** A step's lift as a field to spread into a step made from it: { lift } or {}. Every road a deck travels uses this. */
export function liftField(step) {
  const lift = cleanLift(step?.lift)
  return lift ? { lift } : {}
}

const LISTS = Object.freeze(['own', 'hide', 'lit'])
const idsOf = (list) => [...new Set(list.filter((id) => (typeof id === 'string' || typeof id === 'number') && String(id).length <= 128).map(String))].slice(0, 2000)
/**
 * What travels with a step made from another one, for the steps of one deck: (step) → its lift, and in a deck with a lift
 * the notes it says it brings (own), keeps out of sight (hide) and lights (lit; absent, its nodeIds). A deck without one
 * is as it always was: nobody ever listened to those lists there, so nobody starts to.
 */
export function stepFields(steps) {
  const listened = (Array.isArray(steps) ? steps : []).some((step) => cleanLift(step?.lift))
  return (step) => ({
    ...(listened && Object.fromEntries(LISTS.filter((key) => Array.isArray(step?.[key])).map((key) => [key, idsOf(step[key])]).filter(([, ids]) => ids.length))),
    ...liftField(step),
  })
}

/** The step's lift when it plays in 3D: null for a flat step, and for one whose lift is turned off. */
export function liftedStep(step) {
  const lift = cleanLift(step?.lift)
  return lift && !lift.off ? lift : null
}

/** The notes a step hides whose lines go with them: only in a deck with a step in 3D. Any other plays as it always did. */
export const linesAway = (deck, step) => (deck?.steps?.some((each) => each.lift) && step?.hide) || []
/** The steps (0-based) of a deck that play in 3D. */
export const liftedSteps = (steps) => (Array.isArray(steps) ? steps : []).flatMap((step, index) => (liftedStep(step) ? [index] : []))

/** Whether two steps' lifts play the same: for the player's "nothing changed" check. */
export function sameLift(a, b) {
  const [x, y] = [liftedStep(a), liftedStep(b)]
  if (!x || !y) return x === y
  // (cleaned, both: the same keys in the same order; a gradient's too)
  const text = ({ set: _set, ...lift }) => JSON.stringify(lift)
  return text(x) === text(y)
}

const sameNotes = (a, b) => {
  const [x, y] = [a, b].map((step) => new Set([step?.nodeIds ?? []].flat().map(String)))
  return x.size === y.size && [...x].every((id) => y.has(id))
}
/** Where each step a talk plays is in its direction, or -1 (a composed deck has a title and an ending of its own). */
function placesInDirection(row) {
  const steps = Array.isArray(row?.direction?.steps) ? row.direction.steps : []
  let from = 0
  return stepsOf(row).map((step) => {
    if (step?.deep) return -1
    const at = steps.findIndex((one, k) => k >= from && sameNotes(one, step) && (!step?.layout || !one.layout || one.layout === step.layout))
    if (at >= 0) from = at + 1
    return at
  })
}
const stepsOf = (row) => (Array.isArray(row?.deck?.steps) && row.deck.steps.length ? row.deck.steps : Array.isArray(row?.viewpoints) ? row.viewpoints : [])
const setLift = (step, lift) => {
  const { lift: _was, ...rest } = step
  return lift ? { ...rest, lift } : rest
}

/**
 * A saved presentation's row with lifts set: `lifts` is [{ step (0-based), lift | null }], null taking one off. The same
 * steps change in all the forms the row holds: its viewpoints, its deck, and its direction, whose steps are found by
 * their layout and notes (a composed deck has a title and an ending of its own the direction does not name). → only the
 * fields that hold steps ({ viewpoints, deck?, direction? }), to $set or to play.
 */
export function withLifts(row, lifts) {
  const asked = new Map((Array.isArray(lifts) ? lifts : []).filter((one) => Number.isInteger(one?.step) && one.step >= 0).map((one) => [one.step, cleanLift(one.lift)]))
  const change = (steps) => steps.map((step, index) => (asked.has(index) ? setLift(step, asked.get(index)) : step))
  const viewpoints = Array.isArray(row?.viewpoints) ? row.viewpoints : []
  const out = { viewpoints: change(viewpoints) }
  if (Array.isArray(row?.deck?.steps)) out.deck = { ...row.deck, steps: change(row.deck.steps) }
  if (Array.isArray(row?.direction?.steps)) {
    const steps = [...row.direction.steps]
    placesInDirection(row).forEach((at, index) => { if (at >= 0 && asked.has(index)) steps[at] = setLift(steps[at], asked.get(index)) })
    out.direction = { ...row.direction, steps }
  }
  return out
}

/** The change that turns every lift of these steps off, or on again as it was, for withLifts. */
export const turnLifts = (steps, on) => (Array.isArray(steps) ? steps : []).flatMap((step, index) => {
  const lift = cleanLift(step?.lift)
  if (!lift || Boolean(lift.off) === !on) return []
  const { off: _off, ...rest } = lift
  return [{ step: index, lift: on ? rest : { ...rest, off: true } }]
})
/** The change that sets `fields` ({ calm }, { look }) on every lift; undefined takes the field off. Another look brings its own light. */
export const setOnLifts = (steps, fields) => (Array.isArray(steps) ? steps : []).flatMap((step, index) => {
  const lift = cleanLift(step?.lift)
  return lift ? [{ step: index, lift: cleanLift({ ...lift, ...(fields.look && { light: undefined }), ...fields }) }] : []
})

// ── scenes: one step's change, field by field ──────────────────────────────────────────────────────────────────────────
// A change of a scene is { step (0-based), notes: stepKey(step), set?, unset?, was?, lift? }:
//   set    the fields it writes, as a lift is ({ turn: 40, light: { warmth: .4 } }); light field by field, space and glide whole
//   unset  names it takes off: 'near', 'light', 'light.warmth', 'off'
//   was    for an undo: what those fields have to be still ({ turn: 40, near: null }); null or absent: not there
//   lift   the whole lift instead (planned again: {} is one), or null for none
// Written field by field, two windows on one deck (or a person and their agent) never undo each other's work.

const FIELD = /^(?:move|turn|tilt|lens|spread|look|exact|shadow|calm|off|near|x|y|light|light\.(?:from|high|strength|warmth)|space|glide|set)$/
const read = (lift, path) => path.split('.').reduce((at, key) => own(at, key), lift)
/** A lift's fields by their names, light's one by one. */
const fieldsOf = (lift) => Object.entries(lift || {}).flatMap(([key, value]) => (key === 'light' ? Object.entries(value).map(([name, one]) => [`light.${name}`, one]) : [[key, value]]))

/** The fields of a change made safe: { set: [[name, value]], unset: [names] }. Any change marks the scene as set by hand, unless it says otherwise. */
function patchOf({ set, unset }) {
  const clean = cleanLift(set) || {}
  const off = (Array.isArray(unset) ? unset : []).filter((name) => typeof name === 'string' && FIELD.test(name)).slice(0, 30)
  const on = fieldsOf(clean).filter(([name]) => !off.includes(name))
  if (!off.includes('set') && !clean.set) on.push(['set', true])
  // a whole light taken off and a part of it set: the parts that are not set go
  const gone = off.flatMap((name) => (name === 'light' && on.some(([one]) => one.startsWith('light.')) ? ['from', 'high', 'strength', 'warmth'].map((key) => `light.${key}`).filter((one) => !on.some(([set_]) => set_ === one)) : [name]))
  return { set: on, unset: [...new Set(gone)] }
}
/** A lift with a scene's change made to it. */
export function patchedLift(lift, change) {
  if ('lift' in change) return cleanLift(change.lift)
  const out = structuredClone(cleanLift(lift) || {})
  const { set, unset } = patchOf(change)
  for (const name of unset) { const [key, part] = name.split('.'); if (part) { if (out[key]) delete out[key][part] } else delete out[key] }
  for (const [name, value] of set) { const [key, part] = name.split('.'); if (part) out[key] = { ...out[key], [part]: value }; else out[key] = value }
  return cleanLift(out)
}
/** The change that puts back what `change` is about to change in `lift`, for an undo. */
export function undoOf(lift, change) {
  const [before, after] = [cleanLift(lift) || {}, patchedLift(lift, change) || {}]
  const names = [...new Set([...fieldsOf(before), ...fieldsOf(after)].map(([name]) => name))].filter((name) => JSON.stringify(read(before, name)) !== JSON.stringify(read(after, name)))
  const set = {}, was = {}, unset = []
  for (const name of names) {
    const [key, part] = name.split('.'), old = read(before, name)
    was[name] = read(after, name) ?? null
    if (old === undefined) unset.push(name)
    else if (part) set[key] = { ...set[key], [part]: old }
    else set[key] = old
  }
  if (!('set' in was)) unset.push(...(before.set ? [] : ['set']))
  return { step: change.step, notes: change.notes, set, unset, was, ...(!cleanLift(lift) && { lift: null }) }
}

/** Whether a change is still about the step it was made for. */
export const sceneFits = (steps, change) => Boolean(steps?.[change?.step]) && (change.notes === undefined || change.notes === stepKey(steps[change.step]))
const untouched = (lift, was) => Object.entries(was || {}).every(([name, value]) => FIELD.test(name) && JSON.stringify(read(cleanLift(lift) || {}, name) ?? null) === JSON.stringify(value ?? null))

/** The same changes, held to the steps as they are kept (a player may show a step without a note that is gone). */
export const keyed = (row, changes) => { const steps = stepsOf(row); return changes.map((change) => ({ ...change, notes: stepKey(steps[change.step]) })) }

/** A row's forms of the step at `index`, by the path to it. */
function formsOf(row, index, places) {
  return [
    ...(Array.isArray(row?.viewpoints) && row.viewpoints[index] ? [[`viewpoints.${index}`, row.viewpoints[index]]] : []),
    ...(Array.isArray(row?.deck?.steps) && row.deck.steps[index] ? [[`deck.steps.${index}`, row.deck.steps[index]]] : []),
    ...(places[index] >= 0 ? [[`direction.steps.${places[index]}`, row.direction.steps[places[index]]]] : []),
  ]
}
/**
 * What scenes write into a kept row: { set: { path: value }, unset: [paths], where: { path: value } }, only the fields that
 * change, and `where` holds the notes each of those steps has, so a deck planned again in the meantime matches nothing.
 * problem: 'presentation_changed' (another deck stands there) or 'scene_changed' (an undo of what somebody changed since).
 */
export function sceneWrites(row, scenes) {
  const out = { set: {}, unset: [], where: {}, problem: null }
  const steps = stepsOf(row), places = placesInDirection(row)
  for (const change of scenes) {
    if (!sceneFits(steps, change)) return { ...out, problem: 'presentation_changed' }
    if (change.was && !untouched(steps[change.step].lift, change.was)) return { ...out, problem: 'scene_changed' }
  }
  // two changes of one step are one
  const byStep = new Map()
  for (const change of scenes) byStep.set(change.step, [...(byStep.get(change.step) || []), change])
  for (const [index, changes] of byStep) for (const [path, step] of formsOf(row, index, places)) {
    if ('nodeIds' in step) out.where[`${path}.nodeIds`] = step.nodeIds
    const at = `${path}.lift`
    // a step with no lift yet gets a whole one: with no field to write there would be nothing there
    if (changes.length > 1 || 'lift' in changes[0] || !cleanLift(step.lift)) {
      const lift = changes.reduce((now, change) => patchedLift(now, change), step.lift)
      if (lift) out.set[at] = lift; else if ('lift' in step) out.unset.push(at)
      continue
    }
    const { set, unset } = patchOf(changes[0])
    for (const [name, value] of set) out.set[`${at}.${name}`] = value
    for (const name of unset) out.unset.push(`${at}.${name}`)
  }
  return out
}
/** The same in memory: a row's forms with the scenes in them, as withLifts answers. */
export function withScenes(row, scenes) {
  const now = new Map()
  const steps = stepsOf(row)
  for (const change of scenes) if (sceneFits(steps, change)) now.set(change.step, patchedLift(now.has(change.step) ? now.get(change.step) : steps[change.step].lift, change))
  return withLifts(row, [...now].map(([step, lift]) => ({ step, lift })))
}
/** Whole lifts (planned, turned on or off) as changes. */
export const liftScenes = (row, lifts) => { const steps = stepsOf(row); return lifts.filter(({ step }) => steps[step]).map(({ step, lift }) => ({ step, notes: stepKey(steps[step]), lift: cleanLift(lift) })) }

/** The most steps a deck keeps. */
export const STEPS_MOST = 40
/** Whether another scene may come after this step: not on a title or an ending, and only while the deck has room. */
export const mayAddScene = (steps, index) => Boolean(steps?.[index]) && steps.length < STEPS_MOST && !steps[index].deep && !['title', 'cover', 'finale'].includes(steps[index].layout)
/** A row's forms with the step at `index` there twice, or (`gone`) without its second one, the speaker notes
 * along with it. → { viewpoints, deck?, direction?, speakerNotes? }, or null where it cannot be. */
export function withSceneAfter(row, index, { gone = false } = {}) {
  const steps = stepsOf(row)
  if (gone ? !(index > 0 && steps[index] && sameNotes(steps[index], steps[index - 1])) : !mayAddScene(steps, index)) return null
  const place = placesInDirection(row)[index]
  const texts = notesForSteps(steps, row.speakerNotes)
  const change = (list, at) => [...list.slice(0, gone ? at : at + 1), ...(gone ? [] : [{ ...structuredClone(list[at]), lift: patchedLift(list[at].lift, { unset: ['glide', 'off'] }) }]), ...list.slice(at + 1)]
  return {
    viewpoints: change(row.viewpoints, index),
    ...(Array.isArray(row?.deck?.steps) && { deck: { ...row.deck, steps: change(row.deck.steps, index) } }),
    ...(place >= 0 && { direction: { ...row.direction, steps: change(row.direction.steps, place) } }),
    ...(row.speakerNotes?.length && { speakerNotes: keepNotes(change(steps, index), gone ? texts.filter((_text, at) => at !== index) : texts.flatMap((text, at) => (at === index ? [text, ''] : [text]))) }),
  }
}

/** The scenes set by hand in an earlier deck, for the steps of a new one that show the same notes: the change for withLifts.
 * all: every scene of it. A deck made without the agent has only those somebody asked for, by hand or through an agent. */
export function keptScenes(before, after, { all = false } = {}) {
  // Two steps may show the same notes (the whole slate, flat to open with and in 3D right after): the second stays the second.
  const places = new Map()
  ;(Array.isArray(after) ? after : []).forEach((step, index) => { const key = stepKey(step); if (key) places.set(key, [...(places.get(key) || []), index]) })
  const seen = new Map(), out = new Map()
  for (const step of Array.isArray(before) ? before : []) {
    const key = stepKey(step), nth = seen.get(key) || 0, lift = cleanLift(step?.lift)
    seen.set(key, nth + 1)
    const same = places.get(key)
    if (!same || !lift || !(all || lift.set)) continue
    const at = same[nth] ?? [...same].reverse().find((index) => !out.has(index))
    if (at !== undefined) out.set(at, lift)
  }
  return [...out].sort(([a], [b]) => a - b).map(([step, lift]) => ({ step, lift }))
}

/**
 * The sequence the browser makes of a slate nobody planned, in 3D where the kept deck (`before`: its steps) is: Present
 * makes that sequence anew each time (needsPlan), and a talk put in 3D is in 3D the next time too.
 * look: { deck?, direction? }, what the player composes it with. → { viewpoints, look } as given where there is nothing to keep.
 */
export function keepIn3D({ viewpoints, look }, before) {
  const lifts = look ? keptScenes(before, viewpoints, { all: true }) : []
  if (!lifts.length) return { viewpoints, look }
  const now = withLifts({ viewpoints, deck: look.deck, direction: look.direction }, lifts)
  return { viewpoints: now.viewpoints, look: { ...look, ...(now.deck && { deck: now.deck }), ...(now.direction && { direction: now.direction }) } }
}

/**
 * The steps a page sends whole (publishing, or its words edited) with the lifts of the kept row: a lift is changed by its
 * own change alone, so a page that has not heard of one made elsewhere, or a page from before 3D, never puts the old one
 * back. Two steps may show the same notes: the second stays the second. gone: a step the page takes off; those that show
 * its notes are left as sent, for which of them went is not said. → the steps to keep
 */
export function heldSteps(row, sent, gone = null) {
  const left = stepsOf(row).map((step) => [stepKey(step), step.lift]).filter(([key]) => !gone || key !== stepKey(gone))
  return (Array.isArray(sent) ? sent : []).map((step) => {
    const at = left.findIndex(([key]) => key && key === stepKey(step))
    return at < 0 ? step : setLift(step, cleanLift(left.splice(at, 1)[0][1]))
  })
}
/** The same for the direction that goes with those steps. */
export const heldDirection = (steps, direction) => (direction ? withLifts({ viewpoints: steps, direction }, steps.map((step, index) => ({ step: index, lift: step.lift }))).direction || direction : direction)
