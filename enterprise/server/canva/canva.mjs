// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Canva through its Connect API (owner, 2026-12-03: "yes let's do canva's developer api"). Canva's
// hosted MCP server lets only allowlisted apps sign people in (it answers "Invalid redirect URI" for
// Slatebox's address), so Slatebox talks to Canva's REST API directly, through the one Canva
// integration Slatebox registers in Canva's developer portal (Admin › AI control › Integration apps ›
// Canva, or settings.connectors.oauthApps.canva: client id and secret; docs/canva.md).
//
// One click to connect: Connect, Allow on Canva's own page, done. The sign-in is OAuth 2.0 with PKCE
// (S256), the code exchanged with the client secret in a Basic header; the access token (about four
// hours) and its single-use refresh token are sealed in the person's vault (credentials.mjs, address
// canva://account) and renewed under its lease; Disconnect ends both at Canva's revoke endpoint.
// No Canva token ever reaches a browser, a log line or an answer.
//
// What it does, each as the person (their own Canva, their own rights):
//   designs      list or search their designs (design:meta:read)
//   exportDesign a design as PowerPoint, PDF or PNG pages (design:content:read): an export job, polled
//   importFile   a PowerPoint file Slatebox made, as a new design they can edit (design:content:write): an
//                import job, polled, answering with the design's links
//   uploadAsset  an SVG or PNG in their Canva uploads (asset:write): an upload job, polled
// Canva's jobs are polled with growing waits until done or a timeout; a 429 says when to try again.
// Until an operator adds the integration, status says configured: false, and every Canva place in
// Slatebox says "Canva isn't set up on this server yet" instead of offering Connect.
import { exchangeCode, SCOPE_WRONG, SignInProblem } from '../oauth.mjs'

export const CANVA_ADDRESS = 'canva://account'
export const CANVA_ISSUER = 'https://www.canva.com'
export const CANVA_HOSTS = Object.freeze(['api.canva.com', 'www.canva.com'])
export const CANVA_ENDPOINTS = Object.freeze({
  authorize: 'https://www.canva.com/api/oauth/authorize',
  token: 'https://api.canva.com/rest/v1/oauth/token',
  revoke: 'https://api.canva.com/rest/v1/oauth/revoke',
  api: 'https://api.canva.com/rest',
})
/** Exactly what Slatebox asks Canva for (the integration in Canva's portal must allow each). */
export const CANVA_SCOPES = Object.freeze(['design:content:read', 'design:content:write', 'design:meta:read', 'asset:read', 'asset:write'])
// What Canva may grant alongside without harm (a portal that also ticks these): reading only.
const TOLERATED = new Set([...CANVA_SCOPES, 'profile:read', 'folder:read', 'brandtemplate:meta:read', 'brandtemplate:content:read', 'comment:read'])
// The ones Slatebox needs for its three features; a grant without one of them is handed back
// (asset:read too: Canva reads an upload job's progress back only with it).
const NEEDED = ['design:content:read', 'design:content:write', 'design:meta:read', 'asset:read', 'asset:write']

export const CANVA_LIMITS = Object.freeze({
  // Canva's waits between polls of a job, then the last one again, until jobMs passes.
  pollMs: Object.freeze([1000, 1500, 2000, 3000, 5000]),
  jobMs: 120000,
  designs: 50,
  // Canva names titles and asset names at most 50 characters.
  nameChars: 50,
  // Canva's own caps: an SVG upload under 3 MB, any other picture under 50 MB.
  svgBytes: 3 * 1024 * 1024,
  uploadBytes: 50 * 1024 * 1024,
  // What one import into Canva may be (Slatebox's own files keep to 12 MB already).
  importBytes: 50 * 1024 * 1024,
})

export const CANVA_NOT_SET_UP = 'Canva isn\'t set up on this server yet.'
export const CANVA_WORDS = Object.freeze({
  not_configured: CANVA_NOT_SET_UP,
  not_connected: 'Connect Canva on the Integrations page first.',
  needs_sign_in: 'Canva needs you to connect again on the Integrations page.',
})

