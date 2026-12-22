/* eslint-disable no-underscore-dangle */
// People named on a slate are named as members of a team (methods/slateAccess.js configureMember takes nobody else, and keeps
// the team's id on the row). A name counts only while its person is in that team, and is ended when they go. The slate rule asks
// standingGrants on every read (methods/slate-role.mjs), so nothing here has to run for access to stop; ending the rows is what
// keeps a person who joins again from finding the old ones.
//
// An ended row stays, with when and why, so that one person can put a wrong one back on purpose: { slateAccessPermissionId:
// 'NONE', endedAt, endedWhy, endedRole (the role it had) }. NONE, so that a reader that knows nothing of endedAt gives nothing.
//
// A row a school's roster ended has endedUntil too: until then it counts again when the roster lists the person in the team
// again (returned), and after it the row is deleted (expireLeft). Any other way out of the team, or into it, takes that away
// from it (forgetLeft), and with it what the roster ended in the team's projects (forgetProjects, projects/left-shares.mjs).
// Runs without Meteor; sharing/named-access-meteor.js has the real collections.
import { isMemberOf } from '../teams/memberships.mjs'

const id = (value) => (typeof value === 'string' && value ? value : null)

/** Why a row ended. */
export const ENDED = Object.freeze({ left: 'left the team', removed: 'removed from the team', directory: 'removed by the company directory', roster: 'removed by the school roster', rejoined: 'was out of the team before joining again' })

/** The fields the rule reads of a row (besides its link's own guard), and of the person asking. */
export const GRANT_FIELDS = Object.freeze({ slateId: 1, type: 1, userId: 1, accessKey: 1, slateAccessPermissionId: 1, orgId: 1, endedAt: 1 })
/** The same, for methods/slate-role.mjs deckAuthorRole, which reads what an ended row was. */
export const FORMER_GRANT_FIELDS = Object.freeze({ ...GRANT_FIELDS, endedRole: 1 })
export const PERSON_FIELDS = Object.freeze({ orgId: 1, isOrgOwner: 1, teams: 1 })

/** The team a name lasts with: the slate's; for a slate in no team, the one the person was named through; or null (unknown). */
export const teamOfName = (slate, row) => id(slate?.orgId) || id(row?.orgId)

// Rows met whose team cannot be told: they go on as they were. Said now and then, as a count only.
let unknown = 0
let saidAt = 0
function noteUnknown(now) {
  unknown += 1
  if (now - saidAt < 3600000) return
  saidAt = now
  console.info(`[named-access] names whose team cannot be told, met since this server started: ${unknown}`) // eslint-disable-line no-console
}

/**
 * The rows that count now for this person: never an ended one, and their own name only while they are an active member of its
 * team (whichever team they are switched to). user: PERSON_FIELDS; one read without them is in no team. Other people's names
 * and the links are as they are.
 */
const keptNamesIn = (user, orgId) => Array.isArray(user?.teams) && user.teams.some((entry) => entry?.orgId === orgId && entry.via === 'roster' && entry.keptNames === true)

export function standingGrants(slate, rows, user, { now = Date.now() } = {}) {
  if (!Array.isArray(rows)) return []
  return rows.filter((row) => {
    if (row.endedAt) return false
    if (!row.userId || row.userId !== user?._id) return true
    const team = teamOfName(slate, row)
    // a school class moved them out of the team while the roster still lists them: their names there stay theirs
    // (roster/service.mjs leaveTeam keepShares, until they leave the roster)
    if (team) return isMemberOf(user, team) || keptNamesIn(user, team)
    noteUnknown(now)
    return true
  })
}

