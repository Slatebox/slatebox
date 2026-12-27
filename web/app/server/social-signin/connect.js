// Connected sign-ins, the Meteor side (the rules: ./connect-core.mjs; why: imports/api/common/signin-methods.mjs).
//
//   signInConnects        one row per connection request: the hash of its token, the account, the hash of the
//                         session's login token, the provider, when; the provider's answer (who, never a token)
//                         once it is back. Used once; cleared after an hour by a TTL index (the rules allow 10 minutes).
//   accountConfirmations  "Confirm it's you": the session's login-token hash, the account, when. TTL 1 hour.
//
// The provider's answer is caught in ./meteor.js's OAuth._storePendingCredential wrap (captureConnect).
// The signInMethods.* methods need a login token on the DDP connection: API and agent tokens (and the
// action registry, MCP and CLI) can never connect or remove a sign-in method. accounts-oauth keeps a unique
// index on services.<service>.id for each provider, so one identity never sits on two accounts.
import { Meteor } from 'meteor/meteor'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { Accounts } from 'meteor/accounts-base'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { OAuth } from 'meteor/oauth'
import { ServiceConfiguration } from 'meteor/service-configuration'
import { SlateApiTokens, SlatePresentations, Slates, Projects, Wallets, Messages, ProviderKeys, AIChoices } from '../../imports/api/common/models'
import { PROVIDERS, SOCIAL_SERVICES } from '../../imports/api/common/social-signin.mjs'
import { CONNECT_METHODS, CONNECT_RATE_LIMITS, PROBE_METHOD, probeAddress, probeIdpAllowed } from '../../imports/api/common/signin-methods.mjs'
import { ConnectError, createConnectCore, idVariants } from './connect-core.mjs'
import { Passkeys, confirmPasskey } from '../passkeys/meteor'
import { socialSignInRefusal, ssoOnlyServer, teamSsoOnly, withLiveLink } from '../sso'
import { verificationMailAvailable } from '../instance/meteor'
import { isInstanceAdmin } from '../permissions'
import { audit } from '../audit/recorder.mjs'
import { SlateTrash } from '../trash/meteor'
import { removeAccountRows } from '../methods/account-rows'
import { JoinedSlates } from '../methods/joined-slates'
import { removePersonalData } from '../profile/meteor'
import { forgetGrowthOf } from '../growth/meteor'
import { projectsCore } from '../projects/meteor'
import { releaseHeldSlates } from '../roster/held-slates-meteor.js'
import { eraseCertificatesWithAccount } from '../learn/student-certificates.mjs'

const SignInConnects = new Mongo.Collection('signInConnects')
const AccountConfirmations = new Mongo.Collection('accountConfirmations')
const raw = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
const log = (line) => console.log(`[connect-sign-in] ${line}`) // eslint-disable-line no-console

const USER_FIELDS = {
  _id: 1, emails: 1, profile: 1, isAnonymous: 1, isDisabled: 1, orgId: 1, pro: 1, signedUpWith: 1, createdAt: 1, signInMethods: 1, classroom: 1,
  'services.password': 1, 'services.sso': 1, 'services.google': 1, 'services.github': 1, 'services.microsoft': 1,
}
// a link to a deleted team's sign-on is no way in: not counted by waysIn, so nobody removes their last real one for it
const getUser = async (id) => { const user = await Meteor.users.findOneAsync({ _id: id }, { fields: USER_FIELDS }); return user && withLiveLink(user) }
const nameOf = (service) => PROVIDERS[service]?.name || service
// The driver's findOneAndUpdate answers the document or { value } depending on its version.
const updatedOne = (result) => Boolean(result && (result.value !== undefined ? result.value : result))

/** An account with nothing in it, made by a provider by mistake: removed as users.delete removes one. */
async function removeEmptyAccount(userId) {
  // certificates moved to it from a class account go with it, while it is still there (learn/student-certificates.mjs)
  await eraseCertificatesWithAccount(await Meteor.users.findOneAsync({ _id: userId }, { fields: { _id: 1, classroom: 1 } }))
  // the class slates it only holds for someone who left a school's roster are not its own: never deleted with it
  await releaseHeldSlates(userId)
  await removeAccountRows(userId)
  await JoinedSlates.removeAsync(userId)
  await Messages.removeAsync({ userId })
  await ProviderKeys.removeAsync({ ownerType: 'user', ownerId: userId })
  await AIChoices.removeAsync({ _id: 'user:' + userId })
  await removePersonalData(userId)
  await forgetGrowthOf(userId)
  // its shares in other people's projects, by the project rule (users.delete does the same)
  await projectsCore.personGone(userId)
  // its sessions end with it: Meteor closes every connection watching a removed login token
  await Meteor.users.removeAsync({ _id: userId })
}