export class CanvaRefused extends Error {
  constructor(status, code, message, extra = undefined) {
    super(message)
    this.status = status
    this.code = code
    if (extra) this.extra = extra
  }
}
const refuse = (status, code, message, extra) => {
  throw new CanvaRefused(status, code, message, extra)
}
const failSignIn = (code, message) => {
  throw new SignInProblem(code, message)
}

/** Canva answers its scopes as one string. */
export const canvaScopes = (raw) => (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,\s]+/) : []).map((s) => String(s).trim()).filter(Boolean)

/**
 * settings.connectors.oauthApps with Canva's integration from the environment when the settings file
 * has none (SLATEBOX_CANVA_CLIENT_ID and SLATEBOX_CANVA_CLIENT_SECRET, both or neither). What an
 * administrator enters in Integration apps still wins over both (integration-apps.mjs).
 */
export function withCanvaEnv(apps, env = {}) {
  const base = apps && typeof apps === 'object' ? apps : {}
  if (base.canva?.clientId) return base
  const clientId = typeof env.SLATEBOX_CANVA_CLIENT_ID === 'string' ? env.SLATEBOX_CANVA_CLIENT_ID.trim() : ''
  const clientSecret = typeof env.SLATEBOX_CANVA_CLIENT_SECRET === 'string' ? env.SLATEBOX_CANVA_CLIENT_SECRET.trim() : ''
  if (!clientId || !clientSecret || !/^[\x21-\x7e]{1,300}$/.test(clientId) || !/^[\x21-\x7e]{1,500}$/.test(clientSecret)) return base
  return { ...base, canva: { clientId, clientSecret } }
}

/** Only Canva's own hosts, https (a development fake's origin when listed). */
export function canvaOnlyFetch(fetch, { devOrigins = [] } = {}) {
  return (input, init) => {
    let url
    try {
      url = new URL(String(input))
    } catch {
      throw new CanvaRefused(400, 'blocked', 'That is not a Canva address.')
    }
    const canva = url.protocol === 'https:' && CANVA_HOSTS.includes(url.hostname)
    if (!canva && !devOrigins.includes(url.origin)) throw new CanvaRefused(400, 'blocked', 'That is not a Canva address.')
    return fetch(url.href, init)
  }
}

/** The sign-in address on Canva's own page, with the PKCE challenge (S256). */
export function canvaAuthorizeUrl({ clientId, state, redirectUri, challenge, endpoints = CANVA_ENDPOINTS }) {
  const params = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, state, scope: CANVA_SCOPES.join(' '), code_challenge: challenge, code_challenge_method: 'S256' })
  // Canva reads the scope list with %20 between scopes, never "+".
  return `${endpoints.authorize}?${params.toString().replace(/\+/g, '%20')}`
}

// A name Canva takes: one line, 1 to 50 characters (by character, not byte), base64 in its header.
export function canvaName(value, fallback = 'Slatebox') {
  const one = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  const cut = [...(one || fallback)].slice(0, CANVA_LIMITS.nameChars).join('').trim()
  return cut || fallback
}
const base64 = (text) => Buffer.from(text, 'utf8').toString('base64')

