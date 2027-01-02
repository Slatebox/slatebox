// A second of a presentation with a timetable → what is on then. Pure: no page, no time of its own and no memory, so any second
// asked again, from anywhere, has the same answer. timetable: cleanTimetable's (imports/api/common/presentation-timetable.read.mjs).
import { calmCues, calmSteps } from '../../../../api/common/presentation-calm.mjs'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
/** The curve of the engine's own moves: a hand lands as softly as the camera does. */
export const ease = (u) => { const c = clamp(u); return c ** 3 * (10 - 15 * c + 6 * c * c) }
/** The last of a sorted list that has begun by t, or -1. */
const lastBegun = (list, t, of) => { let lo = 0, hi = list.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (of(list[mid]) <= t) lo = mid + 1; else hi = mid } return lo - 1 }
/**
 * Who is in the light of a step in 3D: `lit`, as the presenter says it, without what only lies over a note the step names (`named`) and
 * was taken for the ground it stands on: waves run on under an island, and the island is dark until its light. boxes: Map id → box, in the
 * order they are drawn. The presenter's rule for grounds: presentationDim.mjs.
 */
export function onTheirGround(lit, named, boxes) {
  if (!lit || !Array.isArray(named)) return lit
  const theirs = new Set(named.map(String)), order = new Map([...boxes.keys()].map((id, k) => [String(id), k])), at = (id) => boxes.get(id)
  const within = (a, b) => b.x >= a.x - 1 && b.y >= a.y - 1 && b.x + b.width <= a.x + a.width + 1 && b.y + b.height <= a.y + a.height + 1
  const held = (id) => { const a = at(id); return a ? [...theirs].filter((one) => one !== id && at(one) && within(a, at(one))) : [] }
  return lit.filter((id) => { if (theirs.has(id)) return true; const on = held(id); return !on.length || on.some((one) => order.get(one) > order.get(id)) })
}
/** What comes inside a step: how long that takes, in ms. A light that comes on a note, a drawing that is there. */
const COMES = { pop: 110, stand: 110, soft: 300 }, LIGHTS = 420, DRAWN = 120
/** A light that goes out stutters: two dips and it is gone, never more than two flashes in a second, for whoever can't bear them. */
const STUTTER = [1, 0.3, 0.9, 0.2, 0.6, 0]
const stutter = (u) => { const x = clamp(u) * (STUTTER.length - 1), n = Math.min(STUTTER.length - 2, Math.floor(x)); return STUTTER[n] + (STUTTER[n + 1] - STUTTER[n]) * (x - n) }
/** Along a list of [second, value…]: straight on from one to the next. */
const along = (list, t) => { const n = Math.max(0, Math.min(list.length - 2, lastBegun(list, t, (p) => p[0]))), a = list[n], b = list[n + 1], u = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0])) : 1; return a.slice(1).map((v, i) => v + (b[i + 1] - v) * u) }
/** The same with no corner in it, for a beam that turns: it goes through each angle at its second and stops softly at the last. */
function round(list, t) {
  const n = Math.max(0, lastBegun(list, t, (p) => p[0])), p = (i) => list[Math.max(0, Math.min(list.length - 1, i))], a = p(n), b = p(n + 1), long = b[0] - a[0]
  if (long <= 0) return a[1]
  const u = clamp((t - a[0]) / long), rate = (i) => (i >= list.length - 1 ? 0 : p(i + 1)[0] === p(i - 1)[0] ? 0 : (p(i + 1)[1] - p(i - 1)[1]) / (p(i + 1)[0] - p(i - 1)[0]))
  return (2 * u ** 3 - 3 * u * u + 1) * a[1] + (u ** 3 - 2 * u * u + u) * long * rate(n) + (3 * u * u - 2 * u ** 3) * b[1] + (u ** 3 - u * u) * long * rate(n + 1)
}
/** A step as a screen held upright has it, where its timetable says so: seen another way, holding other notes, with other ones out of sight. */
const upright = (step, { lift, hold, hide = [], show = [] }) => ({ ...step, ...(hold && { nodeIds: hold }), ...(step.lift && lift && { lift: { ...step.lift, ...lift } }), hide: [...new Set([...(step.hide ?? []).map(String), ...hide])].filter((id) => !show.includes(id)) })
/** A deck on a screen held upright: the player on a phone and a tall video both ask here. */
export const heldUpright = (deck, timetable) => ({ ...deck, steps: deck.steps.map((step, k) => (timetable.steps[k].tall ? upright(step, timetable.steps[k].tall) : step)) })
/** The last moments of a move, in seconds, in which its step's words come. */
const WORDS = 0.3
/** The drift begins as gently as the landing ends, and is gone again by the time the next move is in its stride. */
const SOFT = 0.35, GONE = 0.76

