// The course bar (learn/CourseBar.jsx): the top line over a course slate, as the old player drew it. It reads the
// compiled tour (course-compile.mjs) and where the learner is in it; this file is the pure part, so the server, the
// player and node tests share one answer to "which segment is lit, which can be clicked, what is saved on close".
//
//   crumb      the mono-caps breadcrumb: the course, then the stop's era (its span and title) and the stop itself,
//              the era and stop drawn in the era's accent
//   segments   one per tour stop, colored by its era: done (visited), current or upcoming; only stops the learner
//              has reached, and none past an unmet gate, can be clicked
//   save       what close (and every settled move) tells learn.courseStep: the stop, the script step it stands for,
//              and the camera when the learner left while exploring (course-resume.mjs)
import { DEFAULT_TYPE, ERA_PALETTES } from './course-script.mjs'
import { cleanBeat, cleanCam, nearestStop } from './course-resume.mjs'
import { placeWords } from './course-opening.mjs'
import { badgePercent, groupedPlace, questionWords } from './course-finish.mjs'
import { plainColors, plainFont } from '../svg-values.mjs'

/** What a stop is called on the bar (its aria label and the place line). */
export const STOP_WORDS = Object.freeze({
  overview: 'Overview', map: 'Map', frame: 'Era', door: 'Door', chapter: 'Chapter', exhibit: 'Moment', artifact: 'Source', video: 'Video',
  poll: 'Poll', confidence: 'Confidence', predict: 'Predict', check: 'Check', reflect: 'Reflect', eraCheck: 'Knowledge check',
  exercise: 'Group exercise', finale: 'Finish',
  // round 2 interactions (course-script.mjs ROUND2_KINDS)
  timeline: 'Timeline', estimate: 'Estimate', spectrum: 'Where you stand', rank: 'Ranking', tree: 'Tree', pipeline: 'Flow',
})

/**
 * The era a stop belongs to, with its palette. The compiler's own stops (the overview, the eras frame) carry an era id
 * the script may not name: they wear the opening era, else the first era.
 */
export function stopEra(eras = [], stop) {
  const list = Array.isArray(eras) ? eras : []
  return list.find((e) => e.id === stop?.era) || list.find((e) => e.id === 'opening') || list[0] || { id: 'opening', title: '', span: '', palette: ERA_PALETTES.opening }
}

const paletteOf = (era) => plainColors(era?.palette) || ERA_PALETTES.opening

/**
 * The furthest stop index the bar may move to: the furthest reached, but never past a stop whose gate is unmet (that
 * stop itself can be visited: its question is what lets the learner on). `isMet(stop, index)` answers for gated stops.
 */
export function barLimit(tour, reached = 0, isMet = () => true) {
  const steps = tour?.steps || []
  const top = Math.max(0, Math.min(Number(reached) || 0, steps.length - 1))
  for (let i = 0; i < top; i += 1) {
    if (steps[i]?.gate && !isMet(steps[i], i)) return i
  }
  return top
}

/** Whether a click on segment `i` moves: a real stop, not the current one, within the limit. Back is never gated. */
export function canGo(tour, { index, reached, isMet } = {}, i) {
  const steps = tour?.steps || []
  if (!Number.isInteger(i) || i < 0 || i >= steps.length || i === index) return false
  return i <= Math.max(index ?? 0, barLimit(tour, reached, isMet))
}

/**
 * Whether "Back to the question" (a practice hint's Review) can return to stop `i`: any stop already reached, gate or
 * not. The learner stood there before Review flew them back, so the bar's gate limit (which a resumed learner, or a
 * badge-check group closed for a new attempt, can sit behind) never holds them away from it.
 */
export function canReturn(tour, { index, reached } = {}, i) {
  const steps = tour?.steps || []
  if (!Number.isInteger(i) || i < 0 || i >= steps.length || i === index) return false
  return i <= Math.max(index ?? 0, Number(reached) || 0)
}

