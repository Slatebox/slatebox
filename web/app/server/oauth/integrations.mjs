// Automation services that sign in to Slatebox (Zapier and Make; n8n reserved): pre-registered,
// confidential OAuth clients of Slatebox's own authorization server (core.mjs). The code fixes what
// each one may do; an administrator only turns it on, sets where the service sends the person back
// (its redirect) and creates its client secret (Admin › AI control › Apps that sign in to Slatebox,
// actions/oauth-integrations.mjs).
//
//   client    one client per service, id `slatebox-<service>`, never registered over RFC 7591 (no
//             registration can take a `slatebox-` id). It authenticates at the token endpoint with
//             its client secret (client_secret_post) and PKCE S256, and is off until an
//             administrator turns it on with at least one https redirect and a secret.
//   scopes    the service's own list only (INTEGRATIONS.<service>.scopes).
//   token     an ordinary connection (slateApiTokens, kind 'oauth'), listed and disconnected under
//             Profile › Developer › Connected apps, bound to its resource (/api/v1/integrations/<service>),
//             which /api/v1 takes for the service's actions only (apiAudiences in viewer.mjs), never /mcp.
//             Its refresh token is stable (OAuth 2.1 §4.3.1 lets a confidential client keep one) and
//             slides for `refreshDays`: Zapier and Make refresh in parallel, which rotation would treat as reuse.
//
// Stored state is one oauthIntegrations document per service:
//   { _id: <service>, enabled, redirects[], secretHash (SHA-256 of the secret), secretFingerprint,
//     createdAt/By, updatedAt/By }
// Only the secret's hash is kept: the secret is shown once, when it is made, and never again.
//
// MIT, runs without Meteor (scripts/oauth-integrations.test.mjs).
/* eslint-disable no-underscore-dangle */
import { randomBytes } from 'node:crypto'
import { allowedRedirect } from './core.mjs'
import { hashApiToken } from '../api-token-core.mjs'

export const INTEGRATION_CLIENT_PREFIX = 'slatebox-'
export const INTEGRATION_RESOURCE_PREFIX = '/api/v1/integrations/'
export const INTEGRATION_CACHE_MS = 5000
export const INTEGRATION_REDIRECT_LIMIT = 10
export const INTEGRATION_SECRET_BYTES = 32

// What an automation service does on /api/v1: reads slates, projects, comments and agent tasks;
// draws, adds notes and board cards, comments, asks the Slatebox agent, makes a presentation; and
// lists a project's recipes, subscribes to and reads a recipe's runs. Nothing that deletes, shares
// or administers.
export const AUTOMATION_ACTIONS = Object.freeze([
  'account.get',
  'slates.list', 'slates.get', 'slates.importMermaid', 'slates.applyOperations',
  'comments.list', 'comments.add',
  'agentTasks.list', 'agentTasks.create',
  'presentations.create', 'presentations.createForSlate',
  'projects.list',
  'recipes.mine', 'recipes.list', 'recipes.runs', 'recipes.hooks.add', 'recipes.hooks.remove',
])
export const AUTOMATION_SCOPES = Object.freeze(['slates:read', 'slates:write', 'projects:read', 'recipes:read', 'recipes:write'])

const policy = ({ id, name, offered }) => Object.freeze({
  integration: id,
  clientId: INTEGRATION_CLIENT_PREFIX + id,
  name,
  consentName: name,
  scopes: AUTOMATION_SCOPES,
  defaultScopes: AUTOMATION_SCOPES,
  resourcePath: INTEGRATION_RESOURCE_PREFIX + id,
  actions: AUTOMATION_ACTIONS,
  refusal: `This sign-in is for ${name}. Use an access token from Profile › Developer for anything else.`,
  confidential: true,
  rotateRefresh: false,
  refreshDays: 90,
  // offered: false keeps the id reserved (no registration can take it) without offering the
  // service anywhere yet: it is not listed in Admin and cannot be turned on.
  offered,
})

