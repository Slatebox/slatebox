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
import { purgeTrashOf } from '../trash/meteor'
import { keepPublishedDecks } from './published-deck-meteor'
import { deleteSlatesForGood } from '../deleted-slates/meteor'
import { markTouchedBy } from '../roster/student-marks-meteor'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { asMemberOf, leaveUpdate, membershipsOf } from '../teams/memberships.mjs'
import { namedTeam } from '../teams/named-team.mjs'
import { handOverWork } from '../teams/hand-over-work-meteor'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { releaseHeldSlates } from '../roster/held-slates-meteor.js'
import { UNUSED_FIELDS, stillUnused } from '../teams/unused-account.mjs'
import { startRemoving, unusedAccountOf } from '../teams/unused-account-meteor'
import { inLogSince, leftTeam, removals, teamOwner, teamsCore } from '../teams/store'
import { FINISH_EVERY_MS, createFinishLeaving } from '../teams/finish-leaving.mjs'
import { singleton } from '../singleton'
import { DISABLED_BY_SCIM, enableModifier } from '../scim/deprovision.mjs'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { eraseCertificatesWithAccount } from '../learn/student-certificates.mjs'
import { PUT_OUT, endedBecause } from '../connections/why.mjs'
import { movedResults } from '../team-export/moved-results-meteor'

// A team member with canRemoveUsers removes another member, in one call. Never the owner, never yourself, and an admin only
// by an admin (server/team-guard.mjs). The browser has no remove rule for accounts. An account belongs to its person:
// removing them takes this team's membership and roles, never the account, whether or not they are in another team (with
// none, they end as someone who never had one). Their slates and projects in the team go to its owner, as when they leave
// by themselves (teams/hand-over-work.mjs), and a record of it is kept for 30 days (teams/removals.mjs). Two accounts go with their removal: a
// school-made student's (isStudentAccount), with their slates in the team, and one that this team's invitation or directory made, that nobody ever signed in
// to and that owns nothing (teams/unused-account.mjs: all three certain, any doubt keeps it). The dialog says which before
// anyone confirms: organizations.removalPreview answers from the same checks, the same slates and the same account rule as
// the removal below. The dialog sends back what it showed, and a removal that would now take more is refused before
// anything goes.

// out of the team already, by a run that stopped before the rest was done (teams-core.mjs leavingTeams): the next one does it
const LEAVING = (orgId) => ({ 'leavingTeams.orgId': orgId, 'classroom.student': { $ne: true } })
async function leavingPerson(memberId, orgId) {
  const found = await Meteor.users.findOneAsync({ _id: memberId, ...LEAVING(orgId) }, { fields: { _id: 1 } })
  return found ? { _id: memberId, orgId, isOrgOwner: false, isAdmin: false } : null
}

// The team the page shows is still theirs. A page shows the reason of 'remove-denied', one from before this too.
const shownTeam = (self, teamId) => namedTeam(self?.orgId, teamId, { refuse: (_code, message) => new Meteor.Error('remove-denied', message) })

// The team the caller may remove this member from; throws the refusal when they may not. shownTeamId: the
// team the page shows. It goes ahead only while that is still the caller's current team, and not when no team is named.
async function removalTeam(callerId, memberId, shownTeamId) {
  if (!callerId) throw new Meteor.Error('unavailable', 'Choose a member of your team.')
  const self = await teamPerson(callerId)
  shownTeam(self, shownTeamId)
  const caller = self && { ...self, canRemove: await AuthManager.userHasClaim(callerId, [CONSTANTS.claims.canRemoveUsers._id], undefined, { inTeam: self.orgId ?? null }) }
  // the member as this team sees them, whichever team is their current one
  const member = self?.orgId ? await teamPerson(memberId, self.orgId) || await leavingPerson(memberId, self.orgId) : null
  const refusal = removalRefusal(caller, member)
  if (refusal) throw new Meteor.Error('remove-denied', refusal)
  return caller.orgId
}

