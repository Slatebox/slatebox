// What a person is in the class of a slate or a project: its teacher, a student on its list, or neither (outside-apps.mjs).
// Pure: outside-search-meteor.js gives the collections. A read that fails throws: nobody is taken for a teacher then.
import { isClassesTeam } from '../teams/classes-team.mjs'

const ROW = { projection: { connectionId: 1, externalId: 1, role: 1, archivedAt: 1, tombstone: 1 } }
const CLASS = { projection: { connectionId: 1, teacherUserId: 1, coTeacherIds: 1, studentIds: 1 } }
const DRIVE = { projection: { roster: 1, orgId: 1, rootId: 1, ownerId: 1 } }

/** identities, classes: a roster's people and classes. ltiClasses: an LMS's. posts: assignments in Google Classroom. The rest by name. */
export function createClassPeople({ identities, classes, ltiClasses = null, projects, organizations, ltiPlatforms = null, posts = null }) {
  // teaches it by its row, while a roster has them as staff (roster/staff-reach.mjs), as its teacher or beside them
  const teachesRow = ({ userId, lists }, row) => lists.some((one) => one.role !== 'student' && one.connectionId === row.connectionId
    && (row.teacherUserId === userId || (row.coTeacherIds || []).includes(one.externalId)))

  // On a slate of a classes team that names no class: whoever teaches in that team and is no student there.
  async function teachesIn(person, orgId) {
    const { userId, teams, lists } = person
    if (teams.some((team) => team?.orgId === orgId && team.role === 'student' && team.disabled !== true)) return false
    const staff = lists.filter((one) => one.role !== 'student')
    const { teacherId, districtConnectionId: by } = (await organizations.findOne({ _id: orgId }, { projection: { classroom: 1 } }))?.classroom || {}
    if (teacherId === userId && (!by || staff.some((one) => one.connectionId === by))) return true
    const named = await classes.find({ orgId, $or: [{ teacherUserId: userId }, { coTeacherIds: { $in: staff.map((one) => one.externalId) } }] }, CLASS).toArray()
    if (named.some((row) => teachesRow(person, row))) return true
    return Boolean(ltiClasses && await ltiClasses.findOne({ orgId, teacherIds: userId }, { projection: { _id: 1 } }))
  }

  return {
    /** The rows a school's or a teacher's class lists hold of this person now. */
    listsOf: async (userId) => (await identities.find({ userId }, ROW).toArray()).filter((row) => !row.archivedAt && !row.tombstone),

    /** Whether they teach every one of these classes now (class-slates.mjs placeOf); one that is gone has no teacher. */
    async teachesAll(person, places) {
      for (const id of places) {
        const roster = (await projects.findOne({ _id: id }, DRIVE))?.roster
        const row = roster?.classId ? await classes.findOne({ _id: roster.classId }, CLASS) : null
        if (!(row ? teachesRow(person, row) : !roster && await isClassesTeam({ organizations, ltiPlatforms }, id) && await teachesIn(person, id))) return false
      }
      return true
    },

    /**
     * person: { userId, teams, lists: listsOf(userId) }. place: a slate's row, or { projectId } → 'teacher', 'student' (its class's
     * list names them, whatever account they use) or null: neither, or it is of no class (class-slates.mjs).
     */
    async roleAt(person, { projectId = null, orgId = null, shareId = null, userId: ownerId = null }) {
      const project = projectId ? await projects.findOne({ _id: projectId }, DRIVE) : null
      const root = project?.rootId && project.rootId !== projectId ? await projects.findOne({ _id: project.rootId }, DRIVE) : project
      const roster = root?.roster || project?.roster
      if (roster) {
        const row = roster.classId ? await classes.findOne({ _id: roster.classId }, CLASS) : null
        if (!row) return null
        if (teachesRow(person, row)) return 'teacher'
        return person.lists.some((one) => one.connectionId === row.connectionId && (row.studentIds || []).includes(one.externalId)) ? 'student' : null
      }
      const teams = []
      for (const id of new Set([orgId, project?.orgId, root?.orgId])) if (id && await isClassesTeam({ organizations, ltiPlatforms }, id)) teams.push(id)
      if (teams.length) {
        for (const id of teams) if (!(await teachesIn(person, id))) return null
        return 'teacher'
      }
      // an assignment: whoever gave out what is their own (anybody may give out what they can open)
      if (![ownerId, root?.ownerId].includes(person.userId)) return null
      const targets = [shareId, projectId, project?.rootId].filter((id) => typeof id === 'string')
      return posts && targets.length && await posts.findOne({ userId: person.userId, target: { $in: targets } }, { projection: { _id: 1 } }) ? 'teacher' : null
    },
  }
}
