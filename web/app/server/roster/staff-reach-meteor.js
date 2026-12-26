// staff-reach.mjs on this server's collections: whether a team admin's or drive owner's right reaches a school student's
// slate. It imports only the collections, so any door may import it.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { Projects } from '../../imports/api/common/models'
import { createStaffReach } from './staff-reach.mjs'

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)

export const staffReach = createStaffReach({
  get identities() { return collection('rosterIdentities') },
  get classes() { return collection('rosterClasses') },
  get projects() { return Projects.rawCollection() },
  get users() { return Meteor.users.rawCollection() },
})

/**
 * isAdmin for the slate rule (methods/slate-role.mjs resolveSlateRole), the one way every door works it out: user (with
 * isMasterUser and orgId), the slate (with _id, userId, orgId, projectId), and isTeamAdmin(userId, orgId), the door's claim check.
 */
export async function slateAdminOf(user, slate, isTeamAdmin) {
  if (!user?._id || !slate) return false
  const master = user.isMasterUser === true
  const teamAdmin = !master && Boolean(user.orgId && user.orgId === slate.orgId && (await isTeamAdmin(user._id, slate.orgId)))
  return staffReach.slateAdmin(user, slate, { teamAdmin, master })
}