export const connectCore = createConnectCore({
  users: {
    get: getUser,
    byIdentity: (service, id) => Meteor.users.findOneAsync({ [`services.${service}.id`]: { $in: idVariants(id) } }, { fields: USER_FIELDS }),
    async link(userId, service, data, at) {
      const set = { [`signInMethods.${service}.connectedAt`]: at }
      for (const [key, value] of Object.entries(data)) set[`services.${service}.${key}`] = value
      const changed = await Meteor.users.updateAsync({ _id: userId, isAnonymous: { $ne: true }, [`services.${service}.id`]: { $exists: false } }, { $set: set })
      return changed === 1
    },
    async unlink(userId, service, id) {
      const changed = await Meteor.users.updateAsync({ _id: userId, [`services.${service}.id`]: id }, { $unset: { [`services.${service}`]: '', [`signInMethods.${service}`]: '' } })
      return changed === 1
    },
  },
  intents: {
    insert: (doc) => SignInConnects.insertAsync(doc),
    get: (id) => SignInConnects.findOneAsync({ _id: id }),
    capture: async (id, set) => updatedOne(await SignInConnects.rawCollection().findOneAndUpdate({ _id: id, returnedAt: { $exists: false } }, { $set: set })),
    claim: async (id) => updatedOne(await SignInConnects.rawCollection().findOneAndUpdate({ _id: id, usedAt: { $exists: false } }, { $set: { usedAt: new Date() } })),
    update: (id, set) => SignInConnects.updateAsync({ _id: id }, { $set: set }),
    claimMerge: async (id) => updatedOne(await SignInConnects.rawCollection().findOneAndUpdate({ _id: id, mergedAt: { $exists: false } }, { $set: { mergedAt: new Date() } })),
  },
  confirmations: {
    put: (tokenHash, userId, at) => AccountConfirmations.upsertAsync({ _id: tokenHash }, { $set: { userId, at } }),
    get: (tokenHash) => AccountConfirmations.findOneAsync({ _id: tokenHash }),
  },
  async counts(userId) {
    const [passkeys, apiTokens, slates, projects, presentations, trash, integrations, certificates, classes, wallet, admin] = await Promise.all([
      Passkeys.find({ userId }).countAsync(),
      SlateApiTokens.find({ userId, revokedAt: null }).countAsync(),
      Slates.find({ userId }).countAsync(),
      Projects.find({ ownerId: userId }).countAsync(),
      SlatePresentations.find({ userId }).countAsync(),
      SlateTrash.find({ userId }).countAsync(),
      raw('integrations').countDocuments({ ownerId: userId }),
      // both end with the account: certificates moved here from a class account, and the class lists it runs
      raw('learnCertificates').countDocuments({ 'learner.userId': userId }),
      raw('rosterConnections').countDocuments({ $or: [{ ownerUserId: userId }, { adminUserIds: userId }] }),
      Wallets.findOneAsync({ _id: 'user:' + userId }, { fields: { balanceMicros: 1 } }),
      isInstanceAdmin(userId),
    ])
    return { passkeys, apiTokens, slates, projects, presentations, trash, integrations, certificates, classes, walletMicros: wallet?.balanceMicros || 0, admin: Boolean(admin) }
  },
  configured: async (service) => Boolean((await ServiceConfiguration.configurations.findOneAsync({ service }))?.clientId),
  ssoOnly: ssoOnlyServer,
  signInRefusal: socialSignInRefusal,
  async emailLink(user) {
    const first = user?.emails?.[0]
    if (!first?.address || first.verified !== true || !verificationMailAvailable() || ssoOnlyServer()) return false
    return !(await teamSsoOnly(user))
  },
  async checkPassword(user, password) {
    const full = await Meteor.users.findOneAsync({ _id: user._id }, { fields: { _id: 1, services: 1 } })
    const result = await Accounts._checkPasswordAsync(full, password) // eslint-disable-line no-underscore-dangle
    return !result?.error
  },
  confirmPasskey: (ctx, response) => confirmPasskey({ userId: ctx.userId, connectionId: ctx.connectionId }, response),
  removeAccount: removeEmptyAccount,
  async audit({ action, service, removedId = null }) {
    const details = { method: nameOf(service) }
    if (action === 'account.mergedEmpty') await audit.record({ action, target: { type: 'person', id: removedId }, details })
    else await audit.record({ action, details })
  },
  log,
})

/** For ./meteor.js's OAuth._storePendingCredential wrap: true when the answer belonged to a connection request. */
export const captureConnect = (key, credential, secret) => connectCore.capture(key, credential, secret)