// a member's slates in this team
// (never a class slate they only hold for someone who left a school's roster: roster/held-slates.mjs)
const slatesOf = (memberId, orgId) => ({ userId: memberId, orgId, heldOwnerId: { $exists: false } })
// in the team, a membership it turned off included, or on their way out of it
const memberOf = (memberId, orgId) => ({ _id: memberId, $or: [{ orgId }, { 'teams.orgId': orgId }, LEAVING(orgId)] })
// the projects of the team that they own
const projectsOf = (memberId, orgId) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('projects')
  .find({ ownerId: memberId, orgId, parentId: null }, { projection: { name: 1 }, sort: { name: 1 } }).toArray()
/** Why the account goes with the removal, or null: it stays. 'student'; 'invitation' (sent, never accepted) or 'unused' (nobody ever used it). */
async function goesBecause(person, orgId) {
  if (!asMemberOf(person, orgId)) return null // out of the team already: the account stayed
  if (isStudentAccount(person)) return 'student'
  const madeBy = await unusedAccountOf(person, orgId)
  if (!madeBy) return null
  return madeBy === 'invitation' && person.teamEnrollmentSentAt ? 'invitation' : 'unused'
}
// what the account rule reads (services: never sent anywhere)
const ACCOUNT_FIELDS = { ...UNUSED_FIELDS, orgId: 1, isOrgOwner: 1, teams: 1, classroom: 1, emails: 1, isDisabled: 1, disabledBy: 1, teamEnrollmentSentAt: 1 }
// A school student is removed only by someone whose right reaches their slates: present staff on their roster
// (roster/staff-reach.mjs). Said before anyone confirms, and asked again by the removal, before it changes anything.
async function checkStudent(callerId, memberId) {
  if (await staffReach.slateRight(callerId, { _id: `member ${memberId}`, userId: memberId, projectId: null })) return
  throw new Meteor.Error('remove-denied', 'Only teachers and staff on this student\'s school roster can remove them. Nothing was changed.')
}
/** Who gets the slates and projects of someone whose account stays: the team's owner. */
async function takesOver(orgId) {
  const owner = await teamOwner(orgId, { _id: 1, profile: 1, emails: 1 })
  if (!owner) throw new Meteor.Error('remove-denied', 'This team has no owner, so nobody can take over their slates and projects. Nothing was changed.')
  return { id: owner._id, name: shownName(owner) || owner.emails?.[0]?.address || 'the team\'s owner' }
}
// what the dialog showed, sent back with the confirmation. slatesTo: the id of who it said gets their slates. (A server from
// before that field deleted them, and refuses a confirmation that has it: check() takes no field it doesn't know.)
const SHOWN = { slatesTo: Match.Maybe(String), teamId: Match.Maybe(String), slateCount: Match.Integer, account: Match.OneOf('kept', 'deleted'), projectCount: Match.Maybe(Match.Integer) }

/**
 * Out of the team, and the account stays: their work there goes to its owner while they are still in it, then their
 * membership ends, then once more what they made meanwhile. So at no moment does someone outside the team own any of what
 * moved, or hold a share in its projects; their name on its slates counts only with the membership (sharing/named-access.mjs).
 * A run that stopped anywhere is finished by the next one: the dialog's, or the server's own (finishLeaving below). by: who removed them.
 */
