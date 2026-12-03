// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The clouds a person connects for Living architecture: infrastructure, as a recipe vendor
// (ctx.vendor.clouds, opened only when the recipe's live setting names one: manifest.optional):
//   session(instance)          { list({ provider, regions }) }: what runs there, as the person who set the
//                              recipe up, read-only (read.mjs); a provider not connected answers
//                              { ok: false, error: 'sign_in_needed' } and the recipe says so, never fails
//   connections(userId)        each provider and whether the person connected it (the settings picker)
//   connectKey(userId, p, t)   Hetzner's read-only token, pasted once: checked with one read, sealed in the
//                              credentials vault (credentials.mjs), never shown again
//   disconnect(userId, p)      the key forgotten (an MCP provider is disconnected where it was connected:
//                              Integrations)
// One-click: DigitalOcean, OVHcloud and Vultr are signed in through their outside agent card
// (Integrations ?connect=<card>), whose OAuth sign-in leaves the token in the same vault, keyed by the
// person and the server's address; nothing here is a bring-your-own app.
//
// deps: { tokenFor(userId, address) → token|null (throws SignInNeeded), saveKey(userId, address, token),
//         removeKey(userId, address), hasCredential(userId, address) → bool, mcpSession(address, token, fn),
//         restGet(url, token) → JSON (GET only), log? }
import { INFRA_PROVIDERS, infraProvider, providerAddress } from '../../../../common/recipes/infra-providers.mjs'
import { readHetzner, readMcp } from './read.mjs'

export const CLOUDS_LIMITS = Object.freeze({ keyChars: 200 })
const KEY = /^[A-Za-z0-9_-]{20,200}$/

export function createCloudsVendor({ tokenFor, saveKey, removeKey, hasCredential, mcpSession, restGet, log = () => {} }) {
  const refuse = (status, code, message) => Object.assign(new Error(message), { status, code })

  async function list(userId, { provider, regions = [] }) {
    const p = infraProvider(provider)
    if (!p || p.later) return { provider, ok: false, error: 'unknown_provider' }
    // OVHcloud: one address per area (eu, us, ca); the rest one address
    const areas = p.addresses ? [...new Set((regions.length ? regions : ['eu']).filter((r) => p.addresses[r]))] : [null]
    const out = { provider, ok: true, kinds: [], partial: [], resources: [] }
    for (const area of areas) {
      const address = providerAddress(p, area)
      let token
      try {
        token = await tokenFor(userId, address)
      } catch (error) {
        if (error?.name === 'SignInNeeded' || error?.code === 'needs_sign_in') return { provider, ok: false, error: 'sign_in_needed' }
        throw error
      }
      if (!token) return { provider, ok: false, error: 'sign_in_needed' }
      let got
      try {
        got = p.via === 'key'
          ? await readHetzner((path) => restGet(`${address}${path}`, token), { regions })
          : await mcpSession(address, token, (mcp) => readMcp(mcp, { router: Boolean(p.router) }))
      } catch (error) {
        log({ vendor: 'clouds', provider, code: error?.code || 'unreachable' })
        if (error?.status === 401 || error?.code === 'needs_sign_in') return { provider, ok: false, error: 'sign_in_needed' }
        return { provider, ok: false, error: error?.code || 'unreachable' }
      }
      if (!got?.ok) return { provider, ok: false, error: got?.error || 'unreachable' }
      out.kinds = [...new Set([...out.kinds, ...got.kinds])]
      out.partial = [...new Set([...out.partial, ...(got.partial || [])])]
      out.resources.push(...got.resources.map((r) => ({ ...r, ...(area && !r.region && { region: area }) })))
    }
    return out
  }

  return {
    name: 'clouds',
    // no events of its own: the recipe runs on GitHub pushes and its schedule
    routes: () => [],
    async session(instance) {
      const userId = instance.ownerId
      return Object.freeze({ list: (request) => list(userId, request || {}) })
    },
    /** Each provider a person can connect now, and whether they did (names and links only). */
    async connections(userId) {
      const out = []
      for (const p of INFRA_PROVIDERS.filter((x) => !x.later)) {
        const connected = await Promise.resolve(hasCredential(userId, p.address)).catch(() => false)
        out.push({
          value: p.id, label: p.name, via: p.via, connected: Boolean(connected),
          ...(p.via === 'mcp' && { connectUrl: `/integrations?connect=${encodeURIComponent(p.galleryId)}` }),
          ...(p.via === 'key' && { keyHint: p.keyHint, keyLinks: p.keyLinks }),
          ...(p.regions?.length && { regions: [...p.regions] }),
        })
      }
      return out
    },
    /** A pasted read-only key, checked with one read before it is kept. → { connected: true } */
    async connectKey(userId, provider, token) {
      const p = infraProvider(provider)
      if (!p || p.via !== 'key') throw refuse(400, 'invalid_request', 'That cloud signs in through its own page, not with a key.')
      const value = `${token ?? ''}`.trim()
      if (!KEY.test(value)) throw refuse(400, 'invalid_key', `That does not look like a ${p.name} API token.`)
      try {
        await restGet(`${p.address}/servers?per_page=1`, value)
      } catch (error) {
        if (error?.status === 401 || error?.status === 403) throw refuse(400, 'invalid_key', `${p.name} did not take that token. Make one with Read permission and paste it again.`)
        throw refuse(502, 'unreachable', `Could not reach ${p.name}. Try again in a moment.`)
      }
      await saveKey(userId, p.address, value)
      return { connected: true }
    },
    async disconnect(userId, provider) {
      const p = infraProvider(provider)
      if (!p || p.via !== 'key') throw refuse(400, 'invalid_request', 'Disconnect that cloud in Integrations, where it was connected.')
      await removeKey(userId, p.address)
      return { connected: false }
    },
  }
}
