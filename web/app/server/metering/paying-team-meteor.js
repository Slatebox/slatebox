// paying-team.mjs for the request that is running: its slate and the page it came from (teams/working-on-meteor.js).
import { Meteor } from 'meteor/meteor'
import { MEMBERSHIP_FIELDS } from '../teams/memberships.mjs'
import { askedFrom, workedOn } from '../teams/working-on-meteor.js'
import { currentAIAction } from './context.mjs'
import { asPayer, payerTeam } from './paying-team.mjs'

/**
 * Who pays, for this account, for the request that is running: { account, user, orgId, here, slateTeam?, why? } (paying-team.mjs
 * payerTeam), where user is the account as that team sees it. Inside a counted request it is what that request was given.
 */
export async function payerOf(account) {
  if (!account || account.isAnonymous) return { account, user: account, orgId: null, here: null }
  // a caller may have read the account without its memberships
  const user = account.teams === undefined ? { ...account, ...(await Meteor.users.findOneAsync({ _id: account._id }, { fields: MEMBERSHIP_FIELDS })) } : account
  const running = currentAIAction()
  if (running && running.userId === user._id && running.paidTeam) return { ...running.paidTeam, account: user, user: asPayer(user, running.paidTeam.orgId) }
  const team = payerTeam({ user, thing: await workedOn(), ...askedFrom(user) })
  return { ...team, account: user, user: asPayer(user, team.orgId) }
}
