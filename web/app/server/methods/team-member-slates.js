/* eslint-disable no-underscore-dangle */
import { Meteor } from 'meteor/meteor'
import { check } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import AuthManager from '../../imports/api/common/AuthManager'
import CONSTANTS from '../../imports/api/common/constants'
import { Slates, SlateAccess, SlateSnapshots, Comments, Messages, Permissions } from '../../imports/api/common/models'
import { membersChanged } from './business'
import { removalRefusal } from '../team-guard.mjs'
import { teamPerson } from '../common/team-person'
import { removePersonalData } from '../profile/meteor'
import { audit } from '../audit/recorder.mjs'
import { personLabel } from '../audit/meteor'
import { removeIntegrationsOfAccount } from '../integrations/meteor'
import { removeAccountRows } from './account-rows'
import { releaseUploadsOfSlates, removeUploadsOfAccount } from '../upload-removal'
import { removeSuggestionsOfSlates } from '../agents/suggestions-removal'
import { projectsCore } from '../projects/meteor'
import { purgeTrashOf } from '../trash/meteor'
import { SlateApiTokens } from '../../imports/api/common/models'
import { keepsAccountWithout, leaveUpdate } from '../teams/memberships.mjs'

// A team member with canRemoveUsers removes another member: the slates that member owns in the
// team, then the account, in one call. Never the owner, never yourself, and an admin only by an
// admin (server/team-guard.mjs). The browser has no remove rule for accounts. A member who is in
// other teams too (server/teams) keeps their account: only this team's membership, roles and their
// slates in it go. The dialog says which before anyone confirms: organizations.removalPreview answers
// from the same check, the same slates and the same account rule as the removal below.

// The team the caller may remove this member from; throws the refusal when they may not.
async function removalTeam(callerId, memberId) {
  if (!callerId) throw new Meteor.Error('unavailable', 'Choose a member of your team.')
  const self = await teamPerson(callerId)
  const caller = self && { ...self, canRemove: await AuthManager.userHasClaim(callerId, [CONSTANTS.claims.canRemoveUsers._id]) }
  // the member as this team sees them, whichever team is their current one
  const member = self?.orgId ? await teamPerson(memberId, self.orgId) : null
  const refusal = removalRefusal(caller, member)
  if (refusal) throw new Meteor.Error('remove-denied', refusal)
  return caller.orgId
}

// the slates that go with a member: the ones they own in this team
const slatesOf = (memberId, orgId) => ({ userId: memberId, orgId })
// in the team, a membership it turned off included
const memberOf = (memberId, orgId) => ({ _id: memberId, $or: [{ orgId }, { 'teams.orgId': orgId }] })

Meteor.methods({
  // What removing this member takes with them, before it is confirmed: { slateCount, account: 'kept' |
  // 'deleted' }. Only for someone who may remove them, and never which or how many other teams they are in.
  'organizations.removalPreview': async function removalPreview(memberId) {
    check(memberId, String)
    const orgId = await removalTeam(this.userId, memberId)
    const person = await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: { orgId: 1, isOrgOwner: 1, teams: 1 } })
    if (!person) throw new Meteor.Error('remove-denied', 'Choose a member of your team.')
    return {
      slateCount: await Slates.find(slatesOf(memberId, orgId)).countAsync(),
      account: keepsAccountWithout(person, orgId) ? 'kept' : 'deleted',
    }
  },
  'organizations.removeMember': async function removeMember(memberId) {
    check(memberId, String)
    const orgId = await removalTeam(this.userId, memberId)
    const owned = await Slates.find(slatesOf(memberId, orgId), { fields: { _id: 1, shareId: 1, 'options.name': 1 } }).fetchAsync()
    const ids = owned.map(slate => slate._id)
    // The activity log keeps who was removed and each slate that went with them (there is no restore).
    // in the team, a membership it turned off included; in another team too, the account stays
    const removed = await Meteor.users.findOneAsync(memberOf(memberId, orgId), { fields: { profile: 1, emails: 1, createdAt: 1, orgId: 1, isOrgOwner: 1, teams: 1 } })
    const keepsAccount = keepsAccountWithout(removed, orgId)
    await audit.record({ action: 'member.removed', orgId, target: { type: 'person', id: memberId, name: personLabel(removed) }, details: { count: ids.length } })
    for (const slate of owned) {
      await audit.record({ action: 'slate.deleted', orgId, target: { type: 'slate', id: slate.shareId || slate._id, name: slate.options?.name || 'Untitled slate' }, slateId: slate.shareId || slate._id, details: { reason: 'member removed' } })
    }
    // the member's own integrations and sign-ins (revoked at each vendor first), never a teammate's
    if (!keepsAccount) await removeIntegrationsOfAccount(memberId)
    await SlateAccess.removeAsync({ slateId: { $in: ids } })
    await Comments.removeAsync({ slateId: { $in: ids } })
    await Messages.removeAsync({ slateId: { $in: ids } })
    await releaseUploadsOfSlates({ _id: { $in: ids } })
    await removeSuggestionsOfSlates({ _id: { $in: ids } })
    await Slates.removeAsync({ _id: { $in: ids } })
    if (keepsAccount) {
      await SlateSnapshots.removeAsync({ userId: memberId, slateId: { $in: ids } })
      await Permissions.removeAsync({ userId: memberId, orgId })
      // tokens made in this team act for it no more; the current team moves to another of theirs
      await SlateApiTokens.rawCollection().updateMany({ userId: memberId, orgId, revokedAt: null }, { $set: { revokedAt: Date.now() } })
      // the team's drives they own go by the drive rule, their grants on its drives end (a drive's
      // owner keeps its teammates' slates open whatever their team)
      await projectsCore.personLeftTeam(memberId, orgId)
      const leave = leaveUpdate(removed, orgId)
      await Meteor.users.rawCollection().updateOne({ _id: memberId }, leave.modifier)
      membersChanged(orgId)
      return ids.length
    }
    await SlateSnapshots.removeAsync({ userId: memberId })
    // Their projects go by the project rule (others' slates in them go back to their owners), their
    // shares in other projects end, and what ran on their behalf there is told (recipes stop).
    await projectsCore.personGone(memberId)
    // what they left in the trash goes for good now, not in 30 days (server/trash)
    await purgeTrashOf(memberId)
    await Permissions.removeAsync({ userId: memberId, orgId })
    // About you: every fact they kept and their personalization switches
    await removePersonalData(memberId)
    // their tokens, presentations, AI keys and choices and passkeys, as users.delete does
    await removeAccountRows(memberId)
    // in this team only (a member in other teams too kept their account above)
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
