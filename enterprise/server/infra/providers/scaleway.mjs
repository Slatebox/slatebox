// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Scaleway, for Living architecture's infrastructure recipe: reads what runs in a Scaleway Project
// (Instances and their security groups, Kapsule clusters and pools, Load Balancers, VPCs and Private
// Networks, Managed Databases for PostgreSQL/MySQL and Redis, Object Storage buckets, DNS zones,
// Serverless Containers and Functions) and returns it as resources and edges for the slate.
//
// READ-ONLY BY DESIGN. Every request goes through readGet(), which sends GET only, and only to a
// path on the READS list below (list calls, nothing else). The key the customer makes carries
// read-only permission sets (READ_ONLY_POLICY), so even a bug here could not change anything.
//
// Connect: Scaleway has no OAuth for outside apps, so this is a key, not a click. The customer makes
// an IAM application with the read-only policy, makes an API key for it, and pastes the access key,
// secret key and Project ID. The four values are sealed together in the sign-in vault
// (enterprise/server/credentials.mjs, kind 'key') under VAULT_ADDRESS. The secret key is sent only
// to api.scaleway.com (X-Auth-Token) and used only to sign Object Storage requests; it never reaches
// a result, a note, an error message or a log line.
import { upTo } from '/imports/api/common/mermaid/text-scan.mjs'
import { createHash, createHmac } from 'node:crypto'

export const id = 'scaleway'
export const name = 'Scaleway'
export const API = 'https://api.scaleway.com'
export const VAULT_ADDRESS = 'infra:scaleway'

// Regions and their Availability Zones (zoned APIs: Instances, Load Balancers, Redis).
export const ZONES = Object.freeze({
  'fr-par': ['fr-par-1', 'fr-par-2', 'fr-par-3'],
  'nl-ams': ['nl-ams-1', 'nl-ams-2', 'nl-ams-3'],
  'pl-waw': ['pl-waw-1', 'pl-waw-2', 'pl-waw-3'],
})
export const REGIONS = Object.freeze(Object.keys(ZONES))

export const LIMITS = Object.freeze({ maxResources: 2000, pageSize: 100, maxPages: 50, timeoutMs: 15000 })

// The policy the customer attaches to the Slatebox IAM application, scoped to the Project(s) to map.
// Each set is list-and-read only; ObjectStorageBucketsRead lists buckets without reading objects.
export const READ_ONLY_POLICY = Object.freeze({
  name: 'slatebox-infra-read',
  description: 'Slatebox Living architecture: list and read only',
  scope: 'Access to resources: the Project(s) to map',
  permissionSets: Object.freeze([
    'InstancesReadOnly',
    'KubernetesReadOnly',
    'LoadBalancersReadOnly',
    'VPCReadOnly',
    'PrivateNetworksReadOnly',
    'RelationalDatabasesReadOnly',
    'RedisReadOnly',
    'ObjectStorageBucketsRead',
    'DomainsDNSReadOnly',
    'ContainersReadOnly',
    'FunctionsReadOnly',
  ]),
})

export const connect = Object.freeze({
  kind: 'token',
  scopes: READ_ONLY_POLICY.permissionSets,
  fields: Object.freeze([
    { key: 'accessKey', label: 'Access key', secret: false },
    { key: 'secretKey', label: 'Secret key', secret: true },
    { key: 'projectId', label: 'Project ID', secret: false },
  ]),
  help: [
    'In the Scaleway console, open IAM, then Applications, and create an application named Slatebox.',
    `Create a policy named ${READ_ONLY_POLICY.name} for that application. Give it one rule scoped to the Project you want mapped, with these permission sets: ${READ_ONLY_POLICY.permissionSets.join(', ')}.`,
    'Open the application, create an API key, and set its preferred Project to that same Project (Object Storage lists the buckets of the preferred Project).',
    'Paste the access key, the secret key and the Project ID here. Slatebox seals them and only ever reads: it cannot create, change or delete anything.',
  ].join('\n'),
})

// Gallery-style card for the connect screen.
export const card = Object.freeze({
  id,
  name,
  group: 'infrastructure',
  summary: 'Maps what runs in your Scaleway Project onto your architecture slate. Read only.',
  reads: Object.freeze([
    'Instances and security groups',
    'Kubernetes Kapsule clusters and node pools',
    'Load Balancers and their backends',
    'VPCs and Private Networks',
    'Managed Databases for PostgreSQL, MySQL and Redis',
    'Object Storage buckets (names only, never objects)',
    'DNS zones',
    'Serverless Containers and Functions',
  ]),
  never: 'Never creates, changes or deletes anything, never reads object contents, environment variables or secrets.',
  connectKind: 'token',
  howToConnect: connect.help,
  fields: connect.fields,
})

