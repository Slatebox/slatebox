/* eslint-disable no-underscore-dangle */
// The Meteor side of being in more than one team, shared by the methods (teams/meteor.js), single
// sign-on (sso/index.js) and SCIM: the switch, the invitations collection and joining a second
// team. No method or publication is defined here, so any server module may import it.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { Organizations, Permissions, SlateApiTokens } from '../../imports/api/common/models'
import { membersChanged } from '../methods/business'
import { audit } from '../audit/recorder.mjs'
import { verificationMailAvailable } from '../instance/mail'
import { createTeamsCore } from './teams-core.mjs'
import { whileItStands } from './deleting-mark.mjs'
import { createRemovals } from './removals.mjs'
import { MAX_TEAMS, MEMBERSHIP_FIELDS, activeMemberships, joinUpdate, leaveUpdate, membershipsOf, multiTeamOn, ownerSelector } from './memberships.mjs'
import { isClassesTeam } from './classes-team.mjs'
import { endPausedSignOn, endPausedSignOns, endTeamSignOn, rememberTeam } from './leave-traces.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { projectsCore } from '../projects/meteor'
import { namedAccess, ENDED } from '../sharing/named-access-meteor'
import { handOverWork } from './hand-over-work-meteor'
import { apartFrom } from '../blocks/meteor'
import { keepPublishedDecks } from '../methods/published-deck-meteor'

const db = () => MongoInternals.defaultRemoteCollectionDriver().mongo.db

/** work(session) in one transaction of the database. → what it answers */
export async function together(work) {
  let answer
  await MongoInternals.defaultRemoteCollectionDriver().mongo.client.withSession((session) => session.withTransaction(async () => { answer = await work(session) }))
  return answer
}

/** Every way into a team writes the membership here: join(session). → its answer, or null, nothing written: the team is gone or is being deleted. */
export const intoTeam = (orgId, join) => whileItStands({ organizations: Organizations.rawCollection(), together }, orgId, join)

/**
 * An account the server has just made as a member of a team (Accounts writes it by itself, outside a transaction): it stays one
 * only when the team stands. → false: it does not, and the account is in no team. waits: written on the account (notYetIn), so
 * that it comes in later if the team stands after all (joinAfterAll).
 */
export async function madeInTeam(userId, orgId, { waits = false } = {}) {
  if (await intoTeam(orgId, () => true)) return true
  const users = Meteor.users.rawCollection()
  const update = leaveUpdate(await users.findOne({ _id: userId }, { projection: MEMBERSHIP_FIELDS }), orgId)
  if (update) await users.updateOne(update.selector, { ...update.modifier, ...(waits && { $set: { ...update.modifier.$set, notYetIn: orgId } }) })
  return false
}

/**
 * An account that was made for a team and not let in, because the team was being deleted just then: in, now that it stands.
 * Only by that mark, and only while it was never in the team: whoever was taken out of it, turned off in it or left it stays
 * out. → false: the team is being deleted still
 */
export async function joinAfterAll(userId, orgId, { via }) {
  const users = Meteor.users.rawCollection()
  const user = await users.findOne({ _id: userId, notYetIn: orgId, 'formerTeams.orgId': { $ne: orgId } }, { projection: MEMBERSHIP_FIELDS })
  if (!user || membershipsOf(user).some((one) => one.orgId === orgId)) return true
  if (activeMemberships(user).length >= (multiTeam() ? MAX_TEAMS : 1)) return true
  await namedAccess.membershipStarting(userId, orgId)
  const { selector, modifier } = joinUpdate(user, { orgId, via })
  const done = await intoTeam(orgId, (session) => users.updateOne({ ...selector, notYetIn: orgId }, { ...modifier, $unset: { notYetIn: '' } }, { session }))
  if (done?.matchedCount) {
    membersChanged(orgId)
    await membershipTurnedOn(userId) // eslint-disable-line no-use-before-define
  }
  return Boolean(done)
}

/** Whether people may be in more than one team on this server (SLATEBOX_MULTI_TEAM=1 or settings.teams.multi). */
export const multiTeam = () => multiTeamOn(process.env, Meteor.settings)
Meteor.settings.public.teams = { ...(Meteor.settings.public.teams || {}), multi: multiTeam() }

/** Invitations of existing accounts to another team: { _id, orgId, userId, email, invitedBy, status, createdAt, expiresAt }. */
export const teamInvitations = () => db().collection('teamInvitations')

/**
 * Whether a team exists now (2026-12-24): a fresh read every time, never kept, so a connection, claim, directory token
 * or LMS of a deleted team counts as gone wherever it is read. A failed read throws.
 */
export const teamExists = async (orgId) => typeof orgId === 'string' && orgId !== '' && Boolean(await Organizations.rawCollection().findOne({ _id: orgId }, { projection: { _id: 1 } }))

/** Who was removed from a team, and what went to whom (removals.mjs). */
let removalRecords = null
export const removals = () => removalRecords || (removalRecords = createRemovals({ collection: db().collection('teamRemovals'), newId: () => Random.id() }))
/** Whether the team's activity log has this about this person already, since then (a way out that stopped is written down once). */
export const inLogSince = async ({ action, orgId, personId, since }) => Boolean(await db().collection('auditEvents')
  .findOne({ scope: orgId, at: { $gte: since }, action, 'target.id': personId }, { projection: { _id: 1 } }))

