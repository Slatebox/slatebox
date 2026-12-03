/* eslint-disable no-restricted-syntax, no-continue */
// A Google Classroom class → the canonical roster every roster source is read into (Slatebox Classes,
// server/roster/model.mjs): one class, its students, and the teacher who brought it in. Pure.
//
// - Ids are Google account ids, the same id Google sign-in gives, so a student who later signs in with
//   their school Google account is the same person. Nobody is ever matched by email (no email is read).
// - Classroom gives no grade level or age: every student is age band unknown, which Slatebox treats as
//   under 13 (a classroom-mode student account) until the school says otherwise.
// - Only the teacher who imports is the class's teacher here; other Classroom teachers are left out
//   (a teacher's own import never brings in another teacher's details).
// - Parents and guardians are never read (Classroom's guardians API is not called).

export const CLASSROOM_SOURCE = 'google'
export const CLASS_PREFIX = 'gc:'

/**
 * course   courseView (client.mjs)
 * teacher  { googleId, first, last } of the person importing
 * students [personView]
 * → the canonical roster, mode 'bulk' (a full read of that one class: someone gone from it leaves it)
 */
export function classroomRoster({ course, teacher, students = [] }) {
  const classId = CLASS_PREFIX + course.id
  const seen = new Set()
  const people = []
  for (const s of students) {
    if (!s?.googleId || seen.has(s.googleId) || s.googleId === teacher?.googleId) continue
    seen.add(s.googleId)
    people.push(s)
  }
  const users = people.map((s) => ({ externalId: s.googleId, role: 'student', first: s.first || '', last: s.last || '', grades: [], orgIds: [], status: 'active' }))
  const enrollments = people.map((s) => ({ externalId: `${classId}:${s.googleId}`, classId, userId: s.googleId, role: 'student', primary: false, status: 'active' }))
  if (teacher?.googleId) {
    users.unshift({ externalId: teacher.googleId, role: 'teacher', first: teacher.first || '', last: teacher.last || '', grades: [], orgIds: [], status: 'active' })
    enrollments.unshift({ externalId: `${classId}:${teacher.googleId}`, classId, userId: teacher.googleId, role: 'teacher', primary: true, status: 'active' })
  }
  return {
    source: CLASSROOM_SOURCE,
    mode: 'bulk',
    orgs: [],
    terms: [],
    courses: [],
    classes: [{ externalId: classId, title: course.name, ...(course.section && { period: course.section }), termIds: [], status: 'active' }],
    users,
    enrollments,
  }
}
