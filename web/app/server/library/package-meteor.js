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
import { CLOUD_LIBRARY_ORIGIN, SYNC_SETTING_ID, createCloudSource, librarySyncState } from './cloud-source.mjs'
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
async function fetchJson(url, { maxBytes }) {
  const target = new URL(url)
  if (origin() === CLOUD_LIBRARY_ORIGIN || target.protocol === 'https:') {
    const { bytes } = await safeFetch(url, { allowHosts: [new URL(origin()).hostname], userAgent: 'Slatebox', accept: 'application/json', contentTypes: ['application/json'], maxBytes, timeoutMs: 15000 })
    return JSON.parse(bytes.toString('utf8'))
  }
  if (target.origin !== new URL(origin()).origin) throw new Error('That address is not the library this server reads.')
  const response = await fetch(url, { method: 'GET', redirect: 'error', credentials: 'omit', headers: { 'user-agent': 'Slatebox', accept: 'application/json' }, signal: AbortSignal.timeout(15000) })
  if (response.status !== 200) throw Object.assign(new Error(`The library answered ${response.status}.`), { status: response.status })
  const text = await response.text()
  if (Buffer.byteLength(text) > maxBytes) throw new Error('The answer is too large.')
  return JSON.parse(text)
}

const storedSync = () => SystemSettings.findOneAsync({ _id: SYNC_SETTING_ID }, { fields: { on: 1 } })
// Slatebox Cloud is the Slatebox library: it never fetches from itself.
const syncState = async () => (isCloudEdition(Meteor.settings) ? { on: false, locked: true, by: 'cloud' } : librarySyncState({ env: process.env, settings: Meteor.settings, stored: await storedSync() }))

/** Admin › Library's switch (library.setSync): stored, then answered as it stands (the operator's setting still wins). */
export const librarySync = {
  state: syncState,
  async set(on, userId) {
    await SystemSettings.rawCollection().updateOne({ _id: SYNC_SETTING_ID }, { $set: { on: Boolean(on), by: userId, at: new Date() } }, { upsert: true })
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
