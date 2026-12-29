/* eslint-disable no-underscore-dangle */
// The team page's "invited" rows (1224), one kind whatever was invited: a new address (the account the invitation made,
// nobody ever got into it) or an account that existed already (an invitation it accepts or declines, server/teams/
// teams-core.mjs). The team learns nothing more than it typed: every row has the same fields, Resend invite and Take back
// are one method each for both, with the same answers and the same errors, and neither answers sooner than EVEN_MS, so
// the time does not tell them apart either. The team page puts these rows in the place of the first kind, which is among the
// team's published people too (team-roles.mjs withInvited). Pure apart from the injected stores and io
// (scripts/team-invited-rows.test.mjs).
// KNOWN LIMITS, where the two can still be told apart: the lists that offer people (share, mention) offer a new address and
// not an account that existed; and a second address of one account, invited too, gets no row of its own.
//
// stores: { users, invitations } (MongoDB driver collections)
// io: {
//   multi() → whether people may be in more than one team (with one team per person, an invitation counts while the
//            account it is for is in no other team: as view and accept, teams-core.mjs),
//   renewInvitation(orgId, invitationId, actorId) → { email }   (teams-core renew),
//   mailInvitation({ to, orgId, invitationId }),
//   withdrawInvitation(orgId, invitationId),
//   resendEnrollment(orgId, userId) (the new address's enrollment mail again),
//   removeEnrollment(orgId, userId) (its account, which nobody got into, with the team's ordinary removal),
//   haveSlates(orgId, userIds) → those of them who have slates in the team already (a team import brought them): they are
//            no such row, so the page removes them the ordinary way, which says who gets their slates,
//   now(), wait(ms),
// }

import { shownProfile } from '../../imports/api/common/person-name.mjs'
import { asMemberOf, membershipsOf } from './memberships.mjs'
import { SIGNED_IN } from './unused-account.mjs'

export const EVEN_MS = 1200
export const ROW_GONE = 'This invitation is no longer open. It may have been answered or taken back.'

export class RowError extends Error {
  constructor(message = ROW_GONE) {
    super(message)
    this.code = 'invitation-gone'
  }
}

/**
 * A team's member whom it invited by a new address and who never got in: an address not confirmed, no password, no saved
 * session, no sign-in service, not the owner, not turned off. The same reading as removal's (unused-account.mjs),
 * in a selector. An account a directory (SCIM) or a school's roster made is never such a row: no invitation made it.
 */
export const NEVER_IN = Object.freeze({
  'emails.0.address': { $exists: true },
  'emails.0.verified': { $ne: true },
  ...Object.fromEntries(SIGNED_IN.map((path) => [`services.${path}`, { $exists: false }])),
  scim: { $exists: false },
  createdByRoster: { $ne: true },
  isOrgOwner: { $ne: true },
  isDisabled: { $ne: true },
  isAnonymous: { $ne: true },
  'classroom.student': { $ne: true },
})

/** What gotIn reads of an account: of each way in only whether it is there, for a password the stored hash (it has nothing else). */
export const GOT_IN_FIELDS = Object.freeze({
  emails: 1, 'services.resume.loginTokens.when': 1,
  ...Object.fromEntries(SIGNED_IN.filter((path) => path !== 'resume.loginTokens.0').map((path) => [`services.${path.includes('.') ? path : `${path}.id`}`, 1])),
})

/**
 * Whether anybody ever got in to this account: its address confirmed, or one of the ways in is there. A yes or no for the
 * team page (publications.js teamPeople), the reading of NEVER_IN: an address alone says nothing, since somebody can join by
 * the link in their mail before they confirm it. A no also for an account a directory, a school's roster or a team import
 * made and nobody opened, which are no invited rows.
 */
export const gotIn = (user) => user?.emails?.[0]?.verified === true ||
  SIGNED_IN.some((path) => path.split('.').reduce((at, key) => at?.[key], user?.services) !== undefined)

/** What memberRow reads of an account. */
export const MEMBER_ROW_FIELDS = Object.freeze({ orgId: 1, isOrgOwner: 1, teams: 1, isDisabled: 1, ...GOT_IN_FIELDS })
/** A person as a row of team orgId's page (publications.js teamPeople), and as Team settings counts them. */
export function memberRow(user, orgId) {
  const member = asMemberOf(user, orgId)
  return { orgId, isOrgOwner: member?.isOrgOwner === true, isDisabled: user.isDisabled === true || member?.membershipDisabled === true, isIn: gotIn(user) }
}

