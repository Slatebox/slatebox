/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax */
// Being in more than one team (server/teams/memberships.mjs): the list of a person's teams and
// invitations, switching the current team, accepting or declining an invitation to another team,
// and leaving one. Pure apart from the injected stores (MongoDB driver collections) and io.
//
// stores: { users, organizations, invitations, apiTokens, permissions? }
// io: {
//   multi() → whether people may be in more than one team here,
//   confirmsAddresses() → whether this server mails confirmations,
//   switchRefusal(user, orgId, context) → a reason the account may not work in that team right now
//     (its "Require single sign-on" covers the account and this session, context.connectionId, is
//     not that sign-on), or null,
//   audit(entry), membersChanged(orgId), handOverSlates(orgId, fromUserId) → moved,
//   keepPublished(userId) → before a membership ends: what they published stays up,
//   adminAskedAgain(orgId) → a team admin left: what is open of the team is asked again,
//   leftTeam(orgId, userId) → before their membership ends: the team's single sign-on opens the account no more, and it is noted that they were in it,
//   whileItStands(orgId, join) → join(session)'s answer, or null: the team is gone or is being deleted (deleting-mark.mjs),
//   newId(), now(),
// }
import {
  activeMemberships, isMemberOf, joinUpdate, leaveUpdate, membershipIn, membershipsOf, switchUpdate, MAX_TEAMS, MEMBERSHIP_FIELDS, TEAM_LIMIT_MESSAGE,
} from './memberships.mjs'
import { endRoles } from './end-roles.mjs'
import { isBeingDeleted, isDeletionUnfinished } from './deleting-mark.mjs'
import { createHash, randomBytes } from 'node:crypto'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { maskEmail } from '../../imports/api/common/signin-methods.mjs'
import { confirmedOn } from '../confirm-address/given.mjs'
import { PUT_OUT, endedBecause } from '../connections/why.mjs'

export const INVITATION_DAYS = 14
const DAY = 24 * 60 * 60 * 1000

export class TeamError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

export const NOT_IN_TEAM = 'You are not in that team.'
export const OWNER_STAYS = 'The owner stays with the team. Delete the team in Team settings instead.'
export const ONE_TEAM_ONLY = 'You are in a team already, and an account here is in one team only. Nothing was changed.'
export const CONFIRM_FIRST = (address) => `Confirm ${address} first. The invitation waits for you meanwhile.`
export const INVITATION_GONE = 'This invitation is no longer open. Ask the team admin to invite you again.'
/** Said to the team when an invitation it shows has been answered or taken back meanwhile. */
export const TAKEN_BACK = 'This invitation is no longer open. It may have been answered or taken back.'

// leavingTeams: [{ orgId, at }], teams they are out of while the rest of their leaving is still being done (leave;
// finish-leaving.mjs finishes one that stopped)
const ACCOUNT_FIELDS = { ...MEMBERSHIP_FIELDS, isAnonymous: 1, isDisabled: 1, emails: 1, profile: 1, leavingTeams: 1 }
const lower = (value) => String(value ?? '').trim().toLowerCase()
const name = (user) => shownName(user) || user?.emails?.[0]?.address || ''
// what the link in an invitation's mail carries: 32 random bytes, kept only as their hash
const MAIL_KEY = /^[A-Za-z0-9_-]{43}$/
const MAIL_KEYS = 5 // the newest mails of one invitation whose link works
const hashOf = (key) => createHash('sha256').update(key).digest('hex')
/** The mail a key came with: { hash, to }, or null. */
const mailOf = (row, key) => (typeof key === 'string' && MAIL_KEY.test(key) ? (row?.mailKeys || []).find((one) => one.hash === hashOf(key)) || null : null)

