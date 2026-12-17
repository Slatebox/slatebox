// A brand-new person connects Slatebox from Claude's connector directory (/mcp/apps), end to end, on an app
// (directory-consent-dropoff 2026-12-17: launch-watch's directory funnel read "tried 1 -> consent started 0", and the
// sign-in step inside the connection said only "Sign in to connect Claude", with Google or GitHub a page later).
// Each test does what Claude.ai does, from nothing:
//   initialize on /mcp/apps without a token -> 401 naming the protected resource metadata -> that metadata -> the
//   authorization server's metadata -> dynamic client registration as "Claude" with Claude's redirect_uri and the
//   scope the 401 asked for -> /oauth/authorize with PKCE, state and resource -> the consent page
// then a person who is not signed in, or a guest, gets through to Allow, Claude's callback gets the code, the token
// endpoint gives an access token, and that token's tools/call on /mcp/apps works:
//   1. signed out, Continue with GitHub on the consent page itself (popup), a new account, Allow, a tool call
//   2. signed out, Create an account with email, back to consent, Allow, a tool call
//   3. a guest with a slate: Create an account, back to consent, Allow; the guest's slate is in the agent's list
//   4. a phone: the consent page's Google / GitHub buttons are in view and uncovered; GitHub goes by redirect and
//      comes back to the consent page (Meteor's redirect state names it)
// The provider's own pages are never reached: github.com is answered in the browser, and the account is made with the
// test server's stand-in provider (SLATEBOX_PROBE_IDP=1; never app.slatebox.com), through Meteor's real login.
// Claude's callback (https://claude.ai/api/mcp/auth_callback) is answered in the browser too: nothing goes to Claude.
// Disposable .invalid accounts and the registered clients are removed at the end (users.delete, then RFC 7592 DELETE).
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs oauth-new-person.spec.mjs
// A local app or test.slatebox.com only. SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Disposable accounts: a local app or test only.')

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1280, height: 860 },
})
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

const CLAUDE_CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
const PROBE = 'probe.signInMethods'
const APPS = `${ORIGIN}/mcp/apps`
const b64url = (buffer) => Buffer.from(buffer).toString('base64url')
const who = (page) => page.evaluate(() => ({ id: window.Meteor?.userId?.() ?? null, guest: window.Meteor?.user?.()?.isAnonymous ?? null, email: window.Meteor?.user?.()?.emails?.[0]?.address ?? null }))
const call = (page, name, ...args) => page.evaluate(async ([n, a]) => {
  try { return { ok: true, value: await window.Meteor.callAsync(n, ...a) } } catch (error) { return { ok: false, error: error?.error ?? null, reason: error?.reason ?? error?.message ?? null } }
}, [name, args])

// ---- what Claude.ai does before the browser opens ----

