// A presentation as a film: when each step sets out and lands, how the camera goes on, and what is heard. Pure: the deck and a
// piece of music in, a timetable (docs/presentation-timetable.md) out, so the player that plays a timetable plays a film too.
// Every landing falls on a stroke of the music (sound/grid.mjs LANDS says where in a move it is seen to land), and nothing is ever
// shorter than it takes to read. A presentation that has its own timetable keeps it, to the millisecond.
import { cleanTimetable, TIMETABLE_MOST } from '../../../../api/common/presentation-timetable.read.mjs'
import { thingsOf, wholeAt } from '../sceneFrame.mjs'
import { landsAt, wayOf } from '../sound/grid.mjs'
import { SCORES } from '../sound/score.mjs'

export const FPS = 30
/**
 * The three shapes a video has. page: what the presenter is told its screen is; by: how many pixels one of those is.
 * clear: how much of the page no words stand in, from each edge. In a tall one that is what TikTok and YouTube Shorts lay their own
 * buttons and words over, by what each of them publishes (of 1080 x 1920: 240 and 288 at the top, 660 and 672 at the foot).
 */
export const SHAPES = Object.freeze({
  wide: Object.freeze({ id: 'wide', name: 'Wide', ratio: '16:9', about: 'YouTube, a page, a meeting', page: Object.freeze({ w: 960, h: 540 }), by: 2, clear: Object.freeze({ top: 64, foot: 35 }) }),
  tall: Object.freeze({ id: 'tall', name: 'Tall', ratio: '9:16', about: 'A phone, TikTok, Reels', page: Object.freeze({ w: 432, h: 768 }), by: 2.5, clear: Object.freeze({ top: 116, foot: 269 }) }),
  square: Object.freeze({ id: 'square', name: 'Square', ratio: '1:1', about: 'Posts in a feed', page: Object.freeze({ w: 720, h: 720 }), by: 1.5, clear: Object.freeze({ top: 64, foot: 47 }) }),
})
/**
 * A tall video has two uses: in an app that lays its buttons over it (SHAPES.tall), and sent to somebody who plays it on the whole
 * screen of a phone. That one is framed as Present frames a phone, on a page as wide as one.
 */
export const PHONE = Object.freeze({ ...SHAPES.tall, id: 'phone', page: Object.freeze({ w: 405, h: 720 }), by: 8 / 3, clear: Object.freeze({ top: 40, foot: 35 }) })
/** What a video is laid out for: one of the SHAPES, or 'phone'. */
export const layoutOf = (id) => (id === PHONE.id ? PHONE : SHAPES[id])
/** What TikTok and YouTube Shorts lay over a tall video, as each of them publishes it: the larger of the two at every edge. */
export const COVERED = [{ top: 0, left: 0, right: 0, height: '15%' }, { bottom: 0, left: 0, right: 0, height: '35%' }, { top: '43.75%', right: 0, width: '17.8%', height: '21.25%' }]
export const sizeOf = ({ page, by }) => ({ width: Math.round(page.w * by), height: Math.round(page.h * by) })

/** How long a move takes when nobody chose it, in seconds: longer than where a person waits for it, as a camera in the air goes. */
const USUAL = Object.freeze({ lift: 2, move: 1.9, settle: 1.6, flight: 1.25 })
/** A way this long (wayOf) goes back first and comes in again, and takes longer. */
const FAR = 0.9, FAR_SECONDS = 2.3
/** Reading: so long to find the words, so long for each. The least and the most a step stands, in seconds, whatever it says. */
const FIND = 0.8, WORD = 0.28, LEAST = 1.5, MOST = 12
/** A shorter film: read by somebody who reads quickly, and its moves nobody chose are quicker too. asked: so much of the time a step asks for. */
const QUICK = Object.freeze({ find: 0.45, word: 0.2, least: 0.9, asked: 0.7, moves: 0.72 })
/** While it stands the camera goes on round it, as far as this at the most: degrees a second and in all, and how much nearer. */
const ROUND = 3, ROUND_ALL = 13, NARROW = 0.45, NEARER = 0.014, NEARER_ALL = 0.06
/** (NARROW: so much of that in a tall or square film, where what stands at the side is soon out of the picture; and there the camera eases back, so that things come in at the edge and none goes) */
/** On the flat slate it only comes nearer, and so little that nothing at the edge leaves the picture. */
const FLAT = 0.008, FLAT_ALL = 0.025
/** After the last step: the last chord, with the closing picture over it when there is one, in seconds. */
export const CLOSING = 2
/**
 * What is too small to be read in a wide film is looked at, not read: long enough to see what it is, then on to what can be read. seen: its words
 * are readable at another step; only: they are nowhere, so it stands a little longer. In seconds, and with the wait for the music never over `most`.
 */
