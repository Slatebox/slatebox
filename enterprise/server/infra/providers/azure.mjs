// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Microsoft Azure, for the Living architecture infrastructure recipe: reads what runs in the Azure
// subscriptions a person can see and hands it back as resources and edges. Read only, by design.
//
// Connect (../cloud-connect.mjs): one click, on Microsoft's own page. The Microsoft Entra app is one of its
// own, for this and nothing else (Admin › AI control › Integration apps, Microsoft Azure), never the one
// "Continue with Microsoft" uses: schools approve that one, and an administrator who approves an app for a
// whole organization can be shown everything the app lists. It asks for one delegated permission, Azure
// Service Management user_impersonation (https://management.azure.com/user_impersonation), plus
// offline_access so the recipe keeps working with nobody present. Nobody who connects registers an app. The token is the
// person's own Azure access (their role assignments decide what it can see); it is sealed in the
// vault (enterprise/server/credentials.mjs) and reaches this file only through ctx.accessToken(),
// never logged and never returned. The owner steps (the API permission, consent) are in
// docs/infra-azure.md.
//
// Read only: Azure's delegated permission is all or nothing (user_impersonation is whatever the
// person may do), so the guarantee is here, in code. Every request goes through readOnlyFetch, which
// allows exactly three calls on management.azure.com and refuses everything else before it leaves:
//   GET  /tenants?api-version=2022-12-01                                       the directories
//   GET  /subscriptions?api-version=2022-12-01                                 the subscriptions
//   POST /providers/Microsoft.ResourceGraph/resources?api-version=2022-10-01  a Resource Graph query
// Resource Graph's POST is a query (Kusto, which has no write statements); its body is checked to be
// one, and the query text is built here from fixed words, never from the person's words. The
// next-page addresses Azure returns (nextLink) are checked by the same rules. Recommend the Reader
// role: Slatebox needs nothing more.
//
// What it reads, by Resource Graph (one query per tenant, every subscription the person can read,
// 1000 rows a page, $skipToken to page): virtual machines (and their network interfaces, only to
// place them in subnets), virtual networks and their subnets, network security groups, load
// balancers, application gateways, private endpoints (only to place services in subnets), SQL
// servers and databases, PostgreSQL and MySQL servers, Cosmos DB, Redis, Service Bus, Event Hubs,
// storage accounts, DNS zones (public and private), Front Door and CDN, AKS clusters and their node
// pools, App Service apps and plans, Function apps, Container Apps and container instances.
//
// Caps: 2000 resources a run by default (subnets and node pools count), 50 pages a tenant, 20
// tenants, 1000 subscriptions a tenant, asked for 250 at a time (Microsoft recommends fewer than 300 a
// query); when a cap is reached the result says what was cut, in `capped`, and the rest is never fetched.
// An answer Azure itself cut short with no next page counts as cut: fewer rows came (count, over every page)
// than match (totalRecords), which is how Microsoft says to tell ("Paging results", concepts/work-with-data,
// read 2026-12-22). resultTruncated decides only where the two numbers are missing.
//
// Resource ids are Azure's own ids, lowercased (Azure spells the same id with different case in
// different places). Settings never widen this list.

export const AZURE_ID = 'azure'
export const AZURE_NAME = 'Microsoft Azure'
export const AZURE_ORIGIN = 'https://management.azure.com'
export const AZURE_SCOPE = 'https://management.azure.com/user_impersonation'
export const AZURE_API = Object.freeze({ tenants: '2022-12-01', subscriptions: '2022-12-01', resourceGraph: '2022-10-01' })
export const AZURE_LIMITS = Object.freeze({ resources: 2000, pagesPerTenant: 50, tenants: 20, subscriptionsPerTenant: 1000, subscriptionsPerQuery: 250, pageSize: 500, retries: 2, retryMs: 30_000 })

// The sign-in: Microsoft identity platform v2, the work-or-school authority (Azure Resource Manager
// is reached through a directory; a personal account signs in through the directory its Azure
// subscription lives in). PKCE S256, like every Slatebox sign-in.
export const AZURE_SIGNIN = Object.freeze({
  app: 'azure',
  authority: 'organizations',
  authorize: 'https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize',
  token: 'https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token',
  scopes: Object.freeze([AZURE_SCOPE, 'offline_access']),
})

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REGION = /^[a-z][a-z0-9-]{1,39}$/i
const TENANT_AUTHORITY = /^(organizations|common|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

export class AzureRefused extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'AzureRefused'
    this.status = status
    this.code = code
  }
}
const refuse = (status, code, message) => {
  throw new AzureRefused(status, code, message)
}

// ---- read-only guard --------------------------------------------------------------------------

// The only calls this provider may make. Anything else (PUT, PATCH, DELETE, another path, another
// host, another api-version) is refused before it is sent.
export const ALLOWED_CALLS = Object.freeze([
  Object.freeze({ method: 'GET', path: '/tenants', apiVersion: AZURE_API.tenants }),
  Object.freeze({ method: 'GET', path: '/subscriptions', apiVersion: AZURE_API.subscriptions }),
  Object.freeze({ method: 'POST', path: '/providers/microsoft.resourcegraph/resources', apiVersion: AZURE_API.resourceGraph }),
])
const QUERY_KEYS = new Set(['api-version', '$skiptoken', '$top'])
const BODY_KEYS = new Set(['subscriptions', 'query', 'options'])
const OPTION_KEYS = new Set(['$top', '$skipToken', 'resultFormat'])

