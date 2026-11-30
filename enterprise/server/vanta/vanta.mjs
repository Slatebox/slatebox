// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Vanta, for evidence: send a signed-off (attested) diagram version into the Vanta document a person
// picks, in one click once connected. Slatebox is a public Vanta integration (Vanta's Build
// Integrations API, developer.vanta.com): an operator registers one app in Vanta's Developer Console
// (Build Integrations › Public, "Uploads documents" checked) and enters its client id and secret in
// Admin › AI control › Integration apps › Vanta. Until then nothing about Vanta shows anywhere.
//
// Only what Vanta documents (read 2026-11-29):
//   sign-in   GET  <region app host>/oauth/authorize  client_id, scope, state, redirect_uri,
//                  source_id, response_type=code. The app host is the customer's region's
//                  (app.vanta.com, app.eu.vanta.com, app.aus.vanta.com). Vanta Gov is a separate
//                  deployment with its own Developer Console and client ids: not offered here.
//   tokens    POST <api>/oauth/token, JSON only: authorization_code (within 30 seconds, with
//                  source_id), then refresh_token. Tokens last an hour; each refresh rotates the
//                  refresh token (the old one stays good 3 hours). One live token per source_id,
//                  so refreshes run under the vault's lease (credentials.mjs).
//   upload    POST <api>/v1/documents/{documentId}/uploads, multipart/form-data: file,
//                  description, effectiveAtDate. 201 with the uploaded file (id, fileName, url).
//   end       POST <api>/v1/oauth/token/suspend, JSON { token, client_id, client_secret }.
// <api> is https://api.vanta.com for every region.
// Scope: self:write-document only (upload file-based evidence). Nothing that reads or changes
// anything else in the customer's Vanta. Vanta's public API has no call that lists a customer's
// documents, so the person pastes the document's link (or id) from its page in Vanta.
//
// The token is sealed in the vault (address vanta://documents), never sent to a browser, the model
// or a log line. What Slatebox keeps per person: region, when connected, status (vantaAccounts),
// and one row per file sent (vantaDeliveries: attestation, document, Vanta's upload id and link).
import { randomBytes } from 'node:crypto'
import { SignInProblem, tokenResult } from '../oauth.mjs'
import { SignInNeeded } from '../credentials.mjs'
import { EvidenceRefused, evidenceBundleFor, evidenceBundlesReady } from '/server/evidence/bundles.mjs'

export const VANTA_ADDRESS = 'vanta://documents'
export const VANTA_SCOPES = Object.freeze(['self:write-document'])
// Scopes a grant may carry: exactly what was asked for. A wider grant is refused and suspended.
const ALLOWED_SCOPES = new Set(VANTA_SCOPES)
export const VANTA_REGIONS = Object.freeze({
  us: Object.freeze({ name: 'United States', app: 'https://app.vanta.com', api: 'https://api.vanta.com' }),
  eu: Object.freeze({ name: 'Europe', app: 'https://app.eu.vanta.com', api: 'https://api.vanta.com' }),
  aus: Object.freeze({ name: 'Australia', app: 'https://app.aus.vanta.com', api: 'https://api.vanta.com' }),
})
// The only hosts Slatebox's server calls (API and tokens); the app hosts are only where the person is sent.
export const VANTA_API_HOSTS = Object.freeze(['api.vanta.com'])
const APP_HOSTS = Object.values(VANTA_REGIONS).map((r) => new URL(r.app).hostname)
// The evidence file types Vanta takes on a document (its upload guide: pdf, docx, jpg, png, xlsx):
// a signed-off version goes as its PDF (the bundle's zip is not one of them).
export const VANTA_FILE_TYPES = Object.freeze(['application/pdf'])
// Vanta's document ids are readable slugs (access-requests) or 24-character ObjectIds.
const DOCUMENT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/
const UPLOAD_ID = /^[A-Za-z0-9_-]{1,64}$/

export class VantaRefused extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
const refuse = (status, code, message) => {
  throw new VantaRefused(status, code, message)
}
const failSignIn = (code, message) => {
  throw new SignInProblem(code, message)
}

