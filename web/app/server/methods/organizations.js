/* eslint-disable no-plusplus */
/* eslint-disable no-nested-ternary */
/* eslint-disable no-underscore-dangle */
// methods.js
import { Random } from 'meteor/random'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { check, Match } from 'meteor/check'
import { getSharerName } from './users'
import { guestSharerName } from '../common/sharer-name.mjs'
import { presenceSecret } from '../common/presence-secret.mjs'
import { guestIdOf } from '../common/guest-id.mjs'
import { recordGuestAdmission } from './guest-admission.mjs'
import { refundBalance } from './wallet'
import { removeAccountAfterRefund } from '../wallet-stripe.mjs'
import { endProForRemoval, PRO_END_FAILED } from './pro'
import { endBusinessForRemoval, BUSINESS_END_FAILED } from './business'
import CONSTANTS from '../../imports/api/common/constants'
import {
  GuestViews,
  Organizations,
  Permissions,
  Slates,
  ArchivedSlates,
  Messages,
  Wallets,
  SlateSnapshots,
  SlateApiTokens,
} from '../../imports/api/common/models'
import AuthManager from '../../imports/api/common/AuthManager'
import { removePersonalData } from '../profile/meteor'
import { audit } from '../audit/recorder.mjs'
import { removeIntegrationsOfAccount } from '../integrations/meteor'
import { removeAccountRows } from './account-rows'
import { forgetGrowthOf } from '../growth/meteor'
import { releaseUploadsOfSlates, removeUploadsOfAccount } from '../upload-removal'
import { removeSuggestionsOfSlates } from '../agents/suggestions-removal'
import { removalHooks } from '../removal-hooks.mjs'
import { projectsCore } from '../projects/meteor'
import { endTeamRoles } from '../teams/end-roles-meteor'
import { canReadSlate } from '../common/slate-access'
import { ownsTeam } from '../common/team-person'
import { purgeTrashOf } from '../trash/meteor'
import { keepPublishedDecks } from './published-deck-meteor'
import { deleteSlatesForGood } from '../deleted-slates/meteor'
import { markTouchedBy } from '../roster/student-marks-meteor'
import { MAX_TEAMS, TEAM_LIMIT_MESSAGE, activeMemberships, joinUpdate, leaveUpdate, ownerSelector, withMembers } from '../teams/memberships.mjs'
import { multiTeam } from '../teams/store'
import { classroomRefusal, isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { releaseHeldSlates } from '../roster/held-slates-meteor.js'
import { shownName } from '../../imports/api/common/person-name.mjs'

const method = {}

/**
 * Make a team: the person becomes its owner and admin, and it becomes their current team. Their
 * first team takes their slates and projects in; a further team (where people may be in more than
 * one, server/teams) starts empty, and what they made in their other teams stays there. Used by
 * organizations.create and by a self-hosted server's setup link.
 */
export async function createTeamFor(user, teamName) {
  const name = String(teamName || '').trim().slice(0, 120)
  if (!name) throw new Meteor.Error('team-name', 'Give the team a name.')
  const person = await Meteor.users.rawCollection().findOne({ _id: user._id }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1, classroom: 1 } })
  if (!person) throw new Meteor.Error('team-denied', 'Save your account before making a team.')
  // a student account (Slatebox Classes) makes no teams
  const classroom = classroomRefusal(person, 'makeTeam')
  if (classroom) throw new Meteor.Error('classroom-blocked', classroom)
  const first = activeMemberships(person).length === 0
  if (!first && !multiTeam()) return person.orgId
  if (activeMemberships(person).length >= MAX_TEAMS) throw new Meteor.Error('team-limit', TEAM_LIMIT_MESSAGE)
  const orgId = Random.id()
  await Organizations.insertAsync({
    _id: orgId,
    name,
    createdByUserId: user._id,
    createdOn: new Date().valueOf(),
  })
  // The creator is the owner and admin, and the new team is their current one.
  const join = joinUpdate(person, { orgId, owner: true, via: 'created', current: true })
  if (!join || !(await Meteor.users.rawCollection().updateOne(join.selector, join.modifier)).matchedCount) {
    await Organizations.removeAsync({ _id: orgId })
    throw new Meteor.Error('team-busy', 'Your teams changed meanwhile. Try again.')
  }
  if (first) {
    await Slates.updateAsync({ userId: user._id }, { $set: { orgId } }, { multi: true })
    // and their projects, the team's now too (server/projects)
    await projectsCore.ownerJoinedTeam(user._id, orgId)
  } else {
    // tokens made before act for the team they were made in, never the new one (server/teams)
    await SlateApiTokens.rawCollection().updateMany({ userId: user._id, $or: [{ orgId: { $exists: false } }, { orgId: null }] }, { $set: { orgId: person.orgId } })
  }
  await Permissions.insertAsync({ userId: user._id, orgId, claimId: CONSTANTS.claims.admin._id })
  await audit.record({ action: 'team.created', orgId, actor: { kind: 'person', userId: user._id }, target: { type: 'team', id: orgId, name } })
  return orgId
}

