// A presentation step shown in 3D (docs/3d.md): the one optional key `lift` on a step, the same on a saved deck's
// viewpoints[], direction.steps[] and deck.steps[]. {} is 3D at its move's own angle; absent is flat. Pure, no Meteor:
// the page and the server clean, read and change it with these same functions.
//
//   lift: { move?, turn?, tilt?, lens?, spread?, look?, exact?, shadow?, calm?, off?, chosen?, near?, x?, y?, light?, space?, glide?, set?, auto? }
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
//     chosen  '3d' or '2d': somebody said it of this step alone, so planning the talk again leaves that as it is, and "present
//             this in 3D" does not raise a step that was put in 2D. Absent, the step plays as it was planned, or as the talk does
//   and what a person sets by hand (a scene):
//     near    .5..2.5 times the size that fits; x, y -1..1: how far the picture is moved, in halves of the frame that fits
//     light   { from, high, strength, warmth }, only what was touched: from 0..359 round the slate (0 its right, 90 its top,
//             180 its left), high 25..86 degrees over it, strength 0..2 (1 is the look's), warmth -1..1
//     space   what is behind: { name: 'stars' | 'paper' | 'drafting' }, { color } or { gradient }; absent, the slate's own
//     glide   how the talk gets here: { cut: true } or { ms, feel: 'smooth' | 'soft' | 'swoop' }
//     set     true: planning the talk again leaves this scene alone
//     auto    with set: the scene as it was before the first hand on it, where it was more than a plan makes (an author's own), for
//             "Back to automatic". A copy from the library has its author's scenes there, `set` with them (asAuthors)
// Beside it, in a deck with a lift, a step's own, hide and lit travel too (stepFields).
// Never stored: the frame, heights or lists of notes. They come from the step, the move and the look, so a scene fits any
// screen. No address is ever kept.
import { cleanGradient } from '../../ui/components/presentations/presentationBackground.mjs'
import { HIDDEN_LINES, carried, isHiddenLine, marksOf } from './hidden-lines.mjs'
import { keepNotes, notesForSteps, stepKey, namedNotes, withLeftOver } from './speaker-notes.mjs'
import { changedByHand, ownSteps } from './kept-steps.mjs'
import { haveIds, idField, named as isNamed, newStepId, ownName, placeOfId, placesById, stepId, styleMade, withIds } from './step-ids.mjs'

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
  if (['2d', '3d'].includes(own(raw, 'chosen'))) out.chosen = raw.chosen
  const was = out.set && own(raw, 'auto')
  if (was && typeof was === 'object' && !Array.isArray(was)) out.auto = sceneOf(cleanLift({ ...was, auto: undefined }))
  return out
}
/** What a lift shows, without whether it plays in 3D, who chose that and what was there before. */
const sceneOf = ({ off: _off, chosen: _chosen, auto: _auto, ...scene }) => scene
/** Whether a step's scene is somebody's own now: set by hand, and not as it was given (`auto`). */
export const setByHand = (lift) => { const one = cleanLift(lift); return Boolean(one?.set) && !(one.auto?.set && JSON.stringify(sceneOf(one)) === JSON.stringify(one.auto)) }
/** A presentation's forms with each scene that was set by hand kept as its author's: what "Back to automatic" gives back in a copy. */
export function asAuthors(row) {
  const steps = (list) => list.map((step) => { const lift = cleanLift(step?.lift); return lift?.set ? { ...step, lift: { ...lift, auto: sceneOf(lift) } } : step })
  return { ...row, ...(Array.isArray(row?.viewpoints) && { viewpoints: steps(row.viewpoints) }), ...['deck', 'direction'].reduce((out, key) => (Array.isArray(row?.[key]?.steps) ? { ...out, [key]: { ...row[key], steps: steps(row[key].steps) } } : out), {}) }
}

/** A step's name (step-ids.mjs), its lift and what of it a person wrote (`hand`: heldLook) as fields to spread into a step made
 * from it. Every road a deck travels uses this. */
export function liftField(step) {
  const lift = cleanLift(step?.lift), hand = handOf(step)
  return { ...idField(step), ...(lift && { lift }), ...(hand.length && { hand }) }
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
  const text = ({ set: _set, chosen: _chosen, auto: _auto, ...lift }) => JSON.stringify(lift)
  return text(x) === text(y)
}

const sameNotes = (a, b) => {
  const [x, y] = [a, b].map((step) => new Set([step?.nodeIds ?? []].flat().map(String)))
  return x.size === y.size && [...x].every((id) => y.has(id))
}
const FRAME = { title: 'title', cover: 'title', finale: 'finale' }
/** What each step is in its talk: its 'title', the wide shot it opens on ('opening'), a closer look at the step before
 * ('deep'), its 'finale', or a 'step' of its own. '' where nothing says so. */
const kindsOf = (steps) => {
  const first = steps.findIndex((step) => !FRAME[step?.layout])
  return steps.map((step, at) => (step?.deep ? 'deep' : FRAME[step?.layout] ?? (!step?.layout ? '' : at === first && step.layout === 'overview' ? 'opening' : 'step')))
}
const lineIn = (step) => (step?.narrative == null ? 'caption' : 'narrative')
/** A step's words, one line. One a board hides has none here but its mark (hidden-lines.mjs): two of those are the same line where the marks are. */
const wordsOf = (step) => {
  const key = lineIn(step)
  return String(step?.[key] ?? '').replace(/\s+/g, ' ').trim() || (isHiddenLine(step, key) ? JSON.stringify(marksOf(step)[key]) : '')
}
/** A step whose line `key` is `from`'s now: its words, and its mark while a board hides it. */
function withLine(step, key, from) {
  const { [HIDDEN_LINES]: marks, ...rest } = step, { [key]: _was, ...others } = marks ?? {}, own = lineIn(from)
  const now = { ...others, ...marksOf(carried(from, { [key]: own })) }
  return { ...rest, [key]: from[own] ?? '', ...(Object.keys(now).length && { [HIDDEN_LINES]: now }) }
}
/**
 * Which of a talk's steps (`before`) each step of the same talk made again (`after`: in a style, back out of it, planned
 * anew) is: its index, or -1 for one that was added. A style puts a title, an opening shot, closer looks and an ending
 * around a talk, all of them over notes its own steps show too, so notes alone do not tell: what a step is, its words and
 * the order of the talk do. `moved`: a step that is somewhere else now is found by its notes.
 * Where both have their names (step-ids.mjs) those say it, and nothing else does; a style made just now has none on its own.
 */
export function cameFrom(before, after, { moved = false } = {}) {
  const [a, b] = [before, after].map((list) => (Array.isArray(list) ? list : [])), named = isNamed(b) ? placesById(a, withIds(b, { all: false })) : null
  if (named?.some((at) => at >= 0)) return named
  const [ka, kb] = [kindsOf(a), kindsOf(b)]
  const alike = (i, j) => {
    const said = wordsOf(a[i]) === wordsOf(b[j]), [x, y] = [ka[i], kb[j]], words = said && wordsOf(a[i]) ? 2 : 0
    // in a plain talk made from a styled one (Revert to original) every step is one of its own: only its words tell
    if (x && y && x !== y) return words && sameNotes(a[i], b[j]) ? 5 : 0
    if (x !== y && !words && ![x, y].includes('step')) return 0
    // a step without words beside one that has some: theirs may be another step on the same notes, so words that agree go first
    // (and before any two that differ: several steps may show these notes)
    if (sameNotes(a[i], b[j])) return said || (wordsOf(a[i]) && wordsOf(b[j])) ? 4 + words * 20 : 1
    return (words && [a[i].nodeIds ?? []].flat().some((id) => [b[j].nodeIds ?? []].flat().includes(id))) || (x === y && ['title', 'opening', 'finale'].includes(x)) ? 1 + words : 0
  }
  const out = b.map(() => -1)
  if (a.length === b.length && a.every((step, k) => sameNotes(step, b[k]))) return out.map((_no, k) => k)
  const like = a.map((_step, i) => b.map((_other, j) => alike(i, j)))
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  const pair = (i, j) => like[i][j] && like[i][j] + best[i + 1][j + 1]
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) best[i][j] = Math.max(pair(i, j), best[i + 1][j], best[i][j + 1])
  // of equally good ones, the first step that came before with the first that comes after
  for (let i = 0, j = 0; best[i][j]; i += 1) {
    const k = like[i].findIndex((_one, at) => at >= j && pair(i, at) === best[i][j])
    if (k >= 0) { out[k] = i; j = k + 1 }
  }
  if (moved) out.forEach((at, j) => { if (at < 0) out[j] = a.findIndex((step, i) => !out.includes(i) && stepKey(step) && sameNotes(step, b[j]) && like[i][j]) })
  return out
}
/** Whether somebody changed this row's steps by hand before a step said what it is or had a name: kept-steps.mjs knows how those play. */
export const fromBefore = (row) => changedByHand(row) && !(row.viewpoints || []).some((step) => step?.layout || ownName(step))
/**
 * A composed talk opened again plays as it is kept: `kept`, its steps as saved, `made`, those its direction composes over
 * the slate as it is now, `there`: the ids of the slate's notes. A direction knows no scene of a title or an ending, nor
 * a step deleted, moved, given another time or shown twice since. Each kept step has the frame it is composed in now, with
 * its own words, time and scene; what no kept step is, is left out. A closer look at a note (`focus`) says what the note
 * says now, but where somebody wrote its line. changed: the row's viewpointsManuallyChanged, by which steps somebody changed
 * before they had names are still theirs (kept-steps.mjs).
 */
