/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax, no-continue */
// SCIM 2.0 into Slatebox, the Meteor side: the real stores behind server/scim/service.mjs,
// tokens.mjs and admin.mjs, the /scim/v2 routes on the app's Express app, and the one sign-in
// rule SCIM adds (a disabled account signs in no way at all). Everything it calls is a plain
// module, unit-tested in scripts/scim.test.mjs.
import { confirmAddress } from '../confirm-address/host.mjs'
import { intoTeam, madeInTeam, teamExists } from '../teams/store'
import express from 'express'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { MongoInternals } from 'meteor/mongo'
import CONSTANTS from '../../imports/api/common/constants'
import {
  APILinks, LoginLinks, Organizations, Permissions, ScimGroups, ScimTokens, SlateApiTokens,
} from '../../imports/api/common/models'
import { teamSecurityOn } from '../../imports/api/common/team-security.mjs'
import { createTrustedUser } from '../common/accounts'
import { teamPerson } from '../common/team-person'
import { revokeCredentials } from '../sso/accounts.mjs'
import { Passkeys } from '../passkeys/meteor'
import { membersChanged } from '../methods/business'
import { clearedByAdmin } from '../team-guard.mjs'
import { createRateLimiter } from '../actions/rate-limit.mjs'
import { requestAddress } from '../metering/client-address.mjs'
import { createScimService, userMatches } from './service.mjs'
import { createScimTokens, SCIM_RATE_PER_MINUTE } from './tokens.mjs'
import { createTeamScimAdmin } from './admin.mjs'
import { DISABLED_DETAIL, disableModifier, disabledLoginRefusal } from './deprovision.mjs'
import { mountScim } from './routes.mjs'
import { audit, auditContext, withAuditContext } from '../audit/recorder.mjs'
import { asMemberOf, memberSelector, membershipDisabledUpdate, ownerSelector } from '../teams/memberships.mjs'
import { projectsCore } from '../projects/meteor'
import { membershipTurnedOff, membershipTurnedOn } from '../teams/store'
import { endTeamRoles } from '../teams/end-roles-meteor'
import { namedAccess, ENDED } from '../sharing/named-access-meteor'
import { handOverWork } from '../teams/hand-over-work-meteor'
import { keepPublishedDecks } from '../methods/published-deck-meteor'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { PUT_OUT, endedBecause } from '../connections/why.mjs'

const db = () => MongoInternals.defaultRemoteCollectionDriver().mongo.db
// Single sign-on connections (server/sso): read here for the team's verified domains, never written.
const ssoConnections = () => db().collection('ssoConnections')
const users = () => Meteor.users.rawCollection()
const studentAccount = async (userId) => (await users().findOne({ _id: userId }, { projection: { 'classroom.student': 1 } }))?.classroom?.student === true
const credentials = { apiTokens: SlateApiTokens, loginLinks: LoginLinks, apiLinks: APILinks, passkeys: Passkeys }
const origin = () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()
const log = (line) => console.log(`scim: ${line}`) // eslint-disable-line no-console
const ADMIN = CONSTANTS.claims.admin._id

const escape = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const exactly = (text) => new RegExp(`^${escape(text)}$`, 'i')
const label = (user) => shownName(user) || user.emails?.[0]?.address || ''

const USER_FIELDS = {
  _id: 1, orgId: 1, teams: 1, emails: 1, profile: 1, createdAt: 1, isAnonymous: 1, isOrgOwner: 1, isDisabled: 1, disabledBy: 1, scim: 1, scimRole: 1, scimRemovedAt: 1,
}

// A person may be in several teams (server/teams): the directory of a team sees everyone in it,
// a membership it turned off included, whichever team is each one's current one, and sees each as
// the team does (orgId the team, isOrgOwner and isDisabled from the membership).
const inTeam = (orgId) => ({ $or: [{ orgId }, { 'teams.orgId': orgId }] })
const seenBy = (orgId) => (user) => (user ? asMemberOf(user, orgId) : null)