export const INTEGRATIONS = Object.freeze({
  zapier: policy({ id: 'zapier', name: 'Zapier', offered: true }),
  make: policy({ id: 'make', name: 'Make', offered: true }),
  n8n: policy({ id: 'n8n', name: 'n8n', offered: false }),
})

export const OFFERED_INTEGRATIONS = Object.freeze(Object.keys(INTEGRATIONS).filter((id) => INTEGRATIONS[id].offered))

const byClientId = new Map(Object.values(INTEGRATIONS).map((entry) => [entry.clientId, entry]))
/** The service a client id belongs to (offered or not), or null. */
export const integrationOfClientId = (clientId) => (typeof clientId === 'string' && byClientId.has(clientId) ? byClientId.get(clientId) : null)

const refuse = (status, code, message) => Object.assign(new Error(message), { status, code })

/** One redirect an administrator may set: https only, a host, no fragment. */
export function integrationRedirectProblem(value) {
  if (typeof value !== 'string' || !value.trim()) return 'Enter the redirect address the service gives you.'
  const text = value.trim()
  if (!allowedRedirect(text) || !text.startsWith('https://')) return `${text.slice(0, 120)} is not allowed: use an https address without a fragment.`
  return null
}

/** What an administrator sees of a service: never the secret or its hash. */
export function publicIntegration(id, doc) {
  const entry = INTEGRATIONS[id]
  return {
    integration: id,
    name: entry.name,
    clientId: entry.clientId,
    enabled: Boolean(doc?.enabled && doc?.secretHash && doc?.redirects?.length),
    redirects: [...(doc?.redirects || [])],
    hasSecret: Boolean(doc?.secretHash),
    secretFingerprint: doc?.secretHash ? doc.secretFingerprint ?? null : null,
    scopes: [...entry.scopes],
    actions: [...entry.actions],
    updatedAt: doc?.updatedAt ?? null,
    updatedBy: doc?.updatedBy ?? null,
  }
}

/**
 * The services' clients, over their stored documents.
 * deps: {
 *   rows   { get(id), all(), put(id, doc) }: the oauthIntegrations documents
 *   available?()  whether this server offers the services at all (Slatebox Cloud: the published
 *          Zapier and Make apps sign in to app.slatebox.com only); false lists none and turns every one off
 *   audit?(entry)  records { action, actor, target, before, after } (the AI control store's record)
 *   now?(), cacheMs?, randomBytesImpl?, log?
 * }
 */
