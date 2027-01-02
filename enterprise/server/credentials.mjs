// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The sign-in vault: one row per (person, agent server address), holding what that server issued
// to that person. Access and refresh tokens, pasted keys and registration secrets are sealed with
// AES-256-GCM by the app's own vault (web/app/server/metering/vault.mjs) under the app's master
// key (SLATEBOX_KEY_ENCRYPTION_KEY, never generated here). The additional data binds each sealed
// value to its owner, address, issuer and field, so a value copied to another row, person or
// server does not open.
//
// Tokens never leave this module except to the session that calls the server they were issued
// for. They never reach a browser, the model, an exec script, a publication or a log line.
//
// Refresh is lazy and runs under a lease (claim the row for leaseMs), so two app processes never
// both spend a rotating refresh token. A refused refresh (invalid_grant) marks the sign-in as
// needed and stops: no retry loop.
//
// A sign-in made through Slatebox Cloud Connect (via 'connect', enterprise/server/connect) holds an
// access token only: its refresh token stays on Cloud, sealed with a key this server keeps
// (grantKey, sealed here like any field, and sent to Cloud with each renewal and revoke). Renewing and revoking it go through Cloud (connect.refresh,
// connect.revoke); when Cloud can't be reached the sign-in is renewing, never needs_sign_in, and is
// tried again with backoff.
import { randomBytes, createHash } from 'node:crypto'
import { open, seal } from '/server/metering/vault.mjs'
import { refreshTokens, revocationOf, revokesAccessOnly, revokeToken } from './oauth.mjs'
import { CONNECT_LIMITS } from '/imports/api/common/connect-protocol.mjs'

export const VAULT_LIMITS = Object.freeze({ refreshAheadMs: 60000, leaseMs: 30000, waitStepMs: 200 })

export class SignInNeeded extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'SignInNeeded'
    this.code = code
  }
}

/** Its person has yet to look at what is on the account (server/account-review). */
export const HELD = 'This waits until you have looked at what is on your account.'

/** The row id for a person and an address (stable; not a secret). */
const hostOf = (url) => {
  try {
    return new URL(url).host
  } catch {
    return null
  }
}

export const credentialId = (userId, address) => 'k' + createHash('sha256').update(`${userId}\n${address}`).digest('hex').slice(0, 32)

// A revoke kept for later is sealed to its grant alone (it outlives the sign-in's row).
const pendingOwner = (grantId) => ({ ownerType: 'connect-revoke', ownerId: grantId, provider: 'grantKey' })
const ownerOf = (doc, field) => ({ ownerType: 'mcp', ownerId: doc.ownerId, provider: `${doc.address}|${doc.issuer}|${field}` })

/**
 * store: { get(id), put(doc), update(id, set, match) -> how many rows changed (match: only where these fields stand,
 *          null for one that is missing), claim(id, leaseId, until, now) -> bool,
 *          release(id, leaseId), remove(id) }
 * master: loadMasterKey() result (null: sign-in servers are not offered)
 * fetch: the guarded sign-in fetch; secretFor(registration) -> the pre-registered app's secret (or a
 *   promise of it), asked on every refresh and revocation (Admin › AI control › Integration apps or settings)
 * log: (entry) -> void, told when a server did not confirm a revocation: hosts and a reason only,
 *   never a token, a secret or the server's words
 */
// connect: { refresh({ grantId, grantKey }) → { accessToken, expiresAt, scopes }, revoke({ grantId, grantKey }) → boolean,
//   forget({ grantId }) → boolean }: Slatebox Cloud Connect's hand-off (enterprise/server/connect/refresh.mjs), or null where it is off
// pendingRevokes: { put(doc), list(), remove(id), update(id, set) }: a connection made through Cloud
//   and removed here while Cloud could not be reached keeps its grantKey (sealed) there, and the
//   revoke is tried again (retryConnectRevokes); after pendingRevokeDays Cloud is told to forget it.
export const CONNECT_RENEW_BACKOFF_MS = Object.freeze([30_000, 60_000, 120_000, 300_000, 600_000])
// Cloud's answers that end a renewal for good: sign in again (the vendor refused, the grant is gone,
// this server was removed, the key or the hand-off does not open, the vendor is no longer offered).
const CONNECT_SIGN_IN_AGAIN = new Set(['invalid_grant', 'grant_not_found', 'install_revoked', 'bad_grant_key', 'bad_handoff', 'vendor_not_eligible'])
// Cloud's answers that end a revoke for good: nothing left there to end.
const CONNECT_REVOKE_DONE = new Set(['grant_not_found', 'install_revoked', 'not_paired'])

