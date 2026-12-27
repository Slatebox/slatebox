// Connected sign-ins, the server's rules over injected stores (no Meteor import: unit-tested in
// scripts/connect-signin.test.mjs; wired in ./connect.js). What and why: imports/api/common/signin-methods.mjs.
//
// Every method takes the running session as ctx: { userId, connectionId, tokenHash, tokenWhen } — the
// account, the DDP connection, the hash of the login token on that connection (Accounts._getLoginToken)
// and when that token was made. Without a login token on the connection (an API or agent token, a
// script) nothing here runs: an agent never connects or removes how its person signs in.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { PROVIDERS, isSocialService, keepIdentityOnly } from '../../imports/api/common/social-signin.mjs'
import { studentSignInRefusal } from '../../imports/api/common/classroom.mjs'
import {
  CONNECT_MS, CONNECT_REFUSALS, CONNECT_WORDS, connectedProviders, countWaysIn, emptyMistakeAccount, isRecent, maskEmail, mayDisconnect, probeAddress, probeIdentityId, waysIn,
} from '../../imports/api/common/signin-methods.mjs'

export class ConnectError extends Error {
  constructor(code, message) {
    super(message || CONNECT_REFUSALS[code] || code)
    this.name = 'ConnectError'
    this.code = code
  }
}
const fail = (code, message) => { throw new ConnectError(code, message) }

export const hashToken = (value) => createHash('sha256').update(String(value)).digest('base64url')
const sameText = (a, b) => {
  const left = Buffer.from(String(a ?? ''))
  const right = Buffer.from(String(b ?? ''))
  return left.length === right.length && left.length > 0 && timingSafeEqual(left, right)
}
const ageOf = (value, now) => now - (value instanceof Date ? value.getTime() : Number(value))

/** The values an identity id may be stored as (GitHub's is a number in Meteor's services.github.id). */
export function idVariants(id) {
  const out = [id]
  if (typeof id === 'number' && Number.isFinite(id)) out.push(String(id))
  if (typeof id === 'string' && /^\d{1,15}$/.test(id)) out.push(Number(id))
  return out
}
const sameId = (a, b) => a !== undefined && a !== null && b !== undefined && b !== null && String(a) === String(b)

/**
 * deps: {
 *   users: { get(id), byIdentity(service, id) → user | null,
 *            link(userId, service, data, at) → bool       ($set services.<service> only where none is set)
 *            unlink(userId, service, id) → bool           ($unset only while it is still that identity) }
 *   intents: { insert(doc), get(id), capture(id, set) → bool (only before any answer), claim(id) → bool (once),
 *              update(id, set), claimMerge(id) → bool (once) }
 *   confirmations: { put(tokenHash, userId, at), get(tokenHash) → { userId, at } | null }
 *   counts(userId) → { passkeys, apiTokens, slates, projects, presentations, trash, integrations, certificates,
 *                        classes, walletMicros, admin }
 *   configured(service) → bool         ssoOnly() → bool
 *   signInRefusal(user) → message | null   (sso/index.js socialSignInRefusal)
 *   emailLink(user) → bool             (an emailed sign-in link works for this account today)
 *   checkPassword(user, password) → bool
 *   confirmPasskey(ctx, response) → userId   (passkeys core confirm: throws when refused)
 *   removeAccount(userId)              (an empty account, after a merge)
 *   audit(entry)  log(line)  now()  random() → a token
 * }
 */