const LOOK = Object.freeze({ seen: 3, only: 4.4, most: 6 })
/** The same in a tall or a square film, where that is a whole board on a phone: shorter still, and the last one shorter yet. On a beat, and never under `least`. */
const GLANCE = Object.freeze({ most: 2.5, last: 2, least: 1 })
const BAR = 4
export const TOO_LONG = `A video can be ${TIMETABLE_MOST.seconds / 60} minutes long at most, and this presentation takes longer to read. Leave some of its steps out, and try again.`
export const TOO_MANY = `A video can have ${TIMETABLE_MOST.steps} steps at most, and this one would have more. Leave some of them out, and try again.`

const wordsIn = (text) => String(text ?? '').split(/\s+/).filter(Boolean).length
/**
 * Seconds a step stands: as long as it asks for, and never less than it takes to read. said: its words that can be read here
 * look: '' | 'seen' | 'only' (LOOK): it has words that can't. set: a person chose its time, so that is what it keeps.
 */
export function standsFor({ asked = 0, said = '', look = '', set = false }, move, shorter = false) {
  if (look && !set) return said ? Math.max(LOOK.seen, standsFor({ asked, said }, move, shorter)) : LOOK[look]
  const reads = said ? (shorter ? QUICK.find + QUICK.word * wordsIn(said) : FIND + WORD * wordsIn(said)) : 0, long = shorter ? asked * QUICK.asked : asked
  return Math.max(shorter ? QUICK.least : LEAST, Math.min(MOST, Math.max(long - move, reads)), Math.min(reads, 2 * MOST))
}
const kindOf = (was, is) => (is ? (was ? 'move' : 'lift') : was ? 'settle' : 'flight')
const shotOf = ({ box, lift }) => ({ frame: box, turn: lift?.turn ?? 0, tilt: lift?.tilt ?? 50 })

/**
 * steps: the deck's, as they are played (`lift` only on one that is seen in 3D); said: the words of each, to be read; looks: standsFor's `look` of each
 * score: a name in SCORES, or, with its notes in `piece` (scores/index.mjs loadScore), of any of ours; shorter: as short as it can be read; loop: the last step is the first one again, and the film ends as it gets there
 * → { timetable, seconds, moves: [{ step, kind, from, to, lands }], music: { score, piece, parts, phase } or null, hits, closes } or { problem, fits }
 *   closing: whether a closing picture comes over the last chord; short: a last step nobody can read makes the film shorter without one
 *   fits: it is too long, and a shorter one would not be. closes: when the last step has been read, and the closing begins. phase: how far into its bars the music is at second 0.
 */