/** Throws unless (method, url, body) is one of ALLOWED_CALLS, a read. */
export function checkReadOnlyCall(method, input, body) {
  const verb = String(method || 'GET').toUpperCase()
  let url
  try {
    url = new URL(String(input))
  } catch {
    refuse(400, 'blocked', 'That is not an Azure address.')
  }
  if (url.origin !== AZURE_ORIGIN || url.username || url.password) refuse(400, 'blocked', 'That is not an Azure Resource Manager address.')
  const path = url.pathname.replace(/\/+$/, '').toLowerCase()
  const version = url.searchParams.get('api-version')
  const call = ALLOWED_CALLS.find((c) => c.method === verb && c.path === path && c.apiVersion === version)
  if (!call) refuse(405, 'read_only', `Slatebox only reads Azure: ${verb} ${url.pathname} is not one of its calls.`)
  for (const key of url.searchParams.keys()) if (!QUERY_KEYS.has(key.toLowerCase())) refuse(405, 'read_only', `Slatebox only reads Azure: unexpected parameter ${key}.`)
  if (verb === 'GET') {
    if (body !== undefined && body !== null) refuse(405, 'read_only', 'Slatebox only reads Azure: a list call has no body.')
    return call
  }
  // the Resource Graph query: a fixed shape, a Kusto query that starts at a table and only reads
  let parsed
  try {
    parsed = typeof body === 'string' ? JSON.parse(body) : null
  } catch {
    parsed = null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) refuse(405, 'read_only', 'Slatebox only reads Azure: the query has no body.')
  for (const key of Object.keys(parsed)) if (!BODY_KEYS.has(key)) refuse(405, 'read_only', `Slatebox only reads Azure: unexpected field ${key}.`)
  for (const key of Object.keys(parsed.options || {})) if (!OPTION_KEYS.has(key)) refuse(405, 'read_only', `Slatebox only reads Azure: unexpected option ${key}.`)
  if (!Array.isArray(parsed.subscriptions) || !parsed.subscriptions.every((s) => GUID.test(String(s)))) refuse(405, 'read_only', 'Slatebox only reads Azure: the query names no subscriptions.')
  if (typeof parsed.query !== 'string' || !/^resources\s*\|/i.test(parsed.query.trim())) refuse(405, 'read_only', 'Slatebox only reads Azure: that is not a Resource Graph query.')
  // Kusto control commands start with a dot; Resource Graph runs neither them nor writes, and none is ever sent
  if (/(^|[\n;|])\s*\./.test(parsed.query)) refuse(405, 'read_only', 'Slatebox only reads Azure: no control commands.')
  return call
}

/** A fetch that can only make ALLOWED_CALLS, with the person's token added here and nowhere else. */
export function readOnlyFetch(fetch, token) {
  if (typeof fetch !== 'function') throw new TypeError('readOnlyFetch needs a fetch')
  return async (input, init = {}) => {
    const method = String(init.method || 'GET').toUpperCase()
    checkReadOnlyCall(method, input, init.body)
    const headers = { Accept: 'application/json', Authorization: `Bearer ${token}` }
    if (method === 'POST') headers['Content-Type'] = 'application/json'
    return fetch(String(input), { method, headers, body: init.body, redirect: 'error' })
  }
}

// ---- connect card -----------------------------------------------------------------------------

export const connect = Object.freeze({
  kind: 'oauth',
  app: AZURE_SIGNIN.app,
  scopes: AZURE_SIGNIN.scopes,
  help: 'Click Connect and sign in with your Microsoft work account. Slatebox reads what runs in the Azure subscriptions you can see and never changes anything. The Reader role is all it needs. If your company does not let people approve apps, its Microsoft Entra administrator approves Slatebox for Azure once.',
})

// The gallery-style card: name, what it reads, how to connect, and where the person sees or ends
// what they allowed (Microsoft's own pages).
export const card = Object.freeze({
  id: AZURE_ID,
  name: AZURE_NAME,
  group: 'infrastructure',
  job: 'Your cloud, drawn',
  lands: 'Draws what runs in your Azure subscriptions: virtual machines, networks and subnets, security groups, load balancers and gateways, databases, storage, DNS, AKS clusters and App Service and Functions apps, and how they connect. Read only.',
  reads: Object.freeze([
    'Virtual machines',
    'Virtual networks and subnets',
    'Network security groups',
    'Load balancers and application gateways',
    'SQL, PostgreSQL, MySQL and Cosmos DB',
    'Redis, Service Bus and Event Hubs',
    'Storage accounts',
    'DNS zones, Front Door and CDN',
    'AKS clusters and node pools',
    'App Service, Functions and Container Apps',
  ]),
  never: 'Slatebox only reads. Never creates, changes, starts, stops or deletes anything, never opens your databases or storage, and never keeps secrets, keys or connection strings.',
  connectSteps: Object.freeze([
    'Click Connect.',
    'Sign in with your Microsoft work account and approve. Microsoft words it as acting for you in Azure: it has no read-only choice, so Slatebox\'s own code holds it to three read calls.',
    'Pick the subscriptions to draw.',
  ]),
  signIn: 'oauth',
  accessLinks: Object.freeze([
    Object.freeze({ label: 'Your Microsoft app permissions', href: 'https://myapplications.microsoft.com/' }),
    Object.freeze({ label: 'Azure role assignments (Reader is enough)', href: 'https://learn.microsoft.com/azure/role-based-access-control/built-in-roles/general#reader' }),
  ]),
  admin: 'If your directory does not let people approve apps themselves, a Microsoft Entra administrator approves Slatebox for Azure once for everyone.',
})

