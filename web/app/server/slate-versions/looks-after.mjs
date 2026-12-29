// Who looks after a slate: its owner, and a manager or the owner of its project. They keep its versions, see what was deleted
// from it and may put it back (core.mjs, slates.createSnapshot and slates.getSnapshots), and a comment tells them what its
// deleted note said (core.mjs seesDeleted, for comments.list). One rule for all of them, in this one place. Without Meteor.
import { projectCan } from '../../imports/api/common/project-roles.mjs'

/** roleIn(slate): this person's role in the slate's project, or null, without the key of a project's link. */
export async function looksAfter(slate, userId, roleIn) {
  if (!slate || !userId) return false
  if (slate.userId === userId) return true
  return Boolean(slate.projectId && projectCan(await roleIn(slate), 'snapshotSlates'))
}
