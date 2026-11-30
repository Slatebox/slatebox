// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The OAuth broker: a person on a paired install connects a vendor account through Slatebox's own
// registered app (custody 'install': the vendor's data never passes through Cloud).
//   1. the install asks (POST /connect/v1/oauth/start, signed) with the vendor, the resource, the
//      person's pseudonymous subject, its own state and the path to come back to. Cloud checks the
//      vendor's flag and eligibility and the limits; the scopes are the vendor's own (KNOWN_PROVIDERS
//      and LEAST_SCOPES through vendorApp), so Connect can never widen them. Cloud keeps the state, the
//      PKCE verifier and the install it belongs to for 10 minutes.
//   2. the browser goes through /connect/consent (the first time per browser and server: whose server
//      the sign-in is passed to, and that the data goes straight there), then to the vendor
//   3. the vendor comes back to the one registered callback (/connectors/oauth/callback), which hands
//      a state of ours to callback(): the iss check, the code for tokens with Cloud's client secret, a
//      grant wider than asked handed back (revoked) and refused, a token living longer than the
//      eligibility rule refused, and then the split-key grant (grants.mjs) and a hand-off sealed to the
//      install's key, waiting 2 minutes under a single-use code
//   4. the browser returns to <origin><returnPath>?handoff=…&installState=… (a code, never a token),
//      and the install redeems the code with a signed request (redeem)
// Renewals and revocations come back here with the grant's key (refresh, revoke).
import { CONNECT_LIMITS, CONNECT_VENDORS, vendorEligible } from '/imports/api/common/connect-protocol.mjs'
import { CONNECT_WORDS, vendorName } from '/imports/api/common/connect-words.mjs'
import { HubError } from './store.mjs'
import { grantFits } from './limits.mjs'
import { sealForInstall } from './seal-to-install.mjs'

export const CONSENT_COOKIE = 'sb_connect_ok_'
const SUBJECT = /^[A-Za-z0-9_-]{8,64}$/
const INSTALL_STATE = /^[A-Za-z0-9_-]{16,128}$/
const STATE = /^[A-Za-z0-9_-]{20,128}$/

