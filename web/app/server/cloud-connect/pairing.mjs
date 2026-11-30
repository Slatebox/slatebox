// Pairing this self-hosted install with a Slatebox Cloud team (Slatebox Cloud Connect), the install's
// side. Admin-only, revocable from both sides, every connection opened from here. MIT, runs without
// Meteor (scripts/connect-pairing.test.mjs, scripts/connect-refresh-revoke.test.mjs);
// server/cloud-connect/meteor.js wires it. Shaped like the move (selfhost-options/service.mjs).
//
// One row (connectState) holds the state:
//   unpaired → signing_in → paired → (revoked | failed | needs_sign_in)
//   signing_in  the admin clicked Connect: this server made its keys (identity.mjs, sealed in the
//               vault) and asked Cloud for a device sign-in (client slatebox-server, scope
//               connect:pair); the panel shows the code, the link and the key fingerprint. The device
//               code is kept in memory only. follow() polls Cloud at the interval it asks for.
//   paired      a Cloud team owner or admin approved on /device; this server registered its public
//               keys with the device token, which is then thrown away. From here every request is
//               signed by this server's own key (client.mjs).
//   revoked     Cloud said this server was removed (install_revoked): its keys, salt and every
//               connection made through Cloud are wiped here, and the admin page says so.
//   failed      the sign-in was declined, expired or refused; start again.
// Disconnect: each grant made through Cloud is revoked (enterprise/server/connect), Cloud is told
// (DELETE /connect/v1/installs/self), and the keys are wiped here whatever Cloud answered. When Cloud
// can't be reached, the delete is kept (with the signing key only) and retried; the wiped box key
// and salt alone stop all further use.
import { randomBytes } from 'node:crypto'
import { CloudError, SERVER_CLIENT } from '../selfhost-options/cloud-client.mjs'
import { CONNECT_ERRORS, CONNECT_LIMITS, CONNECT_PATHS, CONNECT_SCOPE, CONNECT_SERVICES, CONNECT_SURFACES, CONNECT_VENDORS } from '../../imports/api/common/connect-protocol.mjs'
import { CONNECT_WORDS } from '../../imports/api/common/connect-words.mjs'
import { IdentityError, newIdentity, openIdentity } from './identity.mjs'
import { createConnectClient } from './client.mjs'

export class ConnectError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.code = code
    this.error = code
    this.status = status
  }
}

const ROW = 'connect'
const OFF_SERVICES = Object.freeze({ models: false, listen: false, broker: false })

/** An in-memory one-row store (tests, and the shape meteor.js gives over Mongo). */
export function memoryConnectState() {
  let row = null
  return {
    get: async () => (row ? structuredClone(row) : null),
    put: async (doc) => {
      row = structuredClone(doc)
    },
    peek: () => row,
  }
}

const notOffered = (error) => error instanceof CloudError && ['invalid_client', 'invalid_scope', 'not_found', 'http_404', 'unauthorized_client'].includes(error.code)

/**
 * @param {object} deps
 * @param {ReturnType<import('../selfhost-options/cloud-client.mjs').createCloudClient>} deps.cloud
 * @param {ReturnType<typeof memoryConnectState>} deps.state
 * @param {{ key: Buffer, keyId: string } | null} deps.master  loadMasterKey()
 * @param {(userId: string) => Promise<boolean>} deps.isServerAdmin
 * @param {{ label: string, origin: string, version: string }} deps.install
 * @param {(entry: { action: string, userId?: string, details?: object }) => void} [deps.audit]
 * @param {{ revokeAll?: (client) => Promise<void>, wipeAll?: () => Promise<void> }} [deps.grants]
 *   the enterprise broker's hooks (enterprise/server/connect): revoke every grant made through Cloud
 *   (Disconnect), and wipe them here (removed on Cloud)
 */
