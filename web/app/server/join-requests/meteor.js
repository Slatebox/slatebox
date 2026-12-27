/* eslint-disable no-underscore-dangle */
// The Meteor side of Request to join a team (core.mjs) and of a Living architecture slate opened from its
// GitHub page (imports/api/common/architecture-public.mjs):
//   joinRequests.request(orgId, { shareId, note }) a person with an account asks to join, from that team's
//                                                architecture slate anyone with the link opens
//   joinRequests.list(orgId)                     the team's open requests, for its owner and admins
//   joinRequests.decide(requestId, decision)     approve (they join the team) or deny
//   joinRequests.setOpen(orgId, open)            whether the team takes requests (on unless turned off)
//   architecturePublic.view(shareId)             what the viewer bar shows on a slate anyone with the link opens
//   architecturePublic.event(input)              the growth funnel's architecture steps (Cloud only)
// The team's owner and admins hear of a request in their notifications (the bell): no email.
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { MongoInternals } from 'meteor/mongo'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import AuthManager from '../../imports/api/common/AuthManager'
import { managesTeam } from '../common/team-person'
import { Messages, Organizations, Permissions, Slates } from '../../imports/api/common/models'
import { ARCH_STEPS, cleanLabel } from '../../imports/api/common/growth.mjs'
import { campaignOfRepo, viewerBarAnswer } from '../../imports/api/common/architecture-public.mjs'
import { audit } from '../audit/recorder.mjs'
import { membersChanged } from '../methods/business'
import { SsoConnections } from '../sso'
import { projectAccess } from '../projects/access-meteor'
import { growth } from '../growth/meteor'
import { JoinRequestError, createJoinRequests } from './core.mjs'
import { namedAccess } from '../sharing/named-access-meteor'
import { intoTeam } from '../teams/store'

const db = () => MongoInternals.defaultRemoteCollectionDriver().mongo.db
const requestsCollection = () => db().collection('teamJoinRequests')
const MANAGER_CLAIMS = [CONSTANTS.claims.admin._id, CONSTANTS.claims.canAddUsers._id]

async function isManager(userId, orgId) {
  if (typeof userId !== 'string' || !userId) return false
  const user = await Meteor.users.findOneAsync(userId, { fields: { orgId: 1 } })
  if (!user || user.orgId !== orgId) return false
  // the owner or an admin now (managesTeam), or a member who may add people (the claim gate counts who left a roster)
  return (await managesTeam(userId, orgId)) || AuthManager.userHasClaim(userId, MANAGER_CLAIMS, undefined, { inTeam: orgId })
}

async function managersOf(orgId) {
  const owners = await Meteor.users.find({ orgId, isOrgOwner: true }, { fields: { _id: 1 } }).fetchAsync()
  const admins = await Permissions.find({ orgId, claimId: CONSTANTS.claims.admin._id }, { fields: { userId: 1 } }).fetchAsync()
  const ids = new Set([...owners.map((u) => u._id), ...admins.map((p) => p.userId)])
  // only people still in the team
  const still = await Meteor.users.find({ _id: { $in: [...ids] }, orgId }, { fields: { _id: 1 } }).fetchAsync()
  return still.map((u) => u._id).slice(0, 50)
}

export const joinRequests = createJoinRequests({
  requests: requestsCollection(),
  users: Meteor.users.rawCollection(),
  organizations: Organizations.rawCollection(),
  newId: () => Random.id(),
  io: {
    isManager,
    managersOf,
    requiresSso: async (orgId) => Boolean(await SsoConnections.findOneAsync({ orgId, enabled: true, 'policy.requireSso': true }, { fields: { _id: 1 } })),
    // joining a first team: the account had none and now has this one (an account in another team never moves)
    admit: async (person, orgId) => {
      // back in a team they were in before: names from then do not return (sharing/named-access.mjs)
      const now = await Meteor.users.rawCollection().findOne({ _id: person._id }, { projection: { orgId: 1 } })
      if (!now || now.orgId) return false
      await namedAccess.membershipStarting(person._id, orgId)
      const inNoTeam = { _id: person._id, $or: [{ orgId: { $exists: false } }, { orgId: null }, { orgId: '' }] }
      const member = { $set: { orgId, isOrgOwner: false } }
      const done = await intoTeam(orgId, (session) => Meteor.users.rawCollection().updateOne(inNoTeam, member, { session }))
      if (!done) throw new JoinRequestError('team-deleting', 'This team is being deleted, so nobody can join it.')
      if (!done.modifiedCount) return false
      membersChanged(orgId, { recordedFirst: true })
      return true
    },
    notify: async (managerIds, row, org) => {
      const who = row.name || row.email || 'Someone'
      for (const userId of managerIds) {
        await Messages.insertAsync({
          timestamp: Date.now(),
          userId,
          text: `${who} asked to join ${org?.name || 'your team'}${row.via ? ` from the architecture of ${row.via}` : ''}.`,
          read: false,
          priority: 5,
          type: CONSTANTS.messageTypes.system,
          action: { type: CONSTANTS.messageActionTypes.link, url: '/team?requests=1', toolTip: 'Answer in Manage team' },
        })
      }
    },
    audit: (entry) => audit.record(entry),
  },
})

const asError = (error) => {
  if (error instanceof JoinRequestError) return new Meteor.Error(error.code, error.message)
  return error
}
const wrap = (fn) => async function wrapped(...args) {
  try {
    return await fn.apply(this, args)
  } catch (error) {
    throw asError(error)
  }
}