/** The breadcrumb: { course, era: 'span · title' | '', stop } (the opening era, and an era named as the course is, add nothing after the course title). */
export function barCrumb({ title = '', eras = [], stop } = {}) {
  const era = stopEra(eras, stop)
  const own = era.id && era.id !== 'opening' && era.title && era.title !== title ? `${era.span && era.span !== era.title ? era.span + ' · ' : ''}${era.title}` : ''
  const kind = stop?.kind
  // a frame or door is the era itself: naming it again would read "Deep learning · Deep learning"
  const said = ['frame', 'door', 'overview'].includes(kind) ? '' : String(stop?.title || '').trim()
  return { course: String(title || ''), era: own, stop: said && said !== era.title && said !== title ? said : '' }
}

/**
 * The bar's whole picture for one moment. → { crumb, accent, palette, segments: [{ id, index, era, color, state,
 * reachable, label, fill? }], limit, percent, left, tabStop }. `beat` / `beats`: where the camera is in the current
 * stop's beats (camera journeys): its segment carries `fill`, the share played (no new marks). `visited` is the stop ids already seen (or a Set). `left`
 * (course-play.mjs stopsLeft: { stops, count }) is what the badge still needs: the one stop marked for each step still
 * to do is 'todo' once passed or seen, not 'done' (a lesson not read yet, a check not passed), so the bar's 'todo'
 * marks and the finale's "Still to do" count the same steps. Without it, a stop passed or seen is done. `minutes` (the
 * course's, or the quick run's) gives `line` its time: "Stop 1 of 47 · about 50 min" (course-opening.mjs placeWords).
 * `grouped` (the quick run) counts a badge check's questions as one stop on that line (groupedLine).
 */
export function courseBarModel({ title = '', eras = [], tour, index = 0, reached = 0, visited = [], isMet = () => true, percent = null, left = null, beat = 0, beats = 1, minutes = null, grouped = false } = {}) {
  const steps = tour?.steps || []
  const seen = visited instanceof Set ? visited : new Set(visited || [])
  const unfinished = left?.stops instanceof Set ? left.stops : new Set(left?.stops || [])
  const stop = steps[index]
  const era = stopEra(eras, stop)
  const limit = barLimit(tour, Math.max(reached, index), isMet)
  const here = stopPlace(steps, index, grouped)
  const segments = steps.map((s, i) => {
    const e = stopEra(eras, s)
    const state = i === index ? 'current' : (i < index || seen.has(s.id)) ? (unfinished.has(s.id) ? 'todo' : 'done') : 'upcoming'
    return {
      id: s.id, index: i, era: e.id, color: paletteOf(e).accent, state,
      reachable: i !== index && i <= Math.max(index, limit),
      label: `${placeLabel(stopPlace(steps, i, grouped))}: ${STOP_WORDS[s.kind] || 'Stop'}${s.title ? ', ' + s.title : ''}`,
      ...(i === index && beats > 1 && { fill: Math.max(0, Math.min(1, (beat + 1) / beats)) }),
    }
  })
  return {
    crumb: barCrumb({ title, eras, stop }), palette: paletteOf(era), accent: paletteOf(era).accent, era: era.id,
    segments, limit, place: steps.length ? placeLabel(here) : '',
    line: grouped ? groupedLine(steps, index, minutes) : placeWords({ index, count: steps.length, minutes }),
    // the one badge percent (course-finish.mjs badgePercent): the finale's card says the same number
    percent: badgePercent(percent),
    left: Number.isInteger(left?.count) ? left.count : null,
    tabStop: barTabStop(segments, index),
  }
}

/**
 * Where stop `index` is, counted as the bar's line counts it: every stop of the tour, or (`grouped`: the quick run) a
 * badge check's questions as one stop (course-finish.mjs groupedPlace). → { index, count, part, parts }. The player's
 * own counter (learnMode.mjs whereWords, beside Back and Next) is handed this same place, so the bar and the counter
 * never name two different counts ("1 / 15" under "Stop 1 of 10").
 */
export function stopPlace(steps = [], index = 0, grouped = false) {
  const list = Array.isArray(steps) ? steps : []
  if (grouped) return groupedPlace(list, index)
  const count = list.length
  return { index: count ? Math.max(0, Math.min(count - 1, Math.floor(Number(index) || 0))) : 0, count, part: 0, parts: 1 }
}

/**
 * The track's aria label: the place in stops, as the bar's line counts them, and what is still to do for the badge.
 * Never a count of the bar's segments: the quick run groups a badge check's questions into one stop, so "4 of 15
 * reached" beside "Stop 4 of 10" named two counts (r5 walk).
 */
