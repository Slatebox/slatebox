// Admin > Sign-in providers: the OAuth client each provider (Google, GitHub, Microsoft) signs people in
// with. One signInProviders document per provider (_id: the provider):
//   clientId           public, kept as text
//   secret             the client secret, sealed with the vault (metering/vault.mjs, the server's
//                      SLATEBOX_KEY_ENCRYPTION_KEY) and bound to its provider; never returned
//   secretFingerprint  which secret it is (sha256:12345678…WXYZ), the only thing anyone sees of it
//   loginStyle         'auto' (popup on a computer, redirect on a phone or installed app), 'popup' or 'redirect'
//   updatedAt, updatedBy
// What is saved here wins over the settings file and the environment (imports/api/common/social-signin.mjs
// configuredOutsideAdmin), which a self-hosted server may use instead. Clearing it goes back to them.
//
// Meteor's packages read a provider's client from ServiceConfiguration (meteor_accounts_loginServiceConfiguration).
// That collection only ever holds the client id and login style (Meteor publishes it to every browser, which is
// how a button knows to show); the secret is added in memory when the server reads it (meteor.js).
//
// Pure apart from the injected rows, master key and clock: unit-tested in scripts/social-signin.test.mjs.
import { open as openSecret, seal } from '../metering/vault.mjs'
import { keyFingerprint } from '../ai-control/keys.mjs'
import { ownSignInProblem } from '../metering/key-box.mjs'
import { LOGIN_STYLES, PROVIDERS, SOCIAL_SERVICES, clientIdProblem, configuredOutsideAdmin, envNamesFor, redirectUriFor } from '../../imports/api/common/social-signin.mjs'

export const CACHE_MS = 5000
export const NO_MASTER = 'Set SLATEBOX_KEY_ENCRYPTION_KEY on this server to store client secrets here.'
const ownerOf = (service) => ({ ownerType: 'server', ownerId: 'sign-in-provider', provider: service })

const refuse = (message) => Object.assign(new Error(message), { status: 400, code: 'invalid' })

/**
 * deps: {
 *   rows      { get(service), all(), put(service, doc), remove(service) }
 *   master    the vault master key (loadMasterKey) or null
 *   settings() → Meteor.settings (server side)   env() → process.env
 *   origin()  → this Slatebox's public address
 *   ssoOnly() → true under "SSO only": no provider signs in at all
 *   now?(), cacheMs?
 * }
 */