// A registered person without a team makes one, and becomes its owner and admin; where people may
// be in more than one team (server/teams), a person in a team may make another. The owner is always
// the caller, never a person the request names.
method[CONSTANTS.methods.organizations.create] = async function createOrganization(opts) {
  check(opts, Match.ObjectIncluding({ name: String }))
  const user = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: { isAnonymous: 1, orgId: 1 } })
  if (!user || user.isAnonymous) throw new Meteor.Error('team-denied', 'Save your account before making a team.')
  if (user.orgId && !multiTeam()) return user.orgId
  return createTeamFor(user, opts.name)
}

// A subscription still billing: the statuses endProForRemoval and endBusinessForRemoval skip.
const ENDED = ['canceled', 'incomplete_expired']
const hasBalance = async (walletId) => ((await Wallets.findOneAsync({ _id: walletId }, { fields: { balanceMicros: 1 } }))?.balanceMicros || 0) > 0

async function cancellationImplications(user) {
  // the team's other members, whichever team is each one's current one (server/teams)
  const otherUsers = await Meteor.users.find(withMembers(user.orgId, { _id: { $ne: user._id } }), { fields: { _id: 1 } }).fetchAsync()
  const otherSlates = await Slates.find({ userId: { $in: otherUsers.map((u) => u._id) } }).countAsync()
  // organizations.delete removes the owner's slates in the team (userId + orgId); any others are
  // counted apart, so Team settings can say they are not kept
  const mySlates = await Slates.find({ userId: user._id, orgId: user.orgId }).countAsync()
  const myOtherSlates = await Slates.find({ userId: user._id, orgId: { $ne: user.orgId } }).countAsync()
  const orgOwner = await Meteor.users.findOneAsync(ownerSelector(user.orgId), { fields: { profile: 1, emails: 1 } })
  // What deleting the team would end first, for its owner only: the same checks the delete runs
  // (refundBalance, endBusinessForRemoval, endProForRemoval), so the dialog names only what applies.
  let ends = null
  if (await ownsTeam(user._id, user.orgId)) {
    const org = await Organizations.findOneAsync({ _id: user.orgId }, { fields: { business: 1 } })
    const business = org?.business
    ends = {
      balance: (await hasBalance(`org:${user.orgId}`)) || (await hasBalance(`user:${user._id}`)),
      business: business?.source === 'stripe' && Boolean(business.subscriptionId) && !ENDED.includes(business.stripeStatus),
      pro: Boolean(user.pro?.subscriptionId) && !ENDED.includes(user.pro.status),
    }
  }
  // an owner in other teams too deletes only this team (deleteTeamOnly); their account stays
  const person = await Meteor.users.rawCollection().findOne({ _id: user._id }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
  const otherTeams = activeMemberships(person).filter((m) => m.orgId !== user.orgId).length
  return {
    otherUsers: otherUsers.length,
    otherTeams,
    otherSlates,
    mySlates,
    myOtherSlates,
    ends,
    orgOwner: orgOwner ? {
      name: shownName(orgOwner),
      email: orgOwner.emails?.[0]?.address,
      id: orgOwner._id,
    } : null,
  }
}

method[CONSTANTS.methods.organizations.getCancellationImplications] = async function getCancellationImplications() {
  const user = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: { orgId: 1, isOrgOwner: 1, pro: 1 } })
  if (!user?.orgId) return null
  return cancellationImplications(user)
}