export function trackLabel(bar) {
  const todo = (bar?.segments || []).some((s) => s.state === 'todo')
  return `Course steps: ${bar?.place || ''}${todo && bar?.left ? `, ${bar.left} still to do for the badge` : ''}`
}

/** A place in words, no time: "Stop 6 of 10", "Stop 6 of 10, question 2 of 3" (aria labels). */
export function placeLabel(place) {
  if (!place?.count) return ''
  const question = questionWords(place)
  return `Stop ${place.index + 1} of ${place.count}${question ? `, ${question}` : ''}`
}

/**
 * The place line counted as a learner counts stops (`grouped`: the quick run, course-finish.mjs groupedPlace): a badge
 * check's questions are one stop, "Stop 6 of 10 · question 2 of 3"; the time left as placeWords gives it.
 */
function groupedLine(steps, index, minutes) {
  const place = groupedPlace(steps, index)
  const line = placeWords({ index: place.index, count: place.count, minutes })
  const question = questionWords(place)
  return question ? `${line} · ${question}` : line
}

/**
 * The one segment Tab stops on (a roving tab stop: the arrow keys move along the rest), so the keyboard crosses the
 * bar in one press, never once per stop: the reachable segment nearest the current stop, the one before it first.
 * → a segment index, or -1 when none can be clicked.
 */
export function barTabStop(segments = [], index = 0) {
  const reachable = segments.filter((s) => s.reachable).map((s) => s.index)
  if (!reachable.length) return -1
  return reachable.reduce((best, i) => {
    const d = Math.abs(i - index)
    const b = Math.abs(best - index)
    return d < b || (d === b && i < best) ? i : best
  })
}

/** Where an arrow key moves along the bar's reachable segments from segment `from` (-1 or +1, wrapping). */
export function barArrow(segments = [], from, by) {
  const reachable = segments.filter((s) => s.reachable).map((s) => s.index)
  if (!reachable.length) return -1
  const at = reachable.indexOf(from)
  if (at < 0) return reachable[0]
  return reachable[(at + by + reachable.length) % reachable.length]
}

/** The learner's moves folded in: a settled stop is visited and may push the furthest reached. */
export function visit(state, index, tour) {
  const steps = tour?.steps || []
  const stop = steps[index]
  if (!stop) return state
  const visited = state.visited.includes(stop.id) ? state.visited : [...state.visited, stop.id]
  return { index, reached: Math.max(state.reached, index), visited }
}

/**
 * Where a learner starts: the saved stop (or its nearest earlier stop), what they reached, what they have seen, and the
 * camera they left at (only on the very stop it was saved on, and on that stop's slate: a fallback stop is shown as the
 * stop frames it).
 */
export function startState(tour, { at = null, atStep = null, seen = [], cam = null, beat = null } = {}) {
  const steps = tour?.steps || []
  const ids = steps.map((s) => s.id)
  let index = at ? ids.indexOf(at) : -1
  const exact = index >= 0
  if (index < 0 && (at || atStep)) index = nearestEarlier(tour, at, atStep)
  index = Math.max(0, index)
  const seenSet = new Set(seen || [])
  let reached = index
  steps.forEach((s, i) => { if (seenSet.has(s.id)) reached = Math.max(reached, i) })
  const kept = exact ? cleanCam(cam) : null
  const onSlate = Boolean(kept) && (!kept.slateKey || !steps[index]?.slate || kept.slateKey === steps[index].slate)
  // the beat they were on (camera journeys), only on the very stop it was saved on; a beat gone from this version lands
  // on the stop's rest (the presenter's beatIndex)
  const keptBeat = exact ? cleanBeat(beat) : null
  return { index, reached, visited: ids.filter((id) => seenSet.has(id)), cam: onSlate ? kept : null, ...(keptBeat && { beat: keptBeat }) }
}

/**
 * A saved stop missing from this version of the tour: its nearest earlier stop still there. A compiler stop
 * ('<step>~frame', '<step>~door') falls back to the script step it was made for, then to the script step it was saved
 * with (`atStep`); else the start.
 */