export function createConnectCore(deps) {
  const {
    users, intents, confirmations, counts, configured, ssoOnly = () => false, signInRefusal = async () => null,
    emailLink = async () => false, checkPassword = async () => false, confirmPasskey = async () => null,
    removeAccount, audit = async () => {}, log = () => {}, now = Date.now,
    random = () => randomBytes(32).toString('base64url'),
  } = deps

  async function member(ctx, { session = true } = {}) {
    if (typeof ctx?.userId !== 'string' || !ctx.userId) fail('sign-in')
    const user = await users.get(ctx.userId)
    if (!user) fail('sign-in')
    if (user.isAnonymous) fail('guest')
    if (user.isDisabled) fail('disabled')
    if (session && (typeof ctx.tokenHash !== 'string' || !ctx.tokenHash)) fail('session')
    return user
  }

  async function recent(ctx, user) {
    const confirmation = ctx.tokenHash ? await confirmations.get(ctx.tokenHash) : null
    const confirmedAt = confirmation && confirmation.userId === user._id ? confirmation.at : null
    return isRecent({ tokenWhen: ctx.tokenWhen, confirmedAt, now: now() })
  }

  async function requireRecent(ctx, user) {
    if (!(await recent(ctx, user))) fail('confirm-first')
  }

  async function ssoRules(user) {
    if (ssoOnly()) fail('sso-only')
    const refusal = await signInRefusal(user)
    if (refusal) fail('sso', refusal)
  }

  // A student account (Slatebox Classes): Google or Microsoft only, 13 and over, while their school allows it.
  function studentRules(user, service) {
    const refusal = studentSignInRefusal(user, service)
    if (refusal) fail('student', refusal)
  }

  async function ways(user) {
    const tally = await counts(user._id)
    return waysIn(user, { passkeys: tally?.passkeys || 0, emailLink: await emailLink(user) })
  }

  /** The intent this session opened, still within its time, or null. */
  function fits(intent, user, ctx) {
    if (!intent || intent.purpose || intent.userId !== user._id) return false
    if (!sameText(intent.tokenHash, ctx.tokenHash)) return false
    return ageOf(intent.createdAt, now()) <= CONNECT_MS
  }

  async function connect(user, service, data) {
    let linked = false
    try {
      linked = await users.link(user._id, service, data, new Date(now()))
    } catch (error) {
      // the unique index on services.<service>.id (accounts-oauth): someone holds it now
      if (error?.code === 11000) fail('busy', CONNECT_WORDS.otherAccount(service, ''))
      throw error
    }
    if (!linked) fail('busy')
    await audit({ action: 'signin.methodConnected', userId: user._id, orgId: user.orgId || null, service })
    log(`${service} connected to account ${user._id}`)
  }

  /**
   * Meteor's oauth package is about to park a provider's answer under `key`. When `key` is an open
   * connection request, keep who the person is on the request (never a token) and return true: the
   * answer is NOT parked, so no login can use it. Anything else: false (park as usual).
   */
  async function capture(key, credential, secret) {
    if (typeof key !== 'string' || !key) return false
    const id = hashToken(key)
    const intent = await intents.get(id)
    if (!intent) return false
    const at = new Date(now())
    const service = credential?.serviceName
    if (!credential || credential instanceof Error || service !== intent.service || !credential.serviceData || typeof secret !== 'string' || !secret) {
      await intents.capture(id, { error: true, returnedAt: at })
      return true
    }
    const data = keepIdentityOnly(service, { ...credential.serviceData })
    if (data.id === undefined || data.id === null || data.id === '') {
      await intents.capture(id, { error: true, returnedAt: at })
      return true
    }
    await intents.capture(id, { identity: data, secretHash: hashToken(secret), returnedAt: at })
    return true
  }

  return {
    /** What Profile › Sign-in shows: the ways in, and each provider set up here (never an id or token). */
    async list(ctx) {
      const user = await member(ctx, { session: false })
      const current = await ways(user)
      const providers = []
      for (const service of Object.keys(PROVIDERS)) {
        const data = user.services?.[service]
        const connected = current.providers.includes(service)
        // a student is shown only what they may link (no button that would only refuse them)
        const isConfigured = !ssoOnly() && !studentSignInRefusal(user, service) && Boolean(await configured(service))
        if (!connected && !isConfigured) continue
        providers.push({
          service,
          name: PROVIDERS[service].name,
          configured: isConfigured,
          connected,
          email: connected ? maskEmail(service === 'github' ? (data.emails || []).find((entry) => entry?.primary)?.email || data.email : data.email) : '',
          connectedAt: connected ? user.signInMethods?.[service]?.connectedAt || null : null,
          removable: connected && mayDisconnect(service, current),
        })
      }
      return {
        password: current.password,
        passkeys: current.passkeys,
        emailLink: current.emailLink,
        sso: current.sso,
        ssoOnly: Boolean(ssoOnly()),
        recent: Boolean(ctx.tokenHash) && await recent(ctx, user),
        providers,
      }
    },

    /** Open a connection request for this account and session: { token } (the OAuth state's credential token). */
    async start(ctx, { service, style = 'popup' } = {}) {
      const user = await member(ctx)
      if (!isSocialService(service)) fail('not-configured')
      await ssoRules(user)
      studentRules(user, service)
      if (!(await configured(service))) fail('not-configured')
      await requireRecent(ctx, user)
      if (connectedProviders(user).includes(service)) fail('already-connected')
      const token = random()
      await intents.insert({
        _id: hashToken(token),
        userId: user._id,
        tokenHash: ctx.tokenHash,
        connectionId: ctx.connectionId || null,
        service,
        style: style === 'redirect' ? 'redirect' : 'popup',
        createdAt: new Date(now()),
      })
      return { token }
    },

    capture,

    /** Finish a connection: { status: 'connected' | 'already' | 'merge-offer', ... }. */
    async finish(ctx, { token, secret } = {}) {
      const user = await member(ctx)
      if (typeof token !== 'string' || !token || typeof secret !== 'string' || !secret) fail('expired')
      const id = hashToken(token)
      const intent = await intents.get(id)
      if (!fits(intent, user, ctx) || !intent.returnedAt || intent.usedAt) fail('expired')
      if (!intent.error && !sameText(intent.secretHash, hashToken(secret))) fail('expired')
      if (!(await intents.claim(id))) fail('expired')
      if (intent.error) fail('provider-error')
      await ssoRules(user)
      studentRules(user, intent.service)
      await requireRecent(ctx, user)
      const service = intent.service
      const data = intent.identity
      const mine = user.services?.[service]?.id
      if (mine !== undefined && mine !== null) {
        if (sameId(mine, data.id)) return { status: 'already', service }
        fail('already-connected', CONNECT_WORDS.differentIdentity(service))
      }
      const owner = await users.byIdentity(service, data.id)
      if (owner && owner._id === user._id) return { status: 'already', service }
      if (owner) {
        const reasons = emptyMistakeAccount(owner, service, await counts(owner._id))
        const email = maskEmail(owner.emails?.[0]?.address)
        if (reasons.length) {
          log(`${service} for account ${user._id} refused: it signs in to account ${owner._id} (${reasons.join(', ')})`)
          fail('other-account', CONNECT_WORDS.otherAccount(service, email))
        }
        await intents.update(id, { mergeWith: owner._id, mergeOfferedAt: new Date(now()) })
        return { status: 'merge-offer', service, email, createdAt: owner.createdAt || null }
      }
      await connect(user, service, data)
      return { status: 'connected', service }
    },

    /** The merge offer accepted: the empty account goes, and the provider is connected here. */
    async merge(ctx, { token } = {}) {
      const user = await member(ctx)
      if (typeof token !== 'string' || !token) fail('expired')
      const id = hashToken(token)
      const intent = await intents.get(id)
      if (!fits(intent, user, ctx) || !intent.mergeWith || !intent.mergeOfferedAt || intent.mergedAt) fail('expired')
      if (ageOf(intent.mergeOfferedAt, now()) > CONNECT_MS) fail('expired')
      await ssoRules(user)
      studentRules(user, intent.service)
      await requireRecent(ctx, user)
      if (!(await intents.claimMerge(id))) fail('expired')
      const service = intent.service
      const data = intent.identity
      if (connectedProviders(user).includes(service)) fail('already-connected', CONNECT_WORDS.differentIdentity(service))
      const other = await users.get(intent.mergeWith)
      if (!other || !sameId(other.services?.[service]?.id, data.id)) fail('expired')
      // checked again: anything made in the empty account since the offer keeps it
      if (emptyMistakeAccount(other, service, await counts(other._id)).length) fail('not-empty')
      if (!(await users.unlink(other._id, service, other.services[service].id))) fail('busy')
      try {
        await connect(user, service, data)
      } catch (error) {
        // put it back where it was: nothing is lost when connecting here fails
        await users.link(other._id, service, other.services[service], other.signInMethods?.[service]?.connectedAt || new Date(now())).catch(() => {})
        throw error
      }
      await removeAccount(other._id)
      await audit({ action: 'account.mergedEmpty', userId: user._id, orgId: user.orgId || null, service, removedId: other._id })
      log(`${service}: empty account ${other._id} removed and its sign-in connected to account ${user._id}`)
      return { status: 'connected', service, merged: true }
    },

    /** Remove a provider, never the last way in. */
    async disconnect(ctx, { service } = {}) {
      const user = await member(ctx)
      if (!isSocialService(service)) fail('not-connected')
      await requireRecent(ctx, user)
      const linked = user.services?.[service]
      if (!linked || linked.id === undefined || linked.id === null) fail('not-connected')
      if (!mayDisconnect(service, await ways(user))) fail('last-way-in')
      if (!(await users.unlink(user._id, service, linked.id))) fail('not-connected')
      // two removals at once (two tabs) each saw the other provider: count again, put this one back if none is left
      const after = await users.get(user._id)
      const left = await ways(after || {})
      if (!after || countWaysIn(left) < 1) {
        await users.link(user._id, service, linked, user.signInMethods?.[service]?.connectedAt || new Date(now())).catch(() => {})
        fail('last-way-in')
      }
      await audit({ action: 'signin.methodRemoved', userId: user._id, orgId: user.orgId || null, service })
      log(`${service} removed from account ${user._id}`)
      return { status: 'removed', service }
    },

    /** Throws 'confirm-first' unless this session signed in, or confirmed it's you, within RECENT_MS. */
    async requireRecent(ctx) {
      const user = await member(ctx)
      if (await recent(ctx, user)) return
      // an account whose only way in is the session it has (a guest who bought Pro, an LMS account): nothing to confirm with
      const current = await ways(user)
      if (!current.password && !current.passkeys && !current.emailLink && !current.sso && !current.providers.length) return
      fail('confirm-first')
    },

    /**
     * A provider's sign-in as proof on the page of an emailed link (confirm-address/core.mjs): { token }, the OAuth
     * state. It is tied to that link and connects nothing. Only a provider that is on the account already is asked for.
     */
    async startProof({ link, user, service, style = 'popup' }) {
      if (!isSocialService(service) || ssoOnly() || !connectedProviders(user).includes(service) || !(await configured(service))) fail('not-configured')
      const token = random()
      await intents.insert({
        _id: hashToken(token), purpose: 'address', link, userId: user._id, tokenHash: null, service,
        style: style === 'redirect' ? 'redirect' : 'popup', createdAt: new Date(now()),
      })
      return { token }
    },

    /** Whether the provider's answer names the identity that is on this account. Used once. */
    async proved({ link, user, token, secret }) {
      if (typeof token !== 'string' || !token || typeof secret !== 'string' || !secret) return false
      const id = hashToken(token)
      const intent = await intents.get(id)
      if (!intent || intent.purpose !== 'address' || !sameText(intent.link, link) || intent.userId !== user._id) return false
      if (intent.usedAt || !intent.returnedAt || intent.error || ageOf(intent.createdAt, now()) > CONNECT_MS) return false
      if (!sameText(intent.secretHash, hashToken(secret))) return false
      if (!(await intents.claim(id))) return false
      return sameId(user.services?.[intent.service]?.id, intent.identity?.id)
    },

    /** "Confirm it's you": a password or a passkey; this session counts as recent for RECENT_MS. */
    async confirm(ctx, { password = null, passkey = null } = {}) {
      const user = await member(ctx)
      if (passkey) {
        const who = await confirmPasskey(ctx, passkey)
        if (who !== user._id) fail('confirm-first', 'That passkey is not one of yours.')
      } else {
        if (!user.services?.password || !(user.services.password.bcrypt || user.services.password.argon2)) fail('no-password')
        if (!password || !(await checkPassword(user, password))) fail('wrong-password')
      }
      await confirmations.put(ctx.tokenHash, user._id, new Date(now()))
      return { recent: true }
    },

    /**
     * The deployed-app check's stand-in provider (connect.js registers it only where probeIdpAllowed says):
     * a made-up answer through capture() when `token` is an open connection request, else parked like a
     * provider's answer for a real login (parkForLogin). → { secret }
     * Only ever about disposable probe accounts: every address is .invalid, the identity's id is a stand-in
     * id ("probe-…", never a real provider's), the caller (if signed in), the connection request's account
     * and whoever already holds that identity all have a probe address. Without that, anyone reaching a
     * test server could park a real person's provider id and sign in as them.
     */
    async probeAnswer({ token, service, data }, { parkForLogin, callerId = null } = {}) {
      if (!isSocialService(service) || typeof token !== 'string' || !token) fail('expired')
      const refuse = () => fail('probe-only', 'Only made-up .invalid identities of probe accounts.')
      const emails = Array.isArray(data?.emails) ? data.emails : []
      const addresses = [data?.email, ...emails.map((entry) => entry?.email)].filter(Boolean)
      if (!addresses.length || !addresses.every(probeAddress) || !probeIdentityId(data?.id)) refuse()
      const isProbe = (user) => Boolean(user) && probeAddress(user.emails?.[0]?.address)
      if (callerId && !isProbe(await users.get(callerId))) refuse()
      const holder = await users.byIdentity(service, data.id)
      if (holder && !isProbe(holder)) refuse()
      const intent = await intents.get(hashToken(token))
      if (intent && !isProbe(await users.get(intent.userId))) refuse()
      const secret = random()
      const credential = { serviceName: service, serviceData: { ...data }, options: { profile: { name: data?.name || '' } } }
      if (await capture(token, credential, secret)) return { secret }
      await parkForLogin(token, credential, secret)
      return { secret }
    },
  }
}