/** less: less motion asked for; room: how large things are on the screen, where it is known (presentation-calm.mjs calmCues). */
export function readFilm(timetable, { less = false, room = null } = {}) {
  const { seconds, steps, captions = [], scenes = [], hands: people = [] } = timetable
  const cues = calmCues(steps, timetable.cues ?? [], { less, room }), shown = less ? calmSteps(steps, seconds) : null
  const hands = cues.filter(({ kind }) => kind === 'hand').map((cue) => ({ ...cue, presses: cues.filter((one) => one.kind === 'press' && one.hand === cue.hand).map(({ at }) => at) }))
  const spans = cues.filter(({ to }) => to), stays = cues.filter(({ kind }) => kind === 'dot' || kind === 'keep'), lamps = cues.filter(({ kind }) => kind === 'glow' || kind === 'shaft' || kind === 'beam')
  /** What comes inside each step: a cue acts in the step that is on at its second, and is done in every later one. */
  const inside = steps.map(({ from }, k) => { const until = steps[k + 1]?.from ?? Infinity; return (at) => at > from + 0.001 && at < until - 0.001 })
  const comesIn = steps.map(({ from }, k) => cues.flatMap((cue) => {
    const { kind, at, to, notes, note, how = 'pop', by } = cue, ms = (second) => Math.round((second - from) * 1000)
    if (kind === 'arrive' && inside[k](at)) return [{ ids: notes, at: ms(at), ms: COMES[how], how }]
    if (kind === 'light' && inside[k](at)) return [{ ids: notes, at: ms(at), ms: LIGHTS, how: 'light' }]
    // (a drawing is there when its last line is; a chip, a dot when the hand lets go of it)
    if (kind === 'draw' && inside[k](to)) return [{ ids: [note], at: Math.max(0, ms(to) - DRAWN), ms: DRAWN, how: 'pop' }]
    if (kind === 'chip' && inside[k](to)) return [{ ids: [note], at: ms(to), ms: 60, how: 'pop' }]
    if (kind === 'drag' && inside[k](at)) return [{ ids: [note], at: ms(at), ms: Math.min(ms(to), Math.round(((steps[k + 1]?.from ?? seconds) - from) * 1000)) - ms(at), how: 'move', by: [by[0], by[1]] }]
    return []
  }))
  /** The notes whose words somebody types, or that a box takes the place of, in each step. */
  const quietIn = steps.map(({ from }, k) => { const until = steps[k + 1]?.from ?? Infinity; return cues.filter(({ kind, at, to }) => (kind === 'type' || kind === 'ask') && at < until && to > from).map(({ note, kind, to }) => ({ note, to, box: kind === 'ask' })) })
  /** calm: less motion asked for: a light is on or off, and a beam is at one place after the other, on none in between. */
  const lightsAt = (t, calm = false) => lamps.filter((one) => t >= one.at && t < one.to).map(({ kind, at, to, place, r: wide, up = 0.2, down = 0.2, strength = 1, path, dies, rest, flicker, behind, turn, long, wide: ends, fall }) => {
    let s = strength * Math.min(1, up ? (t - at) / up : 1, down ? (to - t) / down : 1)
    if (rest) s *= 1 - (1 - rest[2]) * clamp((t - rest[0]) / (rest[1] - rest[0]))
    if (dies && t >= dies[0]) s *= calm ? 0 : stutter((t - dies[0]) / (dies[1] - dies[0]))
    // (a fire: it breathes, and never flashes)
    if (flicker && !calm) s *= 0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.3)
    return { kind, place: path ? along(path, t) : place, strength: Math.max(0, s), ...(wide && { r: wide }), ...(long && { long }), ...(ends && { wide: ends }), ...(fall && { fall }), ...(behind && { behind }), ...(turn && { turn: calm ? turn[Math.max(0, lastBegun(turn, t, (p) => p[0]))][1] : round(turn, t) }) }
  })
  const starts = [...new Set([0, ...scenes.map(({ at }) => at)])]
  /** A step whose camera stays where the last one's is goes on as that one did. */
  const runs = steps.filter(({ stays }) => !stays)
  /** How far the camera has gone on by itself: [degrees round, degrees up, how much nearer (a power of e)]. */
  const swayAt = (t) => {
    const out = [0, 0, 0]
    // (what is left of the step before is on its way out; nothing of an older one)
    for (let k = lastBegun(runs, t, (one) => one.from), left = 2; k >= 0 && left; k -= 1, left -= 1) {
      const { to, drift } = runs[k], next = runs[k + 1]
      if (!drift || t <= to) continue
      const long = t - to, gone = long - SOFT * (1 - Math.exp(-long / SOFT))
      const keep = !next || t < next.from ? 1 : next.to > next.from ? 1 - ease((t - next.from) / ((next.to - next.from) * GONE)) : 0
      if (keep > 0) drift.forEach((rate, i) => { out[i] += rate * gone * keep })
    }
    return out
  }
  /** How strong a step's own words are at a second: 0 to 1, or null where they come and go with its moves. */
  const wordsAt = (k, t) => { const [from, to] = steps[k]?.words ?? []; return to === undefined ? null : (from > 0 ? clamp((t - from) / 0.25) : 1) * (to >= seconds ? 1 : clamp((to - t) / 0.2)) }
  return {
    /** The same one as this screen shows it. */
    seen: (how) => readFilm(timetable, how),
    timetable, seconds, steps, scenes, comesIn, quietIn, lightsAt, lit: lamps.length > 0,
    wordsAt,
    /** Whether the notes say all of it: nobody's hand, no word and no light of its own. */
    plain: !hands.length && !spans.length && !stays.length && !comesIn.some((all) => all.length),
    /** The scene a second is in, or -1. */
    sceneAt: (second) => lastBegun(scenes, second, ({ at }) => at),
    /** Whether the words of the step that is on are to be read: in their own time, or from its landing until the next one sets out. */
    spokenAt(t) { const { from, to, words } = steps[Math.max(0, lastBegun(steps, t, (one) => one.from))]; return words ? t >= words[0] && t < words[1] : t >= Math.max(from, to - WORDS) },
    /** Where Back goes: the start of this scene, or, near its start, the one before. */
    before: (second) => { const at = starts.filter((one) => one < second - 1.5); return at.length ? at.at(-1) : 0 },
    after: (second) => starts.find((one) => one > second + 0.05) ?? null,
    at(second) {
      const t = clamp(second, 0, seconds), step = shown ? shown[lastBegun(shown, t, (one) => one.from)].step : Math.max(0, lastBegun(steps, t, (one) => one.from)), { from, to } = steps[step]
      return {
        t, step, ms: (t - from) * 1000, long: (to - from) * 1000, moving: t < to, sway: swayAt(t),
        caption: captions.filter((one) => t >= one.at && t < one.to).at(-1)?.text ?? '',
        hands: hands.flatMap(({ hand, path, presses }) => {
          if (t < path[0][0] - 0.25 || t > path.at(-1)[0] + 0.25) return []
          const n = lastBegun(path, t, (p) => p[0]), a = path[Math.max(0, n)], b = path[Math.min(path.length - 1, n + 1)], u = b === a ? 1 : ease((t - a[0]) / (b[0] - a[0]))
          const [x, y, z = 0] = [1, 2, 3].map((i) => (a[i] ?? 0) + ((b[i] ?? 0) - (a[i] ?? 0)) * u)
          return [{ ...people[hand], hand, x, y, z, bow: Math.sin(Math.PI * u), strength: clamp((t - path[0][0]) / 0.25 + 1) * clamp((path.at(-1)[0] - t) / 0.25 + 1), pressed: Math.max(0, ...presses.map((at) => clamp(1 - Math.abs(t - at) / 0.12))) }]
        }),
        // (typed words stay the page's until the step ends: the slate's own come with the next one. The box of a sentence stays as long as its step's words do)
        cues: spans.flatMap((one) => {
          if (t < one.at) return []
          const share = clamp((t - one.at) / (one.to - one.at))
          if (one.kind === 'ask') { const k = lastBegun(steps, one.at, ({ from: begins }) => begins), seen = wordsAt(k, t) ?? (step === k ? 1 : 0); return seen > 0 ? [{ ...one, share, seen, step: k }] : [] }
          return t < one.to || (one.kind === 'type' && quietIn[step].some(({ note, to: end }) => note === one.note && end === one.to)) ? [{ ...one, share }] : []
        })
          // (a dot stays while its step does; what is suggested is there from the step's start until it is kept)
          .concat(stays.filter((one) => one.at >= from && one.at < (steps[step + 1]?.from ?? Infinity) && (one.kind === 'keep' || t >= one.at))),
      }
    },
  }
}
