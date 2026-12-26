// When a move is seen to land, and how that moment and the music's beat meet. Pure: numbers in, numbers out. Times are
// milliseconds on whatever clock the caller has.
//
//   meet(move, grid)    live: somebody pressed. The move sets out at once, whatever the music does. Either the music
//                       begins its bar where the camera lands (no beat is heard yet), or the move is made a little longer
//                       or shorter so that it lands on the beat that is heard. A length or a feel a person chose for the
//                       scene is theirs: that move is never changed, and its landing is where its own easing has it.
//   onBeats(film, grid) a film: everything is known, so each stop is held a little longer until the next arrival is on a
//                       stroke of the music, a beat on which it does something. Never shorter: reading time is a promise.

/** Where in a move it is seen to land, as a share of its length: the notes stand (or lie), or the camera is there, at 95%. From the engine's windows.ts; sound-grid.test.mjs holds the two together. `flight` is a step of the live stage across the flat slate, `slide` one over the slate's drawing (BasePresent.jsx, its own easing). */
export const LANDS = Object.freeze({ lift: 0.59023, move: 0.61617, settle: 0.76752, flight: 0.77, slide: 0.72615 })
/** How much shorter or longer the music may make a move, as a share of its usual length; what it never makes shorter than this, in ms; and the longest flight across the flat slate (livePresenter.mjs FLIGHT_MAX_MS). */
export const GIVE = 0.15
export const LEAST_MS = 800
const MOST_FLIGHT = 969
/** How short and how long a move nobody chose a length for may become, in ms. `alone`: a step that rises by itself after a flat landing may not end later than it does without music. */
export const stretch = (kind, usual, alone = false) => [Math.min(usual, Math.max(LEAST_MS, usual * (1 - GIVE))), alone ? usual : Math.max(usual, Math.min(usual * (1 + GIVE), kind === 'flight' || kind === 'slide' ? MOST_FLIGHT : Infinity))]

/** The engine's own easing (slateboxjs src/solid/view/stage/windows.ts; sound-grid.test.mjs holds the two together): its curve, the part of a move in which the camera is on its way, and what each feel does to it. */
const curve = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u ** 3 * (10 - 15 * u + 6 * u * u))
const WAYS = { lift: [0.14, 0.76], move: [0, 0.76] }
/** Soft sets out quickly and lands slowly: when its clock says `u`, as a share of the time. */
const SOFT = 1.8
/** A swoop goes back on the way and comes in again, over the first part of the move: how much larger it shows, at most, and that much less on a way shorter than 1. */
const SWOOP = { until: 0.8, much: 0.35 }
/** When, as a share of a move, that much of it is over at the feel it has. */
export const reaches = (feel, u) => (feel === 'soft' ? 1 - (1 - u) ** (1 / SOFT) : u)
/** How far a move goes, as the engine measures it for a swoop: 1 is a doubling in size, or a turn of 120 degrees. From one shot to the next. */
export function wayOf(from, to) {
  if (!from?.frame || !to?.frame) return 1
  const [a, b] = [from.frame, to.frame], turn = ((((to.turn || 0) - (from.turn || 0)) % 360) + 540) % 360 - 180
  const across = Math.hypot(b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2)
  return Math.abs(Math.log2(b.height / a.height)) + (1.2 * across) / a.height + (Math.abs(turn) + Math.abs((to.tilt || 0) - (from.tilt || 0))) / 120
}
/**
 * Where in a move it is seen to land, as a share of its length, at the feel somebody chose for it. A swoop is there when no more than 5% of
 * the way is left, and what it still has to come in counts as way too.
 */
export function landsAt(kind, feel = 'smooth', way = 1) {
  if (feel === 'soft') return reaches(feel, LANDS[kind])
  if (feel !== 'swoop' || !WAYS[kind]) return LANDS[kind]
  const [from, to] = WAYS[kind], goes = Math.max(way, 0.01), much = SWOOP.much * Math.min(1, goes)
  const left = (u) => { const v = Math.min(1, u / SWOOP.until); return 1 - curve((u - from) / (to - from)) + Math.log2(1 + much * 16 * v * v * (1 - v) ** 2) / goes }
  let [before, after] = [LANDS[kind], SWOOP.until]
  if (left(before) <= 0.05) return before
  for (let k = 0; k < 24; k += 1) { const middle = (before + after) / 2; if (left(middle) > 0.05) before = middle; else after = middle }
  return after
}
/** The slowest and the quickest music a move can always meet, in beats a minute. */
export const TEMPO = Object.freeze([88, 120])

