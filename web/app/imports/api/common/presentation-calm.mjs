// How often the whole picture of a presentation with a timetable may change at once: at most three times in any one second, whatever
// changes it (a step, a darker moment, a light, a cover, a large note that comes), counted together. Flashes faster than that can set
// off a seizure (WCAG 2.3.1). Pure, and asked twice: where a timetable is cleaned (presentation-timetable.mjs), so nothing faster is
// saved or given out, and by the film (timed/film.mjs), which knows how large things are on the screen, so one that was stored
// before is calmed too, in the player and in every film made with it.

export const CALM = Object.freeze({ changes: 3, seconds: 1 })
/** What covers this much of the picture changes the picture. */
const WHOLE = 0.25
/** Two things this close are one change, in seconds. */
const ONE = 0.04
/** How much of the slate a picture shows where nobody knows it: the size of a few notes. */
const PICTURE = Object.freeze({ width: 800, height: 450 })
const LAMPS = new Set(['glow', 'shaft', 'beam'])
const NOTES = new Set(['arrive', 'light', 'draw', 'chip', 'drag', 'ask'])

/** Whether more of these moments (in order) lie within one second than may. */
const tooMany = (moments) => moments.some((at, k) => k >= CALM.changes && at - moments[k - CALM.changes] < CALM.seconds - 1e-9)
/** When a step changes the picture: halfway its move, or as the next one cuts in. */
const stepMoments = (steps) => steps.slice(1).map(({ from, to }, k) => Math.min((from + to) / 2, steps[k + 2]?.from ?? Infinity))
/** Whether the steps alone are faster than that: they can't be left out, so such a timetable is none. */
export const stepsTooFast = (steps) => tooMany(stepMoments(steps))

/** The moments a place that travels has crossed the picture once more. list: [second, value…]; by: how far that is. */
function crossings(list, by) {
  const out = []
  let gone = 0
  for (let k = 1; k < list.length; k += 1) {
    const [a, ...from] = list[k - 1], [b, ...to] = list[k], far = Math.hypot(...to.slice(0, 2).map((v, i) => v - from[i])) / by, first = Math.floor(gone) + 1
    // (more than anybody may see is enough to know)
    for (let n = first; n <= gone + far && out.length < 1000; n += 1) out.push(a + ((n - gone) / far) * (b - a))
    gone += far
  }
  return out
}
/** What a large light is without its stutter and its flicker: it goes out in one. */
function steady({ dies, flicker: _flicker, ...lamp }) {
  return dies ? { ...lamp, to: Math.min(lamp.to, dies[1]), down: Math.round(Math.max(0, Math.min(lamp.to, dies[1]) - Math.max(lamp.at, dies[0])) * 1000) / 1000 } : lamp
}
/** When a cue changes what it covers. */
function momentsOf(cue, picture) {
  const { kind, at, to = at } = cue, long = to - at
  if (kind === 'shade' || LAMPS.has(kind)) {
    const { up = kind === 'shade' ? 0.55 : 0.2, down = kind === 'shade' ? 0.8 : 0.2, rest, path, turn } = cue
    return [at + Math.min(up, long / 2) / 2, ...(rest ? [(rest[0] + rest[1]) / 2] : []), ...(path ? crossings(path, picture.width) : []), ...(turn ? crossings(turn, 180) : []), to - Math.min(down, long / 2) / 2]
  }
  if (kind === 'cover' || kind === 'rays') return [at, to]
  if (kind === 'grow') return [at + long / 2, to]
  return [kind === 'drag' || kind === 'draw' ? at + long / 2 : kind === 'chip' ? to : at]
}
/** How much of the slate a cue covers. boxOf(id): a note's { width, height }, or null; without it no note is known to be large. */
function areaOf({ kind, r, long, wide, note, notes, place, start = [0, 0], width = 8 }, boxOf) {
  if (kind === 'shade') return Infinity
  if (kind === 'cover') return Math.PI * r * r
  // (a glow is faint past half its reach, a beam past half its width)
  if (kind === 'glow') return Math.PI * ((r ?? 60) / 2) ** 2
  if (kind === 'shaft') return 2 * (r ?? 60) * (long ?? 400)
  if (kind === 'beam') return ((long ?? 400) * (wide ?? 200)) / 2
  if (kind === 'rays') return 3888
  if (kind === 'burst') return 11000
  if (kind === 'grow') return width * Math.hypot(place[0] - start[0], place[1] - start[1])
  return NOTES.has(kind) && boxOf ? [note, ...(notes ?? [])].reduce((sum, id) => { const box = id && boxOf(id); return sum + (box ? box.width * box.height : 0) }, 0) : 0
}

