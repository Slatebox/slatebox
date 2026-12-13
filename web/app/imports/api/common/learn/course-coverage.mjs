// Never ask what was not covered (owner 2026-12-13, standing rule): a course may only test what the learner already saw,
// earlier in the same run. Every step with a right answer is a test here, graded or not: a badge check's questions
// (eraCheck, check), and every guess, estimate, timeline, tree, flow (pipeline) or ranking that has an answer. A guess
// before its teaching counts too, even though it is never scored: its reveal does not cover it. Pure self-assessment
// (spectrum), polls, reflections and rankings without an answer have nothing to cover. The rule holds for the full
// course and, apart, for the quick run (?run=quick), which skips screens: a question whose teaching screen the quick
// run skips has no coverage in that run.
//
// Explicit coverage data (library courses):
//   needs   what a test rests on: the fact ids of its lesson facts (factIdsOf: its own factId, factIds, and each chip's,
//           card's, piece's or pair's), plus an explicit `needs: [factId]` where the answer rests on more.
//   covers  what a teaching screen (an exhibit, a chapter, a video, an artifact) states: `covers: [factId]` on the
//           script step (a library script's COVERS map, applied with course-covers.mjs withCovers). A claim is checked against the words
//           the screen really draws (coverClaims): a fact counts as covered only where its text, or its taughtAs phrase,
//           is on that screen.
// coverageProblems walks a run as it plays (playedRuns: course-opening.mjs openingFirst over the full tour and over the
// quick tour) and fails every test that needs a fact no earlier screen of that run covers. Only teaching screens cover:
// an earlier test's reveal never counts.
//
// The node test (scripts/learn-course-covered-first.test.mjs) holds every public library course to it. A course built
// by people or agents has no fact list; course-teach.mjs teachBeforeTest holds it to the same rule by its words (every
// answer-bearing step, not only graded ones), and the quality gate's 'teach-before-test' item fails its build and its
// publish with the message the author sees. Pure: no Meteor, no database.
import { factIdsOf, lessonFacts, teachText, visibleByStop } from './course-teach.mjs'
import { quickTour } from './course-quick.mjs'
import { openingFirst } from './course-opening.mjs'
import { ANSWER_KINDS, GRADED_TEST_KINDS, isTest, withCovers } from './course-covers.mjs'

const list = (value) => (Array.isArray(value) ? value : [])
const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const base = (id) => String(id ?? '').split('~')[0]

export { ANSWER_KINDS, GRADED_TEST_KINDS, isTest, withCovers }

/** The runs a learner plays, in played order: the full course and, when the course has one, its quick run. */
export function playedRuns(compiled, script) {
  const tour = compiled?.tour
  if (!tour) return {}
  const quick = quickTour(tour, script)
  return { full: openingFirst(tour), ...(quick && { quick: openingFirst(quick, { from: tour }) }) }
}

/** The tests at each stop of a tour: [{ i, stop, step, items: [{ index, prompt, needs: [factId] }] }]. */
export function testStops(tour, { script, path = [] } = {}) {
  const stops = list(tour?.steps)
  const steps = new Map(list(script?.steps).filter(plain).map((s) => [s.id, s]))
  const checks = new Map(list(path).filter((s) => s?.kind === 'check').map((s) => [s.stepId, s]))
  const ids = new Set(stops.map((s) => s.id))
  const needsOf = (...holders) => [...new Set(holders.flatMap((h) => [...factIdsOf(h), ...list(h?.needs)]))]
  const out = []
  stops.forEach((stop, i) => {
    const [b, qn] = String(stop.id).split('~')
    const step = steps.get(b)
    if (!isTest(step)) return
    if (step.kind === 'eraCheck') {
      const questions = Array.isArray(step.questions) ? step.questions : list(checks.get(step.pathStepId)?.questions)
      const grouped = ids.has(`${b}~q2`)
      const at = qn && /^q\d+$/.test(qn) ? Number(qn.slice(1)) - 1 : 0
      const picked = grouped || questions.length <= 1 ? [at] : questions.map((_, k) => k)
      const items = picked.filter((k) => plain(questions[k])).map((k) => ({ index: k, prompt: String(questions[k].prompt || ''), needs: needsOf(questions[k]) }))
      if (items.length) out.push({ i, stop, step, items })
      return
    }
    if (base(stop.id) !== stop.id) return
    if (step.kind === 'check') {
      const q = step.question || checks.get(step.questionRef?.stepId)?.questions?.[step.questionRef?.index] || null
      out.push({ i, stop, step, items: [{ index: 0, prompt: String(q?.prompt || step.title || ''), needs: needsOf(step, q) }] })
      return
    }
    out.push({ i, stop, step, items: [{ index: 0, prompt: String(step.prompt || step.title || ''), needs: needsOf(step) }] })
  })
  return out
}

