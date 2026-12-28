// What gate.mjs decides by: whose slate this is, and whether a class is anywhere near it. Pure: the collections and the two
// readers come from the Meteor side (meteor.js). It throws when something can't be read: core.mjs counts that as a school.
//
// A team has classes when a teacher's roster made it or an LMS is connected to it over LTI (teams/classes-team.mjs), or when a
// class is kept for it; once it had them it stays one. Every team of the person and of the slate's owner is asked for, not
// only the one they are in now. And whoever teaches a class of an LMS counts wherever they are.
import { CLASSES_TEAM } from '../teams/classes-team.mjs'

const teamsOf = (user) => [user?.orgId, ...(Array.isArray(user?.teams) ? user.teams : []).map((team) => team?.orgId)]

/** Whether a class is near any of these teams, or anybody of these teaches one of an LMS. */
async function classesNear({ organizations, rosterClasses, ltiPlatforms, ltiClasses }, teams, people) {
  const one = { projection: { _id: 1 } }, orgIds = [...new Set(teams.filter((id) => typeof id === 'string' && id))], near = { orgId: { $in: orgIds } }
  const found = await Promise.all([
    ...(orgIds.length ? [organizations.findOne({ _id: { $in: orgIds }, ...CLASSES_TEAM }, one), rosterClasses.findOne(near, one), ltiPlatforms.findOne(near, one)] : []),
    ltiClasses.findOne({ teacherIds: { $in: people.filter(Boolean) } }, one),
  ])
  return found.some(Boolean)
}

/** accountOf(id), classOfProject(projectId), collections() → { organizations, rosterClasses, ltiPlatforms, ltiClasses }. → factsOf(slate, user) */
export function createFacts({ accountOf, classOfProject, collections }) {
  return async function factsOf(slate, user) {
    const owner = slate.userId === user?._id ? user : await accountOf(slate.userId)
    if (!owner) return { unknown: true }
    const [classId, teamHasClasses] = await Promise.all([slate.projectId ? classOfProject(slate.projectId) : null, classesNear(collections(), [slate.orgId, ...teamsOf(user), ...teamsOf(owner)], [owner._id, user?._id])])
    return { user, owner, classId, teamHasClasses }
  }
}
/** The same where there is no slate of anybody's, only the person: a presentation of Slatebox's own library. Nobody known: unknown. */
export const createPersonFacts = ({ collections }) => async (user) => (user?._id ? { user, owner: user, classId: null, teamHasClasses: await classesNear(collections(), teamsOf(user), [user._id]) } : { unknown: true })
