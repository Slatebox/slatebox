// The stop: a sync that would take many people out at once takes nobody out until a person who oversees the roster says
// so. Pure: the plan of a sync (reconcile.mjs) and the rows it is for, in; what waits for that person, out.
// service.mjs holds it back, shows it on the Classes page and, once confirmed, does exactly it.
import { createHash } from 'node:crypto'
import { DAY_MS } from './model.mjs'
import { termEnded } from './retention.mjs'

// a team, a school or the whole roster may lose this many people in one sync, or this share of them, before it stops
export const STOP_PEOPLE = 3
export const STOP_SHARE = 1 / 4
// ... counting whoever syncs took out over this long before it, so a few missing each day add up
export const STOP_DAYS = 7
/** Those of a class's row a sync took out lately (its left), nobody having confirmed it. */
export const leftLately = (row, now) => (row.left || []).filter((one) => new Date(one.at).valueOf() + STOP_DAYS * DAY_MS > now)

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

/** Whether the plan takes away anything that already waits (the rows' leaving, under this key) or that a person put back: it waits, however little is left of it. */
function stillHeld(removals, identities, classes, key) {
  const people = new Set(identities.filter((row) => row.putBack || (key && row.leaving === key)).map((row) => row.externalId))
  if (removals.people.some((id) => people.has(id))) return true
  const rows = new Map(classes.filter((row) => row.putBack || (key && row.leaving?.key === key)).map((row) => [row.externalId, row]))
  return removals.classes.some((one) => {
    const row = rows.get(one.externalId)
    if (!row) return false
    if (row.putBack || one.archive) return true
    // a class that was to go holds everyone in it
    const { archive, students, coteachers, set } = row.leaving
    const held = archive ? [...(row.studentIds || []), ...(row.coTeacherIds || [])] : [...students, ...coteachers]
    return held.some((id) => one.students.includes(id) || one.coteachers.includes(id)) || Object.keys(one.set).some((field) => archive || set[field])
  })
}

/** What waits under this key, read from the rows it is written on (leaving), as a plan. What has gone by now is not in it. */
export function heldPlan({ identities = [], classes = [] }, key) {
  const rows = classes.filter((row) => row.leaving?.key === key && !row.archivedAt)
  return {
    people: { create: [], update: [], restore: [], blocked: [], archive: identities.filter((row) => row.leaving === key && !row.archivedAt && !row.tombstone).map((row) => row.externalId) },
    classes: {
      create: [], restore: [], archive: rows.filter((row) => row.leaving.archive).map((row) => row.externalId),
      update: rows.filter((row) => !row.leaving.archive).map(({ externalId, leaving: { set, students, coteachers } }) => ({ externalId, set: { ...set }, students: { add: [], remove: [...students] }, coteachers: { add: [], remove: [...coteachers] } })),
    },
  }
}

/**
 * The plan of a read that is not the whole roster (partial, or a delta), with what waits (held, a heldPlan) and the read
 * does not list again: such a read ends no wait by itself, and what it lists again waits no longer.
 */
export function withHeld(plan, held, mapped, classes = [], now = Date.now()) {
  const people = new Set(mapped.people.map((one) => one.externalId))
  const listed = new Map(mapped.classes.map((one) => [one.externalId, one]))
  const active = new Set((mapped.enrollments?.active || []).map((one) => `${one.classId} ${one.userId}`))
  const archive = [...new Set([...plan.people.archive, ...held.people.archive.filter((id) => !people.has(id))])]
  const closes = [...new Set([...plan.classes.archive, ...held.classes.archive.filter((id) => !listed.has(id))])]
  const update = plan.classes.update.map((one) => ({ ...one, set: { ...one.set }, students: { add: [...one.students.add], remove: [...one.students.remove] }, coteachers: { add: [...one.coteachers.add], remove: [...one.coteachers.remove] } }))
  const changeOf = (externalId) => {
    let one = update.find((change) => change.externalId === externalId)
    if (!one) update.push(one = { externalId, set: {}, students: { add: [], remove: [] }, coteachers: { add: [], remove: [] } })
    return one
  }
  const more = (list, ids) => list.push(...ids.filter((id) => !list.includes(id)))
  for (const { externalId, set, students, coteachers } of held.classes.update) {
    const cls = listed.get(externalId)
    const here = (id) => active.has(`${externalId} ${id}`) || Boolean(cls && (cls.studentIds.includes(id) || cls.coTeacherIds.includes(id) || cls.primaryTeacherId === id))
    const one = changeOf(externalId)
    more(one.students.remove, students.remove.filter((id) => !here(id)))
    more(one.coteachers.remove, coteachers.remove.filter((id) => !here(id)))
    if (set.primaryTeacherId && !one.set.primaryTeacherId && !(cls?.primarySure && cls.primaryTeacherId !== set.primaryTeacherId)) one.set.primaryTeacherId = set.primaryTeacherId
    if (set.term && !one.set.term && !(cls?.term && !termEnded(cls.term, now))) one.set.term = set.term
  }
  const gone = new Set(archive)
  for (const row of classes) {
    if (row.archivedAt || closes.includes(row.externalId)) continue
    const students = (row.studentIds || []).filter((id) => gone.has(id))
    const coteachers = (row.coTeacherIds || []).filter((id) => gone.has(id))
    if (!students.length && !coteachers.length) continue
    more(changeOf(row.externalId).students.remove, students)
    more(changeOf(row.externalId).coteachers.remove, coteachers)
  }
  return { ...plan, people: { ...plan.people, archive }, classes: { ...plan.classes, archive: closes, update } }
}