export function asKept(kept, made, there = null, changed = null) {
  const points = (Array.isArray(kept) ? kept : []).filter((step) => step && typeof step === 'object')
  // Kept before a talk's steps said what each of them is, or had names: what its direction makes is all there is to go by. A
  // step a person made says what it is by its name alone, and these are all the steps there are: none that was deleted comes back.
  if (!points.some((step) => step.layout || ownName(step))) return ownSteps({ viewpoints: kept, viewpointsManuallyChanged: changed }, made, there)
  const from = cameFrom(points, made, { moved: true }), theirs = changedByHand({ viewpointsManuallyChanged: changed })
  const steps = points.flatMap((point, at) => {
    const k = from.indexOf(at), ids = [point.nodeIds ?? []].flat(), here = there ? ids.filter((id) => there.has(String(id))) : ids
    // (one that was given notes of its own is not the title or the opening its words came from)
    if (k < 0 || (point.layout !== made[k].layout && !sameNotes({ nodeIds: here }, made[k]))) return ids.length && !here.length ? [] : [point]
    // (a changed talk as others are sent it has no names, and does not say who wrote what: its lines are its author's)
    const words = made[k].layout !== 'focus' || handOf(point).includes('words') || (theirs && !stepId(point))
    const step = { ...said(theirs ? withMore(made[k], here, there) : made[k], { ...(words && { narrative: point.narrative, [HIDDEN_LINES]: point[HIDDEN_LINES] }), duration: point.duration }), ...idField(point) }
    return [setLift(byHand(step, handOf(point)), cleanLift(point.lift))]
  })
  return steps.length ? steps : made
}
/** A step with the notes somebody added to it since (`ids`: those it is kept with), lit and in view with the others. One that shows the whole slate has them. */
export function withMore(step, ids, there = null) {
  const has = [step.nodeIds ?? []].flat().map(String), more = [ids ?? []].flat().map(String).filter((id) => !has.includes(id))
  if (!more.length || (there && has.length >= there.size - more.length)) return step
  const also = (list) => (Array.isArray(list) ? [...list, ...more] : list), framed = (view) => (Array.isArray(view?.frame) ? { ...view, frame: also(view.frame) } : view)
  return { ...step, nodeIds: also(has), ...(step.lit && { lit: also(step.lit) }), ...(step.camera && { camera: framed(step.camera) }), ...(step.phone && { phone: framed(step.phone) }) }
}
/** A talk made again for one suggestion (`next`: { deck?, viewpoints? }): where somebody changed its steps, each still takes the time it took. */
export function inTheirTime(row, next) {
  if (!changedByHand(row)) return next
  const took = new Map(stepsOf(row).map((step) => [stepId(step), step.duration])), timed = (step) => (stepId(step) && took.get(stepId(step)) ? { ...step, duration: took.get(stepId(step)) } : step)
  return { ...next, ...(next.deck?.steps && { deck: { ...next.deck, steps: next.deck.steps.map(timed) } }), ...(next.viewpoints && { viewpoints: next.viewpoints.map(timed) }) }
}
/** Where each step a talk plays is in its direction, or -1 (a composed deck has a title and an ending of its own). */
export function placesInDirection(row) {
  const steps = stepsOf(row), own = row?.direction?.steps
  if (!Array.isArray(own)) return steps.map(() => -1)
  const alike = cameFrom(own, steps)
  if (!isNamed(own) || !isNamed(steps)) return alike
  // by their names; what looks alike counts only where the direction's own step has none (a style's opening, just made)
  return steps.map((step, at) => { const named = placeOfId(own, stepId(step)); return named >= 0 ? named : alike[at] >= 0 && !stepId(own[alike[at]]) ? alike[at] : -1 })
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

// ── scenes: one step's change, field by field ──────────────────────────────────────────────────────────────────────────
// A change of a scene is { step (0-based), notes: stepKey(step), set?, unset?, was?, lift?, mark?, only? }:
//   set    the fields it writes, as a lift is ({ turn: 40, light: { warmth: .4 } }); light field by field, space and glide whole
//   unset  names it takes off: 'near', 'light', 'light.warmth', 'off'
//   was    for an undo: what those fields have to be still, in a lift's own shape ({ turn: 40, near: null, light: { from: null } });
//          null: not there. Never a name with a dot for a key: the server refuses those (document-keys.mjs)
//   lift   the whole lift instead (planned again: {} is one), or null for none
//   mark   false: the scene is not marked as set by hand by it (a switch for the whole talk, an undo); 'last': an undo of the
//          first thing set by hand, which takes the mark off unless somebody else set something there since
//   only   where the step as the server has it is so, and nothing anywhere else, so that a page that is behind writes over
//          nobody's scene: 'flat' (no lift there), 'lifted' (one there), 'same' (what `was` says is there still)
// Written field by field, two windows on one deck (or a person and their agent) never undo each other's work.

const FIELD = /^(?:move|turn|tilt|lens|spread|look|exact|shadow|calm|off|chosen|near|x|y|light|light\.(?:from|high|strength|warmth)|space|glide|set|auto)$/
const read = (lift, path) => path.split('.').reduce((at, key) => own(at, key), lift)
/** A lift's fields by their names, light's one by one. */
const fieldsOf = (lift) => Object.entries(lift || {}).flatMap(([key, value]) => (key === 'light' && value && typeof value === 'object' ? Object.entries(value).map(([name, one]) => [`light.${name}`, one]) : [[key, value]]))

/** What only a hand sets, and never a plan: whether any of it is on a lift, once `gone` is off it. */
const HANDS = ['turn', 'tilt', 'near', 'x', 'y', 'light', 'space', 'glide']
const handed = (lift, gone = []) => fieldsOf(cleanLift(lift)).some(([name]) => { const [key] = name.split('.'); return HANDS.includes(key) && !gone.includes(name) && !gone.includes(key) })

/** Whether a lift nobody has set by hand is more than a plan makes: a scene that came with the talk. */
export const cameWith = (lift) => { const one = cleanLift(lift); return Boolean(one) && !one.set && (handed(one) || ['look', 'lens', 'spread', 'exact', 'shadow'].some((key) => key in one)) }

/** The fields of a change made safe: { set: [[name, value]], unset: [names] }. Any change marks the scene as set by hand, unless it says otherwise. */
function patchOf({ set, unset, mark }, lift) {
  const clean = cleanLift(set) || {}
  const off = (Array.isArray(unset) ? unset : []).filter((name) => typeof name === 'string' && FIELD.test(name)).slice(0, 30)
  const on = fieldsOf(clean).filter(([name]) => !off.includes(name))
  // one step put in 2D stays there when the talk is planned again, and what puts it back in 3D ends that
  if (!clean.chosen) { if (clean.off && mark !== false && mark !== 'last') on.push(['chosen', '2d']); else if (off.includes('off') && !off.includes('chosen') && own(lift, 'chosen') === '2d') off.push('chosen') }
  if (mark === 'last') {
    // (over a scene the talk came with, the last hand is off it once it is that one again)
    const came = cleanLift(lift)?.auto, now = came && patchedLift(lift, { set, unset: [...off, 'set'], mark: false })
    if (came ? JSON.stringify(sceneOf(now)) !== JSON.stringify(came) : handed(lift, off)) { if (off.includes('auto')) off.splice(off.indexOf('auto'), 1) } else off.push('set', ...(came && !off.includes('auto') ? ['auto'] : []))
  }
  else if (mark !== false && !off.includes('set') && !clean.set) { on.push(['set', true]); if (cameWith(lift)) on.push(['auto', sceneOf(cleanLift(lift))]) }
  // a whole light taken off and a part of it set: the parts that are not set go
  const gone = off.flatMap((name) => (name === 'light' && on.some(([one]) => one.startsWith('light.')) ? ['from', 'high', 'strength', 'warmth'].map((key) => `light.${key}`).filter((one) => !on.some(([set_]) => set_ === one)) : [name]))
  return { set: on, unset: [...new Set(gone)] }
}
/** A lift with a scene's change made to it. */
export function patchedLift(lift, change) {
  if ('lift' in change) return cleanLift(change.lift)
  const out = structuredClone(cleanLift(lift) || {})
  const { set, unset } = patchOf(change, lift)
  for (const name of unset) { const [key, part] = name.split('.'); if (part) { if (out[key]) delete out[key][part] } else delete out[key] }
  for (const [name, value] of set) { const [key, part] = name.split('.'); if (part) out[key] = { ...out[key], [part]: value }; else out[key] = value }
  return cleanLift(out)
}
/** The change that puts back what `change` is about to change in `lift`, for an undo. */
export function undoOf(lift, change) {
  const [before, after] = [cleanLift(lift) || {}, patchedLift(lift, change) || {}]
  const names = [...new Set([...fieldsOf(before), ...fieldsOf(after)].map(([name]) => name))].filter((name) => JSON.stringify(read(before, name)) !== JSON.stringify(read(after, name)))
  const set = {}, was = {}, unset = [], first = !before.set
  for (const name of names) {
    const [key, part] = name.split('.'), old = read(before, name)
    const left = read(after, name) ?? null
    if (name === 'auto') { if (old === undefined) unset.push(name); else set.auto = old; continue }
    if (part) was[key] = { ...was[key], [part]: left }
    else was[key] = left
    if (name === 'set' && first) continue
    if (old === undefined) unset.push(name)
    else if (part) set[key] = { ...set[key], [part]: old }
    else set[key] = old
  }
  return { step: change.step, notes: change.notes, ...idField(change), set, unset, was, mark: first && names.includes('set') ? 'last' : false, ...(!cleanLift(lift) && { lift: null }), ...(change.only && { only: 'same' }) }
}

/** Which of these steps a change is about: the one of its name (`sid`), wherever that is by now, else the one at its number that shows its notes; -1: none. */
export function stepOfChange(steps, change) {
  if (stepId(change) && haveIds(steps)) return placeOfId(steps, change.sid)
  return steps?.[change?.step] && (change.notes === undefined || change.notes === stepKey(steps[change.step])) ? change.step : -1
}
/** Whether a change is still about a step of these. */
export const sceneFits = (steps, change) => stepOfChange(steps, change) >= 0
/** The same changes, each with the number its step has here (sceneFits: they all have one). */
const numbered = (steps, changes) => changes.map((change) => ({ ...change, step: stepOfChange(steps, change) }))
/** Whether an undo finds what it left, and, where it makes the step flat again, nothing somebody else has set there since. */
const untouched = (lift, { was, lift: back }) => fieldsOf(was).every(([name, value]) => FIELD.test(name) && JSON.stringify(read(cleanLift(lift) || {}, name) ?? null) === JSON.stringify(value ?? null))
  && !(back === null && handed(lift, fieldsOf(was).map(([name]) => name)))
/** Whether an undo is there already: sent again, for the answer never came, or somebody else put the same back. */
const undone = (lift, change) => Boolean(change.was) && JSON.stringify(patchedLift(lift, change)) === JSON.stringify(cleanLift(lift))
/** Whether a change is made to a step that has this lift, or left out there (`only`). */
export const sceneApplies = (lift, change) => { const { only } = change; return only === 'flat' ? !cleanLift(lift) : only === 'lifted' ? Boolean(cleanLift(lift)) : only !== 'same' || untouched(lift, change) }

/** The same changes, held to the steps as they are kept (a player may show a step without a note that is gone). */
export const keyed = (row, changes) => { const steps = stepsOf(row); return changes.map((change) => ({ ...change, notes: stepKey(steps[change.step]), ...idField(steps[change.step]) })) }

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
 * change, and `where` holds the notes each of those steps has, so a deck planned again in the meantime matches nothing. A
 * lift written whole was made from the one that was read, so `where` holds that one too (null: none there).
 * problem: 'presentation_changed' (another deck stands there) or 'scene_changed' (an undo of what somebody changed since).
 */
export function sceneWrites(row, asked) {
  const out = { set: {}, unset: [], where: {}, problem: null }
  const steps = stepsOf(row), places = placesInDirection(row), scenes = numbered(steps, asked)
  for (const change of scenes) {
    if (change.step < 0) return { ...out, problem: 'presentation_changed' }
    if (change.was && change.only !== 'same' && !untouched(steps[change.step].lift, change) && !undone(steps[change.step].lift, change)) return { ...out, problem: 'scene_changed' }
  }
  const there = scenes.filter((change) => undone(steps[change.step].lift, change))
  const made = scenes.filter((change) => !there.includes(change) && sceneApplies(steps[change.step].lift, change))
  // an undo of which nothing is there any more
  if (!made.length && !there.length && scenes.some(({ only }) => only === 'same')) return { ...out, problem: 'scene_changed' }
  // two changes of one step are one
  const byStep = new Map()
  for (const change of made) byStep.set(change.step, [...(byStep.get(change.step) || []), change])
  for (const [index, changes] of byStep) for (const [path, step] of formsOf(row, index, places)) {
    if ('nodeIds' in step) out.where[`${path}.nodeIds`] = step.nodeIds
    const at = `${path}.lift`
    // a step with no lift yet gets a whole one: with no field to write there would be nothing there. (In a library copy the
    // scenes stand in the deck alone: the one that plays is what is changed.)
    if (changes.length > 1 || 'lift' in changes[0] || !cleanLift(step.lift)) {
      const lift = changes.reduce((now, change) => patchedLift(now, change), 'lift' in step ? step.lift : steps[index].lift)
      out.where[at] = step.lift ?? null
      if (lift) out.set[at] = lift; else if ('lift' in step) out.unset.push(at)
      continue
    }
    const { set, unset } = patchOf(changes[0], step.lift)
    // the last of a light takes the light with it: an empty one would stay on the step. It goes only while it is as it was read
    const light = unset.some((name) => name.startsWith('light.')) && !set.some(([name]) => name.startsWith('light.')) && !patchedLift(step.lift, changes[0]).light
    if (light) out.where[`${at}.light`] = step.lift.light
    for (const [name, value] of set) out.set[`${at}.${name}`] = value
    for (const name of light ? [...unset.filter((one) => !one.startsWith('light')), 'light'] : unset) out.unset.push(`${at}.${name}`)
  }
  return out
}
/** The same in memory: a row's forms with the scenes in them, as withLifts answers. */
export function withScenes(row, scenes) {
  const now = new Map()
  const steps = stepsOf(row)
  for (const change of numbered(steps, scenes)) if (change.step >= 0 && sceneApplies(steps[change.step].lift, change)) now.set(change.step, patchedLift(now.has(change.step) ? now.get(change.step) : steps[change.step].lift, change))
  return withLifts(row, [...now].map(([step, lift]) => ({ step, lift })))
}
/** Whole lifts (planned, turned on or off) as changes. */
export const liftScenes = (row, lifts) => { const steps = stepsOf(row); return lifts.filter(({ step }) => steps[step]).map(({ step, lift }) => ({ step, notes: stepKey(steps[step]), ...idField(steps[step]), lift: cleanLift(lift) })) }

/** The most steps a deck keeps. */
export const STEPS_MOST = 40
/** What an added scene does not take from the one before it: the way there, and how far its picture was moved out of the middle. */
const ADDED_WITHOUT = ['glide', 'off', 'x', 'y']
/** Whether another scene may come after this step: not on a title or on an ending without notes, and only while the deck has room. */
export const mayAddScene = (steps, index) => Boolean(steps?.[index]) && steps.length < STEPS_MOST && !steps[index].deep && !['title', 'cover'].includes(steps[index].layout) && (steps[index].layout !== 'finale' || [steps[index].nodeIds ?? []].flat().length > 0)
/** A row's forms with the step at `index` there twice, or (`gone`) without its second one, the speaker notes
 * along with it. sid: the name of the second one. → { viewpoints, deck?, direction?, speakerNotes? }, or null where it cannot be. */
export function withSceneAfter(row, index, { gone = false, sid = newStepId() } = {}) {
  const steps = stepsOf(row)
  if (gone ? !(index > 0 && steps[index] && sameNotes(steps[index], steps[index - 1])) : !mayAddScene(steps, index)) return null
  const place = placesInDirection(row)[index]
  const texts = notesForSteps(steps, row.speakerNotes)
  const change = (list, at) => [...list.slice(0, gone ? at : at + 1), ...(gone ? [] : [{ ...structuredClone(list[at]), ...(list[at].layout === 'finale' && { layout: 'overview' }), ...(stepId(list[at]) && { sid }), lift: patchedLift(list[at].lift, { unset: ADDED_WITHOUT }) }]), ...list.slice(at + 1)]
  return {
    viewpoints: change(row.viewpoints, index),
    ...(Array.isArray(row?.deck?.steps) && { deck: { ...row.deck, steps: change(row.deck.steps, index) } }),
    ...(place >= 0 && { direction: { ...row.direction, steps: change(row.direction.steps, place) } }),
    ...(row.speakerNotes?.length && { speakerNotes: withLeftOver(keepNotes(change(steps, index), gone ? texts.filter((_text, at) => at !== index) : texts.flatMap((text, at) => (at === index ? [text, ''] : [text]))), steps, row.speakerNotes) }),
  }
}

const sceneCopy = (step) => cleanLift(patchedLift(step?.lift, { unset: ADDED_WITHOUT }))
/** What the step at `index` is like, kept with the undo of the scene added there: its words, its time and its scene (`was`). */
export const madeAs = (row, index) => { const step = stepsOf(row)[index]; return { narrative: step?.[lineIn(step)] ?? '', ...carried(step, { narrative: lineIn(step) }), duration: step?.duration ?? TIME, lift: cleanLift(step?.lift) } }
/**
 * Whether anybody has worked on the scene added at `index`: it has speaker notes of its own, or in any form of the row other
 * words, another time or another scene than it was made with (`was`: madeAs) and than the step before it, whose copy it is.
 */
export function workedOn(row, index, was = null) {
  if (notesForSteps(stepsOf(row), row?.speakerNotes)[index]) return true
  const places = placesInDirection(row), form = ([path, step]) => [path.split('.')[0], step]
  const before = new Map(formsOf(row, index - 1, places).map(form))
  const scene = (lift) => JSON.stringify(cleanLift(lift))
  return formsOf(row, index, places).map(form).some(([name, step]) => {
    const first = before.get(name), time = (one) => one?.duration ?? TIME
    const words = [first, was].map((one) => one && wordsOf(one)), times = [first && time(first), was && time(was)], scenes = [first && scene(sceneCopy(first)), was && scene(was.lift)]
    return !words.includes(wordsOf(step)) || (Number.isFinite(step.duration) && !times.includes(step.duration)) || !scenes.includes(scene(step.lift))
  })
}

/** Whether somebody decided how this step plays: its scene set by hand, or 2D or 3D chosen for it alone. */
export const decided = (step) => { const lift = cleanLift(step?.lift); return Boolean(lift && (lift.set || lift.chosen)) }
/** Whether a talk is in 3D as a whole: a step of it was raised by a plan, not by somebody who asked for that step. */
const talkIn3D = (steps) => (Array.isArray(steps) ? steps : []).some((step) => liftedStep(step) && !decided(step))
/** What is asked again of a talk that was in 3D as a whole and is planned anew without it (liftApply.mjs), or null: 3D chosen step by step
 * is never asked of the whole talk. */
export const againIn3D = (before, after) => (talkIn3D(before) && !talkIn3D(after) ? { want: 'on', whole: true, kept: true } : null)
/** Whether 2D and 3D are only where somebody put them (or 3D was turned off): what plans that talk again raises no other step. */
export const saidStepByStep = (steps) => (Array.isArray(steps) ? steps : []).some((step) => cleanLift(step?.lift)) && !talkIn3D(steps)

/** What somebody decided about the steps of an earlier deck (`decided`), for the steps of a new one that show the same notes: the change for withLifts.
 * all: every scene of it. A deck made without the agent has only those somebody asked for, by hand or through an agent. */
export function keptScenes(before, after, how) {
  const { old, set, from } = keptFrom(before, after, how)
  return from.flatMap((at, step) => (set.includes(at) ? [{ step, lift: cleanLift(old[at].lift) }] : []))
}
/** The steps of an earlier deck somebody has in 3D that a new one has no step for: their notes are together on none of its. */
export function lostScenes(before, after) {
  const { old, set, from } = keptFrom(before, after)
  return set.filter((at) => liftedStep(old[at]) && !from.includes(at))
}
/** set: the steps of the earlier deck to keep; from: which of its steps each new one is, or -1. */
function keptFrom(before, after, { all = false } = {}) {
  const [old, steps] = [before, after].map((list) => (Array.isArray(list) ? list : [])), [was, kinds] = [kindsOf(old), kindsOf(steps)]
  const from = cameFrom(old, steps, { moved: true }).map((at, step) => (at >= 0 && sameNotes(old[at], steps[step]) ? at : -1))
  const set = old.flatMap((step, at) => { const lift = cleanLift(step?.lift); return lift && (all || decided(step)) && stepKey(step) ? [at] : [] })
  // one whose step is gone: the last step of its kind on those notes that has no scene, or the opening shot where only that shows them
  for (const at of set) if (!from.includes(at)) {
    const open = steps.flatMap((step, k) => (!set.includes(from[k]) && sameNotes(step, old[at]) && (kinds[k] === was[at] || (kinds[k] === 'opening' && from[k] < 0)) ? [k] : []))
    const k = open.filter((one) => kinds[one] === was[at]).at(-1) ?? open[0]
    if (k !== undefined) from[k] = at
  }
  return { old, set, from }
}

/**
 * The scenes of an earlier deck (`before`: its steps) in a new plan of the same slate (`row`: { viewpoints, deck?, direction? }):
 * keptScenes, and of a deck made without the agent (`all`) the scenes added after a step too, each after its step again, with
 * its own words and time: a plan knows nothing of them. → { row, scenes: how many of those somebody decided about are in it,
 * from: which step of the earlier deck each step is, or -1 }
 */
export function keptInPlan(before, row, { all = false } = {}) {
  const old = Array.isArray(before) ? before : [], kinds = kindsOf(old), plan = stepsOf(row)
  const added = all ? old.flatMap((step, at) => (isSecond(old, kinds, at) && decided(step) && step.layout === old[at - 1].layout ? [at] : [])) : []
  const own = old.flatMap((_step, at) => (added.includes(at) ? [] : [at])), steps = own.map((at) => old[at]), lifts = keptScenes(steps, plan, { all })
  let now = lifts.length ? { ...row, ...withLifts(row, lifts) } : row, scenes = lifts.filter(decided).length
  const from = cameFrom(steps, plan, { moved: true }).map((at, step) => (at >= 0 && sameNotes(steps[at], plan[step]) ? own[at] : -1))
  for (const at of added) {
    const after = from.indexOf(at - 1)
    if (after < 0) continue
    const list = stepsOf(now), next = list[after + 1], lift = cleanLift(old[at].lift)
    // (in it already: the page has put it there)
    if (from[after + 1] !== undefined && from[after + 1] < 0 && next.layout === list[after].layout && sameNotes(next, list[after]) && decided(next)) { from[after + 1] = at; scenes += 1; continue }
    const more = withSceneAfter(now, after)
    if (!more) continue
    now = { ...now, ...more }
    from.splice(after + 1, 0, at)
    now = { ...now, ...withLifts(now, [{ step: after + 1, lift }]) }
    now = withWords(now, after + 1, old[at], [...(wordsOf(old[at]) !== wordsOf(old[at - 1]) ? ['words'] : []), ...((old[at].duration ?? TIME) !== (old[at - 1].duration ?? TIME) ? ['time'] : [])], handOf(old[at]))
    scenes += 1
  }
  return { row: withNames(now, from.map((at) => stepId(old[at]))), scenes, from }
}

/**
 * The sequence the browser makes of a slate nobody planned, in 3D where the kept deck (`before`: its steps) is, and with the
 * scenes added there: Present makes that sequence anew each time (needsPlan), and a talk put in 3D is in 3D the next time too.
 * look: { deck?, direction? }, what the player composes it with. → { viewpoints, look } as given where there is nothing to keep.
 */
export function keepIn3D({ viewpoints, look }, before) {
  if (!look) return { viewpoints, look }
  const given = { viewpoints, ...(look.deck && { deck: look.deck }), ...(look.direction && { direction: look.direction }) }, { row } = keptInPlan(before, given, { all: true })
  return row === given ? { viewpoints, look } : { viewpoints: row.viewpoints, look: { ...look, ...(row.deck && { deck: row.deck }), ...(row.direction && { direction: row.direction }) } }
}

/** A row's forms with these names on their steps ('' where a step keeps its own, or has none). */
function withNames(row, names) {
  const places = placesInDirection(row), name = (list, namesOf) => list.map((step, at) => (namesOf(at) && namesOf(at) !== stepId(step) ? { ...step, sid: namesOf(at) } : step))
  if (!names.some((sid, at) => sid && [row.viewpoints?.[at], row.deck?.steps?.[at], row.direction?.steps?.[places[at]]].some((step) => step && stepId(step) !== sid))) return row
  return {
    ...row,
    ...(Array.isArray(row.viewpoints) && { viewpoints: name(row.viewpoints, (at) => names[at]) }),
    ...(Array.isArray(row.deck?.steps) && { deck: { ...row.deck, steps: name(row.deck.steps, (at) => names[at]) } }),
    ...(Array.isArray(row.direction?.steps) && { direction: { ...row.direction, steps: name(row.direction.steps, (at) => names[places.indexOf(at)]) } }),
  }
}
const sameNames = (a, b) => a.length === b.length && a.every((step, at) => stepId(step) === stepId(b[at]))
/** Steps of a direction in the order of the steps that play; one that plays nowhere stays behind the one it stood after. */
function inOrderOf(steps, played) {
  const at = steps.map((step) => placeOfId(played, stepId(step))), key = at.map((place, k) => (place >= 0 ? place : Math.max(-1, at.slice(0, k).findLast((one) => one >= 0) ?? -1)))
  if (key.every((one, k) => !k || key[k - 1] <= one)) return steps
  return steps.map((step, k) => [step, key[k], at[k] < 0, k]).sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[3] - b[3]).map(([step]) => step)
}
/**
 * A presentation's row with one list of steps in all the forms it is kept in, each step with its lasting name (step-ids.mjs):
 * the steps that play are the list, a style's deck has the same ones in the same order, the direction has its steps in that
 * order, and the speaker notes say which step they are for. Every row that is read, and every one that is saved, goes through
 * here. A row kept before that may have two different lists (planned anew by itself in the style it wears): what plays is its deck, and
 * the deck is what it keeps. fresh: it is being saved, and a step without a name gets a new one; wrote: its viewpoints are what was written, so the
 * deck is made from them; before: the steps it had, of which those that are gone go from the direction too.
 * → only the fields that change ({ viewpoints?, deck?: null where it is no deck of these steps, direction?, speakerNotes? })
 */
