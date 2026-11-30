// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Import from Miro: one click to connect (Connect, Allow on Miro, done), through the Miro app
// Slatebox registers once (Admin › AI control › Integration apps › Miro: client id and secret). A
// person then picks one of their boards and it is drawn as native notes and lines (the MIT reader,
// server/diagram-import/readers/miro.mjs). The token lasts an hour and its refresh token rotates;
// both are sealed in the vault (credentials.mjs, address miro://account) and renewed under its lease.
//
// Scope: boards:read only. Never boards:write, team or identity scopes; a grant holding a scope
// Slatebox did not ask for is refused and handed back. Until an operator adds the app, nothing
// shows: status says configured: false and the import dialog draws no Miro row.
//
// This is not the Miro card in the agents gallery (Miro's MCP server, for chat on a slate).
import { revokeToken, SCOPE_WRONG, SignInProblem, tokenResult } from '../oauth.mjs'

export const MIRO_ADDRESS = 'miro://account'
export const MIRO_ISSUER = 'https://miro.com'
export const MIRO_HOSTS = Object.freeze(['miro.com', 'api.miro.com'])
export const MIRO_ENDPOINTS = Object.freeze({
  authorize: 'https://miro.com/oauth/authorize',
  token: 'https://api.miro.com/v1/oauth/token',
  revoke: 'https://api.miro.com/v2/oauth/revoke',
  api: 'https://api.miro.com',
})
export const MIRO_SCOPES = Object.freeze(['boards:read'])
// What one import reads at most: 50 items a page (Miro's largest), and a board past this is refused
// before anything is drawn (a slate holds 1,000 notes).
export const MIRO_LIMITS = Object.freeze({ pageSize: 50, itemPages: 60, connectorPages: 100, boards: 50 })
const ALLOWED = new Set([...MIRO_SCOPES, 'boards:write', 'identity:read', 'team:read'])
const TOO_WIDE = new Set(['boards:write', 'team:write', 'organizations:read', 'organizations:teams:write', 'auditlogs:read', 'projects:write', 'microphone:listen', 'screen:record', 'webcam:record'])
const BOARD = /^[A-Za-z0-9_\-=]{6,64}$/

export class MiroRefused extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
const refuse = (status, code, message) => {
  throw new MiroRefused(status, code, message)
}
const failSignIn = (code, message) => {
  throw new SignInProblem(code, message)
}

/** Miro answers its scopes as one string (spaces or commas). */
export const miroScopes = (raw) => (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,\s]+/) : []).map((s) => String(s).trim()).filter(Boolean)

/** Only Miro's own hosts, https (a development fake's origin when listed). */
export function miroOnlyFetch(fetch, { devOrigins = [] } = {}) {
  return (input, init) => {
    let url
    try {
      url = new URL(String(input))
    } catch {
      throw new MiroRefused(400, 'blocked', 'That is not a Miro address.')
    }
    const miro = url.protocol === 'https:' && MIRO_HOSTS.includes(url.hostname)
    if (!miro && !devOrigins.includes(url.origin)) throw new MiroRefused(400, 'blocked', 'That is not a Miro address.')
    return fetch(url.href, init)
  }
}

/** The sign-in address on Miro's own page. */
export function miroAuthorizeUrl({ clientId, state, redirectUri, endpoints = MIRO_ENDPOINTS }) {
  return `${endpoints.authorize}?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, state, scope: MIRO_SCOPES.join(' ') })}`
}

/**
 * deps: { vault, accounts { get(userId), put(doc), remove(userId) }, signIn (signin.mjs), fetch
 *         (miroOnlyFetch over the guarded fetch), fetchImage(url, { maxBytes, timeoutMs }) → { bytes }
 *         (the app's SSRF-safe image fetch, for a board's pictures), apps() → { miro: { clientId, clientSecret } },
 *         enabled() → bool, endpoints, audit, now }
 */