/** The team's people a SCIM filter names, as a selector (the same rule as service.mjs userMatches). */
export function userSelector(orgId, query) {
  const and = [inTeam(orgId), { isAnonymous: { $ne: true }, scimRemovedAt: { $exists: false } }]
  if (query.id !== undefined) and.push({ _id: query.id })
  if (query.externalId !== undefined) and.push({ 'scim.externalId': query.externalId })
  if (query.email !== undefined) and.push({ 'emails.0.address': exactly(query.email) })
  // only the team's people at its verified domains (service.mjs managed)
  if (query.domains !== undefined) and.push({ 'emails.0.address': new RegExp(`@(${query.domains.map(escape).join('|')})$`, 'i') })
  if (query.userName !== undefined) {
    and.push({ $or: [
      { 'scim.userNameKey': String(query.userName).toLowerCase() },
      { 'scim.userNameKey': { $exists: false }, 'emails.0.address': exactly(query.userName) },
    ] })
  }
  return { $and: and }
}

async function page(collection, selector, { skip, count }, { sort, match, projection }) {
  if (!match) {
    const [total, docs] = await Promise.all([
      collection.countDocuments(selector),
      count === 0 ? [] : collection.find(selector, { projection, sort, skip, limit: count }).toArray(),
    ])
    return { total, docs }
  }
  // A displayName filter is checked here, on the team's people (the selector narrows to the team).
  const all = (await collection.find(selector, { projection, sort }).toArray()).filter(match)
  return { total: all.length, docs: all.slice(skip, skip + count) }
}

