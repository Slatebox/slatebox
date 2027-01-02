/* eslint-disable no-plusplus */
/* eslint-disable no-nested-ternary */
/* eslint-disable no-underscore-dangle */
// methods.js
import { Random } from 'meteor/random'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { MongoInternals } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { getSharerName } from './users'
import { guestSharerName } from '../common/sharer-name.mjs'
import { presenceSecret } from '../common/presence-secret.mjs'
import { guestIdOf } from '../common/guest-id.mjs'
import { recordGuestAdmission } from './guest-admission.mjs'
import { closeTeamBalance, refundBalance, reopenTeamBalance } from './wallet'
import { removeAccountAfterRefund } from '../wallet-stripe.mjs'
import { endBusinessForRemoval, endBusinessPaidLate, noteTeamDeleted, BUSINESS_END_FAILED } from './business'
import CONSTANTS from '../../imports/api/common/constants'
import {
  GuestViews,
  Organizations,
  Permissions,
  Slates,
  ArchivedSlates,
  Wallets,
  SlateApiTokens,
} from '../../imports/api/common/models'
import AuthManager from '../../imports/api/common/AuthManager'
import { audit } from '../audit/recorder.mjs'
import { releaseUploadsOfSlates } from '../upload-removal'
import { removeSuggestionsOfSlates } from '../agents/suggestions-removal'
import { removalHooks } from '../removal-hooks.mjs'
import { projectsCore } from '../projects/meteor'
import { endTeamRoles } from '../teams/end-roles-meteor'
import { canReadSlate } from '../common/slate-access'
import { ownsTeam } from '../common/team-person'
import { releaseHeldSlates } from '../roster/held-slates-meteor.js'
import { keepPublishedDecks } from './published-deck-meteor'
import { deleteSlatesForGood } from '../deleted-slates/meteor'
import { markTouchedBy } from '../roster/student-marks-meteor'
import { MAX_TEAMS, TEAM_LIMIT_MESSAGE, activeMemberships, joinUpdate, leaveUpdate, ownerSelector, withMembers } from '../teams/memberships.mjs'
import { leftTeam, membershipTurnedOn, multiTeam } from '../teams/store'
import { MEMBER_ROW_FIELDS, inTeam, memberRow } from '../teams/invited-rows.mjs'
import { teamCounts } from '../../imports/ui/components/teams/team-roles.mjs'
import { teamFieldsFor } from '../teams/shown-team.mjs'
import { singleton } from '../singleton'
import { isBeingDeleted, isDeletionUnfinished, takeDeletion, whileDeleting } from '../teams/deleting-mark.mjs'
import { GONE_TEAMS_EVERY_MS, createLeaveGoneTeams, putOutOfTeam } from '../teams/gone-teams.mjs'
import { classroomRefusal, isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { signInAfterWords } from '../../imports/api/common/sign-in-after.mjs'
import { PUT_OUT, endedBecause } from '../connections/why.mjs'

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
  await membershipTurnedOn(user._id)
  if (first) {
    await Slates.updateAsync({ userId: user._id }, { $set: { orgId } }, { multi: true })
    // and their projects, the team's now too (server/projects)
    await projectsCore.ownerJoinedTeam(user._id, orgId)
  }
  // tokens that say no team act for the first one, like the slates; with a team already they were made in that one, and
  // never act for the new one (server/teams)
  await SlateApiTokens.rawCollection().updateMany({ userId: user._id, $or: [{ orgId: { $exists: false } }, { orgId: null }] }, { $set: { orgId: first ? orgId : person.orgId } })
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

const SsoConnectionsRaw = () => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('ssoConnections')

async function signInAfterTeam(userId, orgId) {
  const { waysAfterTeam } = await import('../sso')
  const { verificationMailAvailable } = await import('../instance/meteor')
  return waysAfterTeam(userId, orgId, { mail: verificationMailAvailable() })
}

async function cancellationImplications(user) {
  // the team's other members, whichever team is each one's current one (server/teams)
  const otherUsers = await Meteor.users.find(withMembers(user.orgId, { _id: { $ne: user._id } }), { fields: { _id: 1 } }).fetchAsync()
  // how many people Team settings says there are: the team page's own number, so nobody who is invited and never got in
  const everyone = await Meteor.users.find(inTeam(user.orgId), { fields: MEMBER_ROW_FIELDS }).fetchAsync()
  const otherSlates = await Slates.find({ userId: { $in: otherUsers.map((u) => u._id) } }).countAsync()
  // organizations.delete removes the owner's slates in the team (userId + orgId); any others are
  // counted apart, so Team settings can say they are not kept
  const mySlates = await Slates.find({ userId: user._id, orgId: user.orgId }).countAsync()
  const myOtherSlates = await Slates.find({ userId: user._id, orgId: { $ne: user.orgId } }).countAsync()
  const orgOwner = await Meteor.users.findOneAsync(ownerSelector(user.orgId), { fields: { profile: 1, emails: 1 } })
  // What deleting the team would end first, for its owner only: the same checks the delete runs (refundBalance of the
  // team's balance, endBusinessForRemoval), so the dialog names only what applies. Their own balance and Pro stay.
  let ends = null
  // an earlier deletion of it: 'running' on a server now, or 'unfinished' (deleting-mark.mjs)
  let deletion = null
  if (await ownsTeam(user._id, user.orgId)) {
    const org = await Organizations.findOneAsync({ _id: user.orgId }, { fields: { business: 1, deletingAt: 1, deletionBegunAt: 1 } })
    if (isBeingDeleted(org)) deletion = 'running'
    else if (isDeletionUnfinished(org)) deletion = 'unfinished'
    const business = org?.business
    ends = {
      balance: await hasBalance(`org:${user.orgId}`),
      business: business?.source === 'stripe' && Boolean(business.subscriptionId) && !ENDED.includes(business.stripeStatus) && !business.endedForRemovalAt,
    }
  }
  // an owner in other teams too deletes only this team (deleteTeamOnly); their account stays
  const person = await Meteor.users.rawCollection().findOne({ _id: user._id }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1, 'services.sso.connectionId': 1 } })
  const otherTeams = activeMemberships(person).filter((m) => m.orgId !== user.orgId).length
  // they sign in with the team's own single sign-on: it ends with the team, and the window says how they sign in then
  const linked = person?.services?.sso?.connectionId
  const signOn = typeof linked === 'string' && Boolean(await MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('ssoConnections').findOne({ _id: linked, orgId: user.orgId }, { projection: { _id: 1 } }))
  // only the ways that work for them on this server afterwards (sso/index.js waysAfterTeam)
  const signInAfter = signOn ? await signInAfterTeam(user._id, user.orgId) : null
  return {
    otherUsers: otherUsers.length,
    inTeam: teamCounts(everyone.map((person) => ({ emails: person.emails, ...memberRow(person, user.orgId) }))).inTeam,
    // the classes they typed in this team that are still open: their students are members until the class ends
    openClasses: await MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('rosterClasses').countDocuments({ orgId: user.orgId, teacherUserId: user._id, source: 'manual', archivedAt: null }),
    otherTeams,
    signOn,
    signInAfter,
    otherSlates,
    mySlates,
    myOtherSlates,
    ends,
    deletion,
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
  const fields = teamFieldsFor(user, user?.orgId)
  return fields ? Organizations.findOneAsync({ _id: user.orgId, hidden: { $ne: true } }, { fields }) : null
}