/** The sign-in address on Microsoft's own page (PKCE S256), for the connectors sign-in to open. */
export function azureAuthorizeUrl({ clientId, redirectUri, state, codeChallenge, tenant = AZURE_SIGNIN.authority, loginHint }) {
  if (!GUID.test(String(clientId || ''))) refuse(400, 'not_set_up', 'Azure is not set up on this server yet.')
  if (!TENANT_AUTHORITY.test(String(tenant))) refuse(400, 'bad_tenant', 'That is not a Microsoft directory.')
  if (!state || !codeChallenge) refuse(400, 'bad_request', 'The sign-in needs a state and a PKCE challenge.')
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    response_mode: 'query',
    redirect_uri: redirectUri,
    scope: AZURE_SIGNIN.scopes.join(' '),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })
  if (typeof loginHint === 'string' && loginHint) params.set('login_hint', loginHint)
  return AZURE_SIGNIN.authorize.replace('{tenant}', String(tenant).toLowerCase()) + '?' + params.toString()
}

/**
 * The address where a company's Microsoft administrator approves Slatebox for Azure once for everyone:
 * the v2 one, which asks for the permissions it names and no other.
 */
export function azureAdminConsentUrl({ clientId, redirectUri, tenant = AZURE_SIGNIN.authority }) {
  if (!GUID.test(String(clientId || ''))) refuse(400, 'not_set_up', 'Azure is not set up on this server yet.')
  if (!TENANT_AUTHORITY.test(String(tenant))) refuse(400, 'bad_tenant', 'That is not a Microsoft directory.')
  const params = new URLSearchParams({ client_id: clientId, scope: AZURE_SCOPE, redirect_uri: redirectUri })
  return `https://login.microsoftonline.com/${String(tenant).toLowerCase()}/v2.0/adminconsent?${params}`
}

/**
 * What the administrator sees back in Slatebox. Microsoft's error answer carries admin_consent=True too, so
 * the error is read first. Nothing is stored: Microsoft keeps the approval.
 */
export function azureAdminConsentAnswer(query = {}) {
  if (typeof query.error === 'string' && query.error) return { status: 200, ok: false, title: 'Not approved', message: 'Slatebox was not approved for Azure. Nothing changed. You can close this window.' }
  if (String(query.admin_consent || '').toLowerCase() === 'true') return { status: 200, ok: true, title: 'Slatebox is approved for Azure', message: 'People in your organization can now connect Azure in Slatebox. Each one sees only the subscriptions their own Azure roles let them see, and Slatebox only reads. You can close this window.' }
  return { status: 400, ok: false, title: 'Approval didn\'t finish', message: 'Microsoft didn\'t finish the approval. Open the approval link again.' }
}

/** A grant is kept only when it is for Azure Resource Manager and asks for nothing but reading through it. */
export function checkGrantedScopes(raw) {
  const granted = (Array.isArray(raw) ? raw : String(raw || '').split(/\s+/)).map((s) => String(s).trim()).filter(Boolean)
  const known = new Set([AZURE_SCOPE, 'user_impersonation', `${AZURE_ORIGIN}/.default`, 'offline_access', 'openid', 'profile', 'email'])
  if (!granted.some((s) => s === AZURE_SCOPE || s === 'user_impersonation')) refuse(403, 'scope_missing', 'Microsoft did not grant reading Azure. Ask your Azure administrator to approve Slatebox.')
  const extra = granted.filter((s) => !known.has(s))
  if (extra.length) refuse(403, 'scope_wrong', 'Microsoft granted more than Slatebox asked for, so the sign-in was not kept.')
  return granted
}

// ---- the query --------------------------------------------------------------------------------

