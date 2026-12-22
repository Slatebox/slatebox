// What a sync changes: the mapped roster (mapper.mjs) against what Slatebox holds for the
// connection. Pure: lists in, a plan out; service.mjs writes the plan.
//
// Rules (every source):
// - Every write is keyed by the external id. The same input twice plans nothing the second time.
// - After a successful FULL sync, people and classes not seen are archived. A read that did not come
//   whole, or a delta, archives only what the source marked deleted (tobedeleted): it takes nobody
//   out of a class, clears nothing, and names another teacher only when it says who that is.
// - An archived person seen again is restored (their work was kept), as Clever requires.
// - A tombstoned person (a district admin deleted them) is never made again: blocked.
// - A dropped enrollment removes the grant; the class keeps the student's copies in a hidden
//   "Left the class" folder (service.mjs).

import { classProjectName } from './model.mjs'

const PERSON_FIELDS = ['role', 'first', 'last', 'email', 'grade', 'ageBand', 'schoolIds']
const CLASS_FIELDS = ['title', 'name', 'period', 'term', 'course', 'schoolId', 'primaryTeacherId']

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const diff = (before, after, fields) => {
  const set = {}
  for (const field of fields) if (!same(before[field], after[field])) set[field] = after[field] ?? null
  return set
}
const minus = (a = [], b = []) => {
  const other = new Set(b)
  return a.filter((x) => !other.has(x))
}

/**
 * mapped      mapRoster(...)
 * identities  the connection's rosterIdentities rows ({ externalId, archivedAt, tombstone, ...fields })
 * classes     the connection's rosterClasses rows ({ externalId, archivedAt, studentIds, coTeacherIds, ...fields })
 * ok          whether the read finished (a failed or partial read archives nothing)
 * hold        what waits for a person (stop.mjs removalsOf): with it, the plan only adds; whatever takes someone out is left out
 * → { people: { create, update, restore, archive, blocked }, classes: { create, update, restore, archive }, changes }
 */