// who is in the way of a deletion: people still in the team, and their slates
const stillInIt = ({ otherUsers, otherSlates }) => (otherUsers === 0 && otherSlates === 0 ? null : {
  success: false,
  reason: `You still have ${otherUsers} team members and ${otherSlates} slates for those team members that need to be removed prior to deleting your team account.`,
})

// named: the team to delete. Only that one, and only while it is their current team, so what somebody asks for never
// lands on another team of theirs. follow: how it ended is for a load to find out (delete-team.mjs).
async function deleteOwnTeam(invocation, named) {
  const user = await Meteor.userAsync()
  if (user && user.orgId !== named) {
    const theirs = activeMemberships(user).some((m) => m.orgId === named)
    return { success: false, reason: 'This is not the team you are in now, so nothing was deleted. Load the page again.', ...(!theirs && { follow: true }) }
  }
  if (user?.orgId && (await ownsTeam(user._id, user.orgId))) {
    const implications = await cancellationImplications(user)
    // Deleting a team never deletes its owner's account (2026-12-24), in other teams or not, also when an older open page
    // said it would: the team, its balance (refunded), Business and the owner's slates in it end (deleteTeamOnly). The
    // account goes only by its own Delete account in Profile (users.delete), which works once they are in no team.
    const inTheWay = stillInIt(implications)
    if (!inTheWay) {
      // one at a time: a second press while a server is at it changes nothing and follows the first. (A team whose row is
      // gone while they still own it was left by an older version: that is finished here.)
      const taken = await takeDeletion(Organizations.rawCollection(), user.orgId)
      if (!taken && ((await Organizations.findOneAsync({ _id: user.orgId }, { fields: { _id: 1 } })) || !(await ownsTeam(user._id, user.orgId)))) {
        return { success: false, follow: true, reason: 'This team is already being deleted.' }
      }
      return whileDeleting(Organizations.rawCollection(), user.orgId, taken, async () => (
        // asked again now that nobody can join any more (deleting-mark.mjs whileItStands): somebody may have, just before
        stillInIt(await cancellationImplications(user)) || deleteTeamOnly(user, { invocation, signInAfter: implications.signInAfter })
      ))
    }
    return inTheWay
  }
  return {
    success: false,
    reason: `Only team owners are allowed to remove teams`,
  }
}
// The page's Delete calls this name, which says that the account stays: a server from before this name, which
// this page can reach while a new version takes the old one's place, does not know it and changes nothing (delete-team.mjs says so).
method[CONSTANTS.methods.organizations.deleteTeam] = async function deleteTeam(orgId) {
  check(orgId, String)
  return deleteOwnTeam(this, orgId)
}
// The name before says no team, so it deletes none: a page opened before is told to load again, and then names its team.
method[CONSTANTS.methods.organizations.delete] = async function deleteOrganization() {
  return { success: false, reason: 'Slatebox was updated while this page was open. Load the page again, then delete the team.' }
}