export function nearestEarlier(tour, at, atStep = null) {
  const ids = (tour?.steps || []).map((s) => s.id)
  const near = nearestStop(ids, at, { atStep })
  return near ? ids.indexOf(near) : 0
}

/**
 * What a settled move (and close) saves. The tour's own stops (the overview, an era frame, a door) are not script
 * steps; they save as the nearest script step at or before them, so learn.courseStep always names a step it knows.
 * `stepIds` is the script's step ids. → { stopId, stepId | null }
 */
export function savePoint(tour, index, stepIds = []) {
  const steps = tour?.steps || []
  const known = stepIds instanceof Set ? stepIds : new Set(stepIds)
  const stop = steps[index]
  if (!stop) return { stopId: null, stepId: null }
  for (let i = index; i >= 0; i -= 1) if (known.has(steps[i].id)) return { stopId: stop.id, stepId: steps[i].id }
  return { stopId: stop.id, stepId: null }
}


/**
 * savePoint for a stop of a tour played in another order than the course's own (`order`: the compiled tour; the
 * player opens on the warm-up board, course-opening.mjs openingFirst): the script step a compiler stop stands for is
 * read in the course's own order, as the server reads it (enrollments.mjs stepOfStop), so the cover never times the
 * warm-up that now plays before it. A stop `order` does not hold (a quick run's finale copy has the finale's id) or no
 * order: savePoint on `tour` as it is.
 */
export function orderedPoint(tour, order, index, stepIds = []) {
  const stop = tour?.steps?.[index]
  if (!stop || !order || order === tour) return savePoint(tour, index, stepIds)
  const at = (order.steps || []).findIndex((s) => s?.id === stop.id)
  return at < 0 ? savePoint(tour, index, stepIds) : savePoint(order, at, stepIds)
}

/** The faces a course script names (the app's own fonts.css), with fallbacks: the bar's mono crumb and Inter UI. */
export function barFaces(type = DEFAULT_TYPE) {
  return {
    mono: `"${plainFont(type?.mono, DEFAULT_TYPE.mono)}", ui-monospace, SFMono-Regular, Menlo, monospace`,
    ui: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
  }
}

/**
 * The saver a page hands the bar: every settled stop is sent to learn.courseStep with the stop itself (stopId: where the
 * learner resumes, on any device) and the script step it stands for (stepId: the server times it; the overview, before
 * any step, sends its own stop); an explore pause sends the camera too (cam: { slateKey, viewbox }); close leaves (the
 * clock stops; the place and the camera stay); stay (the heartbeat while a stop is on screen) keeps the clock running. `call` is learnApi.player.step. The same stop with the same camera is
 * not sent twice in a row. The beat of the stop the camera rests on (camera journeys: `beat`, else `beatOf(index)`, the
 * presenter's) is saved with it, so a learner resumes on that very beat.
 */
export function courseSaver({ call, itemId, tour, stepIds, beatOf = null, order = null }) {
  const known = new Set(stepIds || [])
  let sent = null
  return async function save(index, { leave = false, cam = null, stay = false, beat = null } = {}) {
    const { stopId, stepId } = orderedPoint(tour, order, index, known)
    if (!stopId) return null
    // still on screen (the heartbeat): the server's clock keeps running on the open step; never deduplicated
    if (stay) return call({ itemId, stepId: stepId || stopId, stopId, event: 'stay' })
    const kept = cleanCam(cam)
    const withCam = kept ? { cam: { ...kept, slateKey: kept.slateKey ?? tour?.steps?.[index]?.slate ?? null } } : {}
    let asked = beat
    if (asked == null && typeof beatOf === 'function') { try { asked = beatOf(index) } catch { asked = null } }
    const kept_beat = cleanBeat(asked)
    const input = { itemId, stepId: stepId || stopId, stopId, ...withCam, ...(kept_beat && { beat: kept_beat }) }
    if (leave) {
      sent = null
      return call({ ...input, event: 'leave' })
    }
    const key = stopId + (kept_beat ? `:${kept_beat}` : '') + (kept ? JSON.stringify(kept.viewbox) : '')
    if (sent === key) return null
    sent = key
    try {
      return await call({ ...input, event: 'open' })
    } catch (error) {
      if (sent === key) sent = null // not kept: the next settled move here sends it again
      throw error
    }
  }
}
