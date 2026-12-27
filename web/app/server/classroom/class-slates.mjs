// Whether a slate, or a project, is a class's: the one answer for every rule that treats a class's slates apart
// (outside-search.mjs, outside-apps.mjs). Pure: outside-search-meteor.js gives the collections.
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { isClassesTeam } from '../teams/classes-team.mjs'

/** What of a slate the rules read (the rest of the row: outside-search.mjs). */
export const SLATE = { projection: { shareId: 1, userId: 1, orgId: 1, projectId: 1, revision: 1, studentTouched: 1, classCopy: 1, 'libraryOrigin.itemId': 1, teamImportId: 1 } }

/** users, slates, slateAccess, projects, organizations, ltiPlatforms, posts: collections (posts: assignments in Google Classroom) */
export function createClassSlates({ users, slates, slateAccess, projects, organizations, ltiPlatforms = null, posts = null }) {
  // One in a class (its project, or a classes team), or one given out as an assignment.
  async function inClass({ projectId = null, orgId = null, shareId = null }) {
    const project = projectId ? await projects.findOne({ _id: projectId }, { projection: { roster: 1, orgId: 1, rootId: 1 } }) : null
    const root = project?.rootId && project.rootId !== projectId
      ? await projects.findOne({ _id: project.rootId }, { projection: { roster: 1, orgId: 1 } }) : null
    if (project?.roster || root?.roster) return true
    for (const id of new Set([orgId, project?.orgId, root?.orgId])) {
      if (id && await isClassesTeam({ organizations, ltiPlatforms }, id)) return true
    }
    const targets = [shareId, projectId, project?.rootId].filter((id) => typeof id === 'string')
    return Boolean(posts && targets.length && await posts.findOne({ target: { $in: targets } }, { projection: { _id: 1 } }))
  }

  return {
    // The slate an address names, as the canvas reads it (common/slate-open-role.mjs): its share id, its name or an invitation.
    async slateAt(key) {
      const slate = await slates.findOne({ $or: [{ shareId: key }, { 'options.url_name': key }] }, SLATE)
      if (slate) return slate
      const grant = await slateAccess.findOne({ accessKey: key }, { projection: { slateId: 1 } })
      return grant ? slates.findOne({ _id: grant.slateId }, SLATE) : null
    },
    slateById: (id) => slates.findOne({ _id: id }, SLATE),
    // A class's slate: a student's own, or one in a class.
    async onClassSlate(slate) {
      const owner = slate.userId && await users.findOne({ _id: slate.userId }, { projection: { 'classroom.student': 1 } })
      return isStudentAccount(owner) || inClass(slate)
    },
    inClassProject: (projectId) => inClass({ projectId }),
  }
}