// One JSON-RPC message to /mcp/apps; the answer may come as JSON or as one SSE event.
async function rpc(token, method, params, id = 1) {
  const response = await fetch(APPS, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  })
  const text = await response.text()
  const data = text.startsWith('{') ? text : (text.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).pop() || '')
  return { status: response.status, headers: response.headers, body: data ? JSON.parse(data) : null }
}
const initialize = (token) => rpc(token, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Anthropic/ClaudeAI', version: '1.0.0' } })

// initialize without a token -> the 401's metadata -> DCR as Claude -> the authorize address (PKCE S256).
async function connectLikeClaude() {
  const challenge = await initialize(null)
  expect(challenge.status).toBe(401)
  const header = challenge.headers.get('www-authenticate') || ''
  const metadataUrl = /resource_metadata="([^"]+)"/.exec(header)?.[1]
  const scope = /scope="([^"]+)"/.exec(header)?.[1]
  expect(metadataUrl).toBe(`${ORIGIN}/.well-known/oauth-protected-resource/mcp/apps`)
  expect(scope).toBeTruthy()
  const resource = await (await fetch(metadataUrl)).json()
  expect(resource.resource).toBe(APPS)
  const server = await (await fetch(`${resource.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json()
  expect(server.code_challenge_methods_supported).toContain('S256')
  const registered = await fetch(server.registration_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Claude', redirect_uris: [CLAUDE_CALLBACK], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'client_secret_post', scope }),
  })
  expect(registered.status).toBe(201)
  const client = await registered.json()
  const verifier = b64url(randomBytes(32))
  const state = b64url(randomBytes(16))
  const url = new URL(server.authorization_endpoint)
  for (const [key, value] of Object.entries({ response_type: 'code', client_id: client.client_id, redirect_uri: CLAUDE_CALLBACK, code_challenge: b64url(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', state, scope, resource: resource.resource }))
    url.searchParams.set(key, value)
  return { client, server, verifier, state, scope, resource: resource.resource, authorize: url.href }
}

// The code Claude's callback got -> the access token, as Claude's server asks for it.
async function tokenFor(flow, code) {
  const response = await fetch(flow.server.token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: CLAUDE_CALLBACK, client_id: flow.client.client_id, client_secret: flow.client.client_secret, code_verifier: flow.verifier, resource: flow.resource }),
  })
  expect(response.status).toBe(200)
  const body = await response.json()
  expect(body.token_type.toLowerCase()).toBe('bearer')
  return body
}

// The access token's first tool call on /mcp/apps: initialize, tools/list, then list_slates. → the call's text
async function firstToolCall(token) {
  const hello = await initialize(token)
  expect(hello.status).toBe(200)
  expect(hello.body.result.serverInfo.name).toBeTruthy()
  const listed = await rpc(token, 'tools/list', {}, 2)
  expect(listed.status).toBe(200)
  expect(listed.body.result.tools.map((tool) => tool.name)).toContain('list_slates')
  const called = await rpc(token, 'tools/call', { name: 'list_slates', arguments: {} }, 3)
  expect(called.status).toBe(200)
  expect(called.body.error).toBeUndefined()
  expect(called.body.result.isError).not.toBe(true)
  return JSON.stringify(called.body.result)
}

// ---- the browser ----

// Claude's callback and the providers' pages are answered here; what reached them is kept.
async function standIns(context) {
  const seen = { callback: [], providers: [] }
  await context.route(`${CLAUDE_CALLBACK}**`, (route) => {
    seen.callback.push(route.request().url())
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>stand-in Claude</title><p>stand-in Claude</p>' })
  })
  for (const pattern of ['https://github.com/**', 'https://accounts.google.com/**', 'https://login.microsoftonline.com/**']) {
    await context.route(pattern, (route) => {
      seen.providers.push(route.request().url())
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>stand-in provider</title><p>stand-in provider</p>' })
    })
  }
  return seen
}

// The consent page an authorize address lands on, with its request id.
async function openConsent(page, flow) {
  await page.goto(flow.authorize)
  await page.waitForURL(/\/oauth\/consent\?request=[0-9a-f]{32}$/, { timeout: 60000 })
  return new URL(page.url()).searchParams.get('request')
}

// What a person who is not signed in (or a guest) sees there: what is being connected, then the ways in.
async function expectSignInStep(page, { guest = false, providers = [] } = {}) {
  await expect(page.getByRole('heading', { level: 1, name: 'Connect Slatebox to Claude' })).toBeVisible({ timeout: 60000 })
  await expect(page.getByText(guest ? 'Sign up to connect' : 'Sign in or sign up to connect', { exact: true })).toBeVisible()
  await expect(page.locator('[data-connect-signin-lede]')).toContainText(guest
    ? 'A guest account can’t connect apps: sign up free and your slates come with you.'
    : `Claude wants to use Slatebox for you. Sign in, or sign up free${providers.length ? ' in one tap' : ''}.`)
  for (const name of providers) await expect(page.getByRole('button', { name: `Continue with ${name}` })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Create an account' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible()
}

// Allow on the consent page -> Claude's callback with the code, the state and the issuer. → the code
async function allow(page, flow, seen) {
  await expect(page.getByText('Allow Claude to use your Slatebox?')).toBeVisible({ timeout: 60000 })
  await page.getByRole('button', { name: 'Allow', exact: true }).click()
  await expect.poll(() => seen.callback.length, { timeout: 30000 }).toBe(1)
  const back = new URL(seen.callback[0])
  expect(back.searchParams.get('state')).toBe(flow.state)
  expect(back.searchParams.get('iss')).toBe(new URL(ORIGIN).origin)
  expect(back.searchParams.get('error')).toBeNull()
  return back.searchParams.get('code')
}

// The account form Create an account opens (over My slates), filled with a disposable address.
async function createAccountWithEmail(page, prefix) {
  const account = { email: `${prefix}-${randomUUID()}@qa.slatebox.invalid`, password: randomBytes(18).toString('hex') }
  const form = page.getByRole('dialog')
  await expect(form.getByText('Then you go back to finish connecting the app.')).toBeVisible({ timeout: 60000 })
  await form.locator('#email').fill(account.email)
  await form.locator('#password').fill(account.password)
  await form.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.waitForFunction((address) => window.Meteor?.user()?.isAnonymous === false && window.Meteor.user().emails?.[0]?.address === address, account.email, { timeout: 60000 })
  return account
}

let providers = []
let probeIdp = false
const made = [] // pages signed in to accounts to remove
const clients = [] // registrations to remove

test.beforeAll(async ({ browser }) => {
  // a local app's first page load also builds its client bundle
  test.setTimeout(300000)
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => Boolean(window.Meteor?.callAsync), null, { timeout: 240000 })
  const check = await call(page, PROBE, { op: 'nothing' })
  probeIdp = !(check.error === 404 || /not found/i.test(check.reason || ''))
  // the sign-in buttons' own source (social-signin.js configuredProviders): once the configurations have arrived
  await page.waitForFunction(() => window.Package['accounts-base'].Accounts.loginServicesConfigured(), null, { timeout: 60000 })
  providers = await page.evaluate(() => window.Package['service-configuration'].ServiceConfiguration.configurations.find({}).fetch().filter((row) => row.clientId).map((row) => row.service))
  console.log('stand-in provider on this server:', probeIdp, '| providers set up:', providers.join(', ') || 'none')
  await context.close()
})

// Back on the app (Allow left the page on Claude's callback), then the consent page is where it was: else say where.
async function backOnConsent(page, requestId) {
  const want = `${ORIGIN}/oauth/consent?request=${requestId}`
  try {
    await expect.poll(() => page.url(), { timeout: 60000 }).toBe(want)
  } catch (error) {
    console.log('not back on consent; at', page.url(), '|', (await page.evaluate(() => document.body.innerText.slice(0, 300)).catch(() => '')).replace(/\s+/g, ' '))
    throw error
  }
}

test.afterAll(async () => {
  for (const page of made) {
    if (!page.url().startsWith(ORIGIN)) {
      await page.goto(`${ORIGIN}/profile?probe=1`)
      await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === false, null, { timeout: 60000 }).catch(() => {})
    }
    const removed = await call(page, 'users.delete').catch(() => null)
    console.log('removed probe account:', removed?.ok && removed.value === true)
  }
  for (const client of clients) {
    if (!client.registration_client_uri) continue
    const response = await fetch(client.registration_client_uri, { method: 'DELETE', headers: { authorization: `Bearer ${client.registration_access_token}` } })
    console.log('removed registered client:', response.status)
  }
})

const names = () => providers.map((service) => ({ google: 'Google', github: 'GitHub', microsoft: 'Microsoft' })[service]).filter(Boolean)

test('signed out: Continue with GitHub on the consent page makes the account, comes back to consent, and the token calls a tool', async ({ browser }) => {
  test.skip(!probeIdp || !providers.includes('github'), 'Needs GitHub set up and the stand-in provider (SLATEBOX_PROBE_IDP=1).')
  const context = await browser.newContext()
  const seen = await standIns(context)
  const page = await context.newPage()
  const flow = await connectLikeClaude()
  clients.push(flow.client)
  const requestId = await openConsent(page, flow)
  expect((await who(page)).id).toBeNull()
  await expectSignInStep(page, { providers: names() })

  // the GitHub window: Meteor's own login popup, for this page's sign-in
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Continue with GitHub' }).click()])
  await popup.waitForURL(/^https:\/\/github\.com\/login\/oauth\/authorize\?/, { timeout: 30000 })
  const state = JSON.parse(Buffer.from(new URL(popup.url()).searchParams.get('state'), 'base64').toString('utf8'))
  expect(state.loginStyle).toBe('popup')
  // the stand-in GitHub answers for a new person, and its window closes as the real one does
  const email = `consent-gh-${randomUUID()}@qa.slatebox.invalid`
  const identity = { id: `probe-${randomUUID().replace(/-/g, '')}`, username: 'consent-gh', name: 'Probe Person', email, emails: [{ email, primary: true, verified: true }] }
  await page.evaluate(async ([probe, token, data]) => {
    const { secret } = await window.Meteor.callAsync(probe, { op: 'answer', token, service: 'github', data })
    window.Package.oauth.OAuth._handleCredentialSecret(token, secret)
  }, [PROBE, state.credentialToken, identity])
  await popup.close()
  await page.waitForFunction((address) => window.Meteor?.user()?.isAnonymous === false && window.Meteor.user().emails?.[0]?.address === address, email, { timeout: 60000 })
  made.push(page)
  // still (or again) the same consent request, now asking to Allow
  expect(page.url()).toBe(`${ORIGIN}/oauth/consent?request=${requestId}`)
  const code = await allow(page, flow, seen)
  const token = await tokenFor(flow, code)
  expect(token.scope.split(' ')).toEqual(expect.arrayContaining(['slates:read', 'slates:write']))
  await firstToolCall(token.access_token)
})

test('signed out: Create an account with email goes back to consent, and the token calls a tool', async ({ browser }) => {
  const context = await browser.newContext()
  const seen = await standIns(context)
  const page = await context.newPage()
  const flow = await connectLikeClaude()
  clients.push(flow.client)
  const requestId = await openConsent(page, flow)
  await expectSignInStep(page, { providers: names() })
  await page.getByRole('link', { name: 'Create an account' }).click()
  await createAccountWithEmail(page, 'consent-email')
  made.push(page)
  await backOnConsent(page, requestId)
  const code = await allow(page, flow, seen)
  await firstToolCall((await tokenFor(flow, code)).access_token)
})

test('a guest with a slate signs up from the consent page; the slate comes along and the agent lists it', async ({ browser }) => {
  const context = await browser.newContext()
  const seen = await standIns(context)
  const page = await context.newPage()
  await page.goto(`${ORIGIN}/new?empty=1&probe=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === true, null, { timeout: 60000 })
  const shareId = new URL(page.url()).pathname.split('/').pop()
  // a note on it, so it is the guest's work (add-note-beside.spec.mjs's way)
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('dialog', { name: /welcome/i }).getByRole('button', { name: 'OK' }).click({ timeout: 2500 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1500 }).catch(() => {})
  const notes = () => page.evaluate(() => (window.slate.v2.nodes.allNodes || []).length)
  const before = await notes()
  await page.keyboard.press('Escape').catch(() => {})
  await page.getByRole('button', { name: /^(Slatebox - quickly add a node|\+ Add|Add)$/ }).first().click({ timeout: 15000 })
  await page.locator('[aria-label="stickyNote"],[title="stickyNote"]').first().click({ timeout: 10000 })
  await expect.poll(notes, { timeout: 15000 }).toBeGreaterThan(before)
  const guest = await who(page)
  const flow = await connectLikeClaude()
  clients.push(flow.client)
  const requestId = await openConsent(page, flow)
  // the same guest, once this page has resumed its session
  await page.waitForFunction((id) => window.Meteor?.userId?.() === id && window.Meteor.user()?.isAnonymous === true, guest.id, { timeout: 60000 })
  await expectSignInStep(page, { guest: true, providers: names() })
  await page.getByRole('link', { name: 'Create an account' }).click()
  await createAccountWithEmail(page, 'consent-guest')
  made.push(page)
  await backOnConsent(page, requestId)
  const code = await allow(page, flow, seen)
  const token = (await tokenFor(flow, code)).access_token
  await firstToolCall(token)
  // the guest's slate is the new account's, so the agent lists it
  await expect.poll(async () => JSON.stringify((await rpc(token, 'tools/call', { name: 'list_slates', arguments: {} }, 4)).body), { timeout: 30000 }).toContain(shareId)
})

