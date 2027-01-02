// A seeded library course's compiled slates for a version published before its compiled slates were kept with it
// (a course IS a slate: course-compile.mjs). The server compiles the course's library entry itself, the same pure,
// deterministic compile a publish makes, but only when that entry is the one the version was published from (its
// played script is the version's, byte for byte); otherwise null, and the version has no components to answer.
// No Meteor here: enrollments.mjs takes it as compiledFallback (server/learn/meteor.js wires it).
import { LIBRARY_COURSES } from '../../imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../../imports/api/common/learn/course-compile.mjs'
import { groupSecretKey, scriptFromCourse } from '../../imports/api/common/learn/course-script.mjs'
import { checkQuestions } from '../../imports/api/common/learn/course-stations.mjs'
import { COURSE_PACK_PREFIX, coursePackContent } from './course-pack.mjs'
import { packCompiled } from './component-answers.mjs'
import { poolProblems } from './check-guide.mjs'

export function createCompiledFallback({ courses = LIBRARY_COURSES } = {}) {
  const made = new Map()
  return async function compiledFallback(item, version) {
    if (item?.origin !== 'builtin' || item.kind !== 'course' || !String(item._id).startsWith(COURSE_PACK_PREFIX)) return null
    const key = `${item._id}:${version.n}`
    if (made.has(key)) return made.get(key)
    const entry = courses.find((e) => COURSE_PACK_PREFIX + e.slug === item._id)
    let out = null
    if (entry && JSON.stringify(coursePackContent(entry).content.script) === JSON.stringify(version.content?.script)) {
      out = packCompiled(compileCourse(entry.script || scriptFromCourse(entry), { path: entry.steps }))
    }
    if (made.size > 50) made.clear()
    made.set(key, out)
    return out
  }
}

/**
 * A badge check's questions as their author wrote them (the facts each rests on, the other questions a later attempt may
 * ask), for the guidance between attempts (check-guide.mjs): from the entry kept with a public course's answers, from a
 * built-in course's own library entry while it is still the one the version was published from, else the script's own
 * questions kept with the version's answers. Server only: they hold every answer.
 * → async (item, version, hidden, pathStepId) → { step, checks, questions } or null
 */
export function createCheckQuestions({ courses = LIBRARY_COURSES } = {}) {
  const same = new Map()
  const builtin = (item, version) => {
    if (item?.origin !== 'builtin' || !String(item._id).startsWith(COURSE_PACK_PREFIX)) return null
    const key = `${item._id}:${version.n}`
    if (!same.has(key)) {
      const entry = courses.find((e) => COURSE_PACK_PREFIX + e.slug === item._id)
      if (same.size > 200) same.clear()
      same.set(key, entry && JSON.stringify(coursePackContent(entry).content.script) === JSON.stringify(version.content?.script) ? entry : null)
    }
    return same.get(key)
  }
  return async function checkQuestionsFor(item, version, hidden, pathStepId) {
    const entry = hidden?.entry || builtin(item, version)
    const script = entry ? entry.script || scriptFromCourse(entry) : version.content?.script
    const step = (script?.steps || []).find((s) => s.kind === 'eraCheck' && s.pathStepId === pathStepId) || null
    if (!step) return null
    const checks = new Map((entry?.steps || []).filter((s) => s.kind === 'check').map((s) => [s.stepId, s]))
    const asked = entry ? checkQuestions(step, checks) : hidden?.script?.[groupSecretKey(step.id)]?.questions || []
    // (a course that is not the library's own, kept by an older server: other questions that make no board are left out, and
    // the next attempt asks the first one again)
    const questions = entry && !hidden?.entry ? asked : asked.map((q) => (poolProblems(q, '').length ? { ...q, alternates: undefined } : q))
    return questions.length ? { step, checks, questions } : null
  }
}
