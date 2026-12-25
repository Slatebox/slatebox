// Continue with Google / GitHub / Microsoft: the Meteor side. The rules are plain modules, unit-tested
// (imports/api/common/social-signin.mjs, ./store.mjs, imports/api/common/microsoft-signin.mjs).
//
// - Meteor's accounts-google and accounts-github, and our 'microsoft' service (./microsoft.js), sign in
//   through Accounts.updateOrCreateUserFromExternalService. Before it links or makes anything:
//     setAdditionalFindUserOnExternalLogin  (./hooks.mjs) an identity no account is linked to yet: the account with
//                                           its verified address (decideSocialAccount), or a new one
//     beforeExternalLogin                   single sign-on first (sso/index.js socialSignInRefusal,
//                                           socialNewAccountRefusal), and only the identity is kept
//                                           of the provider's answer, never a token
//   A refusal throws there, so a refused sign-in never links the provider to the account.
// - Accounts.validateNewUser checks a new account again (SSO, a verified address); onCreateUser
//   (common/accounts.js) gives it the address and the name (socialAccountFields).
// - ServiceConfiguration holds each provider's client id and login style only (Meteor publishes it to
//   every browser: that is how a button knows to show). The secret is sealed in signInProviders
//   (./store.mjs) or comes from the settings or the environment, and is added in memory when Meteor's
//   packages read the configuration.
// - Admin > Sign-in providers (signInProviders.list / .set / .clear), for a server administrator.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { Accounts } from 'meteor/accounts-base'
import { ServiceConfiguration } from 'meteor/service-configuration'
import CONSTANTS from '../../imports/api/common/constants'
import { SlateApiTokens } from '../../imports/api/common/models'
import { OAuth } from 'meteor/oauth'
import { SOCIAL_SERVICES, isSocialService, keepIdentityOnly, socialIdentity } from '../../imports/api/common/social-signin.mjs'
import { loadMasterKey } from '../metering/vault.mjs'
import { isInstanceAdmin } from '../permissions'
import { onceMoreIfTaken } from '../common/once-more.mjs'
import { Passkeys } from '../passkeys/meteor'
import { socialNewAccountRefusal, socialSignInRefusal, ssoOnlyServer } from '../sso'
import { growthStep } from '../growth/meteor'
import { createSignInProviders, serviceConfigurationDoc } from './store.mjs'
import { createSocialHooks } from './hooks.mjs'
import './microsoft'
import './school-answers'
import { captureConnect } from './connect'
import { confirmAddress } from '../confirm-address/host.mjs'

const SignInProviders = new Mongo.Collection('signInProviders')
const log = (line) => console.log(`[sign-in-providers] ${line}`) // eslint-disable-line no-console
// The address Meteor's oauth package sends the provider back to (OAuth._redirectUri: Meteor.absoluteUrl,
// ROOT_URL): the redirect URI the admin page shows must be exactly that one, or the provider refuses it.
const origin = () => String(Meteor.absoluteUrl()).replace(/\/$/, '')

export const signInProviders = createSignInProviders({
  rows: {
    get: (service) => SignInProviders.findOneAsync({ _id: service }),
    all: () => SignInProviders.find({}).fetchAsync(),
    put: (service, doc) => SignInProviders.upsertAsync({ _id: service }, { $set: doc }),
    remove: (service) => SignInProviders.removeAsync({ _id: service }),
  },
  master: loadMasterKey(),
  settings: () => Meteor.settings,
  env: () => process.env,
  origin,
  ssoOnly: ssoOnlyServer,
})

// ---- The client each provider signs in with ----

const configurations = ServiceConfiguration.configurations

/** Writes what browsers may see of each provider (client id, login style) and removes a provider that is off. */
export async function syncServiceConfigurations() {
  for (const service of SOCIAL_SERVICES) {
    const current = await signInProviders.effective(service)
    const doc = serviceConfigurationDoc(service, current)
    try {
      if (doc) await configurations.upsertAsync({ service }, { $set: doc, $unset: { secret: '' } })
      else await configurations.removeAsync({ service })
    } catch (error) {
      // several servers start at once: the unique index on service refuses all but one upsert
      if (error?.code !== 11000) console.error('[sign-in-providers] configuration not written', service, error?.message) // eslint-disable-line no-console
    }
  }
}

// Meteor's packages read the configuration with findOneAsync({ service }): the secret is added here, in
// memory, for our three providers only. Nothing else reads it on the server.
const findConfiguration = configurations.findOneAsync.bind(configurations)
configurations.findOneAsync = async function findWithSecret(selector, ...rest) {
  const doc = await findConfiguration(selector, ...rest)
  if (!doc || !isSocialService(doc.service)) return doc
  const current = await signInProviders.effective(doc.service)
  if (!current?.secret || current.clientId !== doc.clientId) return { ...doc, secret: undefined }
  return { ...doc, secret: current.secret }
}

