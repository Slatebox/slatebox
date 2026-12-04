// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// SharePoint and OneDrive as a native integration (owner, 2026-11-30: "can an org connect to their
// SharePoint for slate creation?"): Connect Microsoft once, then find a diagram file in SharePoint or
// OneDrive (recent files, a search, a site's document libraries, or a pasted link) and it is drawn as
// notes, lines and frames by the app's own import (server/diagram-import: Visio, draw.io, Mermaid,
// outlines ...). Recipes read the same sign-in to keep a slate in sync with a file
// (recipes/vendors/microsoft).
//
// This is Microsoft Graph, not Work IQ: no Copilot license or billing, no service principal step. It
// signs in through the same Entra app as the Microsoft 365 card (Admin › AI control › Integration
// apps › Microsoft: one multi-tenant app), with its own sign-in and its own sealed tokens
// (credentials.mjs, address microsoft://graph): Work IQ's tokens are for Work IQ only.
//
// Scopes (delegated, read only): Files.Read.All, User.Read, offline_access. Sites.Read.All is not
// asked for (it also reads every SharePoint list); where an admin grants it to the app on purpose,
// people can also browse the sites they follow. Graph has no "only the files this person picks" scope
// that works for files picked inside Slatebox (Files.SelectedOperations.Selected needs a grant per
// file made in SharePoint; Microsoft's own File Picker v8 asks for Files.Read.All and Sites.Read.All
// too, and needs a token in the browser), so the token can read what the person can open and
// Slatebox's own code reads only the file they pick, in their own session (never a token or an agent).
// A grant carrying any permission outside the short list below is refused and not kept, at sign-in
// and again at every renewal (credentials.mjs allowedScopes).
//
// Microsoft has no endpoint that ends one sign-in (oauth.mjs KNOWN_PROVIDERS.microsoft revoke: null):
// Disconnect forgets the tokens here and says where the person removes Slatebox in their account.
// No Microsoft token reaches a browser, a log line or an answer.
import { SignInProblem, tokenResult } from '../oauth.mjs'
import { IMPORT_EXTENSIONS, IMPORT_LIMITS } from '/server/diagram-import/index.mjs'
import { chatReturn, installReturn } from '../recipes/install-return.mjs'

export const MICROSOFT_ADDRESS = 'microsoft://graph'
// The same issuer the Microsoft 365 card's provider names (oauth.mjs): any work or school tenant.
export const MICROSOFT_ISSUER = 'https://login.microsoftonline.com/organizations/v2.0'
export const MICROSOFT_ENDPOINTS = Object.freeze({
  authorize: 'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize',
  token: 'https://login.microsoftonline.com/organizations/oauth2/v2.0/token',
  adminConsent: 'https://login.microsoftonline.com/organizations/v2.0/adminconsent',
  graph: 'https://graph.microsoft.com',
})
export const MICROSOFT_HOSTS = Object.freeze(['graph.microsoft.com', 'login.microsoftonline.com'])
const GRAPH_RESOURCE = 'https://graph.microsoft.com/'
/** The Graph permissions Slatebox asks for, as they appear under API permissions in Entra. */
export const GRAPH_PERMISSIONS = Object.freeze(['Files.Read.All', 'User.Read'])
/** Granted to the app by an admin on purpose: also lists the SharePoint sites a person follows. Never asked for. */
export const OPTIONAL_PERMISSIONS = Object.freeze(['Sites.Read.All'])
/** Exactly what the sign-in asks for (offline_access: Entra issues no refresh token without it). */
export const MICROSOFT_SCOPES = Object.freeze([...GRAPH_PERMISSIONS.map((p) => GRAPH_RESOURCE + p), 'offline_access'])
// The admin's one-time approval for their whole organization lands here (it is a redirect URI on the app).
export const ADMIN_CONSENT_PATH = '/integrations/microsoft/admin-consent'
// The page a person removes Slatebox's access on (Microsoft has no revocation endpoint).
export const MY_APPS_URL = 'https://myapps.microsoft.com'
export const MICROSOFT_LIMITS = Object.freeze({ bytes: IMPORT_LIMITS.bytes, listed: 50, search: 25, linkChars: 2000, queryChars: 120 })
// One person's allowance (their page, agents and tokens together), like Import from Miro's.
export const MICROSOFT_RATE_LIMITS = Object.freeze({ importsPerHour: 30, importsPerDay: 200, listsPerHour: 240, listsPerDay: 1200 })

