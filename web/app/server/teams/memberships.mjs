/* eslint-disable no-underscore-dangle */
// A person's teams. An account may belong to several teams; `user.teams` lists them:
//   [{ orgId, owner: boolean, joinedAt: Date, via: 'created'|'invite'|'sso'|'scim'|'import'|'roster'|'migrated'|'legacy',
//      disabled?: true, role?: 'student'|'coteacher' }]
// role (Slatebox Classes, server/roster): a student or co-teacher in a teacher's team, kept out of
// its team-wide reads (imports/api/common/classroom.mjs). No role is a full member.
// `user.orgId` and `user.isOrgOwner` are the CURRENT team (the one the app shows and every
// team-scoped read uses) and whether the person owns it. Only the switch, joining a first team,
// and leaving or losing the current team move them. The pointer always names an active membership.
//
// Accounts written before memberships existed (or by a path that only sets orgId) have no `teams`:
// their one membership is their orgId, so every rule here reads both shapes (membershipsOf), and the
// selectors match both (memberSelector). Pure: no Meteor, no database.

const text = (value) => (typeof value === 'string' && value ? value : null)
// The narrow roles a membership may carry (Slatebox Classes); none is a full member.
export const MEMBER_ROLES = Object.freeze(['student', 'coteacher'])

/** How many teams one person may be in (making, accepting or joining at single sign-on another). */
export const MAX_TEAMS = 25
export const TEAM_LIMIT_MESSAGE = `You are in ${MAX_TEAMS} teams. Leave one before joining or making another.`

/** Whether people may be in more than one team here (SLATEBOX_MULTI_TEAM=1 or settings.teams.multi). */
export function multiTeamOn(env, settings) {
  return ['1', 'true', 'on'].includes(String(env?.SLATEBOX_MULTI_TEAM || '').toLowerCase()) || settings?.teams?.multi === true
}

/** Every team the account belongs to, disabled ones included, oldest first; the current team is always one. */
export function membershipsOf(user) {
  if (!user) return []
  const out = []
  const seen = new Set()
  for (const entry of Array.isArray(user.teams) ? user.teams : []) {
    const orgId = text(entry?.orgId)
    if (!orgId || seen.has(orgId)) continue
    seen.add(orgId)
    out.push({
      orgId,
      owner: entry.owner === true,
      via: text(entry.via) || 'legacy',
      ...(entry.joinedAt && { joinedAt: entry.joinedAt }),
      ...(entry.disabled === true && { disabled: true }),
      ...(MEMBER_ROLES.includes(entry.role) && { role: entry.role }),
      // a class moved them out while the roster still lists them: their names on students' slates there stay theirs
      // (roster/service.mjs leaveTeam keepShares); kept through every rewrite of the list, until the membership is on again
      ...(entry.disabled === true && entry.keptNames === true && { keptNames: true }),
    })
  }
  const current = text(user.orgId)
  if (current && !seen.has(current)) out.unshift({ orgId: current, owner: user.isOrgOwner === true, via: 'legacy' })
  return out
}

/** The memberships that count: not turned off by the team (SCIM). */
export const activeMemberships = (user) => membershipsOf(user).filter((m) => !m.disabled)

/** The account's membership of orgId (active only), or null. */
export function membershipIn(user, orgId) {
  const id = text(orgId)
  return (id && activeMemberships(user).find((m) => m.orgId === id)) || null
}

/** The account in orgId, whichever of their teams is open; as it is where they are not in that team (now). */
export const standingIn = (user, orgId) => (membershipIn(user, orgId) ? asMemberOf(user, orgId) : user)

export const isMemberOf = (user, orgId) => Boolean(membershipIn(user, orgId))

/** Whether the person is turned off for orgId: the account, its place in that team, or by its company's sign-in. Needs isDisabled, teams, services.sso.revokedAt. */
export const turnedOffIn = (user, orgId) =>
  Boolean(user?.isDisabled || user?.services?.sso?.revokedAt) || membershipsOf(user).some((m) => m.orgId === text(orgId) && m.disabled)

/** Whether the account owns orgId (an owner membership). */
export const ownsTeam = (user, orgId) => membershipIn(user, orgId)?.owner === true

// (no team named: nobody)
const NOBODY = Object.freeze({ _id: { $in: [] } })

