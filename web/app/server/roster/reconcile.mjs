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
// - A student's id that comes with another first name, on a row somebody has signed in with, waits for the teacher (ask):
//   the same student, or a new one the school gave the id to (service.mjs sameStudent). When that is much of a class at
//   once, nothing is taken of those students and whoever oversees the roster is asked once (renumbered).
// - The same for staff, whose names and address both say whose the id is (anotherStaff): whoever oversees the roster is asked
//   (service.mjs sameStaff), once for many of a school.
// - A dropped enrollment removes the grant; the class keeps the student's copies in a hidden
//   "Left the class" folder (service.mjs).

import { classProjectName } from './model.mjs'
import { tooMany } from './stop.mjs'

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

const words = (name) => String(name || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const within = (a, b) => a.every((word) => b.includes(word)) || b.every((word) => a.includes(word))
// short forms that are not the start of the name (Rob and Robert are)
const SHORT_FORMS = [
  ['robert', 'bob', 'bobby'], ['william', 'bill', 'billy'], ['richard', 'dick', 'rick'], ['james', 'jim', 'jimmy'], ['john', 'jack', 'johnny'], ['edward', 'ted', 'ned'], ['anthony', 'tony'],
  ['elizabeth', 'betty', 'beth', 'liz', 'lizzie', 'eliza'], ['margaret', 'peggy', 'meg', 'maggie'], ['katherine', 'catherine', 'kate', 'katie', 'kathy', 'cathy'], ['theodore', 'ted'],
  ['charles', 'chuck', 'charlie'], ['michael', 'mike', 'mikey'], ['francisco', 'paco', 'pancho'], ['jose', 'pepe'], ['joseph', 'joe', 'joey'], ['alexander', 'sasha', 'xander'], ['henry', 'hank', 'harry'],
]
const shortForm = (a, b) => (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a))) || SHORT_FORMS.some((names) => names.includes(a) && names.includes(b))
// often only the last name's initial is kept: it fits any name that starts with it. A missing one says nothing.
const lastFits = (a, b) => !a.length || !b.length || within(a, b) || (Math.min(a.join('').length, b.join('').length) === 1 && a[0][0] === b[0][0])

/**
 * Whether a row's name reads as another student's. Case, accents, a middle name and the order of the words never make
 * another one. For a student who was there all along another first name does, brothers and sisters included, unless it is
 * a short form beside the same last name; a last name alone does not. For one who comes back (away), any other name does.
 */
export function anotherStudent(before, after, { away = false } = {}) {
  const [first, last, firstNow, lastNow] = [words(before.first), words(before.last), words(after.first), words(after.last)]
  if (!first.length || !firstNow.length) return false
  const fits = lastFits(last, lastNow)
  if (within(first, firstNow)) return away && !fits
  if (last.join('').length > 1 && lastNow.join('').length > 1 && same([...first, ...last].sort(), [...firstNow, ...lastNow].sort())) return false
  return away || !(fits && shortForm(first[0], firstNow[0]))
}

/**
 * Whether a staff row reads as another person's: both names are others, or one of them and the address. One name alone (a
 * marriage, a short first name), or the address alone, is the same person. What a read leaves out says nothing.
 */
export function anotherStaff(before, after) {
  const [first, last, firstNow, lastNow] = [words(before.first), words(before.last), words(after.first), words(after.last)]
  if (same([...first, ...last].sort(), [...firstNow, ...lastNow].sort())) return false
  const names = [first.length && firstNow.length && !within(first, firstNow), !lastFits(last, lastNow)].filter(Boolean).length
  const address = Boolean(before.email && after.email) && before.email.toLowerCase() !== after.email.toLowerCase()
  return names === 2 || (names === 1 && address)
}
/** Whether a read names somebody else on a row: a student for a student, staff for staff. */
const reads = (row, person, { away = Boolean(row.archivedAt) } = {}) => (row.role === 'student') === (person.role === 'student') &&
  (row.role === 'student' ? anotherStudent(row, person, { away }) : anotherStaff(row, person))

/**
 * Whether a row waits for somebody to say whose it is: its id came with another name, asked about one by one (wasNamed) or
 * once for many (renamed). Every way in asks this one question, and opens nothing until it is answered.
 * One exception (before: true, for what somebody had before the change): while many names wait, a card printed before
 * the change still opens the account it was printed for, with its places in classes. Whoever holds one is the student from
 * before, and a new list of ids must not lock a whole class out. Anything new is refused, and the school's sign-in too.
 * What no name can tell: an id given to another child with the same last name and the same first name, or a short form of it.
 */
export const waitsForAnswer = (row, { before = false } = {}) => Boolean(row?.wasNamed || (row?.renamed && !before))
/** The same, for a write that must not reach such a row. */
export const NOT_WAITING = Object.freeze({ wasNamed: { $exists: false }, renamed: { $exists: false } })

/** Whether a student has signed in with the row. */
export const usedByStudent = (row) => Boolean(row.role === 'student' && row.userId && (row.claimedAt || row.linkedAt))

