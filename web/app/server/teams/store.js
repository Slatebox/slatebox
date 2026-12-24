/* eslint-disable no-underscore-dangle */
// The Meteor side of being in more than one team, shared by the methods (teams/meteor.js), single
// sign-on (sso/index.js) and SCIM: the switch, the invitations collection and joining a second
// team. No method or publication is defined here, so any server module may import it.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { Organizations, Permissions, SlateAccess, SlateApiTokens, Slates } from '../../imports/api/common/models'
import { handOverLinks } from '../sharing/hand-over-links.mjs'
import { membersChanged } from '../methods/business'
import { audit } from '../audit/recorder.mjs'
import { createTeamsCore } from './teams-core.mjs'
import { multiTeamOn, ownerSelector } from './memberships.mjs'
import { isClassesTeam } from './classes-team.mjs'
import { endTeamSignOn, rememberTeam } from './leave-traces.mjs'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { projectsCore } from '../projects/meteor'
import { namedAccess, ENDED } from '../sharing/named-access-meteor'
import { handOverTrash } from '../trash/meteor'
import { keepPublishedDecks } from '../methods/published-deck-meteor'

const db = () => MongoInternals.defaultRemoteCollectionDriver().mongo.db

/** Whether people may be in more than one team on this server (SLATEBOX_MULTI_TEAM=1 or settings.teams.multi). */
export const multiTeam = () => multiTeamOn(process.env, Meteor.settings)
Meteor.settings.public.teams = { ...(Meteor.settings.public.teams || {}), multi: multiTeam() }

/** Invitations of existing accounts to another team: { _id, orgId, userId, email, invitedBy, status, createdAt, expiresAt }. */
export const teamInvitations = () => db().collection('teamInvitations')

/** The team's owner (whichever team is their current one), or null. */
export const teamOwner = (orgId, projection = { _id: 1 }) => Meteor.users.rawCollection().findOne(ownerSelector(orgId), { projection })

/**
 * The slates a person who leaves owns in the team go to its owner (formerOwnerId kept), those in the trash too, as SCIM does,
 * and so do the team's drives they own (a drive's owner keeps its slates open whatever their team);
 * their grants on the team's drives end (projects core personLeftTeam). A student who leaves a classes team
 * (teams/classes-team.mjs) keeps their own work, as when the roster takes them out: nothing goes to the owner. Anyone else
 * leaving it (a teacher, an LMS administrator) is as in any team: their work goes to the owner.
 */
async function handOverSlates(orgId, fromUserId) {
  await namedAccess.membershipEnded(fromUserId, orgId, ENDED.left)
  const student = isStudentAccount(await Meteor.users.rawCollection().findOne({ _id: fromUserId }, { projection: { classroom: 1 } }))
  if (student && await isClassesTeam({ organizations: Organizations.rawCollection(), ltiPlatforms: db().collection('ltiPlatforms') }, orgId)) {
    await projectsCore.personLeftTeam(fromUserId, orgId, { keepDrives: true })
    return 0
  }
  const owner = await teamOwner(orgId)
  const moved = owner && owner._id !== fromUserId
    ? await Slates.updateAsync({ orgId, userId: fromUserId }, { $set: { userId: owner._id, formerOwnerId: fromUserId } }, { multi: true })
    : 0
  if (moved) await handOverLinks({ slates: Slates.rawCollection(), slateAccess: SlateAccess.rawCollection() }, { orgId, from: fromUserId, to: owner._id })
  if (owner) await handOverTrash(orgId, fromUserId, owner._id)
  await projectsCore.personLeftTeam(fromUserId, orgId, { handOverTo: owner && owner._id !== fromUserId ? owner._id : null })
  return moved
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
    switchRefusal: (user, orgId, context) => switchRefusal(user, orgId, context),
    audit: (entry) => audit.record(entry),
    membersChanged: async (orgId) => membersChanged(orgId),
    handOverSlates,
    leftTeam,
    adminAskedAgain: projectsCore.adminAskedAgain,
    keepPublished: keepPublishedDecks,
    membershipStarting: namedAccess.membershipStarting,
    newId: () => Random.id(),
    now: () => Date.now(),
  },
}))

/** The teams core (teams-core.mjs) on this server's collections. */
export const teamsCore = Object.freeze({
  mine: (...args) => coreNow().mine(...args),
  switchTo: (...args) => coreNow().switchTo(...args),
  invite: (...args) => coreNow().invite(...args),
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
 * invited it: the invitation is accepted, the current team stays.
 */
export async function joinInvitedTeam(userId, orgId) {
  const open = await teamInvitations().findOne({ orgId, userId, status: 'pending', expiresAt: { $gt: new Date() } }, { projection: { _id: 1 } })
  // the invitation is what admits the account: none open (expired meanwhile), no join
  return open ? teamsCore.accept(userId, open._id) : null
}