/** A path on the install to come back to: one absolute path, no scheme, host, query or fragment. */
export function cleanReturnPath(path) {
  if (typeof path !== 'string' || path.length > 200 || !path.startsWith('/') || path.startsWith('//')) return null
  if (/[\\?#\s]/.test(path) || /[^\x21-\x7e]/.test(path)) return null
  return path
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** The consent page (Slatebox's own words; label and origin escaped). */
export function consentPage({ label, origin, vendor, continueUrl }) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Slatebox Cloud Connect</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1rem;color:#1f2933}a.button{display:inline-block;background:#1f6feb;color:#fff;padding:.6rem 1.1rem;border-radius:6px;text-decoration:none}</style>
<h1>Connect ${escapeHtml(vendorName(vendor))}</h1><p>${escapeHtml(CONNECT_WORDS.consent(label, origin, vendorName(vendor)))}</p>
<p><a class="button" href="${escapeHtml(continueUrl)}">${escapeHtml(CONNECT_WORDS.consentContinue)}</a></p></html>`
}

const backTo = (install, returnPath, params) => {
  const url = new URL(returnPath, install.origin)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url.href
}

/**
 * @param {object} deps
 * @param {ReturnType<import('./installs.mjs').createInstalls>} deps.installs
 * @param {ReturnType<import('./grants.mjs').createGrants>} deps.grants
 * @param {ReturnType<import('./seal-to-install.mjs').createHandoffs>} deps.handoffs
 * @param {ReturnType<import('./store.mjs').memoryTable>} deps.states   connectOAuthStates (TTL on expiresAt)
 * @param {(vendor: string, orgId: string) => boolean} deps.vendorOn   the vendor's flag for this team
 * @param {(vendor: string, resource: string) => Promise<{ server, client, scopes: string[] }>} deps.vendorApp
 *   Slatebox's registered app for the vendor: its sign-in server (endpoints, issuer), client id and
 *   secret, and the scopes Slatebox asks for. Throws when the resource is not the vendor's.
 * @param {object} deps.oauth   enterprise/server/oauth.mjs: authorizationUrl, checkCallback, exchangeCode, refreshTokens, revokeToken, pkcePair, newState
 * @param {ReturnType<import('./limits.mjs').createConnectLimits>} deps.limits
 * @param {(installId: string) => Promise<number>} deps.activeSubjects   distinct people seen this month
 * @param {() => string} deps.origin   Cloud's origin
 * @param {string} deps.callbackPath   the registered callback (oauth.mjs CALLBACK_PATH)
 */
export function createBroker({ installs, grants, handoffs, states, vendorOn, vendorApp, oauth, limits, activeSubjects = async () => 1, origin, callbackPath, fetch, audit = () => {}, now = Date.now }) {
  async function start(install, { vendor, resource, subject, installState, returnPath }) {
    if (!vendorEligible(vendor) || CONNECT_VENDORS[vendor].custody !== 'install' || !vendorOn(vendor, install.orgId))
      throw new HubError(403, 'vendor_not_eligible', 'That vendor is not offered through Slatebox Cloud.')
    if (typeof subject !== 'string' || !SUBJECT.test(subject)) throw new HubError(400, 'invalid_request', 'Send the person\'s id.')
    if (typeof installState !== 'string' || !INSTALL_STATE.test(installState)) throw new HubError(400, 'invalid_request', 'Send this server\'s state.')
    const path = cleanReturnPath(returnPath)
    if (!path) throw new HubError(400, 'invalid_request', 'returnPath is one path on this server.')
    await limits.oauthStart(install._id, subject)
    if (!grantFits({ activeGrants: await grants.countActive({ installId: install._id, vendor }), activeSubjects: await activeSubjects(install._id) }))
      throw new HubError(429, 'rate_limited', `This server has as many ${vendorName(vendor)} connections as its people this month allow.`)
    const app = await vendorApp(vendor, resource)
    const { verifier, challenge } = oauth.pkcePair()
    const state = oauth.newState()
    const authorizeUrl = oauth.authorizationUrl({ server: app.server, clientId: app.client.clientId, redirectUri: origin() + callbackPath, challenge, state, resource, scopes: app.scopes })
    await states.insert({
      _id: state, installId: install._id, subject, vendor, resource, verifier, returnPath: path, installState, authorizeUrl,
      scopes: [...(app.scopes || [])], issuer: app.server.issuer, metadataIssuer: app.server.metadataIssuer || null, issParameter: Boolean(app.server.issParameter),
      expiresAt: new Date(now() + CONNECT_LIMITS.oauthStateMs),
    })
    return { authorizeUrl: `${origin()}/connect/consent?state=${encodeURIComponent(state)}` }
  }

  /** GET /connect/consent: → { status, location?, html?, setCookie? } */
  async function consent({ state, go, cookies = {} }) {
    const doc = typeof state === 'string' && STATE.test(state) ? await states.get(state) : null
    if (!doc || new Date(doc.expiresAt).getTime() <= now()) return { status: 400, html: consentExpired() }
    const install = await installs.get(doc.installId)
    if (!install || install.status !== 'active') return { status: 400, html: consentExpired() }
    const cookie = CONSENT_COOKIE + install._id.replace(/[^A-Za-z0-9_]/g, '')
    if (go === '1' || cookies[cookie] === '1') {
      return { status: 302, location: doc.authorizeUrl, setCookie: `${cookie}=1; Max-Age=${180 * 86400}; Path=/connect; HttpOnly; Secure; SameSite=Lax` }
    }
    return { status: 200, html: consentPage({ label: install.label, origin: install.origin, vendor: doc.vendor, continueUrl: `${origin()}/connect/consent?state=${encodeURIComponent(state)}&go=1` }) }
  }

  /**
   * The registered callback, for a state of ours: → null when the state is not a Connect state (the
   * install's own sign-ins go on as before), else { location } (back to the install) or { status, html }.
   */
  async function callback(query = {}) {
    const state = typeof query.state === 'string' && STATE.test(query.state) ? query.state : null
    const doc = state ? await states.take(state) : null
    if (!doc) return null
    const install = await installs.get(doc.installId)
    if (!install || install.status !== 'active') return { status: 400, html: consentExpired() }
    const fail = (code) => ({ location: backTo(install, doc.returnPath, { connectError: code, installState: doc.installState }) })
    let code
    try {
      code = oauth.checkCallback(query, { issuer: doc.issuer, metadataIssuer: doc.metadataIssuer, issParameter: doc.issParameter, expiresAt: doc.expiresAt }, now()).code
    } catch (error) {
      return fail(error?.code === 'cancelled' ? 'cancelled' : 'unverified')
    }
    let app
    try {
      app = await vendorApp(doc.vendor, doc.resource)
    } catch {
      return fail('vendor_not_eligible')
    }
    const tokens = await oauth.exchangeCode({ server: app.server, client: app.client, code, verifier: doc.verifier, redirectUri: origin() + callbackPath, resource: doc.resource, fetch, accept: app.server.tokenAccept })
    if (tokens.error || !tokens.accessToken) return fail('exchange_failed')
    const handBack = async () => {
      for (const [token, hint] of [[tokens.refreshToken, 'refresh_token'], [tokens.accessToken, 'access_token']])
        if (token) await oauth.revokeToken({ server: app.server, client: app.client, token, hint, fetch }).catch(() => false)
    }
    // A grant wider than asked is handed back, never kept (Connect cannot widen scopes).
    const asked = new Set(doc.scopes)
    if (tokens.scopes?.length && asked.size && tokens.scopes.some((scope) => !asked.has(scope))) {
      await handBack()
      return fail('scope_wider')
    }
    // The eligibility rule: an access token handed to an install expires soon after Cloud removes it.
    const ttlSec = tokens.expiresAt ? Math.ceil((tokens.expiresAt - now()) / 1000) : Infinity
    if (!tokens.refreshToken || ttlSec > Math.min(CONNECT_VENDORS[doc.vendor].maxAccessTtlSec, CONNECT_LIMITS.maxInstallAccessTtlSec) + 60) {
      await handBack()
      return fail('vendor_not_eligible')
    }
    const { grantId, grantKey } = await grants.issue({ installId: install._id, subject: doc.subject, vendor: doc.vendor, resource: doc.resource, scopes: tokens.scopes?.length ? tokens.scopes : doc.scopes, refreshToken: tokens.refreshToken })
    const sealed = sealForInstall(install, {
      access_token: tokens.accessToken, expires_at: tokens.expiresAt, scopes: tokens.scopes?.length ? tokens.scopes : doc.scopes,
      grantId, grantKey, vendor: doc.vendor, resource: doc.resource, issuer: doc.issuer, tokenEndpoint: app.server.tokenEndpoint,
    })
    const handoff = await handoffs.put(install._id, sealed)
    audit({ action: 'connectGrant.issued', orgId: install.orgId, installId: install._id, label: install.label, vendor: doc.vendor })
    return { location: backTo(install, doc.returnPath, { handoff, installState: doc.installState }) }
  }

  /** POST /connect/v1/oauth/handoff: the sealed hand-off, once, for its own install. */
  async function redeem(install, code) {
    const sealed = await handoffs.take(code, install._id)
    if (!sealed) throw new HubError(404, 'not_found', 'That hand-off was already used or has expired. Connect again.')
    return { sealed }
  }

  /** POST /connect/v1/grants/:id/refresh { grantKey }: a new access token, sealed to the install. */
  async function refresh(install, grantId, grantKey) {
    await limits.refresh(grantId)
    const { doc, refreshToken } = await grants.open({ grantId, installId: install._id, grantKey })
    const app = await vendorApp(doc.vendor, doc.resource)
    const result = await oauth.refreshTokens({ server: app.server, client: app.client, refreshToken, resource: doc.resource, fetch, accept: app.server.tokenAccept })
    if (result.error === 'invalid_grant') {
      await grants.needsSignIn(grantId)
      throw new HubError(409, 'invalid_grant', 'Connect this account again.')
    }
    if (result.error || !result.accessToken) throw new HubError(502, 'upstream', `${vendorName(doc.vendor)} did not renew the connection. Try again in a minute.`)
    if (result.refreshToken) await grants.rotate({ grantId, grantKey, refreshToken: result.refreshToken })
    return { sealed: sealForInstall(install, { access_token: result.accessToken, expires_at: result.expiresAt, scopes: result.scopes?.length ? result.scopes : doc.scopes, grantId }) }
  }

  /** POST /connect/v1/grants/:id/revoke { grantKey }: ended at the vendor, and forgotten here. */
  async function revoke(install, grantId, grantKey, reason = 'disconnected') {
    let opened
    try {
      opened = await grants.open({ grantId, installId: install._id, grantKey })
    } catch (error) {
      if (error?.code === 'grant_not_found') return { revoked: false }
      if (error?.code !== 'invalid_grant') throw error
    }
    let revoked = false
    if (opened) {
      const app = await vendorApp(opened.doc.vendor, opened.doc.resource).catch(() => null)
      if (app) revoked = await oauth.revokeToken({ server: app.server, client: app.client, token: opened.refreshToken, hint: 'refresh_token', fetch }).catch(() => false)
    }
    const doc = opened?.doc || (await grants.get(grantId))
    await grants.forget(grantId, reason)
    audit({ action: 'connectGrant.revoked', orgId: install.orgId, installId: install._id, label: install.label, vendor: doc?.vendor || null, reason })
    return { revoked: Boolean(revoked) }
  }

  /** DELETE /connect/v1/subjects/:subject: a person left the install; their grants are forgotten. */
  const forgetSubject = (install, subject) => (SUBJECT.test(String(subject)) ? grants.wipeSubject(install._id, subject) : 0)

  return { start, consent, callback, redeem, refresh, revoke, forgetSubject }
}

function consentExpired() {
  return '<!doctype html><html lang="en"><meta charset="utf-8"><title>Slatebox Cloud Connect</title><p>This sign-in has expired. Go back to your Slatebox server and connect again.</p></html>'
}
