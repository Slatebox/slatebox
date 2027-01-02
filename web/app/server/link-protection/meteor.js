// The Meteor side of link protection (core.mjs): its two collections, the service on the real
// stores, and the visitor's two methods: what stands at a link (slateAccess.linkGate) and entering
// its password (slateAccess.unlockLink), both rate limited per connection and per account.
// Setting a password or an end date is the action invites.protect (actions/slate-protect-invite.mjs).
import { Meteor } from 'meteor/meteor'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { SlateAccess, Slates } from '../../imports/api/common/models'
import { slateProjectRoleOf } from '../projects/access-meteor'
import { createLinkProtection } from './core.mjs'
import { createWrongPasswords } from './wrong-tries.mjs'

// A protected link's password hash (scrypt), by grant id: never published, never on the grant.
export const SlateLinkSecrets = new Mongo.Collection('slateLinkSecrets')
// Who entered which link password (its stamp): a new password makes these stale.
export const SlateLinkUnlocks = new Mongo.Collection('slateLinkUnlocks')

export const linkProtection = createLinkProtection({
  slates: Slates.rawCollection(),
  grants: SlateAccess.rawCollection(),
  secrets: SlateLinkSecrets.rawCollection(),
  unlocks: SlateLinkUnlocks.rawCollection(),
  projectRoleOf: (board, user, { token = false } = {}) => slateProjectRoleOf(board, user, { token }),
  // (asked for here: whoever says who opens a slate asks this file for its link)
  mayOpen: async (principal, shareId) => (await import('../teams/opens-meteor')).opensPlace(principal, { shareId }),
  withTransaction: (action) =>
    MongoInternals.defaultRemoteCollectionDriver().mongo.client.withSession((session) => session.withTransaction(() => action(session))),
})

// The slate rule's doors ask this (common/slate-open-role.mjs, common/slate-access.js, native saves).
export const isLinkUnlocked = (grant, user) => linkProtection.isUnlocked(grant, user)

const asMeteorError = (error) => (error?.code && error?.status ? new Meteor.Error(error.code, error.message) : error)

const countingWrong = createWrongPasswords({ tooMany: () => new Meteor.Error('too-many-requests', 'Too many wrong passwords from your network. Wait a while and try again.') })

Meteor.methods({
  async [CONSTANTS.methods.slateAccess.linkGate](key) {
    if (typeof key !== 'string') return { gate: null }
    const user = this.userId ? { _id: this.userId } : null
    return linkProtection.gate(key, user)
  },
  async [CONSTANTS.methods.slateAccess.unlockLink]({ key, password } = {}) {
    if (typeof key !== 'string' || typeof password !== 'string') throw new Meteor.Error('invalid-request', 'Enter the password.')
    try {
      return await countingWrong(this.connection?.clientAddress, () => linkProtection.unlock(key, this.userId ? { _id: this.userId } : null, password))
    } catch (error) {
      throw asMeteorError(error)
    }
  },
})

// Guessing a password is slow: five tries a minute per connection, ten an hour per account, thirty wrong ones
// an hour per network address (wrong-tries.mjs; tries of any kind, 600: ten classes of 35 and some over); and each link takes LINK_TRIES_PER_HOUR wrong ones from everyone
// together (core.mjs), however many accounts and connections they come from.
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slateAccess.unlockLink, connectionId: () => true }, 5, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slateAccess.unlockLink, userId: (id) => Boolean(id) }, 10, 3600000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slateAccess.unlockLink, clientAddress: () => true }, 600, 3600000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slateAccess.linkGate, connectionId: () => true }, 30, 60000)

Meteor.startup(async () => {
  await SlateLinkUnlocks.rawCollection().createIndex({ grantId: 1 })
  await SlateLinkSecrets.rawCollection().createIndex({ slateId: 1 })
})