/**
 * The Mongo selector for the active members of orgId: everyone whose current team it is, and
 * everyone with an active membership of it. Combine with other conditions through $and
 * (withMembers), never by spreading: it is an $or.
 */
export function memberSelector(orgId) {
  if (!text(orgId)) return NOBODY
  return { $or: [{ orgId }, { teams: { $elemMatch: { orgId, disabled: { $ne: true } } } }] }
}

/** memberSelector(orgId) AND extra. */
export const withMembers = (orgId, extra = {}) => (Object.keys(extra).length ? { $and: [memberSelector(orgId), extra] } : memberSelector(orgId))

/** The Mongo selector for the owner of orgId, whichever team is their current one. */
export function ownerSelector(orgId) {
  if (!text(orgId)) return NOBODY
  return { $or: [{ orgId, isOrgOwner: true }, { teams: { $elemMatch: { orgId, owner: true } } }] }
}

/**
 * The account as team orgId sees it: orgId set to that team, isOrgOwner its membership's, and
 * isDisabled when the team turned the membership off. Null when the account is not in the team
 * at all. Lets every rule written for "a member of this team" keep reading user.orgId.
 */
export function asMemberOf(user, orgId) {
  const id = text(orgId)
  const membership = id && membershipsOf(user).find((m) => m.orgId === id)
  if (!membership) return null
  return {
    ...user,
    orgId: id,
    isOrgOwner: membership.owner === true,
    ...(membership.disabled && { isDisabled: true, membershipDisabled: true }),
  }
}

// ---- updates (Mongo modifiers; each names the selector that keeps it safe under a race) ----

/** The membership entry stored for a team the account joins. */
export const membershipEntry = ({ orgId, owner = false, via, role = null, now = Date.now() }) => ({
  orgId, owner: owner === true, joinedAt: new Date(now), via: text(via) || 'invite',
  ...(owner !== true && MEMBER_ROLES.includes(role) && { role }),
})

/**
 * The update that adds orgId to the account's teams. current: also make it the current team (a
 * first team always is). Matches only while the account is not yet in that team (and, for an
 * account with no `teams` yet, while it still has the orgId it was read with).
 */
export function joinUpdate(user, { orgId, owner = false, via, role = null, current = false, now = Date.now() }) {
  const id = text(orgId)
  if (!user?._id || !id) return null
  if (membershipsOf(user).some((m) => m.orgId === id)) return null
  const entry = membershipEntry({ orgId: id, owner, via, role, now })
  const makeCurrent = current || !text(user.orgId)
  const pointer = makeCurrent ? { orgId: id, isOrgOwner: owner === true } : {}
  const unlisted = unlistedCurrent(user)
  if (!Array.isArray(user.teams)) {
    // the first write of `teams`: the account's earlier team comes along
    return {
      selector: { _id: user._id, teams: { $exists: false }, orgId: pointerMatch(user) },
      modifier: { $set: { teams: [...(unlisted ? [unlisted] : []), entry], ...pointer } },
    }
  }
  return {
    selector: { _id: user._id, 'teams.orgId': { $ne: id }, orgId: pointerMatch(user) },
    modifier: { $push: { teams: unlisted ? { $each: [unlisted, entry] } : entry }, ...(makeCurrent && { $set: pointer }) },
  }
}

// The current team when `teams` does not list it yet (an account from before memberships, or one a
// path that sets only orgId joined), as the entry to store; null when it is listed or there is none.
function unlistedCurrent(user) {
  const current = text(user?.orgId)
  if (!current) return null
  if (Array.isArray(user.teams) && user.teams.some((m) => m?.orgId === current)) return null
  return { orgId: current, owner: user.isOrgOwner === true, via: 'migrated' }
}

// Matches the account only while its current team is still the one it was read with.
const pointerMatch = (user) => (text(user?.orgId) ? user.orgId : { $in: [null, ''] })

/** Where the current team goes when the account leaves (or is removed from, or turned off in) orgId. */
export function nextCurrent(user, leavingOrgId) {
  if (text(user?.orgId) && user.orgId !== leavingOrgId) return { orgId: user.orgId, isOrgOwner: user.isOrgOwner === true }
  const next = activeMemberships(user).find((m) => m.orgId !== leavingOrgId)
  return next ? { orgId: next.orgId, isOrgOwner: next.owner } : null
}