const store = {
  team: (orgId) => Organizations.rawCollection().findOne({ _id: orgId }, { projection: { _id: 1, name: 1, business: 1, scim: 1 } }),
  owner: async (orgId) => seenBy(orgId)(await users().findOne(ownerSelector(orgId), { projection: USER_FIELDS })),
  // the team's own connections, and on a self-hosted server the bundled Keycloak's (server/sso)
  connections: async (orgId) => [
    ...await ssoConnections().find({ orgId }, { projection: { enabled: 1, domains: 1 } }).toArray(),
    // loaded when asked, so this module's place in the server's start-up order stays as it was
    ...await (await import('../sso')).serverConnectionsFor(orgId),
  ],
  userById: async (orgId, id) => seenBy(orgId)(await users().findOne({ $and: [{ _id: id }, inTeam(orgId)] }, { projection: USER_FIELDS })),
  userByEmail: (email) => Accounts.findUserByEmail(email, { fields: USER_FIELDS }),
  usersByIds: async (orgId, ids) => (await users().find({ $and: [{ _id: { $in: ids }, isAnonymous: { $ne: true } }, inTeam(orgId)] }, { projection: USER_FIELDS }).toArray()).map(seenBy(orgId)),
  async listUsers(orgId, query, range) {
    const match = query.displayName !== undefined ? (user) => userMatches(user, query) : null
    const { total, docs } = await page(users(), userSelector(orgId, query), range, { sort: { createdAt: 1, _id: 1 }, match, projection: USER_FIELDS })
    return { total, users: docs.map(seenBy(orgId)) }
  },
  async createUser({ email, givenName, familyName, orgId, scim }) {
    const userId = await createTrustedUser({ email, profile: { firstName: givenName, lastName: familyName } }, { orgId, madeBy: 'directory' })
    // No password: the person signs in with SSO, which links this account by its verified address.
    await users().updateOne({ _id: userId }, { $set: { 'emails.0.verified': true, scim } })
    return await madeInTeam(userId, orgId) ? userId : null
  },
  updateUser: (userId, modifier) => users().updateOne({ _id: userId }, modifier),
  async attachUser(userId, orgId, modifier) {
    // already in the team (maybe not their current one): the link only, their current team stays
    const member = await users().updateOne({ $and: [{ _id: userId, isAnonymous: { $ne: true } }, inTeam(orgId)] }, modifier)
    if (member.matchedCount === 1) return true
    // in no team: this one becomes their team
    const result = await intoTeam(orgId, (session) => users().updateOne(
      { _id: userId, isAnonymous: { $ne: true }, $or: [{ orgId: { $in: [null, ''] } }, { orgId: { $exists: false } }] },
      { ...modifier, $set: { ...modifier.$set, orgId } },
      { session },
    ))
    return result && result.matchedCount === 1
  },
  async endCredentials(userId) {
    await confirmAddress.endWaysIn(userId)
  },
  membersChanged: async (orgId) => membersChanged(orgId),
  groupsOf: (orgId, userId) => ScimGroups.rawCollection().find({ orgId, members: userId }).toArray(),
  async listGroups(orgId, query, range) {
    const selector = { orgId, ...(query.id !== undefined && { _id: query.id }), ...(query.externalId !== undefined && { externalId: query.externalId }), ...(query.displayName !== undefined && { displayName: exactly(query.displayName) }) }
    const { total, docs } = await page(ScimGroups.rawCollection(), selector, range, { sort: { createdAt: 1, _id: 1 } })
    return { total, groups: docs }
  },
  groupById: (orgId, id) => ScimGroups.rawCollection().findOne({ _id: id, orgId }),
  groupByName: (orgId, displayName) => ScimGroups.rawCollection().findOne({ orgId, displayName: exactly(displayName) }),
  insertGroup: (doc) => ScimGroups.insertAsync(doc),
  updateGroup: (orgId, id, modifier) => ScimGroups.rawCollection().updateOne({ _id: id, orgId }, modifier),
  removeGroup: (orgId, id) => ScimGroups.rawCollection().deleteOne({ _id: id, orgId }),
  removeFromGroups: (orgId, userId) => ScimGroups.rawCollection().updateMany({ orgId, members: userId }, { $pull: { members: userId } }),
  // The team admin claim, as users.changeRoles gives it: it replaces the people claims it includes.
  // Never the server administrator claim, never another team's rows.
  async setAdmin(orgId, userId, on) {
    if (on) {
      await Permissions.removeAsync({ orgId, userId, claimId: { $in: clearedByAdmin() } })
      if (!(await Permissions.findOneAsync({ orgId, userId, claimId: ADMIN }, { fields: { _id: 1 } }))) await Permissions.insertAsync({ orgId, userId, claimId: ADMIN })
    } else await endTeamRoles({ orgId, userId, claimId: ADMIN })
  },
  keepPublished: keepPublishedDecks,
  endNamedAccess: (orgId, userId) => namedAccess.membershipEnded(userId, orgId, ENDED.directory),
  forgetLeft: (orgId, userId) => namedAccess.forgetLeft(userId, orgId),
  membershipStarting: (orgId, userId) => namedAccess.membershipStarting(userId, orgId),
  deprovision: {
    async signOut(userId) {
      await users().updateOne({ _id: userId }, { $set: { 'services.resume.loginTokens': [] } })
      await revokeCredentials(credentials, userId, Date.now(), { because: PUT_OUT })
    },
    disable: (userId) => users().updateOne({ _id: userId }, disableModifier()),
    async enableMembership(userId, orgId) {
      const user = await users().findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
      const update = user && membershipDisabledUpdate(user, orgId, false)
      if (update && !await intoTeam(orgId, (session) => users().updateOne(update.selector, update.modifier, { session }))) return false
      await membershipTurnedOn(userId)
      return true
    },
    // a person in other teams too: only this team's membership goes off (their other teams stay theirs)
    async disableMembership(userId, orgId) {
      // tokens made in the team act for it no more: before the membership goes off, and once more after, for one made meanwhile
      const endTokens = () => SlateApiTokens.rawCollection().updateMany({ userId, orgId, revokedAt: null }, { $set: { revokedAt: Date.now(), ...endedBecause(PUT_OUT) } })
      await endTokens()
      // before it goes off too: a run that stops here finds the membership on, and does it again
      await membershipTurnedOff(orgId, userId)
      const user = await users().findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })
      const update = user && membershipDisabledUpdate(user, orgId, true)
      if (update) await users().updateOne(update.selector, update.modifier)
      // (and once more: a sign-in through the team just before it went off linked the account again)
      await membershipTurnedOff(orgId, userId)
      // off, not out: their names on its slates wait with the membership, and what they have open asks again
      await namedAccess.membershipPaused(userId, orgId)
      await endTokens()
      // their work went to who takes over (moveSlates); a student's account keeps its slates, and its projects in the team
      // go to the owner. With no owner nothing moves and nothing is deleted. Their grants on the team's projects end.
      const owner = await users().findOne(ownerSelector(orgId), { projection: { _id: 1 } })
      if (!owner || await studentAccount(userId)) await projectsCore.personLeftTeam(userId, orgId, owner ? { handOverTo: owner._id } : { keepDrives: true })
    },
    removeRoles: (orgId, userId) => endTeamRoles({ orgId, userId }),
    // their slates, links, trash and projects (teams/hand-over-work.mjs). accountOff: off, not out of the team, so what
    // others shared with them waits for them
    async moveSlates(orgId, from, to, { accountOff = false } = {}) {
      // a school's student account keeps its own work when it leaves a team
      if (await studentAccount(from)) return 0
      return (await handOverWork({ orgId, from, to, keepShares: accountOff })).slates
    },
    membersChanged: async (orgId) => membersChanged(orgId),
  },
}

