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
 * Whether a stop can open the course: a board on the slate the course opens on whose Next is lit from the start (a soft
 * gate, or no gate at all), never a scored check (`passed`), never a drill into another slate.
 *
 * Never a gate that opens only on an answer either (2026-12-13): a predict board's gate is `answered`, so Next holds
 * until a guess is dragged. ai-2010-2026's quick run opened on "AlphaGo played Lee Sedol five games... How did the match
 * end?" with Next reading "Answer to continue": a cold trivia question as the first screen, from the course page's
 * filled button and the site's featured quick-run link. Six more quick runs started the same way. Now those runs
 * borrow the full course's soft warm-up, as the others already did.
 */
export function warmUpStop(stop, slate = null) {
  if (!stop || typeof stop !== 'object' || NOT_WARM_UP.has(stop.kind) || !boardOf(stop)) return false
  if (stop.gate?.need === 'passed' || (stop.gate?.component && stop.gate.soft !== true)) return false
  if (stop.quickFinale || stop.drill || stop.via === 'drill') return false
  return slate === null || !stop.slate || stop.slate === slate
}

/** An opening board that holds Next until it is answered (a poll, a guess): passed over on the way to a soft warm-up. */
const heldBoard = (stop) => Boolean(stop && boardOf(stop) && !NOT_WARM_UP.has(stop.kind) && stop.gate?.need !== 'passed' && !stop.drill && stop.via !== 'drill')

/**
 * The index of the opening's warm-up board in `tour`: the first warm-up stop before anything that teaches or scores
 * (only the cover, the map, chapter cards, era frames and opening boards that hold Next, such as a guess, may come
 * before it), or -1.
 */
export function openingBoard(tour) {
  const list = steps(tour)
  const slate = list[0]?.slate ?? null
  for (let i = 0; i < list.length; i += 1) {
    const stop = list[i]
    if (warmUpStop(stop, slate)) return i
    if (!LEAD_IN.has(stop?.kind) && !heldBoard(stop)) return -1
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

/**
 * Whether the "Made with Slatebox · Make your own" chip shows on a phone at this stop (2026-12-13): only at the end
 * (the finale, or the last stop). On a 390px screen it sat over the first stop's question ("...Lee Sedol five games
 * in" under it) and over every stop after; a learner mid-course is here to learn, and the finale is where making
 * your own is the next step. Wider screens keep it in its corner all along.
 */
export const madeWithOnPhone = ({ stop = null, index = 0, count = 0 } = {}) => Boolean(stop?.quickFinale || stop?.kind === 'finale' || (count > 0 && index >= count - 1))

/**
 * Where that chip stands on a phone: beside the end of the course bar, in the 20px the bar keeps under its last line, so it
 * ends where the stop begins (the presenter frames a stop 12 under the bar). Lower, it lay over the trophy card's edge.
 * Under a check's strip there is no such room: the stop is framed MADE_WITH_ROOM lower and the chip stands over it.
 */
export const madeWithPhoneTop = ({ bar = 0, strip = 0 } = {}) => (strip ? bar + strip + 4 : Math.max(0, bar - 16))
/** The chip's height (28) and the room round it. */
export const MADE_WITH_ROOM = 36

/** The quick run's length, as the course page offers it (QUICK_WORDS.offer: "about 10 minutes"). */
export const QUICK_MINUTES = 10
