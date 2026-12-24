// Whether a board may keep somebody's first name (imports/api/common/mover-name.mjs). The name goes wherever the slate goes,
// so it is kept only when it is known to be fine: nobody's silence is taken for "not a student". No Meteor: injected stores.
//   identities     rosterIdentities: a class list's people → their accounts
//   grants         projectAccess: a student's seat in a class's project (learner)
//   classes        rosterClasses, each with the team it sits in (orgId)
//   organizations  a team made for classes says so (classroom)
//   driveOf(projectId)      the project a slate lies in, at its root (projects/project-access.mjs)
//   managesTeam(userId, orgId)   the team's owner or an admin of it now (common/team-person.js)
import { membershipIn } from '../teams/memberships.mjs'

const isId = (value) => typeof value === 'string' && value.length > 0
const KEEP_MS = 30_000
const KEEP_MOST = 5_000

export function createBoardNames(stores) {
  const { driveOf, managesTeam } = stores
  async function staffAt(account, rows, orgId) {
    const member = membershipIn(account, orgId)
    if (member && (member.role === 'coteacher' || await managesTeam(account._id, orgId))) return true
    const lists = [...new Set(rows.filter((row) => row.role !== 'student' && !row.archivedAt && !row.tombstone).map((row) => row.connectionId))]
    return Boolean(await stores.classes.findOne({ orgId, $or: [{ teacherUserId: account._id }, { connectionId: { $in: lists } }] }, { projection: { _id: 1 } }))
  }

  /**
   * account: { _id, orgId, isOrgOwner, teams }; slate: { userId, orgId, projectId }. →
   *   'name'   known to be fine: nothing says they are or were a student, and no team this slate belongs to has classes,
   *            or they teach or run it
   *   'class'  a student's work on a class's slate
   *   null     anything else, also when a lookup finds no project or no team where the slate names one. (One that fails
   *            throws.)
   * Somebody who left the class counts as a student until the class list drops them for good (roster/service.mjs
   * sweepIdentity). After that nothing here says so: on slates of no class they are anybody.
   * A slate belongs to its own team and to that of the project it lies in: it keeps its team when it moves into a project.
   */
  return async function known(account, slate) {
    const id = account?._id
    if (!isId(id) || !slate) return null
    const [rows, seat, drive] = await Promise.all([
      stores.identities.find({ userId: id }, { projection: { role: 1, connectionId: 1, archivedAt: 1, tombstone: 1 } }).toArray(),
      stores.grants.findOne({ userId: id, learner: true }, { projection: { _id: 1 } }),
      slate?.projectId ? driveOf(slate.projectId) : null,
    ])
    if (slate?.projectId && !drive) return null
    const places = [...new Set([drive?.orgId, slate?.orgId])].filter(isId)
    const studentIn = (Array.isArray(account.teams) ? account.teams : []).filter((team) => team?.role === 'student').map((team) => team.orgId)
    const student = Boolean(studentIn.length || seat || rows.some((row) => row.role === 'student'))
    const classDrive = Boolean(drive?.roster?.classId)
    let unknown = classDrive && !isId(drive.orgId)
    const hasClasses = await Promise.all(places.map(async (orgId) => {
      if ((classDrive && drive.orgId === orgId) || studentIn.includes(orgId)) return true
      const [first, team] = await Promise.all([
        stores.classes.findOne({ orgId }, { projection: { _id: 1 } }),
        stores.organizations.findOne({ _id: orgId }, { projection: { classroom: 1 } }),
      ])
      if (!team) unknown = true
      return Boolean(first || team?.classroom)
    }))
    const taught = places.filter((_, k) => hasClasses[k])
    if (student) return (taught.length || classDrive) && (drive || slate.userId !== id) ? 'class' : null // (a slate of their own in no project is theirs alone)
    if (unknown) return null
    for (const orgId of taught) if (!(await staffAt(account, rows, orgId))) return null // eslint-disable-line no-restricted-syntax, no-await-in-loop
    return 'name'
  }
}

/** For a name that is only shown. ask(userId, slate) → a promise, kept for half a minute for the same person and place, so a board in use asks once; one that fails is not kept. */
export function keptNames(ask, { now = Date.now } = {}) {
  const people = new Map() // userId → place → { at, name }
  return {
    of(userId, slate) {
      const place = JSON.stringify([slate?.userId, slate?.orgId, slate?.projectId])
      const mine = people.get(userId) ?? new Map()
      const had = mine.get(place)
      if (had && now() - had.at < KEEP_MS) return had.name
      if (people.size > KEEP_MOST) people.clear()
      if (mine.size > 20) mine.clear()
      const name = ask(userId, slate)
      mine.set(place, { at: now(), name })
      people.set(userId, mine)
      name.catch(() => { if (mine.get(place)?.name === name) mine.delete(place) })
      return name
    },
    forget(userId) { people.delete(userId) },
  }
}