export function createNamedAccess({ slateAccess, slates, slateTrash, users = null, forgetProjects = async () => {}, now = Date.now }) {
  /** The person's rows on the team's slates (one in the trash comes back with its names), and through it on slates in no team. */
  async function rowsIn(userId, orgId, which = { endedAt: null }) {
    const rows = await slateAccess.find({ userId, ...which }, { projection: { _id: 1, slateId: 1, orgId: 1, slateAccessPermissionId: 1, endedRole: 1 } }).toArray()
    if (!rows.length) return rows
    const query = { _id: { $in: [...new Set(rows.map((row) => row.slateId))] } }
    const [here, trashed] = await Promise.all([slates, slateTrash].map((from) => from.find(query, { projection: { _id: 1, orgId: 1, userId: 1 } }).toArray()))
    const byId = new Map([...trashed, ...here].map((slate) => [slate._id, slate]))
    return rows.filter((row) => teamOfName(byId.get(row.slateId), row) === orgId).map((row) => ({ ...row, ownerId: byId.get(row.slateId)?.userId ?? null }))
  }
  // What is open asks its access again when the slate's sharingRevision moves (link-protection/live-recheck.mjs).
  const askAgain = (rows) => slates.updateMany({ _id: { $in: [...new Set(rows.map((row) => row.slateId))] } }, { $inc: { sharingRevision: 1 } })

  /** What a roster ended in team orgId for this person comes back no more. */
  async function forgetLeft(userId, orgId) {
    if (!id(userId) || !id(orgId)) return
    await forgetProjects(userId, orgId)
    const rows = await rowsIn(userId, orgId, { endedUntil: { $exists: true } })
    if (rows.length) await slateAccess.updateMany({ _id: { $in: rows.map((row) => row._id) } }, { $unset: { endedUntil: '' } })
  }

  /** Of these rows, the ones on a slate a student account owns (none known without users: every row ends). */
  async function onStudentSlates(rows) {
    const owners = [...new Set(rows.map((row) => row.ownerId).filter((one) => one && one !== null))]
    if (!users || !owners.length) return new Set()
    const students = await users.find({ _id: { $in: owners }, 'classroom.student': true }, { projection: { _id: 1 } }).toArray()
    const ids = new Set(students.map((one) => one._id))
    return new Set(rows.filter((row) => ids.has(row.ownerId)).map((row) => row._id))
  }

  /**
   * A student whose slates in team orgId keep classmates' names (a class moved those classmates out: keptNames) leaves
   * the roster: those names end with it, and open pages ask again. Names of the team's present members are as they were.
   */
  async function ownerLeft(ownerId, orgId, why, { until = null } = {}) {
    if (!id(ownerId) || !id(orgId) || !users) return 0
    const owned = (await slates.find({ userId: ownerId }, { projection: { _id: 1, orgId: 1, userId: 1 } }).toArray())
    if (!owned.length) return 0
    const byId = new Map(owned.map((slate) => [slate._id, slate]))
    const named = (await slateAccess.find({ slateId: { $in: [...byId.keys()] }, userId: { $nin: [null, ownerId] }, endedAt: null }, { projection: { _id: 1, slateId: 1, userId: 1, orgId: 1, slateAccessPermissionId: 1 } }).toArray())
      .filter((row) => teamOfName(byId.get(row.slateId), row) === orgId)
    if (!named.length) return 0
    const people = new Map((await users.find({ _id: { $in: [...new Set(named.map((row) => row.userId))] } }, { projection: PERSON_FIELDS }).toArray()).map((one) => [one._id, one]))
    const rows = named.filter((row) => { const person = people.get(row.userId); return !isMemberOf(person, orgId) && keptNamesIn(person, orgId) })
    if (!rows.length) return 0
    const endedAt = new Date(now())
    await slateAccess.bulkWrite(rows.map((row) => ({
      updateOne: {
        filter: { _id: row._id, endedAt: null },
        update: { $set: { slateAccessPermissionId: 'NONE', endedAt, endedWhy: why, endedRole: row.slateAccessPermissionId ?? 'NONE', ...(until && { endedUntil: until }) } },
      },
    })), { ordered: false })
    await askAgain(rows)
    return rows.length
  }

  // studentsKeep: a class moved them out and the roster still lists them: their names on students' slates stay (the
  // student and the people they named are unaffected), the rest end
  async function end(userId, orgId, why, { until = null, studentsKeep = false } = {}) {
    if (!id(userId) || !id(orgId)) return 0
    if (!until) await forgetLeft(userId, orgId)
    let rows = await rowsIn(userId, orgId)
    if (studentsKeep && rows.length) {
      const kept = await onStudentSlates(rows)
      rows = rows.filter((row) => !kept.has(row._id))
    }
    if (!rows.length) return 0
    const endedAt = new Date(now())
    await slateAccess.bulkWrite(rows.map((row) => ({
      updateOne: {
        filter: { _id: row._id, userId, endedAt: null },
        update: { $set: { slateAccessPermissionId: 'NONE', endedAt, endedWhy: why, endedRole: row.slateAccessPermissionId ?? 'NONE', ...(until && { endedUntil: until }) } },
      },
    })), { ordered: false })
    await askAgain(rows)
    return rows.length
  }

  return Object.freeze({
    ownerLeft,
    /** The person is out of team orgId: their names there end, and open pages ask again. until: a roster ended it (returned). */
    membershipEnded: (userId, orgId, why, { until = null, studentsKeep = false } = {}) => end(userId, orgId, why, { until, studentsKeep }),
    /**
     * The person is about to join team orgId, and is not in it: what they were named on in an earlier membership ends first
     * (people who left before names ended with it). Before the join, so the old names never count for a moment.
     * byRoster: the roster lists them again in a team it took them out of. What it ended waits for returned; a name with
     * no end date counts again when the roster lists the person again.
     */
    membershipStarting: async (userId, orgId, { byRoster = false } = {}) => (byRoster ? 0 : end(userId, orgId, ENDED.rejoined)),
    forgetLeft,
    /** The roster lists the person in team orgId again: the names it ended count again, with the roles they had. */
    async returned(userId, orgId) {
      if (!id(userId) || !id(orgId)) return 0
      const rows = await rowsIn(userId, orgId, { endedUntil: { $gt: new Date(now()) } })
      for (const row of rows) {
        await slateAccess.updateOne({ _id: row._id, endedUntil: { $exists: true } }, {
          $set: { slateAccessPermissionId: row.endedRole ?? 'NONE' }, $unset: { endedAt: '', endedWhy: '', endedRole: '', endedUntil: '' },
        })
      }
      if (rows.length) await askAgain(rows)
      return rows.length
    },
    /** Someone confirmed that they left: what still waits does so until then. */
    async extendLeft(userId, orgIds, until) {
      for (const orgId of orgIds) {
        const rows = await rowsIn(userId, orgId, { endedUntil: { $gt: new Date(now()), $lt: until } })
        if (rows.length) await slateAccess.updateMany({ _id: { $in: rows.map((row) => row._id) } }, { $set: { endedUntil: until } })
      }
    },
    /** The rows whose time is over go. */
    expireLeft: () => slateAccess.deleteMany({ endedUntil: { $lte: new Date(now()) } }),
    /** The team turned the person's membership off and may turn it on again: the names wait with it, and open pages ask again. */
    async membershipPaused(userId, orgId) {
      if (!id(userId) || !id(orgId)) return 0
      const rows = await rowsIn(userId, orgId)
      if (rows.length) await askAgain(rows)
      return rows.length
    },
    /** The account is deleted: its names go with it. */
    async accountGone(userId) {
      if (!id(userId)) return 0
      const rows = await slateAccess.find({ userId }, { projection: { _id: 1, slateId: 1 } }).toArray()
      if (!rows.length) return 0
      await slateAccess.deleteMany({ userId })
      await askAgain(rows)
      return rows.length
    },
    /** The rows of theirs that count no more though nothing ended them: what a browser is not sent (publications.js). */
    async formerRowIds(user) {
      if (!id(user?._id)) return []
      const rows = await slateAccess.find({ userId: user._id, endedAt: null, orgId: { $exists: true } }, { projection: { _id: 1, orgId: 1 } }).toArray()
      return rows.filter((row) => id(row.orgId) && !isMemberOf(user, row.orgId)).map((row) => row._id)
    },
  })
}