export function reconcile({ mapped, identities = [], classes = [], ok: whole = true, hold = null }) {
  const ok = whole && !hold
  const full = ok && mapped.mode !== 'delta'
  const removed = hold ? {} : { people: mapped.removed?.people, classes: mapped.removed?.classes, enrollments: mapped.enrollments?.removed }
  const heldTerms = new Set((hold?.classes || []).filter((one) => one.set.term).map((one) => one.externalId))
  const known = new Map(identities.map((row) => [row.externalId, row]))
  const blocked = new Set(identities.filter((row) => row.tombstone).map((row) => row.externalId))
  const people = { create: [], update: [], restore: [], archive: [], blocked: [] }
  const seen = new Set()
  for (const person of mapped.people) {
    seen.add(person.externalId)
    if (blocked.has(person.externalId)) {
      people.blocked.push(person.externalId)
      continue
    }
    const row = known.get(person.externalId)
    if (!row) {
      people.create.push(person)
      continue
    }
    if (row.archivedAt) people.restore.push(person.externalId)
    const set = diff(row, person, PERSON_FIELDS)
    if (!full) {
      for (const field of Object.keys(set)) if (set[field] === null) delete set[field]
      // a missing list says nothing of their schools
      if (!ok) delete set.schoolIds
    }
    if (Object.keys(set).length) people.update.push({ externalId: person.externalId, set })
  }
  const removedPeople = new Set(removed.people || [])
  // a class the roster now names no teacher for, made before: it waits for one as it is (mapper.mjs teacherless), and
  // nobody's place ends for that
  const waitingClasses = (mapped.teacherless || []).filter((cls) => classes.some((row) => row.externalId === cls.externalId && !row.archivedAt))
  const stillListed = new Set(waitingClasses.flatMap((cls) => cls.studentIds))
  for (const row of identities) {
    if (row.archivedAt || row.tombstone) continue
    if (removedPeople.has(row.externalId) || (full && !seen.has(row.externalId) && !stillListed.has(row.externalId) && row.source !== 'manual')) people.archive.push(row.externalId)
  }

  const out = { create: [], update: [], restore: [], archive: [] }
  const knownClasses = new Map(classes.map((row) => [row.externalId, row]))
  const seenClasses = new Set()
  const clean = (ids) => ids.filter((id) => !blocked.has(id))
  // a waiting class takes the roster's changes of its people as any class does, and keeps its teacher and its details
  const waiting = waitingClasses.map((cls) => {
    const row = classes.find((one) => one.externalId === cls.externalId)
    return { ...cls, title: row.title, name: row.name, period: row.period ?? null, term: row.term ?? null, course: row.course ?? null, schoolId: row.schoolId ?? null, primaryTeacherId: row.primaryTeacherId, primarySure: false }
  })
  for (const cls of [...mapped.classes, ...waiting]) {
    seenClasses.add(cls.externalId)
    const next = { ...cls, studentIds: clean(cls.studentIds), coTeacherIds: clean(cls.coTeacherIds) }
    const row = knownClasses.get(cls.externalId)
    if (!row) {
      out.create.push(next)
      continue
    }
    if (row.archivedAt) out.restore.push(cls.externalId)
    const holds = !full && next.primaryTeacherId !== row.primaryTeacherId && (Boolean(hold) || !next.primarySure)
    if (!full) {
      // what the read does not say stays as it is; someone it lists where the teacher is missing teaches beside them
      if (holds) next.coTeacherIds = [...next.coTeacherIds, next.primaryTeacherId].sort()
      for (const field of ['period', 'term', 'course', 'schoolId']) next[field] = next[field] ?? row[field] ?? null
      if (heldTerms.has(row.externalId)) next.term = row.term ?? null
      if (holds) next.primaryTeacherId = row.primaryTeacherId
      next.coTeacherIds = next.coTeacherIds.filter((id) => id !== next.primaryTeacherId)
      next.name = classProjectName({ title: next.title, period: next.period, term: next.term?.title })
    }
    const set = diff(row, next, CLASS_FIELDS)
    // a delta names the class's enrollments that changed only: it adds, and removes what it marks deleted
    const studentsNow = full ? next.studentIds : [...new Set([...(row.studentIds || []), ...next.studentIds])]
    const coNow = full ? next.coTeacherIds : [...new Set([...(row.coTeacherIds || []), ...next.coTeacherIds])]
    const change = {
      externalId: cls.externalId,
      set,
      students: { add: minus(studentsNow, row.studentIds), remove: minus(row.studentIds, studentsNow) },
      coteachers: { add: minus(coNow, row.coTeacherIds), remove: minus(row.coTeacherIds, coNow) },
    }
    if (Object.keys(set).length || change.students.add.length || change.students.remove.length || change.coteachers.add.length || change.coteachers.remove.length) out.update.push(change)
  }
  // a delta's enrollments of classes it does not list
  if (!full) {
    const changes = new Map()
    const changeOf = (classId) => {
      if (!changes.has(classId)) changes.set(classId, { externalId: classId, set: {}, students: { add: [], remove: [] }, coteachers: { add: [], remove: [] } })
      return changes.get(classId)
    }
    for (const e of mapped.enrollments?.active || []) {
      const row = knownClasses.get(e.classId)
      if (!row || seenClasses.has(e.classId) || blocked.has(e.userId)) continue
      if (e.role === 'student' && !(row.studentIds || []).includes(e.userId)) changeOf(e.classId).students.add.push(e.userId)
      if (e.role !== 'student' && e.userId !== row.primaryTeacherId && !(row.coTeacherIds || []).includes(e.userId)) changeOf(e.classId).coteachers.add.push(e.userId)
    }
    for (const e of removed.enrollments || []) {
      const row = knownClasses.get(e.classId)
      if (!row) continue
      if ((row.studentIds || []).includes(e.userId)) changeOf(e.classId).students.remove.push(e.userId)
      if ((row.coTeacherIds || []).includes(e.userId)) changeOf(e.classId).coteachers.remove.push(e.userId)
    }
    for (const change of changes.values()) {
      const existing = out.update.find((u) => u.externalId === change.externalId)
      if (existing) {
        existing.students.add.push(...change.students.add)
        existing.students.remove.push(...change.students.remove)
        existing.coteachers.remove.push(...change.coteachers.remove.filter((id) => !existing.coteachers.remove.includes(id)))
      } else out.update.push(change)
    }
  }
  // a person tombstoned or archived leaves every class
  const leaving = new Set([...people.archive, ...people.blocked])
  if (leaving.size) {
    for (const row of classes) {
      if (row.archivedAt || (full && seenClasses.has(row.externalId))) continue
      const gone = (row.studentIds || []).filter((id) => leaving.has(id))
      if (!gone.length) continue
      const existing = out.update.find((u) => u.externalId === row.externalId)
      if (existing) existing.students.remove.push(...gone.filter((id) => !existing.students.remove.includes(id)))
      else out.update.push({ externalId: row.externalId, set: {}, students: { add: [], remove: gone }, coteachers: { add: [], remove: [] } })
    }
  }
  const removedClasses = new Set(removed.classes || [])
  for (const row of classes) {
    if (row.archivedAt) continue
    if (removedClasses.has(row.externalId) || (full && !seenClasses.has(row.externalId) && row.source !== 'manual')) out.archive.push(row.externalId)
  }

  const changes = people.create.length + people.update.length + people.restore.length + people.archive.length
    + out.create.length + out.update.length + out.restore.length + out.archive.length
  return { people, classes: out, changes }
}