/**
 * The update that takes orgId out of the account's teams: the current team moves to another
 * active membership, or the account is in no team any more (orgId and isOrgOwner unset).
 */
export function leaveUpdate(user, orgId) {
  const id = text(orgId)
  if (!user?._id || !id) return null
  const remaining = membershipsOf(user).filter((m) => m.orgId !== id)
  const next = nextCurrent(user, id)
  const $set = {}
  const $unset = {}
  if (next) { $set.orgId = next.orgId; $set.isOrgOwner = next.isOrgOwner } else { $unset.orgId = ''; $unset.isOrgOwner = '' }
  const unlisted = unlistedCurrent(user)
  const modifier = {}
  if (Array.isArray(user.teams) && !(unlisted && unlisted.orgId !== id)) modifier.$pull = { teams: { orgId: id } }
  else if (remaining.length) $set.teams = remaining.map((m) => (m.via === 'legacy' ? { ...m, via: 'migrated' } : m))
  if (Object.keys($set).length) modifier.$set = $set
  if (Object.keys($unset).length) modifier.$unset = $unset
  return {
    selector: { _id: user._id, orgId: pointerMatch(user) },
    modifier,
    next,
    remaining: remaining.filter((m) => !m.disabled).length,
  }
}

/** The update that makes orgId the current team: only an active membership. */
export function switchUpdate(user, orgId) {
  const membership = membershipIn(user, orgId)
  if (!user?._id || !membership) return null
  if (!Array.isArray(user.teams)) {
    // nothing else to switch to; the pointer is already this team
    return { selector: { _id: user._id, orgId: membership.orgId }, modifier: { $set: { isOrgOwner: membership.owner } } }
  }
  return {
    selector: { _id: user._id, teams: { $elemMatch: { orgId: membership.orgId, disabled: { $ne: true } } } },
    modifier: { $set: { orgId: membership.orgId, isOrgOwner: membership.owner } },
  }
}

/**
 * The update that turns the account's membership of orgId off (disabled true) or on again, for a
 * team that turns a person off while they stay in other teams (SCIM). Off: the current team moves
 * away from it.
 */
export function membershipDisabledUpdate(user, orgId, disabled) {
  const id = text(orgId)
  if (!user?._id || !id || !membershipsOf(user).some((m) => m.orgId === id)) return null
  const teams = membershipsOf(user).map((m) => {
    const entry = m.via === 'legacy' ? { ...m, via: 'migrated' } : { ...m }
    if (m.orgId !== id) return entry
    if (disabled) return { ...entry, disabled: true }
    // on again: the names kept for a class move are theirs as a member now, so the mark goes
    const { disabled: _off, keptNames: _kept, ...on } = entry
    return on
  })
  const $set = { teams }
  const $unset = {}
  if (disabled && user.orgId === id) {
    const next = nextCurrent({ ...user, teams }, id)
    if (next) { $set.orgId = next.orgId; $set.isOrgOwner = next.isOrgOwner } else { $unset.orgId = ''; $unset.isOrgOwner = '' }
  }
  if (!disabled && !text(user.orgId)) { $set.orgId = id; $set.isOrgOwner = membershipsOf(user).find((m) => m.orgId === id).owner }
  return { selector: { _id: user._id, orgId: pointerMatch(user) }, modifier: { $set, ...(Object.keys($unset).length && { $unset }) } }
}

/**
 * Why an API token (or a connected app's token) may not act now, or null. A token made while the
 * person was in a team acts for that team only: after a switch it waits until they switch back,
 * and once they leave that team it never acts again. Tokens made in no team (orgId null) and tokens
 * from before memberships (no orgId) act as before.
 */
export function tokenTeamRefusal(token, account) {
  const pinned = text(token?.orgId)
  if (!pinned) return null
  if (!isMemberOf(account, pinned)) return 'This token belongs to a team you are no longer in.'
  if (account.orgId !== pinned) return 'This token belongs to another of your teams. Switch to that team to use it.'
  return null
}

/** The fields the rules above read from an account. */
export const MEMBERSHIP_FIELDS = Object.freeze({ orgId: 1, isOrgOwner: 1, teams: 1 })
