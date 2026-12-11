// Continue where you left off, after a quick run (edges B4, 2026-12-11). Its own module, loaded with the player only:
// course-quick.mjs is also read by the public course page (for QUICK_WORDS), which must not pull in the opening's code.
import { quickTour } from './course-quick.mjs'
import { openingFirst } from './course-opening.mjs'

const list = (value) => (Array.isArray(value) ? value : [])
const base = (id) => String(id ?? '').split('~')[0]

/**
 * Where the full course picks up for a learner whose place came from the quick run (edges B4, 2026-12-11): the first
 * stop the badge still needs (course-play.mjs finaleJump: the first stop of progress.next), not the run's last check.
 * "Continue where you left off" opens the full course with no ?step, and the player used to resume on the saved place,
 * which after a quick run is the run's last lesson or check: the learner met it again and the stops before it, which
 * the badge also needs, were behind them. The place counts as the quick run's when it is a stop of the run (never its
 * finale, which is never saved) and every stop the learner has seen is one of the run's too (a learner who has played
 * any other stop of the full course is resumed where they were). `full` the compiled tour, `script` the course's script,
 * `enrollment` { at, seen }, `progress` the server's ({ complete, next: the path step left first }). → a stop id of `full`, or null (resume as
 * saved).
 */
export function quickResume(full, script, enrollment, progress) {
  const next = typeof progress?.next === 'string' ? progress.next : ''
  if (!enrollment?.at || !next || progress.complete) return null
  const quick = quickTour(full, script)
  if (!quick) return null
  const run = openingFirst(quick, { from: full }).steps.filter((s) => s && !s.quickFinale)
  if (!run.some((s) => s.id === enrollment.at)) return null
  // `seen` holds the stops opened and the script steps they timed (base ids): both are the run's when the run played
  const mine = new Set(run.flatMap((s) => [s.id, base(s.id), s.pathStepId].filter(Boolean)))
  if (list(enrollment.seen).some((id) => id && !mine.has(id) && !mine.has(base(id)))) return null
  // finaleJump's stop (askedStart: a stop by its id, else the first that plays that path step), the same for both
  const steps = list(full?.steps)
  const hit = steps.find((s) => s?.id === next) || steps.find((s) => s?.pathStepId === next)
  return hit && hit.id !== enrollment.at ? hit.id : null
}