// Every path this module may read, as patterns. readGet refuses anything else.
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const Z = '[a-z]{2}-[a-z]{3}-[0-9]'
const R = '[a-z]{2}-[a-z]{3}'
export const READS = Object.freeze([
  `^/instance/v1/zones/${Z}/servers$`,
  `^/instance/v1/zones/${Z}/security_groups$`,
  `^/k8s/v1/regions/${R}/clusters$`,
  `^/k8s/v1/regions/${R}/clusters/${UUID}/pools$`,
  `^/lb/v1/zones/${Z}/lbs$`,
  `^/lb/v1/zones/${Z}/lbs/${UUID}/backends$`,
  `^/lb/v1/zones/${Z}/lbs/${UUID}/private-networks$`,
  `^/vpc/v2/regions/${R}/vpcs$`,
  `^/vpc/v2/regions/${R}/private-networks$`,
  `^/rdb/v1/regions/${R}/instances$`,
  `^/redis/v1/zones/${Z}/clusters$`,
  '^/domain/v2beta1/dns-zones$',
  `^/containers/v1beta1/regions/${R}/namespaces$`,
  `^/containers/v1beta1/regions/${R}/containers$`,
  `^/functions/v1beta1/regions/${R}/namespaces$`,
  `^/functions/v1beta1/regions/${R}/functions$`,
].map((source) => new RegExp(source)))

export class ReadRefused extends Error {}

const isUuid = (value) => new RegExp(`^${UUID}$`).test(String(value || ''))

/** Checks what the customer pasted. Returns the clean connection or throws with a plain reason. */
export function parseConnection(input = {}) {
  const accessKey = String(input.accessKey ?? '').trim()
  const secretKey = String(input.secretKey ?? '').trim()
  const projectId = String(input.projectId ?? '').trim().toLowerCase()
  const organizationId = String(input.organizationId ?? '').trim().toLowerCase()
  if (!/^SCW[A-Z0-9]{17}$/.test(accessKey)) throw new Error('The access key starts with SCW and has 20 characters.')
  if (!isUuid(secretKey.toLowerCase())) throw new Error('The secret key is a UUID, like 11111111-2222-3333-4444-555555555555.')
  if (!isUuid(projectId)) throw new Error('The Project ID is a UUID. Find it under Project settings in the Scaleway console.')
  if (organizationId && !isUuid(organizationId)) throw new Error('The Organization ID is a UUID.')
  return { accessKey, secretKey: secretKey.toLowerCase(), projectId, ...(organizationId && { organizationId }) }
}

/** Seals the connection in the sign-in vault. Returns what anyone may know about it: never a key. */
export async function saveConnection(vault, { userId, input }) {
  const connection = parseConnection(input)
  await vault.save({
    userId, address: VAULT_ADDRESS, resource: API, issuer: 'scaleway', kind: 'key',
    tokens: { accessToken: JSON.stringify(connection), scopes: [...READ_ONLY_POLICY.permissionSets] },
  })
  return { provider: id, projectId: connection.projectId, accessKey: connection.accessKey }
}

/** Opens the sealed connection for a run, or null when there is none. */
export async function connectionFrom(vault, userId) {
  const sealed = await vault.tokenFor(userId, VAULT_ADDRESS)
  return sealed ? parseConnection(JSON.parse(sealed)) : null
}

/** Forgets the connection. Scaleway keys can't be revoked from here: the customer deletes the key in IAM. */
export const forgetConnection = (vault, userId) => vault.remove(userId, VAULT_ADDRESS, { revoke: false })

// ---- reading ----------------------------------------------------------------------------------

function redact(text, secrets) {
  let out = String(text ?? '')
  for (const secret of secrets) if (secret) out = out.split(secret).join('[redacted]')
  return out
}

