// Teach before you test, for courses people published (2026-12-10: the owner asked whether every published course was
// checked so a learner is never asked what it has not shown). The built-in courses are gated in the test groups
// (scripts/learn-teach-before-test.test.mjs); a person's course is mended by the course builder's teachFirst while it is
// a draft, but a course published before the gate grew (per-pair facts, reveals that must say what they teach) was never
// read again. This reads every published person's course, read-only, and says which graded questions ask before the
// course teaches, stop by stop, so the owner can tell the author (nothing here edits anyone's course).
//
//   auditPublicCourses({ items, versions, secrets, drafts?, courseSource?, limit? })
//     → [{ itemId, slug, title, version, status: 'ok'|'asks_before_teaching'|'no_version'|'no_source'|'compile_failed',
//          checked, problems: [{ stop, stopId, stepId, question, prompt, missing, line }] }]
//   courseSource defaults to course-import.mjs createCourseSource (the entry, answers included, a version was made from;
//   only one that still compiles to the version byte for byte). No author name or address is read or returned.
// No Meteor: the stores are the library collections (or in-memory ones in scripts/learn-public-teach-audit.test.mjs).
import { compileCourse } from '../../imports/api/common/learn/course-compile.mjs'
import { teachBeforeTest, teachProblemLine } from '../../imports/api/common/learn/course-teach.mjs'
import { createCourseSource } from './course-import.mjs'

/** The most published courses one run reads. */
export const PUBLIC_TEACH_AUDIT_LIMIT = 2000

export async function auditPublicCourses({ items, versions, secrets, drafts = null, courseSource = null, limit = PUBLIC_TEACH_AUDIT_LIMIT } = {}) {
  if (!items || !versions) throw new Error('auditPublicCourses needs the library items and versions')
  const source = courseSource || createCourseSource({ secrets, drafts, courses: [] })
  const rows = (await items.find({ kind: 'course', origin: 'user', status: 'published' }).toArray()).slice(0, limit)
  return Promise.all(rows.map(async (item) => {
    const { _id: itemId } = item
    const base = { itemId, slug: item.slug || null, title: item.title || item.meta?.title || '', version: item.publishedVersion ?? null }
    const version = item.publishedVersion ? await versions.findOne({ itemId, n: item.publishedVersion }) : null
    if (!version) return { ...base, status: 'no_version', checked: 0, problems: [] }
    const entry = await source(item, version)
    if (!entry?.script || !Array.isArray(entry.steps)) return { ...base, status: 'no_source', checked: 0, problems: [] }
    let compiled
    try {
      compiled = compileCourse(entry.script, { path: entry.steps })
    } catch (error) {
      return { ...base, status: 'compile_failed', checked: 0, problems: [], error: String(error?.message || error).slice(0, 200) }
    }
    const { checked, problems } = teachBeforeTest(compiled, { script: entry.script, path: entry.steps })
    return { ...base, status: problems.length ? 'asks_before_teaching' : 'ok', checked, problems: problems.map((p) => ({ ...p, line: teachProblemLine(p) })) }
  }))
}