// Azure type (lowercase, as Resource Graph spells it) to the recipe's kind. Function apps and
// container-app-hosted sites are App Service sites told apart by their `kind`.
export const TYPE_KINDS = Object.freeze({
  'microsoft.compute/virtualmachines': 'compute',
  'microsoft.compute/virtualmachinescalesets': 'compute',
  'microsoft.network/virtualnetworks': 'network',
  'microsoft.network/networksecuritygroups': 'firewall',
  'microsoft.network/azurefirewalls': 'firewall',
  'microsoft.network/loadbalancers': 'loadBalancer',
  'microsoft.network/applicationgateways': 'loadBalancer',
  'microsoft.sql/servers': 'database',
  'microsoft.sql/servers/databases': 'database',
  'microsoft.sql/managedinstances': 'database',
  'microsoft.dbforpostgresql/flexibleservers': 'database',
  'microsoft.dbforpostgresql/servers': 'database',
  'microsoft.dbformysql/flexibleservers': 'database',
  'microsoft.documentdb/databaseaccounts': 'database',
  'microsoft.cache/redis': 'cache',
  'microsoft.cache/redisenterprise': 'cache',
  'microsoft.servicebus/namespaces': 'queue',
  'microsoft.eventhub/namespaces': 'queue',
  'microsoft.storage/storageaccounts': 'bucket',
  'microsoft.network/dnszones': 'dns',
  'microsoft.network/privatednszones': 'dns',
  'microsoft.cdn/profiles': 'cdn',
  'microsoft.network/frontdoors': 'cdn',
  'microsoft.containerservice/managedclusters': 'cluster',
  'microsoft.web/sites': 'service',
  'microsoft.web/serverfarms': 'compute',
  'microsoft.app/containerapps': 'container',
  'microsoft.app/managedenvironments': 'cluster',
  'microsoft.containerinstance/containergroups': 'container',
})
// Read only to connect the others (never returned as resources).
export const HELPER_TYPES = Object.freeze(['microsoft.network/networkinterfaces', 'microsoft.network/privateendpoints'])
const KINDS = new Set(['compute', 'network', 'subnet', 'firewall', 'loadBalancer', 'database', 'cache', 'queue', 'bucket', 'dns', 'cdn', 'cluster', 'nodePool', 'namespace', 'workload', 'service', 'ingress', 'function', 'container'])

/** Region names as Azure spells them (eastus, westeurope); anything else is refused, so nothing reaches the query unchecked. */
export function cleanRegions(regions) {
  if (regions === undefined || regions === null) return []
  if (!Array.isArray(regions)) refuse(400, 'bad_regions', 'Regions are a list.')
  const out = []
  for (const r of regions) {
    const name = String(r).trim().toLowerCase().replace(/\s+/g, '')
    if (!REGION.test(name)) refuse(400, 'bad_regions', `${String(r).slice(0, 40)} is not an Azure region.`)
    if (!out.includes(name)) out.push(name)
  }
  return out.slice(0, 60)
}

/** The Resource Graph query: fixed types, the regions (checked above), only the columns we read. */
export function inventoryQuery(regions = []) {
  const types = [...Object.keys(TYPE_KINDS), ...HELPER_TYPES].map((t) => `'${t}'`).join(', ')
  const lines = ['resources', `| where type in~ (${types})`]
  if (regions.length) lines.push(`| where location in~ (${regions.map((r) => `'${r}'`).join(', ')}) or location =~ 'global' or type in~ (${HELPER_TYPES.map((t) => `'${t}'`).join(', ')})`)
  lines.push('| project id, name, type, kind, location, resourceGroup, subscriptionId, tenantId, sku, properties')
  lines.push('| order by id asc')
  return lines.join('\n')
}

// ---- inventory --------------------------------------------------------------------------------

const lower = (v) => (typeof v === 'string' && v ? v.toLowerCase() : null)
const text = (v, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const num = (v) => (Number.isFinite(v) ? v : undefined)
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''))
// An ip configuration's id names its NIC: /subscriptions/../networkinterfaces/<nic>/ipconfigurations/<n>
const nicOf = (ipConfigId) => {
  const id = lower(ipConfigId)
  const at = id ? id.indexOf('/ipconfigurations/') : -1
  return at > 0 ? id.slice(0, at) : null
}

async function readJson(response, what) {
  if (response.status === 401) refuse(401, 'signed_out', 'The Azure sign-in has ended. Connect Azure again.')
  if (response.status === 403) refuse(403, 'forbidden', `Azure did not let this account read ${what}. The Reader role is enough.`)
  if (!response.ok) {
    let code = ''
    try {
      const body = await response.json()
      code = typeof body?.error?.code === 'string' ? body.error.code.slice(0, 60) : ''
    } catch {}
    // Azure's error code only, never its message (it can echo the request)
    refuse(response.status, 'azure_error', `Azure answered ${response.status}${code ? ` (${code})` : ''} while reading ${what}.`)
  }
  try {
    return await response.json()
  } catch {
    refuse(502, 'azure_error', `Azure sent an unreadable answer while reading ${what}.`)
  }
}