export function oneTalk(row, { fresh = false, wrote = false, before = null } = {}) {
  const points = Array.isArray(row?.viewpoints) ? row.viewpoints : [], played = Array.isArray(row?.deck?.steps) && row.deck.steps.length ? row.deck.steps : null
  if (!points.length && !played) return {}
  const same = (a, b) => (haveIds(a) && haveIds(b) ? sameNames(a, b) : a.length === b.length && a.every((step, at) => sameNotes(step, b[at])))
  let list = points, steps = played
  // (planned anew by the version before names, which kept the deck of the style it wears beside the new steps)
  if (played && !wrote && row.automatic === true && !haveIds(points)) list = played.map(plainStep)
  else if (played && !same(points, played)) {
    const from = cameFrom(played, points, { moved: true })
    if (wrote) steps = from.every((at) => at >= 0) && new Set(from).size === from.length ? from.map((at) => played[at]) : null
    else { const back = cameFrom(points, played, { moved: true }); list = played.map((step, at) => (back[at] >= 0 ? { ...points[back[at]], ...idField(step) } : plainStep(step))) }
  }
  // the names, one for each step in every form of it: what a step is, a deck says (a title, an ending, a closer look)
  const names = withIds(list.map((step, at) => ({ layout: steps?.[at].layout ?? step.layout, deep: steps?.[at].deep ?? step.deep, ...idField(steps?.[at]), ...idField(step) })), { fresh }).map(stepId)
  const named = (all) => (all.every((step, at) => stepId(step) === names[at]) ? all : all.map((step, at) => ({ ...step, sid: names[at] })))
  const out = {}, now = named(list)
  if (now !== row.viewpoints) out.viewpoints = now
  if (played) { const deck = steps && named(steps); if (!deck) out.deck = null; else if (deck !== row.deck.steps) out.deck = { ...row.deck, steps: deck } }
  if (Array.isArray(row.direction?.steps)) {
    const kinds = now.map((step, at) => ({ ...step, ...(steps?.[at].layout && { layout: steps[at].layout }), ...(steps?.[at].deep && { deep: true }) }))
    const own = row.direction.steps, places = haveIds(own) ? now.map((step) => placeOfId(own, step.sid)) : cameFrom(own, kinds, { moved: true })
    const asked = withIds(own.map((step, at) => (places.includes(at) && stepId(step) !== names[places.indexOf(at)] ? { ...step, sid: names[places.indexOf(at)] } : step)), { fresh, own: 'd' })
    const went = new Set((before || []).map(stepId).filter((sid) => sid && !names.includes(sid)))
    const left = went.size ? asked.filter((step) => !went.has(stepId(step))) : asked, ordered = inOrderOf(left, now)
    if (ordered !== own && ordered.length) out.direction = { ...row.direction, steps: ordered }
  }
  if (row.speakerNotes?.length) { const notes = namedNotes(now, row.speakerNotes); if (notes !== row.speakerNotes) out.speakerNotes = notes }
  return out
}
/** A deck's step as the steps of a presentation keep it. */
const plainStep = (step) => ({ nodeIds: step.nodeIds, narrative: step.narrative, duration: step.duration, ...carried(step, { narrative: 'narrative' }), ...liftField(step) })
/** Steps made again without names (a page opened before steps had them, a deck composed anew) with those of the steps they were. */
export function withNamesOf(before, steps) {
  if (!Array.isArray(steps) || !haveIds(before) || steps.some(stepId)) return steps
  const from = cameFrom(before, steps, { moved: true })
  return steps.map((step, at) => (from[at] >= 0 ? { ...step, sid: before[from[at]].sid } : step))
}

