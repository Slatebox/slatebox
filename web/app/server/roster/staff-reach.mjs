// Who can open a student's slate (one in a class's project, or a student's own in a classes team):
//   1. Its owner. Not someone a slate is only held for.
//   2. People named on it, while they are in its team.
//   3. The class project's own grants per person: classmates and co-teachers, as the roster seats them.
//   4. The class's present real teacher: the person its row names, while they are on the roster.
//   5. Nobody else. Not whoever oversees the roster or its holder while the class waits, not a teacher who left (ever,
//      also after their last class is deleted), and not a covering teacher once the class has gone back.
//
// This file enforces 4 and 5 for the two rights that open a slate beyond its own sharing: a team admin's (a slate in their
// team) and a drive owner's (a slate in their project). Each door that works one of them out asks here first
// (methods/slate-role.mjs resolveSlateRole callers, projects/project-access.mjs roleIn, trash/core.mjs; the list and the
// test that holds every door to it: scripts/roster-staff-reach.test.mjs). 1 to 3 come from the slate's and the project's
// own rows and are not asked here.
//
// A roster student's slate: its owner is a student account (classroom.student, a roster made it) with a student row on a
// roster. Someone a roster lists as a student who uses their own account is not one: their slates elsewhere are their own. Then a team admin's right counts only while they are
// present staff on that student's own roster (a current teacher or staff row there), and, for a slate in a class's project,
// only for that class's present real teacher (the row names them and they are present staff on its roster). A drive owner's
// or team admin's right on a class's project counts only for that class's present real teacher. Unknown, missing or
// unreadable is no; to what is open already and asks again, unreadable is not known (common/known-answer.mjs).
//
// Cost: the right is asked only when it would decide (the person is not the slate's owner and is a team admin or the drive's
// owner, or has a project's right on someone else's slate). An ordinary slate costs one read by id, of its owner's account;
// a student's slate then their roster rows and the person's; a class slate the class's row. Nothing is kept from one
// question to the next, so a recheck after any change reads afresh on every server; a list asks all of its slates in one
// go (allowedSlates).
import { notKnown } from '../common/known-answer.mjs'
import { SLATE_ADMIN } from '../methods/slate-role.mjs'

const current = (row) => Boolean(row) && !row.archivedAt && !row.tombstone
const ROW_FIELDS = { userId: 1, connectionId: 1, role: 1, archivedAt: 1, tombstone: 1, externalId: 1 }