// How long Azure asks to wait: Retry-After (seconds), or Resource Graph's own header (hh:mm:ss).
function waitMs(headers, attempt) {
  const after = Number(headers?.get?.('retry-after'))
  if (Number.isFinite(after) && after > 0) return after * 1000
  const [, h, m, s] = /^(\d{1,2}):(\d{2}):(\d{2})/.exec(headers?.get?.('x-ms-user-quota-resets-after') || '') || []
  const quota = (Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000
  return quota > 0 ? quota : 2000 * (attempt + 1)
}

/** One call, with Azure's throttling (429 and the wait it names) honored a bounded number of times. */
async function call(get, url, init, what, { sleep, retries = AZURE_LIMITS.retries }) {
  for (let attempt = 0; ; attempt++) {
    const response = await get(url, init)
    if (response.status === 429 && attempt < retries) {
      await sleep(Math.min(waitMs(response.headers, attempt), AZURE_LIMITS.retryMs))
      continue
    }
    return readJson(response, what)
  }
}

/** Every page of a list call; nextLink must pass the read-only check like the first page. */
async function listAll(get, first, what, { sleep, max }) {
  const items = []
  let next = first
  let pages = 0
  let cut = false
  while (next) {
    if (++pages > 100) {
      cut = true
      break
    }
    const page = await call(get, next, { method: 'GET' }, what, { sleep })
    for (const item of Array.isArray(page?.value) ? page.value : []) {
      if (items.length >= max) {
        cut = true
        break
      }
      items.push(item)
    }
    if (cut) break
    next = typeof page?.nextLink === 'string' && page.nextLink ? page.nextLink : null
  }
  return { items, cut }
}

/**
 * The subscriptions this sign-in can see, switched on ones only, by name: { items: [{ id, name }], more }
 * (more: there are others past max).
 */
export async function listSubscriptions(ctx = {}, { max = 500 } = {}) {
  if (typeof ctx.fetch !== 'function') throw new TypeError('listSubscriptions needs ctx.fetch')
  const token = typeof ctx.accessToken === 'function' ? await ctx.accessToken({}) : null
  if (!token) refuse(401, 'signed_out', 'Connect Azure first.')
  const sleep = ctx.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)))
  const found = await listAll(readOnlyFetch(ctx.fetch, token), `${AZURE_ORIGIN}/subscriptions?api-version=${AZURE_API.subscriptions}`, 'your subscriptions', { sleep, max })
  const items = found.items.filter(isOn).map((s) => ({ id: lower(s?.subscriptionId), name: text(s?.displayName, 120) || lower(s?.subscriptionId) })).filter((s) => s.id && GUID.test(s.id))
  return { items: items.sort((a, b) => a.name.localeCompare(b.name)), more: found.cut }
}
const isOn = (s) => !s?.state || s.state === 'Enabled' || s.state === 'PastDue' || s.state === 'Warned'

/**
 * The inventory: { resources, edges, capped, notes, scanned }.
 * ctx.fetch: a fetch (the server's egress fetch). ctx.accessToken({ tenantId }): the person's sealed
 * Azure token for that directory (no tenantId: the directory they signed in to); it may throw or
 * return null for a directory the grant does not reach, which is then skipped with a note.
 * subscriptions: the ones the person picked, read in the directory they signed in to; one this sign-in
 * no longer sees is named and counted as not read, so nothing in it is called gone.
 * ctx.limits: smaller caps (never larger than AZURE_LIMITS). ctx.sleep: for throttling.
 */
