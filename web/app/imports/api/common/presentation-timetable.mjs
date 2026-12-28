// A presentation that plays by one clock (docs/presentation-timetable.md): when each step sets out and lands, what the words
// under the picture say, the scenes one can go to, the hands that replay how the slate was made, the music and its small sounds.
// It is kept on the presentation's row (`timetable`), beside its deck. Seconds everywhere. A step is named by its lasting name
// (step-ids.mjs), a note by its id: never by its words. Pure, and one file for both sides: the server takes, gives out and
// copies only what cleanTimetable makes, and the page asks again before it plays. Nothing in it is run: kinds the player
// knows, numbers in their range, plain words, all of them counted.
import { CALM, calmCues, stepsTooFast } from './presentation-calm.mjs'
import { cleanLift } from './presentation-lift.mjs'
import { stepId } from './step-ids.mjs'

export const TIMETABLE_VERSION = 1
export const TIMETABLE_MOST = Object.freeze({ seconds: 300, steps: 80, scenes: 40, captions: 200, hands: 6, cues: 600, drags: 60, points: 60, parts: 60, hits: 300, move: 8, chars: 65536, notes: 60, lists: 200, title: 60, words: 200, say: 300 })
/** The music a viewer may hear without an account is Slatebox's own (sound/score.mjs), never a made piece. */
export const TIMED_SCORES = Object.freeze(['first-light', 'low-tide', 'morning-walk', 'paper-lanterns'])
export const TIMED_PARTS = Object.freeze(['bed', 'bass', 'beat', 'top', 'dusk-bed', 'dusk-bass'])
export const TIMED_VOICES = Object.freeze(['rise', 'bloom', 'end', 'bell', 'key', 'low', 'paper', 'grain', 'knock', 'wood', 'pencil', 'type', 'air', 'fall'])
export const TIMED_FEELS = Object.freeze(['smooth', 'soft', 'swoop'])

const round = (v) => Math.round(v * 1000) / 1000
const num = (v, least, most) => (typeof v === 'number' && Number.isFinite(v) ? round(Math.min(most, Math.max(least, v))) : null)
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const idOf = (v) => (typeof v === 'string' && v.length > 0 && v.length <= 128 ? v : null)
const color = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null)
/** Plain words on one line: no control or direction characters, nothing that opens a tag. */
const words = (v, most) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : '')

// What each part of a cue may be; the ones after `?` may be left out. A cue with a part that is none of these is dropped.
const AT = 1e6
const place = (v) => (Array.isArray(v) && v.length >= 2 && v.length <= 3 ? [0, 1, 2].map((k) => num(v[k] ?? 0, -AT, AT)) : null)
const way = (points) => (v, t) => {
  if (!Array.isArray(v) || v.length < 2 || v.length > TIMETABLE_MOST.points) return null
  const all = v.map((p) => (Array.isArray(p) ? [t(p[0]), ...p.slice(1, points + 1).map((n) => num(n, -AT, AT))] : [null]))
  return all.every((p, k) => p.length > 1 && !p.includes(null) && (!k || p[0] >= all[k - 1][0])) ? all : null
}
const PART = {
  // (how a light goes out: from when, until when, and how much of it stays)
  rest: (v, t) => { const [from, to, level] = Array.isArray(v) ? v : [], a = t(from), b = t(to), left = num(level, 0, 1); return a !== null && b > a && left !== null ? [a, b, left] : null },
  dies: (v, t) => { const [from, to] = Array.isArray(v) ? v : [], a = t(from), b = t(to); return a !== null && b > a ? [a, b] : null },
  sent: (v, t, { at }) => { const sent = t(v); return sent !== null && sent > at ? sent : null },
  flicker: (v) => (v === true ? true : null), behind: (v) => (v === true ? true : null),
  to: (v, t, { at }) => { const to = t(v); return to !== null && to > at ? to : null },
  note: idOf, on: idOf,
  notes: (v) => (Array.isArray(v) && v.length > 0 && v.length <= TIMETABLE_MOST.notes && v.every(idOf) ? [...v] : null),
  // (a hand that was left out takes its cues along: nobody else's name comes on them)
  hand: (v, _t, { hands }) => (Number.isInteger(v) ? hands.get(v) ?? null : null),
  path: way(3), turn: way(1), place, start: place, by: place, color,
  r: (v) => num(v, 0, 1e4), long: (v) => num(v, 0, 1e4), wide: (v) => num(v, 0, 1e4), width: (v) => num(v, 0, 200),
  fall: (v) => num(v, 0, 1e4), strength: (v) => num(v, 0, 3), up: (v) => num(v, 0, 10), down: (v) => num(v, 0, 10), n: (v) => num(v, 0, 20),
  how: (v) => (['stand', 'soft', 'pop'].includes(v) ? v : null),
}
const KINDS = {
  hand: 'hand path', press: 'hand', type: 'note to', arrive: 'notes ? how', light: 'notes', drag: 'note hand to by', dot: 'note ? n hand', keep: 'note ? hand', chip: 'note hand to ? on',
  draw: 'note to', grow: 'place to ? start color width', cover: 'place to r color ? note by', cursor: 'note to', ask: 'note to ? sent hand', rays: 'place to color', burst: 'place to',
  glow: 'place to r ? up down strength path dies flicker behind', shaft: 'place to r ? long up down strength', shade: 'to ? up down strength', beam: 'place to turn ? long wide fall up down strength dies rest',
}
export const TIMED_KINDS = Object.freeze(Object.keys(KINDS))
const SHAPES = new Map(Object.entries(KINDS).map(([kind, text]) => { const [must, may = ''] = text.split('?').map((part) => part.trim().split(/\s+/).filter(Boolean)); return [kind, { must, may: may || [] }] }))