export function createPairing({ cloud, state, master, isServerAdmin, install, audit = () => {}, grants = {}, now = Date.now, log = () => {} }) {
  const secrets = new Map() // the device code while signing in: memory only
  let opened = null // { installId, identity } for the paired row, opened once

  async function admin(userId) {
    if (!userId || !(await isServerAdmin(userId))) throw new ConnectError('admin_required', CONNECT_WORDS.adminOnly, 403)
  }
  const read = async () => (await state.get()) || { _id: ROW, state: 'unpaired', services: { ...OFF_SERVICES } }
  const write = async (doc) => {
    opened = null
    await state.put({ ...doc, _id: ROW, updatedAt: now() })
  }

  /** What the admin page may see: never a sealed key, never a token. */
  const view = (doc) => {
    if (!doc) return { state: 'unpaired', origin: install.origin }
    const { identity, pendingDelete, pendingForget: _pendingForget, nextIdentity: _nextIdentity, _id, ...rest } = doc
    return {
      ...rest,
      services: { ...OFF_SERVICES, ...(doc.services || {}) },
      ...(identity && { fingerprint: identity.fingerprint }),
      origin: install.origin,
      ...(pendingDelete && { pendingDelete: true }),
    }
  }

  async function current() {
    if (opened) return opened
    const doc = await state.get()
    if (!doc || doc.state !== 'paired' || !doc.installId || !doc.identity) return null
    opened = { installId: doc.installId, identity: openIdentity({ master, stored: doc.identity, now }) }
    return opened
  }

  // Cloud removed this server: everything made through Cloud goes, and the page says when.
  async function removedByCloud() {
    const doc = await read()
    if (doc.state !== 'paired') return
    await grants.wipeAll?.().catch((error) => log('wipe failed', { code: error?.code || 'error' }))
    await write({ _id: ROW, state: 'revoked', removedAt: now(), team: doc.team || null, services: { ...OFF_SERVICES } })
    audit({ action: 'cloudConnect.removedByCloud' })
  }

  const client = createConnectClient({ cloud, current, onRevoked: removedByCloud })

  async function status(userId) {
    await admin(userId)
    await retryPendingDelete().catch(() => {})
    await retryPendingForget().catch(() => {})
    return view(await read())
  }

  async function start(userId) {
    await admin(userId)
    if (!master) throw new ConnectError('no_vault', CONNECT_WORDS.noVault, 409)
    const doc = await read()
    if (doc.state === 'paired') throw new ConnectError('already_paired', 'This server is already paired with Slatebox Cloud.', 409)
    if (doc.state === 'signing_in' && secrets.has(doc.flowId) && doc.signIn?.expiresAt > now()) return view(doc)
    const identity = newIdentity({ master })
    let grant
    try {
      // bound to this server: Cloud shows the approver this key's fingerprint and this address, and
      // registers no other
      grant = await cloud.deviceAuthorize({ clientId: SERVER_CLIENT, scope: CONNECT_SCOPE, label: install.label, binding: { signingKey: identity.signJwk.x, origin: install.origin } })
    } catch (error) {
      if (notOffered(error)) throw new ConnectError('not_offered', 'Slatebox Cloud does not offer Cloud Connect to servers yet.', 409)
      throw new ConnectError(error.code || 'unreachable', error.message, 502)
    }
    const flowId = randomBytes(12).toString('hex')
    secrets.set(flowId, grant.device_code)
    const next = {
      _id: ROW,
      state: 'signing_in',
      flowId,
      startedBy: userId,
      identity,
      services: { ...OFF_SERVICES },
      signIn: {
        userCode: grant.user_code,
        verificationUri: grant.verification_uri,
        verificationUriComplete: grant.verification_uri_complete || null,
        expiresAt: now() + (grant.expires_in || CONNECT_LIMITS.pairingSeconds) * 1000,
        interval: grant.interval || 5,
        nextPollAt: now() + (grant.interval || 5) * 1000,
      },
    }
    await write(next)
    return view(next)
  }

  const failed = async (doc, code, message) => {
    if (doc.flowId) secrets.delete(doc.flowId)
    const next = { _id: ROW, state: 'failed', error: { code, message }, services: { ...OFF_SERVICES } }
    await write(next)
    return view(next)
  }

  /** Called by the panel every second or two while signing in: polls Cloud at its interval. */
  async function follow(userId) {
    await admin(userId)
    const doc = await read()
    if (doc.state !== 'signing_in') return view(doc)
    const deviceCode = secrets.get(doc.flowId)
    if (!deviceCode) return failed(doc, 'restarted', 'This server restarted during the sign-in. Start again.')
    if (doc.signIn.expiresAt <= now()) return failed(doc, 'expired_token', 'The code expired before it was approved. Start again for a new code.')
    if (doc.signIn.nextPollAt > now()) return view(doc)
    let token
    try {
      token = await cloud.deviceToken({ clientId: SERVER_CLIENT, deviceCode })
    } catch (error) {
      if (error.code === 'authorization_pending' || error.code === 'slow_down') {
        const interval = doc.signIn.interval + (error.code === 'slow_down' ? 5 : 0)
        const next = { ...doc, signIn: { ...doc.signIn, interval, nextPollAt: now() + interval * 1000 } }
        await write(next)
        return view(next)
      }
      if (error.code === 'access_denied') return failed(doc, 'access_denied', 'The pairing was declined on Slatebox Cloud. Nothing was changed.')
      if (error.code === 'unreachable') return view(doc)
      return failed(doc, error.code || 'failed', error.message)
    }
    secrets.delete(doc.flowId)
    // The device token registers this server's public keys, once, and is then thrown away.
    let registered
    try {
      const answer = await cloud.send(CONNECT_PATHS.installs, {
        method: 'POST',
        bearer: token.access_token,
        json: { label: install.label, origin: install.origin, version: install.version, signJwk: doc.identity.signJwk, boxJwk: doc.identity.boxJwk },
      })
      registered = answer.data
    } catch (error) {
      return failed(doc, error.code || 'failed', error.message)
    }
    const next = {
      _id: ROW,
      state: 'paired',
      installId: registered.installId,
      identity: doc.identity,
      team: registered.team ? { id: String(registered.team.id || ''), name: String(registered.team.name || '') } : null,
      pairedBy: registered.pairedBy ? String(registered.pairedBy).slice(0, 120) : null,
      pairedAt: now(),
      lastContactAt: now(),
      services: { ...OFF_SERVICES },
      offered: registered.services || {},
    }
    await write(next)
    audit({ action: 'cloudConnect.paired', userId: doc.startedBy })
    return view(next)
  }

  async function cancel(userId) {
    await admin(userId)
    const doc = await read()
    if (doc.state !== 'signing_in') return view(doc)
    secrets.delete(doc.flowId)
    const next = { _id: ROW, state: 'unpaired', services: { ...OFF_SERVICES } }
    await write(next)
    return view(next)
  }

  async function disconnect(userId) {
    await admin(userId)
    const doc = await read()
    if (doc.state !== 'paired') {
      // A removed or failed pairing is cleared from the page.
      await write({ _id: ROW, state: 'unpaired', services: { ...OFF_SERVICES } })
      return { state: 'unpaired' }
    }
    let told = false
    try {
      await grants.revokeAll?.(client)
    } catch (error) {
      log('revoking grants failed', { code: error?.code || 'error' })
    }
    try {
      await client.del(CONNECT_PATHS.self)
      told = true
    } catch (error) {
      told = error?.code === CONNECT_ERRORS.install_revoked || error?.status === 404
    }
    await grants.wipeAll?.().catch(() => {})
    await write({
      _id: ROW,
      state: 'unpaired',
      services: { ...OFF_SERVICES },
      // Cloud did not hear it: only what the signed delete needs is kept, and only for a while.
      ...(!told && { pendingDelete: { installId: doc.installId, signJwk: doc.identity.signJwk, sealed: { sign: doc.identity.sealed.sign }, until: now() + CONNECT_LIMITS.pendingDeleteDays * 86_400_000 } }),
    })
    audit({ action: 'cloudConnect.disconnected', userId })
    return { state: 'unpaired', ...(!told && { pendingDelete: true }) }
  }

  async function retryPendingDelete() {
    const doc = await state.get()
    const pending = doc?.pendingDelete
    if (!pending) return false
    const clear = async () => {
      const { pendingDelete: _p, ...rest } = (await state.get()) || {}
      await write(rest)
    }
    if (pending.until <= now()) {
      await clear()
      return false
    }
    const identity = openIdentity({ master, stored: { signJwk: pending.signJwk, sealed: pending.sealed }, now })
    const once = createConnectClient({ cloud, current: async () => ({ installId: pending.installId, identity }) })
    try {
      await once.del(CONNECT_PATHS.self)
    } catch (error) {
      if (!(error?.code === CONNECT_ERRORS.install_revoked || error?.status === 404)) return false
    }
    await clear()
    return true
  }

  async function setServices(userId, services) {
    await admin(userId)
    const doc = await read()
    if (doc.state !== 'paired') throw new ConnectError('not_paired', 'This server is not paired with Slatebox Cloud.', 409)
    const next = { ...doc.services }
    for (const name of CONNECT_SERVICES) {
      if (typeof services?.[name] !== 'boolean' || services[name] === Boolean(next[name])) continue
      next[name] = services[name]
      audit({ action: 'cloudConnect.serviceChanged', userId, details: { service: name, outcome: services[name] ? 'on' : 'off' } })
    }
    await write({ ...doc, services: next })
    return view({ ...doc, services: next })
  }

  /**
   * Where a vendor's sign-ins come from: 'own' (this server's own registered app, always first when
   * one is registered) or 'connect' (Slatebox's app through Cloud). Integrations stay free either way.
   */
  async function setVendorSource(userId, vendor, source) {
    await admin(userId)
    if (!Object.hasOwn(CONNECT_VENDORS, vendor) || !['own', 'connect'].includes(source)) throw new ConnectError('invalid', 'Choose a vendor and own or connect.')
    const doc = await read()
    if (doc.state !== 'paired' && source === 'connect') throw new ConnectError('not_paired', 'This server is not paired with Slatebox Cloud.', 409)
    const sources = { ...(doc.sources || {}), [vendor]: source }
    await write({ ...doc, sources })
    audit({ action: 'cloudConnect.providerSourceChanged', userId, details: { vendor, source } })
    return view({ ...doc, sources })
  }

  /**
   * An agent feature answered by the model relay, with a fallback to one of this server's own models
   * (AI control) for when Cloud can't be reached or the team's allowance is used up. null unbinds it.
   */
  async function bindRelay(userId, surface, { fallback = null, on = true } = {}) {
    await admin(userId)
    if (!CONNECT_SURFACES.includes(surface)) throw new ConnectError('invalid', 'Choose an agent feature.')
    if (fallback !== null && (typeof fallback !== 'string' || fallback.length > 200)) throw new ConnectError('invalid', 'Choose a fallback model.')
    const doc = await read()
    if (doc.state !== 'paired') throw new ConnectError('not_paired', 'This server is not paired with Slatebox Cloud.', 409)
    const relay = { ...(doc.relay || {}) }
    if (on) relay[surface] = { fallback }
    else delete relay[surface]
    await write({ ...doc, relay })
    if (on) audit({ action: 'cloudConnect.relayBound', userId, details: { surface } })
    return view({ ...doc, relay })
  }

  /** What Cloud says this server gets now (GET /connect/v1/status), and the month's use. */
  async function remote(userId) {
    await admin(userId)
    const doc = await read()
    if (doc.state !== 'paired') return null
    try {
      const [live, usage] = await Promise.all([client.get(CONNECT_PATHS.status), client.get(CONNECT_PATHS.usage)])
      await write({ ...(await read()), lastContactAt: now(), offered: live?.services || {}, suspended: live?.status === 'suspended' })
      return { status: live, usage }
    } catch (error) {
      if (error?.code === CONNECT_ERRORS.install_suspended) {
        await write({ ...(await read()), suspended: true })
        return { status: { status: 'suspended' }, usage: null }
      }
      if (error instanceof IdentityError) throw new ConnectError(error.code, error.message, 409)
      return { error: { code: error?.code || 'error', message: error?.message || 'Slatebox Cloud did not answer.' } }
    }
  }

  /** Whether a service runs here now: paired, switched on by the admin, and offered by Cloud. */
  async function serviceOn(name) {
    const doc = await state.get()
    return Boolean(doc?.state === 'paired' && !doc.suspended && doc.services?.[name] && doc.offered?.[name] !== false)
  }

  /**
   * New keys for this server: asked for with the old ones (signed), then kept here. The new signing
   * key is served at /.well-known/slatebox-connect (wellKnown) while Cloud checks the address again.
   */
  async function rotateKeys(userId) {
    await admin(userId)
    const doc = await read()
    if (doc.state !== 'paired') throw new ConnectError('not_paired', 'This server is not paired with Slatebox Cloud.', 409)
    const fresh = newIdentity({ master })
    // the salt stays: Cloud knows people by the same pseudonymous ids after a rotation
    fresh.sealed.salt = doc.identity.sealed.salt
    await write({ ...doc, nextIdentity: { signJwk: fresh.signJwk } })
    try {
      await client.post(CONNECT_PATHS.keys, { signJwk: fresh.signJwk, boxJwk: fresh.boxJwk })
    } catch (error) {
      const { nextIdentity: _n, ...back } = await read()
      await write(back)
      throw error
    }
    const { nextIdentity: _next, ...rest } = await read()
    await write({ ...rest, identity: fresh, keysRotatedAt: now() })
    return view({ ...rest, identity: fresh })
  }

  /**
   * What this server answers at /.well-known/slatebox-connect, so Cloud can confirm a public address is
   * this server's: its public signing keys (and the next one during a rotation). Nothing secret.
   */
  async function wellKnown() {
    const doc = await state.get()
    if (!doc?.identity?.signJwk || !['signing_in', 'paired'].includes(doc.state)) return null
    return { signingKeys: [doc.identity.signJwk.x, ...(doc.nextIdentity?.signJwk?.x ? [doc.nextIdentity.signJwk.x] : [])] }
  }

  /**
   * A person left this server: Cloud forgets their pseudonymous id and their grants. Cloud not
   * reached: kept (the pseudonymous id only) and tried again with the pending delete.
   */
  async function forgetPerson(userId) {
    const paired = await current()
    if (!paired) return false
    const subject = paired.identity.subjectFor(userId)
    try {
      await client.del(`${CONNECT_PATHS.subjects}/${encodeURIComponent(subject)}`)
      return true
    } catch (error) {
      if (error?.code === CONNECT_ERRORS.install_revoked) return true
      const doc = await read()
      await write({ ...doc, pendingForget: [...new Set([...(doc.pendingForget || []), subject])].slice(-500) })
      return false
    }
  }

  async function retryPendingForget() {
    const doc = await state.get()
    if (!doc?.pendingForget?.length || doc.state !== 'paired') return 0
    const left = []
    for (const subject of doc.pendingForget) {
      try {
        await client.del(`${CONNECT_PATHS.subjects}/${encodeURIComponent(subject)}`)
      } catch (error) {
        if (error?.code !== CONNECT_ERRORS.install_revoked) left.push(subject)
      }
    }
    const fresh = await read()
    await write({ ...fresh, pendingForget: left })
    return doc.pendingForget.length - left.length
  }

  /** The vendor's source: 'connect' only while paired, the broker on, and no app of this server's own registered. */
  async function vendorSource(vendor, { ownApp = false } = {}) {
    if (ownApp) return 'own'
    const doc = await state.get()
    return doc?.sources?.[vendor] === 'connect' && (await serviceOn('broker')) ? 'connect' : 'own'
  }

  return { status, start, follow, cancel, disconnect, rotateKeys, setServices, setVendorSource, vendorSource, bindRelay, remote, serviceOn, current, client, forgetPerson, retryPendingDelete, retryPendingForget, removedByCloud, wellKnown, view: async () => view(await read()) }
}