export async function inventory(ctx = {}, { regions, subscriptions = null } = {}) {
  const fetch = ctx.fetch
  if (typeof fetch !== 'function') throw new TypeError('inventory needs ctx.fetch')
  if (typeof ctx.accessToken !== 'function') refuse(401, 'signed_out', 'Connect Azure first.')
  const sleep = ctx.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)))
  const limits = Object.fromEntries(Object.entries(AZURE_LIMITS).map(([k, v]) => [k, Math.max(1, Math.min(v, Number(ctx.limits?.[k]) || v))]))
  const wanted = cleanRegions(regions)
  const picked = Array.isArray(subscriptions) ? [...new Set(subscriptions.map(lower).filter((s) => s && GUID.test(s)))] : null
  const capped = []
  const notes = []
  // directories this sign-in did not reach this run (drift never reads their resources as removed)
  const incomplete = []

  const homeToken = await ctx.accessToken({})
  if (!homeToken) refuse(401, 'signed_out', 'Connect Azure first.')
  const home = readOnlyFetch(fetch, homeToken)

  // the directories: the one signed in to first, then the others the person belongs to (picked
  // subscriptions were listed in the one signed in to, so then no other is asked)
  const tenantList = picked ? { items: [], cut: false } : await listAll(home, `${AZURE_ORIGIN}/tenants?api-version=${AZURE_API.tenants}`, 'your directories', { sleep, max: limits.tenants })
  if (tenantList.cut) capped.push({ what: 'tenants', limit: limits.tenants, message: `Read the first ${limits.tenants} directories only.` })
  const tenants = []
  for (const t of tenantList.items) {
    const id = lower(t?.tenantId)
    if (id && GUID.test(id) && !tenants.some((x) => x.id === id)) tenants.push({ id, name: text(t.displayName) || text(t.defaultDomain) || id })
  }

  const resources = new Map()
  const raw = []
  let full = false
  const scanned = { tenants: 0, subscriptions: 0, pages: 0 }

  const seenSubs = new Set()
  for (const tenant of tenants.length ? tenants : [{ id: null, name: 'the signed-in directory' }]) {
    if (full) break
    let get = home
    if (tenants.length > 1) {
      // one token per directory (Azure Resource Manager tokens are for one directory each)
      let token = null
      try {
        token = await ctx.accessToken({ tenantId: tenant.id })
      } catch {
        token = null
      }
      if (!token) {
        notes.push(`Skipped the directory ${tenant.name}: this sign-in does not reach it. Connect Azure again from that directory to include it.`)
        incomplete.push(tenant.id)
        continue
      }
      get = token === homeToken ? home : readOnlyFetch(fetch, token)
    }
    const subs = await listAll(get, `${AZURE_ORIGIN}/subscriptions?api-version=${AZURE_API.subscriptions}`, 'your subscriptions', { sleep, max: limits.subscriptionsPerTenant })
    if (subs.cut) capped.push({ what: 'subscriptions', tenant: tenant.id, limit: limits.subscriptionsPerTenant, message: `Read the first ${limits.subscriptionsPerTenant} subscriptions in ${tenant.name} only.` })
    // Enabled ones only (a disabled or deleted subscription answers nothing); each once across directories
    const ids = subs.items
      .filter(isOn)
      .map((s) => lower(s?.subscriptionId))
      .filter((s) => s && GUID.test(s) && !seenSubs.has(s) && (!picked || picked.includes(s)))
    for (const s of ids) seenSubs.add(s)
    scanned.tenants++
    scanned.subscriptions += ids.length
    if (!ids.length) continue

    const query = inventoryQuery(wanted)
    for (let start = 0; start < ids.length && !full; start += limits.subscriptionsPerQuery) {
      const chunk = ids.slice(start, start + limits.subscriptionsPerQuery)
      let skipToken = null
      let pages = 0
      let came = 0
      do {
        if (pages >= limits.pagesPerTenant) {
          capped.push({ what: 'pages', tenant: tenant.id, limit: limits.pagesPerTenant, message: `Read the first ${limits.pagesPerTenant} pages of resources in ${tenant.name} only.` })
          break
        }
        pages++
        scanned.pages++
        const options = { $top: limits.pageSize, resultFormat: 'objectArray', ...(skipToken && { $skipToken: skipToken }) }
        const page = await call(get, `${AZURE_ORIGIN}/providers/Microsoft.ResourceGraph/resources?api-version=${AZURE_API.resourceGraph}`, { method: 'POST', body: JSON.stringify({ subscriptions: chunk, query, options }) }, 'your Azure resources', { sleep })
        for (const row of Array.isArray(page?.data) ? page.data : []) {
          if (!row || typeof row !== 'object') continue
          raw.push(row)
          const type = lower(row.type)
          if (!TYPE_KINDS[type]) continue
          for (const r of mapRow(row)) {
            if (resources.size >= limits.resources) {
              full = true
              break
            }
            if (!resources.has(r.id)) resources.set(r.id, r)
          }
          if (full) break
        }
        skipToken = typeof page?.$skipToken === 'string' && page.$skipToken ? page.$skipToken : null
        came += Number.isInteger(page?.count) ? page.count : Array.isArray(page?.data) ? page.data.length : 0
        // cut short with no way to the rest: said, so what is missing is never called gone
        const short = Number.isInteger(page?.totalRecords) ? came < page.totalRecords : String(page?.resultTruncated).toLowerCase() === 'true'
        if (!skipToken && !full && short) {
          capped.push({ what: 'answer', tenant: tenant.id, limit: raw.length, message: `Azure sent only part of what it has in ${tenant.name}.` })
          notes.push(`Azure sent only part of what it has in ${tenant.name}; pick fewer subscriptions or regions to see the rest.`)
        }
      } while (skipToken && !full)
    }
  }
  for (const s of picked || []) {
    if (seenSubs.has(s)) continue
    notes.push(`Not read: the subscription ${s}. This sign-in no longer sees it, or it is switched off.`)
    incomplete.push(s)
  }
  if (full) capped.push({ what: 'resources', limit: limits.resources, message: `Drew the first ${limits.resources} resources only; narrow the regions to see the rest.` })

  const edges = edgesFor(raw, resources)
  return { provider: AZURE_ID, resources: [...resources.values()], edges, capped, incomplete, notes, scanned }
}

// ---- mapping ----------------------------------------------------------------------------------

function base(row, kind, extra = {}) {
  const id = lower(row.id)
  return {
    id,
    provider: AZURE_ID,
    kind,
    name: text(row.name) || id,
    region: lower(row.location) || null,
    parentId: null,
    attrs: compact({ type: lower(row.type), subscriptionId: lower(row.subscriptionId), resourceGroup: lower(row.resourceGroup), sku: text(row.sku?.name, 80), tier: text(row.sku?.tier, 80), ...extra }),
  }
}