export const NOT_SET_UP = 'Vanta is not set up on this server yet. An admin adds it in Admin › AI control › Integration apps.'

/** The region a flow or row names (its Vanta app host), else null. */
export function regionOfIssuer(issuer) {
  return Object.keys(VANTA_REGIONS).find((key) => VANTA_REGIONS[key].app === issuer) || null
}

/** Only Vanta's API hosts, https (a development fake's origin when listed). */
export function vantaOnlyFetch(fetch, { devOrigins = [] } = {}) {
  return (input, init) => {
    let url
    try {
      url = new URL(String(input))
    } catch {
      throw new VantaRefused(400, 'blocked', 'That is not a Vanta address.')
    }
    const vanta = url.protocol === 'https:' && VANTA_API_HOSTS.includes(url.hostname)
    if (!vanta && !devOrigins.includes(url.origin)) throw new VantaRefused(400, 'blocked', 'That is not a Vanta address.')
    return fetch(url.href, init)
  }
}

/** The sign-in address on the person's own region's Vanta page. */
export function vantaAuthorizeUrl({ clientId, state, redirectUri, region = 'us', sourceId }) {
  const host = (VANTA_REGIONS[region] || VANTA_REGIONS.us).app
  return `${host}/oauth/authorize?${new URLSearchParams({ client_id: clientId, scope: VANTA_SCOPES.join(' '), state, redirect_uri: redirectUri, source_id: sourceId, response_type: 'code' })}`
}

/** Which Slatebox account a Vanta grant belongs to (Vanta's source_id: readable, one per person). */
export const sourceIdOf = (userId) => `slatebox-${String(userId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)}`

/**
 * The Vanta document a person pasted: its id, or a link to it on a Vanta app host
 * (https://app.vanta.com/documents/access-requests, any region, any trailing path or query).
 * → the id, or null when it is neither.
 */
export function documentIdOf(raw) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text || text.length > 500) return null
  if (DOCUMENT_ID.test(text)) return text
  let url
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || !APP_HOSTS.includes(url.hostname)) return null
  const parts = url.pathname.split('/').filter(Boolean)
  const at = parts.indexOf('documents')
  const id = at >= 0 ? parts[at + 1] : null
  return id && DOCUMENT_ID.test(decodeURIComponent(id)) ? decodeURIComponent(id) : null
}

/** The scopes a token answer names (Vanta may name none: then those asked for). */
const scopesOf = (raw) => (typeof raw === 'string' ? raw.split(/[\s,]+/).filter(Boolean) : Array.isArray(raw) ? raw.map(String) : [])

/** A multipart/form-data body by hand (the guarded fetch sends bytes, not FormData). */
export function multipartBody(fields, file, boundary = `----slatebox${randomBytes(12).toString('hex')}`) {
  const parts = []
  const quote = (value) => String(value).replace(/["\r\n\\]/g, '_')
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') continue
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${quote(name)}"\r\n\r\n${String(value).replace(/\r?\n/g, ' ')}\r\n`))
  }
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${quote(file.fileName)}"\r\nContent-Type: ${file.mimeType}\r\n\r\n`))
  parts.push(Buffer.from(file.bytes))
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`))
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` }
}