export function createMiroService({ vault, accounts, signIn, fetch, fetchImage = null, apps, enabled = async () => true, endpoints = MIRO_ENDPOINTS, audit = () => {}, now = Date.now, log = console }) {
  const appOf = async () => ((await apps()) || {}).miro || null

  function requirePerson(principal) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') refuse(401, 'sign_in', 'Save your account to connect Miro.')
  }

  async function post(url, params) {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(params).toString() })
    const text = await response.text().catch(() => '')
    let json = null
    try {
      json = text && text.length <= 32 * 1024 ? JSON.parse(text) : null
    } catch {}
    return { status: response.status, ok: response.ok, json }
  }

  // Miro's revoke (v2) takes JSON, not a form: oauth.mjs revokeToken's 'miro' style.
  const MIRO_SERVER = { issuer: MIRO_ISSUER, tokenEndpoint: endpoints.token, revocationEndpoint: endpoints.revoke, revocation: 'miro', noResource: true }
  async function revokeQuietly(token, app) {
    if (!token || !app?.clientId) return
    const ended = await revokeToken({ server: MIRO_SERVER, client: app, token, fetch })
    if (!ended) log.warn?.('[miro] revoke_unconfirmed: Miro did not confirm a refused grant was ended')
  }

  /** Whether Miro import works here and for this person: never a token. */
  async function status(principal) {
    requirePerson(principal)
    const app = await appOf()
    const row = await accounts.get(principal.userId)
    return {
      enabled: await enabled(),
      configured: Boolean(app?.clientId && app?.clientSecret && vault?.available?.()),
      connected: Boolean(row && row.status === 'active'),
      team: row?.teamName || null,
      scopes: [...MIRO_SCOPES],
      ...(row && { status: row.status }),
    }
  }

  /** Connect: a sign-in on Miro's own page (one click: Allow). → { flowId, authHost } for the popup. */
  async function connect(principal) {
    requirePerson(principal)
    if (!(await enabled())) refuse(403, 'disabled', 'Miro import is turned off on this server.')
    const app = await appOf()
    if (!app?.clientId || !app?.clientSecret) refuse(422, 'not_configured', 'Miro is not set up on this server yet. An admin adds it in Admin › AI control › Integration apps.')
    if (!vault?.available?.()) refuse(422, 'vault_off', 'Miro needs the server\'s key-encryption key, which is not set.')
    try {
      return await signIn.startNative({ userId: principal.userId, kind: 'miro', issuer: MIRO_ISSUER, scopes: [...MIRO_SCOPES], authorize: (state, redirectUri) => miroAuthorizeUrl({ clientId: app.clientId, state, redirectUri, endpoints }) })
    } catch (error) {
      if (error instanceof SignInProblem) refuse(422, error.code, error.message)
      throw error
    }
  }

  /** Who the token is: the person and their Miro team (GET /v1/oauth-token). */
  async function whoOf(token) {
    const response = await fetch(`${endpoints.api}/v1/oauth-token`, { method: 'GET', headers: { authorization: `Bearer ${token}`, accept: 'application/json' } })
    const json = await response.json().catch(() => null)
    if (!response.ok || !json || !json.team?.id) return null
    return { miroUserId: String(json.user?.id || ''), teamId: String(json.team.id), teamName: String(json.team.name || 'Miro').slice(0, 80) }
  }

  /**
   * The sign-in callback's code (signin.mjs finish, for flows of kind 'miro'): exchanged at Miro's
   * token endpoint, checked (a bearer token, boards:read, nothing wider), sealed, and the person's
   * Miro account row made or renewed. Throws SignInProblem with plain words.
   */
  async function finishInstall(flow, code) {
    const app = await appOf()
    if (!app?.clientId || !app?.clientSecret) failSignIn('not_configured', 'Miro is not set up on this server yet.')
    let answer
    try {
      answer = await post(endpoints.token, { grant_type: 'authorization_code', code, redirect_uri: flow.redirectUri, client_id: app.clientId, client_secret: app.clientSecret })
    } catch {
      failSignIn('token_failed', 'Couldn\'t reach Miro. Try again in a minute.')
    }
    const tokens = answer.ok ? tokenResult(answer.json, now()) : null
    if (!tokens || tokens.error || !tokens.accessToken) failSignIn('token_failed', 'Miro didn\'t finish the sign-in. Try again.')
    const granted = miroScopes(answer.json.scope)
    if (granted.length && !granted.includes('boards:read')) {
      await revokeQuietly(tokens.accessToken, app)
      failSignIn('scope_missing', 'Miro didn\'t allow reading boards. Connect again and allow it.')
    }
    const extra = granted.filter((s) => TOO_WIDE.has(s) || !ALLOWED.has(s))
    if (extra.length) {
      log.warn?.(`[miro] scope_wrong: Miro granted scopes Slatebox did not ask for: ${extra.join(' ')}`)
      await revokeQuietly(tokens.accessToken, app)
      failSignIn('scope_wrong', SCOPE_WRONG('Miro'))
    }
    const who = await whoOf(tokens.accessToken).catch(() => null)
    if (!who) {
      await revokeQuietly(tokens.accessToken, app)
      failSignIn('token_failed', 'Miro didn\'t say which team this is. Try again.')
    }
    await vault.save({
      userId: flow.userId,
      address: MIRO_ADDRESS,
      resource: null,
      issuer: MIRO_ISSUER,
      kind: 'oauth',
      registration: { kind: 'preregistered', provider: 'miro', clientId: app.clientId },
      server: MIRO_SERVER,
      tokens: { ...tokens, scopes: granted.length ? granted : [...MIRO_SCOPES] },
    })
    const at = new Date(now())
    const before = await accounts.get(flow.userId)
    await accounts.put({ _id: flow.userId, ownerId: flow.userId, ...who, scopes: granted, status: 'active', connectedAt: before?.connectedAt || at, updatedAt: at })
    audit({ action: 'miro.connected', userId: flow.userId, teamId: who.teamId })
    return { host: 'miro.com' }
  }

  async function disconnect(principal) {
    requirePerson(principal)
    const removed = await vault.remove(principal.userId, MIRO_ADDRESS)
    await accounts.remove(principal.userId)
    audit({ action: 'miro.disconnected', userId: principal.userId })
    return { disconnected: true, revoked: Boolean(removed?.revoked) }
  }

  async function forgetPerson(userId, { revoke = true } = {}) {
    await vault.remove(userId, MIRO_ADDRESS, { revoke }).catch(() => {})
    await accounts.remove(userId).catch(() => {})
  }

  // One GET on Miro's API as the person: a 401 renews the token once; a person who never connected,
  // or whose grant ended, is told to connect.
  async function get(userId, path) {
    const call = async (force) => {
      let token
      try {
        token = await vault.tokenFor(userId, MIRO_ADDRESS, { force })
      } catch {
        await accounts.put({ ...((await accounts.get(userId)) || { _id: userId, ownerId: userId }), status: 'needs_sign_in', updatedAt: new Date(now()) }).catch(() => {})
        refuse(401, 'needs_sign_in', 'Connect Miro again to import boards.')
      }
      if (!token) refuse(401, 'not_connected', 'Connect Miro first.')
      return fetch(`${endpoints.api}${path}`, { method: 'GET', headers: { authorization: `Bearer ${token}`, accept: 'application/json' } })
    }
    let response = await call(false)
    if (response.status === 401) response = await call(true)
    if (response.status === 401) refuse(401, 'needs_sign_in', 'Connect Miro again to import boards.')
    if (response.status === 403 || response.status === 404) refuse(404, 'board_not_found', 'That board isn\'t one your Miro account can open. Check the link, or ask its owner to share it with you.')
    if (response.status === 429) refuse(429, 'rate_limited', 'Miro asked Slatebox to slow down. Try again in a minute.')
    if (!response.ok) refuse(502, 'miro_failed', 'Miro didn\'t answer. Try again in a minute.')
    const json = await response.json().catch(() => null)
    if (!json || typeof json !== 'object') refuse(502, 'miro_failed', 'Miro sent something Slatebox couldn\'t read.')
    return json
  }

  async function requireConnected(principal) {
    requirePerson(principal)
    const row = await accounts.get(principal.userId)
    if (!row) refuse(401, 'not_connected', 'Connect Miro first.')
    if (row.status !== 'active') refuse(401, 'needs_sign_in', 'Connect Miro again to import boards.')
  }

  /** The person's boards, most recently changed first (for the picker): [{ id, name, modifiedAt, url }]. */
  async function boards(principal, { query } = {}) {
    await requireConnected(principal)
    const params = new URLSearchParams({ limit: String(MIRO_LIMITS.boards), sort: 'last_modified' })
    if (typeof query === 'string' && query.trim()) params.set('query', query.trim().slice(0, 60))
    const json = await get(principal.userId, `/v2/boards?${params}`)
    const list = Array.isArray(json.data) ? json.data : []
    return {
      boards: list
        .filter((b) => b && BOARD.test(String(b.id || '')))
        .map((b) => ({ id: String(b.id), name: String(b.name || 'Untitled board').slice(0, 200), modifiedAt: typeof b.modifiedAt === 'string' ? b.modifiedAt : null, url: `https://miro.com/app/board/${b.id}/` })),
    }
  }

  // Every page of a list (items or connectors), at most `pages` pages.
  async function every(userId, path, pages, tooMany) {
    const out = []
    let cursor = null
    for (let page = 0; page < pages; page += 1) {
      const params = new URLSearchParams({ limit: String(MIRO_LIMITS.pageSize) })
      if (cursor) params.set('cursor', cursor)
      const json = await get(userId, `${path}?${params}`)
      if (Array.isArray(json.data)) out.push(...json.data)
      cursor = typeof json.cursor === 'string' && json.cursor ? json.cursor : null
      if (!cursor) return out
    }
    return refuse(413, 'diagram_too_large', tooMany)
  }

  /** A board as Miro's API gives it: { board, items, connectors }. */
  async function readBoard(principal, boardId) {
    await requireConnected(principal)
    if (!BOARD.test(String(boardId || ''))) refuse(400, 'invalid_request', 'Paste a Miro board link: it looks like https://miro.com/app/board/uXjV…=/')
    const id = encodeURIComponent(boardId)
    const board = await get(principal.userId, `/v2/boards/${id}`)
    const items = await every(principal.userId, `/v2/boards/${id}/items`, MIRO_LIMITS.itemPages, 'The board holds more than 3,000 items; a slate holds up to 1,000 notes. Copy a frame to a smaller board and import that.')
    const connectors = await every(principal.userId, `/v2/boards/${id}/connectors`, MIRO_LIMITS.connectorPages, 'The board holds more than 5,000 connectors; a slate holds up to 5,000 lines.')
    audit({ action: 'miro.board_read', userId: principal.userId, items: items.length, connectors: connectors.length })
    return { board: { id: String(board.id || boardId), name: String(board.name || '') }, items, connectors }
  }

  /**
   * An image item's picture, as the person: where Miro keeps it, asked of Miro's API with their token
   * (its imageUrl on api.miro.com, nothing else), then the picture from there through the app's
   * SSRF-safe fetcher (fetchImage: public https only, an image type, capped), with no token. → { bytes }
   */
  async function pictureOf(principal, imageUrl, { maxBytes, timeoutMs } = {}) {
    await requireConnected(principal)
    let url
    try {
      url = new URL(String(imageUrl))
    } catch {
      refuse(400, 'blocked', 'That is not a Miro picture.')
    }
    if (url.protocol !== 'https:' || url.hostname !== 'api.miro.com' || !/^\/v2\/boards\/[A-Za-z0-9_\-=%]{6,96}\/resources\/images\/[A-Za-z0-9_-]{1,64}$/.test(url.pathname))
      refuse(400, 'blocked', 'That is not a Miro picture.')
    if (!fetchImage) refuse(503, 'unavailable', 'Pictures from Miro are not fetched on this server.')
    const where = await get(principal.userId, `${url.pathname}?format=original&redirect=false`)
    if (typeof where.url !== 'string') refuse(502, 'miro_failed', 'Miro sent something Slatebox couldn\'t read.')
    return fetchImage(where.url, { maxBytes, timeoutMs })
  }

  return { status, connect, finishInstall, disconnect, forgetPerson, boards, readBoard, pictureOf }
}
