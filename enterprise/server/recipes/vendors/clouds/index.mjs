// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The clouds a person connects for Living architecture: infrastructure, as a recipe vendor
// (ctx.vendor.clouds, opened only when the recipe's live setting names one: manifest.optional):
//   session(instance)          { list({ provider, regions }) }: what runs there, as the person who set the
//                              recipe up, read-only (read.mjs); a provider not connected answers
//                              { ok: false, error: 'sign_in_needed' } and the recipe says so, never fails
//   connections(userId)        each provider and whether the person connected it (the settings picker)
//   connectKey(userId, p, t)   Google Cloud and Azure: the flow of a sign-in in the vendor's own window
//                              (infra/cloud-connect.mjs); the rest: a read-only key, pasted once (Hetzner, Linode: a token; Scaleway: access key,
//                              secret key and Project ID), or AWS's role in two steps: checked with one read,
//                              sealed in the credentials vault (credentials.mjs), never shown again
//   disconnect(userId, p)      the key forgotten (an MCP provider is disconnected where it was connected:
//                              Integrations)
// AWS, Google Cloud, Azure, Linode, Scaleway and Kubernetes are read through the provider registry
// (registry-clouds.mjs, deps.registry); each says whether Connect is on here (its owner setup).
// One-click: DigitalOcean, OVHcloud and Vultr are signed in through their outside agent card
// (Integrations ?connect=<card>), whose OAuth sign-in leaves the token in the same vault, keyed by the
// person and the server's address; nothing here is a bring-your-own app.
//
// deps: { tokenFor(userId, address) → token|null (throws SignInNeeded), saveKey(userId, address, token),
//         removeKey(userId, address), hasCredential(userId, address) → bool, mcpSession(address, token, fn),
//         restGet(url, token) → JSON (GET only), registry? (registry-clouds.mjs), log?,
//         accountKey?(userId, address) → which sign-in or key stands there (credentials.mjs signInOf) }
// Which account a cloud is read as (accountsOf, and session's told): 'provider:account:<tag>', a tag that says nothing
// else. Sync to GitHub's yes to a public repository is for these (public-gate.mjs).
import { createHash } from 'node:crypto'
import { cloudNames } from '../../../../common/recipes/repo-sync.mjs'
import { INFRA_PROVIDERS, infraProvider, providerAddress } from '../../../../common/recipes/infra-providers.mjs'
import { readHetzner, readMcp } from './read.mjs'

export const CLOUDS_LIMITS = Object.freeze({ keyChars: 200 })
const KEY = /^[A-Za-z0-9_-]{20,200}$/

export function createCloudsVendor({ tokenFor, saveKey, removeKey, hasCredential, mcpSession, restGet, registry = null, accountKey = async () => null, log = () => {} }) {
  const refuse = (status, code, message) => Object.assign(new Error(message), { status, code })

  async function list(userId, { provider, regions = [], projects = [], subscriptions = [] }) {
    const p = infraProvider(provider)
    if (!p) return { provider, ok: false, error: 'unknown_provider' }
    if (p.registry) {
      if (!registry) return { provider, ok: false, error: 'not_set_up' }
      return registry.read(userId, p.id, { regions, ...(p.places && { [p.places.key]: { projects, subscriptions }[p.places.key] }) })
    }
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

  const accountTag = (provider, key) => `${provider}:account:${createHash('sha256').update(`${provider}\n${key}`).digest('hex').slice(0, 20)}`
  /** The accounts these clouds are connected to now (none: not connected; a project or subscription names itself). */
  async function accountsOf(userId, providers) {
    const out = []
    for (const id of providers || []) {
      const p = infraProvider(id)
      if (!p || p.places) continue
      const keys = p.registry ? (registry?.accountKeys ? await registry.accountKeys(userId, p.id) : [])
        : await Promise.all((p.addresses ? Object.values(p.addresses) : [p.address]).map((address) => accountKey(userId, address)))
      out.push(...keys.filter(Boolean).map((key) => accountTag(p.id, key)))
    }
    return [...new Set(out)]
  }
  /** A read, told with whose it was before its answer is given: kept, a slate can hold it (told throws: no answer). */
  async function toldList(userId, request, told) {
    const before = await accountsOf(userId, [request.provider]).catch((error) => {
      if (error?.name === 'SignInNeeded' || error?.code === 'needs_sign_in') return []
      throw error
    })
    const answer = await list(userId, request)
    if (answer.ok) await told([...new Set([...cloudNames(request), ...before, ...(await accountsOf(userId, [request.provider]))])])
    return answer
  }

  return {
    name: 'clouds',
    accountsOf,
    // no events of its own: the recipe runs on GitHub pushes and its schedule
    routes: () => [],
    async session(instance, { told = null } = {}) {
      const userId = instance.ownerId
      return Object.freeze({ list: (request) => (told ? toldList(userId, request || {}, told) : list(userId, request || {})) })
    },
    /** Each provider a person can connect now, and whether they did (names and links only). */
    async connections(userId) {
      // all asked at once: a slow one holds up no other
      const rows = await Promise.all(INFRA_PROVIDERS.map(async (p) => {
        if (p.registry) return registry ? registry.option(userId, p.id) : null
        const connected = await Promise.resolve(hasCredential(userId, p.address)).catch(() => false)
        return {
          value: p.id, label: p.name, via: p.via, connected: Boolean(connected), available: true,
          ...(p.via === 'mcp' && { connectUrl: `/integrations?connect=${encodeURIComponent(p.galleryId)}` }),
          ...(p.via === 'key' && { fields: p.fields.map((f) => ({ ...f })), keyHint: p.keyHint, keyLinks: p.keyLinks }),
          ...(p.regions?.length && { regions: [...p.regions] }),
        }
      }))
      return rows.filter(Boolean)
    },
    /**
     * A pasted read-only key (or AWS's role), checked with one read before it is kept. input: the token,
     * or { token } / { accessKey, secretKey, projectId } / { step: 'start' | 'finish', accountId }.
     * → { connected } (AWS start: { connected: false, link }; a sign-in: { connected: false, flowId, authHost })
     */
    async connectKey(userId, provider, input) {
      const p = infraProvider(provider)
      const given = input && typeof input === 'object' ? input : { token: input }
      if (p?.registry && registry && ['key', 'role', 'oauth'].includes(p.via)) return registry.connect(userId, p.id, given)
      if (!p || p.via !== 'key' || p.registry) throw refuse(400, 'invalid_request', 'That cloud signs in through its own page, not with a key.')
      const value = `${given.token ?? ''}`.trim()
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
      if (p?.registry && registry && ['key', 'role', 'oauth'].includes(p.via)) return registry.disconnect(userId, p.id)
      if (!p || p.via !== 'key' || p.registry) throw refuse(400, 'invalid_request', 'Disconnect that cloud in Integrations, where it was connected.')
      await removeKey(userId, p.address)
      return { connected: false }
    },
  }
}
