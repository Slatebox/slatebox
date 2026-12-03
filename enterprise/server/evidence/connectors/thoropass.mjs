// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Thoropass (once Laika), one-click Connect: its Partner API signs people in with OAuth 2.0
// (authorization code with PKCE, S256). The Partner API's addresses and its evidence upload come
// with Thoropass's Integration Partner Program (thoropass.com/tipp), which the owner applies to;
// none of them is public. So this shows nowhere until:
//   1. an admin enters the Thoropass app (Admin › AI control › Integration apps › Thoropass: client id
//      and secret), and
//   2. an operator enters what the Partner API documents (settings.connectors.evidence.thoropass:
//      { authorizeUrl, tokenUrl, apiBase, uploadPath ('/…/{target}/…', a multipart `file`),
//        revocationUrl (optional: where Disconnect ends the grant, RFC 7009), scopes: [...] }) and
//      turns it on (settings.connectors.evidence.enable: ['thoropass']).
// The grant is sealed in the vault (evidence://thoropass) and renewed there like any other.
import { SignInProblem, tokenResult } from '../../oauth.mjs'
import { multipart } from '../http.mjs'
import { PDF, bearer, link } from './common.mjs'

const HTTPS = /^https:\/\/[A-Za-z0-9.-]+(\/[A-Za-z0-9/_.{}-]*)?$/
const TARGET = /^[A-Za-z0-9_-]{1,100}$/

export function thoropassConfig(s) {
  if (!s || !HTTPS.test(s.authorizeUrl || '') || !HTTPS.test(s.tokenUrl || '') || !HTTPS.test(s.apiBase || '')) return null
  if (typeof s.uploadPath !== 'string' || !/^\/[A-Za-z0-9/_.-]*\{target\}[A-Za-z0-9/_.-]*$/.test(s.uploadPath)) return null
  const scopes = Array.isArray(s.scopes) ? s.scopes.filter((x) => typeof x === 'string' && /^[A-Za-z0-9:._-]{1,80}$/.test(x)).slice(0, 10) : []
  const revocationUrl = HTTPS.test(s.revocationUrl || '') ? s.revocationUrl : null
  return { authorizeUrl: s.authorizeUrl, tokenUrl: s.tokenUrl, apiBase: s.apiBase.replace(/\/+$/, ''), uploadPath: s.uploadPath, scopes, revocationUrl }
}

export const thoropass = Object.freeze({
  id: 'thoropass',
  name: 'Thoropass',
  auth: 'oauth',
  needsApp: 'thoropass',
  unconfirmed: 'Thoropass\'s Partner API comes with its partner program.',
  configure: thoropassConfig,
  fields: [],
  links: Object.freeze([
    link('Thoropass partner program', 'https://www.thoropass.com/tipp'),
  ]),
  accept: [PDF],
  maxBytes: null,
  target: { label: 'Evidence request', hint: 'Paste the evidence request\'s id from Thoropass.', parse: (raw) => (typeof raw === 'string' && TARGET.test(raw.trim()) ? raw.trim() : null) },
  hosts: (config) => {
    const o = config.operator
    return o ? [...new Set([o.authorizeUrl, o.tokenUrl, o.apiBase, o.revocationUrl].filter(Boolean).map((u) => new URL(u).hostname))] : []
  },
  issuer: (operator) => new URL(operator.authorizeUrl).origin,
  revocationUrl: (operator) => operator?.revocationUrl || null,
  authorizeUrl: ({ app, state, redirectUri, challenge, operator }) => `${operator.authorizeUrl}?${new URLSearchParams({ response_type: 'code', client_id: app.clientId, redirect_uri: redirectUri, state, code_challenge: challenge, code_challenge_method: 'S256', ...(operator.scopes.length && { scope: operator.scopes.join(' ') }) })}`,
  async exchange({ fetch, app, code, verifier, redirectUri, operator, now }) {
    let response
    try {
      response = await fetch(operator.tokenUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: app.clientId, client_secret: app.clientSecret, code_verifier: verifier || '' }).toString(),
      })
    } catch {
      throw new SignInProblem('token_failed', 'Couldn\'t reach Thoropass. Try again in a minute.')
    }
    const json = await response.json().catch(() => null)
    const tokens = response.ok ? tokenResult(json, now()) : null
    if (!tokens || tokens.error || !tokens.accessToken) throw new SignInProblem('token_failed', 'Thoropass didn\'t finish the sign-in. Try again.')
    return tokens
  },
  headers: (ctx, token) => bearer(token || ctx.secrets.accessToken),
  async upload(ctx, bundle, target) {
    const o = ctx.config.operator
    const form = multipart([{ name: 'file', file: bundle }])
    const answer = await ctx.call('POST', `${o.apiBase}${o.uploadPath.replace('{target}', encodeURIComponent(target))}`, { headers: { 'content-type': form.contentType }, body: form.body, upload: true })
    return { ref: answer.json?.id || null }
  },
})