// The running session: the account, the connection, the hash of the login token on it and when it was made.
export async function sessionOf(invocation) {
  const connectionId = invocation.connection?.id || null
  const tokenHash = connectionId ? Accounts._getLoginToken(connectionId) : null // eslint-disable-line no-underscore-dangle
  let tokenWhen = null
  if (tokenHash && invocation.userId) {
    const user = await Meteor.users.findOneAsync({ _id: invocation.userId }, { fields: { 'services.resume.loginTokens.hashedToken': 1, 'services.resume.loginTokens.when': 1 } })
    tokenWhen = (user?.services?.resume?.loginTokens || []).find((entry) => entry?.hashedToken === tokenHash)?.when || null
  }
  return { userId: invocation.userId, connectionId, tokenHash: tokenHash || null, tokenWhen }
}

const asMeteorError = (error) => (error instanceof ConnectError ? new Meteor.Error(error.code, error.message) : error)
const run = async (fn) => { try { return await fn() } catch (error) { throw asMeteorError(error) } }
const services = Match.Where((value) => typeof value === 'string' && SOCIAL_SERVICES.includes(value))
const passkeyAnswer = Match.ObjectIncluding({ id: String, rawId: String, type: String, response: Object })

// Not in the action registry, the API, MCP or the CLI, on purpose: only the person, in their own browser
// session, changes how they sign in (sessionOf needs a login token on the connection).
Meteor.methods({
  async [CONNECT_METHODS.list]() {
    return run(async () => connectCore.list(await sessionOf(this)))
  },
  async [CONNECT_METHODS.start](opts) {
    check(opts, { service: services, style: Match.Maybe(Match.OneOf('popup', 'redirect')) })
    return run(async () => connectCore.start(await sessionOf(this), opts))
  },
  async [CONNECT_METHODS.finish](opts) {
    check(opts, { token: String, secret: String })
    return run(async () => connectCore.finish(await sessionOf(this), opts))
  },
  async [CONNECT_METHODS.merge](opts) {
    check(opts, { token: String })
    return run(async () => connectCore.merge(await sessionOf(this), opts))
  },
  async [CONNECT_METHODS.disconnect](opts) {
    check(opts, { service: services })
    return run(async () => connectCore.disconnect(await sessionOf(this), opts))
  },
  async [CONNECT_METHODS.confirm](opts) {
    check(opts, Match.OneOf({ password: Match.OneOf(String, { digest: String, algorithm: String }) }, { passkey: passkeyAnswer }))
    return run(async () => connectCore.confirm(await sessionOf(this), opts))
  },
})

for (const [name, count, interval] of CONNECT_RATE_LIMITS) {
  DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, count, interval)
  DDPRateLimiter.addRule({ type: 'method', name, userId: () => true }, count, interval)
}

// ---- The deployed-app check's stand-in provider: a test server only (SLATEBOX_PROBE_IDP=1, never app.slatebox.com) ----
// op 'answer': a made-up provider answer (.invalid addresses, a "probe-…" id), through the same path as a provider's
//   return (an open connection request of a .invalid account, or parked for a real login of a .invalid account).
// op 'age': this .invalid session's sign-in moved back 20 minutes, so "Confirm it's you" is asked.
if (probeIdpAllowed({ env: process.env, rootUrl: Meteor.absoluteUrl() })) {
  log('probe provider ON (SLATEBOX_PROBE_IDP): .invalid addresses only')
  const parkForLogin = (token, credential, secret) => OAuth._storePendingCredential(token, credential, secret) // eslint-disable-line no-underscore-dangle
  Meteor.methods({
    async [PROBE_METHOD](opts) {
      check(opts, Match.OneOf(
        { op: 'answer', token: String, service: services, data: Object },
        { op: 'age' },
      ))
      if (opts.op === 'age') {
        const session = await sessionOf(this)
        const user = session.userId && await getUser(session.userId)
        if (!user || !probeAddress(user.emails?.[0]?.address) || !session.tokenHash) throw new Meteor.Error(403, 'Not for this account.')
        await Meteor.users.updateAsync({ _id: user._id, 'services.resume.loginTokens.hashedToken': session.tokenHash }, { $set: { 'services.resume.loginTokens.$.when': new Date(Date.now() - 20 * 60 * 1000) } })
        await AccountConfirmations.removeAsync({ _id: session.tokenHash })
        return true
      }
      // .invalid addresses, a "probe-…" id, and only probe accounts on every side (connect-core.mjs probeAnswer)
      return run(() => connectCore.probeAnswer(opts, { parkForLogin, callerId: this.userId || null }))
    },
  })
  DDPRateLimiter.addRule({ type: 'method', name: PROBE_METHOD, connectionId: () => true }, 20, 60_000)
}

Meteor.startup(async () => {
  await Promise.all([
    SignInConnects.rawCollection().createIndex({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 }),
    AccountConfirmations.rawCollection().createIndex({ at: 1 }, { expireAfterSeconds: 60 * 60 }),
  ]).catch((error) => console.error('[connect-sign-in] indexes', error?.message)) // eslint-disable-line no-console
})
