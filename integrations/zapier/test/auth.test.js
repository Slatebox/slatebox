'use strict'

const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const { App, appTester, api, bundle, BASE, nock, reset, appError } = require('./helpers')

afterEach(reset)

const SCOPE = 'slates:read slates:write projects:read projects:write recipes:read recipes:write'

test('the sign-in is OAuth 2 with PKCE, refreshing on its own', () => {
  assert.equal(App.authentication.type, 'oauth2')
  assert.equal(App.authentication.oauth2Config.enablePkce, true)
  assert.equal(App.authentication.oauth2Config.autoRefresh, true)
  assert.equal(App.authentication.oauth2Config.scope, SCOPE)
})

test('the authorize address names the Zapier client, the redirect, the state and the scopes', async () => {
  const href = await appTester(App.authentication.oauth2Config.authorizeUrl, bundle({ redirect_uri: 'https://zapier.com/dashboard/auth/oauth/return/App123CLIAPI/', state: 'st_1' }))
  const url = new URL(href)
  assert.equal(url.origin + url.pathname, `${BASE}/oauth/authorize`)
  assert.equal(url.searchParams.get('client_id'), 'slatebox-zapier')
  assert.equal(url.searchParams.get('response_type'), 'code')
  assert.equal(url.searchParams.get('redirect_uri'), 'https://zapier.com/dashboard/auth/oauth/return/App123CLIAPI/')
  assert.equal(url.searchParams.get('state'), 'st_1')
  assert.equal(url.searchParams.get('scope'), SCOPE)
})

test('the code is exchanged form-encoded with the client secret and the PKCE verifier', async () => {
  let sent
  nock(BASE)
    .post('/oauth/token', (body) => { sent = { ...body }; return true })
    .matchHeader('content-type', /application\/x-www-form-urlencoded/)
    .reply(200, { access_token: 'sbo_new_access', refresh_token: 'sbo_new_refresh', token_type: 'bearer', expires_in: 3600 })
  const result = await appTester(App.authentication.oauth2Config.getAccessToken, {
    inputData: { code: 'code_1', redirect_uri: 'https://zapier.com/r/', code_verifier: 'verifier_1' },
    authData: {},
  })
  assert.deepEqual(result, { access_token: 'sbo_new_access', refresh_token: 'sbo_new_refresh' })
  assert.deepEqual(sent, {
    grant_type: 'authorization_code', code: 'code_1', redirect_uri: 'https://zapier.com/r/', code_verifier: 'verifier_1',
    client_id: 'slatebox-zapier', client_secret: 'not-a-real-client-secret',
  })
})

test('a refused code says why', async () => {
  nock(BASE).post('/oauth/token').reply(400, { error: 'invalid_grant', error_description: 'This code was already used.' })
  await assert.rejects(
    appTester(App.authentication.oauth2Config.getAccessToken, { inputData: { code: 'used', redirect_uri: 'https://zapier.com/r/', code_verifier: 'v' }, authData: {} }),
    (error) => /This code was already used/.test(appError(error).message),
  )
})

test('a refresh sends the refresh token with the client secret and keeps it when none comes back', async () => {
  let sent
  // The token endpoint signs in with the client secret, never with the old access token.
  nock(BASE, { badheaders: ['authorization'] }).post('/oauth/token', (body) => { sent = { ...body }; return true }).reply(200, { access_token: 'sbo_fresh_access', token_type: 'bearer' })
  const result = await appTester(App.authentication.oauth2Config.refreshAccessToken, bundle())
  assert.deepEqual(result, { access_token: 'sbo_fresh_access', refresh_token: 'sbo_test_refresh_token' })
  assert.deepEqual(sent, { grant_type: 'refresh_token', refresh_token: 'sbo_test_refresh_token', client_id: 'slatebox-zapier', client_secret: 'not-a-real-client-secret' })
})

test('a refused refresh asks the person to reconnect', async () => {
  nock(BASE).post('/oauth/token').reply(400, { error: 'invalid_grant', error_description: 'This connection was disconnected.' })
  await assert.rejects(appTester(App.authentication.oauth2Config.refreshAccessToken, bundle()), (error) => {
    assert.equal(error.name, 'RefreshAuthError')
    assert.match(error.message, /Reconnect Slatebox: This connection was disconnected\./)
    return true
  })
})

test('the connection test reads /api/v1/me with the access token and labels the connection', async () => {
  api().get('/api/v1/me').reply(200, { id: 'u1', name: 'Dana Ortiz', email: 'dana@example.com', ai: {}, links: {} })
  const me = await appTester(App.authentication.test, bundle())
  assert.equal(me.name, 'Dana Ortiz')
  assert.equal(App.authentication.connectionLabel(null, { inputData: me }), 'Dana Ortiz (dana@example.com)')
  assert.equal(App.authentication.connectionLabel(null, { inputData: { name: 'Dana Ortiz' } }), 'Dana Ortiz')
})

test('an expired access token (401) makes Zapier refresh', async () => {
  api().get('/api/v1/me').reply(401, { error: { code: 'unauthorized', message: 'A valid Slatebox API token is required.' } })
  await assert.rejects(appTester(App.authentication.test, bundle()), (error) => error.name === 'RefreshAuthError')
})

test('only an https Slatebox address can replace Cloud (a private test copy of the app)', () => {
  const { baseUrl } = require('../lib/api')
  try {
    process.env.SLATEBOX_BASE_URL = 'https://test.slatebox.com/'
    assert.equal(baseUrl(), 'https://test.slatebox.com')
    process.env.SLATEBOX_BASE_URL = 'http://test.slatebox.com'
    assert.equal(baseUrl(), BASE)
    process.env.SLATEBOX_BASE_URL = 'https://slatebox.com.example.net'
    assert.equal(baseUrl(), BASE)
    process.env.SLATEBOX_BASE_URL = 'not a url'
    assert.equal(baseUrl(), BASE)
  } finally {
    delete process.env.SLATEBOX_BASE_URL
  }
  assert.equal(baseUrl(), BASE)
})