/** One Resource Graph row to the resources it is (a VNet is itself and its subnets; AKS, its node pools). */
export function mapRow(row) {
  const type = lower(row?.type)
  const kind = TYPE_KINDS[type]
  if (!kind || !lower(row.id)) return []
  const p = row.properties && typeof row.properties === 'object' ? row.properties : {}
  switch (type) {
    case 'microsoft.compute/virtualmachines':
      return [base(row, 'compute', { size: text(p.hardwareProfile?.vmSize, 80), os: text(p.storageProfile?.osDisk?.osType, 20), state: text(p.provisioningState, 40) })]
    case 'microsoft.network/virtualnetworks': {
      const vnet = base(row, 'network', { addressSpace: (p.addressSpace?.addressPrefixes || []).filter((x) => typeof x === 'string').slice(0, 20) })
      const subnets = (Array.isArray(p.subnets) ? p.subnets : []).slice(0, 500).filter((s) => lower(s?.id)).map((s) => ({
        id: lower(s.id),
        provider: AZURE_ID,
        kind: 'subnet',
        name: text(s.name) || lower(s.id),
        region: vnet.region,
        parentId: vnet.id,
        attrs: compact({ type: 'microsoft.network/virtualnetworks/subnets', subscriptionId: vnet.attrs.subscriptionId, resourceGroup: vnet.attrs.resourceGroup, cidr: text(s.properties?.addressPrefix, 60) || text((s.properties?.addressPrefixes || [])[0], 60), delegatedTo: text(s.properties?.delegations?.[0]?.properties?.serviceName, 120) }),
      }))
      return [vnet, ...subnets]
    }
    case 'microsoft.containerservice/managedclusters': {
      const cluster = base(row, 'cluster', { kubernetesVersion: text(p.kubernetesVersion || p.currentKubernetesVersion, 20), fqdn: text(p.fqdn || p.privateFQDN), private: p.apiServerAccessProfile?.enablePrivateCluster === true || undefined, networkPlugin: text(p.networkProfile?.networkPlugin, 40) })
      const pools = (Array.isArray(p.agentPoolProfiles) ? p.agentPoolProfiles : []).slice(0, 100).filter((a) => text(a?.name)).map((a) => ({
        id: `${cluster.id}/agentpools/${String(a.name).toLowerCase()}`,
        provider: AZURE_ID,
        kind: 'nodePool',
        name: text(a.name),
        region: cluster.region,
        parentId: cluster.id,
        attrs: compact({ type: 'microsoft.containerservice/managedclusters/agentpools', subscriptionId: cluster.attrs.subscriptionId, resourceGroup: cluster.attrs.resourceGroup, size: text(a.vmSize, 80), count: num(a.count), min: num(a.minCount), max: num(a.maxCount), mode: text(a.mode, 20), os: text(a.osType, 20) }),
      }))
      return [cluster, ...pools]
    }
    case 'microsoft.web/sites': {
      const siteKind = String(row.kind || '').toLowerCase()
      const isFunction = siteKind.includes('functionapp')
      return [base(row, isFunction ? 'function' : 'service', { appKind: text(row.kind, 80), host: text(p.defaultHostName), state: text(p.state, 20) })]
    }
    case 'microsoft.web/serverfarms':
      return [base(row, 'compute', { plan: true, workers: num(p.numberOfWorkers ?? row.sku?.capacity) })]
    case 'microsoft.sql/servers':
      return [base(row, 'database', { engine: 'sqlserver', host: text(p.fullyQualifiedDomainName), version: text(p.version, 20) })]
    case 'microsoft.sql/servers/databases': {
      const r = base(row, 'database', { engine: 'sqlserver', status: text(p.status, 40) })
      r.parentId = r.id.replace(/\/databases\/[^/]+$/, '')
      return [r]
    }
    case 'microsoft.dbforpostgresql/flexibleservers':
    case 'microsoft.dbforpostgresql/servers':
      return [base(row, 'database', { engine: 'postgres', version: text(p.version, 20), host: text(p.fullyQualifiedDomainName) })]
    case 'microsoft.dbformysql/flexibleservers':
      return [base(row, 'database', { engine: 'mysql', version: text(p.version, 20), host: text(p.fullyQualifiedDomainName) })]
    case 'microsoft.documentdb/databaseaccounts':
      return [base(row, 'database', { engine: 'cosmosdb', api: text(row.kind, 40), host: text(p.documentEndpoint) })]
    case 'microsoft.storage/storageaccounts':
      return [base(row, 'bucket', { storageKind: text(row.kind, 40), blob: text(p.primaryEndpoints?.blob) })]
    case 'microsoft.network/dnszones':
      return [base(row, 'dns', { zone: text(row.name), records: num(p.numberOfRecordSets), private: undefined })]
    case 'microsoft.network/privatednszones':
      return [base(row, 'dns', { zone: text(row.name), records: num(p.numberOfRecordSets), private: true })]
    case 'microsoft.network/applicationgateways':
      return [base(row, 'loadBalancer', { gateway: 'application', waf: p.webApplicationFirewallConfiguration?.enabled === true || undefined })]
    case 'microsoft.network/loadbalancers':
      return [base(row, 'loadBalancer', { gateway: 'network' })]
    default:
      return [base(row, kind, { state: text(p.provisioningState, 40) })]
  }
}