export function planOf({ steps, said = [], looks = [], score = 'first-light', piece = SCORES[score] ?? SCORES['first-light'], narrow = false, shorter = false, loop = false, closing = true }) {
  if (!steps.length) return { problem: 'This presentation has no steps yet.' }
  if (steps.length > TIMETABLE_MOST.steps) return { problem: TOO_MANY, fits: false }
  const beat = 60 / piece.bpm, bar = BAR * beat, stroke = beat * piece.strokes
  const ways = steps.map((step, k) => {
    if (!k) return null
    const was = steps[k - 1], kind = kindOf(was.lift, step.lift), glide = step.lift?.glide ?? null, both = was.box && step.box
    if (glide?.cut) return { kind, long: 0, share: 1 }
    const way = both && kind === 'move' ? wayOf(shotOf(was), shotOf(step)) : 1, far = kind === 'move' && !glide?.feel && !glide?.ms && way > FAR
    const feel = glide?.feel ?? (far ? 'swoop' : undefined), long = glide?.ms ? glide.ms / 1000 : (far ? FAR_SECONDS : USUAL[kind]) * (shorter ? QUICK.moves : 1)
    return { kind, long, feel, share: landsAt(kind, feel, way) }
  })
  // the first landing in 3D is the music's own beginning of a round, else the first landing there is: the grid is counted from it
  const first = Math.max(1, ways.findIndex((way) => way?.kind === 'lift'))
  const line = (t, gap, from) => from + Math.ceil((t - from) / gap - 1e-6) * gap
  const needs = (k, move) => standsFor({ asked: (steps[k].duration || 0) / 1000, said: said[k], look: looks[k], set: Boolean(steps[k].hand?.includes('time')) }, move, shorter)
  /** Only looked at, at a time nobody chose. */
  const glance = (k) => Boolean(looks[k] && !said[k] && !steps[k].hand?.includes('time'))
  /** The latest moment on the music that is no later than `most`: a stroke, or a beat where no stroke is late enough. */
  const latest = (most, least, from, gaps) => gaps.map((gap) => from + Math.floor((most - from) / gap + 1e-6) * gap).find((t) => t >= least - 1e-6)
  const lay = (from) => {
    const out = [{ from: 0, to: 0, lands: 0 }]
    let stands = needs(0, 0)
    for (let k = 1; k < steps.length; k += 1) {
      const { long, share } = ways[k], brief = narrow && glance(k - 1), early = out[k - 1].to + (brief ? GLANCE.most : stands) + share * long
      let lands = from === null && k === first ? early : line(early, stroke, from ?? 0)
      if (brief && lands > early) lands = latest(early, early - GLANCE.most + GLANCE.least, from ?? 0, [stroke, beat]) ?? early
      else if (glance(k - 1) && lands - early + stands > LOOK.most) lands -= stroke
      out.push({ from: lands - share * long, to: lands + (1 - share) * long, lands })
      stands = needs(k, long)
    }
    return { at: out, over: out.at(-1).to + stands }
  }
  // (laid once to see when the first one lands, and once more with every other one counted from there; those before it too)
  let origin = first < steps.length ? lay(null).at[first].lands : 0, laid = lay(origin)
  if (first < steps.length && Math.abs(laid.at[first].lands - origin) > 1e-6) { origin = laid.at[first].lands; laid = lay(origin) }
  // (a film that begins again has its first picture for its last: it ends the moment the camera is there)
  // (where a whole bar more would be too long to look at what can't be read, it ends on a stroke within one)
  const again = loop && steps.length > 2, { to: last, lands: landed } = laid.at.at(-1), ends = [bar, stroke].map((gap) => line(laid.over, gap, origin))
  // (the last chord rings on over the last step where no closing picture comes: then it is struck as the camera lands, and the look is over with it)
  const short = narrow && !again && steps.length > 1 && glance(steps.length - 1)
  const closes = again ? last : short ? (closing ? latest(last + GLANCE.last, last + GLANCE.least, origin, [bar, stroke, beat]) ?? last + GLANCE.last : landed + Math.max(0, Math.ceil((last + GLANCE.least - CLOSING - landed) / beat - 1e-6)) * beat) : glance(steps.length - 1) && ends[0] - last > LOOK.most ? ends[1] : ends[0], seconds = Math.ceil((closes + (again ? 0 : CLOSING)) * FPS - 1e-6) / FPS
  if (seconds > TIMETABLE_MOST.seconds) return { problem: TOO_LONG, fits: !shorter && !planOf({ steps, said, looks, score, piece, narrow, shorter: true, loop, closing }).problem }
  const drift = (k) => {
    const stands = Math.max(0.001, (laid.at[k + 1]?.from ?? seconds) - laid.at[k].to), near = steps[k].lift ? [NEARER, NEARER_ALL] : [FLAT, FLAT_ALL]
    const nearer = Math.min(near[0], near[1] / stands)
    return steps[k].lift ? [(k % 2 ? 1 : -1) * Math.min(ROUND, ROUND_ALL / stands) * (narrow ? NARROW : 1), 0, narrow ? -nearer * NARROW : nearer] : [0, 0, nearer]
  }
  const names = steps.map((step, k) => (typeof step.sid === 'string' && step.sid ? step.sid : String(k)))
  // (a timetable keeps thousandths: a film that ends as its camera arrives must not arrive a third of one after its end)
  const end = Math.round(seconds * 1000) / 1000
  const timetable = cleanTimetable({ v: 1, seconds, steps: laid.at.map(({ from, to }, k) => ({ step: names[k], from: Math.min(Math.max(0, from), end), to: Math.min(to, end), ...(ways[k]?.feel && { feel: ways[k].feel }), drift: drift(k) })) }, steps, { given: true })
  if (!timetable) return { problem: 'This presentation could not be laid out as a video.' }
  const moves = laid.at.slice(1).map((one, i) => ({ step: i + 1, kind: ways[i + 1].kind, long: ways[i + 1].long, ...one }))
  return { timetable, seconds: timetable.seconds, moves, closes, again, short, asked: steps.reduce((sum, { duration }) => sum + (duration || 0) / 1000, 0), ...heard({ piece, score, moves, origin, closes, bar, again, lifts: ways.some((way) => way?.kind === 'lift') }) }
}