/** What a membership opened ends: their roles in the team, and tokens made in it act for it no more (why: connections/why.mjs). */
async function endTeamAccess(userId, orgId) {
  await endTeamRoles({ userId, orgId })
  await SlateApiTokens.rawCollection().updateMany({ userId, orgId, revokedAt: null }, { $set: { revokedAt: Date.now(), ...endedBecause(PUT_OUT) } })
}

/** People in a team this server deleted before (teams/gone-teams.mjs): by its own line in the activity log. */
export const leaveGoneTeams = createLeaveGoneTeams({
  users: Meteor.users.rawCollection(), organizations: Organizations.rawCollection(),
  deletedTeams: () => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('auditEvents').distinct('scope', { action: 'team.deleted' }),
  endAccess: endTeamAccess,
  log: (line) => console.log(`[teams] ${line}`), // eslint-disable-line no-console
})
Meteor.startup(() => { singleton('teams.leaveGoneTeams', GONE_TEAMS_EVERY_MS, leaveGoneTeams, { firstAfterMs: 90_000 }) })

// The owner deletes the team: the team, its balance (refunded) and Slatebox Business, and the slates they own in it, end;
// their account, Slatebox Pro, own balance, other teams, slates outside it and everything about them stay. Their current
// team moves to another of theirs, or they are in none (leaveUpdate).
async function deleteTeamOnly(user, { invocation = null, signInAfter = null } = {}) {
  const orgId = user.orgId
  const { name: teamName, deletionBegunAt } = (await Organizations.findOneAsync({ _id: orgId }, { fields: { name: 1, deletionBegunAt: 1 } })) || {}
  // when its deletion began: this press, or an earlier one that stopped part way
  const begunAt = deletionBegunAt || new Date()
  // the asking session, when the team's own sign-on made it: it ends with the connection, so this connection lets go of
  // it first and still answers, as users.delete and logoutAllClients do; it is signed out at the very end
  const connection = invocation?.connection || null
  const token = (connection && Accounts._getLoginToken(connection.id)) || null // eslint-disable-line no-underscore-dangle
  const session = token && (await Meteor.users.rawCollection().findOne({ _id: user._id }, { projection: { 'services.resume.loginTokens': 1 } }))?.services?.resume?.loginTokens?.find((one) => one.hashedToken === token)
  const ownConnections = session?.ssoConnectionId ? await SsoConnectionsRaw().findOne({ _id: session.ssoConnectionId, orgId }, { projection: { _id: 1 } }) : null
  const release = Boolean(ownConnections)
  // what a tab or phone still open on one of its sessions hears at its next sign-in (sso/index.js endedSessions): each
  // person's own ways in (someone who left the team keeps an open session, and has their own), never their name or address
  const endedWords = async (userId) => {
    const ways = userId === user._id && signInAfter ? signInAfter : await signInAfterTeam(userId, orgId)
    return `${teamName || 'The team'} was deleted, and its single sign-on with it. ${signInAfterWords(ways, { owner: userId === user._id })}`.trim()
  }
  await removeAccountAfterRefund({
    // closed first, so a top-up paid from here on goes back to the card by itself
    refund: async () => { await closeTeamBalance(orgId); await refundBalance('org:' + orgId) },
    endPro: async () => endBusinessForRemoval(orgId).catch(() => { throw new Meteor.Error('business-end-failed', BUSINESS_END_FAILED) }),
    remove: async () => true,
  }).catch(async (error) => {
    // refused before anything went (an earlier try that got further is still to be finished, and stays closed)
    if (!deletionBegunAt) await reopenTeamBalance(orgId)
    throw error instanceof Meteor.Error ? error : new Meteor.Error('refund-failed', error.message)
  })
  // from here on something of it is gone: if this stops, its owner reads that it is not finished until the team is gone
  await Organizations.updateAsync({ _id: orgId, deletionBegunAt: { $exists: false } }, { $set: { deletionBegunAt: begunAt } })
  // what they published stays up: marked before anything of the team ends, as leaving and a removal do it
  await keepPublishedDecks(user._id)
  // the team's company sign-in, directory tokens and waiting invitations end while they are still its owner: a try that
  // stops here or later is finished by the same owner's next try, and nobody is signed into the team in between
  const { endTeamSignIn } = await import('../sso')
  if (release) Accounts._setLoginToken(user._id, connection, null) // eslint-disable-line no-underscore-dangle
  try {
    // their own link to the team's sign-on ends, as leaving and a removal end it (teams/store.js leftTeam): after the
    // refund, so a refund that fails leaves the link, and the window and its answer say the same at the next try. The
    // account stays; a link to a deleted team's sign-on counts as none (sso/index.js withLiveLink)
    await leftTeam(orgId, user._id)
    await endTeamSignIn(orgId, { endedWords })
  } catch (error) {
    if (release) Accounts._setLoginToken(user._id, connection, token) // eslint-disable-line no-underscore-dangle
    throw error
  }
  // its LMS connections end with it too (their classes, class lists and grade links)
  const { endTeamLms } = await import('../lti/meteor')
  await endTeamLms(orgId)
  // the class slates they only hold in this team for someone who left a school's roster are not theirs: never deleted
  await releaseHeldSlates(user._id, { orgId })
  const team = await Organizations.findOneAsync({ _id: orgId }, { fields: { name: 1 } })
  const going = await Slates.find({ userId: user._id, orgId }, { fields: { _id: 1, shareId: 1, 'options.name': 1 } }).fetchAsync()
  for (const slate of going) {
    await audit.record({ action: 'slate.deleted', orgId, target: { type: 'slate', id: slate.shareId || slate._id, name: slate.options?.name || 'Untitled slate' }, slateId: slate.shareId || slate._id, details: { reason: 'team deleted' } })
  }
  await audit.record({ action: 'team.deleted', orgId, target: { type: 'team', id: orgId, name: team?.name } })
  const ids = going.map((slate) => slate._id)
  // a student's account: what they touched of others' says so first, with no name (roster/student-marks.mjs)
  if (isStudentAccount(user)) await markTouchedBy(user._id)
  await releaseUploadsOfSlates({ _id: { $in: ids } })
  await removeSuggestionsOfSlates({ _id: { $in: ids } })
  // recorded first, then everything held by each slate's id (deleted-slates/core.mjs removeForGood)
  await deleteSlatesForGood({ _id: { $in: ids } })
  await GuestViews.removeAsync({ slateOrgId: orgId })
  // the team's drives they own go by the drive rule; their grants on its drives end
  await projectsCore.personLeftTeam(user._id, orgId)
  await endTeamAccess(user._id, orgId)
  // the team and its owner's place in it end together: a stop between the two would leave a team nobody owns, which nobody
  // could delete again, and a page that asks (teams.mine) would hear that it is gone while it still stands. While another
  // write holds either row, Mongo runs this again: after a pause, so it does not ask without end
  await removalHooks.teamGoing(orgId)
  await noteTeamDeleted(orgId, begunAt)
  let leave = null
  let last = null
  let out = []
  let tries = 0
  await MongoInternals.defaultRemoteCollectionDriver().mongo.client.withSession((session) => session.withTransaction(async () => {
    tries += 1
    if (tries > 1) await new Promise((resolve) => { setTimeout(resolve, Math.min(500, 25 * 2 ** (tries - 2))) })
    last = await Organizations.rawCollection().findOne({ _id: orgId }, { session, projection: { business: 1 } })
    await Organizations.rawCollection().deleteOne({ _id: orgId }, { session })
    const person = await Meteor.users.rawCollection().findOne({ _id: user._id }, { session, projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
    leave = leaveUpdate(person, orgId)
    await Meteor.users.rawCollection().updateOne({ _id: user._id }, leave.modifier, { session })
    // and nobody else stays in a team that is gone, however they came into it
    out = await putOutOfTeam(Meteor.users.rawCollection(), orgId, { session })
  }))
  for (const userId of out) await endTeamAccess(userId, orgId)
  await removalHooks.teamRemoved(orgId)
  // a purchase confirmed while the team was being deleted ends too
  await endBusinessPaidLate(orgId, last?.business)
  const stays = leave.next ? 'Your account and your other teams stay.' : 'Your account stays. To delete it too, open Profile and choose Delete account.'
  // signed in through the team's sign-on: this session ends once the page has the answer, and it says how to sign in
  if (release) await invocation.setUserId(null)
  const signedOut = release
  const how = signInAfter ? ` ${signInAfterWords(signInAfter)}` : ''
  return { success: true, reason: `The team and your slates in it are removed. ${stays}${how}`, teamOnly: true, ...(signedOut && { signedOut }) }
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