/** The team's owner (whichever team is their current one), or null. */
export const teamOwner = (orgId, projection = { _id: 1 }) => Meteor.users.rawCollection().findOne(ownerSelector(orgId), { projection })

/**
 * What a person who leaves made in the team goes to its owner (hand-over-work.mjs), and their grants on its projects end.
 * A student who leaves a classes team (teams/classes-team.mjs) keeps their own work, as when the roster takes them out:
 * nothing goes to the owner. Anyone else leaving it (a teacher, an LMS administrator) is as in any team.
 * Run before their membership ends and once more after it. → how many slates moved
 */
async function handOverSlates(orgId, fromUserId) {
  const student = isStudentAccount(await Meteor.users.rawCollection().findOne({ _id: fromUserId }, { projection: { classroom: 1 } }))
  const keeps = student && await isClassesTeam({ organizations: Organizations.rawCollection(), ltiPlatforms: db().collection('ltiPlatforms') }, orgId)
  const owner = keeps ? null : await teamOwner(orgId)
  if (!owner || owner._id === fromUserId) {
    // nobody takes over: nothing moves and nothing is deleted
    await projectsCore.personLeftTeam(fromUserId, orgId, { keepDrives: true })
    return 0
  }
  return (await handOverWork({ orgId, from: fromUserId, to: owner._id })).slates
}

/**
 * Someone goes out of a team (removed by an admin, or they leave), just before their membership ends: the team's single sign-on opens their account no more, so
 * what they sign in with is their own again, and the account keeps that it was in the team (leave-traces.mjs).
 */
export async function leftTeam(orgId, userId) {
  const users = Meteor.users.rawCollection()
  await endTeamSignOn({ users, ssoConnections: db().collection('ssoConnections') }, { userId, orgId })
  await rememberTeam({ users }, { userId, orgId })
}

/** A team turns someone's membership off while they stay in others, just before it goes off (leave-traces.mjs endPausedSignOn). */
export const membershipTurnedOff = (orgId, userId) =>
  endPausedSignOn({ users: Meteor.users.rawCollection(), ssoConnections: db().collection('ssoConnections') }, { userId, orgId })

/** A membership of theirs is on now, new or again: a team that had turned them off lets go of their sign-in (endPausedSignOns). */
export const membershipTurnedOn = (userId) =>
  endPausedSignOns({ users: Meteor.users.rawCollection(), ssoConnections: db().collection('ssoConnections') }, { userId })

let switchRefusal = async () => null
/** sso/index.js tells the core what "Require single sign-on" says about a switch (set at its start). */
export function setSwitchRefusal(check) { switchRefusal = check }

// Made when first used, so this module's place in the server's start-up order does not matter.
let core = null
const coreNow = () => core || (core = createTeamsCore({
  stores: {
    users: Meteor.users.rawCollection(),
    organizations: Organizations.rawCollection(),
    invitations: teamInvitations(),
    apiTokens: SlateApiTokens.rawCollection(),
    permissions: Permissions.rawCollection(),
  },
  io: {
    multi: multiTeam,
    confirmsAddresses: verificationMailAvailable,
    apartFrom,
    switchRefusal: (user, orgId, context) => switchRefusal(user, orgId, context),
    audit: (entry) => audit.record(entry),
    logged: inLogSince,
    membersChanged: async (orgId) => membersChanged(orgId),
    handOverSlates,
    endNames: (orgId, userId) => namedAccess.membershipEnded(userId, orgId, ENDED.left),
    leftTeam,
    adminAskedAgain: projectsCore.adminAskedAgain,
    keepPublished: keepPublishedDecks,
    membershipStarting: namedAccess.membershipStarting,
    membershipTurnedOn,
    whileItStands: intoTeam,
    newId: () => Random.id(),
    now: () => Date.now(),
  },
}))

/** The teams core (teams-core.mjs) on this server's collections: every function it has (scripts/team-invited-rows.test.mjs). */
export const teamsCore = Object.freeze({
  mine: (...args) => coreNow().mine(...args),
  switchTo: (...args) => coreNow().switchTo(...args),
  invite: (...args) => coreNow().invite(...args),
  renew: (...args) => coreNow().renew(...args),
  withdraw: (...args) => coreNow().withdraw(...args),
  mailKey: (...args) => coreNow().mailKey(...args),
  view: (...args) => coreNow().view(...args),
  accept: (...args) => coreNow().accept(...args),
  decline: (...args) => coreNow().decline(...args),
  leave: (...args) => coreNow().leave(...args),
})

/** Whether orgId has an open invitation for this account (single sign-on admits invited people). */
export async function hasOpenInvitation(orgId, userId) {
  if (!multiTeam() || !orgId || !userId) return false
  return Boolean(await teamInvitations().findOne({ orgId, userId, status: 'pending', expiresAt: { $gt: new Date() } }, { projection: { _id: 1 } }))
}

/**
 * An account already in a team joins orgId as a second team through its single sign-on, when the team
 * invited it: the invitation is accepted, the current team stays. vouched: the address its single sign-on answered for.
 */
export async function joinInvitedTeam(userId, orgId, vouched) {
  const open = await teamInvitations().findOne({ orgId, userId, status: 'pending', expiresAt: { $gt: new Date() } }, { projection: { _id: 1 } })
  // the invitation is what admits the account: none open (expired meanwhile), no join
  return open ? teamsCore.accept(userId, open._id, { vouched }) : null
}