// held(userId): whether what this account has connected stands still: true, or the words that say why (a student account).
//   Its sign-ins give no token then, whoever or whatever asks. Ending one still works.
// refusedTo(userId): the words that say why this account keeps no sign-in at all, or null: nothing is saved for it.

// A scope compared plainly: a resource's address prefix dropped (https://graph.microsoft.com/Files.Read.All), lowercase.
const bareScope = (scope) => String(scope || '').trim().replace(/^https?:\/\/[^/\s]+\//i, '').toLowerCase().slice(0, 200)

export function createVault({ store, master, fetch, secretFor = () => null, log = () => {}, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), leaseMs = VAULT_LIMITS.leaseMs, connect = null, pendingRevokes = null, held = async () => false, refusedTo = async () => null }) {
  const available = () => Boolean(master)
  const sealField = (doc, field, value) => (value ? seal({ master, owner: ownerOf(doc, field), plaintext: value }) : null)
  // A value sealed under another master key, or moved to another row, does not open: sign in again.
  const openField = (doc, field) => {
    if (!doc[field]) return null
    try {
      return open({ master, owner: ownerOf(doc, field), cipher: doc[field] })
    } catch {
      throw new SignInNeeded('needs_sign_in', 'Sign in again to keep using this agent.')
    }
  }
  const openQuietly = (doc, field) => {
    try {
      return openField(doc, field)
    } catch {
      return null
    }
  }

  async function clientOf(doc) {
    const reg = doc.registration || {}
    const secret = reg.kind === 'preregistered' ? await secretFor(reg) : reg.clientSecret ? openField(doc, 'clientSecret') : null
    return { clientId: reg.clientId, ...(secret && { clientSecret: secret }) }
  }

  /** Stores what a server issued. tokens: { accessToken, refreshToken?, expiresAt?, scopes? }. */
  async function save({ userId, address, resource, issuer, kind, registration = null, server = null, tokens, via = null }) {
    if (!master) throw new SignInNeeded('vault_off', 'Agents that need sign-in are not available on this server.')
    const refused = await refusedTo(userId)
    if (refused) throw new SignInNeeded('classroom_blocked', refused)
    const base = { _id: credentialId(userId, address), ownerId: userId, address, resource, issuer: issuer || 'key', kind }
    const throughCloud = via && via.kind === 'connect' && typeof via.grantId === 'string' && typeof via.grantKey === 'string'
    const doc = {
      ...base,
      ...(throughCloud && { via: 'connect', grantId: via.grantId, grantKey: sealField(base, 'grantKey', via.grantKey), vendor: via.vendor || null, renewAttempts: 0, renewAt: null }),
      registration: registration && { kind: registration.kind, clientId: registration.clientId, ...(registration.provider && { provider: registration.provider }) },
      server: server && {
        issuer: server.issuer,
        tokenEndpoint: server.tokenEndpoint,
        ...(server.revocationEndpoint && { revocationEndpoint: server.revocationEndpoint }),
        ...(server.revocation && { revocation: server.revocation }),
        ...(server.tokenAccept && { tokenAccept: server.tokenAccept }),
        ...(server.noResource && { noResource: true }),
        ...(server.tokenAuth && { tokenAuth: server.tokenAuth }),
        ...(server.tokenBody && { tokenBody: server.tokenBody }),
        // Microsoft's identity platform (v2) wants the scopes again on a refresh: a native Microsoft
        // Graph sign-in names them here (microsoft/graph.mjs), the same ones it was granted.
        ...(Array.isArray(server.refreshScopes) && server.refreshScopes.length && { refreshScopes: server.refreshScopes.slice(0, 24).map((scope) => String(scope).slice(0, 200)) }),
        // Every scope a renewal may come back with (microsoft/graph.mjs): one more and the sign-in is
        // dropped (an admin approved more for the app since the person connected).
        ...(Array.isArray(server.allowedScopes) && server.allowedScopes.length && { allowedScopes: server.allowedScopes.slice(0, 24).map((scope) => bareScope(scope)) }),
      },
      access: sealField(base, 'access', tokens.accessToken),
      refresh: sealField(base, 'refresh', tokens.refreshToken),
      clientSecret: registration?.kind !== 'preregistered' ? sealField(base, 'clientSecret', registration?.clientSecret) : null,
      expiresAt: tokens.expiresAt ? new Date(tokens.expiresAt) : null,
      scopes: tokens.scopes || [],
      status: 'ok',
      lease: null,
      // this sign-in and no other: what an older one's renewal brings back later is not written over it (standing)
      signInId: randomBytes(9).toString('hex'),
      createdAt: new Date(now()),
      updatedAt: new Date(now()),
    }
    await store.put(doc)
    return { credentialId: doc._id, kind, issuer: doc.issuer }
  }

  /** What anyone may know about a sign-in: never a token. */
  async function describe(userId, address) {
    const doc = await store.get(credentialId(userId, address))
    if (!doc) return null
    return { kind: doc.kind, issuer: doc.issuer, status: doc.status, scopes: doc.scopes || [] }
  }

  /** Which sign-in stands there, as an id that says nothing else and changes when it is made anew; null without one. */
  async function signInOf(userId, address) {
    const doc = await store.get(credentialId(userId, address))
    if (!doc || doc.status === 'needs_sign_in') return null
    return `${doc.signInId ?? (doc.createdAt ? new Date(doc.createdAt).getTime() : 'first')}`
  }

  const fresh = (doc) => !doc.expiresAt || new Date(doc.expiresAt).getTime() - now() > VAULT_LIMITS.refreshAheadMs

  /** Writes what became of this sign-in, while it is still the one kept: false when it was ended, or made anew, meanwhile. */
  async function standing(doc, set) {
    const changed = await store.update(doc._id, set, { signInId: doc.signInId ?? null })
    return changed !== 0 && changed !== false
  }
  // Another sign-in took this one's place while it was renewed (the same person, perhaps another account): its token, never the old one's.
  async function newerToken(doc) {
    const current = await store.get(doc._id)
    if (!current || current.status === 'needs_sign_in') throw new SignInNeeded('needs_sign_in', 'Sign in again to keep using this agent.')
    if (fresh(current)) return openField(current, 'access')
    throw new SignInNeeded('busy', 'This agent\'s sign-in is being renewed. Try again in a moment.')
  }

  async function needsSignIn(doc) {
    if (!(await standing(doc, { status: 'needs_sign_in', access: null, refresh: null, lease: null, updatedAt: new Date(now()) }))) return newerToken(doc)
    throw new SignInNeeded('needs_sign_in', 'Sign in again to keep using this agent.')
  }

  // A sign-in made through Slatebox Cloud: renewed by Cloud, which opens the refresh token with this
  // server's grantKey for the length of the request. Cloud unreachable: renewing, with backoff.
  // → the renewed tokens, or (a string) the token of the sign-in that took its place meanwhile
  async function renewThroughCloud(doc) {
    if (!connect) return needsSignIn(doc)
    if (doc.renewAt && new Date(doc.renewAt).getTime() > now()) throw new SignInNeeded('renewing', 'Renewing through Slatebox Cloud…')
    let result
    try {
      result = await connect.refresh({ grantId: doc.grantId, grantKey: openField(doc, 'grantKey') })
    } catch (error) {
      // the vendor refused, the grant is gone on Cloud, or this server was removed: sign in again.
      // Anything else (Cloud unreachable, Connect paused) is tried again with backoff.
      if (CONNECT_SIGN_IN_AGAIN.has(error?.code)) return needsSignIn(doc)
      const attempts = (doc.renewAttempts || 0) + 1
      const wait = CONNECT_RENEW_BACKOFF_MS[Math.min(attempts, CONNECT_RENEW_BACKOFF_MS.length) - 1]
      if (!(await standing(doc, { status: 'renewing', renewAttempts: attempts, renewAt: new Date(now() + wait), updatedAt: new Date(now()) }))) return newerToken(doc)
      throw new SignInNeeded('renewing', 'Renewing through Slatebox Cloud…')
    }
    return { accessToken: result.accessToken, refreshToken: null, expiresAt: result.expiresAt ?? null, scopes: result.scopes || [] }
  }

  async function refreshUnderLease(doc) {
    const leaseId = randomBytes(9).toString('hex')
    const claimed = await store.claim(doc._id, leaseId, new Date(now() + leaseMs), new Date(now()))
    if (!claimed) {
      // Another process is refreshing: wait for its answer, never spend the refresh token twice.
      const until = now() + leaseMs
      while (now() < until) {
        await sleep(VAULT_LIMITS.waitStepMs)
        const current = await store.get(doc._id)
        if (!current) throw new SignInNeeded('needs_sign_in', 'Sign in again to keep using this agent.')
        if (current.status === 'needs_sign_in') throw new SignInNeeded('needs_sign_in', 'Sign in again to keep using this agent.')
        if (!current.lease && fresh(current)) return openField(current, 'access')
      }
      throw new SignInNeeded('busy', 'This agent\'s sign-in is being renewed. Try again in a moment.')
    }
    let result
    if (doc.via === 'connect') {
      try {
        result = await renewThroughCloud(doc)
      } catch (error) {
        await store.release(doc._id, leaseId)
        throw error
      }
    } else try {
      result = await refreshTokens({
        server: doc.server,
        client: await clientOf(doc),
        refreshToken: openField(doc, 'refresh'),
        resource: doc.resource,
        ...(doc.server?.refreshScopes?.length && { scopes: doc.server.refreshScopes }),
        fetch,
        accept: doc.server?.tokenAccept,
      })
    } catch (error) {
      await store.release(doc._id, leaseId)
      throw error
    }
    if (typeof result === 'string') return result
    if (result.error === 'invalid_grant') return needsSignIn(doc)
    if (!result.error && doc.server?.allowedScopes?.length) {
      const beyond = (result.scopes || []).map(bareScope).filter((scope) => scope && !doc.server.allowedScopes.includes(scope))
      if (beyond.length) {
        log({ kind: 'scope_widened', address: hostOf(doc.address), scopes: beyond.slice(0, 12) })
        return needsSignIn(doc)
      }
    }
    if (result.error) {
      await store.release(doc._id, leaseId)
      throw new SignInNeeded('refresh_failed', 'Couldn\'t renew this agent\'s sign-in. Try again in a minute.')
    }
    const set = {
      access: sealField(doc, 'access', result.accessToken),
      // A rotating server sends a new refresh token; one that doesn't keeps the old one valid.
      refresh: result.refreshToken ? sealField(doc, 'refresh', result.refreshToken) : doc.refresh,
      expiresAt: result.expiresAt ? new Date(result.expiresAt) : null,
      ...(result.scopes.length && { scopes: result.scopes }),
      status: 'ok',
      ...(doc.via === 'connect' && { renewAttempts: 0, renewAt: null }),
      lease: null,
      updatedAt: new Date(now()),
    }
    return (await standing(doc, set)) ? result.accessToken : newerToken(doc)
  }

  /**
   * The token to send to this address for this person: null when they never signed in to it;
   * throws SignInNeeded when the sign-in has to be done again. force: refresh even if not expired
   * (after the server answered 401).
   */
  async function tokenFor(userId, address, { force = false } = {}) {
    if (!master) return null
    const doc = await store.get(credentialId(userId, address))
    if (!doc || doc.address !== address || doc.ownerId !== userId) return null
    const why = await held(userId)
    if (why) throw new SignInNeeded('held', typeof why === 'string' ? why : HELD)
    if (doc.status === 'needs_sign_in') throw new SignInNeeded('needs_sign_in', 'Sign in again to keep using this agent.')
    if (doc.kind === 'key') {
      if (force) return needsSignIn(doc)
      return openField(doc, 'access')
    }
    if (!force && fresh(doc)) return openField(doc, 'access')
    if (!doc.refresh && doc.via !== 'connect') return needsSignIn(doc)
    return refreshUnderLease(doc)
  }

  /**
   * Forgets a sign-in, revoking it at its server first. The server's endpoint is the one saved with
   * the sign-in, else (a sign-in saved before Slatebox kept one, or one whose server's metadata names
   * none) the known provider's (oauth.mjs revocationOf). revokeFailed: the server did not confirm
   * that the sign-in ended, or it offers no way to end it. revoke: false when the server already
   * ended it (Slack said the app was removed or the token revoked): forgotten here, nothing sent.
   */
  async function remove(userId, address, { revoke = true } = {}) {
    const doc = await store.get(credentialId(userId, address))
    if (!doc) return { removed: false, revoked: false }
    let revoked = false
    let failed = false
    // Made through Slatebox Cloud: Cloud ends it at the vendor (it holds the refresh token, sealed
    // with this server's grantKey) and forgets it.
    // Cloud not reached: the grantKey is kept (sealed) and the revoke tried again later.
    if (revoke && doc.via === 'connect') {
      const grantKey = master ? openQuietly(doc, 'grantKey') : null
      let pending = false
      try {
        revoked = Boolean(await connect?.revoke({ grantId: doc.grantId, grantKey }))
      } catch (error) {
        pending = Boolean(grantKey && pendingRevokes && !CONNECT_REVOKE_DONE.has(error?.code))
      }
      if (pending) {
        await pendingRevokes.put({
          _id: doc.grantId, grantId: doc.grantId, vendor: doc.vendor || null, attempts: 0, since: new Date(now()),
          grantKey: seal({ master, owner: pendingOwner(doc.grantId), plaintext: grantKey }),
        })
        log({ kind: 'connect_revoke_pending', vendor: doc.vendor || null })
      }
      await store.remove(doc._id)
      return { removed: true, revoked, ...(!revoked && { revokeFailed: true }), ...(pending && { revokePending: true }) }
    }
    // Telling the server to end the sign-in is best effort: a refusal, a timeout or a broken
    // client never keeps the sign-in here.
    if (revoke && doc.kind === 'oauth') {
      const revocation = revocationOf(doc.server)
      const refresh = master ? openQuietly(doc, 'refresh') : null
      let access = master ? openQuietly(doc, 'access') : null
      if (revocation && (refresh || access)) {
        try {
          const client = await clientOf(doc)
          if (revokesAccessOnly(revocation)) {
            // Slack's and GitHub's revocation take an access token only, and an expired one is
            // refused: renew it once (best effort) so the grant itself can be ended.
            if (refresh && (!access || !fresh(doc))) {
              const renewed = await refreshTokens({ server: doc.server, client, refreshToken: refresh, resource: doc.resource, fetch, accept: doc.server?.tokenAccept }).catch(() => null)
              if (renewed?.accessToken) access = renewed.accessToken
            }
          } else if (refresh) revoked = (await revokeToken({ server: doc.server, client, token: refresh, hint: 'refresh_token', fetch })) || revoked
          if (access) revoked = (await revokeToken({ server: doc.server, client, token: access, hint: 'access_token', fetch })) || revoked
        } catch {}
      }
      failed = !revoked
      if (failed) {
        const reason = !revocation ? 'not_offered' : refresh || access ? 'not_confirmed' : 'no_token'
        try {
          log({ kind: 'revoke_failed', reason, server: hostOf(revocation?.url || doc.server?.tokenEndpoint), address: hostOf(doc.address) })
        } catch {}
      }
    }
    await store.remove(doc._id)
    return { removed: true, revoked, ...(failed && { revokeFailed: true }) }
  }

  /**
   * The revokes Cloud did not hear, tried again: ended at the vendor through Cloud, or, after
   * pendingRevokeDays, forgotten on Cloud (a signed forget: no key, so nothing ends at the vendor, but
   * the sealed refresh token goes and is never used again). → { done, left }
   */
  async function retryConnectRevokes() {
    if (!pendingRevokes || !connect || !master) return { done: 0, left: 0 }
    let done = 0
    let left = 0
    for (const row of await pendingRevokes.list()) {
      const finished = async () => {
        await pendingRevokes.remove(row._id)
        done += 1
      }
      let grantKey = null
      try {
        grantKey = open({ master, owner: pendingOwner(row.grantId), cipher: row.grantKey })
      } catch {}
      try {
        if (grantKey) {
          await connect.revoke({ grantId: row.grantId, grantKey })
          await finished()
          continue
        }
      } catch (error) {
        if (CONNECT_REVOKE_DONE.has(error?.code)) {
          await finished()
          continue
        }
      }
      const tooOld = new Date(row.since).getTime() + CONNECT_LIMITS.pendingRevokeDays * 86_400_000 <= now()
      if (tooOld || !grantKey) {
        try {
          await connect.forget({ grantId: row.grantId })
          await finished()
          continue
        } catch (error) {
          if (CONNECT_REVOKE_DONE.has(error?.code)) {
            await finished()
            continue
          }
        }
      }
      await pendingRevokes.update(row._id, { attempts: (row.attempts || 0) + 1, lastTriedAt: new Date(now()) })
      left += 1
    }
    return { done, left }
  }

  /** The sign-ins made through Slatebox Cloud Connect (store.list needed): who and where, never a token. */
  async function listConnect() {
    if (typeof store.list !== 'function') return []
    return (await store.list({ via: 'connect' })).map((doc) => ({ userId: doc.ownerId, address: doc.address, vendor: doc.vendor || null }))
  }

  /**
   * Cloud removed this server: every sign-in made through it goes here at once. revokeAccess(doc,
   * accessToken) ends an access token at its vendor where the vendor takes one alone (best effort).
   */
  async function wipeConnect({ revokeAccess = null } = {}) {
    if (typeof store.list !== 'function') return 0
    const docs = await store.list({ via: 'connect' })
    for (const doc of docs) {
      const access = revokeAccess && master ? openQuietly(doc, 'access') : null
      if (access) await Promise.resolve(revokeAccess({ vendor: doc.vendor, server: doc.server }, access)).catch(() => {})
      await store.remove(doc._id)
    }
    return docs.length
  }

  return { available, save, describe, signInOf, tokenFor, remove, listConnect, wipeConnect, retryConnectRevokes }
}