// Google's hosted domain (hd: the Google Workspace domain that manages the account), which Meteor's
// google-oauth does not keep by default: only a Gmail address or one in its own Workspace domain is one
// Google still vouches for today (decideSocialAccount links on nothing less).
// (accounts-google brings google-oauth in; it is not one of the app's own packages, so it is read from Package.)
const googleFields = globalThis.Package?.['google-oauth']?.Google?.whitelistedFields
if (Array.isArray(googleFields) && !googleFields.includes('hd')) googleFields.push('hd')

// Meteor's oauth package parks the provider's answer in its pending-credentials collection between the
// provider's return and the page's login, unencrypted (no oauth-encryption): tokens included (a GitHub
// token does not expire). Only who the person is is parked for our three providers, never a token.
// A provider's answer to Connect Google / GitHub / Microsoft (Profile › Sign-in, ./connect.js) is never
// parked at all: it is kept (who, never a token) on the signed-in person's connection request, so no
// login, by anyone, can ever use it.
const storePendingCredential = OAuth._storePendingCredential
OAuth._storePendingCredential = async function storeIdentityOnly(key, credential, ...rest) {
  if (await captureConnect(key, credential, rest[0])) return undefined
  if (credential && !(credential instanceof Error) && isSocialService(credential.serviceName)) {
    keepIdentityOnly(credential.serviceName, credential.serviceData)
  }
  return storePendingCredential.call(this, key, credential, ...rest)
}

// ---- Which account a provider's identity signs in to (./hooks.mjs) ----

const hooks = createSocialHooks({
  findUserByEmail: (email) => Accounts.findUserByEmail(email),
  credentialCounts: async (userId) => ({
    apiTokens: await SlateApiTokens.find({ userId, revokedAt: null }).countAsync(),
    passkeys: await Passkeys.find({ userId }).countAsync(),
  }),
  signInRefusal: socialSignInRefusal,
  newAccountRefusal: socialNewAccountRefusal,
  vouched: (userId, email) => confirmAddress.vouched(userId, email),
  refuse: (message) => new Meteor.Error(403, message),
  log,
})
Accounts.setAdditionalFindUserOnExternalLogin(hooks.findUser)
Accounts.beforeExternalLogin(hooks.beforeLogin)
// The same rules for the account about to be inserted, in case anything else makes one from a provider.
Accounts.validateNewUser(hooks.validateNewUser)

// Two first sign-ins at the same moment (two tabs): the later one finds the account the other made (common/once-more.mjs).
const signInFromProvider = Accounts.updateOrCreateUserFromExternalService
Accounts.updateOrCreateUserFromExternalService = function signInOnceMore(...args) {
  return onceMoreIfTaken(() => signInFromProvider.apply(this, args))
}

// After a provider's sign-in: the address the provider verified is verified here too (it linked only
// an account nobody could use yet, or one whose address was already verified), and a new account is
// the funnel's sign-up (counted once per account; the browser's report keeps where it came from).
Accounts.onLogin(async ({ type, user }) => {
  if (!isSocialService(type) || !user?._id) return
  const identity = socialIdentity(type, user.services?.[type] || {})
  if (identity.email && identity.emailAuthoritative) {
    await Meteor.users.updateAsync({ _id: user._id, emails: { $elemMatch: { address: identity.email, verified: { $ne: true } } } },
      { $set: { 'emails.$.verified': true } }).catch(() => {})
  }
  const created = user.createdAt instanceof Date ? user.createdAt.getTime() : 0
  if (user.signedUpWith === type && Date.now() - created < 10 * 60 * 1000) growthStep(user._id, 'signup')
})

// ---- Admin > Sign-in providers ----

async function requireAdmin(userId) {
  if (!userId || !(await isInstanceAdmin(userId))) throw new Meteor.Error(403, 'Only a server administrator can change sign-in providers.')
}
const asMeteorError = (error) => (error instanceof Meteor.Error ? error : new Meteor.Error(error?.code || 'invalid', error?.message || 'Not saved.'))

const M = CONSTANTS.methods.signInProviders
Meteor.methods({
  async [M.list]() {
    await requireAdmin(this.userId)
    return signInProviders.list()
  },
  async [M.set](input) {
    check(input, { service: String, clientId: String, secret: Match.Maybe(String), loginStyle: Match.Maybe(String) })
    await requireAdmin(this.userId)
    try {
      const saved = await signInProviders.set(input, { userId: this.userId })
      await syncServiceConfigurations()
      log(`${saved.service} set by ${this.userId} (${saved.secretFingerprint})`)
      return saved
    } catch (error) {
      throw asMeteorError(error)
    }
  },
  async [M.clear](input) {
    check(input, { service: String })
    await requireAdmin(this.userId)
    try {
      const cleared = await signInProviders.clear(input)
      await syncServiceConfigurations()
      log(`${cleared.service} cleared by ${this.userId}`)
      return cleared
    } catch (error) {
      throw asMeteorError(error)
    }
  },
})

Meteor.startup(() => {
  syncServiceConfigurations().catch((error) => console.error('[sign-in-providers] start', error?.message)) // eslint-disable-line no-console
})
