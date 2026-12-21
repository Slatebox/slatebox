// The stop: a sync that would take many people out at once takes nobody out until a person who oversees the roster says
// so. Pure: the plan of a sync (reconcile.mjs) and the rows it is for, in; what waits for that person, out.
// service.mjs holds it back, shows it on the Classes page and, once confirmed, does exactly it.
import { createHash } from 'node:crypto'
import { termEnded } from './retention.mjs'

// a team, a school or the whole roster may lose this many people in one sync, or this share of them, before it stops
export const STOP_PEOPLE = 3
export const STOP_SHARE = 1 / 4

/** Whether losing `ended` of `before` people is too many for a sync to do by itself. */
export const tooMany = (ended, before) => ended > STOP_PEOPLE && ended > before * STOP_SHARE

/**
 * What the plan takes away, by class: { externalId, archive?, students: [id], coteachers: [id], set: { primaryTeacherId?, term? } }.
 * A term moved into the past counts: its class closes.
 */
export function removalsOf(plan, classes = [], now = Date.now()) {
  const known = new Map(classes.map((row) => [row.externalId, row]))
  const archive = new Set(plan.classes.archive)
  const out = new Map([...archive].map((externalId) => [externalId, { externalId, archive: true, students: [], coteachers: [], set: {} }]))
  for (const { externalId, set, students, coteachers } of plan.classes.update) {
    const row = known.get(externalId)
    if (!row || archive.has(externalId)) continue
    const past = set.term && termEnded(set.term, now) && !termEnded(row.term, now)
    const held = { ...(set.primaryTeacherId && { primaryTeacherId: set.primaryTeacherId }), ...(past && { term: set.term }) }
    if (students.remove.length || coteachers.remove.length || Object.keys(held).length) out.set(externalId, { externalId, students: [...students.remove].sort(), coteachers: [...coteachers.remove].sort(), set: held })
  }
  return { people: [...plan.people.archive].sort(), classes: [...out.values()].sort((a, b) => (a.externalId < b.externalId ? -1 : 1)) }
}

/** Whether the plan takes away anything that already waits (the rows' leaving): it goes on waiting, however little is left of it. */
function stillHeld(removals, identities, classes) {
  const people = new Set(identities.filter((row) => row.leaving).map((row) => row.externalId))
  if (removals.people.some((id) => people.has(id))) return true
  const waits = new Map(classes.filter((row) => row.leaving).map((row) => [row.externalId, row]))
  return removals.classes.some((one) => {
    const row = waits.get(one.externalId)
    if (!row) return false
    // a class that was to go holds everyone in it
    const held = row.leaving.archive ? [...(row.studentIds || []), ...(row.coTeacherIds || [])] : [...row.leaving.students, ...row.leaving.coteachers]
    return Boolean(one.archive) || held.some((id) => one.students.includes(id) || one.coteachers.includes(id)) || Object.keys(one.set).some((field) => row.leaving.archive || row.leaving.set[field])
  })
}

/**
 * Whether this plan stops, and what then waits.
 *   → null, or { key, people, of, classes: [{ externalId, name, people }], removals }
 * It stops when a team (a teacher's classes), a school or the whole roster would lose too many of its people, counted as
 * those left with no class in it, or when a school or the roster that had people would have none, or no admin. What already
 * waits stops it too, until it is confirmed or listed again.
 * key names exactly this change: the same one tomorrow has the same key, any other has another.
 */
export function stopOf({ plan, identities = [], classes = [], now = Date.now() }) {
  const removals = removalsOf(plan, classes, now)
  if (!removals.people.length && !removals.classes.length) return null
  const gone = new Set(removals.people)
  const blocked = new Set(identities.filter((row) => row.tombstone).map((row) => row.externalId))
  const taken = new Map(removals.classes.map((one) => [one.externalId, one]))
  const changes = new Map(plan.classes.update.map((one) => [one.externalId, one]))
  const groups = new Map()
  const add = (when, cls, ids) => {
    for (const [name, school] of [[`team ${cls.primaryTeacherId}`, false], ...(cls.schoolId ? [[`school ${cls.schoolId}`, true]] : [])]) {
      if (!groups.has(name)) groups.set(name, { school, before: new Set(), after: new Set() })
      for (const id of ids) if (id && !blocked.has(id)) groups.get(name)[when].add(id)
    }
  }
  const everyone = (cls) => [cls.primaryTeacherId, ...(cls.coTeacherIds || []), ...(cls.studentIds || [])]
  const lost = new Set(removals.people)
  const lines = []
  const restored = new Set(plan.classes.restore)
  for (const row of classes) {
    if (row.archivedAt && !restored.has(row.externalId)) continue
    const before = everyone(row).filter((id) => id && !blocked.has(id))
    const one = taken.get(row.externalId)
    const change = changes.get(row.externalId)
    const out = new Set([...(one?.students || []), ...(one?.coteachers || []), ...(one?.set.primaryTeacherId ? [row.primaryTeacherId] : [])])
    const closes = one?.archive || Boolean(one?.set.term)
    const joins = [...(change?.students.add || []), ...(change?.coteachers.add || []), change?.set.primaryTeacherId]
    const after = closes ? [] : [...before.filter((id) => !out.has(id)), ...joins].filter((id) => id && !gone.has(id))
    if (!row.archivedAt) {
      add('before', row, before)
      const left = before.filter((id) => !after.includes(id))
      for (const id of left) lost.add(id)
      if (left.length) lines.push({ externalId: row.externalId, name: row.name, people: left.length })
    }
    add('after', row, after)
  }
  for (const cls of plan.classes.create) add('after', cls, everyone(cls).filter((id) => !gone.has(id)))
  const people = identities.filter((row) => !row.archivedAt && !row.tombstone && row.source !== 'manual').map((row) => row.externalId)
  // the whole roster: everyone on it or in a class now; gone when the roster drops them, or their last class
  const inClass = { before: new Set(), after: new Set() }
  for (const { before, after } of groups.values()) {
    for (const id of before) inClass.before.add(id)
    for (const id of after) inClass.after.add(id)
  }
  const all = [...new Set([...people, ...inClass.before])]
  groups.set('roster', { school: true, before: new Set(all), after: new Set(all.filter((id) => !gone.has(id) && (inClass.after.has(id) || !inClass.before.has(id)))) })
  // the school admins who can answer here: a sync never takes the last of them away by itself, or nobody would see it wait
  const admins = identities.filter((row) => row.role === 'admin' && row.userId && !row.archivedAt && !row.tombstone).map((row) => row.externalId)
  groups.set('admins', { school: true, before: new Set(admins), after: new Set(admins.filter((id) => !gone.has(id))) })
  const stops = [...groups.values()].some(({ school, before, after }) => {
    const ended = [...before].filter((id) => !after.has(id)).length
    return tooMany(ended, before.size) || (school && before.size > 0 && after.size === 0)
  })
  if (!stops && !stillHeld(removals, identities, classes)) return null
  const key = createHash('sha256').update(JSON.stringify(removals)).digest('base64url').slice(0, 24)
  return { key, people: lost.size, of: new Set([...people, ...lost]).size, classes: lines.sort((a, b) => b.people - a.people), removals }
}
