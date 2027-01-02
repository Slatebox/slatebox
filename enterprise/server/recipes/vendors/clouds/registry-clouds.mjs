// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The six registry clouds (AWS, Google Cloud, Azure, Linode, Scaleway, Kubernetes: enterprise/server/infra)
// for the clouds vendor: whether Connect is on here, whether a person connected each, connecting the ones
// a person connects with a key or a role, and one run's read, as the recipe's answer (registry-shape.mjs).
// Read-only by design: every read goes through the provider's own guard (registry.mjs readOnlyCheck);
// this file never sends a request of its own except the one read that checks a pasted key.
//
// Where each person's access is sealed (the credentials vault, never shown back, never logged):
//   linode      infra:linode    the personal access token
//   scaleway    infra:scaleway  access key, secret key and Project ID (providers/scaleway.mjs saveConnection)
//   aws         infra:aws       { accountId, roleName, externalId } (not a secret: Slatebox's own principal
//                               signs; the ExternalId is kept here so only this connection's role is assumed)
//   gcp         google://cloud  the Google sign-in (infra/cloud-connect.mjs, which keeps and renews it)
//   azure       infra:azure     the Microsoft sign-in (the same)
//   kubernetes  —               the person's own cluster connections; a run reads only their snapshots
//                               (connections.snapshotsFor(ownerId)), never another person's cluster
//
// Owner setup (docs/infra-providers.md): Connect is off for AWS until Slatebox's principal and the role
// template are set (settings.infra.aws), for Google Cloud until Google approved the read-only scope
// (settings.connectors.google.verifiedScopes), for Azure until its own Microsoft app is entered and
// settings.infra.azure.enabled, for Kubernetes until settings.infra.kubernetes.enabled (the reporter image is
// published). Linode and Scaleway need nothing.
//
// deps: { vault: () => { tokenFor, save, remove, describe }, fetch: () => fetch, settings: () => object,
//         env, master, open, kubernetes: () => service | null,
//         signIns: () => infra/cloud-connect.mjs's service | null (Google Cloud, Azure), inventoryAll, randomBytes }
import { randomBytes as cryptoRandomBytes } from 'node:crypto'
import { infraProvider, OWNER_SETUP, REGISTRY_PROVIDER_IDS } from '../../../../common/recipes/infra-providers.mjs'
import { inventoryAll as registryInventoryAll, providerCard } from '../../../infra/registry.mjs'
import * as aws from '../../../infra/providers/aws.mjs'
import * as scaleway from '../../../infra/providers/scaleway.mjs'
import { LINODE_API } from '../../../infra/providers/linode.mjs'
import { azureOffered, gcpOffered } from '../../../infra/cloud-connect.mjs'
import { liveFromInventory } from './registry-shape.mjs'

const refuse = (status, code, message) => Object.assign(new Error(message), { status, code })
const LINODE_TOKEN = /^[A-Za-z0-9]{40,100}$/
const SIGN_IN = /needs_sign_in|SignInNeeded/
const parse = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export const isRegistryProvider = (id) => REGISTRY_PROVIDER_IDS.includes(id)