/**
 * The cues without what would change the whole picture too often; the same list back where nothing does. steps: the timetable's,
 * cleaned; cues in their order.
 * room: { frameOf(step) → what of the slate its picture shows, boxOf(id) }, where it is known (drive.mjs)
 * less: less motion asked for. Then nothing changes the whole picture but the steps: a large light is on for all of its step, and
 * a darker moment, a large cover and the coming of a large note are left out (the note is there from the start).
 */
export function calmCues(steps, cues, { room = null, less = false } = {}) {
  if (!cues.length) return cues
  const on = (t) => { let k = 0; while (steps[k + 1]?.from <= t) k += 1; return k }
  const known = cues.map((cue) => {
    let picture = null
    for (let k = on(cue.at); room && k <= on(cue.to ?? cue.at); k += 1) { const one = room.frameOf(k); if (one?.width > 0 && (!picture || one.width * one.height < picture.width * picture.height)) picture = one }
    picture ??= PICTURE
    return { cue, moments: momentsOf(cue, picture), share: areaOf(cue, room?.boxOf) / (picture.width * picture.height) }
  })
  // many small ones in the same moment are one large one
  const together = new Map(), slot = (t) => Math.round(t / ONE)
  for (const { moments, share } of known) if (share > 0) for (const at of new Set(moments.map(slot))) together.set(at, (together.get(at) ?? 0) + share)
  const large = ({ moments, share }) => share >= WHOLE || (share > 0 && moments.some((at) => together.get(slot(at)) + (together.get(slot(at) + 1) ?? 0) >= WHOLE))
  // a flicker is as large as all that flickers with it: one small lamp's is its own, whatever else comes as it comes
  const wild = known.filter(({ cue }) => LAMPS.has(cue.kind) && (cue.dies || cue.flicker)), flickers = ({ cue }) => wild.filter((one) => one.cue.at < cue.to && cue.at < one.cue.to).reduce((sum, { share }) => sum + share, 0) >= WHOLE
  let taken = stepMoments(steps)
  const seen = less ? calmSteps(steps, Infinity) : null
  const out = known.flatMap((one) => {
    if (!large(one)) return [one.cue]
    const cue = wild.includes(one) && flickers(one) ? steady(one.cue) : one.cue
    if (less) return LAMPS.has(cue.kind) ? still(cue, seen, on(cue.at), on(cue.to - 0.001)) : []
    // (a change that comes with another is no change of its own; two of one cue never are one)
    const shared = new Set(), fresh = (cue === one.cue ? one.moments : momentsOf(cue, room?.frameOf(on(cue.at)) ?? PICTURE)).filter((at) => { const k = taken.findIndex((t, i) => !shared.has(i) && Math.abs(t - at) <= ONE); if (k >= 0) shared.add(k); return k < 0 })
    const all = [...taken, ...fresh].sort((a, b) => a - b)
    if (tooMany(all)) return []
    taken = all
    return [cue]
  })
  return out.length === cues.length && out.every((cue, k) => cue === cues[k]) ? cues : out
}
/** A light that is on for as long as the steps it shines in (first to last) are seen, in one place: it comes and goes with them. Nothing where none of them is. seen: calmSteps. */
function still({ rest: _rest, path, turn, ...lamp }, seen, first, last) {
  const its = seen.filter(({ step }) => step >= first && step <= last)
  if (!its.length) return []
  const at = its[0].from, to = seen[seen.indexOf(its.at(-1)) + 1]?.from ?? Infinity
  return [{ ...lamp, at, to, up: 0, down: 0, ...(path && { place: path[0].slice(1) }), ...(turn && { turn: [[at, turn[0][1]], [at + 1, turn[0][1]]] }) }]
}

/** With less motion one picture goes into the next at most once a second: which step is shown from when, [{ step, from }], for steps that follow faster; the last one is there at the end. */
export function calmSteps(steps, seconds) {
  const out = [{ step: 0, from: 0 }], at = (t) => { let k = 0; while (steps[k + 1]?.from <= t) k += 1; return k }
  for (let k = 1; k < steps.length;) {
    const from = Math.min(seconds, Math.max(steps[k].from, out.at(-1).from + CALM.seconds)), step = at(from)
    out.push({ step, from }); k = step + 1
  }
  return out
}