const TIME = 3200 // a step's, where none is set (presentationBake.mjs cameraDeck)
/** What is kept of a talk, step by step, with the newest words: a page writes them into `viewpoints`. */
function keptTalk(row) {
  const points = Array.isArray(row?.viewpoints) ? row.viewpoints : [], played = row?.deck?.steps
  // the same steps in both: the deck's say what each step is (a title, a closer look), the viewpoints' the words
  if (!points.length || !Array.isArray(played) || played.length !== points.length) return { kept: points.length ? points : stepsOf(row), played: null }
  return { kept: played.map((step, k) => said(step, points[k])), played }
}
/** A step with the words and the time of another form of it. */
const said = (step, from = {}) => ({ ...(typeof from.narrative === 'string' ? withLine(step, 'narrative', from) : step), ...(Number.isFinite(from.duration) && { duration: from.duration }) })
const HAND = ['words', 'time']
const handOf = (step) => HAND.filter((what) => Array.isArray(step?.hand) && step.hand.includes(what))
const byHand = (step, more) => { const { hand: _was, ...rest } = step, hand = HAND.filter((what) => handOf(step).includes(what) || more.includes(what)); return hand.length ? { ...step, hand } : 'hand' in step ? rest : step }
/** A row's forms with the words and the time (`what`) of `from` on the step at `index`. hand: a person wrote them. */
function withWords(row, index, from, what, hand = []) {
  if (!what.length) return row
  // (whether by hand is said of these words, not of those that stood there)
  const by = (step, more) => byHand({ ...step, hand: handOf(step).filter((one) => !what.includes(one)) }, more)
  const write = (step) => by({ ...(what.includes('words') ? withLine(step, 'narrative', from) : step), ...(what.includes('time') && Number.isFinite(from.duration) && { duration: from.duration }) }, hand)
  const change = (list) => list.map((step, k) => (k === index ? write(step) : step)), place = placesInDirection(row)[index]
  const caption = (step) => by(withLine(step, 'narrative' in step ? 'narrative' : 'caption', from), hand.filter((one) => one === 'words'))
  return {
    ...row, viewpoints: change(row.viewpoints), ...(row.deck && { deck: { ...row.deck, steps: change(row.deck.steps) } }),
    ...(place >= 0 && what.includes('words') && { direction: { ...row.direction, steps: row.direction.steps.map((step, k) => (k === place ? caption(step) : step)) } }),
  }
}
/** Where the kept talk shows the same notes several times in a row and the page knows of fewer: which of them each step it
 * sent is, by its scene and its words, in their order. (`from`: cameFrom, which goes by the notes there.) */