export function createIntegrationClients({ rows, available = () => true, audit = null, now = Date.now, cacheMs = INTEGRATION_CACHE_MS, randomBytesImpl = randomBytes, log = console }) {
  let cache = null
  let pending = null

  async function load() {
    let docs
    try {
      docs = (await rows.all()) || []
    } catch (error) {
      // the database is down: the last read keeps answering, else nothing is on
      log.warn?.(`[oauth] integrations could not be read: ${error.message}`)
      return cache?.docs || new Map()
    }
    const map = new Map(docs.filter((doc) => doc && INTEGRATIONS[doc._id]).map((doc) => [doc._id, doc]))
    cache = { at: now(), docs: map }
    return map
  }

  async function current() {
    if (cache && now() - cache.at < cacheMs) return cache.docs
    if (!pending) pending = load().finally(() => { pending = null })
    return pending
  }

  const forget = () => {
    cache = null
  }

  const usable = (entry, doc) => Boolean(available() && entry?.offered && doc?.enabled && typeof doc.secretHash === 'string' && doc.secretHash && Array.isArray(doc.redirects) && doc.redirects.length)

  /**
   * The client core.mjs serves for a client id, or null when it is not a service's or the service
   * is off: { ...policy, redirects, secretHash, refreshSeconds }.
   */
  async function client(clientId) {
    const entry = integrationOfClientId(clientId)
    if (!entry) return null
    const doc = (await current()).get(entry.integration)
    if (!usable(entry, doc)) return null
    return { ...entry, redirects: [...doc.redirects].slice(0, INTEGRATION_REDIRECT_LIMIT), secretHash: doc.secretHash, refreshSeconds: entry.refreshDays * 24 * 60 * 60 }
  }

  /** The services that are on now (for /api/v1's audiences). */
  async function enabled() {
    const map = await current()
    return Object.values(INTEGRATIONS).filter((entry) => usable(entry, map.get(entry.integration)))
  }

  async function list() {
    if (!available()) return { integrations: [] }
    const map = new Map(((await rows.all()) || []).map((doc) => [doc._id, doc]))
    return { integrations: OFFERED_INTEGRATIONS.map((id) => publicIntegration(id, map.get(id))) }
  }

  async function record(entry) {
    if (!audit) return
    try {
      await audit(entry)
    } catch (error) {
      log.warn?.(`[oauth] could not record ${entry.action} in the audit trail: ${error.message}`)
    }
  }

  /**
   * Changes a service: turns it on or off, sets its redirects, makes a new secret (rotateSecret).
   * A new secret is returned here once, and only its hash is kept; the old one stops working at once.
   * → { integration: publicIntegration, secret? }
   */
  async function set({ actor, integration, enabled: on, redirects, rotateSecret = false }) {
    if (!available() || !Object.hasOwn(INTEGRATIONS, integration) || !INTEGRATIONS[integration].offered) throw refuse(404, 'not_found', `There is no service ${String(integration).slice(0, 40)} that signs in to Slatebox.`)
    if (on === undefined && redirects === undefined && !rotateSecret) throw refuse(400, 'invalid_request', 'Turn the service on or off, set its redirects, or make a new secret.')
    let nextRedirects
    if (redirects !== undefined) {
      if (!Array.isArray(redirects) || redirects.length > INTEGRATION_REDIRECT_LIMIT) throw refuse(400, 'invalid_request', `Give up to ${INTEGRATION_REDIRECT_LIMIT} redirect addresses.`)
      const problem = redirects.map(integrationRedirectProblem).find(Boolean)
      if (problem) throw refuse(400, 'invalid_request', problem)
      nextRedirects = [...new Set(redirects.map((value) => value.trim()))]
    }
    const before = await rows.get(integration)
    const at = new Date(now())
    const doc = {
      _id: integration,
      enabled: on === undefined ? Boolean(before?.enabled) : Boolean(on),
      redirects: nextRedirects ?? [...(before?.redirects || [])],
      secretHash: before?.secretHash ?? null,
      secretFingerprint: before?.secretFingerprint ?? null,
      createdAt: before?.createdAt ?? at,
      createdBy: before?.createdBy ?? actor?.userId ?? null,
      updatedAt: at,
      updatedBy: actor?.userId ?? null,
    }
    let secret = null
    if (rotateSecret) {
      secret = `sbs_${randomBytesImpl(INTEGRATION_SECRET_BYTES).toString('base64url')}`
      const hash = hashApiToken(secret)
      Object.assign(doc, { secretHash: hash, secretFingerprint: `sha256:${hash.slice(0, 8)}…${secret.slice(-4)}` })
    }
    if (doc.enabled && !doc.redirects.length) throw refuse(400, 'invalid_request', `Set ${INTEGRATIONS[integration].name}'s redirect address before turning it on.`)
    if (doc.enabled && !doc.secretHash) throw refuse(400, 'invalid_request', `Make ${INTEGRATIONS[integration].name}'s client secret before turning it on.`)
    await rows.put(integration, doc)
    forget()
    await record({ action: 'oauthIntegrations.set', actor, target: { kind: 'oauth-integration', id: integration }, before: before ? publicIntegration(integration, before) : null, after: publicIntegration(integration, doc) })
    return { integration: publicIntegration(integration, doc), ...(secret && { secret }) }
  }

  return { client, enabled, list, set, forget }
}

/** /api/v1's audiences for the services that are on: resource → { actions, refusal, firstParty }. */
export function integrationAudiences(origin, services = []) {
  const at = new URL(origin).origin
  return Object.fromEntries(services.map((entry) => [at + entry.resourcePath, { actions: [...entry.actions], refusal: entry.refusal, firstParty: entry.integration }]))
}
