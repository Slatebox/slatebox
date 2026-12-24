// Who may search outside Slatebox: pictures and icons (The Noun Project), and who may have a picture made. The words typed
// go to another company, so students' do not. The one rule every door asks (the style bar, a slate's background, the chat's
// notes, a presentation's pictures, the agents' icon search, the picture maker, an infographic's hero picture):
//   1. a student account (Slatebox Classes) never does
//   2. a person who joined a class with an account of their own does not on a class's slate; on their other slates they do,
//      but never for a picture where the design studio is on: no student has searched pictures there, the museums' included
//   3. nor does a guest (no name, no account) on a class's slate: there a guest may be a student who is not signed in
//   4. everyone else may, as before
// Built-in shapes and icons call nobody and stay for everyone. Pure: outside-search-meteor.js gives the collections.
import { isStudentAccount, isStudentAnywhere, STUDENT_LOCKS } from '../../imports/api/common/classroom.mjs'
import { isClassesTeam } from '../teams/classes-team.mjs'

export const CLASS_SLATE_WORDS = 'Searching for pictures and icons is off on class slates. Use the built-in shapes and icons.'
export const STUDENT_PICTURE_WORDS = 'Searching for pictures is off for students. Upload a picture instead.'
export const CLASS_SLATE_MAKING_WORDS = 'Making pictures is off on class slates. Upload a picture instead.'

const SLATE = { projection: { shareId: 1, userId: 1, orgId: 1, projectId: 1 } }

/**
 * → { refusal({ userId, shareId, making, pictures }) } the words that say why this person may not, or null. shareId: what the slate's
 *   address names; null: they are on no slate; left out: the caller does not say (a page from before this rule). making: a
 *   picture is made, not searched for. pictures: a picture is searched for, on a server with the design studio on.
 *   users, slates, slateAccess, projects, organizations, ltiPlatforms, posts   collections (posts: assignments in Google Classroom)
 */
export function createOutsideSearch({ users, slates, slateAccess, projects, organizations, ltiPlatforms = null, posts = null }) {
  // The slate an address names, as the canvas reads it (common/slate-open-role.mjs): its share id, its name or an invitation.
  async function slateAt(key) {
    const slate = await slates.findOne({ $or: [{ shareId: key }, { 'options.url_name': key }] }, SLATE)
    if (slate) return slate
    const grant = await slateAccess.findOne({ accessKey: key }, { projection: { slateId: 1 } })
    return grant ? slates.findOne({ _id: grant.slateId }, SLATE) : null
  }

  // A class's slate: a student's own, one in a class (its project, or a classes team), or one given out as an assignment.
  async function onClassSlate(slate) {
    const owner = slate.userId && await users.findOne({ _id: slate.userId }, { projection: { 'classroom.student': 1 } })
    if (isStudentAccount(owner)) return true
    const project = slate.projectId ? await projects.findOne({ _id: slate.projectId }, { projection: { roster: 1, orgId: 1, rootId: 1 } }) : null
    const root = project?.rootId && project.rootId !== slate.projectId
      ? await projects.findOne({ _id: project.rootId }, { projection: { roster: 1, orgId: 1 } }) : null
    if (project?.roster || root?.roster) return true
    for (const orgId of new Set([slate.orgId, project?.orgId, root?.orgId])) {
      if (orgId && await isClassesTeam({ organizations, ltiPlatforms }, orgId)) return true
    }
    const targets = [slate.shareId, slate.projectId, project?.rootId].filter((id) => typeof id === 'string')
    return Boolean(posts && await posts.findOne({ target: { $in: targets } }, { projection: { _id: 1 } }))
  }

  return {
    async refusal({ userId, shareId, making = false, pictures = false } = {}) {
      const user = typeof userId === 'string' && userId
        ? await users.findOne({ _id: userId }, { projection: { isAnonymous: 1, 'classroom.student': 1, 'teams.role': 1, 'teams.disabled': 1 } }) : null
      if (isStudentAccount(user)) return making ? STUDENT_LOCKS.makePictures : STUDENT_LOCKS.outsideSearch
      const guest = !user || Boolean(user.isAnonymous)
      if (!guest && !isStudentAnywhere(user)) return null
      if (pictures && !guest) return STUDENT_PICTURE_WORDS
      const classSlate = making ? CLASS_SLATE_MAKING_WORDS : CLASS_SLATE_WORDS
      // a guest says which slate they are on, and one that cannot say has the built-in ones; so has a class's member whose
      // page does not say. On no slate at all a member searches as anyone does.
      if (typeof shareId !== 'string' || !shareId) return guest || shareId !== null ? classSlate : null
      const slate = await slateAt(shareId)
      return slate && await onClassSlate(slate) ? classSlate : null
    },
  }
}