async function outOfTeam({ orgId, memberId, by }) {
  // as they are now: a removal that waited acts on nothing it read before
  const removed = await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: { profile: 1, ...ACCOUNT_FIELDS } })
  if (!removed) return
  const membership = membershipsOf(removed).find((one) => one.orgId === orgId)
  if (membership?.owner) throw new Meteor.Error('remove-denied', 'The owner stays with the team. Nothing was changed.')
  const to = await takesOver(orgId)
  // (the record of a stopped one is gone on with, unless they joined again after it)
  const record = await removals().begin({ orgId, from: memberId, to: to.id, by, since: membership?.joinedAt })
  if (!await inLogSince({ action: 'member.removed', orgId, personId: memberId, since: record.at })) {
    const count = await Slates.find(slatesOf(memberId, orgId)).countAsync()
    await audit.record({ action: 'member.removed', orgId, actor: { kind: 'person', userId: by }, target: { type: 'person', id: memberId, name: personLabel(removed) }, details: { count, to: to.name, mode: 'handed over' } })
  }
  const move = () => handOverWork({ orgId, from: memberId, to: to.id, note: (going) => removals().note(record._id, going) })
  await keepPublishedDecks(memberId)
  await move()
  // what they reach the team with ends before the membership, and once more after: roles, tokens made in it, names on its slates
  const endAccess = async () => {
    await endTeamRoles({ userId: memberId, orgId })
    await SlateApiTokens.rawCollection().updateMany({ userId: memberId, orgId, revokedAt: null }, { $set: { revokedAt: Date.now(), ...endedBecause(PUT_OUT) } })
    await namedAccess.membershipEnded(memberId, orgId, ENDED.removed)
  }
  await endAccess()
  if (membership) {
    // the team's single sign-on opens it no more: what they sign in with is their own again (teams/leave-traces.mjs).
    // First, so a removal that stops here is finished by the next one, and never leaves an account nobody can open
    await leftTeam(orgId, memberId)
    // (the current team moves to another of theirs)
    const { modifier, next } = leaveUpdate(removed, orgId)
    // in no team now, on Slatebox Cloud: an account a team's directory turned off (SCIM) is theirs again, as one that never
    // had a team. A self-hosted server is the company's: there it stays off, and the dialog says so
    if (!next && removed.disabledBy === DISABLED_BY_SCIM && isCloudEdition(Meteor.settings)) modifier.$unset = { ...modifier.$unset, ...enableModifier().$unset }
    await Meteor.users.rawCollection().updateOne({ _id: memberId }, { ...modifier, $push: { leavingTeams: { orgId, at: new Date() } } })
    await move()
    await endAccess()
  }
  // (only now are they out of the team: what they still have open of its projects asks again)
  await projectsCore.teamAskedAgain(orgId)
  membersChanged(orgId)
  // quiz scores that waited for them to accept their place of a moved team go, as the dialog said (removalPreview scores).
  // Before the removal counts as finished, so one that stops here is gone on with
  await movedResults.takenOut(memberId)
  await Meteor.users.rawCollection().updateOne({ _id: memberId }, { $pull: { leavingTeams: { orgId } } })
  await removals().finish(record._id)
}

/** Removals and leavings that a server stopped in, finished by themselves (teams/finish-leaving.mjs). */
export const finishLeaving = createFinishLeaving({
  users: Meteor.users.rawCollection(), removals, takeOut: outOfTeam, leave: (...args) => teamsCore.leave(...args),
  log: (line) => console.log(`[teams] ${line}`), // eslint-disable-line no-console
})
Meteor.startup(() => { singleton('teams.finishLeaving', FINISH_EVERY_MS, finishLeaving, { firstAfterMs: 60_000 }) })

