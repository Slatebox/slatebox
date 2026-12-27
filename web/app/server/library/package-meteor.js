// The Meteor side of library packages (package-import.mjs): this server's signing key and DID, its stored pictures, the
// snapshot of the Slatebox library its image carries, the live Slatebox library (cloud-source.mjs) and the one switch
// for everything the library fetches (Admin › Library, settings.library.sync, SLATEBOX_LIBRARY_SYNC). MIT core.
import { Meteor } from 'meteor/meteor'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { SystemSettings } from '../../imports/api/common/models'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { safeFetch } from '../common/safe-fetch.mjs'
import { newUploadKey, readStoredObject, storedFileKey, storeFile } from '../common/fileStore'
import { issuerDid, ownDidDocument, packageSigner } from '../credentials/meteor'
import { last4, loadMasterKey, open as openSealed, seal } from '../metering/vault.mjs'
import { CLOUD_LIBRARY_ORIGIN, SYNC_SETTING_ID, TOKEN_SHAPE, createCloudSource, librarySyncState, operatorToken } from './cloud-source.mjs'
import { setLibraryPackageHooks } from './package-hooks.mjs'
import { PACKAGE_LIMITS } from './package.mjs'

// Where the image keeps its snapshot (self-host/rootfs/opt/slatebox/library-snapshot), or the repository's copy while
// developing; SLATEBOX_LIBRARY_SNAPSHOT_DIR names another.
function snapshotDir() {
  const candidates = [
    process.env.SLATEBOX_LIBRARY_SNAPSHOT_DIR,
    '/opt/slatebox/library-snapshot',
    process.env.PWD && path.resolve(process.env.PWD, '../self-host/rootfs/opt/slatebox/library-snapshot'),
    process.env.PWD && path.resolve(process.env.PWD, 'self-host/rootfs/opt/slatebox/library-snapshot'),
  ].filter(Boolean)
  return candidates.find((dir) => existsSync(path.join(dir, 'index.json'))) || null
}

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'))
let indexCache = null
const snapshot = {
  async index() {
    const dir = snapshotDir()
    if (!dir) return null
    indexCache ??= await readJson(path.join(dir, 'index.json')).catch(() => null)
    return indexCache
  },
  async package(itemId) {
    const dir = snapshotDir()
    if (!dir || !/^[A-Za-z0-9_-]{1,120}$/.test(itemId)) return null
    return readJson(path.join(dir, 'packages', `${itemId}.slatebox.json`)).catch(() => null)
  },
  async cloudDid() {
    const dir = snapshotDir()
    return dir ? readJson(path.join(dir, 'cloud-did.json')).catch(() => null) : null
  },
}

// Slatebox Cloud is the source on Cloud itself; elsewhere SLATEBOX_LIBRARY_ORIGIN may name another (a test install).
const origin = () => String(process.env.SLATEBOX_LIBRARY_ORIGIN || Meteor.settings.library?.origin || CLOUD_LIBRARY_ORIGIN).replace(/\/+$/, '')

// The default origin is reached through the guarded fetch: https, public addresses only, that one host, GET, capped in
// bytes and time, no cookies, and only a User-Agent of "Slatebox". An origin the operator named (a test install on
// their own network) is reached with the same caps, GET only, to that one origin.
// bearer: this server's Slatebox Cloud account, only for a package Cloud gives to an account alone (cloud-source.mjs).
async function fetchJson(url, { maxBytes, bearer = null }) {
  const target = new URL(url)
  if (origin() === CLOUD_LIBRARY_ORIGIN || target.protocol === 'https:') {
    const { bytes } = await safeFetch(url, { allowHosts: [new URL(origin()).hostname], userAgent: 'Slatebox', accept: 'application/json', contentTypes: ['application/json'], maxBytes, timeoutMs: 15000, ...(bearer && { bearer }) })
    return JSON.parse(bytes.toString('utf8'))
  }
  if (target.origin !== new URL(origin()).origin) throw new Error('That address is not the library this server reads.')
  const response = await fetch(url, { method: 'GET', redirect: 'error', credentials: 'omit', headers: { 'user-agent': 'Slatebox', accept: 'application/json', ...(bearer && { authorization: `Bearer ${bearer}` }) }, signal: AbortSignal.timeout(15000) })
  if (response.status !== 200) throw Object.assign(new Error(`The library answered ${response.status}.`), { status: response.status })
  const text = await response.text()
  if (Buffer.byteLength(text) > maxBytes) throw new Error('The answer is too large.')
  return JSON.parse(text)
}

const storedSync = () => SystemSettings.findOneAsync({ _id: SYNC_SETTING_ID }, { fields: { on: 1 } })