/** On its way to a scene set by hand, what that is about is in the picture after so many seconds at the latest; and so many it takes once a move that was slower is made shorter. */
export const LATE = 1.25, IN_SIGHT = 1.15
/** All of what these say a step is about, as one rectangle, and how much of that is in the picture. notes: film.stands' or steadied's, with the picture's size. */
export function inPicture(notes, { w, h }) {
  // (a card with its words, or a board with what is on it: that card, that board)
  const boxes = notes.map(({ id, box }) => ({ id, ...box })), own = thingsOf(boxes), things = new Set((own.length ? own : thingsOf(boxes, true)).map(({ id }) => id)), all = notes.filter(({ id }) => things.has(id))
  if (!all.length) return 0
  const left = Math.min(...all.map((r) => r.left)), top = Math.min(...all.map((r) => r.top)), right = Math.max(...all.map((r) => r.right)), bottom = Math.max(...all.map((r) => r.bottom))
  return (Math.max(0, Math.min(right, w) - Math.max(left, 0)) * Math.max(0, Math.min(bottom, h) - Math.max(top, 0))) / Math.max(1e-6, (right - left) * (bottom - top))
}
/**
 * A move after which what the step is about comes into the picture too late, made shorter by as much. It lands on the same moment of the music.
 * move: { from, to, lands }; seen(second): whether it is in the picture then → { from, to, long }, or null: it is soon enough
 */
export function sooner({ from, to, lands }, seen) {
  if (to - from <= LATE || seen(from + LATE)) return null
  let early = from + LATE, late = to
  for (let round = 0; round < 6; round += 1) { const mid = (early + late) / 2; if (seen(mid)) late = mid; else early = mid }
  const by = IN_SIGHT / (late - from), way = { from: lands - (lands - from) * by, to: lands + (to - lands) * by }
  return { ...way, long: way.to - way.from }
}
/** The same move from now on: way: sooner's. Its step is on its way then, and its air is heard then. */
export function shorten({ timetable, hits, moves }, move, { from, to, long }) {
  const was = airOf(move), air = hits.find(([kind, at]) => kind === 'air' && at === was)
  if (air) air[1] = airOf({ from, long })
  Object.assign(timetable.steps[move.step], { from, to }); Object.assign(move, { from, to, long })
}

/**
 * What somebody would call these notes: by their own words, else by the words that fill them, else by the name of their drawing, else by
 * what is on them. Each once.
 * notes: the slate's; ids → [words]
 */