function createReader(ctx, connection, limits) {
  const fetchImpl = ctx.fetch || globalThis.fetch
  const secrets = [connection.secretKey]

  /** The only way this module talks to Scaleway's API: GET, an allowed path, the key in a header. */
  async function readGet(path, query = {}) {
    if (!READS.some((pattern) => pattern.test(path))) throw new ReadRefused(`Not a read this provider makes: ${path}`)
    const url = new URL(API + path)
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
    const response = await fetchImpl(url.toString(), {
      method: 'GET',
      headers: { 'X-Auth-Token': connection.secretKey, accept: 'application/json' },
      // never follow a redirect: fetch keeps a custom X-Auth-Token header on a hop to another host
      redirect: 'error',
      signal: AbortSignal.timeout(limits.timeoutMs),
    })
    if (!response.ok) {
      const error = new Error(`Scaleway answered ${response.status} for ${path}`)
      error.status = response.status
      throw error
    }
    return { body: await response.json(), total: Number(response.headers?.get?.('x-total-count')) }
  }

  /** Reads every page of a list (page/page_size, or page/per_page for Instances), up to the caps. */
  async function readAll(path, key, { perPage = false, query = {}, room }) {
    const items = []
    let total = Infinity
    for (let page = 1; page <= limits.maxPages; page += 1) {
      const size = limits.pageSize
      const { body, total: header } = await readGet(path, { ...query, page, [perPage ? 'per_page' : 'page_size']: size })
      const batch = Array.isArray(body?.[key]) ? body[key] : []
      items.push(...batch)
      total = Number.isFinite(body?.total_count) ? body.total_count : Number.isFinite(header) ? header : total
      if (items.length >= room()) return { items, more: items.length < total || batch.length === size }
      if (batch.length < size || items.length >= total) return { items, more: false }
    }
    return { items, more: true, pagesCapped: true }
  }

  return { readGet, readAll, redact: (text) => redact(text, secrets) }
}

// Object Storage is S3: list buckets with a SigV4-signed GET to the region's endpoint.
const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const hmac = (key, data) => createHmac('sha256', key).update(data).digest()
export const S3_READS = Object.freeze([/^\/$/])