async function readJson(response, max = 64 * 1024) {
  const text = await response.text().catch(() => '')
  if (!text || text.length > max) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/**
 * deps: { vault, accounts { get(userId), put(doc), remove(userId) }, deliveries { insert(doc),
 *         forAttestation(userId, attestationId), removeFor(userId) }, signIn (signin.mjs), fetch
 *         (vantaOnlyFetch over the guarded fetch), apps() → { vanta: { clientId, clientSecret } },
 *         bundles(principal, attestationId) (evidenceBundleFor), ready() → whether signed-off
 *         versions can be sent (evidenceBundlesReady), enabled() → bool, audit (the server log),
 *         record (the activity log: audit.record), now }
 */
export function createVantaService({ vault, accounts, deliveries, signIn, fetch, apps, bundles = evidenceBundleFor, ready = evidenceBundlesReady, enabled = async () => true, audit = () => {}, record = async () => {}, now = Date.now, log = console }) {
  const appOf = async () => ((await apps()) || {}).vanta || null
  const configuredApp = (app) => Boolean(app?.clientId && app?.clientSecret)

  function requirePerson(principal) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') refuse(401, 'sign_in', 'Save your account to connect Vanta.')
  }

  async function postJson(url, body) {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) })
    return { status: response.status, ok: response.ok, json: await readJson(response, 32 * 1024) }
  }

  async function suspendQuietly(token, app, region) {
    if (!token || !configuredApp(app)) return
    const api = (VANTA_REGIONS[region] || VANTA_REGIONS.us).api
    await postJson(`${api}/v1/oauth/token/suspend`, { token, client_id: app.clientId, client_secret: app.clientSecret }).catch(() => {})
  }

  /** Whether Vanta works here and for this person: never a token. */
  async function status(principal) {
    requirePerson(principal)
    const app = await appOf()
    const row = await accounts.get(principal.userId)
    return {
      enabled: await enabled(),
      configured: configuredApp(app) && Boolean(vault?.available?.()),
      connected: Boolean(row && row.status === 'active'),
      // Whether a signed-off version can be sent from this server (the attestation code is here).
      sendable: Boolean(ready()),
      ...(row && { status: row.status, region: row.region || 'us', connectedAt: row.connectedAt || null }),
      regions: Object.entries(VANTA_REGIONS).map(([id, r]) => ({ id, name: r.name })),
      scopes: [...VANTA_SCOPES],
    }
  }

  /** Connect: Vanta's own page in the person's region (one click: Allow). → { flowId, authHost } for the popup. */
  async function connect(principal, input = {}) {
    requirePerson(principal)
    const region = input?.region === undefined ? (await accounts.get(principal.userId))?.region || 'us' : input.region
    if (!VANTA_REGIONS[region]) refuse(400, 'invalid_request', 'Pick the region your Vanta account is in.')
    if (!(await enabled())) refuse(403, 'disabled', 'Vanta is turned off on this server.')
    const app = await appOf()
    if (!configuredApp(app)) refuse(422, 'not_configured', NOT_SET_UP)
    if (!vault?.available?.()) refuse(422, 'vault_off', 'Vanta needs the server\'s key-encryption key, which is not set.')
    const sourceId = sourceIdOf(principal.userId)
    try {
      return await signIn.startNative({ userId: principal.userId, kind: 'vanta', issuer: VANTA_REGIONS[region].app, scopes: [...VANTA_SCOPES], authorize: (state, redirectUri) => vantaAuthorizeUrl({ clientId: app.clientId, state, redirectUri, region, sourceId }) })
    } catch (error) {
      if (error instanceof SignInProblem) refuse(422, error.code, error.message)
      throw error
    }
  }

  /**
   * The sign-in callback's code (signin.mjs finish, flows of kind 'vanta'): exchanged at once (Vanta
   * gives 30 seconds), checked (a bearer token, no scope wider than documents), sealed, and the
   * person's Vanta row made or renewed. Throws SignInProblem with plain words.
   */
  async function finishInstall(flow, code) {
    const app = await appOf()
    if (!configuredApp(app)) failSignIn('not_configured', 'Vanta is not set up on this server yet.')
    const region = regionOfIssuer(flow.issuer)
    if (!region) failSignIn('unverified', 'Sign-in couldn\'t be verified. Start again from Slatebox.')
    const { api } = VANTA_REGIONS[region]
    let answer
    try {
      answer = await postJson(`${api}/oauth/token`, { client_id: app.clientId, client_secret: app.clientSecret, code, source_id: sourceIdOf(flow.userId), redirect_uri: flow.redirectUri, grant_type: 'authorization_code' })
    } catch {
      failSignIn('token_failed', 'Couldn\'t reach Vanta. Try again in a minute.')
    }
    const tokens = answer.ok ? tokenResult(answer.json, now()) : null
    if (!tokens || tokens.error || !tokens.accessToken) failSignIn('token_failed', 'Vanta didn\'t finish the sign-in. Try again.')
    const named = scopesOf(answer.json.scope)
    const extra = named.filter((s) => !ALLOWED_SCOPES.has(s))
    if (extra.length) {
      log.warn?.(`[vanta] scope_wrong: Vanta granted scopes Slatebox did not ask for: ${extra.join(' ')}`)
      await suspendQuietly(tokens.refreshToken || tokens.accessToken, app, region)
      failSignIn('scope_wrong', 'Vanta allowed more than Slatebox asked for, so Slatebox did not keep it. Connect again.')
    }
    const scopes = named.length ? named : [...VANTA_SCOPES]
    await vault.save({
      userId: flow.userId,
      address: VANTA_ADDRESS,
      resource: null,
      issuer: VANTA_REGIONS[region].app,
      kind: 'oauth',
      registration: { kind: 'preregistered', provider: 'vanta', clientId: app.clientId },
      server: { issuer: VANTA_REGIONS[region].app, tokenEndpoint: `${api}/oauth/token`, revocationEndpoint: `${api}/v1/oauth/token/suspend`, revocation: 'vanta', tokenBody: 'json', noResource: true },
      tokens: { ...tokens, scopes },
    })
    const at = new Date(now())
    const before = await accounts.get(flow.userId)
    await accounts.put({ _id: flow.userId, ownerId: flow.userId, region, sourceId: sourceIdOf(flow.userId), scopes, status: 'active', connectedAt: before?.connectedAt || at, updatedAt: at })
    audit({ action: 'vanta.connected', userId: flow.userId, region })
    // The activity log's entry for the connect: written once Vanta's Allow finished, not when the
    // sign-in started (an abandoned connect changed nothing).
    await Promise.resolve(record({ action: 'integration.changed', target: { type: 'integration', name: 'Vanta' }, actor: { kind: 'person', userId: flow.userId }, via: 'app', details: { actionId: 'vanta.connect' } })).catch(() => {})
    return { host: new URL(VANTA_REGIONS[region].app).host }
  }

  /** Disconnect: the grant suspended at Vanta (best effort) and forgotten here. What was sent stays in Vanta. */
  async function disconnect(principal) {
    requirePerson(principal)
    const removed = await vault.remove(principal.userId, VANTA_ADDRESS)
    await accounts.remove(principal.userId)
    audit({ action: 'vanta.disconnected', userId: principal.userId })
    return { disconnected: true, revoked: Boolean(removed?.revoked) }
  }

  /** A removed account: its grant suspended and its rows gone. */
  async function forgetPerson(userId) {
    await vault.remove(userId, VANTA_ADDRESS).catch(() => {})
    await accounts.remove(userId).catch(() => {})
    await deliveries?.removeFor?.(userId).catch?.(() => {})
  }

  async function markNeedsSignIn(row) {
    if (row) await accounts.put({ ...row, status: 'needs_sign_in', updatedAt: new Date(now()) }).catch(() => {})
    refuse(401, 'needs_sign_in', 'Vanta needs you to connect again.')
  }

  async function tokenOf(row, { force = false } = {}) {
    try {
      const token = await vault.tokenFor(row.ownerId, VANTA_ADDRESS, { force })
      if (!token) return markNeedsSignIn(row)
      return token
    } catch (error) {
      if (error instanceof SignInNeeded && error.code === 'needs_sign_in') return markNeedsSignIn(row)
      if (error instanceof SignInNeeded) refuse(503, error.code, error.message)
      throw error
    }
  }

  async function upload(api, token, documentId, multipart) {
    const response = await fetch(`${api}/v1/documents/${encodeURIComponent(documentId)}/uploads`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, accept: 'application/json', 'content-type': multipart.contentType },
      body: multipart.body,
    })
    return { status: response.status, ok: response.ok, json: await readJson(response) }
  }

  /**
   * Sends one signed-off version's evidence file into a Vanta document the person picked.
   * input: { attestationId, document } (document: the link to the document in Vanta, or its id).
   * → { sent: true, documentId, uploadId, fileName, url } (url: the file in Vanta, when Vanta gave one)
   */
  async function send(principal, input = {}) {
    requirePerson(principal)
    const documentId = documentIdOf(input?.document)
    if (!documentId) refuse(400, 'invalid_request', 'Paste the link to the document in Vanta (open it in Vanta and copy the address), or its id.')
    if (!(await enabled())) refuse(403, 'disabled', 'Vanta is turned off on this server.')
    const app = await appOf()
    if (!configuredApp(app)) refuse(422, 'not_configured', NOT_SET_UP)
    const row = await accounts.get(principal.userId)
    if (!row) refuse(409, 'not_connected', 'Connect Vanta first.')
    if (row.status !== 'active') refuse(401, 'needs_sign_in', 'Vanta needs you to connect again.')
    let bundle
    try {
      bundle = await bundles(principal, input?.attestationId, { accept: VANTA_FILE_TYPES })
    } catch (error) {
      if (error instanceof EvidenceRefused) refuse(error.status, error.code, error.message)
      throw error
    }
    const { api } = VANTA_REGIONS[row.region] || VANTA_REGIONS.us
    const fields = { description: bundle.description || `Signed-off diagram version from Slatebox (${bundle.fileName})`, effectiveAtDate: bundle.effectiveAt }
    const multipart = multipartBody(fields, bundle)
    let answer
    try {
      answer = await upload(api, await tokenOf(row), documentId, multipart)
      // An hour-old token: renew it once and send again.
      if (answer.status === 401) answer = await upload(api, await tokenOf(row, { force: true }), documentId, multipart)
    } catch (error) {
      if (error instanceof VantaRefused) throw error
      refuse(502, 'unreachable', 'Couldn\'t reach Vanta. Try again in a minute.')
    }
    if (answer.status === 401) return markNeedsSignIn(row)
    if (answer.status === 403) refuse(403, 'forbidden', 'Vanta refused the upload. Connect Vanta again and allow Slatebox to upload documents.')
    if (answer.status === 404) refuse(404, 'no_document', 'Vanta has no document with that link. Open the document in Vanta and copy its address again.')
    if (answer.status === 413) refuse(413, 'too_large', 'Vanta refused the file as too large.')
    if (answer.status === 429) refuse(429, 'rate_limited', 'Vanta is busy. Try again in a minute.')
    if (!answer.ok) refuse(502, 'vanta_failed', 'Vanta didn\'t take the file. Try again in a minute.')
    const uploaded = answer.json || {}
    const uploadId = UPLOAD_ID.test(String(uploaded.id || '')) ? String(uploaded.id) : null
    let url = null
    try {
      const link = new URL(String(uploaded.url || ''))
      if (link.protocol === 'https:' && APP_HOSTS.includes(link.hostname)) url = link.href
    } catch {}
    const at = new Date(now())
    // Vanta has the file now: a history row that fails to save is logged, never answered as a
    // failure (a second Send would put the same file in Vanta twice).
    await Promise.resolve(deliveries?.insert?.({ _id: `vd_${randomBytes(9).toString('hex')}`, ownerId: principal.userId, attestationId: input.attestationId, documentId, uploadId, url, fileName: bundle.fileName, region: row.region || 'us', sentAt: at }))
      .catch(() => log.warn?.('[vanta] delivery_record_failed', principal.userId))
    audit({ action: 'vanta.evidence.sent', userId: principal.userId, attestationId: input.attestationId, documentId, uploadId })
    return { sent: true, documentId, uploadId, fileName: bundle.fileName, url, sentAt: at.toISOString(), ...(bundle.shareId && { shareId: bundle.shareId }) }
  }

  /** Where this person sent one signed-off version: Vanta documents and when (newest first). */
  async function sent(principal, input = {}) {
    requirePerson(principal)
    if (typeof input?.attestationId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(input.attestationId)) refuse(400, 'invalid_request', 'Pick a signed-off version.')
    const rows = (await deliveries?.forAttestation?.(principal.userId, input.attestationId)) || []
    return { deliveries: rows.slice(0, 50).map((d) => ({ documentId: d.documentId, uploadId: d.uploadId || null, url: d.url || null, fileName: d.fileName, sentAt: new Date(d.sentAt).toISOString() })) }
  }

  return { status, connect, finishInstall, disconnect, forgetPerson, send, sent }
}
