// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Pieces the connectors share: the file types, field shapes and a client-credentials token request.
import { refuse } from '../http.mjs'
import { vendorLink } from '/imports/api/common/vendor-links.mjs'

// links: where in the tool a person makes the key, and the tool's own page about it ({ label, href },
// https only; rendered by VendorLinks in a new tab). Read on each vendor's site 2026-12-02.
export const link = vendorLink

export const PDF = 'application/pdf'
export const ZIP = 'application/zip'
export const MB = 1024 * 1024

export const keyField = (label, help) => ({ id: 'apiKey', label, secret: true, help })
export const clientIdField = (help) => ({ id: 'clientId', label: 'Client id', secret: true, mask: false, help })
export const clientSecretField = (help) => ({ id: 'clientSecret', label: 'Client secret', secret: true, help })

export const bearer = (token) => ({ authorization: `Bearer ${token}` })

/** One line describing the file, for the tool's description or note field. */
export const describe = (bundle, max = 500) => (bundle.description || `Signed-off diagram version from Slatebox (${bundle.fileName})`).slice(0, max)

/** The file's name without its extension, for a tool's name field. */
export const titleOf = (bundle, max = 190) => `Slatebox: ${bundle.fileName.replace(/\.[a-z]{2,4}$/i, '')}`.slice(0, max)

/**
 * A client-credentials token (RFC 6749 §4.4). body 'form' or 'json'. → { accessToken, expiresIn }
 * Refused in the tool's words when the client id and secret are not accepted.
 */
export async function clientCredentials(ctx, name, url, { body = 'form', extra = {} } = {}) {
  const params = { grant_type: 'client_credentials', client_id: ctx.secrets.clientId, client_secret: ctx.secrets.clientSecret, ...extra }
  const answer = await ctx.raw('POST', url, body === 'json'
    ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(params) }
    : { headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() })
  const token = answer.json?.access_token
  if (!answer.ok || typeof token !== 'string' || !token || /\s/.test(token) || token.length > 8192) {
    if (answer.status === 429) refuse(429, 'rate_limited', `${name} is busy. Try again in a minute.`)
    if (answer.status >= 500) refuse(502, 'vendor_failed', `${name} didn't answer. Try again in a minute.`)
    refuse(401, 'bad_key', `${name} did not accept the client id and secret. Check them in ${name} and connect again.`)
  }
  return { accessToken: token, expiresIn: Number(answer.json.expires_in) || 3600 }
}

/** An https origin a person entered (a self-hosted tool, a tenant host): → its origin, or refused. */
export function originOf(raw, label, { hostEnds = null } = {}) {
  let url
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    refuse(400, 'invalid_request', `${label} doesn't look right.`)
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) refuse(400, 'invalid_request', `${label} must be an https address.`)
  const host = url.hostname.toLowerCase()
  if (!/^[a-z0-9.-]{3,253}$/.test(host) || !host.includes('.')) refuse(400, 'invalid_request', `${label} doesn't look right.`)
  if (hostEnds && !hostEnds.some((end) => host === end || host.endsWith(`.${end}`))) refuse(400, 'invalid_request', `${label} must end in ${hostEnds.join(' or ')}.`)
  return `https://${host}`
}

export const hostOf = (origin) => new URL(origin).hostname