test('a phone: the Google / GitHub buttons are in view and uncovered, and GitHub comes back to the consent page', async ({ browser }) => {
  test.skip(!providers.includes('github'), 'GitHub is not set up on this server.')
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const seen = await standIns(context)
  const page = await context.newPage()
  const flow = await connectLikeClaude()
  clients.push(flow.client)
  const requestId = await openConsent(page, flow)
  await expectSignInStep(page, { providers: names() })
  for (const name of names()) {
    const button = page.getByRole('button', { name: `Continue with ${name}` })
    const box = await button.boundingBox()
    expect(box.y + box.height).toBeLessThanOrEqual(844)
    // nothing (a banner, a notice) sits over the button's middle
    expect(await button.evaluate((element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      const top = document.elementFromPoint(x + width / 2, y + height / 2)
      return Boolean(top && element.contains(top))
    })).toBe(true)
  }
  await page.getByRole('button', { name: 'Continue with GitHub' }).tap()
  await page.waitForURL(/^https:\/\/github\.com\/login\/oauth\/authorize\?/, { timeout: 30000 })
  const state = JSON.parse(Buffer.from(new URL(page.url()).searchParams.get('state'), 'base64').toString('utf8'))
  expect(state.loginStyle).toBe('redirect')
  expect(state.redirectUrl).toBe(`${ORIGIN}/oauth/consent?request=${requestId}`)
  expect(seen.providers.length).toBeGreaterThan(0)
  await context.close()
})
