// Teach before you test inside the quick run (course-quick.mjs): a badge check in the run asks only what the run
// taught before it. Apart from course-quick.mjs because it measures the compiled slates (course-teach.mjs, which loads
// the layout code); the compiler's callers (server/learn/builder.mjs, server/learn/public-publish.mjs), the quality gate
// (course-quality.mjs) and the node tests read it. Pure: no Meteor, no database.
import { teachBeforeTest } from './course-teach.mjs'
import { QUICK_LIMITS, quickSteps, quickTour } from './course-quick.mjs'

const list = (value) => (Array.isArray(value) ? value : [])
const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** What the quick run of `ids` asks before it teaches it (course-teach.mjs teachBeforeTest on the run's own tour). */
export function quickTeachProblems(compiled, { script, path = [], ids = quickSteps(script) } = {}) {
  const set = new Set(list(ids))
  if (!set.size) return []
  const steps = list(script?.steps).filter(plain)
  const marked = { ...script, steps: steps.map((s) => { const { quick: _q, ...rest } = s; return set.has(s.id) ? { ...rest, quick: true } : rest }) }
  // measured on `ids`, never on the pick the compiler already wrote on the tour
  const tour = compiled?.tour ? quickTour({ ...compiled.tour, quick: undefined }, marked) : null
  return tour ? teachBeforeTest({ ...compiled, tour }, { script, path }).problems : []
}

/**
 * Teach before you test, inside the quick run too (owner 2026-12-08, standing rule): a badge check in the run may ask
 * what a stop outside it taught (a guess's reveal, a practice board, a second exhibit). The run's own tour is measured
 * (quickTeachProblems) and, while a check asks what it did not teach, the earlier step of the course that clears the
 * most of those questions joins the run, one at a time, staying within QUICK_LIMITS.max stops (the finale included). A check still asking
 * what the run cannot teach in that room leaves the run (its exhibits stay, the steps that joined for it do not): a quick run never asks an untaught badge
 * question. `compiled` is compileCourse's; `path` holds a library course's facts. → { ids: [step id] in script order,
 * problems } (problems: [] unless even that could not clear them).
 */
export function taughtQuick(compiled, { script, path = [], ids = quickSteps(script) } = {}) {
  const steps = list(script?.steps).filter(plain)
  const order = (set) => steps.filter((s) => set.has(s.id)).map((s) => s.id)
  const finale = steps.some((s) => s.kind === 'finale') ? 1 : 0
  const measure = (set) => quickTeachProblems(compiled, { script, path, ids: order(set) })
  let pick = new Set(list(ids))
  let problems = pick.size ? measure(pick) : []
  const position = new Map(steps.map((s, i) => [s.id, i]))
  while (problems.length && pick.size + finale < QUICK_LIMITS.max) {
    // a step that could teach them: before the last question still untaught, not a graded check, not the finale
    const last = Math.max(...problems.map((p) => position.get(p.stepId) ?? -1))
    const candidates = steps.slice(0, Math.max(0, last)).filter((s) => !pick.has(s.id) && !['eraCheck', 'check', 'finale'].includes(s.kind))
    let best = null
    for (const s of candidates) {
      const left = measure(new Set([...pick, s.id]))
      if (left.length < problems.length && (!best || left.length < best.left.length)) best = { id: s.id, left }
    }
    if (!best) break
    pick = new Set([...pick, best.id])
    problems = best.left
  }
  if (problems.length) {
    // start again from the run as it was asked for, without the checks it could not teach (and what joined for them)
    const asking = new Set(problems.map((p) => p.stepId))
    const fewer = list(ids).filter((id) => !asking.has(id))
    return fewer.length < list(ids).length ? taughtQuick(compiled, { script, path, ids: fewer }) : { ids: order(pick), problems }
  }
  return { ids: order(pick), problems }
}
