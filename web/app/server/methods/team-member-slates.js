/* eslint-disable no-underscore-dangle */
import { staffReach } from '../roster/staff-reach-meteor'
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import AuthManager from '../../imports/api/common/AuthManager'
import CONSTANTS from '../../imports/api/common/constants'
import { Slates, SlateSnapshots, SlateApiTokens } from '../../imports/api/common/models'
import { membersChanged } from './business'
import { removalGrew, removalRefusal } from '../team-guard.mjs'
import { teamPerson } from '../common/team-person'
import { removePersonalData } from '../profile/meteor'
import { audit } from '../audit/recorder.mjs'
import { personLabel } from '../audit/meteor'
import { removeIntegrationsOfAccount } from '../integrations/meteor'
import { removeAccountRows } from './account-rows'
import { forgetGrowthOf } from '../growth/meteor'
import { releaseUploadsOfSlates, removeUploadsOfAccount } from '../upload-removal'
import { removeSuggestionsOfSlates } from '../agents/suggestions-removal'
import { projectsCore } from '../projects/meteor'
import { endTeamRoles } from '../teams/end-roles-meteor'
import { namedAccess, ENDED } from '../sharing/named-access-meteor'
import { handOverTrash, purgeTrashOf } from '../trash/meteor'
import { keepPublishedDecks } from './published-deck-meteor'
import { deleteSlatesForGood } from '../deleted-slates/meteor'
import { markTouchedBy } from '../roster/student-marks-meteor'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { leaveUpdate, ownerSelector } from '../teams/memberships.mjs'
import { releaseHeldSlates } from '../roster/held-slates-meteor.js'
import { hasCredentials } from '../sso/accounts.mjs'
import { DISABLED_BY_SCIM, enableModifier } from '../scim/deprovision.mjs'

// A team member with canRemoveUsers removes another member: the slates that member owns in the
// team, then the account, in one call. Never the owner, never yourself, and an admin only by an
// admin (server/team-guard.mjs). The browser has no remove rule for accounts. An account belongs to its person:
// removing them takes this team's membership, roles and their slates in it, never the account, whether or not they
// are in another team (with none, they end as someone who never had one). Only a school-made student account goes
// with its removal (isStudentAccount), and so does one the team made by inviting someone who never got into it (an
// invitation never accepted: everUsed), as before. The dialog says which before anyone confirms: organizations.removalPreview
// answers from the same check, the same slates and the same account rule as the removal below. The dialog sends
// back what it showed, and a removal that would now take more is refused before anything goes.

// The team the caller may remove this member from; throws the refusal when they may not. shownTeamId: the
// team the page shows (when it says): a removal acts on the caller's current team, which they may have
// switched in another tab.
async function removalTeam(callerId, memberId, shownTeamId) {
  if (!callerId) throw new Meteor.Error('unavailable', 'Choose a member of your team.')
  const self = await teamPerson(callerId)
  if (shownTeamId && self?.orgId !== shownTeamId) throw new Meteor.Error('remove-denied', 'You switched to another team. Close this and open the team page again.')
  const caller = self && { ...self, canRemove: await AuthManager.userHasClaim(callerId, [CONSTANTS.claims.canRemoveUsers._id]) }
  // the member as this team sees them, whichever team is their current one
  const member = self?.orgId ? await teamPerson(memberId, self.orgId) : null
  const refusal = removalRefusal(caller, member)
  if (refusal) throw new Meteor.Error('remove-denied', refusal)
  return caller.orgId
}

// the slates that go with a member: the ones they own in this team
// (never a class slate they only hold for someone who left a school's roster: roster/held-slates.mjs)
const slatesOf = (memberId, orgId) => ({ userId: memberId, orgId, heldOwnerId: { $exists: false } })
// in the team, a membership it turned off included
const memberOf = (memberId, orgId) => ({ _id: memberId, $or: [{ orgId }, { 'teams.orgId': orgId }] })
// Whether anyone ever got into the account: a password, a saved session, an address they confirmed, or a sign-in
// service (SSO, Google...). An account the team made by inviting someone who never accepted has none of them. One the
// company's directory made or linked (SCIM: server/scim/meteor.js createUser) comes with its address marked confirmed
// before anyone signs in, so for it the address counts only once it has had sessions: services.resume, which stays (its
// list emptied) when the directory turns the account off (scim/deprovision.mjs) and which no account gets before a sign-in.
const confirmedByThem = (person) => (person?.emails || []).some((entry) => entry?.verified === true) && (!person?.scim || Boolean(person?.services?.resume))
const everUsed = (person) => hasCredentials(person) || confirmedByThem(person) ||
  Object.keys(person?.services || {}).some((name) => !['password', 'email', 'resume'].includes(name))