export function calledBy(notes, ids) {
  const all = notes.map(({ options }) => options).filter(Boolean), by = new Map(all.map((one) => [String(one.id), one]))
  const wordsOf = ({ text }) => (/[\p{L}\p{N}]/u.test(text || '') ? String(text).replace(/\s+/g, ' ').trim() : ''), size = ({ width, height }) => width * height
  const short = (text) => (text.length > 40 ? `${text.slice(0, 38).trimEnd()}…` : text)
  const on = (a, b) => a !== b && a.xPos >= b.xPos - 1 && a.yPos >= b.yPos - 1 && a.xPos + a.width <= b.xPos + b.width + 1 && a.yPos + a.height <= b.yPos + b.height + 1
  const called = (one) => {
    const said = all.filter((other) => wordsOf(other) && on(other, one)).sort((a, b) => b.fontSize - a.fontSize || size(b) - size(a))[0], words = said ? short(wordsOf(said)) : ''
    return wordsOf(one) || (words && size(said) > size(one) / 4 ? words : '') || one.shapeRef?.name || (words ? `what is under “${words}”` : 'a drawing')
  }
  return [...new Set(ids.map((id) => by.get(String(id))).filter(Boolean).map(called).map((text) => (text.startsWith('what is under “') ? text : short(text))))]
}

/** Other ways to go on, tried one after the other: round as planned, the other way, half as far, or not at all; and nearer, or back. */
const GOES = [[1, 1], [-1, 1], [1, -1], [-1, -1], [0.5, -1], [-0.5, -1], [0, 1], [0, -1]]
/**
 * How the camera goes on while a step stands, so that nothing the step is about leaves the picture meanwhile. seconds: how long it stands
 * stands(sway): what it is about, the camera gone on so far: [{ id, box, left, top, right, bottom }]; page: { w, h }
 */
export function steadied(drift, seconds, stands, page) {
  const first = stands([0, 0, 0]), things = new Set(thingsOf(first.map(({ id, box }) => ({ id, ...box })), true).map(({ id }) => id))
  const held = first.filter((one) => things.has(one.id) && wholeAt(one, page)).map(({ id }) => id)
  const holds = (to) => [0.5, 1].every((share) => { const at = new Map(stands(to.map((rate) => rate * seconds * share)).map((one) => [one.id, one])); return held.every((id) => wholeAt(at.get(id), page)) })
  return GOES.map(([round, near]) => [drift[0] * round, drift[1], drift[2] * near]).find(holds) ?? [0, 0, 0]
}

/** When the air of a move is heard: it is loudest in the middle of its 1.6 seconds, as the camera is quickest in the middle of its way. */
const airOf = ({ from, long }) => Math.max(0, from + long * 0.42 - 0.8)
/** What is heard: the music enters part by part as the film goes, and each move has its air and its landing. */
function heard({ piece, score, moves, origin, closes, bar, again, lifts }) {
  const round = 4 * bar, phase = ((-origin % round) + round) % round, at = (k) => moves[Math.min(k, moves.length - 1)]?.lands ?? 0
  const parts = [['bed', 0, closes + 0.4, 0]]
  if (moves.length) parts.push(['bass', at(0), closes, 0])
  if (moves.length > 1) parts.push(['beat', at(1), closes, -1])
  if (moves.length > 3) parts.push(['top', at(Math.ceil(moves.length * 0.35)), closes, -2])
  const hits = [], bells = piece.bells
  let risen = false
  for (const [i, { kind, long, from, lands }] of moves.entries()) {
    if (kind === 'lift' && !risen) {
      risen = true
      if (lands >= bar) hits.push(['rise', lands - bar, 0])
      hits.push(['bloom', lands, 0])
      continue
    }
    if (long) hits.push(['air', airOf({ from, long }), kind === 'flight' ? -13 : -8])
    hits.push(kind === 'settle' ? ['low', lands, -9, piece.chords[0].bass] : ['bell', lands, lifts && kind !== 'flight' ? -9 : -12, bells[i % bells.length]])
  }
  if (!again) hits.push(['end', closes, 0])
  return { music: { score, piece, parts, phase }, hits }
}

/** A presentation with a timetable of its own is played by it, to its end; a closing picture comes after it, on a picture's edge. */
export function planOwn(timetable, { closing = true } = {}) {
  const closes = timetable.seconds, seconds = Math.ceil((closes + (closing ? CLOSING : 0)) * FPS - 1e-6) / FPS
  return { timetable, seconds, closes, music: timetable.music ? { ...timetable.music, phase: 0 } : null, hits: timetable.hits ?? [], moves: timetable.steps.slice(1).map(({ from, to }, i) => ({ step: i + 1, from, to })) }
}