/** A landing this near a beat, in ms, is on it: nobody hears them apart. */
const ON_BEAT = 30

/** The nearest line of a grid { first, beat } to `t`; every `step` beats there is one. */
export const nearest = (grid, t, step = 1) => { const gap = grid.beat * step; return grid.first + Math.round((t - grid.first) / gap) * gap }
/** The next line at or after `t`. */
export const next = (grid, t, step = 1) => { const gap = grid.beat * step; return grid.first + Math.ceil((t - grid.first) / gap - 1e-6) * gap }

/**
 * A move that sets out at `at` and would take `usual`. grid: { first, beat } when a beat is heard, else null.
 * chosen: a person chose its length or its feel, so it takes exactly `usual`; then it is on the beat only when it happens to be.
 * → { ms, hit, by }: how long it takes, when it lands, and who gave way: 'music' (begin a bar at `hit`), 'move' (it lands
 * on a beat that is already there), or 'none' (no beat could be reached: it lands where it always did).
 */
export function meet({ kind, at, usual, alone = false, chosen = false, feel, way }, grid = null) {
  const share = landsAt(kind, feel, way), hit = at + share * usual
  if (!grid) return { ms: usual, hit, by: 'music' }
  if (chosen) return { ms: usual, hit, by: Math.abs(nearest(grid, hit, 0.5) - hit) <= ON_BEAT ? 'move' : 'none' }
  const [least, most] = stretch(kind, usual, alone)
  const [from, to] = [at + share * least, at + share * most]
  // on a beat or halfway to the next; where neither can be reached a quarter of a beat is there
  const near = (part) => { const line = nearest(grid, hit, part), gap = grid.beat * part; return [line, line - gap, line + gap].find((t) => t >= from - 1e-6 && t <= to + 1e-6) }
  const found = near(0.5) ?? near(0.25)
  return found === undefined ? { ms: usual, hit, by: 'none' } : { ms: Math.min(most, Math.max(least, (found - at) / share)), hit: found, by: 'move' }
}

/** The last chord of a film's own music is heard for at least this long, in seconds. */
const CHORD = 1.6
/** Where the camera's own way in a film is 95% done, when nothing else moves with it. */
const WAY = 0.81074
/** The film with its rise, and its way back to flat, as long as it takes for the notes to stand (or lie) at the moment the camera is there: one landing, not two. */
export function together(film) {
  const { beats, casts } = film
  let was = 0
  return { ...film, casts: casts.map((one, k) => {
    const kind = one.rise === was ? null : one.rise ? 'lift' : 'settle', stop = beats.find(({ at, travel }) => travel && Math.abs(at - travel - one.at) < 1e-3)
    was = one.rise
    if (!kind || !stop) return one
    const room = (casts[k + 1]?.at ?? film.seconds) - one.at
    return { ...one, ms: Math.min(room, (WAY * stop.travel) / LANDS[kind]) * 1000 }
  }) }
}

/** What a film's camera does, in order: each way from one stop to the next, with the moment it is seen to land. In seconds, as a film is. */
export function landings({ beats, casts }) {
  return beats.slice(1).map((stop, k) => {
    const at = stop.at - stop.travel
    const cast = casts.find((one) => Math.abs(one.at - at) < 1e-3)
    const was = casts.filter((one) => one.at < at - 1e-3).at(-1)?.rise ?? 0
    const up = cast ? cast.rise : was
    const kind = up === was ? (up ? 'move' : 'flight') : up ? 'lift' : 'settle'
    // light, height and depth change with the cast; everything else is the camera's own way
    const [ms, share] = kind === 'lift' || kind === 'settle' ? [cast.ms / 1000, LANDS[kind]] : [stop.travel, WAY]
    return { stop: k + 1, kind, shot: stop.shot, at, seconds: ms, hit: at + share * ms }
  })
}

