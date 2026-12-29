// Whose team pays for a request, after the person's own key, allowances, credits and balance: the team of the slate the
// request is on, never the one that happens to be current in another tab. A person can be in several teams, and
// `user.orgId` is only the one they looked at last.
//
//   the person is in the slate's team     that team's balance, key and connection, never those of another team of theirs
//   any other slate, or none at all       the team the page shows (a token made in a team: that team): somebody who
//                                         works on a client's slate works there for their own team
//
// A Business seat is the person's own way to be paid for (business/catalog.mjs: each member adds what Slatebox Pro
// includes), so it is looked for on its own: the slate's team's first, then the page's, then the first one joined.
//
// What a request is about is said where it starts (teams/working-on.mjs); the meter and the choice of a connection ask
// payerOf (paying-team-meteor.js), deep inside. Pure.
import { activeMemberships, asMemberOf, isMemberOf } from '../teams/memberships.mjs'

const id = (value) => (typeof value === 'string' && value ? value : null)

/** Why a slate's team, not the one they have open, was asked and could not pay: which team, and what to do. admin: they may top it up. */
export function slateTeamWords(name, wallet, admin = false) {
  if (wallet?.frozen) return `This slate belongs to ${name}, and ${name}'s balance is on hold. ${admin ? 'Write to us' : 'Ask its owner to write to us'}, or use your own.`
  const why = wallet?.balanceMicros > 0 ? `${name}'s balance is too low for this` : `${name} has no balance left`
  return `This slate belongs to ${name}, and ${why}. ${admin ? `Top up ${name}` : 'Ask its owner to top it up'}, or use your own.`
}
export const tokenWords = (name) => `This slate belongs to ${name}, and this token was made in another team. Use a token made in ${name}, or your own balance.`

/** The team a request without a slate is asked for: the one the page shows, the one a token was made in, else the current one. */
export const pageTeamOf = ({ user, shown, pinned = null }) => (shown !== undefined ? (isMemberOf(user, shown) ? shown : null) : id(pinned) || id(user?.orgId))

/**
 * user: the account (orgId, teams). thing: what the request is about ({ orgId }: a slate, a project), or null.
 * shown: the team the page shows, or undefined when it did not say. pinned: the team a token was made in, or null.
 * → { orgId, here, slateTeam?, why? }: the team that pays; the one a request without a slate would take; and, where the
 *   slate's team pays instead of that one, its id and why ('slate', or 'token': a token of another team, so none pays).
 */
export function payerTeam({ user, thing = null, shown, pinned = null }) {
  const here = pageTeamOf({ user, shown, pinned })
  const team = id(thing?.orgId)
  if (!team || !isMemberOf(user, team)) return { orgId: here, here }
  if (id(pinned) && pinned !== team) return { orgId: null, here, slateTeam: team, why: 'token' }
  return { orgId: team, here, ...(here !== team && { slateTeam: team, why: 'slate' }) }
}

/** The account as the paying team sees it (its orgId is that team), or in no team. */
export function asPayer(user, orgId) {
  if (!user || (user.orgId || null) === (orgId || null)) return user
  return (orgId && asMemberOf(user, orgId)) || { ...user, orgId: null, isOrgOwner: false }
}

/** The teams in which a Business seat of the person is looked for, in order: the paying one, the one of the page, then as they joined them. */
export function seatTeams(user, { orgId = null, here = null } = {}) {
  const joined = activeMemberships(user)
    .map((one, at) => ({ orgId: one.orgId, at, joined: one.joinedAt ? new Date(one.joinedAt).getTime() || 0 : 0 }))
    .sort((a, b) => a.joined - b.joined || a.at - b.at).map((one) => one.orgId)
  return [...new Set([orgId, here, ...joined])].filter((team) => team && joined.includes(team))
}
