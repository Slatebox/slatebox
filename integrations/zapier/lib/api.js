'use strict'

// One way to call Slatebox's public API (https://app.slatebox.com/api/v1) from every step:
// the address, the sign-in header, an Idempotency-Key on each write, and Slatebox's own error
// sentences turned into the Zapier errors that say what to do.

const crypto = require('node:crypto')

const CLOUD = 'https://app.slatebox.com'

// The published integration always calls Slatebox Cloud. A private, never-published test copy of
// the integration may point at the test cluster with SLATEBOX_BASE_URL; only https Slatebox
// addresses are taken, anything else falls back to Cloud.
function baseUrl() {
  const raw = process.env.SLATEBOX_BASE_URL
  if (!raw) return CLOUD
  try {
    const url = new URL(raw)
    const host = url.hostname
    if (url.protocol === 'https:' && (host === 'slatebox.com' || host.endsWith('.slatebox.com'))) return url.origin
  } catch {
    // not an address: use Cloud
  }
  return CLOUD
}

const apiUrl = (path) => `${baseUrl()}/api/v1${path}`
const slateUrl = (shareId) => `${baseUrl()}/canvas/${encodeURIComponent(shareId)}`
const enc = (value) => encodeURIComponent(String(value))

// Drop empty values so optional fields that a Zap leaves blank are not sent.
function compact(object) {
  const out = {}
  for (const [key, value] of Object.entries(object || {})) {
    if (value === undefined || value === null || value === '') continue
    out[key] = value
  }
  return out
}

const SCOPE_WORDS = {
  'slates:read': 'read your slates',
  'slates:write': 'change your slates',
  'projects:read': 'read your projects',
  'projects:write': 'change your projects',
  'recipes:read': 'read your recipes',
  'recipes:write': 'change your recipes',
}

// beforeRequest: the person's access token on every API call (never on the token endpoint, which
// signs in with the client secret instead).
function addBearer(request, z, bundle) {
  const token = bundle.authData && bundle.authData.access_token
  const headers = request.headers || {}
  if (token && !headers.Authorization && !headers.authorization && !String(request.url || '').includes('/oauth/token')) {
    request.headers = { ...headers, Authorization: `Bearer ${token}` }
  }
  return request
}

function errorBody(response) {
  let body = response.data
  if (body === undefined || typeof body === 'string') {
    try { body = JSON.parse(response.content) } catch { body = null }
  }
  return body && typeof body === 'object' && body.error && typeof body.error === 'object' ? body.error : null
}

// afterResponse: Slatebox answers errors as { error: { code, message } }, where message is the
// sentence a person should read. 401 (refresh) and 429 (wait and retry) are handled by Zapier
// before this runs.
function handleErrors(response, z) {
  if (response.status < 400 || response.request?.url?.includes('/oauth/token')) return response
  const error = errorBody(response) || {}
  const code = error.code || `http_${response.status}`
  const message = error.message || `Slatebox answered ${response.status}.`
  if (response.status === 403 && code === 'insufficient_scope') {
    const missing = String(error.details?.requiredScope || '').split(/\s+/).filter(Boolean)
    const words = missing.map((scope) => SCOPE_WORDS[scope] || scope).join(' and ')
    throw new z.errors.Error(`Reconnect Slatebox and allow Zapier to ${words || 'do this'}. ${message}`, code, 403)
  }
  if (response.status === 409 && code === 'confirmation_required') throw new z.errors.HaltedError(message)
  throw new z.errors.Error(message, code, response.status)
}

/** The code of an error thrown by handleErrors, or null. */
function errorCode(error) {
  try { return JSON.parse(error.message).code || null } catch { return null }
}

/**
 * Calls /api/v1. path starts with "/". write: true sends a fresh Idempotency-Key.
 * Returns the parsed JSON body.
 */
async function call(z, { method = 'GET', path, params, body, write = false }) {
  const headers = { Accept: 'application/json' }
  if (write) headers['Idempotency-Key'] = crypto.randomUUID()
  const response = await z.request({
    url: apiUrl(path),
    method,
    params: compact(params),
    headers,
    ...(body ? { body } : {}),
  })
  return response.data
}

/** Newest first by an ISO time field, then cut to Zapier's polling page. */
function newestFirst(items, field, limit = 100) {
  return [...items]
    .sort((a, b) => String(b[field] || '').localeCompare(String(a[field] || '')))
    .slice(0, limit)
}

const cut = (text, max) => {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim()
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

module.exports = {
  CLOUD, baseUrl, apiUrl, slateUrl, enc, compact, call, addBearer, handleErrors, errorCode, newestFirst, cut,
}