/** The Mongo selector for everybody on team orgId's page, a membership it turned off included, whichever team is their current one. */
export const inTeam = (orgId) => ({ $or: [{ orgId }, { 'teams.orgId': orgId }] })
/** Users of orgId who are invited and never got in. */
export const invitedSelector = (orgId) => ({ $and: [inTeam(orgId), NEVER_IN] })

// both kinds take their name by the one rule (person-name.mjs), so a long or odd one doesn't tell them apart
function row(_id, email, named) {
  const { firstName, lastName } = shownProfile(named) || {}
  return { _id, email: email || '', firstName: firstName || '', lastName: lastName || '' }
}

export function createInvitedRows({ stores, io }) {
  const { users, invitations } = stores
  const isMember = (user, orgId) => user?.orgId === orgId || (user?.teams || []).some((m) => m.orgId === orgId && m.disabled !== true)
  // an invitation's account that can't take it up: in this team already, or (one team per person) in another one by now
  // (an invitation nobody typed an address for, or from before the typed words were kept: no row, never the account's own)
  const typed = { typedName: { $exists: true } }
  const cannotTake = (user, orgId) => !user || isMember(user, orgId) || (!io.multi() && membershipsOf(user).some((m) => m.orgId !== orgId))

  const withoutSlates = async (orgId, found) => {
    const have = new Set(found.length ? await io.haveSlates(orgId, found.map((user) => user._id)) : [])
    return found.filter((user) => !have.has(user._id))
  }

  /** → [{ _id, email, firstName, lastName }], both kinds alike, in the order of their addresses. */
  async function rows(orgId) {
    if (typeof orgId !== 'string' || !orgId) return []
    const enrolled = await withoutSlates(orgId, await users.find(invitedSelector(orgId), { projection: { emails: 1, profile: 1 }, limit: 500 }).toArray())
    const open = await invitations.find({ orgId, status: 'pending', ...typed }, { limit: 500 }).toArray()
    // in the team another way meanwhile (single sign-on, a directory): their own row shows, not this one too; with one team
    // per person, one in another team by now can't take it up, so it shows no row either
    const accounts = new Map((await users.find({ _id: { $in: open.map((r) => r.userId) } }, { projection: { orgId: 1, teams: 1 } }).toArray()).map((user) => [user._id, user]))
    const invited = open.filter((r) => !cannotTake(accounts.get(r.userId), orgId)).map((r) => row(r._id, r.email, r.typedName))
    const all = [...enrolled.map((u) => row(u._id, u.emails?.[0]?.address, u.profile)), ...invited]
    return all.sort((a, b) => a.email.localeCompare(b.email) || `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`) || a._id.localeCompare(b._id))
  }

  async function which(orgId, rowId) {
    if (typeof rowId !== 'string' || !rowId || typeof orgId !== 'string' || !orgId) return null
    const invitation = await invitations.findOne({ _id: rowId, orgId, status: 'pending', ...typed })
    if (invitation && !cannotTake(await users.findOne({ _id: invitation.userId }, { projection: { orgId: 1, teams: 1 } }), orgId)) return { invitation }
    if (invitation) return null
    const user = await users.findOne({ $and: [{ _id: rowId }, invitedSelector(orgId)] }, { projection: { _id: 1 } })
    return user && (await withoutSlates(orgId, [user])).length ? { user } : null
  }

  // the same pace for both kinds, an answer or an error: never sooner than EVEN_MS after the call
  async function evenly(run) {
    const start = io.now()
    let result
    let failure = null
    try {
      result = await run()
    } catch (error) {
      failure = error
    }
    const left = EVEN_MS - (io.now() - start)
    if (left > 0) await io.wait(left)
    if (failure) throw failure instanceof RowError ? failure : new RowError('That did not work. Try again.')
    return result
  }

  /** Resend invite: → { sent: 1 }, or RowError (the same words for both kinds). */
  const resend = (orgId, rowId, actorId) => evenly(async () => {
    const found = await which(orgId, rowId)
    if (!found) throw new RowError()
    if (found.invitation) {
      const { email } = await io.renewInvitation(orgId, rowId, actorId)
      await io.mailInvitation({ to: email, orgId, invitationId: rowId })
    } else {
      await io.resendEnrollment(orgId, rowId)
    }
    return { sent: 1 }
  })

  /** Take back invitation: → { withdrawn: true }, or RowError (the same words for both kinds). */
  const withdraw = (orgId, rowId) => evenly(async () => {
    const found = await which(orgId, rowId)
    if (!found) throw new RowError()
    if (found.invitation) await io.withdrawInvitation(orgId, rowId)
    else await io.removeEnrollment(orgId, rowId)
    return { withdrawn: true }
  })

  return { rows, resend, withdraw }
}