/** Whether staff have linked their account to the row, or come in through their school with it. */
export const usedByStaff = (row) => Boolean(row.role !== 'student' && row.userId && (row.claimedAt || row.linkedAt))
const used = (row) => usedByStudent(row) || usedByStaff(row)
/** What a row keeps of the person from before, while somebody is asked whose it is. */
export const nameBefore = (row, at) => ({ first: row.first, last: row.last, ...(row.role !== 'student' && { email: row.email || null }), at })

/**
 * The people whose names a read changes for a large part of a class, or of the roster, at once: the school gave out new
 * ids, so nothing of what it says of them is taken (service.mjs confirmRenamed). Empty when nobody has signed in as any of them.
 *   changed  externalId -> the name the read has, for everyone who reads as another; lists: each class's students, before and now,
 *   or each school's staff; everyone: the roster's students, or its staff
 */
function renumberedOf(changed, lists, everyone, known) {
  const out = new Map()
  for (const list of [...lists, everyone]) {
    const ids = [...new Set(list)].filter((id) => changed.has(id))
    if (tooMany(ids.length, new Set(list).size)) for (const id of ids) out.set(id, changed.get(id))
  }
  return [...out.keys()].some((id) => known.has(id) && used(known.get(id))) ? out : new Map()
}

/**
 * mapped      mapRoster(...)
 * identities  the connection's rosterIdentities rows ({ externalId, archivedAt, tombstone, ...fields })
 * classes     the connection's rosterClasses rows ({ externalId, archivedAt, studentIds, coTeacherIds, ...fields })
 * ok          whether the read finished (a failed or partial read archives nothing)
 * hold        what waits for a person (stop.mjs removalsOf): with it, the plan only adds; whatever takes someone out is left out
 * → { people: { create, update, restore, archive, blocked, ask?, same?, unusedCards?, renumbered?, asNamed? }, classes: { create, update, restore, archive }, changes }
 *   ask: people whose id may be another person's now; same: ones who waited, listed under their name from before again
 *   unusedCards: people under another name whom nobody signed in as: nothing to ask, but a card printed under the name from before stops
 *   renumbered: [{ externalId, first, last }], left as they are in everything; asNamed: ones who were, and are not any more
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
  // who reads as another person now, with those of an earlier read this one says nothing of
  const changed = new Map(identities.filter((row) => row.renamed && !row.tombstone && (!full || !row.archivedAt)).map((row) => [row.externalId, row.renamed]))
  for (const person of mapped.people) {
    const row = known.get(person.externalId)
    changed.delete(person.externalId)
    if (row && !row.tombstone && !row.wasNamed && reads(row, person)) changed.set(person.externalId, { first: person.first, last: person.last, ...(row.role !== 'student' && { email: person.email || row.email || null }) })
  }
  const students = [...new Set([...identities.filter((row) => row.role === 'student' && !row.archivedAt && !row.tombstone).map((row) => row.externalId), ...mapped.people.filter((one) => one.role === 'student').map((one) => one.externalId)])]
  const staff = new Map([...identities.filter((row) => row.role !== 'student' && !row.archivedAt && !row.tombstone), ...mapped.people.filter((one) => one.role !== 'student')].map((one) => [one.externalId, one]))
  const schools = [...new Set([...staff.values()].flatMap((one) => one.schoolIds || []))].map((id) => [...staff.values()].filter((one) => (one.schoolIds || []).includes(id)).map((one) => one.externalId))
  const renumbered = new Map([...renumberedOf(changed, [...classes.filter((row) => !row.archivedAt).map((row) => row.studentIds || []), ...mapped.classes.map((cls) => cls.studentIds)], students, known), ...renumberedOf(changed, schools, [...staff.keys()], known)])
  if (renumbered.size) people.renumbered = [...renumbered].map(([externalId, name]) => ({ ...name, externalId })).sort((a, b) => (a.externalId < b.externalId ? -1 : 1))
  const readNow = new Set(mapped.people.map((one) => one.externalId))
  const asNamed = identities.filter((row) => row.renamed && !renumbered.has(row.externalId) && (full || readNow.has(row.externalId))).map((row) => row.externalId)
  if (asNamed.length) people.asNamed = asNamed
  for (const person of mapped.people) {
    seen.add(person.externalId)
    if (renumbered.has(person.externalId)) continue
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
    if (row.wasNamed) {
      if (person.first && used(row) && !reads({ ...row, ...row.wasNamed }, person, { away: true }) && (row.role === 'student') === (person.role === 'student')) people.same = [...(people.same || []), person.externalId]
    } else if (reads(row, person)) {
      const list = used(row) ? 'ask' : 'unusedCards'
      people[list] = [...(people[list] || []), person.externalId]
    }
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
  if (renumbered.size) {
    const others = (ids) => ids.filter((id) => !renumbered.has(id))
    for (const cls of out.create) cls.studentIds = others(cls.studentIds)
    for (const cls of out.create) cls.coTeacherIds = others(cls.coTeacherIds)
    for (const change of out.update) for (const list of ['students', 'coteachers']) change[list] = { add: others(change[list].add), remove: others(change[list].remove) }
    out.update = out.update.filter((one) => Object.keys(one.set).length || [one.students, one.coteachers].some((list) => list.add.length || list.remove.length))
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