const gate = (org) => teamSecurityOn({ settings: Meteor.settings, org })
const describe = ({ action, orgId, userId, groupId, tokenId, role, slatesMoved, recipientId }) =>
  `${action} team ${orgId}${userId ? ` user ${userId}` : ''}${groupId ? ` group ${groupId}` : ''}${tokenId ? ` token ${tokenId}` : ''}${role ? ` role ${role}` : ''}${slatesMoved !== undefined ? ` slates moved ${slatesMoved}` : ''}${recipientId ? ` to ${recipientId}` : ''}`

// The activity log (server/audit). A request to /scim/v2 runs in a context naming its token
// (mountScimRoutes): its entries are the directory's. A team admin's teamScim.* call runs in the
// registry's context: its own entries (tokens, the recipient, a group's role) are recorded by the
// action's audit spec (actions/team-scim.mjs), and what follows from it here (roles changed) is
// the admin's.
const BY_ACTION_SPEC = new Set(['scim.tokenCreated', 'scim.tokenRevoked', 'scim.recipientSet', 'scim.groupMapped'])
async function personTarget(userId) {
  const user = userId ? await users().findOne({ _id: userId }, { projection: { profile: 1, emails: 1 } }) : null
  return { type: 'person', id: userId, ...(user && { name: label(user) }) }
}
async function groupTarget(orgId, groupId) {
  const group = groupId ? await ScimGroups.rawCollection().findOne({ _id: groupId, orgId }, { projection: { displayName: 1 } }) : null
  return { type: 'group', id: groupId, ...(group && { name: group.displayName }) }
}
async function recordScim(entry) {
  if (BY_ACTION_SPEC.has(entry.action)) return
  const context = auditContext()
  const fromDirectory = Boolean(context?.scimTokenId)
  const target = entry.groupId ? await groupTarget(entry.orgId, entry.groupId) : await personTarget(entry.userId)
  const details = {
    ...(entry.slatesMoved !== undefined && { count: entry.slatesMoved }),
    ...(entry.role && { role: entry.role }),
  }
  await audit.record({
    action: entry.action,
    orgId: entry.orgId,
    target,
    ...(Object.keys(details).length && { details }),
    ...(fromDirectory && { actor: { kind: 'scim', tokenId: context.scimTokenId }, via: 'scim' }),
  })
}
const onEvent = (entry) => {
  log(describe(entry))
  recordScim(entry).catch((error) => console.error('scim: activity log entry not written', error?.message)) // eslint-disable-line no-console
}

export const scimService = createScimService({ store, gate, onEvent })

/** Whether that team's directory still writes this person (common/name-kept-by.mjs): a token that is not revoked, and they are its to write. */
export const directoryReaches = async (orgId, user) =>
  Boolean(await ScimTokens.findOneAsync({ orgId, revokedAt: null }, { fields: { _id: 1 } })) && scimService.reaches(orgId, user)