Meteor.methods({
  // What removing this member does, before it is confirmed: { slateCount, slatesTo?: { id, name, you? } who gets their slates
  // and projects in the team (without it, a student's, they are deleted), account: 'kept' | 'deleted',
  // why?: of a deleted account (goesBecause), off?: a kept one that is turned off and stays so, projects?: the names of theirs in this team }. Only for someone who
  // may remove them, and never which or how many other teams they are in. scores?: how many quiz scores from another server still wait for them to accept, which are deleted.
  'organizations.removalPreview': async function removalPreview(memberId, teamId) {
    check(memberId, String)
    check(teamId, Match.Maybe(String))
    const orgId = await removalTeam(this.userId, memberId, teamId)
    const person = await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: ACCOUNT_FIELDS })
    if (!person) throw new Meteor.Error('remove-denied', 'Choose a member of your team.')
    await checkStudent(this.userId, memberId)
    const why = await goesBecause(person, orgId)
    const projects = (await projectsOf(memberId, orgId)).map((drive) => drive.name || 'Untitled project')
    const to = why ? null : await takesOver(orgId)
    const scores = await movedResults.waitingFor(memberId)
    return {
      slateCount: await Slates.find(slatesOf(memberId, orgId)).countAsync(),
      ...(to && { slatesTo: { ...to, ...(to.id === this.userId && { you: true }) } }),
      account: why ? 'deleted' : 'kept',
      ...(why && { why }),
      // turned off, on the company's own server: a removal turns nothing on there
      ...(!why && person.isDisabled === true && !isCloudEdition(Meteor.settings) && { off: true }),
      ...(projects.length && { projects }),
      ...(scores && { scores }),
    }
  },
  // Whether someone is (still) in the team, a membership it turned off included: what the Remove dialog asks when the
  // removal gave no answer or failed. Only for someone who may remove people from the team they are in now.
  'organizations.isMember': async function isMember(memberId, teamId) {
    check(memberId, String)
    check(teamId, Match.Maybe(String))
    const self = this.userId ? await teamPerson(this.userId) : null
    const orgId = shownTeam(self, teamId)
    if (!orgId || !await AuthManager.userHasClaim(this.userId, [CONSTANTS.claims.canRemoveUsers._id], undefined, { inTeam: orgId })) throw new Meteor.Error('remove-denied', 'You do not have permission to remove people.')
    return { inTeam: Boolean(await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: { _id: 1 } })) }
  },
  // shown: the team, and what the person confirming was told (SHOWN); with the team alone nothing else is compared.
  'organizations.removeMember': async function removeMember(memberId, shown) {
    check(memberId, String)
    check(shown, Match.Maybe(Match.OneOf({ teamId: String }, SHOWN)))
    // a long removal holds up nothing else this page asks, organizations.isMember first of all
    this.unblock?.()
    const orgId = await removalTeam(this.userId, memberId, shown?.teamId)
    await checkStudent(this.userId, memberId)
    const owned = await Slates.find(slatesOf(memberId, orgId), { fields: { _id: 1, shareId: 1, 'options.name': 1 } }).fetchAsync()
    const ids = owned.map(slate => slate._id)
    // in the team, a membership it turned off included
    const removed = await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: { profile: 1, createdAt: 1, ...ACCOUNT_FIELDS } })
    const why = await goesBecause(removed, orgId)
    const to = why ? null : await takesOver(orgId)
    // someone else would get them now than the dialog said
    const elsewhere = shown?.slatesTo && to && shown.slatesTo !== to.id
    // a page that still says the account is deleted (from before) goes ahead: what goes now is less (removalGrew)
    if (elsewhere || removalGrew(shown, { slateCount: ids.length, account: why ? 'deleted' : 'kept', projectCount: (await projectsOf(memberId, orgId)).length })) throw new Meteor.Error('removal-changed', 'What happens to their slates has changed. Nothing was removed. Check it again.')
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
      if (keepsAccount) {
        await outOfTeam({ orgId, memberId, by: this.userId })
        return ids.length
      }
      // an account that goes takes a student's certificates and badges, or the ones moved to it (learn/student-certificates.mjs)
      await eraseCertificatesWithAccount(removed)
      // The account goes. A student's slates in the team go with it: the activity log keeps each one (there is no restore).
      await audit.record({ action: 'member.removed', orgId, target: { type: 'person', id: memberId, name: personLabel(removed) }, details: { count: ids.length } })
      for (const slate of owned) {
        await audit.record({ action: 'slate.deleted', orgId, target: { type: 'slate', id: slate.shareId || slate._id, name: slate.options?.name || 'Untitled slate' }, slateId: slate.shareId || slate._id, details: { reason: 'member removed' } })
      }
      // their own integrations and sign-ins (revoked at each vendor first), never a teammate's
      await removeIntegrationsOfAccount(memberId)
      await releaseUploadsOfSlates({ _id: { $in: ids } })
      await removeSuggestionsOfSlates({ _id: { $in: ids } })
      // each recorded as deleted for good first (a page of theirs still open never makes one again), then its sharing,
      // comments, chat and everything else held by its id (deleted-slates/core.mjs removeForGood)
      await deleteSlatesForGood({ _id: { $in: ids } })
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
      if (!deleted && why !== 'student' && await Meteor.users.findOneAsync(memberId, { fields: { _id: 1 } })) {
        await outOfTeam({ orgId, memberId, by: this.userId })
        return ids.length
      }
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
