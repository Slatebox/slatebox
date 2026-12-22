// The canonical roster → what Slatebox makes of it: one team per primary teacher, each class a
// project in that team, students and co-teachers members of it, district and school admins
// overseers of the connection. Pure.
//
//   class (section)          a class project in its primary teacher's team, named
//                            "Biology 1 · P3 · Spring 2027"
//   primary teacher          owns the team (made at the first sync or first sign-in); project manager
//   other teacher, aide      project editor of that class and a 'coteacher' member of the team: they
//                            see only the classes they co-teach (their own team is made too where
//                            they are primary)
//   student                  a 'student' member of the teacher's team, project viewer (learner)
//   administrator            oversight of the connection: district-wide, or its schools only
//   parent, guardian, contact  never here (each reader drops them)
// A class with no teacher is not made (counted in skipped.noTeacher). One already made stays, waiting for a teacher, its
// people still listed (teacherless: reconcile.mjs keeps it as it is).
import { ageBandOf, gradeCode, schoolsBand } from './age-band.mjs'
import { classProjectName, initialOf } from './model.mjs'

const byId = (rows) => new Map(rows.map((row) => [row.externalId, row]))

// The term a class runs in: of the terms it names, the shortest (a semester before its school year).
function termFor(cls, terms) {
  const named = cls.termIds.map((id) => terms.get(id)).filter(Boolean)
  if (!named.length) return null
  const length = (t) => (t.start && t.end ? Date.parse(t.end) - Date.parse(t.start) : Number.MAX_SAFE_INTEGER)
  const term = [...named].sort((a, b) => length(a) - length(b))[0]
  return { externalId: term.externalId, title: term.title, start: term.start || null, end: term.end || null }
}

/**
 * roster   the canonical roster (model.mjs)
 * options  { districtId, schoolBands: { [schoolId]: { band, reason } }, fullNames: false }
 * → {
 *   district: { externalId, name }, schools: [{ externalId, name }],
 *   classes: [{ externalId, title, name, period, term, course, schoolId, primaryTeacherId, coTeacherIds, studentIds }],
 *   people: [{ externalId, role, first, last, email, grade, ageBand, schoolIds, adminScope? }],
 *   enrollments: { active: [{ classId, userId, role }], removed: [{ classId, userId }] },
 *   removed: { people: [externalId], classes: [externalId] },
 *   terms: [{ externalId, title, start, end }],
 *   skipped: { noTeacher, guardians },
 * }
 */
