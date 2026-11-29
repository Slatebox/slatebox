'use strict'

// Sign-in: OAuth 2 with Slatebox as the authorization server. Zapier is Slatebox's own client
// `slatebox-zapier` (web/app/server/oauth/integrations.mjs in the app): the authorization code grant
// with PKCE S256 and the client secret, sent form-encoded. Access tokens last an hour and an expired
// one answers 401, so Zapier refreshes on its own. The refresh token stays the same for 90 days
// from the last refresh.

const { baseUrl } = require('./lib/api')

const SCOPES = ['slates:read', 'slates:write', 'projects:read', 'projects:write', 'recipes:read', 'recipes:write']
const SCOPE = SCOPES.join(' ')

const FORM = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }

function tokens(z, response, refreshing) {
  let body = response.data
  if (body === undefined) {
    try { body = JSON.parse(response.content) } catch { body = {} }
  }
  if (response.status >= 400 || !body.access_token) {
    const why = body.error_description || body.error || `Slatebox answered ${response.status}.`
    if (refreshing) throw new z.errors.RefreshAuthError(`Reconnect Slatebox: ${why}`)
    throw new z.errors.Error(`Slatebox did not sign you in: ${why}`, body.error || 'invalid_grant', response.status)
  }
  const out = { access_token: body.access_token }
  if (body.refresh_token) out.refresh_token = body.refresh_token
  return out
}

function authorizeUrl(z, bundle) {
  const url = new URL(`${baseUrl()}/oauth/authorize`)
  url.searchParams.set('client_id', process.env.CLIENT_ID)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', bundle.inputData.redirect_uri)
  url.searchParams.set('state', bundle.inputData.state)
  url.searchParams.set('scope', SCOPE)
  return url.href
}

async function getAccessToken(z, bundle) {
  const response = await z.request({
    url: `${baseUrl()}/oauth/token`,
    method: 'POST',
    headers: FORM,
    body: {
      grant_type: 'authorization_code',
      code: bundle.inputData.code,
      redirect_uri: bundle.inputData.redirect_uri,
      code_verifier: bundle.inputData.code_verifier,
      client_id: process.env.CLIENT_ID,
      client_secret: process.env.CLIENT_SECRET,
    },
    skipThrowForStatus: true,
  })
  return tokens(z, response, false)
}

async function refreshAccessToken(z, bundle) {
  const response = await z.request({
    url: `${baseUrl()}/oauth/token`,
    method: 'POST',
    headers: FORM,
    body: {
      grant_type: 'refresh_token',
      refresh_token: bundle.authData.refresh_token,
      client_id: process.env.CLIENT_ID,
      client_secret: process.env.CLIENT_SECRET,
    },
    skipThrowForStatus: true,
  })
  const out = tokens(z, response, true)
  // Slatebox keeps the refresh token the same for Zapier; keep the one we have if none comes back.
  if (!out.refresh_token) out.refresh_token = bundle.authData.refresh_token
  return out
}

async function test(z) {
  const response = await z.request({ url: `${baseUrl()}/api/v1/me`, method: 'GET', headers: { Accept: 'application/json' } })
  return response.data
}

const connectionLabel = (z, bundle) => {
  const { name, email } = bundle.inputData || {}
  if (name && email) return `${name} (${email})`
  return name || email || 'Slatebox'
}

module.exports = {
  type: 'oauth2',
  test,
  connectionLabel,
  oauth2Config: {
    authorizeUrl,
    getAccessToken,
    refreshAccessToken,
    scope: SCOPE,
    autoRefresh: true,
    enablePkce: true,
  },
}