function amongTwins(kept, steps, from) {
  const out = [...from]
  for (let a = 0, b = 1; a < kept.length; a = b, b += 1) {
    while (b < kept.length && sameNotes(kept[b], kept[a])) b += 1
    const ours = from.flatMap((at, k) => (at >= a && at < b ? [k] : [])), room = b - a
    if (!ours.length || ours.length === room) continue
    const text = (step) => JSON.stringify(cleanLift(step.lift))
    const like = ours.map((k) => kept.slice(a, b).map((step) => (text(step) === text(steps[k]) ? 1 : 0) + (wordsOf(step) === wordsOf(steps[k]) ? 1 : 0)))
    // best[i][j]: the most that the steps from i on are like the kept ones from j on
    const best = Array.from({ length: ours.length + 1 }, (_no, i) => new Array(room + 1).fill(i === ours.length ? 0 : -Infinity))
    for (let i = ours.length - 1; i >= 0; i -= 1) for (let j = room - 1; j >= 0; j -= 1) best[i][j] = Math.max(best[i][j + 1], like[i][j] + best[i + 1][j + 1])
    for (let i = 0, j = 0; i < ours.length; j += 1) if (like[i][j] + best[i + 1][j + 1] === best[i][j]) { out[ours[i]] = a + j; i += 1 }
  }
  return out
}
/** Steps over the same notes that changed places: each is the one that says its words. (`from`: cameFrom, which goes by their order there) */
function byTheirWords(kept, steps, from) {
  const out = [...from], off = (k) => out[k] >= 0 && wordsOf(steps[k]) !== wordsOf(kept[out[k]])
  steps.forEach((step, k) => {
    if (!off(k) || !wordsOf(step)) return
    const j = out.findIndex((at, other) => other !== k && off(other) && sameNotes(kept[at], step) && wordsOf(kept[at]) === wordsOf(step) && sameNotes(kept[out[k]], steps[other]))
    if (j >= 0) [out[k], out[j]] = [out[j], out[k]]
  })
  return out
}
/** A step whose card has moved to another lane and whose words are others too: it is the one that stands between the same two
 * steps, where there are as many of them in both and they share a note. */
