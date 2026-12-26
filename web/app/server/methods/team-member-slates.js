/* eslint-disable no-underscore-dangle */
import { staffReach } from '../roster/staff-reach-meteor'
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { MongoInternals } from 'meteor/mongo'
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
import { UNUSED_FIELDS, stillUnused } from '../teams/unused-account.mjs'
import { startRemoving, unusedAccountOf } from '../teams/unused-account-meteor'
import { leftTeam } from '../teams/store'
import { DISABLED_BY_SCIM, enableModifier } from '../scim/deprovision.mjs'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'

// A team member with canRemoveUsers removes another member, in one call. Never the owner, never yourself, and an admin only
// by an admin (server/team-guard.mjs). The browser has no remove rule for accounts. An account belongs to its person:
// removing them takes this team's membership, roles, their slates and their projects in it, never the account, whether or
// not they are in another team (with none, they end as someone who never had one). Two accounts go with their removal: a
// school-made student's (isStudentAccount), and one that this team's invitation or directory made, that nobody ever signed in
// to and that owns nothing (teams/unused-account.mjs: all three certain, any doubt keeps it). The dialog says which before
// anyone confirms: organizations.removalPreview answers from the same checks, the same slates and the same account rule as
// the removal below. The dialog sends back what it showed, and a removal that would now take more is refused before
// anything goes.