const https = (value) => (typeof value === 'string' && /^https:\/\/[^\s"<>]{1,2000}$/.test(value) ? value : null)
/** Whether an address is on canva.com (a design's link, an export's download address). */
export function canvaHost(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && /(^|\.)canva\.com$/i.test(url.hostname) && !url.username && !url.password
  } catch {
    return false
  }
}
const clip = (value, n) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
const DESIGN_ID = /^D[A-Za-z0-9_-]{5,40}$/
const JOB_ID = /^[A-Za-z0-9_-]{1,200}$/

/** A design as Canva's API gives it: { id, title, url?, editUrl?, thumbnail?, pages? } (links on canva.com only). */
export function designOf(item) {
  const id = typeof item?.id === 'string' && DESIGN_ID.test(item.id) ? item.id : null
  if (!id) return null
  const view = https(item.urls?.view_url)
  const edit = https(item.urls?.edit_url)
  const thumbnail = https(item.thumbnail?.url)
  return {
    id,
    title: clip(item.title, 200) || 'Untitled design',
    ...(view && canvaHost(view) && { url: view }),
    ...(edit && canvaHost(edit) && { editUrl: edit }),
    ...(thumbnail && canvaHost(thumbnail) && { thumbnail }),
    ...(Number.isInteger(item.page_count) && item.page_count > 0 && { pages: item.page_count }),
  }
}

const waitWords = (seconds) => {
  const minutes = Math.max(1, Math.ceil(seconds / 60))
  return `${minutes} minute${minutes === 1 ? '' : 's'}`
}

/**
 * deps: { vault, accounts { get(userId), put(doc), remove(userId) }, signIn (signin.mjs), fetch
 *         (canvaOnlyFetch over the guarded fetch), apps() → { canva: { clientId, clientSecret } },
 *         enabled() → bool, endpoints, audit, now, sleep, limits }
 */
export function createCanvaService({ vault, accounts, signIn, fetch, apps, enabled = async () => true, endpoints = CANVA_ENDPOINTS, audit = () => {}, now = Date.now, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), limits = CANVA_LIMITS, log = console }) {
  const appOf = async () => {
    const app = ((await apps()) || {}).canva || null
    return app?.clientId && app?.clientSecret ? app : null
  }
  const SERVER = { issuer: CANVA_ISSUER, tokenEndpoint: endpoints.token, revocationEndpoint: endpoints.revoke, tokenAuth: 'basic', noResource: true }

  /** Whether Canva works on this server at all: the integration entered, and the vault's key set. */
  async function configured() {
    return Boolean((await enabled()) && (await appOf()) && vault?.available?.())
  }

  function requirePerson(principal) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') refuse(401, 'sign_in', 'Save your account to connect Canva.')
  }

  async function revokeQuietly(token, app) {
    if (!token || !app) return
    const params = new URLSearchParams({ token })
    try {
      const response = await fetch(endpoints.revoke, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + Buffer.from(`${app.clientId}:${app.clientSecret}`).toString('base64') }, body: params.toString() })
      await response.body?.cancel?.().catch(() => {})
      if (!response.ok) log.warn?.('[canva] revoke_unconfirmed: Canva did not confirm a refused grant was ended')
    } catch {
      log.warn?.('[canva] revoke_unconfirmed: Canva could not be reached to end a refused grant')
    }
  }

  /**
   * Where Canva stands for this person, without a token: configured (set up on this server),
   * connected, status (active, needs_sign_in) and the scopes asked for.
   */
  async function status(principal) {
    requirePerson(principal)
    const isConfigured = await configured()
    const row = isConfigured ? await accounts.get(principal.userId) : null
    return {
      enabled: await enabled(),
      configured: isConfigured,
      connected: Boolean(row && row.status === 'active'),
      scopes: [...CANVA_SCOPES],
      ...(row && { status: row.status }),
      ...(!isConfigured && { message: CANVA_NOT_SET_UP }),
    }
  }

  /** A place's state for this person (places.list): unset, ready or connect. */
  async function placeState(userId) {
    if (!(await configured())) return 'unset'
    const row = userId ? await accounts.get(userId) : null
    return row?.status === 'active' ? 'ready' : 'connect'
  }

  /** Connect: a sign-in on Canva's own page (one click: Allow). → { flowId, authHost } for the popup. */
  async function connect(principal, { returnTo = null } = {}) {
    requirePerson(principal)
    if (!(await enabled())) refuse(403, 'disabled', 'Canva is turned off on this server.')
    const app = await appOf()
    if (!app) refuse(422, 'not_configured', `${CANVA_NOT_SET_UP} An admin adds it in Admin › AI control › Integration apps › Canva.`)
    if (!vault?.available?.()) refuse(422, 'vault_off', 'Canva needs the server\'s key-encryption key, which is not set.')
    try {
      return await signIn.startNative({
        userId: principal.userId,
        kind: 'canva',
        issuer: CANVA_ISSUER,
        scopes: [...CANVA_SCOPES],
        pkce: true,
        ...(returnTo && { returnTo }),
        authorize: (state, redirectUri, challenge) => canvaAuthorizeUrl({ clientId: app.clientId, state, redirectUri, challenge, endpoints }),
      })
    } catch (error) {
      if (error instanceof SignInProblem) refuse(422, error.code, error.message)
      throw error
    }
  }

  /** Who the token is in Canva: { canvaUserId, teamId } (GET /v1/users/me), or null. */
  async function whoOf(token) {
    try {
      const response = await fetch(`${endpoints.api}/v1/users/me`, { method: 'GET', headers: { authorization: `Bearer ${token}`, accept: 'application/json' } })
      const json = await response.json().catch(() => null)
      const who = json?.team_user
      if (!response.ok || !who?.user_id) return null
      return { canvaUserId: clip(who.user_id, 80), teamId: clip(who.team_id, 80) || null }
    } catch {
      return null
    }
  }

  /**
   * The sign-in callback's code (signin.mjs finish, for flows of kind 'canva'), with the PKCE verifier:
   * exchanged at Canva's token endpoint (Basic client auth), checked (a bearer token, the scopes
   * Slatebox needs, nothing that writes beyond them), sealed, and the person's Canva row made or renewed.
   * Throws SignInProblem with plain words.
   */
  async function finishInstall(flow, code, { verifier } = {}) {
    const app = await appOf()
    if (!app) failSignIn('not_configured', CANVA_NOT_SET_UP)
    if (!verifier) failSignIn('unverified', 'Sign-in couldn\'t be verified. Start again from Slatebox.')
    const tokens = await exchangeCode({ server: SERVER, client: app, code, verifier, redirectUri: flow.redirectUri, fetch }).catch(() => ({ error: 'unreachable' }))
    if (!tokens || tokens.error || !tokens.accessToken) failSignIn('token_failed', tokens?.error === 'unreachable' ? 'Couldn\'t reach Canva. Try again in a minute.' : 'Canva didn\'t finish the sign-in. Try again.')
    const granted = tokens.scopes?.length ? tokens.scopes : [...CANVA_SCOPES]
    const missing = NEEDED.filter((s) => !granted.includes(s))
    if (missing.length) {
      await revokeQuietly(tokens.refreshToken || tokens.accessToken, app)
      failSignIn('scope_missing', 'Canva didn\'t allow everything Slatebox needs (reading and making designs, and uploads). Connect again and allow it. If it keeps happening, the Canva integration needs those scopes turned on.')
    }
    const extra = granted.filter((s) => !TOLERATED.has(s))
    if (extra.length) {
      log.warn?.(`[canva] scope_wrong: Canva granted scopes Slatebox did not ask for: ${extra.join(' ')}`)
      await revokeQuietly(tokens.refreshToken || tokens.accessToken, app)
      failSignIn('scope_wrong', SCOPE_WRONG('Canva'))
    }
    const who = await whoOf(tokens.accessToken)
    await vault.save({
      userId: flow.userId,
      address: CANVA_ADDRESS,
      resource: null,
      issuer: CANVA_ISSUER,
      kind: 'oauth',
      registration: { kind: 'preregistered', provider: 'canva', clientId: app.clientId },
      server: SERVER,
      tokens: { ...tokens, scopes: granted },
    })
    const at = new Date(now())
    const before = await accounts.get(flow.userId)
    await accounts.put({ _id: flow.userId, ownerId: flow.userId, ...(who || {}), scopes: granted, status: 'active', connectedAt: before?.connectedAt || at, updatedAt: at })
    audit({ action: 'canva.connected', userId: flow.userId })
    return { host: 'www.canva.com' }
  }

  /** Ends Slatebox's access at Canva (its revoke endpoint) and forgets it. */
  async function disconnect(principal) {
    requirePerson(principal)
    const removed = await vault.remove(principal.userId, CANVA_ADDRESS)
    await accounts.remove(principal.userId)
    audit({ action: 'canva.disconnected', userId: principal.userId })
    return { disconnected: true, revoked: Boolean(removed?.revoked) }
  }

  async function forgetPerson(userId, { revoke = true } = {}) {
    await vault.remove(userId, CANVA_ADDRESS, { revoke }).catch(() => {})
    await accounts.remove(userId).catch(() => {})
  }

  async function requireConnected(principal) {
    requirePerson(principal)
    if (!(await configured())) refuse(409, 'not_configured', CANVA_NOT_SET_UP)
    const row = await accounts.get(principal.userId)
    if (!row) refuse(409, 'not_connected', CANVA_WORDS.not_connected)
    if (row.status !== 'active') refuse(409, 'needs_sign_in', CANVA_WORDS.needs_sign_in)
    return row
  }

  const markNeedsSignIn = async (userId) => {
    const row = await accounts.get(userId).catch(() => null)
    if (row) await accounts.put({ ...row, status: 'needs_sign_in', updatedAt: new Date(now()) }).catch(() => {})
  }

  // Canva's error body: { code, message }, read for its code only (its words go to the log, never as-is).
  const errorCodeOf = (json) => (typeof json?.code === 'string' ? json.code.slice(0, 60) : typeof json?.error === 'string' ? json.error.slice(0, 60) : '')

  /**
   * One call on Canva's API as the person. A 401 renews the token once; a grant that ended asks the
   * person to connect again. → the answer's JSON.
   */
  async function call(userId, method, path, { json = undefined, body = undefined, headers = {} } = {}) {
    const send = async (force) => {
      let token
      try {
        token = await vault.tokenFor(userId, CANVA_ADDRESS, { force })
      } catch (error) {
        // A renewal that failed for a moment is not an ended grant: try again later.
        if (error?.code !== 'needs_sign_in') refuse(503, 'canva_busy', 'Couldn\'t renew the Canva connection just now. Try again in a minute.')
        await markNeedsSignIn(userId)
        refuse(409, 'needs_sign_in', CANVA_WORDS.needs_sign_in)
      }
      if (!token) refuse(409, 'not_connected', CANVA_WORDS.not_connected)
      const init = { method, headers: { authorization: `Bearer ${token}`, accept: 'application/json', ...headers } }
      if (json !== undefined) {
        init.headers['content-type'] = 'application/json'
        init.body = JSON.stringify(json)
      } else if (body !== undefined) init.body = body
      try {
        return await fetch(`${endpoints.api}${path}`, init)
      } catch (error) {
        if (error instanceof CanvaRefused) throw error
        refuse(502, 'canva_unreachable', 'Couldn\'t reach Canva. Try again in a minute.')
      }
    }
    let response = await send(false)
    if (response.status === 401) {
      // The refused answer is dropped before trying again, so its connection is not held open.
      await response.body?.cancel?.().catch(() => {})
      response = await send(true)
    }
    const answer = await response.json().catch(() => null)
    if (response.status === 401) {
      await markNeedsSignIn(userId)
      refuse(409, 'needs_sign_in', CANVA_WORDS.needs_sign_in)
    }
    if (response.status === 429) {
      const after = Number(response.headers?.get?.('retry-after'))
      const retryAfter = Number.isFinite(after) && after > 0 ? Math.min(Math.ceil(after), 86400) : 60
      refuse(429, 'canva_rate_limited', `Canva asked Slatebox to slow down. Try again in ${waitWords(retryAfter)}.`, { retryAfter })
    }
    const code = errorCodeOf(answer)
    if (response.status === 404) refuse(404, 'canva_not_found', 'That design isn\'t one your Canva account can open. Check the link, or ask its owner to share it with you.')
    if (response.status === 403) {
      if (/license/i.test(code)) refuse(403, 'canva_license', 'Canva will not export this design: it holds premium elements your Canva plan does not include. Remove them in Canva, or use a design without them.')
      if (/scope/i.test(code)) {
        await markNeedsSignIn(userId)
        refuse(409, 'needs_sign_in', 'Canva needs you to connect again on the Integrations page, to allow what Slatebox asks for.')
      }
      refuse(403, 'canva_denied', 'Canva refused that for your account.')
    }
    if (!response.ok) {
      if (code) log.warn?.(`[canva] api_error ${response.status} ${code}`)
      refuse(502, 'canva_failed', 'Canva didn\'t answer as expected. Try again in a minute.')
    }
    if (!answer || typeof answer !== 'object') refuse(502, 'canva_failed', 'Canva sent something Slatebox couldn\'t read.')
    return answer
  }

  // A job (import, upload, export) until it is done: growing waits, then the last one, until jobMs.
  async function untilDone(userId, path, first) {
    let job = first?.job
    const started = now()
    let round = 0
    while (job && job.status === 'in_progress') {
      if (now() - started >= limits.jobMs) refuse(504, 'canva_timeout', 'Canva is still working on it. Try again in a minute; nothing was lost.')
      await sleep(limits.pollMs[Math.min(round, limits.pollMs.length - 1)])
      round += 1
      if (!JOB_ID.test(String(job.id || ''))) refuse(502, 'canva_failed', 'Canva sent something Slatebox couldn\'t read.')
      job = (await call(userId, 'GET', `${path}/${encodeURIComponent(job.id)}`))?.job
    }
    if (!job || typeof job !== 'object') refuse(502, 'canva_failed', 'Canva sent something Slatebox couldn\'t read.')
    return job
  }
  const jobError = (job) => (typeof job?.error?.code === 'string' ? job.error.code.slice(0, 60) : '')

  /** The person's designs, matching query (else most recent): { designs, continuation }. */
  async function designs(principal, { query = '', continuation = null } = {}) {
    await requireConnected(principal)
    const params = new URLSearchParams({ limit: String(limits.designs), ownership: 'any' })
    const words = clip(query, 120)
    if (words) params.set('query', words)
    else params.set('sort_by', 'modified_descending')
    if (typeof continuation === 'string' && continuation && continuation.length <= 2000) params.set('continuation', continuation)
    const json = await call(principal.userId, 'GET', `/v1/designs?${params}`)
    const list = []
    for (const item of Array.isArray(json.items) ? json.items : []) {
      const design = designOf(item)
      if (design && !list.some((d) => d.id === design.id)) list.push(design)
      if (list.length >= limits.designs) break
    }
    const next = typeof json.continuation === 'string' && json.continuation.length <= 2000 ? json.continuation : null
    return { designs: list, continuation: next }
  }

  /** One design's title and links, or null when Canva will not say. */
  async function design(principal, designId) {
    await requireConnected(principal)
    if (!DESIGN_ID.test(String(designId || ''))) refuse(400, 'invalid_request', 'That is not a Canva design.')
    const json = await call(principal.userId, 'GET', `/v1/designs/${encodeURIComponent(designId)}`)
    return designOf(json.design)
  }

  /** The formats Canva can export a design as: ['pptx', 'pdf', 'png', ...] (lower case), or null when it will not say. */
  async function exportFormats(principal, designId) {
    await requireConnected(principal)
    if (!DESIGN_ID.test(String(designId || ''))) refuse(400, 'invalid_request', 'That is not a Canva design.')
    const json = await call(principal.userId, 'GET', `/v1/designs/${encodeURIComponent(designId)}/export-formats`)
    const formats = json?.formats && typeof json.formats === 'object' ? Object.keys(json.formats).map((k) => k.toLowerCase()) : null
    return formats
  }

  /** A design exported (pptx, pdf or png): its download addresses on canva.com, one a page for png. */
  async function exportDesign(principal, designId, type) {
    await requireConnected(principal)
    if (!DESIGN_ID.test(String(designId || ''))) refuse(400, 'invalid_request', 'That is not a Canva design.')
    if (!['pptx', 'pdf', 'png'].includes(type)) refuse(400, 'invalid_request', 'Slatebox exports Canva designs as pptx, pdf or png.')
    const started = await call(principal.userId, 'POST', '/v1/exports', { json: { design_id: designId, format: { type } } })
    const job = await untilDone(principal.userId, '/v1/exports', started)
    if (job.status !== 'success') {
      const code = jobError(job)
      if (code === 'license_required') refuse(403, 'canva_license', 'Canva will not export this design: it holds premium elements your Canva plan does not include. Remove them in Canva, or use a design without them.')
      if (code === 'approval_required') refuse(403, 'canva_approval', 'This design needs approval in Canva before it can be exported.')
      refuse(502, 'canva_export_failed', 'Canva did not finish the export. Try again in a moment.')
    }
    const urls = (Array.isArray(job.urls) ? job.urls : []).filter((u) => https(u) && canvaHost(u))
    if (!urls.length) refuse(502, 'canva_export_failed', 'Canva answered with no file to download. Try again in a moment.')
    audit({ action: 'canva.exported', userId: principal.userId, format: type, files: urls.length })
    return { format: type, urls }
  }

  /**
   * A file Slatebox made, imported as a new design the person can edit (a PowerPoint file):
   * → { id, title, url?, editUrl?, thumbnail? } (the first design when Canva splits a large one).
   */
  async function importFile(principal, { bytes, mimeType, title }) {
    await requireConnected(principal)
    if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) refuse(400, 'invalid_request', 'There is no file to send.')
    if (!bytes.length) refuse(400, 'invalid_request', 'There is no file to send.')
    if (bytes.length > limits.importBytes) refuse(413, 'too_large', 'That file is larger than Canva takes.')
    const metadata = { title_base64: base64(canvaName(title, 'Slatebox')), ...(mimeType && { mime_type: String(mimeType).slice(0, 120) }) }
    const started = await call(principal.userId, 'POST', '/v1/imports', { body: Buffer.from(bytes), headers: { 'content-type': 'application/octet-stream', 'import-metadata': JSON.stringify(metadata) } })
    const job = await untilDone(principal.userId, '/v1/imports', started)
    if (job.status !== 'success') {
      const code = jobError(job)
      if (/throttled/.test(code)) refuse(429, 'canva_rate_limited', 'Canva is making too many designs for you right now. Try again in a few minutes.', { retryAfter: 300 })
      if (code === 'invalid_file') refuse(422, 'canva_refused', 'Canva could not read the file Slatebox made. Download it and drop it into Canva instead.')
      refuse(502, 'canva_refused', 'Canva did not take the file. Try again, or download it and drop it into Canva instead.')
    }
    const made = (Array.isArray(job.result?.designs) ? job.result.designs : []).map(designOf).filter(Boolean)
    if (!made.length) refuse(502, 'canva_refused', 'Canva did not say which design it made. Look in your Canva designs.')
    audit({ action: 'canva.imported', userId: principal.userId, designs: made.length })
    return { ...made[0], ...(made.length > 1 && { more: made.length - 1 }) }
  }

  /** A picture (SVG or PNG) in the person's Canva uploads: → { id, name, thumbnail? }. */
  async function uploadAsset(principal, { bytes, name, mimeType = null }) {
    await requireConnected(principal)
    if ((!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) || !bytes.length) refuse(400, 'invalid_request', 'There is no picture to send.')
    const svg = mimeType === 'image/svg+xml'
    if (bytes.length > (svg ? limits.svgBytes : limits.uploadBytes)) refuse(413, 'too_large', svg ? 'That picture is larger than 3 MB, more than Canva takes as an SVG. Save it to Canva as a design instead.' : 'That picture is larger than Canva takes.')
    const started = await call(principal.userId, 'POST', '/v1/asset-uploads', { body: Buffer.from(bytes), headers: { 'content-type': 'application/octet-stream', 'asset-upload-metadata': JSON.stringify({ name_base64: base64(canvaName(name, 'Slatebox')) }) } })
    const job = await untilDone(principal.userId, '/v1/asset-uploads', started)
    if (job.status !== 'success' || !job.asset?.id) {
      const code = jobError(job)
      if (code === 'file_too_big') refuse(413, 'too_large', 'That picture is larger than Canva takes.')
      refuse(502, 'canva_refused', 'Canva did not take the picture. Try again, or download it and drop it into Canva instead.')
    }
    const thumbnail = https(job.asset.thumbnail?.url)
    audit({ action: 'canva.uploaded', userId: principal.userId })
    return { id: clip(job.asset.id, 120), name: clip(job.asset.name, 200) || canvaName(name), ...(thumbnail && canvaHost(thumbnail) && { thumbnail }) }
  }

  return { configured, status, placeState, connect, finishInstall, disconnect, forgetPerson, designs, design, exportFormats, exportDesign, importFile, uploadAsset }
}