export function createTeamsCore({ stores, io }) {
  const { users, organizations, invitations, apiTokens } = stores
  const now = () => (io.now ? io.now() : Date.now())

  /**
   * The address to confirm before Join, or null. row.address: as the inviter typed it (rows made before 2026-12-28 have
   * the account's first one, in email); a row from a shared slate (via 'together', from-slate-core.mjs) names a person.
   * vouched: the address the team's single sign-on answered for.
   */
  function toConfirm(user, row, vouched = '') {
    if (!io.confirmsAddresses?.() || (!row.address && row.via === 'together')) return null
    const given = lower(row.address || row.email)
    if (!given || given === lower(vouched)) return null
    const confirmed = confirmedOn(user, given)
    const open = row.address ? null : (user.emails || []).find((entry) => entry?.address && entry.verified !== true)
    return confirmed && !open ? null : (confirmed ? lower(open.address) : given)
  }

  async function account(userId) {
    if (typeof userId !== 'string' || !userId) return null
    return users.findOne({ _id: userId }, { projection: ACCOUNT_FIELDS })
  }

  async function teamsByIds(ids) {
    if (!ids.length) return new Map()
    const rows = await organizations.find({ _id: { $in: ids }, hidden: { $ne: true } }, { projection: { _id: 1, name: 1, deletingAt: 1, deletionBegunAt: 1 } }).toArray()
    return new Map(rows.map((row) => [row._id, row]))
  }

  /** The person's teams (current first marked) and the invitations waiting for them. */
  async function mine(userId) {
    const user = await account(userId)
    if (!user || user.isAnonymous) return { multi: io.multi(), current: null, teams: [], invitations: [] }
    const memberships = activeMemberships(user)
    const teams = await teamsByIds(memberships.map((m) => m.orgId))
    // (in one team only: an invitation is for someone in no team, turned off in one or not)
    const pending = io.multi() || !membershipsOf(user).length ? await invitations.find({ userId, status: 'pending', expiresAt: { $gt: new Date(now()) } }, { sort: { createdAt: -1 }, limit: 20 }).toArray() : []
    // an invitation from someone they are kept apart from (server/blocks) is not shown; whoever sent it is not told
    const apart = pending.length && io.apartFrom ? await io.apartFrom(userId) : null
    const invitedTo = await teamsByIds(pending.map((row) => row.orgId))
    const inviters = new Map()
    for (const row of pending) {
      if (row.invitedBy && !inviters.has(row.invitedBy)) inviters.set(row.invitedBy, name(await users.findOne({ _id: row.invitedBy }, { projection: { profile: 1, emails: 1 } })))
    }
    return {
      multi: io.multi(),
      current: user.orgId || null,
      teams: memberships.filter((m) => teams.has(m.orgId)).map((m) => ({
        orgId: m.orgId, name: teams.get(m.orgId).name || 'Team', owner: m.owner, current: m.orgId === user.orgId,
        // its owner is deleting it and the server is not done yet (deleting-mark.mjs)
        ...(m.owner && isBeingDeleted(teams.get(m.orgId), now()) && { deleting: true }),
        // a deletion of it stopped part way: its owner deletes it again to finish
        ...(m.owner && isDeletionUnfinished(teams.get(m.orgId), now()) && { unfinished: true }),
      })),
      invitations: pending.filter((row) => !apart?.has(row.invitedBy) && invitedTo.has(row.orgId) && !isMemberOf(user, row.orgId)).map((row) => ({
        _id: row._id, orgId: row.orgId, teamName: invitedTo.get(row.orgId).name || 'Team', invitedBy: inviters.get(row.invitedBy) || '', createdAt: row.createdAt,
        ...(toConfirm(user, row) && { confirm: toConfirm(user, row) }),
      })),
    }
  }

  /** Make orgId the person's current team. Only a team they are an active member of. */
  async function switchTo(userId, orgId, context = {}) {
    if (typeof orgId !== 'string' || !orgId) throw new TeamError('not-in-team', NOT_IN_TEAM)
    const user = await account(userId)
    if (!user || user.isAnonymous || user.isDisabled) throw new TeamError('not-in-team', NOT_IN_TEAM)
    const membership = membershipIn(user, orgId)
    const team = membership && (await teamsByIds([orgId])).get(orgId)
    if (!membership || !team) throw new TeamError('not-in-team', NOT_IN_TEAM)
    if (user.orgId === orgId) return { orgId, changed: false }
    const refusal = await io.switchRefusal(user, orgId, context)
    if (refusal) throw new TeamError('switch-refused', refusal)
    const update = switchUpdate(user, orgId)
    const result = await users.updateOne(update.selector, update.modifier)
    if (!result.matchedCount) throw new TeamError('not-in-team', NOT_IN_TEAM)
    return { orgId, changed: true }
  }

  /**
   * An invitation for an account that already exists to join orgId (it never joins until they
   * accept). One open invitation per team and account: inviting again extends it, and what was typed first stays;
   * address: the one typed last, which accept looks at.
   * typed: { email, firstName, lastName } as the inviter typed them. The team page shows only those until they accept
   * (invited-rows.mjs), never the account's own name or another address of theirs; an invitation nobody typed an address
   * for (from a shared slate: from-slate-core.mjs) has no typedName, and no row there.
   * → { invitationId, state: 'new' | 'renewed' | 'again' | 'member' }; again: typed before, so the team page shows it already
   */
  async function invite({ orgId, user, invitedBy, typed = null }) {
    if (isMemberOf(user, orgId)) return { state: 'member' }
    const expiresAt = new Date(now() + INVITATION_DAYS * DAY)
    const words = typed?.email ? { email: String(typed.email), typedName: { firstName: String(typed.firstName || ''), lastName: String(typed.lastName || '') } } : null
    const address = typed?.email ? { address: String(typed.email) } : {}
    const open = await invitations.findOne({ orgId, userId: user._id, status: 'pending' })
    if (open) {
      await invitations.updateOne({ _id: open._id, status: 'pending' }, { $set: { expiresAt, invitedBy, ...address, ...(!open.typedName && words) } })
      return { invitationId: open._id, state: open.typedName && words ? 'again' : 'renewed' }
    }
    const _id = io.newId()
    await invitations.insertOne({ _id, orgId, userId: user._id, email: user.emails?.[0]?.address || '', ...words, ...address, invitedBy, status: 'pending', createdAt: new Date(now()), expiresAt })
    return { invitationId: _id, state: 'new' }
  }

  /** Send again: the open invitation is extended from now. → { email } where the mail goes. */
  async function renew(orgId, invitationId, invitedBy) {
    const row = typeof invitationId === 'string' && invitationId ? await invitations.findOne({ _id: invitationId, orgId, status: 'pending' }) : null
    if (!row) throw new TeamError('invitation-gone', TAKEN_BACK)
    // one team per person: it counts while the account it is for is in no other team (as accept)
    if (!io.multi() && membershipsOf(await account(row.userId)).some((m) => m.orgId !== orgId)) throw new TeamError('invitation-gone', TAKEN_BACK)
    const done = await invitations.updateOne({ _id: row._id, status: 'pending' }, { $set: { expiresAt: new Date(now() + INVITATION_DAYS * DAY), invitedBy } })
    if (!done.matchedCount) throw new TeamError('invitation-gone', TAKEN_BACK)
    return { email: row.email || '' }
  }

  /** Take back: it no longer waits for them, and they never join with it. */
  async function withdraw(orgId, invitationId) {
    const done = typeof invitationId === 'string' && invitationId
      ? await invitations.updateOne({ _id: invitationId, orgId, status: 'pending' }, { $set: { status: 'withdrawn', withdrawnAt: new Date(now()) } }) : null
    if (!done?.matchedCount) throw new TeamError('invitation-gone', TAKEN_BACK)
    return { withdrawn: true }
  }

  /**
   * A new key for the link in one mail of an open invitation, sent to this address. Only that mail has it: the team, which
   * knows the invitation by its id, learns nothing on its page (view). → the key
   */
  async function mailKey(orgId, invitationId, to) {
    const key = randomBytes(32).toString('base64url')
    const done = await invitations.updateOne({ _id: invitationId, orgId, status: 'pending' }, { $push: { mailKeys: { $each: [{ hash: hashOf(key), to: lower(to) }], $slice: -MAIL_KEYS } } })
    if (!done.matchedCount) throw new TeamError('invitation-gone', TAKEN_BACK)
    return key
  }

  /**
   * What the link in an invitation's mail shows (/team/invitation/<key>), to whoever opens it (userId null: signed out):
   *   { state: 'yours', who, teamName, invitationId } the account it was made for: Join or Decline
   *   { state: 'sign-in', who, teamName }         signed out, or a guest: sign in, then back here
   *   { state: 'other', who, teamName, address }  another account: the address it is for, masked (j•••@example.com)
   *   { state: 'joined', teamName }               the account it was made for is in the team already
   *   { state: 'gone' }                           none such, answered, taken back, expired, or nobody could take it up now
   * who: the inviter's name, never their address ('A teammate' without one).
   */
  async function view(userId, key) {
    const gone = { state: 'gone' }
    const row = typeof key === 'string' && MAIL_KEY.test(key) ? await invitations.findOne({ 'mailKeys.hash': hashOf(key) }) : null
    const team = row && (await teamsByIds([row.orgId])).get(row.orgId)
    if (!team || isBeingDeleted(team, now())) return gone
    const teamName = team.name || 'a team'
    const invited = await account(row.userId)
    const caller = userId === row.userId ? invited : await account(userId)
    const theirs = Boolean(caller) && caller._id === row.userId
    if (theirs && isMemberOf(caller, row.orgId)) return { state: 'joined', teamName }
    if (row.status !== 'pending' || !(row.expiresAt > new Date(now()))) return gone
    // as accept: turned off here or in this team, or (one team per person) in another one by now
    if (!invited || invited.isDisabled || membershipsOf(invited).some((m) => (m.orgId === row.orgId ? m.disabled : !io.multi()))) return gone
    const who = shownName(row.invitedBy ? await users.findOne({ _id: row.invitedBy }, { projection: { profile: 1 } }) : null) || 'A teammate'
    if (!caller || caller.isAnonymous) return { state: 'sign-in', who, teamName }
    return theirs ? { state: 'yours', who, teamName, invitationId: row._id } : { state: 'other', who, teamName, address: maskEmail(mailOf(row, key).to) }
  }

  async function openInvitation(userId, invitationId) {
    if (typeof invitationId !== 'string' || !invitationId) throw new TeamError('invitation-gone', INVITATION_GONE)
    // only the account it was made for: never another account, whatever id it names
    const row = await invitations.findOne({ _id: invitationId, userId, status: 'pending' })
    if (!row || !(row.expiresAt > new Date(now()))) throw new TeamError('invitation-gone', INVITATION_GONE)
    return row
  }

  /**
   * Join the team an invitation is for. The current team stays (a person in no team starts there). Where people are in one
   * team only, someone who is in another by now joins nothing: asked here, and again in the write itself. vouched: toConfirm;
   * key: from this invitation's own mail (mailKey), which only the address it went to has.
   */
  async function accept(userId, invitationId, { vouched = '', key = '' } = {}) {
    const row = await openInvitation(userId, invitationId)
    const team = (await teamsByIds([row.orgId])).get(row.orgId)
    if (!team) throw new TeamError('invitation-gone', INVITATION_GONE)
    let user = await account(userId)
    if (!user || user.isAnonymous || user.isDisabled) throw new TeamError('invitation-gone', INVITATION_GONE)
    if (membershipsOf(user).some((m) => m.orgId === row.orgId && m.disabled)) throw new TeamError('invitation-gone', INVITATION_GONE)
    const inAnother = () => !io.multi() && membershipsOf(user).some((m) => m.orgId !== row.orgId)
    if (inAnother()) throw new TeamError('one-team-only', ONE_TEAM_ONLY)
    const before = user.orgId || null
    let joined = isMemberOf(user, row.orgId)
    const confirm = joined || mailOf(row, key) ? null : toConfirm(user, row, vouched)
    if (confirm) throw new TeamError('confirm-address', CONFIRM_FIRST(confirm))
    // the cap holds however a team is joined (made, accepted here, or at single sign-on through this)
    if (!joined && activeMemberships(user).length >= MAX_TEAMS) throw new TeamError('team-limit', TEAM_LIMIT_MESSAGE)
    // back in a team they left: names from then do not return (sharing/named-access.mjs)
    if (!joined) await io.membershipStarting(userId, row.orgId)
    for (let attempt = 0; !joined && attempt < 3; attempt++) {
      const update = joinUpdate(user, { orgId: row.orgId, via: 'invite', now: now() })
      const selector = update && (io.multi() ? update.selector : { ...update.selector, 'teams.0': { $exists: false } })
      const written = update && await io.whileItStands(row.orgId, (session) => users.updateOne(selector, update.modifier, { session }))
      if (update && !written) throw new TeamError('invitation-gone', INVITATION_GONE)
      if (written?.matchedCount) joined = true
      else user = await account(userId)
      if (!joined && inAnother()) throw new TeamError('one-team-only', ONE_TEAM_ONLY)
      if (isMemberOf(user, row.orgId)) joined = true
    }
    if (!joined) throw new TeamError('busy', 'Your teams changed while joining. Try again.')
    await io.membershipTurnedOn?.(userId)
    // tokens made before this second team act for the team they were made in, never the new one
    if (before) await apiTokens.updateMany({ userId, $or: [{ orgId: { $exists: false } }, { orgId: null }] }, { $set: { orgId: before } })
    await invitations.updateOne({ _id: row._id, status: 'pending' }, { $set: { status: 'accepted', acceptedAt: new Date(now()) } })
    await io.audit({ action: 'member.joined', orgId: row.orgId, actor: { kind: 'person', userId }, target: { type: 'team', id: row.orgId, name: team.name } })
    await io.membersChanged(row.orgId)
    return { orgId: row.orgId, current: !before }
  }

  async function decline(userId, invitationId) {
    const row = await openInvitation(userId, invitationId)
    await invitations.updateOne({ _id: row._id, status: 'pending' }, { $set: { status: 'declined', declinedAt: new Date(now()) } })
    return { orgId: row.orgId }
  }

  /**
   * Leave a team you are in (never the one you own). The slates you own in it stay with the team:
   * they go to its owner, as when a company turns someone off. Your other teams stay as they are.
   */
  async function leave(userId, orgId) {
    if (!io.multi()) throw new TeamError('not-in-team', NOT_IN_TEAM)
    const user = await account(userId)
    const membership = user && membershipsOf(user).find((m) => m.orgId === orgId)
    // out of the team already, and the server stopped before the rest was done: this run does it
    const unfinished = membership ? null : (user?.leavingTeams || []).find((one) => one?.orgId === orgId)
    if (!membership && !unfinished) throw new TeamError('not-in-team', NOT_IN_TEAM)
    if (membership?.owner) throw new TeamError('owner-stays', OWNER_STAYS)
    // what they published stays up: asked while the slates are still theirs (published-deck.mjs)
    await io.keepPublished?.(userId)
    // their work first, while they are still in: a stop never leaves the team's slates with someone outside it
    let moved = await io.handOverSlates(orgId, userId)
    // what they reach the team with: their names on its slates, their roles, and the tokens made in it (which act for it no more)
    let wasAdmin = false
    const askAgain = async (id) => { wasAdmin = true; await io.adminAskedAgain?.(id) }
    const endAccess = async () => {
      await io.endNames?.(orgId, userId)
      if (stores.permissions) await endRoles({ permissions: stores.permissions, askAgain }, { userId, orgId })
      await apiTokens.updateMany({ userId, orgId, revokedAt: null }, { $set: { revokedAt: now(), ...endedBecause(PUT_OUT) } })
    }
    if (membership) {
      // before the membership too: a stop leaves a member who has less and can leave again, never someone outside with more
      await endAccess()
      await io.leftTeam?.(orgId, userId)
      const update = leaveUpdate(user, orgId)
      const result = await users.updateOne(update.selector, { ...update.modifier, $push: { leavingTeams: { orgId, at: new Date(now()) } } })
      if (!result.matchedCount) throw new TeamError('busy', 'Your teams changed meanwhile. Try again.')
      // what they made while it moved
      moved += await io.handOverSlates(orgId, userId)
    }
    // ... and what they were given meanwhile; what an admin had open is asked again now that they are out
    await endAccess()
    if (wasAdmin) await io.adminAskedAgain?.(orgId)
    // (one that stopped may have been written down already: once is enough)
    if (!unfinished || !await io.logged?.({ action: 'member.left', orgId, personId: userId, since: unfinished.at })) await io.audit({ action: 'member.left', orgId, actor: { kind: 'person', userId }, target: { type: 'person', id: userId, name: name(user) }, details: { count: moved || 0 } })
    await io.membersChanged(orgId)
    await users.updateOne({ _id: userId }, { $pull: { leavingTeams: { orgId } } })
    return { current: (await users.findOne({ _id: userId }, { projection: { orgId: 1 } }))?.orgId || null }
  }

  return { mine, switchTo, invite, renew, withdraw, mailKey, view, accept, decline, leave }
}
