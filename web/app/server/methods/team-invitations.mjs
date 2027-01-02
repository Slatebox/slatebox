import { isMemberOf, membershipsOf } from '../teams/memberships.mjs'
import { namePart } from '../../imports/api/common/person-name.mjs'
import { isAddress } from '../../imports/api/common/confirm-address.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { DISABLED_BY_SCIM } from '../scim/deprovision.mjs'

// One delivery per pending address. Replaying a submitted batch skips recipients
// already mailed. An explicit resend issues a fresh Meteor enrollment token.
// Where people may be in more than one team (io.inviteExisting, server/teams), an address that
// already has an account outside this team gets an invitation it accepts or declines in the app
// (it never joins until it accepts, and keeps its other teams); someone already in the team is skipped.
// Where people are in one team only (io.multi false), the same invitation goes to an account that is in no team at all:
// someone who was removed, or left, comes back this way. One in a team, turned off there or not, stays refused.
const ownAccount = (user) => Boolean(user) && !user.isAnonymous && !user.handedOverTo && !user.rosterHolder && !isStudentAccount(user)
const ofNoTeam = (user) => ownAccount(user) && !membershipsOf(user).length
/** An account in no team that may join one: not a guest or a student's, not turned off, not a roster's stand-in. */
export const inNoTeam = (user) => ofNoTeam(user) && !user.isDisabled

const REFUSED = 'This address is unavailable for a new enrollment invitation.'
// On a self-hosted server (io.selfHosted) an account its directory turned off stays off once it is out of its team
// (methods/team-member-slates.js), so its address is told apart there. Never on Slatebox Cloud: one answer for all.
const turnedOff = (address) => `${address}: This account is turned off on this server. The company directory can turn it on again by adding the person.`
const turnedOffHere = (user, io) => io.selfHosted === true && ownAccount(user) && user.isDisabled === true && user.disabledBy === DISABLED_BY_SCIM

// The same server says so of someone who is in another team there: with one team per person nobody could accept it.
const inATeam = (address) => `${address}: This person is already in another team on this server, and people here are in one team at a time.`
const inATeamHere = (user, org, io) => {
  const teams = membershipsOf(user)
  return io.selfHosted === true && ownAccount(user) && teams.length > 0 && teams.every((m) => m.orgId !== org._id)
}
const refusedWords = (user, org, io, key) => {
  if (turnedOffHere(user, io) && ofNoTeam(user)) return turnedOff(key)
  return inATeamHere(user, org, io) ? inATeam(key) : REFUSED
}

export async function deliverTeamInvitations({ org, invites, memberIds, io }) {
  const resend = memberIds !== undefined
  if (!Array.isArray(resend ? memberIds : invites)) {
    throw io.error('invalid-invitation', 'Choose the team members to invite.')
  }
  const requested = new Map()
  if (resend) {
    for (const id of memberIds) {
      if (typeof id !== 'string' || !id) throw io.error('invalid-invitation', 'Choose a pending team member.')
      requested.set(id, null)
    }
  } else {
    for (const invite of invites) {
      const email = typeof invite?.email === 'string' && invite.email.trim().toLowerCase()
      if (!isAddress(email) || !/^[^\s@]+@[^\s@][^\s@.]*\.[^\s@]+$/.test(email)) {
        throw io.error('invalid-invitation', 'Enter an email address for each invitation.')
      }
      // A name is never asked for: someone who has an account keeps their own, and whether an address has one is not
      // said to the inviter. A new member without one shows by their address until they add it.
      requested.set(email, { email, firstName: namePart(invite.firstName), lastName: namePart(invite.lastName) })
    }
  }
  if (!requested.size) return { success: true, sent: 0 }
  // an invitation to an existing account is accepted in the app, so only enrollments need email
  const several = Boolean(io.inviteExisting) && io.multi !== false
  if (!several && !io.mailAvailable()) throw io.error('mail-disabled', 'Enrollment email is disabled on this instance. Configure email and try again.')
  const pending = []
  const existing = []
  // Invitations come as a list: a refused address is named (refused: one sentence each, with the address) and the others go
  // out. Only when nothing else is left is the list refused as a whole. On Slatebox Cloud every refused one reads the same.
  const refused = []
  for (const [key, profile] of requested) {
    const user = resend ? await io.byTeamId(org._id, key) : await io.byEmail(key)
    if (!user && !resend) {
      pending.push({ profile })
      continue
    }
    // where people may be in several teams: in a team or in none, nobody could accept it
    if (!resend && several && turnedOffHere(user, io)) { refused.push(turnedOff(key)); continue }
    if (!resend && io.inviteExisting && (several ? user && !user.isAnonymous && user.orgId !== org._id : inNoTeam(user))) {
      if (!isMemberOf(user, org._id)) existing.push({ user, typed: profile })
      continue
    }
    if (!resend && user?.orgId === org._id && user.teamEnrollmentSentAt) continue
    if (!user || user.orgId !== org._id || user.isAnonymous ||
        user.services?.password?.bcrypt || user.services?.password?.argon2 || user.emails?.[0]?.verified || !user.emails?.[0]?.address) {
      // (in one team only: someone in a team reads what everyone in a team does)
      if (resend) throw io.error('invalid-invitation', REFUSED)
      const why = refusedWords(user, org, io, key)
      // (one address alone: the sentence without it)
      refused.push(why === REFUSED && requested.size > 1 ? `${key}: ${REFUSED}` : why)
      continue
    }
    pending.push({ id: user._id, email: user.emails[0].address })
  }
  if (refused.length && !pending.length && !existing.length) throw io.error('invalid-invitation', refused.join(' '))
  if ((pending.length || resend) && !io.mailAvailable()) throw io.error('mail-disabled', 'Enrollment email is disabled on this instance. Configure email and try again.')
  for (const member of pending) {
    if (!member.id) {
      member.id = await io.create(org._id, member.profile)
      member.email = member.profile.email
    }
  }
  let sent = 0
  // typed: the address and name the inviter typed, all the team page shows of them until they accept
  for (const { user, typed } of existing) {
    try {
      if (await io.inviteExisting(org._id, user, typed)) sent++
    } catch {
      throw io.error('enrollment-delivery', 'The invitation to ' + typed.email + ' was not sent. Retry the invitations.')
    }
  }
  for (const member of pending) {
    try {
      await io.send(member.id, member.email)
      await io.markSent(org._id, member.id)
      sent++
    } catch {
      throw io.error('enrollment-delivery', 'Enrollment email failed for ' + member.email + '. The member is saved. Retry the invitations or resend from the team member list.')
    }
  }
  return { success: true, sent, ...(refused.length && { refused }) }
}