export function mapRoster(roster, { districtId = null, schoolBands = {}, fullNames = false } = {}) {
  const active = (rows) => rows.filter((row) => row.status !== 'tobedeleted')
  const gone = (rows) => rows.filter((row) => row.status === 'tobedeleted').map((row) => row.externalId)
  const districtOrg = active(roster.orgs).find((o) => o.type === 'district')
  const district = { externalId: districtId || districtOrg?.externalId || null, name: districtOrg?.name || null }
  const schools = active(roster.orgs).filter((o) => o.type === 'school').map((o) => ({ externalId: o.externalId, name: o.name }))
  const schoolIds = new Set(schools.map((s) => s.externalId))
  const terms = byId(active(roster.terms))
  const courses = byId(active(roster.courses))
  const users = byId(active(roster.users))

  // enrollments by class (active ones), and the ones a delta marks deleted
  const byClass = new Map()
  const removedEnrollments = []
  const activeEnrollments = []
  for (const e of roster.enrollments) {
    if (e.status === 'tobedeleted') {
      removedEnrollments.push({ classId: e.classId, userId: e.userId })
      continue
    }
    if (!users.has(e.userId) && roster.mode !== 'delta') continue
    activeEnrollments.push({ classId: e.classId, userId: e.userId, role: e.role, primary: e.primary })
    if (!byClass.has(e.classId)) byClass.set(e.classId, [])
    byClass.get(e.classId).push(e)
  }

  const classes = []
  let noTeacher = 0
  const teacherless = []
  const referenced = new Map() // person -> Set of schoolIds through classes
  const touch = (userId, schoolId) => {
    if (!referenced.has(userId)) referenced.set(userId, new Set())
    if (schoolId) referenced.get(userId).add(schoolId)
  }
  for (const cls of active(roster.classes)) {
    const rows = byClass.get(cls.externalId) || []
    const teachers = rows.filter((e) => (e.role === 'teacher' || e.role === 'aide') && users.get(e.userId)?.role !== 'student')
    const sorted = [...teachers].sort((a, b) => (b.primary - a.primary) || ((a.role === 'teacher' ? 0 : 1) - (b.role === 'teacher' ? 0 : 1)) || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0))
    const primary = sorted[0]?.userId || null
    if (!primary) {
      noTeacher += 1
      const studentIds = [...new Set(rows.filter((e) => e.role === 'student' && users.get(e.userId)?.role === 'student').map((e) => e.userId))].sort()
      teacherless.push({ externalId: cls.externalId, studentIds, coTeacherIds: [] })
      continue
    }
    const coTeacherIds = [...new Set(sorted.slice(1).map((e) => e.userId))].filter((id) => id !== primary).sort()
    const studentIds = [...new Set(rows.filter((e) => e.role === 'student' && users.get(e.userId)?.role === 'student').map((e) => e.userId))].sort()
    const term = termFor(cls, terms)
    const course = cls.courseId && courses.get(cls.courseId) ? { externalId: cls.courseId, title: courses.get(cls.courseId).title, code: courses.get(cls.courseId).code || null } : null
    const schoolId = cls.schoolId && (schoolIds.has(cls.schoolId) || !schools.length) ? cls.schoolId : cls.schoolId || null
    const title = cls.title || course?.title || 'Class'
    classes.push({
      externalId: cls.externalId,
      title,
      name: classProjectName({ title, period: cls.period, term: term?.title }),
      period: cls.period || null,
      term,
      course,
      schoolId,
      primaryTeacherId: primary,
      // whether the roster itself names them the teacher: a list that is not whole may only miss the one who is (reconcile.mjs)
      primarySure: sorted[0].role === 'teacher' && sorted[0].primary === true,
      coTeacherIds,
      studentIds,
    })
    for (const id of [primary, ...coTeacherIds, ...studentIds]) touch(id, schoolId)
  }

  // the people a class names, and every administrator
  const people = []
  for (const user of users.values()) {
    const inClass = referenced.has(user.externalId)
    if (!inClass && user.role !== 'admin') continue
    const schoolList = [...new Set([...(user.orgIds || []).filter((id) => schoolIds.has(id) || !schools.length), ...(referenced.get(user.externalId) || [])])].filter((id) => id !== district.externalId).sort()
    const band = schoolsBand(ageBandOf({ role: user.role, grades: user.grades }), schoolList, schoolBands, user.role)
    const student = user.role === 'student'
    const person = {
      externalId: user.externalId,
      role: user.role,
      first: user.first || '',
      // a student is shown by first name and last initial: unless the district asks, that is all that is kept
      last: student && !fullNames ? initialOf(user.last) : user.last || '',
      // a student's address is never a sign-in here, so it is not kept at all (least data)
      email: student ? null : user.email || null,
      grade: student ? gradeCode(user.grades?.[0]) || null : null,
      ageBand: band,
      schoolIds: schoolList,
    }
    if (user.role === 'admin') {
      const districtWide = user.adminScope === 'district' || (user.orgIds || []).includes(district.externalId) || (!schoolList.length && user.adminScope !== 'school')
      person.adminScope = districtWide ? 'district' : 'school'
    }
    people.push(person)
  }
  people.sort((a, b) => (a.externalId < b.externalId ? -1 : 1))

  return {
    district,
    schools,
    terms: [...terms.values()].map((t) => ({ externalId: t.externalId, title: t.title, start: t.start || null, end: t.end || null })),
    classes,
    people,
    enrollments: { active: activeEnrollments, removed: removedEnrollments },
    removed: { people: gone(roster.users), classes: gone(roster.classes) },
    skipped: { noTeacher, guardians: roster.dropped?.people || 0 },
    teacherless,
    mode: roster.mode === 'delta' ? 'delta' : 'bulk',
  }
}