export function signS3Get({ host, region, path = '/', query = {}, accessKey, secretKey, now }) {
  if (!S3_READS.some((pattern) => pattern.test(path))) throw new ReadRefused(`Not a read this provider makes: ${path}`)
  const amzDate = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const day = amzDate.slice(0, 8)
  const payload = sha256('')
  const encode = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
  const canonicalQuery = Object.keys(query).sort().map((k) => `${encode(k)}=${encode(query[k])}`).join('&')
  const canonical = ['GET', path, canonicalQuery, `host:${host}`, `x-amz-content-sha256:${payload}`, `x-amz-date:${amzDate}`, '', 'host;x-amz-content-sha256;x-amz-date', payload].join('\n')
  const scope = `${day}/${region}/s3/aws4_request`
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n')
  const key = hmac(hmac(hmac(hmac('AWS4' + secretKey, day), region), 's3'), 'aws4_request')
  const signature = createHmac('sha256', key).update(toSign).digest('hex')
  return {
    url: `https://${host}${path}${canonicalQuery ? '?' + canonicalQuery : ''}`,
    headers: {
      authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${signature}`,
      'x-amz-content-sha256': payload,
      'x-amz-date': amzDate,
    },
  }
}

const unxml = (text) => String(text).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
const tag = (xml, name) => {
  const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(upTo(`${xml}`, `</${name}>`))
  return match ? unxml(match[1]) : null
}

export function parseBuckets(xml) {
  const buckets = []
  for (const match of upTo(String(xml), '</Bucket>').matchAll(/<Bucket>([\s\S]*?)<\/Bucket>/g)) {
    const bucketName = tag(match[1], 'Name')
    if (bucketName) buckets.push({ name: bucketName, creationDate: tag(match[1], 'CreationDate') })
  }
  return { buckets, next: tag(xml, 'ContinuationToken') }
}

// ---- shaping ----------------------------------------------------------------------------------

const rid = (type, value) => `scaleway:${type}:${value}`
const pick = (source, keys) => {
  const out = {}
  for (const key of keys) if (source?.[key] !== undefined && source[key] !== null) out[key] = source[key]
  return out
}

/**
 * inventory(ctx, { regions }) -> { resources, edges, capped, notes }
 * ctx: { connection } (or { vault, userId }), fetch?, now?, log?, limits? }
 */
export async function inventory(ctx = {}, { regions } = {}) {
  const limits = { ...LIMITS, ...(ctx.limits || {}) }
  const connection = ctx.connection ? parseConnection(ctx.connection) : ctx.vault ? await connectionFrom(ctx.vault, ctx.userId) : null
  if (!connection) throw new Error('Connect Scaleway first: paste a read-only API key.')
  const log = ctx.log || (() => {})
  const now = ctx.now || Date.now
  const fetchImpl = ctx.fetch || globalThis.fetch
  const reader = createReader({ ...ctx, fetch: fetchImpl }, connection, limits)
  const project = connection.projectId

  const asked = Array.isArray(regions) && regions.length ? regions : REGIONS
  const notes = []
  // lists this run read only part of, or not at all for a passing reason (drift then never reads
  // their missing resources as removed); a steady 403/404 is not one
  const incomplete = []
  const unknown = asked.filter((region) => !ZONES[region])
  if (unknown.length) notes.push(`Skipped regions Scaleway does not have: ${unknown.join(', ')}.`)
  const wanted = asked.filter((region) => ZONES[region])

  const resources = []
  const edges = []
  const seen = new Set()
  const capped = { limit: limits.maxResources, reached: false, skipped: [] }
  const room = () => limits.maxResources - resources.length

  const add = (resource) => {
    if (seen.has(resource.id)) return true
    if (room() <= 0) {
      capped.reached = true
      return false
    }
    seen.add(resource.id)
    resources.push({ provider: id, parentId: null, attrs: {}, ...resource })
    return true
  }
  const link = (from, to, kind) => edges.push({ from, to, kind })

  // Runs one list; a refusal or failure becomes a note and the rest goes on.
  async function step(label, fn) {
    if (room() <= 0) {
      capped.reached = true
      capped.skipped.push(label)
      return
    }
    try {
      await fn()
    } catch (error) {
      if (error instanceof ReadRefused) throw error
      const status = error?.status
      const reason = status === 401 ? 'the key was refused (check it is still active)'
        : status === 403 ? 'the key lacks the read-only permission for it'
        : status === 404 ? 'not offered there'
        : 'it could not be read'
      notes.push(`${label}: ${reason}.`)
      if (status !== 403 && status !== 404) incomplete.push(label)
      log('infra.scaleway.read_failed', { label, status: status ?? null, message: reader.redact(error?.message) })
    }
  }
  async function list(label, path, key, options = {}) {
    const result = await reader.readAll(path, key, { ...options, room })
    if (result.more) {
      capped.reached = capped.reached || !result.pagesCapped
      if (result.pagesCapped) incomplete.push(label)
      notes.push(result.pagesCapped ? `${label}: stopped after ${limits.maxPages} pages.` : `${label}: stopped at the ${limits.maxResources} resource cap.`)
    }
    return result.items
  }

  const serverIps = new Map() // ip -> server resource id, for Load Balancer backends

  for (const region of wanted) {
    // VPCs and Private Networks first, so everything else can attach to them.
    await step(`VPCs in ${region}`, async () => {
      for (const vpc of await list(`VPCs in ${region}`, `/vpc/v2/regions/${region}/vpcs`, 'vpcs', { query: { project_id: project } })) {
        add({ id: rid('vpc', vpc.id), kind: 'network', name: vpc.name, region, attrs: pick(vpc, ['is_default', 'routing_enabled', 'tags']) })
      }
    })
    await step(`Private Networks in ${region}`, async () => {
      for (const pn of await list(`Private Networks in ${region}`, `/vpc/v2/regions/${region}/private-networks`, 'private_networks', { query: { project_id: project } })) {
        const parent = pn.vpc_id ? rid('vpc', pn.vpc_id) : null
        if (!add({ id: rid('pn', pn.id), kind: 'subnet', name: pn.name, region, parentId: parent, attrs: { cidrs: (pn.subnets || []).map((s) => s.subnet).filter(Boolean), ...pick(pn, ['tags']) } })) break
        if (parent) link(parent, rid('pn', pn.id), 'contains')
      }
    })

    for (const zone of ZONES[region]) {
      await step(`Security groups in ${zone}`, async () => {
        for (const group of await list(`Security groups in ${zone}`, `/instance/v1/zones/${zone}/security_groups`, 'security_groups', { perPage: true, query: { project } })) {
          if (!add({ id: rid('sg', group.id), kind: 'firewall', name: group.name, region: zone, attrs: pick(group, ['inbound_default_policy', 'outbound_default_policy', 'stateful', 'project_default']) })) break
        }
      })
      await step(`Instances in ${zone}`, async () => {
        for (const server of await list(`Instances in ${zone}`, `/instance/v1/zones/${zone}/servers`, 'servers', { perPage: true, query: { project } })) {
          const serverId = rid('server', server.id)
          const ips = [...(server.public_ips || []).map((ip) => ip.address), server.public_ip?.address, server.private_ip].filter(Boolean)
          if (!add({ id: serverId, kind: 'compute', name: server.name, region: zone, attrs: { type: server.commercial_type, state: server.state, ips: [...new Set(ips)], ...pick(server, ['tags']) } })) break
          for (const ip of ips) serverIps.set(ip, serverId)
          if (server.security_group?.id) link(rid('sg', server.security_group.id), serverId, 'protects')
          for (const nic of server.private_nics || []) {
            if (nic.private_network_id) link(serverId, rid('pn', nic.private_network_id), 'attached')
            for (const ip of nic.ips || []) if (ip.address) serverIps.set(String(ip.address).split('/')[0], serverId)
          }
        }
      })
    }

    await step(`Kubernetes clusters in ${region}`, async () => {
      for (const cluster of await list(`Kubernetes clusters in ${region}`, `/k8s/v1/regions/${region}/clusters`, 'clusters', { query: { project_id: project } })) {
        const clusterId = rid('k8s', cluster.id)
        if (!add({ id: clusterId, kind: 'cluster', name: cluster.name, region, attrs: pick(cluster, ['version', 'status', 'type', 'cni', 'tags']) })) break
        if (cluster.private_network_id) link(clusterId, rid('pn', cluster.private_network_id), 'attached')
        await step(`Node pools of ${cluster.name}`, async () => {
          for (const pool of await list(`Node pools of ${cluster.name}`, `/k8s/v1/regions/${region}/clusters/${cluster.id}/pools`, 'pools')) {
            if (!add({ id: rid('pool', pool.id), kind: 'nodePool', name: pool.name, region: pool.zone || region, parentId: clusterId, attrs: pick(pool, ['node_type', 'size', 'min_size', 'max_size', 'autoscaling', 'status', 'version']) })) break
            link(clusterId, rid('pool', pool.id), 'contains')
          }
        })
      }
    })

    for (const zone of ZONES[region]) {
      await step(`Load Balancers in ${zone}`, async () => {
        for (const lb of await list(`Load Balancers in ${zone}`, `/lb/v1/zones/${zone}/lbs`, 'lbs', { query: { project_id: project } })) {
          const lbId = rid('lb', lb.id)
          if (!add({ id: lbId, kind: 'loadBalancer', name: lb.name, region: zone, attrs: { type: lb.type, status: lb.status, ips: (lb.ip || []).map((ip) => ip.ip_address).filter(Boolean), ...pick(lb, ['tags']) } })) break
          await step(`Backends of ${lb.name}`, async () => {
            for (const backend of await list(`Backends of ${lb.name}`, `/lb/v1/zones/${zone}/lbs/${lb.id}/backends`, 'backends')) {
              for (const ip of backend.pool || []) {
                const target = serverIps.get(ip)
                if (target) link(lbId, target, 'routes')
              }
            }
          })
          await step(`Private Networks of ${lb.name}`, async () => {
            for (const attachment of await list(`Private Networks of ${lb.name}`, `/lb/v1/zones/${zone}/lbs/${lb.id}/private-networks`, 'private_network')) {
              if (attachment.private_network_id) link(lbId, rid('pn', attachment.private_network_id), 'attached')
            }
          })
        }
      })
      await step(`Redis clusters in ${zone}`, async () => {
        for (const redis of await list(`Redis clusters in ${zone}`, `/redis/v1/zones/${zone}/clusters`, 'clusters', { query: { project_id: project } })) {
          const redisId = rid('redis', redis.id)
          if (!add({ id: redisId, kind: 'cache', name: redis.name, region: zone, attrs: { engine: 'redis', ...pick(redis, ['version', 'node_type', 'cluster_size', 'status', 'tags']) } })) break
          for (const endpoint of redis.endpoints || []) if (endpoint.private_network?.id) link(redisId, rid('pn', endpoint.private_network.id), 'attached')
        }
      })
    }

    await step(`Databases in ${region}`, async () => {
      for (const db of await list(`Databases in ${region}`, `/rdb/v1/regions/${region}/instances`, 'instances', { query: { project_id: project } })) {
        const dbId = rid('rdb', db.id)
        if (!add({ id: dbId, kind: 'database', name: db.name, region, attrs: pick(db, ['engine', 'status', 'node_type', 'is_ha_cluster', 'tags']) })) break
        for (const endpoint of db.endpoints || []) if (endpoint.private_network?.private_network_id) link(dbId, rid('pn', endpoint.private_network.private_network_id), 'attached')
      }
    })

    for (const [product, base, itemKey, itemKind] of [['Containers', 'containers', 'containers', 'container'], ['Functions', 'functions', 'functions', 'function']]) {
      await step(`${product} namespaces in ${region}`, async () => {
        for (const ns of await list(`${product} namespaces in ${region}`, `/${base}/v1beta1/regions/${region}/namespaces`, 'namespaces', { query: { project_id: project } })) {
          if (!add({ id: rid(`${base}-ns`, ns.id), kind: 'namespace', name: ns.name, region, attrs: { product: base, ...pick(ns, ['status']) } })) break
          if (ns.vpc_integration_activated && ns.private_network_id) link(rid(`${base}-ns`, ns.id), rid('pn', ns.private_network_id), 'attached')
        }
      })
      await step(`${product} in ${region}`, async () => {
        for (const item of await list(`${product} in ${region}`, `/${base}/v1beta1/regions/${region}/${itemKey}`, itemKey, { query: { project_id: project } })) {
          const parent = item.namespace_id ? rid(`${base}-ns`, item.namespace_id) : null
          const itemId = rid(itemKind, item.id)
          // Never environment variables, secrets or code: only what draws the slate.
          if (!add({ id: itemId, kind: itemKind, name: item.name, region, parentId: parent, attrs: pick(item, ['status', 'runtime', 'domain_name', 'min_scale', 'max_scale', 'privacy']) })) break
          if (parent) link(parent, itemId, 'contains')
          if (item.private_network_id) link(itemId, rid('pn', item.private_network_id), 'attached')
        }
      })
    }

    await step(`Object Storage buckets in ${region}`, async () => {
      const host = `s3.${region}.scw.cloud`
      let token = null
      for (let page = 1; page <= limits.maxPages; page += 1) {
        const query = token ? { 'continuation-token': token } : {}
        const signed = signS3Get({ host, region, path: '/', query, accessKey: connection.accessKey, secretKey: connection.secretKey, now: now() })
        const response = await fetchImpl(signed.url, { method: 'GET', headers: signed.headers, redirect: 'error', signal: AbortSignal.timeout(limits.timeoutMs) })
        if (!response.ok) {
          const error = new Error(`Object Storage answered ${response.status}`)
          error.status = response.status
          throw error
        }
        const { buckets, next } = parseBuckets(await response.text())
        for (const bucket of buckets) {
          if (!add({ id: rid('bucket', `${region}/${bucket.name}`), kind: 'bucket', name: bucket.name, region, attrs: { created: bucket.creationDate } })) {
            notes.push(`Object Storage buckets in ${region}: stopped at the ${limits.maxResources} resource cap.`)
            return
          }
        }
        if (!next) return
        token = next
      }
      incomplete.push(`Object Storage buckets in ${region}`)
      notes.push(`Object Storage buckets in ${region}: stopped after ${limits.maxPages} pages.`)
    })
  }

  // DNS zones are global to the Project.
  await step('DNS zones', async () => {
    for (const zone of await list('DNS zones', '/domain/v2beta1/dns-zones', 'dns_zones', { query: { project_id: project } })) {
      const fqdn = zone.subdomain ? `${zone.subdomain}.${zone.domain}` : zone.domain
      if (!add({ id: rid('dns', fqdn), kind: 'dns', name: fqdn, region: 'global', attrs: pick(zone, ['status', 'ns']) })) break
    }
  })

  if (capped.reached) notes.push(`Read the first ${limits.maxResources} resources; the rest were left out.${capped.skipped.length ? ` Not read: ${capped.skipped.join(', ')}.` : ''}`)
  // Only edges whose both ends were read.
  const keep = edges.filter((edge) => seen.has(edge.from) && seen.has(edge.to))
  const unique = [...new Map(keep.map((edge) => [`${edge.from}|${edge.to}|${edge.kind}`, edge])).values()]
  return { resources, edges: unique, capped, incomplete, notes: notes.map((note) => reader.redact(note)) }
}

export default { id, name, connect, card, inventory }
