// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox's own registered app for a vendor, as the broker uses it: only a resource the known
// provider lists (oauth.mjs KNOWN_PROVIDERS resources), its sign-in server as discovered (cached), the
// app's client id and secret from Cloud's Integration apps, and the scopes Slatebox asks for
// (chooseScopes: the app's own, else the least the resource needs). Connect never asks for more.
import { KNOWN_PROVIDERS, appFor, chooseScopes, resourcesOf } from '../oauth.mjs'
import { HubError } from './store.mjs'

const originOf = (address) => {
  try {
    return new URL(address).origin
  } catch {
    return null
  }
}

/**
 * @param {{ apps: () => Promise<object>, discover: (address: string) => Promise<object>, cacheMs?: number }} deps
 *   apps: Integration apps on Cloud (integration-apps.mjs apps()); discover: oauth.mjs discoverSignIn bound to Cloud's fetch
 */
// The cache holds at most maxEntries resources, the least recently discovered dropped first, so no
// caller can grow it.
export function createVendorApps({ apps, discover, cacheMs = 10 * 60_000, maxEntries = 64, now = Date.now }) {
  const cache = new Map()
  return async function vendorApp(vendor, resource) {
    const base = originOf(resource)
    if (!KNOWN_PROVIDERS[vendor] || !resourcesOf(vendor, {}).includes(base)) throw new HubError(400, 'vendor_not_eligible', 'That address is not the vendor\'s.')
    const key = `${vendor} ${resource}`
    let found = cache.get(key)
    if (!found || found.until < now()) {
      found = { value: await discover(resource), until: now() + cacheMs }
      cache.delete(key)
      cache.set(key, found)
      while (cache.size > maxEntries) cache.delete(cache.keys().next().value)
    }
    const meta = found.value
    const app = appFor(meta.issuer, await apps(), resource)
    if (!app || app.refused || !app.clientSecret) throw new HubError(503, 'vendor_not_eligible', 'Slatebox\'s app for that vendor is not set up.')
    const scopes = chooseScopes({ app, scopes: meta.scopes, server: meta.server, resource })
    return { server: { ...meta.server, tokenAccept: app.tokenAccept }, client: { clientId: app.clientId, clientSecret: app.clientSecret }, scopes }
  }
}