function inPlace(kept, steps, from) {
  const out = [...from], ids = (step) => [step?.nodeIds ?? []].flat().map(String)
  for (let k = 0; k < out.length; k += 1) {
    if (out[k] >= 0) continue
    let end = k; while (end < out.length && out[end] < 0) end += 1
    const [first, last] = [k ? out[k - 1] + 1 : 0, end < out.length ? out[end] : kept.length]
    if (last - first === end - k) for (let at = k; at < end; at += 1) { const was = first + at - k; if (!out.includes(was) && ids(kept[was]).some((id) => ids(steps[at]).includes(id))) out[at] = was }
    k = end
  }
  return out
}
/** Which kept step each of those a page sends is, or -1. */
const placesIn = (kept, steps) => placesById(kept, steps) ?? inPlace(kept, steps, byTheirWords(kept, steps, amongTwins(kept, steps, cameFrom(kept, steps, { moved: true }))))
/** Whether the step at `at` is one more scene of the one before it (withSceneAfter). A title, an opening shot, a closer look
 * and an ending are a style's own, no second scene of the step before them. */
const isSecond = (steps, kinds, at) => at > 0 && at < steps.length && Boolean(cleanLift(steps[at].lift)) && (!kinds[at] || kinds[at] === 'step') && sameNotes(steps[at], steps[at - 1])
/**
 * Which kept step each of a page's steps is, or -1 for a scene added on the page and not kept yet; null where they are not
 * the same talk: apart from added scenes, on either side, both have the same steps.
 */
export function talkPlaces(row, steps) {
  const { kept } = keptTalk(row), list = Array.isArray(steps) ? steps : [], each = list.map((_step, k) => k)
  const all = (alike) => kept.length === list.length && list.every((step, k) => alike(step, kept[k]))
  const named = placesById(kept, list)
  if (!named && all(sameNotes)) return each
  const from = named ?? amongTwins(kept, list, cameFrom(kept, list)), [was, now] = [kept, list].map(kindsOf)
  if (list.every((_step, k) => from[k] >= 0 || isSecond(list, now, k)) && kept.every((_step, at) => from.includes(at) || isSecond(kept, was, at) || (isSecond(kept, was, at + 1) && from.includes(at + 1)))) return from
  if (named) return null
  // (a note that is gone from the slate may be missing from a step here)
  const ids = (step) => [step?.nodeIds ?? []].flat().map(String)
  return all((a, b) => wordsOf(a) === wordsOf(b) || ids(a).some((id) => ids(b).includes(id))) ? each : null
}
/** Held steps ({ was: the kept step it is or -1, step }) with every scene the page has not heard of back at its step: one
 * made after it (withSceneAfter), or, where the page has the later one, the one before. off: the step that went, if any; a
 * scene made of it that nobody has touched goes with it, one that somebody worked on (worked(at)) stays, as `stayed` says. */
function withUnheard(kept, held, off, worked) {
  const out = [...held], kinds = kindsOf(kept), went = new Set(off ? [off.was] : []), stayed = []
  const known = (at) => went.has(at) || out.some(({ was }) => was === at)
  const second = (at) => isSecond(kept, kinds, at)
  const put = (at, beside, after) => { const place = out.findIndex(({ was }) => was === beside); if (place >= 0) out.splice(place + after, 0, { was: at, step: kept[at] }) }
  for (let at = 1; at < kept.length; at += 1) if (!known(at) && second(at)) {
    if (!went.has(at - 1)) put(at, at - 1, 1)
    else if (!worked(at)) went.add(at)
    // where its step was: after the last of those before it
    else { stayed.push(at); out.splice(out.findLastIndex(({ was }) => was >= 0 && was < at) + 1, 0, { was: at, step: kept[at] }) }
  }
  for (let at = kept.length - 2; at >= 0; at -= 1) if (!known(at) && second(at + 1) && !went.has(at + 1)) put(at, at + 1, 0)
  return { out, went, stayed }
}
/**
 * heldTalk where every step has its name: the kept steps, in the kept order, in the form the page has them. The step it wrote on
 * (`edited`) has its words and time, and stands after the step it was moved behind (edited.after: a name, or null for the
 * first place; not there, it was not moved). What the page has and the kept talk does not was taken off somewhere else, but for
 * a step without a name: the page made that one (notes added to the slate since), and it stays behind the one before it.
 */
function talkByNames(row, { kept, played }, steps, gone, edited, asSent) {
  const known = new Map(steps.map((step) => [stepId(step), step])), kinds = kindsOf(kept)
  let out = kept.map((step, was) => { const mine = known.get(stepId(step)); return { was, step: mine ? setLift(byHand({ ...(asSent ? mine : said(mine, step)), hand: undefined }, handOf(step)), cleanLift(step.lift)) : step } })
  const mine = edited && out.find(({ was }) => stepId(kept[was]) === stepId(edited))
  if (mine) mine.step = setLift(said(mine.step, edited), cleanLift(kept[mine.was].lift))
  if (mine && 'after' in edited) {
    out = out.filter((one) => one !== mine)
    // behind the step it was put after, or where that is gone, the nearest one before it that is there; and past its scenes the page has not heard of
    const list = [stepId(edited.after ? { sid: edited.after } : null), ...steps.slice(0, Math.max(0, placeOfId(steps, stepId(edited)))).map(stepId).reverse()]
    const sid = edited.after ? list.find((one) => one && out.some(({ was }) => stepId(kept[was]) === one)) : null
    let at = sid ? out.findIndex(({ was }) => stepId(kept[was]) === sid) + 1 : 0
    const to = kept[placeOfId(kept, sid)]
    while (to && !FRAME[to.layout] && at < out.length && !known.has(stepId(kept[out[at].was])) && isSecond(kept, kinds, out[at].was) && sameNotes(kept[out[at].was], to)) at += 1
    out.splice(at, 0, mine)
  }
  const went = new Set(), stayed = [], off = gone ? placeOfId(kept, stepId(gone)) : -1
  if (off >= 0) went.add(off)
  // a scene made of it that the page has not heard of goes with it, unless somebody has worked on it (a title and an ending have none)
  for (let at = off + 1; off >= 0 && !FRAME[kept[off].layout] && at < kept.length && isSecond(kept, kinds, at) && !known.has(stepId(kept[at])); at += 1) if (went.has(at - 1) && !workedOn(row, at)) went.add(at); else stayed.push(at)
  out = out.filter(({ was }) => !went.has(was))
  if (!played) steps.forEach((step, k) => {
    if (stepId(step)) return
    const behind = steps.slice(0, k).map((one) => out.findIndex((each) => each.step === one || (each.was >= 0 && stepId(one) && stepId(kept[each.was]) === stepId(one)))).findLast((at) => at >= 0) ?? -1
    out.splice(behind + 1, 0, { was: -1, step })
  })
  return { kept, played, went, stayed, out }
}
/** The steps a page sends, where some it made anew have no names: with those of the steps over the same notes that the others
 * leave, by their words, and where there are as many of them, in their order. */