method[CONSTANTS.methods.organizations.get] = async () => {
  const user = await Meteor.userAsync()
  if (user?.orgId) {
    return Organizations.findOneAsync({ _id: user.orgId })
  }
  return null
}

method[CONSTANTS.methods.organizations.delete] = async function deleteOrganization() {
  const user = await Meteor.userAsync()
  if (user?.orgId && (await ownsTeam(user._id, user.orgId))) {
    const implications = await cancellationImplications(user)
    if (implications.otherUsers === 0 && implications.otherSlates === 0 && await inOtherTeams(user)) {
      return deleteTeamOnly(user)
    }
    if (implications.otherUsers === 0 && implications.otherSlates === 0) {
      // Team and personal balances go back to the card first, then the owner's Slatebox Pro
      // ends; if either fails, nothing is removed (a failed refund leaves Pro on).
      await removeAccountAfterRefund({
        refund: async () => { await refundBalance('org:' + user.orgId); await refundBalance('user:' + user._id) },
        endPro: async () => {
          await endBusinessForRemoval(user.orgId).catch(() => { throw new Meteor.Error('business-end-failed', BUSINESS_END_FAILED) })
          return endProForRemoval(user).catch(() => { throw new Meteor.Error('pro-end-failed', PRO_END_FAILED) })
        },
        remove: async () => true,
      }).catch(error => { throw error instanceof Meteor.Error ? error : new Meteor.Error('refund-failed', error.message) })
      // a student's account: what they touched of others' says so first, with no name (roster/student-marks.mjs)
      if (isStudentAccount(user)) await markTouchedBy(user._id)
      // the class slates it only holds for someone who left a school's roster are not its own: never deleted with it
      await releaseHeldSlates(user._id)
      // The team's log keeps its end, and each slate that went with it, until its entries expire.
      const team = await Organizations.findOneAsync({ _id: user.orgId }, { fields: { name: 1 } })
      const going = await Slates.find({ userId: user._id, orgId: user.orgId }, { fields: { _id: 1, shareId: 1, 'options.name': 1 } }).fetchAsync()
      for (const slate of going) {
        await audit.record({ action: 'slate.deleted', orgId: user.orgId, target: { type: 'slate', id: slate.shareId || slate._id, name: slate.options?.name || 'Untitled slate' }, slateId: slate.shareId || slate._id, details: { reason: 'team deleted' } })
      }
      await audit.record({ action: 'team.deleted', orgId: user.orgId, target: { type: 'team', id: user.orgId, name: team?.name } })
      // their integrations and sign-ins (revoked at each vendor first), before their slates go
      await removeIntegrationsOfAccount(user._id)

      // Every slate of theirs: the team's and any outside it (Team settings lists both as removed),
      // with its sharing and comments
      await releaseUploadsOfSlates({ userId: user._id })
      // every agent's suggestions on them, the owner's own included
      await removeSuggestionsOfSlates({ userId: user._id })
      // each recorded as deleted for good first (a page still open never makes one again), then everything held by its
      // id (deleted-slates/core.mjs removeForGood)
      await deleteSlatesForGood({ userId: user._id })
      await SlateSnapshots.removeAsync({ userId: user._id })
      // The owner's projects go by the project rule: what is left of theirs is deleted, everyone
      // else's slates go back to them; their shares in other projects end.
      await projectsCore.personGone(user._id)
      // what they left in the trash goes for good now, not in 30 days (server/trash)
      await purgeTrashOf(user._id)

      await GuestViews.removeAsync({ slateOrgId: user.orgId })

      await Organizations.removeAsync({ _id: user.orgId })
      // what enterprise code keeps of the team (training evidence reports and their recurring sends)
      await removalHooks.teamRemoved(user.orgId)

      await Messages.removeAsync({ userId: user._id })

      // About you: every fact they kept and their personalization switches
      await removePersonalData(user._id)
      // their tokens, presentations, AI keys and choices and passkeys, as users.delete does
      await removeAccountRows(user._id)
      // what the growth funnel and the tips kept for the account, while it can still be read
      await forgetGrowthOf(user._id)

      // As users.delete does: Meteor Accounts closes every connection watching a removed login
      // token, so the result never reached Team settings. Release only this connection's
      // observer so it receives the result, then sign it out.
      const { connection } = this
      const token = connection && Accounts._getLoginToken(connection.id)
      if (token) Accounts._setLoginToken(user._id, connection, null)
      try {
        await Meteor.users.removeAsync({ _id: user._id })
      } catch (error) {
        if (token) Accounts._setLoginToken(user._id, connection, token)
        throw error
      }
      if (connection) await this.setUserId(null)
      // their uploaded files, in the background (upload-removal.js)
      await removeUploadsOfAccount(user)

      return {
        success: true,
        reason: `Your team, slates, and account have all been completely removed. Thanks for trying Slatebox!`,
      }
    }
    return {
      success: false,
      reason: `You still have ${implications.otherUsers} team members and ${implications.otherSlates} slates for those team members that need to be removed prior to deleting your team account.`,
    }
  }
  return {
    success: false,
    reason: `Only team owners are allowed to remove teams`,
  }
}

