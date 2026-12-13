// What a course's teaching screens cover and which steps test (owner 2026-12-13: never ask what was not covered). The
// data half of course-coverage.mjs, apart because the library scripts load it (library-courses/*.script.mjs COVERS)
// and it must stay free of the layout and engine code that course-coverage.mjs loads through course-teach.mjs.
// Pure: no imports, no Meteor, no database.

const list = (value) => (Array.isArray(value) ? value : [])
const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** The graded kinds (a badge check's questions) and the ungraded kinds that still hold a right answer. */
export const GRADED_TEST_KINDS = Object.freeze(['eraCheck', 'check'])
export const ANSWER_KINDS = Object.freeze(['predict', 'estimate', 'timeline', 'tree', 'pipeline'])

/** Whether a script step tests the learner: it has a right answer (a rank only when it carries one). */
export const isTest = (step) => Boolean(step) && (GRADED_TEST_KINDS.includes(step.kind) || ANSWER_KINDS.includes(step.kind) || (step.kind === 'rank' && step.answer !== undefined))

/**
 * A library script's steps with their coverage data: `covers` on each teaching step `map` names ({ stepId: [factId] }).
 * Throws when an id names no step, or names a test (a test covers nothing), so a renamed step cannot drop its coverage.
 */
export function withCovers(steps, map = {}) {
  const have = new Map(list(steps).filter(plain).map((s) => [s.id, s]))
  const missing = Object.keys(map).filter((id) => !have.has(id))
  if (missing.length) throw new Error(`withCovers: no step called ${missing.join(', ')} in this script.`)
  const tests = Object.keys(map).filter((id) => isTest(have.get(id)))
  if (tests.length) throw new Error(`withCovers: ${tests.join(', ')} asks a question; only a teaching step covers.`)
  return list(steps).map((s) => (plain(s) && map[s.id] ? { ...s, covers: [...new Set(list(map[s.id]))] } : s))
}
