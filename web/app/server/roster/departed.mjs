// Whether a person has left a school's roster, and what they still hold of its classes (off the roster).
//
// One rule, asked by every door: someone has LEFT a district's roster when no staff row of theirs on it is current
// (archived, marked deleted, deleted by the sweep, or never there) and they are neither someone who oversees it with
// no row of their own (a school admin) nor its holder account. A roster a teacher keeps themselves (typed or their own
// file) has no such rule. leftRoster answers it for one roster; holds answers what they still hold on those they left.
//
// A class goes to the teacher its roster names (service.mjs handOverClasses), and away from someone who left. Until it
// has gone, its row, its project and the team it sits in may still name them: a hand-over that stopped half way, or one
// waiting for its next step. Whatever those say, someone who left has no right in such a class: not as its teacher or
// co-teacher, not as its project's owner or editor, not as an admin or owner of its team. Every door that decides a
// class right asks here first:
//   - the class doors (service.mjs classOf, listClasses, connectionFor): cards, codes, the class, its students, the roster;
//   - a project's role (projects/project-access.mjs roleIn), and so a slate's project role, trash, delete, export;
//   - a team claim (AuthManager.userHasClaim) and a team owner's right (teams/team-owner.mjs): team export, settings, calls;
//   - a team owner's trash rights (trash/meteor.js teamsOwnedBy).
// Back on the roster (a row of theirs current again), the class is theirs again as before.
//
// Meteor-free: identities (rosterIdentities), classes (rosterClasses), projects, connections (rosterConnections), each
// with find().toArray(). Nearly everyone: two indexed reads (their roster rows, classes naming them) that find nothing.

const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
const none = () => ({ classIds: new Set(), projectIds: new Set(), orgIds: new Set() })

/** The roster's holder account (service.mjs holderAccount): it keeps classes nobody can take yet. */
export const holderIdOf = (connectionId) => `rosterholder-${connectionId}`
/** A roster a teacher keeps themselves: typed classes, or their own file. */
export const ownRoster = (connection) => connection.source === 'manual' || connection.scope === 'teacher'
/** Who oversees a roster by its row: who connected it, and its roster admins. */
export const overseesRow = (connection, userId) => Boolean(connection) && (connection.ownerUserId === userId || (connection.adminUserIds || []).includes(userId))
const current = (row) => !row.archivedAt && !row.tombstone

/** The rule, on rows already read: whether this person has left this roster (see the top of this file). */
export function hasLeft(connection, userId, rows, { taught = false } = {}) {
  if (!connection || !isId(userId) || ownRoster(connection) || userId === holderIdOf(connection._id)) return false
  const staff = rows.filter((row) => row.connectionId === connection._id && row.role !== 'student')
  if (staff.some(current)) return false
  // a school admin who oversees it and was never on its list (someone a class of it names as its teacher was: their row
  // may be gone, 30 days after it ended, but they still left)
  return !(staff.length === 0 && !taught && overseesRow(connection, userId))
}

export function createDepartedHolds({ identities, classes, projects, connections, organizations = null }) {
  const rowsOf = (userId) => identities.find({ userId }, { projection: { connectionId: 1, externalId: 1, archivedAt: 1, tombstone: 1, role: 1 } }).toArray()

  /** Of these rosters, the ones this person has left. */
  async function leftOf(userId, connectionIds, rows, taughtOn = new Set()) {
    const ids = [...new Set(connectionIds)].filter(isId)
    if (!ids.length) return new Set()
    const rosters = await connections.find({ _id: { $in: ids } }, { projection: { source: 1, scope: 1, ownerUserId: 1, adminUserIds: 1 } }).toArray()
    return new Set(rosters.filter((connection) => hasLeft(connection, userId, rows, { taught: taughtOn.has(connection._id) })).map((connection) => connection._id))
  }

  /**
   * The classes this person holds on a roster they left, with their projects and teams: { classIds, projectIds, orgIds }
   * (Sets, empty for nearly everyone). Held: the class names them as its teacher or co-teacher, or its project is theirs.
   */
  async function holds(userId) {
    const out = none()
    if (!isId(userId)) return out
    // the teams a roster made for them (service.mjs teacherTeam): held for as long as they are off that roster, also once no
    // class names them any more and their roster row is gone
    const [rows, teaching, made] = await Promise.all([
      rowsOf(userId),
      classes.find({ teacherUserId: userId }).toArray(),
      organizations ? organizations.find({ 'classroom.teacherId': userId }, { projection: { _id: 1, 'classroom.districtConnectionId': 1 } }).toArray() : [],
    ])
    const teams = made.filter((team) => isId(team.classroom?.districtConnectionId))
    const staff = rows.filter((row) => row.role !== 'student')
    if (!staff.length && !teaching.length && !teams.length) return out
    const reach = [...new Set([...staff.map((row) => row.connectionId), ...teaching.map((row) => row.connectionId), ...teams.map((team) => team.classroom.districtConnectionId)])]
    const left = await leftOf(userId, reach, rows, new Set(teaching.map((row) => row.connectionId)))
    if (!left.size) return out
    const on = [...left]
    const found = new Map(teaching.filter((row) => left.has(row.connectionId)).map((row) => [row._id, row]))
    // co-teaching, by their rows on the rosters they left
    const externalIds = staff.filter((row) => left.has(row.connectionId)).map((row) => row.externalId).filter(isId)
    if (externalIds.length) for (const row of await classes.find({ connectionId: { $in: on }, coTeacherIds: { $in: externalIds } }).toArray()) found.set(row._id, row)
    // a class project still theirs, its row already naming someone else (a hand-over that stopped)
    const drives = await projects.find({ ownerId: userId, parentId: null }, { projection: { _id: 1, orgId: 1 } }).toArray()
    const driveOrg = new Map(drives.map((drive) => [drive._id, drive.orgId]))
    for (let i = 0; i < drives.length; i += 1000) {
      for (const row of await classes.find({ connectionId: { $in: on }, projectId: { $in: drives.slice(i, i + 1000).map((drive) => drive._id) } }).toArray()) found.set(row._id, row)
    }
    for (const team of teams) if (left.has(team.classroom.districtConnectionId)) out.orgIds.add(team._id)
    for (const row of found.values()) {
      out.classIds.add(row._id)
      if (row.projectId) out.projectIds.add(row.projectId)
      for (const orgId of [row.orgId, driveOrg.get(row.projectId), ...(row.handingOver || [])]) if (isId(orgId)) out.orgIds.add(orgId)
    }
    // a team where they still teach a class of another roster, or one of their own, stays theirs to run: what of the roster
    // they left is in it is shut to them slate by slate (staff-reach.mjs), and its classes' projects by the drives above
    for (const row of teaching) if (!left.has(row.connectionId) && !row.archivedAt) out.orgIds.delete(row.orgId)
    return out
  }

  return {
    holds,
    /** Whether this person has left this roster (connection: its row). */
    leftRoster: async (userId, connection, { taught = false } = {}) => Boolean(connection) && isId(userId) && hasLeft(connection, userId, await rowsOf(userId), { taught }),
    /** Whether this person may not act in this team by a team claim or a team owner's right now. */
    heldTeam: async (userId, orgId) => isId(orgId) && (await holds(userId)).orgIds.has(orgId),
    /** The drives this person has no role in now, whatever their owner or grants say. */
    heldDrives: async (userId) => (await holds(userId)).projectIds,
  }
}