/**
 * A film (slateboxjs/solid/film: { beats, casts, captions, fps … }) with each arrival on a stroke. The first rise is the
 * music's own beginning, so its camera stays where it is (but for the rest of a frame) and the beats are counted from it;
 * every later one waits for the next stroke. A picture is only ever seen from its own frame on, so the camera is there on
 * the last frame at or before the stroke: heard 0 to one frame after it is seen, never before.
 * beat: seconds. strokes: how many beats from one stroke of the music to the next (a score says it: a landing between two
 * of them is a landing nobody hears). ring: seconds to stay on the last picture, for the last chord.
 * bar: seconds, for music that was made for the slate: the last arrival falls on a bar line too, so that the music's own last
 * bars begin there and end with the picture. The one to three beats this takes are spread over the last ways, one each.
 * → { film, moves, first, added, closes }    moves: landings(), and `beat`: when each is heard; closes: how many bars the close has
 */
export function onBeats(was, { beat, strokes, ring = 0, bar = 0 }) {
  const film = together(was), step = strokes
  const moves = landings(film)
  const start = (moves.find(({ kind }) => kind === 'lift') ?? moves[0])?.stop
  const { fps } = film, frame = (t) => Math.floor(t * fps + 1e-6) / fps
  /** Every arrival on its stroke, with so many beats more for the ways that are to wait. */
  const place = (waits) => {
    const shifts = film.beats.map(() => 0), heard = [], later = []
    let first = null, late = 0, still = 0
    for (const move of moves) {
      if (move.stop === start) { first = Math.ceil(move.hit * fps - 1e-6) / fps; late = first - move.hit; heard[move.stop] = first } else if (first !== null) {
        let to = next({ first, beat }, move.hit + late, step)
        if (frame(to) < move.hit + late - 1e-6) to += beat * step
        to += (waits.get(move.stop) ?? 0) * beat
        still = to
        late = frame(to) - move.hit
        heard[move.stop] = to; later.push(move.stop)
      }
      shifts[move.stop] = late
    }
    return { shifts, heard, later, first, still, short: bar && later.length ? (4 - (Math.round((still - first) / beat) % 4)) % 4 : 0 }
  }
  const waits = new Map()
  let placed = place(waits)
  // how many beats the last one is short of its bar line: spread over the last ways, one each. A frame can turn one over, so it is looked at again
  for (let tries = 0; placed.short && tries < 6; tries += 1) {
    for (let k = 0; k < placed.short; k += 1) { const stop = placed.later[placed.later.length - 1 - (k % placed.later.length)]; waits.set(stop, (waits.get(stop) ?? 0) + 1) }
    placed = place(waits)
  }
  const { shifts, heard, first, still } = placed
  const { beats: old } = film, last = old.length - 1
  // the close: whole bars from the last arrival on. The picture ends in the last of them, once its chord was heard for a while
  const rest = old[last].at + shifts[last] + old[last].seconds - still, closes = bar && still ? Math.max(1, Math.ceil(rest / bar - 1e-6)) : 0
  const after = closes ? Math.max(0, (closes - 1) * bar + CHORD - rest) : ring
  const beats = old.map((one, i) => ({ ...one, at: one.at + shifts[i], seconds: one.seconds + (i < last ? shifts[i + 1] - shifts[i] : after) }))
  const frames = Math.round((beats[last].at + beats[last].seconds) * film.fps)
  beats[last].seconds = frames / film.fps - beats[last].at
  /** Any moment of the film as it was, as the film is now: a way there keeps its pace, a stop is stretched. */
  const at = (t) => {
    let i = last
    while (i > 0 && t < old[i].at - old[i].travel - 1e-9) i -= 1
    return t <= old[i].at ? t + shifts[i] : beats[i].at + ((t - old[i].at) * beats[i].seconds) / old[i].seconds
  }
  const longer = {
    ...film, beats, frames, seconds: frames / film.fps, cover: Math.min(frames - 1, Math.round(at(film.cover / film.fps) * film.fps)),
    casts: film.casts.map((one) => ({ ...one, at: at(one.at) })),
    captions: film.captions.map((one) => ({ ...one, at: at(one.at), until: at(one.until) })),
  }
  return { film: longer, moves: landings(longer).map((move) => ({ ...move, beat: heard[move.stop] ?? move.hit })), first, added: longer.seconds - film.seconds, ...(bar ? { closes } : {}) }
}