/**
 * What of a timetable can be played with these steps, or why none of it can.
 * raw: as it was sent, stored or copied; steps: the steps the presentation plays, in their order, each with its name
 * notes: the ids on the slate (a Set), where they are known: a cue on another one is left out
 * given: this is what a visitor was sent (forVisitors): their steps have no names, and one without a name is called by its place
 * → { timetable } or { problem }: one of PROBLEMS. Never half a timetable: a step that is missing, or one that sets out before the
 * last has landed, and the presentation plays by its steps, as every other one does.
 */
export function readTimetable(raw, steps, { notes = null, given = false } = {}) {
  if (!isObject(raw) || !Array.isArray(raw.steps)) return { problem: 'shape' }
  if (raw.v !== TIMETABLE_VERSION) return { problem: 'version' }
  let long = 0
  try { long = JSON.stringify(raw).length } catch { return { problem: 'shape' } }
  if (long > TIMETABLE_MOST.chars) return { problem: 'size' }
  const seconds = num(raw.seconds, 0, TIMETABLE_MOST.seconds)
  if (!seconds || seconds !== round(raw.seconds)) return { problem: 'seconds' }
  const names = (Array.isArray(steps) ? steps : []).map((step, k) => stepId(step) || (given ? String(k) : ''))
  if (!names.length || names.length > TIMETABLE_MOST.steps || names.length !== raw.steps.length || names.some((name, k) => !name || raw.steps[k]?.step !== name)) return { problem: 'steps' }
  const t = (v) => (typeof v === 'number' && v >= 0 && v <= seconds ? round(v) : null)
  const list = (value, most, one) => (Array.isArray(value) ? value.slice(0, most).map(one).filter(Boolean) : [])
  const inOrder = (all) => all.sort((a, b) => a.at - b.at)

  let last = 0
  const plays = []
  for (const [k, one] of raw.steps.entries()) {
    const from = t(one.from), to = t(one.to)
    // (a cut may come while the camera is still on its way: it is somewhere else at once)
    const cut = from !== null && from === to && k > 0 && from > plays[k - 1].from
    if (from === null || to === null || to < from || (from < last && !cut) || to - from > TIMETABLE_MOST.move || (!k && from !== 0)) return { problem: 'times' }
    last = to
    // how the camera goes on once it has landed: degrees a second round and up, and how much nearer a second
    const drift = Array.isArray(one.drift) ? [num(one.drift[0] ?? 0, -12, 12), num(one.drift[1] ?? 0, -4, 4), num(one.drift[2] ?? 0, -0.2, 0.5)] : null
    plays.push({ step: one.step, from, to, ...(TIMED_FEELS.includes(one.feel) && { feel: one.feel }), ...(drift && !drift.includes(null) && drift.some(Boolean) && { drift }), ...(k > 0 && one.stays === true && { stays: true }), ...wordsOf(one.words, seconds), ...tallOf(one.tall) })
  }

/** When a step's own words are read, [from, to] in seconds: without it they come and go with its moves. */
function wordsOf(span, seconds) {
  const [from, to] = Array.isArray(span) ? span.map((v) => num(v, 0, seconds)) : []
  return from != null && to != null && to > from ? { words: [round(from), round(to)] } : {}
}
  if (stepsTooFast(plays)) return { problem: 'fast' }
  const places = new Map(), hands = list(raw.hands, TIMETABLE_MOST.hands, (one, k) => {
    if (!isObject(one)) return null
    places.set(k, places.size)
    return { title: words(one.title, 24), color: color(one.color) || '#5b6470', ...(one.agent === true && { agent: true }) }
  })
  let drags = 0
  const cues = calmCues(plays, inOrder(list(raw.cues, TIMETABLE_MOST.cues, (one) => {
    const shape = isObject(one) ? SHAPES.get(one.kind) : null
    const at = t(one?.at ?? one?.path?.[0]?.[0])
    if (!shape || at === null) return null
    const out = { kind: one.kind, at }, by = { at, hands: places }
    for (const key of shape.must) { const value = PART[key](one[key], t, by); if (value === null) return null; out[key] = value }
    for (const key of shape.may) if (one[key] !== undefined) { const value = PART[key](one[key], t, by); if (value !== null) out[key] = value }
    if (notes && [out.note, out.on, ...(out.notes ?? [])].some((id) => id && !notes.has(id))) {
      const there = out.notes?.filter((id) => notes.has(id))
      if (!there?.length || out.note) return null
      out.notes = there
    }
    // (each is measured and moved in every picture: so many are a slow page's to bear)
    if (one.kind === 'drag' && (drags += 1) > TIMETABLE_MOST.drags) return null
    return out
  })))
  // (a caption or a scene whose words a board hides now has none: its place stays free)
  const captions = inOrder(list(raw.captions, TIMETABLE_MOST.captions, (one) => { const at = t(one?.at), to = t(one?.to), text = words(one?.text, TIMETABLE_MOST.words); return at !== null && to !== null && to > at && text ? { at, to, text } : null }))
  const scenes = inOrder(list(raw.scenes, TIMETABLE_MOST.scenes, (one) => {
    const at = t(one?.at), title = words(one?.title, TIMETABLE_MOST.title), text = words(one?.text, TIMETABLE_MOST.words)
    return at !== null && title ? { at, title, ...(text && { text }), ...goOf(one.go) } : null
  }))
  const score = TIMED_SCORES.includes(raw.music?.score) ? raw.music.score : null
  const parts = list(raw.music?.parts, TIMETABLE_MOST.parts, (one) => { const [name, from, to, db] = Array.isArray(one) ? one : []; return TIMED_PARTS.includes(name) && t(from) !== null && t(to) > t(from) ? [name, t(from), t(to), num(db ?? 0, -40, 6) ?? 0] : null })
  const hits = list(raw.hits, TIMETABLE_MOST.hits, (one) => { const [name, at, db, pitch] = Array.isArray(one) ? one : []; return TIMED_VOICES.includes(name) && t(at) !== null ? [name, t(at), num(db ?? 0, -40, 6) ?? 0, ...(typeof pitch === 'number' ? [num(pitch, 21, 108)] : [])] : null }).sort((a, b) => a[1] - b[1])
  const end = isObject(raw.end) ? { note: idOf(raw.end.note), title: words(raw.end.title, 32), text: words(raw.end.text, TIMETABLE_MOST.title) } : null, still = words(raw.still, TIMETABLE_MOST.words)
  return { timetable: {
    v: TIMETABLE_VERSION, seconds, steps: plays,
    ...(scenes.length && { scenes }), ...(captions.length && { captions }), ...(hands.length && { hands }), ...(cues.length && { cues }), ...(still && { still }),
    ...(end?.note && end.title && (!notes || notes.has(end.note)) && { end: { note: end.note, title: end.title, ...(end.text && { text: end.text }) } }),
    ...(score && parts.length && { music: { score, parts } }), ...(hits.length && { hits }),
  } }
}
/** What a step does differently on a screen held upright: how it is seen in 3D, what the camera holds, and what is out of sight there or not. */
const TALL_LIFT = ['turn', 'tilt', 'lens', 'near', 'x', 'y', 'light', 'space']
function tallOf(raw) {
  if (!isObject(raw)) return {}
  const lift = isObject(raw.lift) ? cleanLift(Object.fromEntries(TALL_LIFT.filter((key) => Object.hasOwn(raw.lift, key)).map((key) => [key, raw.lift[key]]))) : null
  const tall = { ...(lift && Object.keys(lift).length && { lift }), ...Object.fromEntries(TALL_LISTS.map((key) => [key, Array.isArray(raw[key]) ? [...new Set(raw[key].filter(idOf))].slice(0, TIMETABLE_MOST.lists) : []]).filter(([, ids]) => ids.length)) }
  return Object.keys(tall).length ? { tall } : {}
}
const TALL_LISTS = ['hold', 'hide', 'show']
/** Where a scene's button goes: only to pages everybody can open today, by a name the player knows. `say`: what Ask Slatebox has in its field there; nothing is sent. */
function goOf(go) {
  if (!isObject(go)) return {}
  const title = words(go.title, 32), say = words(go.say, TIMETABLE_MOST.say)
  if (go.to === 'slate') return { go: { to: 'slate', ...(title && { title }) } }
  return go.to === 'new' && title ? { go: { to: 'new', title, ...(say && { say }) } } : {}
}

/** The timetable alone, or null. */
export const cleanTimetable = (raw, steps, options) => readTimetable(raw, steps, options).timetable ?? null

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