function knownBy(kept, steps) {
  if (!haveIds(kept) || !isNamed(steps) || steps.every(stepId)) return steps
  const free = kept.filter((one) => placeOfId(steps, stepId(one)) < 0), names = new Map()
  const take = (which) => steps.forEach((step) => { if (stepId(step) || names.has(step)) return; const at = free.findIndex((one) => sameNotes(one, step) && which(one, step)); if (at >= 0) names.set(step, free.splice(at, 1)[0].sid) })
  take((one, step) => wordsOf(one) === wordsOf(step))
  const alike = (list, step) => list.filter((one) => sameNotes(one, step)).length, open = steps.filter((step) => !stepId(step) && !names.has(step)), even = new Set(open.filter((step) => alike(open, step) === alike(free, step)))
  take((_one, step) => even.has(step))
  return steps.map((step) => (names.has(step) ? { ...step, sid: names.get(step) } : step))
}
/** The steps a page sends, each with the kept step it is: { kept, played, out: [{ was, step }], went: the kept steps that go, stayed }. */
function heldTalk(row, sent, gone, edited = null, { asSent = false, up = false } = {}) {
  const talk = keptTalk(row), { kept, played } = talk, steps = knownBy(kept, Array.isArray(sent) ? sent : [])
  // (a page that says of a whole list that this is the talk now, and not what it changed, is taken at its word)
  if ((gone || edited || up) && haveIds(kept) && isNamed(steps)) {
    const at = edited && !stepId(edited) ? editedAt(steps, edited) : -1
    return talkByNames(row, talk, steps, gone, at >= 0 ? { ...edited, ...idField(steps[at]) } : edited, asSent)
  }
  const { held, off } = gone ? heldWithout(kept, steps, gone) : { held: heldOn(kept, steps, placesIn(kept, steps)) }
  // one step written on, or taken off: the page changed that one, and the words it has for the others may be old by now
  // (not where they are those of another step over the same notes the page has too: that one may stand here now)
  const here = new Set([...held, ...(off ? [off] : [])].map(({ was }) => was))
  const mine = edited && editedAt(steps, edited, true), twin = ({ was, step }) => kept.some((other, at) => at !== was && here.has(at) && sameNotes(other, step) && wordsOf(other) === wordsOf(step))
  if (!asSent && (edited ? mine >= 0 : gone)) for (const one of held) if (one.was >= 0 && (!edited || one.at !== mine) && !twin(one)) one.step = said(one.step, kept[one.was])
  const { out: all, went, stayed } = withUnheard(kept, held, off, (at) => workedOn(row, at))
  // in a style, a step that is not there any more was taken off elsewhere (a page sends no new ones of its own)
  const ours = all.filter(({ was }) => was >= 0), out = played && ours.length * 2 > all.length ? ours : all
  const has = new Map(out.map((one) => [one.was, one]))
  // the talk wears a style, or is planned anew, since the page read it: it stays as it is kept, with the page's words in it
  const behind = played && steps.length && !has.has(-1) && kept.some((_step, at) => !has.has(at) && !went.has(at))
  const held_ = behind ? kept.flatMap((step, was) => (went.has(was) ? [] : [has.get(was) ?? { was, step }])) : out
  // (sent without names: each has the one of the step it is)
  return { kept, played, went, stayed, out: held_.map((one) => (stepId(kept[one.was]) && stepId(one.step) !== stepId(kept[one.was]) ? { ...one, step: { ...one.step, sid: kept[one.was].sid } } : one)) }
}
/** Which of the steps a page sends is the one it wrote on (`at`: its place there, where the page says it), or -1. sure: also -1 where several could be. */
function editedAt(steps, edited, sure = false) {
  if (stepId(edited) && isNamed(steps)) return placeOfId(steps, edited.sid)
  const is = (step) => Boolean(step) && sameNotes(step, edited) && wordsOf(step) === wordsOf(edited), one = (step) => is(step) && step.duration === edited.duration
  if (is(steps[edited.at])) return edited.at
  return sure && steps.filter(one).length !== 1 ? -1 : steps.findIndex(sure ? one : is)
}
/** The same for whoever asks which one was written on, also where the page says it wrongly or several could be: the first then. */
export const stepWritten = (steps, edited) => editedAt(steps, edited)
/**
 * Whether a page from before steps had names moved a step of a talk that wears a style to a place the kept talk does not give
 * it: its list may have other steps than the style's deck, so where the step goes there cannot be said. read: the row's steps
 * as they were stored, which is what such a page has.
 */
export function movedUnsaid(row, read, sent, edited) {
  if (!keptTalk(row).played || isNamed(sent)) return false
  const there = (places) => places.filter((at) => at >= 0), before = there(cameFrom(read, sent, { moved: true }))
  if (before.every((at, k) => !k || at > before[k - 1])) return false
  const want = there(sentPlaces(row, sent)), got = heldPlaces(row, sent, null, edited).from
  return String(want) !== String(got.filter((at) => want.includes(at)))
}
/** Which step of the kept talk each step a page sends is, or -1. */
export const sentPlaces = (row, sent) => placesIn(keptTalk(row).kept, sent)
/** Whether the step a page wrote on (`edited`, one of those it sends) was taken off elsewhere in a talk that wears a style:
 * there is no step to keep its words on then. */
export function wroteOnGone(row, sent, edited) {
  const { kept, played } = keptTalk(row), k = Array.isArray(sent) && edited ? editedAt(sent, edited) : -1
  return (Boolean(played) || (haveIds(kept) && Boolean(stepId(edited)))) && k >= 0 && placesIn(kept, sent)[k] < 0
}
/** Where the steps a page sends were in the kept talk, for what goes with each of them (speaker-notes.mjs notesMoved):
 * { from: each kept step's index before, or -1, off: those that go, stayed: the scenes of the step taken off that stay, for
 * somebody worked on them and this page has not heard of them }. */
export function heldPlaces(row, sent, gone = null, edited = null, { up = false } = {}) {
  const { out, went, stayed } = heldTalk(row, sent, gone, edited, { up })
  return { from: out.map(({ was }) => was), off: [...went], stayed }
}
const heldOn = (kept, steps, from) => steps.map((step, k) => ({ was: from[k], at: k, step: from[k] < 0 ? step : setLift(step, cleanLift(kept[from[k]].lift)) }))

/**
 * The steps a page sends whole (publishing, or its words edited) with the lifts of the kept row: a lift is changed by its
 * own change alone, so a page that has not heard of one made elsewhere never puts the old one back, nor loses a scene
 * added there; and its own words are kept, whatever it has not heard of. gone: the step the page takes off, as it had it, with
 * its place there (`at`, from 0): only that one goes, with what was set on it, and no other step loses its scene, also one
 * that shows the same notes. edited: the one step it wrote on; the others keep the words they are kept with (asSent: not
 * yet, for whoever asks what the page itself says). up: it publishes; every change was saved as it was made, so the talk goes up
 * as it is kept. → the steps to keep
 */
export function heldSteps(row, sent, gone = null, edited = null, how = {}) {
  const { kept, played, out } = heldTalk(row, sent, gone, edited, how)
  // a step the page has not heard of, in the form of those it sent: a deck's own, or a plain one
  const plain = played && !sent?.some((step) => step?.box)
  // (a talk composed from its direction, with no deck of its own, says here what of a step was written by hand)
  return out.map(({ was, step }) => (plain && step === kept[was] ? row.viewpoints[was] : played || !edited || !kept[was]?.layout ? step : byHand(step, [...handOf(kept[was]), ...anew(kept[was], step)])))
}
/** What of a kept step is written anew. */
const anew = (was, step) => [...(typeof step.narrative === 'string' && wordsOf(step) !== wordsOf(was) ? ['words'] : []), ...(Number.isFinite(step.duration) && step.duration !== (was.duration ?? TIME) ? ['time'] : [])]
/**
 * What such a page changed, in the other forms the talk is kept in: a talk in a style plays its `deck`, and the next style is
 * made from its `direction`. The deck has the same steps in the same order then, with their words and times; the direction
 * has a caption that was written anew. Both say of a step what of it was written by hand (`hand`: 'words', 'time'), which
 * stays in another style and when the style is taken off (heldDeck). → { deck?, direction? }, only what changes
 */
export function heldLook(row, sent, gone = null, edited = null) {
  const { kept, played, out } = heldTalk(row, sent, gone, edited), look = {}
  if (played && out.length && out.every(({ was }) => was >= 0)) look.deck = { ...row.deck, steps: out.map((one) => setLift(byHand(said(played[one.was], one.step), anew(kept[one.was], one.step)), cleanLift(one.step.lift))) }
  if (Array.isArray(row?.direction?.steps)) {
    const steps = [...row.direction.steps], places = placesInDirection({ direction: row.direction, viewpoints: kept })
    for (const { was, step } of out) {
      const at = was < 0 ? -1 : places[was], key = 'narrative' in (steps[at] ?? {}) ? 'narrative' : 'caption'
      if (at >= 0 && typeof step.narrative === 'string' && wordsOf(step) !== wordsOf(kept[was]) && wordsOf(steps[at]) === wordsOf(kept[was])) steps[at] = byHand(withLine(steps[at], key, step), ['words'])
    }
    if (steps.some((step, k) => step !== row.direction.steps[k])) look.direction = { ...row.direction, steps }
  }
  return look
}
/** heldTalk for a page that took a step off: the talk as the page had it is held against the kept one, then the step goes. */
function heldWithout(kept, steps, { at: place, ...gone }) {
  const talk = (at) => { const list = [...steps.slice(0, at), gone, ...steps.slice(at)]; return { at, list, from: placesIn(kept, list) } }
  // a page of an earlier release does not say which of two steps on the same notes went: the place where most is as the
  // page had it, and of equal ones the place where no scene goes
  const like = ({ at, list, from }) => from.reduce((sum, was, k) => sum + (was < 0 ? 0 : (wordsOf(kept[was]) === wordsOf(list[k]) ? 1 : 0) + (JSON.stringify(cleanLift(kept[was].lift)) === JSON.stringify(cleanLift(list[k].lift)) ? 1 : 0)), 0) + (cleanLift(kept[from[at]]?.lift) ? 0 : 0.5)
  const twins = steps.flatMap((step, k) => (sameNotes(step, gone) ? [k, k + 1] : []))
  const { at, list, from } = Number.isInteger(place) && place >= 0 && place <= steps.length ? talk(place)
    : (twins.length ? twins : [steps.length]).map(talk).reduce((best, one) => (like(one) > like(best) ? one : best))
  const held = heldOn(kept, list, from), [off] = held.splice(at, 1)
  return { held, off }
}
/** Steps with one scene each: without those that show the notes and say the words of the step before them another way
 * (withSceneAfter). heldDeck puts them back after their steps, so where a list has room for so many steps they take none of
 * it. most: that room; while there are more, those with words of their own are left out too (they are in the talk's steps). */