// The team the caller may remove this member from; throws the refusal when they may not. shownTeamId: the
// team the page shows (when it says): a removal acts on the caller's current team, which they may have
// switched in another tab.
async function removalTeam(callerId, memberId, shownTeamId) {
  if (!callerId) throw new Meteor.Error('unavailable', 'Choose a member of your team.')
  const self = await teamPerson(callerId)
  if (shownTeamId && self?.orgId !== shownTeamId) throw new Meteor.Error('remove-denied', 'You switched to another team. Close this and open the team page again.')
  const caller = self && { ...self, canRemove: await AuthManager.userHasClaim(callerId, [CONSTANTS.claims.canRemoveUsers._id], undefined, { inTeam: self.orgId ?? null }) }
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
// the projects of the team that they own: they go with the removal, what others put in them goes back to its owners
// (projects/core.mjs personLeftTeam)
const projectsOf = (memberId, orgId) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('projects')
  .find({ ownerId: memberId, orgId, parentId: null }, { projection: { name: 1 }, sort: { name: 1 } }).toArray()
/** Why the account goes with the removal, or null: it stays. 'student'; 'invitation' (sent, never accepted) or 'unused' (nobody ever used it). */
async function goesBecause(person, orgId) {
  if (isStudentAccount(person)) return 'student'
  const madeBy = await unusedAccountOf(person, orgId)
  if (!madeBy) return null
  return madeBy === 'invitation' && person.teamEnrollmentSentAt ? 'invitation' : 'unused'
}
// what the account rule reads (services: never sent anywhere)
const ACCOUNT_FIELDS = { ...UNUSED_FIELDS, classroom: 1, emails: 1, isDisabled: 1, disabledBy: 1, teamEnrollmentSentAt: 1 }
// A school student is removed only by someone whose right reaches their slates: present staff on their roster
// (roster/staff-reach.mjs). Said before anyone confirms, and asked again by the removal, before it changes anything.
async function checkStudent(callerId, memberId) {
  if (await staffReach.slateRight(callerId, { _id: `member ${memberId}`, userId: memberId, projectId: null })) return
  throw new Meteor.Error('remove-denied', 'Only teachers and staff on this student\'s school roster can remove them. Nothing was changed.')
}
// what the dialog showed, sent back with the confirmation
const SHOWN = { teamId: Match.Maybe(String), slateCount: Match.Integer, account: Match.OneOf('kept', 'deleted'), projectCount: Match.Maybe(Match.Integer) }

Meteor.methods({
  // What removing this member takes with them, before it is confirmed: { slateCount, account: 'kept' | 'deleted',
  // why?: of a deleted account (goesBecause), off?: a kept one that is turned off and stays so, projects?: the names of theirs in this team that go }. Only for someone who
  // may remove them, and never which or how many other teams they are in.
  'organizations.removalPreview': async function removalPreview(memberId, teamId) {
    check(memberId, String)
    check(teamId, Match.Maybe(String))
    const orgId = await removalTeam(this.userId, memberId, teamId)
    const person = await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: ACCOUNT_FIELDS })
    if (!person) throw new Meteor.Error('remove-denied', 'Choose a member of your team.')
    await checkStudent(this.userId, memberId)
    const why = await goesBecause(person, orgId)
    const projects = (await projectsOf(memberId, orgId)).map((drive) => drive.name || 'Untitled project')
    return {
      slateCount: await Slates.find(slatesOf(memberId, orgId)).countAsync(),
      account: why ? 'deleted' : 'kept',
      ...(why && { why }),
      // turned off, on the company's own server: a removal turns nothing on there
      ...(!why && person.isDisabled === true && !isCloudEdition(Meteor.settings) && { off: true }),
      ...(projects.length && { projects }),
    }
  },
  // Whether someone is (still) in the team, a membership it turned off included: what the Remove dialog asks when the
  // removal gave no answer or failed. Only for someone who may remove people from the team they are in now.
  'organizations.isMember': async function isMember(memberId, teamId) {
    check(memberId, String)
    check(teamId, Match.Maybe(String))
    const orgId = this.userId && (await teamPerson(this.userId))?.orgId
    if (!orgId || (teamId && teamId !== orgId) || !await AuthManager.userHasClaim(this.userId, [CONSTANTS.claims.canRemoveUsers._id], undefined, { inTeam: orgId })) throw new Meteor.Error('remove-denied', 'You do not have permission to remove people.')
    return { inTeam: Boolean(await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: { _id: 1 } })) }
  },
  // shown: what the person confirming was told (SHOWN); without it nothing is compared.
  'organizations.removeMember': async function removeMember(memberId, shown) {
    check(memberId, String)
    check(shown, Match.Maybe(SHOWN))
    // a long removal holds up nothing else this page asks, organizations.isMember first of all
    this.unblock?.()
    const orgId = await removalTeam(this.userId, memberId, shown?.teamId)
    await checkStudent(this.userId, memberId)
    const owned = await Slates.find(slatesOf(memberId, orgId), { fields: { _id: 1, shareId: 1, 'options.name': 1 } }).fetchAsync()
    const ids = owned.map(slate => slate._id)
    // in the team, a membership it turned off included
    const removed = await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: { profile: 1, createdAt: 1, ...ACCOUNT_FIELDS } })
    const why = await goesBecause(removed, orgId)
    // a page that still says the account is deleted (from before) goes ahead: what goes now is less (removalGrew)
    if (removalGrew(shown, { slateCount: ids.length, account: why ? 'deleted' : 'kept', projectCount: (await projectsOf(memberId, orgId)).length })) throw new Meteor.Error('removal-changed', 'What is deleted with them has changed. Nothing was removed. Check it again.')
    // a student's account: what they touched of others' says so first, with no name (roster/student-marks.mjs)
    if (isStudentAccount(removed)) await markTouchedBy(memberId)
    // an account nobody used, still so in the write that starts its removal (teams/unused-account.mjs)
    const going = why && why !== 'student' ? await startRemoving(memberId, orgId) : null
    const keepsAccount = !why || (why !== 'student' && !going)
    try {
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
      // out of the team, and the account stays
      const outOfTeam = async () => {
        await SlateSnapshots.removeAsync({ userId: memberId, slateId: { $in: ids } })
        await endTeamRoles({ userId: memberId, orgId })
        // tokens made in this team act for it no more; the current team moves to another of theirs
        await SlateApiTokens.rawCollection().updateMany({ userId: memberId, orgId, revokedAt: null }, { $set: { revokedAt: Date.now() } })
        // the team's drives they own go by the drive rule, their grants on its drives end (a drive's
        // owner keeps its teammates' slates open whatever their team); a slate of theirs from outside the team stays
        await projectsCore.personLeftTeam(memberId, orgId, { keepOutside: true })
        // the team's slates they had put in the trash wait out their days in its owner's
        const owner = await Meteor.users.rawCollection().findOne(ownerSelector(orgId), { projection: { _id: 1 } })
        if (owner) await handOverTrash(orgId, memberId, owner._id)
        // the team's single sign-on opens it no more: what they sign in with is their own again (teams/leave-traces.mjs).
        // First, so a removal that stops here is finished by the next one, and never leaves an account nobody can open
        await leftTeam(orgId, memberId)
        // their names on its slates end before the membership, as their roles and tokens did, and once more after
        const endNames = () => namedAccess.membershipEnded(memberId, orgId, ENDED.removed)
        await endNames()
        const { modifier, next } = leaveUpdate(removed, orgId)
        // in no team now, on Slatebox Cloud: an account a team's directory turned off (SCIM) is theirs again, as one that never
        // had a team. A self-hosted server is the company's: there it stays off, and the dialog says so
        if (!next && removed.disabledBy === DISABLED_BY_SCIM && isCloudEdition(Meteor.settings)) modifier.$unset = { ...modifier.$unset, ...enableModifier().$unset }
        await Meteor.users.rawCollection().updateOne({ _id: memberId }, modifier)
        await endNames()
        // (only now are they out of the team: what they still have open of its projects asks again)
        await projectsCore.teamAskedAgain(orgId)
        membersChanged(orgId)
        return ids.length
      }
      if (keepsAccount) return outOfTeam()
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
      // a school-made student account, or one nobody ever used (everyone else kept their account above)
      // (their current team may be another, or none, when this team turned their membership off)
      // someone signed in to it for the first time meanwhile: it is theirs, and it stays
      const goes = why === 'student' ? { _id: memberId } : stillUnused(memberId, orgId)
      const deleted = await Meteor.users.removeAsync({ ...goes, $or: [{ orgId }, { 'teams.orgId': orgId }] })
      // (not there any more: another admin removed them at the same moment)
      if (!deleted && why !== 'student' && await Meteor.users.findOneAsync(memberId, { fields: { _id: 1 } })) return outOfTeam()
      // their uploaded files, in the background; one a team slate that stays still shows is kept (upload-removal.js)
      if (removed) await removeUploadsOfAccount(removed)
      // a team billed for Slatebox Business pays for one member fewer (prorated)
      membersChanged(orgId)
      return ids.length
    } finally {
      going?.()
    }
  },
})

DDPRateLimiter.addRule({ type: 'method', name: 'organizations.removalPreview', connectionId: () => true }, 60, 60000)
DDPRateLimiter.addRule({ type: 'method', name: 'organizations.isMember', connectionId: () => true }, 60, 60000)