/**
 * What each run asks before it covers it. → [{ run, stop (1-based, as played), stopId, stepId, kind, question (0-based),
 * prompt, missing: [factId], none?: true }] (none: the test names no fact it rests on, so nothing can show it covered).
 */
export function coverageProblems(compiled, { script, path = [], runs = playedRuns(compiled, script) } = {}) {
  const steps = new Map(list(script?.steps).filter(plain).map((s) => [s.id, s]))
  const facts = lessonFacts(path)
  const problems = []
  for (const [run, tour] of Object.entries(runs)) {
    const tests = new Map(testStops(tour, { script, path }).map((t) => [t.i, t]))
    const covered = new Set()
    list(tour?.steps).forEach((stop, i) => {
      const test = tests.get(i)
      if (test) {
        for (const item of test.items) {
          const known = item.needs.filter((id) => facts.has(id))
          const missing = known.filter((id) => !covered.has(id))
          if (!known.length || missing.length) problems.push({ run, stop: i + 1, stopId: stop.id, stepId: test.step.id, kind: test.step.kind, question: item.index, prompt: item.prompt, missing, ...(!known.length && { none: true }) })
        }
        return
      }
      const step = steps.get(base(stop.id))
      if (step && !isTest(step)) list(step.covers).forEach((id) => covered.add(id))
    })
  }
  return problems
}

/**
 * Whether each teaching step's covers are true: every fact it claims is on its screen (the fact's text, or its taughtAs
 * phrase, in the words its stops draw on the compiled full tour). → [{ stepId, factId, why }] (empty when all hold)
 */
export function coverClaims(compiled, { script, path = [] } = {}) {
  const facts = lessonFacts(path)
  const tour = list(compiled?.tour?.steps)
  const seen = visibleByStop(compiled, { script, path })
  const words = new Map()
  tour.forEach((stop, i) => { const b = base(stop.id); words.set(b, `${words.get(b) || ''} \n ${seen[i] || ''}`) })
  const out = []
  for (const step of list(script?.steps).filter(plain)) {
    for (const id of list(step.covers)) {
      const fact = facts.get(id)?.fact
      if (!fact) { out.push({ stepId: step.id, factId: id, why: 'no such fact in the course' }); continue }
      if (!words.has(step.id)) { out.push({ stepId: step.id, factId: id, why: 'the step is not a stop of the course' }); continue }
      const ways = [fact.text, ...(Array.isArray(fact.taughtAs) ? fact.taughtAs : [fact.taughtAs])].map(teachText).filter(Boolean)
      if (!ways.some((way) => words.get(step.id).includes(way))) out.push({ stepId: step.id, factId: id, why: 'its screen does not show the fact' })
    }
  }
  return out
}

/** A problem as one plain line: "quick run, stop 3 (q-predict-login, predict), "Someone signs in…": inc-f1 not covered before it". */
export function coverageLine(p) {
  const what = p.none ? 'names no fact it rests on' : `${p.missing.join(', ')} not covered before it`
  return `${p.run} run, stop ${p.stop} (${p.stepId}${p.question ? ` question ${p.question + 1}` : ''}, ${p.kind}), "${String(p.prompt).slice(0, 70)}": ${what}`
}