// This server's Slatebox Cloud account: a Slatebox Cloud API token (sbx_…, read only is enough) that copies courses
// people made there, whose packages carry their answers and so go to a signed-in account only. The operator's
// SLATEBOX_LIBRARY_TOKEN wins; else the one an administrator added in Admin › Library, sealed with the server's key
// (SLATEBOX_KEY_ENCRYPTION_KEY, as every saved key is). Never sent for anything else, never shown again.
const ACCOUNT_ID = `${SYNC_SETTING_ID}:account`
const ACCOUNT_OWNER = { ownerType: 'server', ownerId: 'library', provider: 'slatebox-cloud' }
const master = loadMasterKey(process.env)
if (operatorToken(process.env).problem) console.warn(`[library] ${operatorToken(process.env).problem}`) // eslint-disable-line no-console
async function cloudToken() {
  const { token } = operatorToken(process.env)
  if (token) return token
  const row = await SystemSettings.findOneAsync({ _id: ACCOUNT_ID })
  if (!row?.cipher || !master) return null
  try { return openSealed({ master, owner: ACCOUNT_OWNER, cipher: row.cipher }) } catch { return null }
}
async function accountState() {
  if (operatorToken(process.env).token) return { set: true, locked: true, by: 'env' }
  const row = await SystemSettings.findOneAsync({ _id: ACCOUNT_ID }, { fields: { last4: 1, at: 1 } })
  return row ? { set: true, locked: false, by: 'admin' } : { set: false, locked: false, canSave: Boolean(master) }
}

// Slatebox Cloud is the Slatebox library: it never fetches from itself.
const syncState = async () => (isCloudEdition(Meteor.settings)
  ? { on: false, locked: true, by: 'cloud' }
  : { ...librarySyncState({ env: process.env, settings: Meteor.settings, stored: await storedSync() }), account: await accountState() })

// Told when Admin › Library's switch changes (enterprise's Community pull follows it at once).
const listeners = new Set()

/**
 * Admin › Library (packages.setSync): the switch (on), and this server's Slatebox Cloud account (cloudToken: a token to
 * keep, or null to forget it). Stored, then answered as it stands (the operator's settings still win).
 */
export const librarySync = {
  state: syncState,
  async isOn() {
    return (await syncState()).on === true
  },
  onChange(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  async set(input, userId) {
    const { on, cloudToken: token } = typeof input === 'boolean' ? { on: input } : input || {}
    if (token !== undefined) {
      if (token === null || token === '') {
        await SystemSettings.rawCollection().deleteOne({ _id: ACCOUNT_ID })
      } else {
        const value = String(token).trim()
        if (!TOKEN_SHAPE.test(value)) throw Object.assign(new Error('That is not a Slatebox Cloud API token. Make one on app.slatebox.com in Settings › API tokens (read only is enough) and paste it here.'), { status: 400, code: 'invalid_request' })
        if (!master) throw Object.assign(new Error('This server has no key to keep a token with (SLATEBOX_KEY_ENCRYPTION_KEY). Its operator can set SLATEBOX_LIBRARY_TOKEN instead.'), { status: 409, code: 'keys_unavailable' })
        await SystemSettings.rawCollection().updateOne({ _id: ACCOUNT_ID }, { $set: { cipher: seal({ master, owner: ACCOUNT_OWNER, plaintext: value }), last4: last4(value), by: userId, at: new Date() } }, { upsert: true })
      }
    }
    if (typeof on === 'boolean') {
      await SystemSettings.rawCollection().updateOne({ _id: SYNC_SETTING_ID }, { $set: { on, by: userId, at: new Date() } }, { upsert: true })
      for (const listener of listeners) Promise.resolve().then(() => listener(on)).catch(() => {})
    }
    return syncState()
  },
}

const cacheStore = {
  get: async (key) => (await SystemSettings.findOneAsync({ _id: `${SYNC_SETTING_ID}:${key}` }))?.page || null,
  put: (key, page) => SystemSettings.rawCollection().updateOne({ _id: `${SYNC_SETTING_ID}:${key}` }, { $set: { page, at: new Date() } }, { upsert: true }),
}

const remote = createCloudSource({
  fetchJson,
  store: cacheStore,
  snapshot,
  sync: syncState,
  credential: cloudToken,
  origin: origin(),
  log: (line) => console.log(line), // eslint-disable-line no-console
})

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

setLibraryPackageHooks({
  signer: async () => packageSigner(),
  did: async () => issuerDid(),
  // this server's own DID document, and Slatebox Cloud's (the copy the image carries): a package signed by anyone else
  // comes in as "unknown signer", checked in full all the same
  async didDocumentFor(did) {
    if (did && did === issuerDid()) return ownDidDocument()
    if (did === 'did:web:slatebox.com') return snapshot.cloudDid()
    return null
  },
  isAsset: (url) => Boolean(storedFileKey(url)),
  async readAsset(url) {
    const key = storedFileKey(url)
    if (!key) return null
    const bytes = await readStoredObject(key, PACKAGE_LIMITS.assetBytes)
    if (!bytes || bytes.length > PACKAGE_LIMITS.assetBytes) return null
    const ext = key.split('.').pop().toLowerCase()
    const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }[ext]
    return type ? { bytes, type } : null
  },
  storeAsset: (principal, { bytes, type }) => storeFile({ body: bytes, key: newUploadKey(principal.userId, EXT[type] || 'png'), contentType: type }),
  remote: () => remote,
})
