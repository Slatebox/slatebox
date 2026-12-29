/* eslint-disable no-underscore-dangle */
// What ends, and what is kept, on the account of someone who is out of a team (removed, or they left). Over the stores
// given; no Meteor (scripts/leave-traces.test.mjs).
import { activeMemberships, membershipsOf } from './memberships.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'

const MOST = 50

/**
 * The team's own single sign-on opens the account no more. An account linked to it signs in with nothing else (its password
 * ended when it was linked, and sso/policy.mjs refuses a new one), so once its person is out of the team it could not be
 * opened at all. Without the link a new password, a sign-in link, Google and the rest work again; signing in through the
 * company links it once more, by the same rules as the first time. The server's own sign-on (no team's) stays.
 * → whether a link ended
 */
export async function endTeamSignOn({ users, ssoConnections }, { userId, orgId }) {
  const user = await users.findOne({ _id: userId }, { projection: { 'services.sso': 1 } })
  const connectionId = user?.services?.sso?.connectionId
  if (typeof connectionId !== 'string' || !connectionId) return false
  if (!await ssoConnections.findOne({ _id: connectionId, orgId }, { projection: { _id: 1 } })) return false
  const done = await users.updateOne({ _id: userId, 'services.sso.connectionId': connectionId }, { $unset: { 'services.sso': '' } })
  return done.matchedCount === 1
}

/**
 * The team turns their membership off and the account stays on for their other teams (the company directory, a school's
 * roster): the team's sign-on would refuse them, as someone of another team, and a linked account has no other way in. So
 * the link ends here too. Turned on again, the company's sign-on links the account anew, by the rules of a first time.
 * With no other active team it stays: that sign-on is their way in. A school-made student account is left as it is.
 */
export async function endPausedSignOn(stores, { userId, orgId }) {
  const user = await stores.users.findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1, 'classroom.student': 1 } })
  if (!user || isStudentAccount(user) || !activeMemberships(user).some((m) => m.orgId !== orgId)) return false
  return endTeamSignOn(stores, { userId, orgId })
}

/**
 * The other order: turned off in one team while no other was on, and on in another only now. Asked once that membership is
 * on, with the same question for each team that has them off. → whether a link ended
 */
export async function endPausedSignOns(stores, { userId }) {
  const user = await stores.users.findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
  let ended = false
  for (const { orgId, disabled } of user ? membershipsOf(user) : []) if (disabled && await endPausedSignOn(stores, { userId, orgId })) ended = true // eslint-disable-line no-await-in-loop, no-restricted-syntax
  return ended
}

/** They were in this team: what a slate of it says to them, and to nobody else (formerTeamOf). */
export const rememberTeam = ({ users }, { userId, orgId, now = Date.now() }) =>
  users.updateOne({ _id: userId }, { $push: { formerTeams: { $each: [{ orgId, leftAt: new Date(now) }], $slice: -MOST } } })

/**
 * The name of the team a slate belongs to, for an account that was in that team and is not any more; null for anyone else,
 * for a slate in no team and for one that is not there: all alike, so nobody learns from it that a slate exists.
 */
export async function formerTeamOf({ users, slates, organizations }, { userId, shareId }) {
  if (typeof userId !== 'string' || !userId || typeof shareId !== 'string' || !shareId) return null
  const user = await users.findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1, formerTeams: 1, isAnonymous: 1, isDisabled: 1 } })
  if (!user || user.isAnonymous || user.isDisabled) return null
  const left = (Array.isArray(user.formerTeams) ? user.formerTeams : []).map((entry) => entry?.orgId).filter((id) => typeof id === 'string' && id)
  if (!left.length) return null
  const slate = await slates.findOne({ shareId, orgId: { $in: left } }, { projection: { orgId: 1 } })
  if (!slate || membershipsOf(user).some((m) => m.orgId === slate.orgId)) return null
  const team = await organizations.findOne({ _id: slate.orgId }, { projection: { name: 1 } })
  return typeof team?.name === 'string' && team.name.trim() ? team.name.trim() : null
}