// the account stays, except a school-made student account (roster/student-removal.mjs) and an invitation never accepted
const accountAfter = (person) => (person && !isStudentAccount(person) && everUsed(person) ? 'kept' : 'deleted')
// what the account rule reads (services: never sent anywhere)
const ACCOUNT_FIELDS = { orgId: 1, isOrgOwner: 1, teams: 1, classroom: 1, emails: 1, services: 1, disabledBy: 1, scim: 1 }
// what the dialog showed, sent back with the confirmation
const SHOWN = { teamId: Match.Maybe(String), slateCount: Match.Integer, account: Match.OneOf('kept', 'deleted') }

Meteor.methods({
  // What removing this member takes with them, before it is confirmed: { slateCount, account: 'kept' |
  // 'deleted' }. Only for someone who may remove them, and never which or how many other teams they are in.
  'organizations.removalPreview': async function removalPreview(memberId, teamId) {
    check(memberId, String)
    check(teamId, Match.Maybe(String))
    const orgId = await removalTeam(this.userId, memberId, teamId)
    const person = await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: ACCOUNT_FIELDS })
    if (!person) throw new Meteor.Error('remove-denied', 'Choose a member of your team.')
    return {
      slateCount: await Slates.find(slatesOf(memberId, orgId)).countAsync(),
      account: accountAfter(person),
    }
  },
  // Whether someone is (still) in the team, a membership it turned off included: what the Remove dialog asks when the
  // removal gave no answer or failed. Only for someone who may remove people from the team they are in now.
  'organizations.isMember': async function isMember(memberId, teamId) {
    check(memberId, String)
    check(teamId, Match.Maybe(String))
    const orgId = this.userId && (await teamPerson(this.userId))?.orgId
    if (!orgId || (teamId && teamId !== orgId) || !await AuthManager.userHasClaim(this.userId, [CONSTANTS.claims.canRemoveUsers._id])) throw new Meteor.Error('remove-denied', 'You do not have permission to remove people.')
    return { inTeam: Boolean(await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: { _id: 1 } })) }
  },
  // shown: what the person confirming was told (SHOWN); without it nothing is compared.
  'organizations.removeMember': async function removeMember(memberId, shown) {
    check(memberId, String)
    check(shown, Match.Maybe(SHOWN))
    // a long removal holds up nothing else this page asks, organizations.isMember first of all
    this.unblock?.()
    const orgId = await removalTeam(this.userId, memberId, shown?.teamId)
    // a school student's slates go with them only by someone whose right reaches them: present staff on their roster
    // (roster/staff-reach.mjs); anyone else removes no student of a school
    if (!(await staffReach.slateRight(this.userId, { _id: `member ${memberId}`, userId: memberId, projectId: null }))) throw new Meteor.Error('not-authorized', 'Only a teacher on this student\'s school roster can remove them.')
    const owned = await Slates.find(slatesOf(memberId, orgId), { fields: { _id: 1, shareId: 1, 'options.name': 1 } }).fetchAsync()
    const ids = owned.map(slate => slate._id)
    // in the team, a membership it turned off included; the account stays unless a school made it for a student
    const removed = await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: { profile: 1, createdAt: 1, ...ACCOUNT_FIELDS } })
    const keepsAccount = accountAfter(removed) === 'kept'
    // a page that still says the account is deleted (from before) goes ahead: what goes now is less (removalGrew)
    if (removalGrew(shown, { slateCount: ids.length, account: accountAfter(removed) })) throw new Meteor.Error('removal-changed', 'What is deleted with them has changed. Nothing was removed. Check it again.')
    // a student's account: what they touched of others' says so first, with no name (roster/student-marks.mjs)
    if (isStudentAccount(removed)) await markTouchedBy(memberId)
    // first of all: a removal that stops part way leaves nothing for a school's roster to give back
    await namedAccess.forgetLeft(memberId, orgId)
    // the class slates they only hold for someone who left a school's roster are not theirs (slatesOf leaves them out):
    // never deleted with them. After the check above, so a removal it refuses moves nothing.
    await releaseHeldSlates(memberId)
    // The activity log keeps who was removed and each slate that went with them (there is no restore).
    await audit.record({ action: 'member.removed', orgId, target: { type: 'person', id: memberId, name: personLabel(removed) }, details: { count: ids.length } })
    for (const slate of owned) {
      await audit.record({ action: 'slate.deleted', orgId, target: { type: 'slate', id: slate.shareId || slate._id, name: slate.options?.name || 'Untitled slate' }, slateId: slate.shareId || slate._id, details: { reason: 'member removed' } })
    }
    if (keepsAccount) await keepPublishedDecks(memberId)
    // the member's own integrations and sign-ins (revoked at each vendor first), never a teammate's
    if (!keepsAccount) await removeIntegrationsOfAccount(memberId)
    await releaseUploadsOfSlates({ _id: { $in: ids } })
    await removeSuggestionsOfSlates({ _id: { $in: ids } })
    // each recorded as deleted for good first (a page of theirs still open never makes one again), then its sharing,
    // comments, chat and everything else held by its id (deleted-slates/core.mjs removeForGood)
    await deleteSlatesForGood({ _id: { $in: ids } })
    if (keepsAccount) {
      await SlateSnapshots.removeAsync({ userId: memberId, slateId: { $in: ids } })
      await endTeamRoles({ userId: memberId, orgId })
      // tokens made in this team act for it no more; the current team moves to another of theirs
      await SlateApiTokens.rawCollection().updateMany({ userId: memberId, orgId, revokedAt: null }, { $set: { revokedAt: Date.now() } })
      // the team's drives they own go by the drive rule, their grants on its drives end (a drive's
      // owner keeps its teammates' slates open whatever their team)
      await projectsCore.personLeftTeam(memberId, orgId)
      // the team's slates they had put in the trash wait out their days in its owner's
      const owner = await Meteor.users.rawCollection().findOne(ownerSelector(orgId), { projection: { _id: 1 } })
      if (owner) await handOverTrash(orgId, memberId, owner._id)
      const leave = leaveUpdate(removed, orgId)
      await Meteor.users.rawCollection().updateOne({ _id: memberId }, leave.modifier)
      await namedAccess.membershipEnded(memberId, orgId, ENDED.removed)
      // (only now are they out of the team: what they still have open of its projects asks again)
      await projectsCore.teamAskedAgain(orgId)
      // in no team now: an account this team's directory turned off (SCIM) is theirs again, as one that never had a team
      if (!leave.next && removed.disabledBy === DISABLED_BY_SCIM) await Meteor.users.rawCollection().updateOne({ _id: memberId, disabledBy: DISABLED_BY_SCIM }, enableModifier())
      membersChanged(orgId)
      return ids.length
    }
    await SlateSnapshots.removeAsync({ userId: memberId })
    // Their projects go by the project rule (others' slates in them go back to their owners), their
    // shares in other projects end, and what ran on their behalf there is told (recipes stop).
    await projectsCore.personGone(memberId)
    // what they left in the trash goes for good now, not in 30 days (server/trash)
    await purgeTrashOf(memberId)
    await endTeamRoles({ userId: memberId, orgId })
    // About you: every fact they kept and their personalization switches
    await removePersonalData(memberId)
    // their tokens, presentations, AI keys and choices and passkeys, as users.delete does; the chat lines they wrote on
    // others' slates stay, and so do the ones they wrote as a guest before they signed in (account-data/meteor.js)
    await removeAccountRows(memberId, { chatStays: true })
    // what the growth funnel and the tips kept for the account, while it can still be read
    await forgetGrowthOf(memberId)
    // a school-made student account only (everyone else kept their account above)
    // (their current team may be another, or none, when this team turned their membership off)
    await Meteor.users.removeAsync({ _id: memberId, $or: [{ orgId }, { 'teams.orgId': orgId }] })
    // their uploaded files, in the background; one a team slate that stays still shows is kept (upload-removal.js)
    if (removed) await removeUploadsOfAccount(removed)
    // a team billed for Slatebox Business pays for one member fewer (prorated)
    membersChanged(orgId)
    return ids.length
  },
})

DDPRateLimiter.addRule({ type: 'method', name: 'organizations.removalPreview', connectionId: () => true }, 60, 60000)
DDPRateLimiter.addRule({ type: 'method', name: 'organizations.isMember', connectionId: () => true }, 60, 60000)
