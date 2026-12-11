// A course's first stop (2026-12-11, from the learner data: 79% of course starts left by step 1 and nobody finished).
// The compiled tour opened on three stops with nothing to do: the cover (the course's title again, right after the
// course page showed it), the map, and the opening chapter's paragraph. The first thing a learner could touch was
// stop 4. Now:
//
//   - the course opens on its warm-up board (openingFirst): the opening's first unscored board ("Before we start: how
//     ready would you be?"), then the cover, the map and the chapter as before. A quick run with no board of its own
//     in its opening borrows the full course's warm-up, so every run starts with something to do. The tour is
//     reordered as it plays (as the quick run is cut from it): the compiled tour, the server's order and every saved
//     place stay as they were, and the stop ids are the same, so a learner resumes on the stop they left;
//   - the course bar says where the learner is in words (placeWords: "Stop 1 of 47 · about 50 min", then "… left");
//   - while the slate loads, a poster (CoursePoster.jsx) shows the course's title and its length on the course's own
//     ground, under the Slatebox mark (posterFacts).
//
// Pure: the player (CourseSlatePlayer.jsx, CoursePoster.jsx) and the node tests read this file.

/** What the opening says (UI copy: plain words, US spelling, "agent" not "AI"). */
export const OPENING_WORDS = Object.freeze({
  kicker: 'A Slatebox course',
})

/** Stops a learner passes on the way to the warm-up: the compiler's cover and map, and chapter cards. */
const LEAD_IN = new Set(['overview', 'map', 'chapter', 'frame'])
/** Stops that are never a warm-up: they teach or score (a warm-up comes before any of them). */
const NOT_WARM_UP = new Set(['exhibit', 'video', 'artifact', 'eraCheck', 'check', 'exercise', 'finale', 'door'])

const steps = (tour) => (Array.isArray(tour?.steps) ? tour.steps : [])
const boardOf = (stop) => (stop?.gate?.component ? String(stop.gate.component) : (Array.isArray(stop?.boards) ? stop.boards.find(Boolean) || null : null))

/**
 * Whether a stop can open the course: a board on the slate the course opens on, answered by anyone (a soft gate, or one
 * that opens on any answer), never a scored check (`passed`), never a drill into another slate.
 */
export function warmUpStop(stop, slate = null) {
  if (!stop || typeof stop !== 'object' || NOT_WARM_UP.has(stop.kind) || !boardOf(stop)) return false
  if (stop.gate?.need === 'passed' || stop.quickFinale || stop.drill || stop.via === 'drill') return false
  return slate === null || !stop.slate || stop.slate === slate
}

/**
 * The index of the opening's warm-up board in `tour`: the first warm-up stop before anything that teaches or scores
 * (only the cover, the map, chapter cards and era frames may come before it), or -1.
 */
export function openingBoard(tour) {
  const list = steps(tour)
  const slate = list[0]?.slate ?? null
  for (let i = 0; i < list.length; i += 1) {
    const stop = list[i]
    if (warmUpStop(stop, slate)) return i
    if (!LEAD_IN.has(stop?.kind)) return -1
  }
  return -1
}

/**
 * The tour with its warm-up board first. `from` (the full course's tour, for a quick run) lends its warm-up when `tour`
 * has none of its own in its opening. A tour that already opens on its warm-up, or has none to open on, comes back as
 * it was (the same object). Every other stop keeps its order; the tour's own fields (version, quick, …) are kept.
 */
export function openingFirst(tour, { from = null } = {}) {
  const list = steps(tour)
  if (!list.length) return tour
  const own = openingBoard(tour)
  if (own === 0) return tour
  if (own > 0) return { ...tour, steps: [list[own], ...list.slice(0, own), ...list.slice(own + 1)] }
  const lend = from ? openingBoard(from) : -1
  if (lend < 0) return tour
  const stop = steps(from)[lend]
  if (list.some((s) => s?.id === stop.id) || !warmUpStop(stop, list[0]?.slate ?? null)) return tour
  return { ...tour, steps: [stop, ...list] }
}

const minutesOf = (minutes) => {
  const n = Number(minutes)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null
}

/**
 * The course bar's words for where the learner is: "Stop 1 of 47 · about 50 min" at the start, "Stop 12 of 47 · about
 * 38 min left" on the way (the course's minutes shared evenly over its stops, at least 1), "Stop 47 of 47" at the end.
 * Without minutes, the stop alone.
 */
export function placeWords({ index = 0, count = 0, minutes = null } = {}) {
  const total = Math.max(0, Math.floor(Number(count) || 0))
  if (!total) return ''
  const at = Math.max(0, Math.min(total - 1, Math.floor(Number(index) || 0)))
  const stop = `Stop ${at + 1} of ${total}`
  const m = minutesOf(minutes)
  if (!m || at === total - 1) return stop
  if (at === 0) return `${stop} · about ${m} min`
  return `${stop} · about ${Math.max(1, Math.ceil((m * (total - at)) / total))} min left`
}

/**
 * What the poster says under the title while the slate loads: "47 stops · about 50 min" for a start, "Picking up at
 * stop 12 of 47" for a resume; '' when the course is not known yet.
 */
export function posterFacts({ count = 0, minutes = null, index = 0 } = {}) {
  const total = Math.max(0, Math.floor(Number(count) || 0))
  if (!total) return ''
  const at = Math.max(0, Math.floor(Number(index) || 0))
  if (at > 0 && at < total) return `Picking up at stop ${at + 1} of ${total}`
  const m = minutesOf(minutes)
  return `${total} ${total === 1 ? 'stop' : 'stops'}${m ? ` · about ${m} min` : ''}`
}

/** The quick run's length, as the course page offers it (QUICK_WORDS.offer: "about 10 minutes"). */
export const QUICK_MINUTES = 10
