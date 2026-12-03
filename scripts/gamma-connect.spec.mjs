// Gamma's one-click Connect on test, up to Gamma's own page and no further (2026-12-02: Gamma approved
// Slatebox's redirect addresses app.slatebox.com and test.slatebox.com/connectors/oauth/callback):
//   1. the gallery offers Gamma here (its card is for Slatebox Cloud's addresses only)
//   2. Integrations › Connect on Gamma reads its sign-in (DCR with PKCE at auth.gamma.app) and shows
//      "Sign in to …"; pressing it registers Slatebox with Gamma (dynamic client registration: refused
//      unless Gamma allowlisted this callback) and opens Gamma's authorize page in the window, asking
//      for this test server's callback, S256 and Gamma's MCP server as the resource
//   3. Gamma's sign-in or consent page loads. The probe never signs in to Gamma, never types anything
//      there and never approves: the window is closed, and nothing is connected afterwards.
// The owner finishes the real connect and one generate by hand. A disposable .invalid account, removed
// at the end; ?probe=1 marks the traffic; the user agent stays the browser's own. Run from roscoe:
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs gamma-connect.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome). SLATEBOX_SHOTS: a folder for screenshots.
import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'https://test.slatebox.com'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const host = new URL(ORIGIN).hostname
// Gamma allowlisted Slatebox Cloud's two callbacks only; a disposable account belongs on test, never prod.
test.skip(host !== 'test.slatebox.com', 'Gamma\'s sign-in is checked on test.slatebox.com only (disposable accounts, an allowlisted callback).')

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.setTimeout(240000)

const GAMMA = 'https://mcp.gamma.app/mcp'
const call = (page, name, ...args) => page.evaluate(async ([n, a]) => {
  try { return { ok: true, value: await window.Meteor.callAsync(n, ...a) } } catch (error) { return { ok: false, error: error?.error ?? null, reason: error?.reason ?? error?.message ?? null } }
}, [name, args])
const shot = async (page, name) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {})
}

let member = null

// A disposable member with a password: a guest saves their work on Profile with a .invalid address.
async function newMember(browser) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === true, null, { timeout: 60000 })
  await page.goto(ORIGIN + '/profile?probe=1')
  const claim = page.getByTestId('guest-account-claim')
  const account = { email: `gamma-probe-${randomUUID()}@qa.slatebox.invalid`, password: randomBytes(18).toString('hex') }
  await claim.getByLabel('Email address').fill(account.email)
  await claim.locator('input[type=password]').fill(account.password)
  await claim.getByRole('button', { name: 'Save my Slatebox' }).click()
  await page.waitForFunction((address) => window.Meteor?.user()?.emails?.[0]?.address === address, account.email)
  return { ...account, context, page }
}

test.afterAll(async () => {
  if (!member) return
  const removed = await call(member.page, 'users.delete').catch(() => null)
  console.log('removed the probe account:', removed?.ok && removed.value === true)
  await member.context.close().catch(() => {})
})

test('Gamma: Connect registers Slatebox with Gamma and opens Gamma\'s own page for this callback; the probe stops there', async ({ browser }) => {
  member = await newMember(browser)
  const { page, context } = member

  // 1. offered here
  const gallery = await call(page, 'connectors.gallery', {})
  expect(gallery.ok, gallery.reason || '').toBe(true)
  const card = gallery.value.cards.find((c) => c.id === 'gamma')
  expect(card, 'Gamma is in the gallery on test').toBeTruthy()
  expect(card).toMatchObject({ name: 'Gamma', url: GAMMA, signIn: 'oauth', group: 'design' })
  expect(card.lands).toMatch(/^Turn a slate into a Gamma deck, doc or webpage/)

  // 2. Integrations › Connect on Gamma: the walkthrough reads its sign-in, then "Sign in to …"
  await page.goto(ORIGIN + '/integrations?connect=gamma&probe=1')
  const signIn = page.locator('[data-invite-sign-in]')
  await expect(signIn, 'the walkthrough reaches Gamma\'s sign-in step').toBeVisible({ timeout: 60000 })
  await expect(page.locator('[data-invite-signin="oauth"]')).toContainText('auth.gamma.app')
  await shot(page, 'gamma-1-sign-in-step')

  // Only Gamma's authorize page is let through; anything past it (a sign-in form's own posts) is never sent.
  const authorize = []
  await context.route(/^https:\/\/([a-z0-9-]+\.)*gamma\.app\//, (route) => {
    const request = route.request()
    if (request.method() !== 'GET') return route.abort()
    if (request.url().startsWith('https://auth.gamma.app/oauth/authorize')) authorize.push(request.url())
    return route.continue()
  })
  const [popup] = await Promise.all([context.waitForEvent('page'), signIn.click()])
  await popup.waitForURL(/^https:\/\/([a-z0-9-]+\.)*gamma\.app\//, { timeout: 60000 }).catch(() => {})
  // A refusal (Gamma not allowlisting this callback) shows in the walkthrough instead.
  const refused = await page.locator('[role="alert"]').allInnerTexts().catch(() => [])
  expect(authorize.length, `Gamma's authorize page was asked for${refused.length ? ' (the walkthrough said: ' + refused.join(' ') + ')' : ''}`).toBeGreaterThan(0)
  const asked = new URL(authorize[0])
  expect(asked.searchParams.get('redirect_uri')).toBe(ORIGIN + '/connectors/oauth/callback')
  expect(asked.searchParams.get('response_type')).toBe('code')
  expect(asked.searchParams.get('code_challenge_method')).toBe('S256')
  expect(asked.searchParams.get('code_challenge')).toBeTruthy()
  expect(asked.searchParams.get('state')).toBeTruthy()
  expect(asked.searchParams.get('client_id'), 'a client Gamma registered for Slatebox (DCR)').toBeTruthy()
  expect(asked.searchParams.get('resource')).toBe('https://mcp.gamma.app')
  expect((asked.searchParams.get('scope') || '').split(' ')).toEqual(expect.arrayContaining(['generate', 'gamma:read']))

  // 3. Gamma's page loads: never signed in to, typed in or approved
  await popup.waitForLoadState('domcontentloaded', { timeout: 60000 })
  expect(new URL(popup.url()).hostname).toMatch(/(^|\.)gamma\.app$/)
  await shot(popup, 'gamma-2-gamma-page')
  console.log('Gamma page:', new URL(popup.url()).origin + new URL(popup.url()).pathname, '|', await popup.title().catch(() => ''))
  await popup.close()

  // nothing was connected
  const listed = await call(page, 'integrations.list', {})
  expect(listed.ok, listed.reason || '').toBe(true)
  expect((listed.value.integrations || []).some((row) => /gamma\.app/.test(row.host || row.address || ''))).toBe(false)
})
