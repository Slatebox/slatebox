// A seeded library course's compiled slates for a version published before its compiled slates were kept with it
// (a course IS a slate: course-compile.mjs). The server compiles the course's library entry itself, the same pure,
// deterministic compile a publish makes, but only when that entry is the one the version was published from (its
// played script is the version's, byte for byte); otherwise null, and the version has no components to answer.
// No Meteor here: enrollments.mjs takes it as compiledFallback (server/learn/meteor.js wires it).
import { LIBRARY_COURSES } from '../../imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../../imports/api/common/learn/course-compile.mjs'
import { scriptFromCourse } from '../../imports/api/common/learn/course-script.mjs'
import { COURSE_PACK_PREFIX, coursePackContent } from './course-pack.mjs'
import { packCompiled } from './component-answers.mjs'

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