export function createSignInProviders({ rows, master, settings = () => ({}), env = () => ({}), origin = () => '', ssoOnly = () => false, now = () => Date.now(), cacheMs = CACHE_MS }) {
  let cache = null
  const docs = async () => {
    if (cache && now() - cache.at < cacheMs) return cache.byService
    const byService = {}
    for (const doc of await rows.all()) if (SOCIAL_SERVICES.includes(doc?._id)) byService[doc._id] = doc
    cache = { at: now(), byService }
    return byService
  }
  const drop = () => { cache = null }

  const unsealed = (doc) => {
    if (!doc?.secret || !master) return null
    try { return openSecret({ master, owner: ownerOf(doc._id), cipher: doc.secret }) } catch { return null }
  }

  /** The client a provider signs in with now, secret included (server only), or null when it is not set up. */
  async function effective(service) {
    if (!SOCIAL_SERVICES.includes(service) || ssoOnly()) return null
    const doc = (await docs())[service]
    if (doc?.clientId && doc.secret) {
      const secret = unsealed(doc)
      return { clientId: doc.clientId, secret, loginStyle: LOGIN_STYLES.includes(doc.loginStyle) ? doc.loginStyle : 'auto', source: 'admin', secretUnreadable: !secret }
    }
    return configuredOutsideAdmin(service, settings(), env())
  }

  /** What an administrator sees: never a secret, only which one it is. */
  async function list() {
    const all = await docs()
    return {
      ssoOnly: Boolean(ssoOnly()),
      canStoreSecrets: Boolean(master),
      providers: await Promise.all(SOCIAL_SERVICES.map(async (service) => {
        const doc = all[service]
        const outside = configuredOutsideAdmin(service, settings(), env())
        const admin = Boolean(doc?.clientId && doc.secret)
        const secretUnreadable = admin && !unsealed(doc)
        return {
          service,
          name: PROVIDERS[service].name,
          console: PROVIDERS[service].console,
          redirectUri: redirectUriFor(origin(), service),
          on: !ssoOnly() && (admin ? !secretUnreadable : Boolean(outside)),
          source: admin ? 'admin' : outside ? outside.source : 'none',
          clientId: admin ? doc.clientId : outside?.clientId || null,
          secretFingerprint: admin ? doc.secretFingerprint || null : outside ? keyFingerprint(outside.secret) : null,
          secretUnreadable,
          loginStyle: admin ? (LOGIN_STYLES.includes(doc.loginStyle) ? doc.loginStyle : 'auto') : outside?.loginStyle || 'auto',
          envNames: envNamesFor(service),
          updatedAt: admin ? doc.updatedAt || null : null,
          updatedBy: admin ? doc.updatedBy || null : null,
        }
      })),
    }
  }

  /**
   * Save a provider's client. input: { service, clientId, secret?, loginStyle? }. The secret may be left
   * out to keep the saved one, only while the client id stays the same (a secret belongs to its client).
   */
  async function set(input, { userId }) {
    const service = input?.service
    if (!SOCIAL_SERVICES.includes(service)) throw refuse('Choose Google, GitHub or Microsoft.')
    if (ssoOnly()) throw refuse('This Slatebox signs in with single sign-on only: other providers stay off.')
    if (!master) throw refuse(NO_MASTER)
    const clientId = typeof input.clientId === 'string' ? input.clientId.trim() : ''
    const problem = clientIdProblem(service, clientId)
    if (problem) throw refuse(problem)
    const loginStyle = input.loginStyle === undefined ? undefined : input.loginStyle
    if (loginStyle !== undefined && !LOGIN_STYLES.includes(loginStyle)) throw refuse('Choose automatic, popup or redirect.')
    const secret = typeof input.secret === 'string' ? input.secret.trim() : ''
    if (secret && (secret.length > 500 || /\s/.test(secret))) throw refuse('That does not look like a client secret.')
    if (secret && secret === clientId) throw refuse('The client secret is not the client id.')
    const before = await rows.get(service)
    const keep = !secret && before?.secret && before.clientId === clientId
    if (!secret && !keep) throw refuse('Enter the client secret.')
    const own = await ownSignInProblem(userId, [{ value: input.secret, label: 'client secret' }])
    if (own) throw refuse(own)
    const doc = {
      clientId,
      secret: keep ? before.secret : seal({ master, owner: ownerOf(service), plaintext: secret }),
      secretFingerprint: keep ? before.secretFingerprint : keyFingerprint(secret),
      loginStyle: loginStyle ?? (LOGIN_STYLES.includes(before?.loginStyle) ? before.loginStyle : 'auto'),
      updatedAt: new Date(now()),
      updatedBy: userId || null,
    }
    await rows.put(service, doc)
    drop()
    return { service, clientId, secretFingerprint: doc.secretFingerprint, loginStyle: doc.loginStyle }
  }

  async function clear(input) {
    const service = input?.service
    if (!SOCIAL_SERVICES.includes(service)) throw refuse('Choose Google, GitHub or Microsoft.')
    await rows.remove(service)
    drop()
    return { service }
  }

  return { effective, list, set, clear, drop }
}

/**
 * What ServiceConfiguration holds for a provider (published to every browser): its client id and login
 * style, never the secret. null: the provider has no document there (no button). A provider whose saved
 * secret cannot be read here (stored under another SLATEBOX_KEY_ENCRYPTION_KEY) gets no button either:
 * its sign-in could only fail (no dead controls).
 * Meteor's own loginStyle is 'popup' or 'redirect'; the page picks per device from slateboxLoginStyle.
 */
export function serviceConfigurationDoc(service, current) {
  if (!current?.clientId || !current.secret) return null
  return {
    service,
    clientId: current.clientId,
    loginStyle: current.loginStyle === 'redirect' ? 'redirect' : 'popup',
    slateboxLoginStyle: current.loginStyle || 'auto',
  }
}
