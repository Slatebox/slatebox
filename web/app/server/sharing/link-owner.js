import { Meteor } from 'meteor/meteor'
import { Slates } from '../../imports/api/common/models'
import { readOne } from '../common/known-read'
import { slateProjectRoleOf } from '../projects/access-meteor'
import { projectCan } from '../../imports/api/common/project-roles.mjs'

// Whose sharing a person may change on a slate's own link: the owner's, and on a slate in a
// project, its owner's for the project's owner and managers (server/projects). Answers the
// slate's owner id, or null. (methods/slateAccess.js, and the slateAccess publication's rows of one slate)
export async function linkOwnerFor(slateId, userId) {
  if (typeof slateId !== 'string' || !userId) return null
  const board = await readOne(Slates, { _id: slateId }, { _id: 1, userId: 1, projectId: 1 })
  if (!board) return null
  if (board.userId === userId) return userId
  if (!board.projectId) return null
  const user = await readOne(Meteor.users, { _id: userId }, { _id: 1, orgId: 1 })
  return projectCan(await slateProjectRoleOf(board, user), 'share') ? board.userId : null
}
