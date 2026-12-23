/* eslint-disable no-underscore-dangle */
import CONSTANTS from '../../imports/api/common/constants.js'

const ADMIN = CONSTANTS.claims.admin._id

/**
 * Takes roles away from a team's people: the one way every door does it (changed roles, someone who leaves, is taken out or
 * turned off, the account review). When one of them was the team admin's, what is open of the team is asked again.
 * permissions: { findOne, deleteMany } on the permissions; askAgain(orgId): projects core adminAskedAgain.
 * selector names the team and the person. → how many roles ended
 */
export async function endRoles({ permissions, askAgain }, selector) {
  const admin = await permissions.findOne({ $and: [selector, { claimId: ADMIN }] })
  const ended = await permissions.deleteMany(selector)
  if (admin) await askAgain(admin.orgId)
  return typeof ended === 'number' ? ended : ended?.deletedCount ?? 0
}