export function createStaffReach({ identities, classes, users, projects = null }) {
  // What one question reads, kept for that question only: every question reads afresh, so a recheck after a roster,
  // membership or class change never sees an answer from before it, on this server or another.
  function reads() {
    const memo = new Map()
    const once = (key, read) => {
      if (!memo.has(key)) memo.set(key, Promise.resolve().then(read))
      return memo.get(key)
    }
    const r = {
      memo,
      rowsOf: (userId) => once(`rows ${userId}`, () => identities.find({ userId }, { projection: ROW_FIELDS }).toArray()),
      studentAccount: (userId) => once(`student ${userId}`, async () => (await users.findOne({ _id: userId }, { projection: { 'classroom.student': 1 } }))?.classroom?.student === true),
      classRow: (classId) => once(`class ${classId}`, () => classes.findOne({ _id: classId }, { projection: { teacherUserId: 1, connectionId: 1, archivedAt: 1 } })),
      rootOf: (projectId) => once(`root ${projectId}`, async () => {
        if (!projects) return null
        const project = await projects.findOne({ _id: projectId }, { projection: { rootId: 1, roster: 1 } })
        if (!project) return null
        if (!project.rootId || project.rootId === project._id) return project
        return projects.findOne({ _id: project.rootId }, { projection: { roster: 1 } })
      }),
    }
    /** The rosters on which this person is present staff (Set of connection ids). */
    r.staffOn = async (userId) => new Set((await r.rowsOf(userId)).filter((row) => row.role !== 'student' && current(row)).map((row) => row.connectionId))
    /** Whether this person is the present real teacher of this class. */
    r.teaches = async (userId, classId) => {
      if (!userId || !classId) return false
      const row = await r.classRow(classId)
      if (!row || row.teacherUserId !== userId) return false
      return (await r.staffOn(userId)).has(row.connectionId)
    }
    /** Whether this person is in this class now: a student of it, its teacher or a co-teacher. */
    r.inClass = async (userId, classId) => {
      const row = userId && classId ? await classes.findOne({ _id: classId }, { projection: { connectionId: 1, studentIds: 1, coTeacherIds: 1 } }) : null
      if (!row) return false
      const listed = new Set([...(row.studentIds || []), ...(row.coTeacherIds || [])])
      return (await r.rowsOf(userId)).some((one) => one.connectionId === row.connectionId && current(one) && listed.has(one.externalId)) || r.teaches(userId, classId)
    }
    /** The class a project (or a folder in one) belongs to, or null. drive: its root, when already read. */
    r.classOfProject = async (projectId, drive = null) => {
      if (drive?.roster?.classId) return drive.roster.classId
      if (drive && !drive.roster) return null
      if (!projectId) return null
      return (await r.rootOf(projectId))?.roster?.classId || null
    }
    /**
     * Whose slate this is, for the rule: null when its owner is no student account (anyone's: one read, of the owner's
     * account), else { rosters: the rosters that list them as a student (none: a student account no roster knows) }.
     */
    r.student = async (ownerId) => {
      if (!ownerId || !(await r.studentAccount(ownerId))) return null
      return { rosters: new Set((await r.rowsOf(ownerId)).filter((row) => row.role === 'student' && current(row)).map((row) => row.connectionId)) }
    }
    /**
     * How far a right that is not the slate's own sharing reaches here: 'all' (the person's right counts), or, on a
     * student's slate for someone who is not present staff on their roster, 'grants' (only a project's own grants to them by
     * name or team) or 'none' (staff who left that roster: not even those). A class's project is the class teacher's alone.
     */
    r.reach = async (userId, slate) => {
      if (!userId || !slate) return 'none'
      if (slate.userId && slate.userId === userId) return 'all'
      const classId = slate.projectId ? await r.classOfProject(slate.projectId) : null
      if (classId) return (await r.teaches(userId, classId)) ? 'all' : 'grants'
      const student = await r.student(slate.userId)
      if (!student) return 'all'
      // a student account no roster knows: unknown is no
      if (!student.rosters.size) return 'grants'
      const mine = await r.rowsOf(userId)
      if (mine.some((row) => row.role !== 'student' && current(row) && student.rosters.has(row.connectionId))) return 'all'
      if (mine.some((row) => row.role !== 'student' && student.rosters.has(row.connectionId))) return 'none'
      return 'grants'
    }
    return r
  }
  const safely = async (fn, fallback) => { try { return await fn() } catch (error) { return notKnown(error, fallback) } }

  return {
    teaches: (userId, classId) => safely(() => reads().teaches(userId, classId), false),
    inClass: (userId, classId) => safely(() => reads().inClass(userId, classId), false),
    classOfProject: (projectId, drive = null) => reads().classOfProject(projectId, drive),
    /**
     * Whether a drive owner's or team admin's right on this project counts for this person. A class's project: only for its
     * present real teacher. A school student's own project: only for present staff on their roster. Any other: always.
     * (A slate in a project is asked again by its own owner: slateReach.) drive: the project's root row.
     */
    driveRight: (userId, drive) => safely(async () => {
      if (!userId || !drive) return false
      const r = reads()
      const classId = drive.roster?.classId
      if (classId) return r.teaches(userId, classId)
      if (!drive.ownerId || drive.ownerId === userId) return true
      return (await r.reach(userId, { _id: `drive ${drive._id}`, userId: drive.ownerId, projectId: null })) === 'all'
    }, false),
    /** slateReach for a slate in a project (projects/project-access.mjs slateProjectRole): 'all', 'grants' or 'none'. */
    slateReach: (userId, slate) => safely(() => reads().reach(userId, slate), 'none'),
    /** Whether a team admin's or owner's right on this slate counts for this person (who is not its owner). */
    slateRight: (userId, slate) => safely(async () => (await reads().reach(userId, slate)) === 'all', false),
    /**
     * isAdmin for resolveSlateRole (methods/slate-role.mjs): this person's right as a team admin on this slate, or false.
     * teamAdmin: the door's own answer to "a team admin in the slate's team"; master: Slatebox's own staff (isMasterUser).
     */
    async slateAdmin(user, slate, { teamAdmin = false, master = false } = {}) {
      if (!user?._id || !slate?._id) return false
      if (master || (teamAdmin && (await this.slateRight(user._id, slate)))) return { [SLATE_ADMIN]: true, slateId: slate._id }
      return false
    },
    /** slateReach for many slates (each { _id, userId, projectId }), in one go: a Map by their ids. One it could not tell is not in it: none. */
    async slateReaches(userId, list) {
      const out = new Map()
      await safely(async () => {
        const r = reads()
        const owners = [...new Set(list.map((slate) => slate.userId).filter(Boolean))]
        for (let i = 0; i < owners.length; i += 500) {
          const part = owners.slice(i, i + 500)
          const [rows, accounts] = await Promise.all([
            identities.find({ userId: { $in: part } }, { projection: ROW_FIELDS }).toArray(),
            users.find({ _id: { $in: part } }, { projection: { 'classroom.student': 1 } }).toArray(),
          ])
          for (const id of part) {
            r.memo.set(`rows ${id}`, Promise.resolve(rows.filter((row) => row.userId === id)))
            r.memo.set(`student ${id}`, Promise.resolve(accounts.find((one) => one._id === id)?.classroom?.student === true))
          }
        }
        for (const slate of list) out.set(slate._id, await r.reach(userId, slate))
      }, null)
      return out
    },
    /** Of these slates, the ids a team admin's right reaches for this person. */
    async allowedSlates(userId, list) {
      return new Set([...(await this.slateReaches(userId, list))].filter(([, reach]) => reach === 'all').map(([id]) => id))
    },
    /**
     * For a list of a team's slates that a team admin's right would show this person (the Slates page, slates.list, a team
     * export): the owners and the projects whose slates it must leave out, as a query clause, or null when it leaves out
     * none (every team that is not a school's, read with two indexed reads).
     */
    async teamListExclusion(userId, orgId) {
      if (!userId || !orgId) return null
      try {
        const r = reads()
        const students = await users.find({ $or: [{ orgId }, { 'teams.orgId': orgId }], 'classroom.student': true }, { projection: { _id: 1 } }).toArray()
        const drives = projects ? await projects.find({ orgId, parentId: null, 'roster.classId': { $exists: true } }, { projection: { _id: 1, roster: 1 } }).toArray() : []
        if (!students.length && !drives.length) return null
        const owners = []
        if (students.length) {
          const rows = await identities.find({ userId: { $in: students.map((one) => one._id) }, role: 'student' }, { projection: ROW_FIELDS }).toArray()
          const staff = await r.staffOn(userId)
          const reached = new Set(rows.filter((row) => current(row) && staff.has(row.connectionId)).map((row) => row.userId))
          // a student account no roster knows is left out too: unknown is no, as at the door
          for (const one of students) if (one._id !== userId && !reached.has(one._id)) owners.push(one._id)
        }
        const shut = []
        for (const drive of drives) if (!(await r.teaches(userId, drive.roster.classId))) shut.push(drive._id)
        const projectIds = shut.length ? (await projects.find({ rootId: { $in: shut } }, { projection: { _id: 1 } }).toArray()).map((one) => one._id) : []
        if (!owners.length && !projectIds.length) return null
        return { $nor: [...(owners.length ? [{ userId: { $in: owners } }] : []), ...(projectIds.length ? [{ projectId: { $in: [...new Set([...shut, ...projectIds])] } }] : [])] }
      } catch {
        // unknown: none of the team's slates beyond the person's own and those shared with them
        return { _id: null }
      }
    },
    /** Nothing is kept between questions: kept for callers from before. */
    forget() {},
  }
}