/** Edges and placements: which subnet each thing sits in, what guards it, what routes to what. */
export function edgesFor(rows, resources) {
  const has = (id) => id && resources.has(id)
  const edges = []
  const seen = new Set()
  const add = (from, to, kind) => {
    const f = lower(from)
    const t = lower(to)
    if (!has(f) || !has(t) || f === t) return
    const key = `${f}|${t}|${kind}`
    if (seen.has(key)) return
    seen.add(key)
    edges.push({ from: f, to: t, kind })
  }
  const place = (id, subnet) => {
    const r = resources.get(lower(id))
    const s = lower(subnet)
    if (r && has(s) && !r.parentId) r.parentId = s
    else if (r && has(s)) add(id, s, 'in')
  }

  // network interfaces: which VM (or scale set) owns each, and its subnet
  const nicVm = new Map()
  const nicSubnet = new Map()
  const nicNsg = new Map()
  for (const row of rows) {
    if (lower(row.type) !== 'microsoft.network/networkinterfaces') continue
    const id = lower(row.id)
    const p = row.properties || {}
    if (lower(p.virtualMachine?.id)) nicVm.set(id, lower(p.virtualMachine.id))
    const primary = (p.ipConfigurations || []).find((c) => c?.properties?.primary) || (p.ipConfigurations || [])[0]
    if (lower(primary?.properties?.subnet?.id)) nicSubnet.set(id, lower(primary.properties.subnet.id))
    if (lower(p.networkSecurityGroup?.id)) nicNsg.set(id, lower(p.networkSecurityGroup.id))
  }
  for (const [nic, vm] of nicVm) {
    if (nicSubnet.has(nic)) place(vm, nicSubnet.get(nic))
    if (nicNsg.has(nic)) add(nicNsg.get(nic), vm, 'protects')
  }

  for (const row of rows) {
    const type = lower(row.type)
    const id = lower(row.id)
    const p = row.properties || {}
    switch (type) {
      case 'microsoft.network/virtualnetworks':
        for (const s of p.subnets || []) {
          if (lower(s?.properties?.networkSecurityGroup?.id)) add(s.properties.networkSecurityGroup.id, s.id, 'protects')
        }
        for (const peer of p.virtualNetworkPeerings || []) add(id, peer?.properties?.remoteVirtualNetwork?.id, 'peers')
        break
      case 'microsoft.network/loadbalancers': {
        const front = (p.frontendIPConfigurations || []).find((f) => lower(f?.properties?.subnet?.id))
        if (front) place(id, front.properties.subnet.id)
        for (const pool of p.backendAddressPools || []) {
          for (const ip of pool?.properties?.backendIPConfigurations || []) {
            const vm = nicVm.get(nicOf(ip?.id))
            if (vm) add(id, vm, 'routes')
          }
        }
        break
      }
      case 'microsoft.network/applicationgateways': {
        const gw = (p.gatewayIPConfigurations || []).find((g) => lower(g?.properties?.subnet?.id))
        if (gw) place(id, gw.properties.subnet.id)
        const hosts = new Map([...resources.values()].filter((r) => r.attrs.host).map((r) => [String(r.attrs.host).toLowerCase(), r.id]))
        for (const pool of p.backendAddressPools || []) {
          for (const address of pool?.properties?.backendAddresses || []) {
            const target = hosts.get(String(address?.fqdn || '').toLowerCase())
            if (target) add(id, target, 'routes')
          }
          for (const ip of pool?.properties?.backendIPConfigurations || []) {
            const vm = nicVm.get(nicOf(ip?.id))
            if (vm) add(id, vm, 'routes')
          }
        }
        break
      }
      case 'microsoft.containerservice/managedclusters':
        for (const a of p.agentPoolProfiles || []) {
          if (text(a?.name) && lower(a.vnetSubnetID)) add(`${id}/agentpools/${String(a.name).toLowerCase()}`, a.vnetSubnetID, 'in')
        }
        break
      case 'microsoft.web/sites':
        if (lower(p.serverFarmId)) add(id, p.serverFarmId, 'runsOn')
        if (lower(p.virtualNetworkSubnetId)) add(id, p.virtualNetworkSubnetId, 'in')
        break
      case 'microsoft.dbforpostgresql/flexibleservers':
      case 'microsoft.dbformysql/flexibleservers':
        if (lower(p.network?.delegatedSubnetResourceId)) place(id, p.network.delegatedSubnetResourceId)
        break
      case 'microsoft.app/containerapps':
        if (lower(p.managedEnvironmentId || p.environmentId)) {
          const r = resources.get(id)
          const env = lower(p.managedEnvironmentId || p.environmentId)
          if (r && has(env) && !r.parentId) r.parentId = env
        }
        break
      case 'microsoft.app/managedenvironments':
        if (lower(p.vnetConfiguration?.infrastructureSubnetId)) place(id, p.vnetConfiguration.infrastructureSubnetId)
        break
      case 'microsoft.containerinstance/containergroups':
        for (const s of p.subnetIds || []) if (lower(s?.id)) place(id, s.id)
        break
      case 'microsoft.network/privateendpoints': {
        const subnet = lower(p.subnet?.id)
        for (const c of [...(p.privateLinkServiceConnections || []), ...(p.manualPrivateLinkServiceConnections || [])]) {
          const target = lower(c?.properties?.privateLinkServiceId)
          if (target && subnet) add(target, subnet, 'privateLink')
        }
        break
      }
      default:
        break
    }
  }
  return edges
}

/** Kinds this provider returns, for the integrator's check against the recipe's list. */
export const kinds = Object.freeze([...new Set([...Object.values(TYPE_KINDS), 'subnet', 'nodePool', 'function'])].filter((k) => KINDS.has(k)))

export const id = AZURE_ID
export const name = AZURE_NAME
export default Object.freeze({ id: AZURE_ID, name: AZURE_NAME, connect, card, inventory, kinds })