// Whether the owner is in other teams too (server/teams): deleting this team then ends only this team.
async function inOtherTeams(user) {
  const person = await Meteor.users.rawCollection().findOne({ _id: user._id }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
  return activeMemberships(person).some((m) => m.orgId !== user.orgId)
}

// The owner of this team who is in other teams too deletes it: the team, its balance (refunded) and
// Slatebox Business, and the slates they own in it, end; their account, Slatebox Pro, other teams,
// personal slates and everything about them stay. Their current team moves to another of theirs.
async function deleteTeamOnly(user) {
  const orgId = user.orgId
  await removeAccountAfterRefund({
    refund: async () => { await refundBalance('org:' + orgId) },
    endPro: async () => endBusinessForRemoval(orgId).catch(() => { throw new Meteor.Error('business-end-failed', BUSINESS_END_FAILED) }),
    remove: async () => true,
  }).catch(error => { throw error instanceof Meteor.Error ? error : new Meteor.Error('refund-failed', error.message) })
  const team = await Organizations.findOneAsync({ _id: orgId }, { fields: { name: 1 } })
  const going = await Slates.find({ userId: user._id, orgId }, { fields: { _id: 1, shareId: 1, 'options.name': 1 } }).fetchAsync()
  for (const slate of going) {
    await audit.record({ action: 'slate.deleted', orgId, target: { type: 'slate', id: slate.shareId || slate._id, name: slate.options?.name || 'Untitled slate' }, slateId: slate.shareId || slate._id, details: { reason: 'team deleted' } })
  }
  await audit.record({ action: 'team.deleted', orgId, target: { type: 'team', id: orgId, name: team?.name } })
  const ids = going.map((slate) => slate._id)
  // a student's account: what they touched of others' says so first, with no name (roster/student-marks.mjs)
  if (isStudentAccount(user)) await markTouchedBy(user._id)
  await keepPublishedDecks(user._id)
  await releaseUploadsOfSlates({ _id: { $in: ids } })
  await removeSuggestionsOfSlates({ _id: { $in: ids } })
  // recorded first, then everything held by each slate's id (deleted-slates/core.mjs removeForGood)
  await deleteSlatesForGood({ _id: { $in: ids } })
  await GuestViews.removeAsync({ slateOrgId: orgId })
  // the team's drives they own go by the drive rule; their grants on its drives end
  await projectsCore.personLeftTeam(user._id, orgId)
  await endTeamRoles({ userId: user._id, orgId })
  // tokens made in the team act for it no more
  await SlateApiTokens.rawCollection().updateMany({ userId: user._id, orgId, revokedAt: null }, { $set: { revokedAt: Date.now() } })
  const person = await Meteor.users.rawCollection().findOne({ _id: user._id }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
  const leave = leaveUpdate(person, orgId)
  await Meteor.users.rawCollection().updateOne({ _id: user._id }, leave.modifier)
  await Organizations.removeAsync({ _id: orgId })
  await removalHooks.teamRemoved(orgId)
  return { success: true, reason: `The team and your slates in it are removed. Your account and your other teams stay.`, teamOnly: true }
}

async function guestOwnerName(slate) {
  const owner = typeof slate.userId === 'string' && await Meteor.users.findOneAsync({ _id: slate.userId }, { fields: { isAnonymous: 1 } })
  return guestSharerName({ owner, shareId: slate.shareId, secret: presenceSecret(Meteor.settings) })
}

async function admitSlateGuest(slateId, viewer, visitor, headers = null) {
  if (
    typeof slateId !== 'string' ||
    !slateId ||
    typeof visitor !== 'string' ||
    !visitor ||
    visitor.length > 128
  )
    return { allow: false }
  const slate = await Slates.findOneAsync(
    { _id: slateId },
    {
      fields: {
        userId: 1,
        orgId: 1,
        shareId: 1,
        'options.name': 1,
        'options.isUnlisted': 1,
        'options.isPublic': 1,
        projectId: 1,
      },
    }
  )
  if (!slate) return { allow: false }
  // Someone with no account, on a slate that is not public or unlisted: only one its project opens to anyone
  // with the link (Living architecture of a public repository, read-only).
  if (!viewer && !slate.options.isUnlisted && !slate.options.isPublic &&
    !(slate.projectId && await canReadSlate(null, slate, { architectureLink: true })))
    return { allow: false }
  // An unlisted slate whose link has a password or an end date admits only whoever it is open to
  // (server/link-protection): nobody at its gate learns whose slate it is.
  if (slate.options.isUnlisted && !slate.options.isPublic && !await canReadSlate(viewer?._id || null, slate))
    return { allow: false }
  // Anyone with the link is admitted, however many people visit. The receipt is the
  // 24-hour access record other code checks.
  // the sharer's own name for the people who open it, never their email's local part (getSharerName); a guest sharer's
  // name on this slate, the one their peers see there (sharer-name.mjs)
  const slateOwner = await getSharerName(slate.userId) || await guestOwnerName(slate)
  // headers: the connection's user agent marks a crawler or our own probe on the receipt (guest-admission.mjs)
  await recordGuestAdmission({ views: GuestViews.rawCollection() }, slate, viewer, visitor, Date.now(), headers)
  // A guest on a team's slate, once an hour per guest: someone outside the team (or no account).
  if (slate.orgId && slate.shareId && viewer?.orgId !== slate.orgId) {
    const actor = viewer?._id && !viewer.isAnonymous ? { kind: 'person', userId: viewer._id } : { kind: 'guest', ...(viewer?._id && { userId: viewer._id }), ...(/^[A-Za-z0-9_-]{1,128}$/.test(visitor) && { visitor }) }
    audit.record({ action: 'sharing.guestAdmitted', actor, orgId: slate.orgId, target: { type: 'slate', id: slate.shareId, name: slate.options?.name }, slateId: slate.shareId }, { coalesce: true })
  }
  return { allow: true, slateOwnerUserName: slateOwner }
}

method[CONSTANTS.methods.organizations.trackGuest] = async function trackGuest(
  asked
) {
  const connection = this.connection
  if (connection) connection.slateboxGuestAdmission = null
  const viewer = await Meteor.userAsync()
  // the guest by their id, which counts only with its secret (common/guest-id.mjs)
  const opts = { slateId: asked?.slateId, guestCollaboratorId: guestIdOf(asked?.guestCollaboratorId, asked?.guestSecret) }
  const result = await admitSlateGuest(
    opts.slateId,
    viewer,
    opts.guestCollaboratorId,
    connection?.httpHeaders ?? null
  )
  if (!viewer && connection && result.allow) {
    connection.slateboxGuestAdmission = {
      slateId: opts.slateId,
      visitor: opts.guestCollaboratorId,
    }
  }
  return result
}

Meteor.methods(method)
