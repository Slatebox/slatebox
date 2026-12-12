// Continue where you left off, after a quick run (edges B4, 2026-12-11). Its own module, loaded with the player only:
// course-quick.mjs is also read by the public course page (for QUICK_WORDS), which must not pull in the opening's code.
import { quickTour } from './course-quick.mjs'
import { openingFirst } from './course-opening.mjs'
import { stopsToFinish } from './course-finish.mjs'

const list = (value) => (Array.isArray(value) ? value : [])
const base = (id) => String(id ?? '').split('~')[0]

/**
 * A stop by name, as a place line says it (course-resume.mjs continuePlace's words): its title, else (an era frame, a
 * door) its era's title; '' when it has neither (the overview, an untitled stop), so the line says "Continue the full
 * course" instead.
 */
export function stopName(stop, eras = []) {
  if (!stop) return ''
  const said = ['frame', 'door', 'overview'].includes(stop.kind) ? '' : String(stop.title || '').trim()
  if (said) return said.slice(0, 120)
  if (stop.kind === 'overview') return ''
  const era = list(eras).find((e) => e?.id === stop.era)
  return era && era.id !== 'opening' && era.title ? String(era.title).trim().slice(0, 120) : ''
}

/**
 * Where the full course picks up for a learner whose place came from the quick run (edges B4, 2026-12-11): the first
 * stop the badge still needs (course-play.mjs finaleJump: the first stop of progress.next), not the run's last check.
 * "Continue where you left off" opens the full course with no ?step, and the player used to resume on the saved place,
 * which after a quick run is the run's last lesson or check, or its finale (saved as the place once the run is finished,
 * 2026-12-13): the learner met it again and the stops before it, which the badge also needs, were behind them. The
 * place counts as the quick run's when it is a stop of the run (its finale included) and every stop the learner has
 * seen is one of the run's too (a learner who has played
 * any other stop of the full course is resumed where they were). `full` the compiled tour, `script` the course's script,
 * `enrollment` { at, seen }, `progress` the server's ({ complete, next: the path step left first }). → a stop id of `full`, or null (resume as
 * saved).
 */
export function quickResume(full, script, enrollment, progress) {
  const next = typeof progress?.next === 'string' ? progress.next : ''
  if (!enrollment?.at || !next || progress.complete) return null
  const quick = quickTour(full, script)
  if (!quick) return null
  // the run with its finale: a learner who finished the quick run has its finale saved as the place (2026-12-13)
  const run = openingFirst(quick, { from: full }).steps.filter(Boolean)
  if (!run.some((s) => s.id === enrollment.at)) return null
  // `seen` holds the stops opened and the script steps they timed (base ids): both are the run's when the run played
  const mine = new Set(run.flatMap((s) => [s.id, base(s.id), s.pathStepId].filter(Boolean)))
  if (list(enrollment.seen).some((id) => id && !mine.has(id) && !mine.has(base(id)))) return null
  // finaleJump's stop (askedStart: a stop by its id, else the first that plays that path step), the same for both
  const steps = list(full?.steps)
  const hit = steps.find((s) => s?.id === next) || steps.find((s) => s?.pathStepId === next)
  return hit && hit.id !== enrollment.at ? hit.id : null
}

/**
 * How far a learner who left mid-course is from a finish (2026-12-13, course-finish.mjs resumeWords: "Pick up where
 * you left off: 7 stops to the finish"), counted as the learner counts stops (a badge check is one stop, however many
 * questions: course-finish.mjs stopsToFinish), the finale included.
 *   - run 'quick': the place is a stop of the quick run, every stop seen is the run's (as quickResume reads it), and
 *     the learner got past the stops both runs open on, so the nearest finish is the run's own finale: its stops
 *     left as the run plays (openingFirst);
 *   - run 'full': the stops left in the full course as it plays.
 *   - at the finale with the badge still to earn (the quick run finished): the full course's stops left from the first
 *     stop the badge needs (progress.next), with quickDone when every stop seen was the quick run's.
 * `full` the compiled tour, `script` the course's script, `enrollment` { at, seen }, `progress` { complete, next }.
 * → { left, run, quickDone?, next? (the stop the full course goes on at, by name, after the quick run) } or null (not started, finished, or a place the tour no longer has).
 */
export function finishLeft(full, script, enrollment, progress = null) {
  if (!enrollment?.at || progress?.complete) return null
  const quick = quickTour(full, script)
  const played = openingFirst(full)?.steps || []
  // at the course's finale with the badge still to earn (the quick run finished: the player saves the run's finale as
  // the place, 2026-12-13; or a full-course learner who reached the end with steps left): the finish is the full
  // course's, from the first stop the badge needs (finaleJump's stop, where quickResume and Continue the full course
  // open), never "1 stop to the finish" or the quick run again. quickDone: every stop seen was the quick run's.
  const finale = [...played].reverse().find((s) => s?.kind === 'finale')
  if (finale && enrollment.at === finale.id) {
    const next = typeof progress?.next === 'string' ? progress.next : ''
    // finaleJump's stop (askedStart over the compiled tour: a stop by its id, else the first that plays that path step)
    const steps = list(full?.steps)
    const hit = next ? (steps.find((s) => s?.id === next) || steps.find((s) => s?.pathStepId === next)) : null
    let from = hit ? played.findIndex((s) => s?.id === hit.id) : -1
    if (from < 0) {
      const seen = new Set(list(enrollment.seen))
      from = played.findIndex((s) => s && s.kind !== 'finale' && !seen.has(s.id))
    }
    if (from < 0) return null
    const run = quick ? openingFirst(quick, { from: full }).steps : []
    const mine = new Set(run.flatMap((s) => [s?.id, base(s?.id), s?.pathStepId].filter(Boolean)))
    const quickDone = run.length > 0 && list(enrollment.seen).every((id) => !id || mine.has(id) || mine.has(base(id)))
    // after the quick run the card's top line names the stop the full course goes on at (course-finish.mjs
    // afterQuickWords: "Next: <stop>"), never the finale's "Step 44 of 44"
    const name = quickDone ? stopName(played[from], script?.eras) : ''
    return { left: stopsToFinish(played, from), run: 'full', ...(quickDone && { quickDone: true }), ...(name && { next: name }) }
  }
  if (quick) {
    const run = openingFirst(quick, { from: full }).steps
    const at = run.findIndex((s) => s?.id === enrollment.at && !s.quickFinale)
    const mine = new Set(run.flatMap((s) => [s?.id, base(s?.id), s?.pathStepId].filter(Boolean)))
    const all = list(enrollment.seen).every((id) => !id || mine.has(id) || mine.has(base(id)))
    // the stops both runs open on (the warm-up, the cover, the opening chapter) say nothing of which run it was: a
    // learner seen only there is counted on the full course, which Continue opens (never moved into the quick run)
    let shared = 0
    while (shared < run.length && shared < played.length && run[shared]?.id === played[shared]?.id) shared += 1
    const opening = new Set(run.slice(0, shared).map((s) => s.id))
    const past = [enrollment.at, ...list(enrollment.seen)].some((id) => id && run.some((s) => s?.id === id && !opening.has(id)))
    if (at >= 0 && all && past) return { left: stopsToFinish(run, at), run: 'quick' }
  }
  const at = played.findIndex((s) => s?.id === enrollment.at)
  if (at < 0) return null
  return { left: stopsToFinish(played, at), run: 'full' }
}