export const oneSceneEach = (steps, most = Infinity) => {
  const less = (alike) => steps.filter((step, k) => !(k && cleanLift(step?.lift) && sameNotes(step, steps[k - 1]) && alike(step, steps[k - 1])))
  const each = less((step, before) => wordsOf(step) === wordsOf(before))
  return each.length > most ? less((step, before) => cleanLift(step.lift).set && step.layout === before.layout) : each
}
/** A deck's steps for a talk that was changed since they were made: in the order the kept steps have by now, a style's closer
 * looks behind the step they are of, and without the steps that were taken off. By names; without them, as they are. */
function inKeptOrder(row, kept, steps) {
  if (!haveIds(kept) || !isNamed(steps)) return steps
  const own = new Set((row?.direction?.steps || []).map(stepId)), groups = []
  for (const step of steps) if (step.deep && groups.length) groups.at(-1).push(step); else groups.push([step])
  const place = ([step]) => placeOfId(kept, stepId(step)), frame = ([step]) => Boolean(FRAME[step.layout])
  const there = groups.filter((group) => frame(group) || !stepId(group[0]) || place(group) >= 0 || own.has(stepId(group[0])))
  if (there.every((group) => frame(group) || place(group) < 0) || !there.length) return steps
  // (one the kept talk does not play stays behind the one it stands after)
  let last = -1
  const key = there.map((group) => { if (frame(group)) return group[0].layout === 'finale' ? Infinity : -2; if (place(group) >= 0) last = place(group); return last })
  const now = there.map((group, k) => [group, key[k], k]).sort((a, b) => (a[1] === b[1] ? a[2] - b[2] : a[1] - b[1])).flatMap(([group]) => group)
  return now.length === steps.length && now.every((step, k) => step === steps[k]) ? steps : now
}
/**
 * The same for a whole deck in place of the kept one, and the direction that goes with it, when a style is worn: every step
 * that comes from the kept talk has the lift it has there, those the style adds stay as they were sent, and one more scene
 * made of a step (withSceneAfter) that the sender knows nothing of comes after its step, in its own words. Words and times
 * written by hand (`hand`: heldLook) stay on their step, whatever the style or the original says there. → { deck, direction, left? },
 * left: the kept steps (from 0) whose scene found no room (STEPS_MOST)
 */
export function heldDeck(row, deck, direction = null) {
  const { kept } = keptTalk(row), ours = inKeptOrder(row, kept, deck.steps), from = cameFrom(kept, ours), kinds = kindsOf(kept), places = placesInDirection(row)
  const hand = kept.map((step, at) => handOf(byHand(step, handOf(row?.direction?.steps?.[places[at]])))), notes = () => notesForSteps(kept, row?.speakerNotes)
  let now = { viewpoints: ours, deck: { ...deck, steps: ours }, ...(direction && { direction }) }
  const put = (lifts) => { now = { ...now, ...withLifts(now, lifts) } }, left = []
  put(from.map((at, step) => (at < 0 ? { step, lift: ours[step].lift } : { step, lift: kept[at].lift })))
  from.forEach((at, step) => { if (at >= 0) now = withWords(now, step, kept[at], hand[at], hand[at]) })
  kept.forEach((step, at) => {
    // a title, an opening shot, a closer look and an ending are a style's own, over notes the talk's steps show too: one that is gone goes with its scene
    if (kinds[at] && kinds[at] !== 'step') return
    if (from.includes(at)) return
    // (what a style before left behind, as it made it)
    const worked = hand[at].length > 0 || Boolean(cleanLift(step.lift)?.set || notes()[at])
    if (styleMade(step) && !worked) return
    let one = at - 1
    while (kept[one]?.deep) one -= 1
    const lift = cleanLift(step?.lift), stands = one
    // by its name a step is known to be there, whatever was made of it since: the nearest one over the same notes is what it was made of (else one that shows them too)
    const framed = row?.deck?.steps?.find((other) => stepId(other) && stepId(other) === stepId(step) && other.box), mayBe = (k) => { const there = stepsOf(now)[from.indexOf(k)]; return Boolean(there) && !there.deep && !FRAME[there.layout] }
    if (stepId(step)) {
      const near = (shows) => kept.map((_one, k) => k).filter((k) => k !== at && mayBe(k) && shows(kept[k])).sort((a, b) => Math.abs(at - a) - Math.abs(at - b) || a - b)[0]
      const ids = [step.nodeIds ?? []].flat().map(String)
      one = near((other) => sameNotes(other, step)) ?? near((other) => { const has = [other.nodeIds ?? []].flat().map(String); return ids.length && ids.every((id) => has.includes(id)) }) ?? near(() => worked && framed) ?? -1
      // (somebody worked on it and nothing shows what it shows, so this style has no place for it: that is said, never silent)
      if (one < 0 && worked) left.push(at)
    }
    const after = from.indexOf(one)
    if (one < 0 || after < 0 || (!stepId(step) && (!lift || !sameNotes(step, kept[one]) || !(lift.set || wordsOf(step) === wordsOf(kept[one]))))) return
    // (the direction from before the style may still have it where it stood then: once is enough)
    if (stepId(step) && placeOfId(now.direction?.steps ?? [], step.sid) >= 0 && placesInDirection(now)[after] >= 0) now = { ...now, direction: { ...now.direction, steps: now.direction.steps.filter((other) => stepId(other) !== step.sid) } }
    const more = withSceneAfter(now, after, stepId(step) ? { sid: step.sid } : {})
    if (!more) { left.push(at); return }
    now = { ...now, ...more }
    from.splice(after + 1, 0, at)
    // (its own notes in its own frame, where the step beside it shows others)
    if (framed && !sameNotes(step, kept[one])) {
      const ids = [step.nodeIds].flat(), place = placesInDirection(now)[after + 1]
      const own = (list, k) => list.map((other, n) => (n !== k ? other : { ...other, nodeIds: step.nodeIds, ...(other.box && { box: framed.box }), ...(other.lit && { lit: ids }), ...(other.own && { own: [], hide: [...(other.hide ?? []), ...other.own] }) }))
      now = {
        ...now, viewpoints: own(now.viewpoints, after + 1), deck: { ...now.deck, steps: own(now.deck.steps, after + 1) },
        ...(place >= 0 && { direction: { ...now.direction, steps: own(now.direction.steps, place) } }),
      }
    }
    put([{ step: after + 1, lift }])
    // (the copy has the words of the step before it in this style: those it had of its own are its own here too)
    // (so are they where somebody wrote on the step before it since: that was written for that one)
    const beside = stepsOf(now)[after], own = (what, a, b) => (what === 'words' ? wordsOf(a) !== wordsOf(b) : (a.duration ?? TIME) !== (b.duration ?? TIME))
    now = withWords(now, after + 1, step, HAND.filter((what) => hand[at].includes(what) || own(what, step, kept[one]) || (handOf(beside).includes(what) && own(what, step, beside))), hand[at])
    // (it stands where it was put, which may be elsewhere by now: behind the last step before it that is no title or closer look here)
    const behind = kept.slice(0, stands + 1).findLastIndex((_one, k) => mayBe(k)), others = [...from.slice(0, after + 1), ...from.slice(after + 2)]
    // (behind a closer look where it stood behind one)
    const past = Boolean(kept[at - 1]?.deep) || /\.deep~*$/.test(stepId(kept[at - 1]))
    if (behind === one && !(past && stepsOf(now)[after + 2]?.deep)) return
    // (before every step that was there: after what the style opens with)
    const without = (list) => [...list.slice(0, after + 1), ...list.slice(after + 2)], there = without(stepsOf(now))
    let to = behind < 0 ? Math.max(0, others.findIndex((k, at) => k >= 0 && !FRAME[there[at].layout])) : others.indexOf(behind) + 1
    const move = (list) => { const rest = without(list); return [...rest.slice(0, to), list[after + 1], ...rest.slice(to)] }
    while (past && there[to]?.deep) to += 1
    now = { ...now, viewpoints: move(now.viewpoints), ...(now.deck && { deck: { ...now.deck, steps: move(now.deck.steps) } }) }
    from.splice(0, from.length, ...move(from))
  })
  now = withNames(now, from.map((at) => stepId(kept[at])))
  // (a step somebody has taken off since goes from the direction too: the next style would bring it back)
  if (haveIds(kept) && now.direction?.steps) {
    const there = new Set([...now.viewpoints, ...(row?.direction?.steps ?? [])].map(stepId)), steps = now.direction.steps.filter((step) => !stepId(step) || there.has(stepId(step)))
    if (steps.length && steps.length < now.direction.steps.length) now = { ...now, direction: { ...now.direction, steps } }
  }
  return { deck: now.deck, direction: now.direction ?? null, ...(left.length && { left }) }
}
/** The direction that goes with steps held so. */
export const heldDirection = (steps, direction) => (direction ? withLifts({ viewpoints: steps, direction }, steps.map((step, index) => ({ step: index, lift: step.lift }))).direction || direction : direction)

/** A step as visitors and people who follow along are sent it: without its name, and without who chose what of its scene. */
export function stepGivenOut({ sid: _name, hand: _hand, lift, ...step }) {
  if (!lift) return step
  const { set: _set, auto: _auto, chosen: _chosen, ...scene } = lift
  return { ...step, lift: scene }
}
