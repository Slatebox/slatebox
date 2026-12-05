// Course slates on My slates (owner, 2026-12-05): copying a course makes a project of its slates ("AI from 2010 to
// 2026", "Retro: what this means for us", "Check: 2022 to 2026"...), and a published course is real slates its author
// owns. Those filled the My slates grid. They are kept out of it by default and a "Course slates" chip, with their count,
// lists them instead: nothing is hidden without saying so. Their projects and My courses list them as always.
// A course slate: a copied course's (libraryOrigin.kind course, course-pack.mjs) or a published course's own
// (options.learn.compiled, course-publish.mjs). Pure: the server's slate filter and the tests read it.

export const COURSE_SLATE_MODES = Object.freeze(['hide', 'only'])

/** The query clause for a mode: hide (not course slates), only (course slates), or null (every slate). */
export function courseSlatesClause(mode) {
  if (mode === 'hide') return { 'libraryOrigin.kind': { $ne: 'course' }, 'options.learn.compiled': { $ne: true } }
  if (mode === 'only') return { $or: [{ 'libraryOrigin.kind': 'course' }, { 'options.learn.compiled': true }] }
  return null
}

/** Whether a slate document is a course slate (the same rule as the clause). */
export const isCourseSlate = (slate) => slate?.libraryOrigin?.kind === 'course' || slate?.options?.learn?.compiled === true

/** The chip's words: "Course slates · 3". */
export const courseSlatesLabel = (count) => `Course slates${Number.isInteger(count) ? ` · ${count}` : ''}`
export const COURSE_SLATES_HINT = 'Slates from courses you copied or made are listed here, not in My slates.'
