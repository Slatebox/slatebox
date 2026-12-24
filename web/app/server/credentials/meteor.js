/* eslint-disable no-console */
// The Meteor side of certificates (core.mjs): the collections, the issuer's keys and identity, and
// the public routes (routes.mjs). Everything it calls is pure and tested without Meteor
// (scripts/credentials.test.mjs).
//
// Who signs:
//   Slatebox Cloud signs as did:web:slatebox.com with Slatebox's own key, a sealed server-side
//   secret (SLATEBOX_CREDENTIAL_SIGNING_KEY, or settings.credentials.signingKey), rotated yearly by
//   the owner (docs/credentials-signing.md). Cloud never makes a key itself: without one,
//   certificates are off.
//   A self-hosted server signs as did:web:<its own host>. It uses a key its administrator set the
//   same way, or else makes its own on first boot and keeps it sealed with the server's
//   key-encryption key (key-store.mjs), rotating it once a year.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'
import { requestBucket } from '../metering/client-address.mjs'
import { safeFetch } from '../common/safe-fetch.mjs'
import { loadMasterKey } from '../metering/vault.mjs'
import { createCredentials, MAX_CREDENTIAL_BYTES } from './core.mjs'
import { didWebFromOrigin } from './did.mjs'
import { createSealedKeyStore } from './key-store.mjs'
import { keyRingFromConfig } from './keys.mjs'
import { createCredentialStore, ensureCredentialIndexes } from './store.mjs'
import { mountCredentialRoutes } from './routes.mjs'

const IssuedCredentials = new Mongo.Collection('issuedCredentials')
const CredentialStatusSlots = new Mongo.Collection('credentialStatusSlots')
const CredentialStatusLists = new Mongo.Collection('credentialStatusLists')
const CredentialKeys = new Mongo.Collection('credentialKeys')
const raw = {
  credentials: IssuedCredentials.rawCollection(),
  slots: CredentialStatusSlots.rawCollection(),
  lists: CredentialStatusLists.rawCollection(),
}

const origin = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, '')
const cloud = () => isCloudEdition(Meteor.settings)

function issuer() {
  const own = Meteor.settings.credentials?.issuer || {}
  if (cloud()) return { did: own.did || 'did:web:slatebox.com', name: own.name || 'Slatebox', url: own.url || 'https://slatebox.com', ...(own.email && { email: own.email }), ...(own.image && { image: own.image }) }
  return { did: didWebFromOrigin(origin()), name: own.name || `Slatebox at ${new URL(origin()).host}`, url: own.url || origin(), ...(own.email && { email: own.email }), ...(own.image && { image: own.image }) }
}

let ring = null

export const credentials = createCredentials({
  keyRing: () => ring,
  issuer,
  origin,
  store: createCredentialStore(raw, { newListId: () => Random.id(12) }),
  newId: () => Random.id(24),
  fetchJson: async (url) => {
    const { bytes } = await safeFetch(url, { maxBytes: MAX_CREDENTIAL_BYTES, timeoutMs: 8000, contentTypes: ['application/json', 'application/ld+json', 'application/vc+ld+json', 'application/vc', 'text/plain'], accept: 'application/vc+ld+json, application/ld+json, application/json' })
    return bytes.toString('utf8')
  },
})

/**
 * This server's library package signer (server/library/package.mjs signPackage): its issuer DID and current key, or null
 * while it has none. A package is signed over its digest; the DID document this server already publishes checks it.
 */
export function packageSigner() {
  if (!ring) return null
  const { did } = issuer()
  const signer = ring.signer(did)
  return { did, kid: ring.current.id, sign: (bytes) => signer.sign({ data: bytes }) }
}
export const issuerDid = () => issuer().did
export const ownDidDocument = () => (ring ? credentials.didDocument() : null)

export function mountCredentials(app) {
  mountCredentialRoutes(app, { credentials, origin, addressOf: requestBucket })
}

Meteor.startup(async () => {
  await ensureCredentialIndexes(raw).catch((error) => console.error('[credentials] indexes', error?.message))
  try {
    ring = keyRingFromConfig({ settings: Meteor.settings, env: process.env })
    if (!ring && !cloud()) {
      ring = await createSealedKeyStore({ keys: CredentialKeys.rawCollection(), master: loadMasterKey(process.env), log: (line) => console.log(`[credentials] ${line}`) }).load()
    }
  } catch (error) {
    ring = null
    console.error('[credentials] certificates are off:', error?.message)
    return
  }
  // The course page distinguishes a signed certificate from a local completion record.
  if (Meteor.settings.public) Meteor.settings.public.courseCertificates = credentials.ready()
  if (!ring) return console.log('[credentials] certificates are off: no signing key is set (docs/credentials-signing.md)')
  console.log(`[credentials] signing certificates as ${issuer().did} with key ${ring.current.id}`)
  if (cloud() && ring.due()) console.error(`[credentials] the signing key ${ring.current.id} is over a year old: rotate it (docs/credentials-signing.md)`)
})