const text = (value, max = 128) => (typeof value === 'string' && value.length > 0 && value.length <= max ? value : null)

/** The architecture slate anyone with the link opens, with what the viewer bar needs; null for any other. */
async function publicArchitecture(shareId) {
  if (!text(shareId, 80)) return null
  const slate = await Slates.findOneAsync({ shareId }, { fields: { _id: 1, shareId: 1, projectId: 1, orgId: 1, userId: 1 } })
  if (!slate?.projectId) return null
  const found = await projectAccess.slatePublicView(slate)
  if (!found) return null
  const owner = found.ownerId ? await Meteor.users.findOneAsync(found.ownerId, { fields: { orgId: 1 } }) : null
  const drive = await projectAccess.driveOf(slate.projectId)
  const orgId = drive?.orgId || owner?.orgId || null
  const org = orgId ? await Organizations.findOneAsync({ _id: orgId }, { fields: { name: 1 } }) : null
  return { slate, found, org: org ? { _id: org._id, name: org.name || 'the team' } : null }
}

Meteor.methods({
  // Asked only from a slate anyone with the link opens (options.shareId), for that slate's own team: a team
  // with no such slate never gets requests, and the repository named to its managers is the slate's,
  // never one the caller typed.
  [CONSTANTS.methods.joinRequests.request]: wrap(async function request(orgId, options = {}) {
    if (!text(orgId)) throw new Meteor.Error('invalid', 'Which team?')
    const found = await publicArchitecture(options?.shareId)
    if (!found?.org || found.org._id !== orgId) throw new Meteor.Error('closed', 'Ask to join from the team’s architecture page.')
    const via = found.found.repo
    const done = await joinRequests.request(this.userId, orgId, { note: typeof options?.note === 'string' ? options.note : '', via })
    if (via && growthOn()) growth.step({ userId: this.userId, step: 'arch-join-requested', kind: campaignOfRepo(via) }).catch(() => {})
    return done
  }),
  [CONSTANTS.methods.joinRequests.list]: wrap(async function list(orgId) {
    return joinRequests.list(this.userId, text(orgId) || '')
  }),
  [CONSTANTS.methods.joinRequests.decide]: wrap(async function decide(requestId, decision) {
    return joinRequests.decide(this.userId, text(requestId) || '', decision)
  }),
  [CONSTANTS.methods.joinRequests.setOpen]: wrap(async function setOpen(orgId, open) {
    return joinRequests.setOpen(this.userId, text(orgId) || '', open === true)
  }),
  // What the viewer bar shows: the repository, its team and whether this person may ask to join it.
  async [CONSTANTS.methods.architecturePublic.view](shareId) {
    const found = await publicArchitecture(shareId)
    if (!found) return null
    const user = this.userId ? await Meteor.users.findOneAsync(this.userId, { fields: { orgId: 1, isAnonymous: 1 } }) : null
    // Someone signed out (or a guest) is never told whose team keeps it, nor offered to join it
    // (viewerBarAnswer; review 2026-12-06: the bar named the owning team to anyone with the link).
    const join = found.org && user && !user.isAnonymous ? await joinRequests.state(user, found.org._id) : null
    return viewerBarAnswer({ repo: found.found.repo, org: found.org && { id: found.org._id, name: found.org.name }, user, join })
  },
  // A step of the growth funnel on these pages: { step: view|make|join, shareId, source?, campaign?, probe? }.
  async [CONSTANTS.methods.architecturePublic.event](input) {
    if (!growthOn() || !input || typeof input !== 'object') return false
    const step = { view: 'arch-view', make: 'arch-make', join: 'arch-join' }[input.step]
    if (!ARCH_STEPS.includes(step)) return false
    const found = await publicArchitecture(input.shareId)
    if (!found) return false
    const kind = campaignOfRepo(found.found.repo)
    const user = this.userId ? await Meteor.users.findOneAsync(this.userId, { fields: { isAnonymous: 1 } }) : null
    if (user) return growth.step({ userId: this.userId, step, kind })
    return growth.anonymousStep({ step, kind, source: cleanLabel(input.source), campaign: cleanLabel(input.campaign ?? ''), probe: input.probe === true, headers: this.connection?.httpHeaders || {} })
  },
})

function growthOn() {
  return Boolean(Meteor.settings.public?.growth?.on)
}

// asking: a few a minute per connection; the core also caps a day's requests per person and a team's open ones
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.joinRequests.request, connectionId: () => true }, 3, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.joinRequests.request, clientAddress: () => true }, 20, 3600000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.joinRequests.decide, connectionId: () => true }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.joinRequests.list, connectionId: () => true }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.joinRequests.setOpen, connectionId: () => true }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.architecturePublic.view, connectionId: () => true }, 20, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.architecturePublic.event, connectionId: () => true }, 10, 60000)
// a funnel count per network address too: a script opening many connections never inflates it
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.architecturePublic.event, clientAddress: () => true }, 60, 3600000)

Meteor.startup(() => {
  const rows = requestsCollection()
  rows.createIndex({ orgId: 1, status: 1, createdAt: 1 }).catch(() => {})
  rows.createIndex({ userId: 1, createdAt: -1 }).catch(() => {})
  rows.createIndex({ orgId: 1, userId: 1, createdAt: -1 }).catch(() => {})
})