// Graph's ids: a drive (b!… on SharePoint and OneDrive for work), an item, a site (host,guid,guid).
export const DRIVE_ID = /^[A-Za-z0-9!_\-]{3,200}$/
export const ITEM_ID = /^[A-Za-z0-9!_\-]{3,200}$/
const SITE_ID = /^[A-Za-z0-9.,\-]{3,300}$/
// Every permission a kept grant may carry (Microsoft's token answer lists all the tenant approved for
// the app on Graph). Anything else (a write, Directory.AccessAsUser.All, Mail.Read, Chat.Read ...)
// and the grant is refused and not kept.
export const GRAPH_ALLOWED_SCOPES = Object.freeze(['files.read', 'files.read.all', 'sites.read.all', 'user.read', 'user.readbasic.all', 'offline_access', 'openid', 'profile', 'email'])
const TOLERATED = new Set(GRAPH_ALLOWED_SCOPES)
/** The granted scopes Slatebox does not keep a sign-in with (normalized, as scopesOf gives them). */
export const scopesBeyond = (granted) => granted.filter((scope) => !TOLERATED.has(scope))

export class MicrosoftRefused extends Error {
  constructor(status, code, message, extra = undefined) {
    super(message)
    this.status = status
    this.code = code
    if (extra) this.extra = extra
  }
}
const refuse = (status, code, message, extra) => {
  throw new MicrosoftRefused(status, code, message, extra)
}
const failSignIn = (code, message) => {
  throw new SignInProblem(code, message)
}
const waitWords = (seconds) => {
  const minutes = Math.ceil(seconds / 60)
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`
  const hours = Math.ceil(minutes / 60)
  return `${hours} hour${hours === 1 ? '' : 's'}`
}

/** A scope as Microsoft answers it, compared plainly: Graph's resource prefix dropped, lowercase. */
export const normalScope = (scope) => String(scope || '').trim().replace(/^https:\/\/graph\.microsoft\.com\//i, '').toLowerCase()
export const scopesOf = (raw) => (typeof raw === 'string' ? raw.split(/\s+/) : Array.isArray(raw) ? raw : []).map(normalScope).filter(Boolean)

/** settings.connectors.microsoftLimits as limits: only known keys, only positive integers. */
export function resolveMicrosoftLimits(overrides) {
  const limits = { ...MICROSOFT_RATE_LIMITS }
  if (overrides && typeof overrides === 'object')
    for (const [key, value] of Object.entries(overrides))
      if (Object.hasOwn(MICROSOFT_RATE_LIMITS, key) && Number.isSafeInteger(value) && value > 0) limits[key] = value
  return Object.freeze(limits)
}

/** Only Microsoft's sign-in and Graph hosts, https (a development fake's origin when listed). */
export function microsoftOnlyFetch(fetch, { devOrigins = [] } = {}) {
  return (input, init) => {
    let url
    try {
      url = new URL(String(input))
    } catch {
      throw new MicrosoftRefused(400, 'blocked', 'That is not a Microsoft address.')
    }
    const ok = url.protocol === 'https:' && MICROSOFT_HOSTS.includes(url.hostname)
    if (!ok && !devOrigins.includes(url.origin)) throw new MicrosoftRefused(400, 'blocked', 'That is not a Microsoft address.')
    return fetch(url.href, init)
  }
}

/** The sign-in address on Microsoft's own page (authorization code with PKCE S256). */
export function microsoftAuthorizeUrl({ clientId, state, redirectUri, challenge, endpoints = MICROSOFT_ENDPOINTS }) {
  const params = new URLSearchParams({
    client_id: clientId, response_type: 'code', redirect_uri: redirectUri, response_mode: 'query', scope: MICROSOFT_SCOPES.join(' '), state,
    code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
  })
  return `${endpoints.authorize}?${params}`
}

/** Where a Microsoft 365 admin approves Slatebox for everyone in their organization, once. */
export function adminConsentUrl({ clientId, origin, endpoints = MICROSOFT_ENDPOINTS }) {
  if (!clientId || !origin) return null
  const params = new URLSearchParams({ client_id: clientId, scope: GRAPH_PERMISSIONS.map((p) => GRAPH_RESOURCE + p).join(' '), redirect_uri: String(origin).replace(/\/+$/, '') + ADMIN_CONSENT_PATH })
  return `${endpoints.adminConsent}?${params}`
}

/**
 * A SharePoint or OneDrive for work link as Graph's share id (u!<base64url>), or null when it is not
 * one: https on a SharePoint host only.
 */
export function shareIdOf(link) {
  if (typeof link !== 'string' || link.length > MICROSOFT_LIMITS.linkChars) return null
  let url
  try {
    url = new URL(link.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || !/(^|\.)sharepoint\.(com|us)$/i.test(url.hostname)) return null
  return 'u!' + Buffer.from(url.href, 'utf8').toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-')
}

// The diagram files the import draws: the app's pickers also offer pictures, PDFs and Word documents for the
// agent to read (diagram-import IMPORT_EXTENSIONS), which this import does not (NOT_A_DIAGRAM, actions.mjs).
const AGENT_READS = new Set(['.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.docx'])
const DIAGRAM_EXTENSIONS = IMPORT_EXTENSIONS.filter((ext) => !AGENT_READS.has(ext))
const extensionOk = (name) => {
  const lower = String(name || '').toLowerCase()
  return DIAGRAM_EXTENSIONS.some((ext) => lower.endsWith(ext))
}
const https = (value) => (typeof value === 'string' && /^https:\/\//.test(value) && value.length <= 2000 ? value : null)
const text = (value, max = 200) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)

/** A driveItem as the picker lists it (a recent file names its own drive in remoteItem). */
export function entryOf(item) {
  if (!item || typeof item !== 'object') return null
  const it = item.remoteItem || item
  const driveId = it.parentReference?.driveId || item.parentReference?.driveId
  const itemId = it.id || item.id
  if (!DRIVE_ID.test(String(driveId || '')) || !ITEM_ID.test(String(itemId || ''))) return null
  const folder = Boolean(it.folder || item.folder)
  const name = text(item.name || it.name || 'Untitled', 200)
  return {
    kind: folder ? 'folder' : 'file', name, driveId, itemId, webUrl: https(it.webUrl || item.webUrl),
    modifiedAt: typeof (item.lastModifiedDateTime || it.lastModifiedDateTime) === 'string' ? item.lastModifiedDateTime || it.lastModifiedDateTime : null,
    size: Number.isFinite(it.size ?? item.size) ? it.size ?? item.size : null, importable: !folder && extensionOk(name),
  }
}

const ITEM_SELECT = 'id,name,size,file,folder,webUrl,eTag,cTag,parentReference,lastModifiedDateTime'

/**
 * deps: { vault, accounts { get(userId), put(doc), remove(userId), all() }, signIn (signin.mjs), fetch
 *         (microsoftOnlyFetch over the guarded fetch: one redirect, for a file's download), apps() →
 *         { microsoft: { clientId, clientSecret } }, origin() → this Slatebox's address, enabled() → bool,
 *         quota { take(key, windows) } (none: no allowance), limits, endpoints, audit, now, log }
 */
export function createMicrosoftService({ vault, accounts, signIn, fetch, apps, origin = () => '', enabled = async () => true, quota = null, limits = MICROSOFT_RATE_LIMITS, endpoints = MICROSOFT_ENDPOINTS, audit = () => {}, now = Date.now, log = console }) {
  const appOf = async () => ((await apps()) || {}).microsoft || null
  const graph = (path) => `${endpoints.graph}/v1.0${path}`

  function requirePerson(principal) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') refuse(401, 'sign_in', 'Save your account to connect Microsoft.')
  }

  async function allow(userId, kind) {
    if (!quota) return
    const [perHour, perDay] = kind === 'import' ? [limits.importsPerHour, limits.importsPerDay] : [limits.listsPerHour, limits.listsPerDay]
    const taken = await quota.take(`microsoft.${kind}:${userId}`, [{ count: perHour, seconds: 3600 }, { count: perDay, seconds: 86400 }])
    if (taken.allowed) return
    const window = taken.seconds === 3600 ? 'an hour' : 'a day'
    const said = kind === 'import'
      ? `Slatebox imports up to ${taken.limit} files from Microsoft ${window}. Try again in ${waitWords(taken.retryAfter)}.`
      : `Slatebox looks in SharePoint and OneDrive up to ${taken.limit} times ${window}. Try again in ${waitWords(taken.retryAfter)}, or paste a file link.`
    audit({ action: 'microsoft.limited', userId, kind, limit: taken.limit })
    refuse(429, 'microsoft_limit', said, { retryAfter: taken.retryAfter })
  }

  // The server Slatebox renews tokens at, with the scopes again (Microsoft's v2 refresh wants them).
  // allowedScopes: a renewal that comes back with anything more is refused and the sign-in dropped.
  const SERVER = { issuer: MICROSOFT_ISSUER, tokenEndpoint: endpoints.token, noResource: true, refreshScopes: [...MICROSOFT_SCOPES], allowedScopes: [...GRAPH_ALLOWED_SCOPES] }

  /** Whether SharePoint and OneDrive work here and for this person: never a token. */
  async function status(principal) {
    requirePerson(principal)
    const app = await appOf()
    const row = await accounts.get(principal.userId)
    const configured = Boolean(app?.clientId && app?.clientSecret && vault?.available?.())
    return {
      enabled: await enabled(),
      configured,
      connected: Boolean(row && row.status === 'active'),
      account: row?.userName || null,
      organization: row?.orgName || null,
      scopes: [...MICROSOFT_SCOPES],
      sites: Boolean(row?.scopes?.includes('sites.read.all')),
      // The admin's one-time approval for their organization (Microsoft asks for it when a tenant
      // does not let people approve apps themselves).
      adminConsentUrl: configured ? adminConsentUrl({ clientId: app.clientId, origin: origin(), endpoints }) : null,
      ...(row && { status: row.status }),
    }
  }

  /**
   * Connect: a sign-in on Microsoft's own page (Accept). → { flowId, authHost } for the popup, or, with
   * installId (begun in the recipe install wizard), for the same tab, which comes back to the wizard; or
   * with shareId (begun from Ask Slatebox's Connect card on that slate), back to the slate's chat, which
   * asks the import again.
   */
  async function connect(principal, input = {}) {
    requirePerson(principal)
    if (!(await enabled())) refuse(403, 'disabled', 'SharePoint and OneDrive are turned off on this server.')
    const app = await appOf()
    if (!app?.clientId || !app?.clientSecret) refuse(422, 'not_configured', 'Microsoft is not set up on this server yet. An admin adds it in Admin › AI control › Integration apps.')
    if (!vault?.available?.()) refuse(422, 'vault_off', 'Microsoft needs the server\'s key-encryption key, which is not set.')
    const returnTo = (await installReturn(principal, input?.installId)) || (input?.installId ? null : chatReturn(input?.shareId, 'microsoft'))
    try {
      return await signIn.startNative({
        userId: principal.userId, kind: 'microsoft', issuer: MICROSOFT_ISSUER, scopes: [...MICROSOFT_SCOPES], pkce: true,
        authorize: (state, redirectUri, challenge) => microsoftAuthorizeUrl({ clientId: app.clientId, state, redirectUri, challenge, endpoints }),
        returnTo,
      })
    } catch (error) {
      if (error instanceof SignInProblem) refuse(422, error.code, error.message)
      throw error
    }
  }

  async function getJson(url, token) {
    const response = await fetch(url, { method: 'GET', headers: { authorization: `Bearer ${token}`, accept: 'application/json' } })
    if (!response.ok) return null
    return response.json().catch(() => null)
  }

  /** Who the token is: the person (their sign-in name) and their organization (its id and name). */
  async function whoOf(token) {
    const me = await getJson(graph('/me?$select=id,displayName,userPrincipalName'), token)
    if (!me?.id) return null
    const org = await getJson(graph('/organization?$select=id,displayName'), token)
    const tenant = org?.value?.[0]
    if (!tenant?.id || !/^[0-9a-f-]{36}$/i.test(String(tenant.id))) return null
    return { msUserId: text(me.id, 80), userName: text(me.userPrincipalName || me.displayName || '', 120), tenantId: String(tenant.id).toLowerCase(), orgName: text(tenant.displayName || 'Microsoft 365', 80) }
  }

  /**
   * The sign-in callback's code (signin.mjs finish, for flows of kind 'microsoft'): exchanged at
   * Microsoft's token endpoint with the PKCE verifier, checked (a bearer token, a refresh token,
   * Files.Read.All, nothing that writes), sealed, and the person's Microsoft account row made or
   * renewed. Throws SignInProblem with plain words.
   */
  async function finishInstall(flow, code, { verifier } = {}) {
    const app = await appOf()
    if (!app?.clientId || !app?.clientSecret) failSignIn('not_configured', 'Microsoft is not set up on this server yet.')
    if (!verifier) failSignIn('unverified', 'Sign-in couldn\'t be verified. Try again.')
    let json = null
    let ok = false
    try {
      const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: flow.redirectUri, client_id: app.clientId, client_secret: app.clientSecret, code_verifier: verifier, scope: MICROSOFT_SCOPES.join(' ') })
      const response = await fetch(endpoints.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: body.toString() })
      ok = response.ok
      json = await response.json().catch(() => null)
    } catch {
      failSignIn('token_failed', 'Couldn\'t reach Microsoft. Try again in a minute.')
    }
    const tokens = ok ? tokenResult(json, now()) : null
    if (!tokens || tokens.error) failSignIn('token_failed', 'Microsoft didn\'t finish the sign-in. Try again.')
    const granted = scopesOf(json.scope)
    // What Microsoft says was granted. Anything beyond the short read list is never kept (Microsoft
    // has no way to hand one sign-in back, so it is simply not stored, and the person is told where to look).
    const wide = scopesBeyond(granted)
    if (wide.length) {
      log.warn?.(`[microsoft] scope_wrong: Microsoft granted permissions Slatebox did not ask for: ${wide.join(' ')}`)
      failSignIn('scope_wrong', `Microsoft gave Slatebox more access than it asks for (${wide.slice(0, 6).join(', ')}). Slatebox did not keep it. Ask your Microsoft 365 admin to remove the extra permissions from the Slatebox app in Microsoft Entra, then connect again.`)
    }
    if (granted.length && !granted.includes('files.read.all')) failSignIn('scope_missing', 'Microsoft didn\'t allow reading your files. Connect again and accept, or ask your Microsoft 365 admin to approve Slatebox.')
    if (!tokens.refreshToken) failSignIn('no_offline', 'Microsoft didn\'t give Slatebox lasting access. Connect again.')
    const who = await whoOf(tokens.accessToken).catch(() => null)
    if (!who) failSignIn('token_failed', 'Microsoft didn\'t say which account this is. Try again.')
    const kept = granted.length ? granted : GRAPH_PERMISSIONS.map((p) => p.toLowerCase())
    await vault.save({
      userId: flow.userId,
      address: MICROSOFT_ADDRESS,
      resource: null,
      issuer: MICROSOFT_ISSUER,
      kind: 'oauth',
      registration: { kind: 'preregistered', provider: 'microsoft', clientId: app.clientId },
      server: SERVER,
      tokens: { ...tokens, scopes: kept },
    })
    const at = new Date(now())
    const before = await accounts.get(flow.userId)
    // A person connects one Microsoft account at a time: another organization's replaces the first.
    await accounts.put({ _id: flow.userId, ownerId: flow.userId, ...who, scopes: kept, status: 'active', connectedAt: before?.tenantId === who.tenantId ? before.connectedAt || at : at, updatedAt: at })
    audit({ action: 'microsoft.connected', userId: flow.userId, tenantId: who.tenantId })
    return { host: 'login.microsoftonline.com' }
  }

  async function disconnect(principal) {
    requirePerson(principal)
    await vault.remove(principal.userId, MICROSOFT_ADDRESS).catch(() => null)
    await accounts.remove(principal.userId)
    audit({ action: 'microsoft.disconnected', userId: principal.userId })
    // Microsoft has no endpoint that ends one sign-in: the person removes Slatebox there themselves.
    return { disconnected: true, revoked: false, manageUrl: MY_APPS_URL }
  }

  async function forgetPerson(userId) {
    await vault.remove(userId, MICROSOFT_ADDRESS).catch(() => {})
    await accounts.remove(userId).catch(() => {})
  }

  async function requireConnected(principal) {
    requirePerson(principal)
    const row = await accounts.get(principal.userId)
    if (!row) refuse(401, 'not_connected', 'Connect Microsoft first.')
    if (row.status !== 'active') refuse(401, 'needs_sign_in', 'Connect Microsoft again to open SharePoint and OneDrive files.')
    return row
  }

  // One Graph call as the person: a 401 renews the token once; a sign-in Microsoft refused asks the
  // person to connect again. raw: the body as bytes (a file), at most max.
  async function api(userId, method, path, { body = null, raw = false, max = 2 * 1024 * 1024 } = {}) {
    const call = async (force) => {
      let token
      try {
        token = await vault.tokenFor(userId, MICROSOFT_ADDRESS, { force })
      } catch (error) {
        if (error?.code !== 'needs_sign_in') refuse(503, 'microsoft_busy', 'Couldn\'t renew the Microsoft connection just now. Try again in a minute.')
        await accounts.put({ ...((await accounts.get(userId)) || { _id: userId, ownerId: userId }), status: 'needs_sign_in', updatedAt: new Date(now()) }).catch(() => {})
        refuse(401, 'needs_sign_in', 'Connect Microsoft again to open SharePoint and OneDrive files.')
      }
      if (!token) refuse(401, 'not_connected', 'Connect Microsoft first.')
      try {
        return await fetch(graph(path), { method, headers: { authorization: `Bearer ${token}`, accept: raw ? '*/*' : 'application/json', ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) })
      } catch (error) {
        if (error instanceof MicrosoftRefused) throw error
        if (error?.code === 'too_large') refuse(413, 'too_large', 'That file is larger than 5 MB.')
        refuse(502, 'microsoft_unreachable', 'Couldn\'t reach Microsoft. Try again in a minute.')
      }
    }
    let response = await call(false)
    if (response.status === 401) response = await call(true)
    if (response.status === 401) refuse(401, 'needs_sign_in', 'Connect Microsoft again to open SharePoint and OneDrive files.')
    if (response.status === 403) refuse(403, 'microsoft_forbidden', 'Microsoft refused that: your account can\'t open it, or your organization hasn\'t approved Slatebox yet.')
    if (response.status === 404) refuse(404, 'microsoft_not_found', 'Microsoft couldn\'t find that file. Check the link, or ask its owner to share it with you.')
    if (response.status === 429) refuse(429, 'rate_limited', 'Microsoft asked Slatebox to slow down. Try again in a minute.')
    if (!response.ok) refuse(502, 'microsoft_failed', 'Microsoft didn\'t answer. Try again in a minute.')
    let buffer
    try {
      buffer = Buffer.from(await response.arrayBuffer())
    } catch {
      refuse(413, 'too_large', 'That file is larger than 5 MB.')
    }
    if (buffer.length > max) refuse(413, 'too_large', raw ? 'That file is larger than 5 MB.' : 'Microsoft sent more than Slatebox reads.')
    if (raw) return buffer
    try {
      return JSON.parse(buffer.toString('utf8') || '{}')
    } catch {
      refuse(502, 'microsoft_failed', 'Microsoft sent something Slatebox couldn\'t read.')
    }
  }

  const used = (row) => accounts.put({ ...row, lastUsedAt: new Date(now()) }).catch(() => {})
  const entries = (list) => (Array.isArray(list) ? list : []).map(entryOf).filter(Boolean).slice(0, MICROSOFT_LIMITS.listed)
  const idOk = (pattern, value, what) => {
    if (typeof value !== 'string' || !pattern.test(value)) refuse(400, 'invalid_request', `That is not a ${what} id.`)
    return encodeURIComponent(value)
  }

  /**
   * What to pick from: where 'recent' (the person's recent files), 'mine' (their OneDrive), 'search'
   * (query: files across SharePoint and OneDrive), 'sites' (query: SharePoint sites; none: the sites
   * they follow), 'site' (siteId: its document libraries), 'folder' (driveId and itemId, or driveId
   * alone for a library's top). → { where, entries: [{ kind, name, driveId?, itemId?, siteId?, webUrl, importable? }] }
   */
  async function browse(principal, { where = 'recent', query = '', driveId, itemId, siteId } = {}) {
    const row = await requireConnected(principal)
    await allow(principal.userId, 'list')
    const q = text(query, MICROSOFT_LIMITS.queryChars)
    let out
    if (where === 'recent') {
      // Microsoft has announced /me/drive/recent goes away: where it no longer answers, the person's
      // own OneDrive is listed instead (search and pasted links work either way).
      let json
      try {
        json = await api(principal.userId, 'GET', `/me/drive/recent?$top=${MICROSOFT_LIMITS.listed}`)
      } catch (error) {
        if (!(error instanceof MicrosoftRefused) || !['microsoft_not_found', 'microsoft_failed'].includes(error.code)) throw error
        json = await api(principal.userId, 'GET', `/me/drive/root/children?$top=${MICROSOFT_LIMITS.listed}&$select=${ITEM_SELECT}`)
      }
      out = entries(json.value)
    }
    else if (where === 'mine') out = entries((await api(principal.userId, 'GET', `/me/drive/root/children?$top=${MICROSOFT_LIMITS.listed}&$select=${ITEM_SELECT}`)).value)
    else if (where === 'search') {
      if (!q) refuse(400, 'invalid_request', 'Type what to search for.')
      const json = await api(principal.userId, 'POST', '/search/query', { body: { requests: [{ entityTypes: ['driveItem'], query: { queryString: q }, from: 0, size: MICROSOFT_LIMITS.search }] } })
      const hits = (json.value || []).flatMap((v) => (v.hitsContainers || []).flatMap((c) => c.hits || [])).map((h) => h.resource)
      out = entries(hits)
    } else if (where === 'sites') {
      if (!row.scopes?.includes('sites.read.all')) refuse(403, 'sites_not_allowed', 'Your organization didn\'t allow Slatebox to list SharePoint sites. Search for the file, or paste its link.')
      const json = await api(principal.userId, 'GET', q ? `/sites?search=${encodeURIComponent(q)}&$top=${MICROSOFT_LIMITS.listed}` : '/me/followedSites')
      out = (json.value || []).filter((s) => SITE_ID.test(String(s?.id || ''))).slice(0, MICROSOFT_LIMITS.listed).map((s) => ({ kind: 'site', name: text(s.displayName || s.name || 'Site', 200), siteId: s.id, webUrl: https(s.webUrl) }))
    } else if (where === 'site') {
      const id = idOk(SITE_ID, siteId, 'site')
      const json = await api(principal.userId, 'GET', `/sites/${id}/drives?$select=id,name,webUrl,driveType`)
      out = (json.value || []).filter((d) => DRIVE_ID.test(String(d?.id || ''))).slice(0, MICROSOFT_LIMITS.listed).map((d) => ({ kind: 'library', name: text(d.name || 'Documents', 200), driveId: d.id, webUrl: https(d.webUrl) }))
    } else if (where === 'folder') {
      const drive = idOk(DRIVE_ID, driveId, 'drive')
      const path = itemId === undefined || itemId === null || itemId === '' ? `/drives/${drive}/root/children` : `/drives/${drive}/items/${idOk(ITEM_ID, itemId, 'item')}/children`
      out = entries((await api(principal.userId, 'GET', `${path}?$top=${MICROSOFT_LIMITS.listed}&$select=${ITEM_SELECT}`)).value)
    } else refuse(400, 'invalid_request', 'where is recent, mine, search, sites, site or folder.')
    await used(row)
    return { where, entries: out }
  }

  /** A file's facts (by drive and item, or by a pasted link), checked to be a file Slatebox may read. */
  async function itemOf(userId, ref) {
    let meta
    if (typeof ref?.link === 'string' && ref.link) {
      const share = shareIdOf(ref.link)
      if (!share) refuse(400, 'invalid_request', 'Paste a SharePoint or OneDrive link: it starts with https:// and has sharepoint.com in it.')
      meta = await api(userId, 'GET', `/shares/${encodeURIComponent(share)}/driveItem?$select=${ITEM_SELECT}`)
    } else {
      const drive = idOk(DRIVE_ID, ref?.driveId, 'drive')
      const item = idOk(ITEM_ID, ref?.itemId, 'item')
      meta = await api(userId, 'GET', `/drives/${drive}/items/${item}?$select=${ITEM_SELECT}`)
    }
    const driveId = meta?.parentReference?.driveId
    if (!DRIVE_ID.test(String(driveId || '')) || !ITEM_ID.test(String(meta?.id || ''))) refuse(502, 'microsoft_failed', 'Microsoft sent something Slatebox couldn\'t read.')
    if (meta.folder || !meta.file) refuse(422, 'not_a_file', 'That is a folder. Open it and pick a file.')
    return { driveId, itemId: meta.id, name: text(meta.name || 'File', 200), webUrl: https(meta.webUrl), size: Number(meta.size) || 0, eTag: typeof meta.eTag === 'string' ? meta.eTag.slice(0, 200) : null, cTag: typeof meta.cTag === 'string' ? meta.cTag.slice(0, 200) : null }
  }

  /**
   * One file, read as the person: its facts and its bytes (at most 5 MB). ref: { driveId, itemId } or
   * { link }. Counts against their import allowance. → { name, bytes, webUrl, driveId, itemId, cTag }
   */
  async function readFile(principal, ref) {
    const row = await requireConnected(principal)
    await allow(principal.userId, 'import')
    const item = await itemOf(principal.userId, ref)
    if (item.size > MICROSOFT_LIMITS.bytes) refuse(413, 'too_large', 'That file is larger than 5 MB.')
    const bytes = await api(principal.userId, 'GET', `/drives/${encodeURIComponent(item.driveId)}/items/${encodeURIComponent(item.itemId)}/content`, { raw: true, max: MICROSOFT_LIMITS.bytes })
    await used(row)
    audit({ action: 'microsoft.file_read', userId: principal.userId, bytes: bytes.length })
    return { ...item, bytes }
  }

  return { status, connect, finishInstall, disconnect, forgetPerson, browse, readFile }
}