export function createRegistryClouds({ vault, fetch, settings = () => ({}), env = {}, master = null, open = null, kubernetes = () => null, signIns = () => null, inventoryAll = registryInventoryAll, randomBytes = cryptoRandomBytes, log = () => {} }) {
  const conf = () => settings() || {}
  const principal = () => {
    try {
      return aws.principalFrom({ settings: conf(), env, master, open })
    } catch {
      return null
    }
  }
  // where AWS's page fetches the role template: beside the other three values, in settings or the environment
  const templateUrl = () => conf().infra?.aws?.templateUrl || env.SLATEBOX_AWS_TEMPLATE_URL || null
  const k8s = () => {
    const service = kubernetes()
    return service?.connections ? service : null
  }
  /** Whether Connect is on here (owner setup done, and a connect page there is). → null, or why not in words */
  function notReady(id) {
    const p = infraProvider(id)
    if (!p?.registry) return 'unknown'
    const setUp = {
      aws: () => Boolean(principal() && templateUrl()),
      gcp: () => gcpOffered(conf()),
      azure: () => azureOffered(conf()),
      kubernetes: () => conf().infra?.kubernetes?.enabled === true && Boolean(k8s()),
    }[id]
    if (setUp && !setUp()) return OWNER_SETUP[id]
    return null
  }
  // a sealed value, or null when there is none (a missing sign-in is "not connected", never an error)
  async function sealed(userId, address) {
    try {
      return (await vault().tokenFor(userId, address)) || null
    } catch (error) {
      if (SIGN_IN.test(`${error?.code ?? ''} ${error?.name ?? ''}`)) return null
      throw error
    }
  }
  // AWS's own page for the stack that adds this connection's role
  const awsLink = (c) => aws.quickCreateLink({ templateUrl: templateUrl(), principalArn: principal()?.principalArn, externalId: c.externalId, roleName: c.roleName })
  const awsConnection = async (userId) => {
    const c = parse(await sealed(userId, infraProvider('aws').address))
    return c && c.accountId ? c : null
  }
  async function clusters(userId) {
    const service = k8s()
    if (!service) return []
    return (await service.connections.list({ ownerId: userId })).filter((c) => c.mode === 'agent' && c.state !== 'revoked')
  }

  /** Whether the person connected it: { connected, waiting? } (Kubernetes: a cluster that sent a snapshot). */
  async function status(userId, id) {
    const p = infraProvider(id)
    if (id === 'kubernetes') {
      const mine = await clusters(userId).catch(() => [])
      return { connected: mine.some((c) => c.state === 'active'), clusters: mine.map((c) => ({ id: c.id, name: c.name, state: c.state })) }
    }
    if (id === 'aws') {
      const c = parse(await sealed(userId, p.address).catch(() => null))
      return { connected: Boolean(c?.accountId), ...(c && !c.accountId && { waiting: true, link: awsLink(c) }) }
    }
    if (p.via === 'oauth') return (await signIns()?.status(userId, id)) || { connected: false }
    const doc = await Promise.resolve(vault().describe(userId, p.address)).catch(() => null)
    return { connected: Boolean(doc && doc.status !== 'needs_sign_in') }
  }

  /** The picker's row for one provider: names, links, what to paste, and whether Connect is on. */
  async function option(userId, id) {
    const p = infraProvider(id)
    const card = providerCard(id)
    // set up, but nothing to sign in with on this server (no Google client or Microsoft app, no key to seal with): not offered either
    const why = notReady(id) || (p.via === 'oauth' && !(await Promise.resolve(signIns()?.ready(id)).catch(() => false)) ? OWNER_SETUP[id] : null)
    const now = why ? { connected: false } : await status(userId, id).catch(() => ({ connected: false }))
    return {
      value: p.id, label: p.name, via: p.via, connected: now.connected, available: !why,
      ...(why && { setupNote: why }),
      ...(now.waiting && { waiting: true, ...(now.link && { link: now.link }) }),
      ...(p.places && { pick: { ...p.places } }),
      ...(now.again && { again: true }),
      ...(now.places && { places: now.places }),
      ...(now.more && { more: true }),
      ...(now.note && { note: now.note }),
      ...(now.retry && { retry: true }),
      ...(now.left && { left: now.left }),
      ...(now.clusters && { clusters: now.clusters }),
      summary: card.summary, never: card.never, steps: [...card.steps],
      ...(p.fields && { fields: p.fields.map((f) => ({ ...f })) }),
      ...(p.keyHint && { keyHint: p.keyHint }),
      keyLinks: [...(p.keyLinks || []), ...card.accessLinks].filter((l, k, all) => all.findIndex((x) => x.href === l.href) === k).slice(0, 4),
      ...(p.regions?.length && { regions: [...p.regions] }),
    }
  }

  /**
   * Connect: a sign-in in the vendor's own window (Google Cloud, Azure: { connected: false, flowId, authHost }),
   * or with what the person pasted (Linode, Scaleway) or AWS's two steps (start: the stack to create;
   * finish: the account number, checked by taking the role once). Checked with one read before anything
   * is kept. → { connected } (AWS start: { connected: false, link })
   */
  async function connect(userId, id, input = {}) {
    const p = infraProvider(id)
    const why = notReady(id)
    if (why) throw refuse(409, 'not_set_up', why)
    if (id === 'linode') {
      const token = `${input.token ?? ''}`.trim()
      if (!LINODE_TOKEN.test(token)) throw refuse(400, 'invalid_key', 'That does not look like a Linode personal access token.')
      const res = await fetch()(`${LINODE_API}/linode/instances?page=1&page_size=25`, { method: 'GET', headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, redirect: 'error' })
        .catch(() => { throw refuse(502, 'unreachable', 'Could not reach Linode. Try again in a moment.') })
      if (res.status === 401) throw refuse(400, 'invalid_key', 'Linode did not take that token. Make one with Read Only access and paste it again.')
      if (!res.ok && res.status !== 403) throw refuse(502, 'unreachable', 'Could not reach Linode. Try again in a moment.')
      await vault().save({ userId, address: p.address, resource: LINODE_API, issuer: 'key', kind: 'key', tokens: { accessToken: token } })
      return { connected: true }
    }
    if (id === 'scaleway') {
      let c
      try {
        c = scaleway.parseConnection(input)
      } catch (error) {
        throw refuse(400, 'invalid_key', error.message)
      }
      const path = '/instance/v1/zones/fr-par-1/servers'
      if (!scaleway.READS.some((re) => re.test(path))) throw refuse(500, 'read_only', 'Slatebox only reads Scaleway.')
      const res = await fetch()(`${scaleway.API}${path}?page=1&per_page=1&project=${encodeURIComponent(c.projectId)}`, { method: 'GET', headers: { 'X-Auth-Token': c.secretKey, accept: 'application/json' }, redirect: 'error' })
        .catch(() => { throw refuse(502, 'unreachable', 'Could not reach Scaleway. Try again in a moment.') })
      if (res.status === 401) throw refuse(400, 'invalid_key', 'Scaleway did not take that key. Check the secret key and paste it again.')
      if (res.status === 403) throw refuse(400, 'invalid_key', 'That key cannot read Instances. Give its IAM application the read-only permission sets and try again.')
      if (!res.ok) throw refuse(502, 'unreachable', 'Could not reach Scaleway. Try again in a moment.')
      await scaleway.saveConnection(vault(), { userId, input: c })
      return { connected: true }
    }
    if (id === 'aws') {
      const who = principal()
      if (input.step === 'start') {
        // begun before and not finished: the same role again, so a stack already made for it still works
        const before = parse(await sealed(userId, p.address))
        if (before?.accountId) return { connected: true }
        if (before?.externalId) return { connected: false, link: awsLink(before) }
        const fresh = aws.newConnection({ randomBytes })
        const link = awsLink(fresh)
        await vault().save({ userId, address: p.address, resource: 'https://sts.amazonaws.com', issuer: 'key', kind: 'key', tokens: { accessToken: JSON.stringify(fresh) } })
        return { connected: false, link }
      }
      const begun = parse(await sealed(userId, p.address))
      if (!begun?.externalId) throw refuse(409, 'not_started', 'Start with Connect AWS: it opens the stack to create first.')
      let connection
      try {
        connection = aws.connectionFrom({ accountId: input.accountId, roleName: begun.roleName, externalId: begun.externalId })
      } catch (error) {
        throw refuse(400, 'invalid_request', error.message)
      }
      // the role is taken once (AssumeRole) and nothing listed: it proves the stack is there
      try {
        await aws.inventory({ fetch: fetch(), principal: () => who.credentials(), connection, services: [] })
      } catch {
        throw refuse(400, 'invalid_key', 'AWS did not let Slatebox take the role yet. Check the stack finished creating in that account, then try again.')
      }
      await vault().save({ userId, address: p.address, resource: 'https://sts.amazonaws.com', issuer: 'key', kind: 'key', tokens: { accessToken: JSON.stringify({ accountId: connection.accountId, roleName: connection.roleName, externalId: connection.externalId }) } })
      return { connected: true }
    }
    if (p.via === 'oauth') {
      const service = signIns()
      if (!service) throw refuse(409, 'not_set_up', OWNER_SETUP[id])
      return { connected: false, ...(await service.start(userId, id, { directory: input.directory })) }
    }
    throw refuse(400, 'invalid_request', `${p.name} connects another way.`)
  }

  async function disconnect(userId, id) {
    const p = infraProvider(id)
    if (id === 'scaleway') await scaleway.forgetConnection(vault(), userId)
    else if (['linode', 'aws'].includes(id)) await vault().remove(userId, p.address, { revoke: false })
    else if (p?.via === 'oauth' && signIns()) return signIns().disconnect(userId, id)
    else throw refuse(400, 'invalid_request', `Disconnect ${p?.name || 'that cloud'} where it was connected.`)
    return { connected: false }
  }

  /** One provider's connections for a run: [{ provider, key, ctx, regions, only? }] (the registry's shape). */
  async function connectionsFor(userId, id, regions, picked) {
    const p = infraProvider(id)
    // the guarded fetch, opened when a provider sends (Kubernetes reads stored snapshots and never does)
    const f = (url, init) => fetch()(url, init)
    if (id === 'linode') {
      if (!(await sealed(userId, p.address))) return []
      return [{ provider: id, ctx: { fetch: f, token: () => sealed(userId, p.address) }, regions }]
    }
    if (id === 'scaleway') {
      const connection = await scaleway.connectionFrom(vault(), userId).catch(() => null)
      return connection ? [{ provider: id, ctx: { fetch: f, connection }, regions }] : []
    }
    if (id === 'aws') {
      const connection = await awsConnection(userId)
      const who = principal()
      return connection && who ? [{ provider: id, ctx: { fetch: f, principal: () => who.credentials(), connection }, regions }] : []
    }
    if (p.via === 'oauth') {
      if (!(await sealed(userId, p.address))) return []
      const ctx = await signIns()?.contextOf(userId, id)
      return ctx ? [{ provider: id, ctx, regions, only: { [p.places.key]: picked } }] : []
    }
    if (id === 'kubernetes') {
      const service = k8s()
      // the person's own clusters only, through their own snapshot reader (never latest(): no owner check)
      const snapshots = service.connections.snapshotsFor(userId)
      return (await clusters(userId)).filter((c) => c.state === 'active').map((c) => ({ provider: id, key: c.id, ctx: { connection: { id: c.id, name: c.name, mode: 'agent' }, snapshots }, regions }))
    }
    return []
  }

  /**
   * One run's read of one provider, as the recipe's answer. projects, subscriptions: what this recipe's
   * settings picked (Google Cloud, Azure); with none picked nothing is read ('nothing_picked'), so a
   * recipe never draws a project of the person's that its team was not meant to see.
   */
  async function read(userId, id, { regions = [], ...rest } = {}) {
    if (notReady(id)) return { provider: id, ok: false, error: 'not_set_up' }
    const p = infraProvider(id)
    const picked = p.places ? (Array.isArray(rest[p.places.key]) ? rest[p.places.key] : []) : null
    const conns = await connectionsFor(userId, id, regions, picked)
    if (!conns.length) return { provider: id, ok: false, error: 'sign_in_needed' }
    if (picked && !picked.length) return { provider: id, ok: false, error: 'nothing_picked' }
    const inv = await inventoryAll(conns)
    for (const run of inv.runs || []) if (run.error) log({ vendor: 'clouds', provider: id, code: run.error.code })
    return liveFromInventory(id, inv, { regions })
  }

  /** Which accounts a provider is read as: an AWS connection, a Scaleway project, each cluster, a key. (Google Cloud and Azure: their projects and subscriptions say it.) */
  async function accountKeys(userId, id) {
    const p = infraProvider(id)
    if (!p || p.places) return []
    if (id === 'kubernetes') return (await clusters(userId)).map((c) => c.id)
    if (id === 'aws') {
      // (its external id: made for this one connection, and no account number is kept in a yes)
      const connection = await awsConnection(userId)
      return connection ? [`${connection.accountId}\n${connection.externalId}`] : []
    }
    return [await vault().signInOf(userId, p.address)].filter(Boolean)
  }

  return { notReady, status, option, connect, disconnect, read, accountKeys }
}
