// "They are the same student", said after somebody answered "a new student" (service.mjs newStudent): the student gets the
// account from before back, under the name they have now, with what they made in the new one (join-accounts.mjs). The new
// one closes as anyone's who left. It can be said while the account from before is still kept: 30 days.
//
// What is under way is written on the student's row first (joining), and the last thing taken off. While it is there neither
// account opens, by any door, and whoever writes this roster next finishes it first (service.mjs oneAtATime).
import { JOINING_WORDS } from '../../imports/api/common/together.mjs'
import { deletesAt } from './retention.mjs'

/** What a sign-in answers while two accounts are put together: this code, and JOINING_WORDS. */
export { JOINING_WORDS }
export const JOINING = 'putting_together'

const LEFT = 'left:'
const newestFirst = (a, b) => new Date(b.createdAt || b.archivedAt) - new Date(a.createdAt || a.archivedAt)

export function createSameAfterAll({ identities, classes, users, joinAccounts, io, now, leftRowId, usedByStudent, seatPeople, seatAfter, projectStands, endKeptShares, settleAccounts, settleTeams }) {
  const at = () => new Date(now())
  const student = (userId) => ({ _id: userId, createdByRoster: true, 'classroom.student': true })

  /**
   * The students of these rows who were said to be new, while it can still be taken back.
   * → Map(row id → { row, left, on }): left, the row of the account from before; on, the day that is deleted
   */
  async function open(connection, rows) {
    const out = new Map()
    const here = rows.filter((row) => row.role === 'student' && !row.archivedAt && !row.tombstone && !row.wasNamed && !row.renamed && !row.joining && !row.linkedAt)
    if (!here.length || connection.status === 'disconnected') return out
    const closed = (await identities.find({ connectionId: connection._id, externalId: { $gte: LEFT, $lt: 'left;' }, role: 'student' }).toArray()).filter((left) => left.userId && !left.joined && !left.linkedAt && left.createdByRoster)
    if (!closed.length) return out
    const byId = new Map(closed.map((left) => [left._id, left]))
    // whose it was: its id is made of both (leftRowId)
    const mine = (row) => [...byId.values()].filter((left) => left._id === leftRowId({ _id: row._id, userId: left.userId }) && left.userId !== row.userId).sort(newestFirst)[0]
    const found = here.map((row) => ({ row, left: mine(row) })).filter((one) => one.left)
    const ids = found.flatMap(({ row, left }) => [left.userId, row.userId].filter(Boolean))
    const accounts = new Map((ids.length ? await users.find({ _id: { $in: ids } }, { projection: { classroom: 1 } }).toArray() : []).map((user) => [user._id, user]))
    for (const { row, left } of found) {
      const [before, current] = [accounts.get(left.userId), accounts.get(row.userId)]
      // an account being deleted does not come back, and a person's own is never closed with the class
      if (!before?.classroom?.student || before.classroom.deletingAt || (row.userId && (!current?.classroom?.student || current.classroom.deletingAt))) continue
      // (put back by itself, on the roster's card: nothing deletes it)
      const on = left.archivedAt ? deletesAt(left, connection) : null
      if (on && on <= now()) continue
      out.set(row._id, { row, left, on: on ? new Date(on) : null })
    }
    return out
  }

  /** What stood in both accounts and was not mixed, for as long as the closed one is kept. → Map(row id → { courses, on }) */
  async function kept(connection, rows) {
    const ids = new Set(rows.map((row) => row._id))
    const closed = await identities.find({ connectionId: connection._id, externalId: { $gte: LEFT, $lt: 'left;' }, role: 'student' }).toArray()
    const out = new Map()
    for (const left of closed.sort(newestFirst)) if (left.joined && ids.has(left.joined.row) && left.joined.courses?.length && !out.has(left.joined.row)) out.set(left.joined.row, { courses: left.joined.courses, on: new Date(deletesAt(left, connection)) })
    return out
  }

  /** The answer: written down first (joining), then done. seen: join-accounts.mjs lookOnce, for many at once. */
  async function take(connection, { row, left }, { seen = null } = {}) {
    const from = row.userId || null
    const begun = await identities.updateOne({ _id: row._id, userId: from, joining: { $exists: false } }, {
      $set: { joining: { from, to: left.userId, left: left._id, at: at(), ...(from && usedByStudent(row) && { work: true }), ...(left.claimedAt && { claimedAt: left.claimedAt }) } },
    })
    if (begun.matchedCount) await finish(connection, await identities.findOne({ _id: row._id }), { seen })
  }

  /** One that is under way, from wherever it stopped. */
  async function finish(connection, row, { seen = null } = {}) {
    const { from, to, left, work, claimedAt } = row.joining
    const both = [from, to].filter(Boolean)
    for (const userId of both) await users.updateOne(student(userId), { $set: { 'classroom.joining': row.joining.at } })
    for (const userId of both) await io.endSessions?.(userId)
    const closed = from ? leftRowId({ _id: row._id, userId: from }) : null
    // the student deleted meanwhile (another server took the claim over while this one stood still): nothing is written for
    // them any more, and no row says their name
    const deleted = async () => {
      if (await identities.findOne({ _id: row._id, tombstone: { $ne: true } }, { projection: { _id: 1 } })) return false
      await identities.deleteMany({ _id: { $in: [left, closed].filter(Boolean) } })
      return true
    }
    if (await deleted()) return
    if (from) {
      if (!(await identities.findOne({ _id: closed }))) {
        await identities.insertOne({
          _id: closed, connectionId: connection._id, source: row.source, districtId: row.districtId, externalId: LEFT + closed, role: 'student', first: row.first, last: row.last,
          email: null, grade: null, ageBand: row.ageBand, schoolIds: row.schoolIds || [], userId: from, createdByRoster: true, ...(row.sharesIn && { sharesIn: row.sharesIn }),
          claimedAt: row.claimedAt || null, createdAt: at(), archivedAt: at(), gone: { at: at(), by: 'person' }, joined: { to, row: row._id }, wasIn: [],
        })
      }
      // their places, the copies in them with them
      if (row.userId === from) {
        for (const one of await classes.find({ connectionId: connection._id, studentIds: row.externalId, archivedAt: null, projectId: { $ne: null } }).toArray()) {
          if (await projectStands(one)) await seatPeople(connection, one, { students: { add: [], remove: [row.externalId] } })
        }
      }
      if (await deleted()) return
      await endKeptShares(connection, [LEFT + closed])
      if (work) await joinAccounts.join(from, to, { seen })
    }
    // the row has the account from before, which opens nothing yet (joining), and that has their places
    await seatAfter(connection, row.externalId, async () => {
      await identities.updateOne({ _id: row._id, userId: from, tombstone: { $ne: true } }, {
        $set: { userId: to, createdByRoster: true, moving: true, ...(claimedAt && { claimedAt }) }, $unset: { newAccountId: '', sharesIn: '', placesWait: '', cardStopped: '' },
      })
      await users.updateOne(student(to), {
        $set: { 'profile.firstName': row.first, 'profile.lastName': row.last, 'classroom.ageBand': row.ageBand },
        ...(connection.status !== 'disconnected' && { $unset: { 'classroom.archivedAt': '' } }), ...(from && { $addToSet: { 'classroom.had': from } }),
      })
      return { modifiedCount: (await identities.findOne({ _id: row._id }, { projection: { userId: 1 } }))?.userId === to ? 1 : 0 }
    })
    if (await deleted()) return
    if (from) {
      // once more: what was being saved as the sessions ended
      const { courses } = work ? await joinAccounts.join(from, to, { seen }) : { courses: [] }
      await identities.updateOne({ _id: closed }, { $set: { moving: true, 'joined.courses': courses } })
    }
    if (await deleted()) return
    await identities.deleteOne({ _id: left })
    await settleAccounts(connection)
    await settleTeams(connection._id, { only: both, byHand: true })
    for (const userId of both) await users.updateOne(student(userId), { $unset: { 'classroom.joining': '' } })
    await identities.updateOne({ _id: row._id }, { $unset: { joining: '' } })
  }

  /** Whatever a stopped server left under way here. One that cannot be finished now is logged, and nobody else waits for it; one whose accounts are being deleted is not finished. */
  async function finishAll(connection) {
    for (const row of await identities.find({ 'joining.at': { $exists: true }, connectionId: connection._id }).toArray()) {
      try {
        if (await users.findOne({ _id: { $in: [row.joining.from, row.joining.to].filter(Boolean) }, 'classroom.deletingAt': { $exists: true } }, { projection: { _id: 1 } })) continue
        await finish(connection, row)
      } catch (error) {
        io.log?.(`could not put the accounts of ${row._id} together: ${error?.message || error}`)
      }
    }
  }

  /** Whether this row's account is part of an answer under way: it is not deleted then, however long that waits. */
  const underWay = async (row) => Boolean(row.userId && await users.findOne({ _id: row.userId, 'classroom.joining': { $exists: true } }, { projection: { _id: 1 } }))

  /**
   * The student is being deleted (service.mjs deleteStudent, under the roster's claim): the rows of every other account of
   * theirs, which go with them. Two accounts that could not be put together are not any more: each only waits to go.
   */
  async function alsoTheirs(connection, row) {
    if (row.joining) {
      const { from, to, left } = row.joining
      // whose they are first, so a delete that stops here finds them again
      await identities.updateMany({ _id: { $in: [left, from && leftRowId({ _id: row._id, userId: from })].filter(Boolean) }, connectionId: connection._id }, { $set: { joined: { to: row.userId || to, row: row._id, courses: [] } } })
      for (const userId of [from, to].filter(Boolean)) await users.updateOne(student(userId), { $set: { 'classroom.deletingAt': at() }, $unset: { 'classroom.joining': '' } })
      await identities.updateOne({ _id: row._id }, { $unset: { joining: '' } })
    }
    return (await identities.find({ connectionId: connection._id, externalId: { $gte: LEFT, $lt: 'left;' }, role: 'student' }).toArray()).filter((one) => one.joined?.row === row._id && one.userId)
  }

  /** The other accounts of these students, closed or still being put together with theirs. → Map(row id → [account id]) */
  async function others(connection, rows) {
    const out = new Map(rows.filter((row) => row.joining).map((row) => [row._id, [row.joining.from, row.joining.to].filter((userId) => userId && userId !== row.userId)]))
    const ids = new Set(rows.map((row) => row._id))
    for (const one of await identities.find({ connectionId: connection._id, externalId: { $gte: LEFT, $lt: 'left;' }, role: 'student' }).toArray()) {
      if (one.userId && ids.has(one.joined?.row)) out.set(one.joined.row, [...new Set([...(out.get(one.joined.row) || []), one.userId])])
    }
    return out
  }

  /** Before the closed one is deleted: what was saved in it after it closed goes along too. */
  async function lastLook(left) {
    if (!left.joined || !left.userId || !(await users.findOne({ _id: left.joined.to, 'classroom.deletingAt': { $exists: false } }, { projection: { _id: 1 } }))) return
    await joinAccounts.join(left.userId, left.joined.to)
  }

  /** For many at once: what is there to move, read once for them all (join-accounts.mjs). */
  const lookOnce = (list) => joinAccounts.lookOnce(list.map(({ row }) => row.userId).filter(Boolean))

  return { open, kept, take, finishAll, underWay, alsoTheirs, others, lastLook, lookOnce }
}