/**
 * Whether this plan stops, and what then waits.
 *   → null, or { key, people, of, recent, classes: [{ externalId, name, people }], removals }
 * It stops when a team (a teacher's classes), a school or the whole roster would lose too many of its people, counted as
 * those left with no class in it, or when a school or the roster that had people would have none, or no admin. A class that
 * had students and would have none stops it whatever the numbers, unless its term has ended. What already waits (held: its
 * key) or was put back by a person stops it too, until it is confirmed or listed again.
 * recent: how many more syncs took out of the same place in the STOP_DAYS before; they count towards too many.
 * key names exactly this change, with everyone in a class that closes: the same one tomorrow has the same key, any other has another.
 */
export function stopOf({ plan, identities = [], classes = [], now = Date.now(), held = null }) {
  const removals = removalsOf(plan, classes, now)
  if (!removals.people.length && !removals.classes.length) return null
  const gone = new Set(removals.people)
  const blocked = new Set(identities.filter((row) => row.tombstone).map((row) => row.externalId))
  const taken = new Map(removals.classes.map((one) => [one.externalId, one]))
  const changes = new Map(plan.classes.update.map((one) => [one.externalId, one]))
  const groups = new Map()
  const add = (when, cls, ids) => {
    for (const [name, school] of [[`team ${cls.primaryTeacherId}`, false], ...(cls.schoolId ? [[`school ${cls.schoolId}`, true]] : [])]) {
      if (!groups.has(name)) groups.set(name, { school, before: new Set(), after: new Set(), lately: new Set() })
      for (const id of ids) if (id && !blocked.has(id)) groups.get(name)[when].add(id)
    }
  }
  const everyone = (cls) => [cls.primaryTeacherId, ...(cls.coTeacherIds || []), ...(cls.studentIds || [])]
  const lost = new Set(removals.people)
  const lines = []
  const closing = []
  let emptied = false
  const restored = new Set(plan.classes.restore)
  for (const row of classes) {
    add('lately', row, leftLately(row, now).map((one) => one.externalId))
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
      if (closes) closing.push([row.externalId, [...new Set(before)].sort()])
      const students = (row.studentIds || []).filter((id) => !blocked.has(id))
      const stay = one?.archive ? [] : [...students.filter((id) => !out.has(id)), ...(change?.students.add || [])].filter((id) => !gone.has(id))
      if (students.length && !stay.length && !row.readOnly && !termEnded(row.term, now)) emptied = true
      for (const id of left) lost.add(id)
      if (left.length) lines.push({ externalId: row.externalId, name: row.name, people: left.length })
    }
    add('after', row, after)
  }
  for (const cls of plan.classes.create) add('after', cls, everyone(cls).filter((id) => !gone.has(id)))
  const people = identities.filter((row) => !row.archivedAt && !row.tombstone && row.source !== 'manual').map((row) => row.externalId)
  // the whole roster: everyone on it or in a class now; gone when the roster drops them, or their last class
  const inClass = { before: new Set(), after: new Set(), lately: new Set() }
  for (const { before, after, lately } of groups.values()) {
    for (const id of lately) inClass.lately.add(id)
    for (const id of before) inClass.before.add(id)
    for (const id of after) inClass.after.add(id)
  }
  const all = [...new Set([...people, ...inClass.before])]
  groups.set('roster', { school: true, lately: inClass.lately, before: new Set(all), after: new Set(all.filter((id) => !gone.has(id) && (inClass.after.has(id) || !inClass.before.has(id)))) })
  // the school admins who can answer here: a sync never takes the last of them away by itself, or nobody would see it wait
  const admins = identities.filter((row) => row.role === 'admin' && row.userId && !row.archivedAt && !row.tombstone).map((row) => row.externalId)
  groups.set('admins', { school: true, before: new Set(admins), after: new Set(admins.filter((id) => !gone.has(id))) })
  const recent = new Set()
  let stops = emptied
  for (const { school, before, after, lately = new Set() } of groups.values()) {
    if (![...before].some((id) => !after.has(id))) continue
    const ended = [...new Set([...before, ...lately])].filter((id) => !after.has(id))
    if (!tooMany(ended.length, new Set([...before, ...lately]).size) && !(school && after.size === 0)) continue
    stops = true
    for (const id of ended) if (!lost.has(id)) recent.add(id)
  }
  if (!stops && !stillHeld(removals, identities, classes, held)) return null
  const key = createHash('sha256').update(JSON.stringify([removals, closing.sort((a, b) => (a[0] < b[0] ? -1 : 1))])).digest('base64url').slice(0, 24)
  return { key, recent: recent.size, people: lost.size, of: new Set([...people, ...lost]).size, classes: lines.sort((a, b) => b.people - a.people), removals }
}
