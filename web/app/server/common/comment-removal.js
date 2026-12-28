/* eslint-disable no-underscore-dangle */
// The team permission "Remove comments" (the team page's Advanced permissions; an admin has them all): whether this person
// may remove other people's comments from this slate. Read from the database at each call: they are a full member of the
// team the slate belongs to, whichever team is their current one, and hold it in that team. A link, a project's role or
// another team's permission never counts, and neither does a student's or a co-teacher's account.
import { Meteor } from 'meteor/meteor'
import AuthManager from '../../imports/api/common/AuthManager'
import CONSTANTS from '../../imports/api/common/constants'
import { isStudentAccount, seesTeamWide } from '../../imports/api/common/classroom.mjs'
import { Permissions } from '../../imports/api/common/models'
import { isMemberOf, MEMBERSHIP_FIELDS } from '../teams/memberships.mjs'

const CLAIMS = [CONSTANTS.claims.admin._id, CONSTANTS.claims.canRemoveComments._id]

export async function mayRemoveOthersComments(userId, slate) {
  const orgId = slate?.orgId
  if (typeof userId !== 'string' || !userId || typeof orgId !== 'string' || !orgId) return false
  const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { ...MEMBERSHIP_FIELDS, isAnonymous: 1, isDisabled: 1, classroom: 1 } })
  if (!user || user.isAnonymous === true || user.isDisabled === true || isStudentAccount(user)) return false
  if (!isMemberOf(user, orgId) || !seesTeamWide(user, orgId)) return false
  if (AuthManager.teamClaimGate && !(await AuthManager.teamClaimGate(userId, orgId))) return false
  return Boolean(await Permissions.findOneAsync({ userId, orgId, claimId: { $in: CLAIMS } }, { fields: { _id: 1 } }))
}