export const scimTokens = createScimTokens({
  store: {
    insert: (doc) => ScimTokens.insertAsync(doc),
    findActiveByPrefix: (prefix) => ScimTokens.rawCollection().find({ prefix, revokedAt: null }).toArray(),
    listForTeam: (orgId) => ScimTokens.rawCollection().find({ orgId }, { sort: { createdAt: -1 }, limit: 20 }).toArray(),
    countActive: (orgId) => ScimTokens.rawCollection().countDocuments({ orgId, revokedAt: null }),
    async revoke(orgId, id, at) {
      const found = await ScimTokens.rawCollection().findOne({ _id: id, orgId }, { projection: { revokedAt: 1 } })
      if (!found) return false
      if (!found.revokedAt) await ScimTokens.rawCollection().updateOne({ _id: id, orgId, revokedAt: null }, { $set: { revokedAt: at } })
      return true
    },
    touch: (id, at) => ScimTokens.rawCollection().updateOne({ _id: id }, { $set: { lastUsedAt: at } }),
    teamExists: (orgId) => teamExists(orgId),
  },
})

// teamScim.* (server/actions/team-scim.mjs): the team admin's side.
export const teamScim = createTeamScimAdmin({
  store: {
    teamPerson,
    team: store.team,
    connections: store.connections,
    groups: (orgId) => ScimGroups.rawCollection().find({ orgId }, { sort: { displayName: 1 }, limit: 500 }).toArray(),
    async recipients(orgId) {
      const admins = (await Permissions.find({ orgId, claimId: ADMIN }, { fields: { userId: 1 } }).fetchAsync()).map((row) => row.userId)
      const people = await users().find(
        { $and: [memberSelector(orgId), { isDisabled: { $ne: true }, isAnonymous: { $ne: true } }, { $or: [ownerSelector(orgId), { _id: { $in: admins } }] }] },
        { projection: { _id: 1, emails: 1, profile: 1, isOrgOwner: 1, orgId: 1, teams: 1 }, sort: { createdAt: 1 }, limit: 200 },
      ).toArray()
      return people.map(seenBy(orgId)).sort((a, b) => Number(b.isOrgOwner === true) - Number(a.isOrgOwner === true)).map((user) => ({ _id: user._id, name: label(user), email: user.emails?.[0]?.address || '', isOwner: user.isOrgOwner === true }))
    },
    setRecipient: (orgId, userId) => Organizations.rawCollection().updateOne({ _id: orgId }, { $set: { 'scim.recipientId': userId } }),
  },
  tokens: scimTokens,
  service: scimService,
  gate,
  origin,
  onEvent,
})

// 600 requests a minute per token, counted in the database so every app process counts the same.
const rate = createRateLimiter({
  collection: db().collection('apiRateWindows'),
  limits: { perToken: SCIM_RATE_PER_MINUTE, perAccount: SCIM_RATE_PER_MINUTE, perAddress: 0, perAccountOpenWorld: 0, windowSeconds: 60 },
})

export function mountScimRoutes(app) {
  mountScim(app, {
    express,
    authenticate: (header) => scimTokens.authenticate(header),
    service: scimService,
    limiter: { take: (tokenId) => rate.take({ kind: 'agent', tokenId: `scim:${tokenId}`, userId: `scim:${tokenId}` }) },
    origin,
    log: (line, error) => console.error(line, error?.stack || error), // eslint-disable-line no-console
    around: (caller, req, run) => withAuditContext({ scimTokenId: caller.tokenId, via: 'scim', address: requestAddress(req) }, run),
  })
}

// A disabled account (turned off over SCIM, or by an administrator) signs in no way at all: no
// password, passkey, sign-in link, SSO or saved session.
Accounts.validateLoginAttempt((attempt) => {
  const refusal = disabledLoginRefusal(attempt)
  if (refusal) throw new Meteor.Error(403, refusal, DISABLED_DETAIL)
  return attempt.allowed
})

Meteor.startup(async () => {
  await Promise.all([
    ScimTokens.rawCollection().createIndex({ prefix: 1 }),
    ScimTokens.rawCollection().createIndex({ orgId: 1, createdAt: -1 }),
    ScimGroups.rawCollection().createIndex({ orgId: 1, displayName: 1 }),
    ScimGroups.rawCollection().createIndex({ orgId: 1, members: 1 }),
    users().createIndex({ orgId: 1, 'scim.userNameKey': 1 }),
  ])
})
