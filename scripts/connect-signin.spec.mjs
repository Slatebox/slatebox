// Connected sign-ins on a deployed app (owner 2026-12-02: "Connect Google / GitHub / Microsoft" in
// account settings, with "good testing here e2e and otherwise across the board"). Profile › Sign-in:
//   1. the card lists the providers set up here, none connected, and this fresh session may change them
//   2. Connect GitHub on a computer: the window goes to GitHub with test's /_oauth/github return,
//      prompt=select_account and our own state token; closing it changes nothing and never signs in
//   3. a phone goes to GitHub by redirect and comes back to Profile › Sign-in: no sign-in, same account
//   4. the server refuses what a page should never get: a forged finish, account B redeeming A's request,
//      a guest starting one, removing a provider that is not connected
// With the test server's stand-in provider (SLATEBOX_PROBE_IDP=1 on slatebox-test only; never prod) the
// whole round trip runs too, through the same server path a real provider's return takes:
//   5. an old session is asked to confirm it's you: a wrong password is refused, the 6th try in a minute is
//      rate-limited, the right one lets it go on
//   6. connect, see it connected, sign in with it in a fresh browser (the same account), remove it
//   7. the owner's case: an empty account GitHub made by mistake is removed and GitHub is connected here;
//      signing in with GitHub then lands in the real account
//   8. the same when that other account holds a slate: refused, with the "sign in with that account" words
// Disposable .invalid accounts, removed at the end; ?probe=1 marks the traffic; the user agent stays the
// browser's own (SHIP-RUNBOOK: never spoof the whole user agent). Run from roscoe:
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs connect-signin.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Disposable accounts: a local app or test only.')

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

const PROBE = 'probe.signInMethods'
const who = (page) => page.evaluate(() => ({ id: window.Meteor?.userId?.() ?? null, email: window.Meteor?.user?.()?.emails?.[0]?.address ?? null }))
const call = (page, name, ...args) => page.evaluate(async ([n, a]) => {
  try { return { ok: true, value: await window.Meteor.callAsync(n, ...a) } } catch (error) { return { ok: false, error: error?.error ?? null, reason: error?.reason ?? error?.message ?? null } }
}, [name, args])

// DDP methods a page sent, with their first argument (a login with { oauth } would be a sign-in).
function watchMethods(page) {
  const sent = []
  page.on('websocket', (socket) => socket.on('framesent', (frame) => {
    let text = typeof frame.payload === 'string' ? frame.payload : frame.payload.toString('utf8')
    if (text.startsWith('a[')) text = text.slice(1)
    try {
      const parsed = JSON.parse(text)
      for (const item of Array.isArray(parsed) ? parsed : [parsed]) {
        const message = typeof item === 'string' ? JSON.parse(item) : item
        if (message?.msg === 'method') sent.push({ method: message.method, arg: message.params?.[0] ?? null })
      }
    } catch { /* not DDP */ }
  }))
  return sent
}
const oauthLogins = (sent) => sent.filter((entry) => entry.method === 'login' && entry.arg && entry.arg.oauth)

// The providers' own pages are never reached: the window's request is answered here.
async function standInProviders(context) {
  const seen = []
  for (const pattern of ['https://github.com/**', 'https://accounts.google.com/**', 'https://login.microsoftonline.com/**']) {
    await context.route(pattern, (route) => {
      seen.push(route.request().url())
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>stand-in provider</title><p>stand-in provider</p>' })
    })
  }
  return seen
}

const decodeState = (state) => JSON.parse(Buffer.from(state, 'base64').toString('utf8'))

async function newGuest(page) {
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === true, null, { timeout: 60000 })
}

// A disposable member with a password: a guest saves their work on Profile with a .invalid address.
async function newMember(browser, prefix) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await newGuest(page)
  await page.goto(ORIGIN + '/profile')
  const claim = page.getByTestId('guest-account-claim')
  const account = { email: `${prefix}-${randomUUID()}@qa.slatebox.invalid`, password: randomBytes(18).toString('hex') }
  await claim.getByLabel('Email address').fill(account.email)
  await claim.locator('input[type=password]').fill(account.password)
  await claim.getByRole('button', { name: 'Save my Slatebox' }).click()
  await page.waitForFunction((address) => window.Meteor?.user()?.emails?.[0]?.address === address, account.email)
  account.id = (await who(page)).id
  return { ...account, context, page }
}

async function signIn(page, account) {
  await page.goto(ORIGIN + '/login?probe=1')
  await page.locator('#email').fill(account.email, { timeout: 30000 })
  await page.locator('#password').fill(account.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForFunction((address) => window.Meteor?.user()?.isAnonymous === false && window.Meteor.user().emails?.[0]?.address === address, account.email, { timeout: 30000 })
}

async function openSignInTab(page) {
  await page.goto(ORIGIN + '/profile?tab=sign-in')
  const card = page.getByTestId('connected-sign-ins')
  await expect(card).toBeVisible({ timeout: 30000 })
  return card
}

// The stand-in provider's answer for a made-up GitHub account: a .invalid address and a "probe-…" id (the
// server refuses any id a real provider could give).
const fakeGitHub = (prefix) => {
  const email = `${prefix}-${randomUUID()}@qa.slatebox.invalid`
  return { id: `probe-${randomUUID().replace(/-/g, '')}`, username: prefix, name: 'Probe Person', email, emails: [{ email, primary: true, verified: true }] }
}

// Sign in (or make an account) with that GitHub account, in this page, through Meteor's real login.
async function signInWithFakeGitHub(page, data) {
  return page.evaluate(async ([probe, identity]) => {
    const token = crypto.randomUUID().replace(/-/g, '')
    const { secret } = await window.Meteor.callAsync(probe, { op: 'answer', token, service: 'github', data: identity })
    await new Promise((resolve, reject) => window.Package['accounts-base'].Accounts.callLoginMethod({
      methodArguments: [{ oauth: { credentialToken: token, credentialSecret: secret } }],
      userCallback: (error) => (error ? reject(new Error(error.reason || error.message)) : resolve()),
    }))
    return window.Meteor.userId()
  }, [PROBE, data])
}

// Click Connect GitHub on the card; the window goes to the stand-in GitHub. → { popup, token, url }
async function clickConnect(page, card, seen) {
  const [popup] = await Promise.all([page.waitForEvent('popup'), card.getByRole('button', { name: 'Connect GitHub' }).click()])
  await popup.waitForURL(/^https:\/\/github\.com\/login\/oauth\/authorize\?/, { timeout: 30000 })
  const url = new URL(popup.url())
  expect(seen.some((address) => address.startsWith('https://github.com/login/oauth/authorize?'))).toBe(true)
  return { popup, url, token: decodeState(url.searchParams.get('state')).credentialToken }
}

// The stand-in GitHub answers the connection request, and its window closes as the real one does.
async function answerInPopup(page, popup, token, data) {
  await page.evaluate(async ([probe, t, identity]) => {
    const { secret } = await window.Meteor.callAsync(probe, { op: 'answer', token: t, service: 'github', data: identity })
    window.Package.oauth.OAuth._handleCredentialSecret(t, secret)
  }, [PROBE, token, data])
  await popup.close()
}

let member = null
let other = null
let probeIdp = false
let configured = []
const cleanup = []
const needGitHub = () => test.skip(!configured.includes('github'), 'GitHub is not set up on this server.')

test.beforeAll(async ({ browser }) => {
  member = await newMember(browser, 'connect-a')
  other = await newMember(browser, 'connect-b')
  // the stand-in provider answers only where the test server turned it on: a missing method says 404
  const check = await call(member.page, PROBE, { op: 'nothing' })
  probeIdp = !(check.error === 404 || /not found/i.test(check.reason || ''))
  configured = ((await call(member.page, 'signInMethods.list')).value?.providers || []).filter((row) => row.configured).map((row) => row.service)
  console.log('stand-in provider on this server:', probeIdp, '| providers set up:', configured.join(', ') || 'none')
})

test.afterAll(async ({ browser }) => {
  for (const account of [member, other]) {
    if (!account?.id) continue
    const context = await browser.newContext()
    const page = await context.newPage()
    await signIn(page, account)
    expect((await call(page, 'users.delete')).value).toBe(true)
    await context.close()
  }
  for (const page of cleanup) {
    const result = await call(page, 'users.delete').catch(() => null)
    console.log('removed stand-in account:', result?.ok && result.value === true)
  }
})

test('Profile › Sign-in lists the providers set up here, none connected, and this fresh session may change them', async () => {
  test.skip(!configured.length, 'No sign-in provider is set up on this server (the card shows nothing: no dead controls).')
  const card = await openSignInTab(member.page)
  const listed = await call(member.page, 'signInMethods.list')
  expect(listed.ok).toBe(true)
  expect(listed.value).toMatchObject({ password: true, passkeys: 0, sso: false, ssoOnly: false, recent: true })
  expect(listed.value.providers.length).toBeGreaterThan(0)
  for (const row of listed.value.providers) {
    expect(row).toMatchObject({ connected: false, configured: true, email: '', removable: false })
    await expect(card.getByTestId(`connected-${row.service}`)).toContainText('Not connected')
    await expect(card.getByRole('button', { name: `Connect ${row.name}` })).toBeEnabled()
  }
  // never a provider id or token in what the page gets
  expect(JSON.stringify(listed.value)).not.toMatch(/token|secret/i)
})

test('Connect GitHub on a computer: GitHub is asked to pick an account and return to test; closing the window changes nothing', async () => {
  const page = member.page
  const seen = await standInProviders(member.context)
  const sent = watchMethods(page)
  needGitHub()
  const card = await openSignInTab(page)
  const before = await who(page)
  const { popup, url, token } = await clickConnect(page, card, seen)
  expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/_oauth/github`)
  expect(url.searchParams.get('prompt')).toBe('select_account')
  expect(url.searchParams.get('scope')).toBe('user:email')
  expect(url.searchParams.get('client_id')).toMatch(/^[A-Za-z0-9._-]{8,}$/)
  expect(decodeState(url.searchParams.get('state')).loginStyle).toBe('popup')
  expect(token).toMatch(/^[A-Za-z0-9_-]{20,}$/)
  await popup.close()
  await expect(page.getByText('The GitHub window closed before you finished. Nothing changed.')).toBeVisible({ timeout: 15000 })
  expect(await who(page)).toEqual(before)
  expect(oauthLogins(sent)).toEqual([])
  expect(sent.map((entry) => entry.method)).toContain('signInMethods.start')
  // that request's token is no key to anything without the provider's answer
  expect(await call(page, 'signInMethods.finish', { token, secret: 'forged' })).toMatchObject({ ok: false, error: 'expired' })
  expect((await call(page, 'signInMethods.list')).value.providers.find((row) => row.service === 'github').connected).toBe(false)
})

test('a phone goes to GitHub and back to Profile › Sign-in: no sign-in, the same account, no new one', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const seen = await standInProviders(context)
  needGitHub()
  const page = await context.newPage()
  await signIn(page, member)
  const sent = watchMethods(page)
  const card = await openSignInTab(page)
  await card.getByRole('button', { name: 'Connect GitHub' }).click()
  await page.waitForURL(/^https:\/\/github\.com\/login\/oauth\/authorize\?/, { timeout: 30000 })
  const url = new URL(page.url())
  const state = decodeState(url.searchParams.get('state'))
  expect(state.loginStyle).toBe('redirect')
  expect(state.redirectUrl).toBe(`${ORIGIN}/profile?tab=sign-in`)
  expect(seen.length).toBeGreaterThan(0)
  // back without an answer (the person turned GitHub down)
  await page.goto(ORIGIN + '/profile?tab=sign-in')
  await expect(page.getByText('The GitHub window closed before you finished. Nothing changed.')).toBeVisible({ timeout: 30000 })
  expect((await who(page)).id).toBe(member.id)
  expect(oauthLogins(sent)).toEqual([])
  expect(await page.evaluate(() => sessionStorage.getItem('slatebox.connectSignIn'))).toBeNull()
  await context.close()
})

test('the server refuses a forged finish, another account\'s request, a guest, and removing what is not connected', async ({ browser }) => {
  needGitHub()
  const a = member.page
  const started = await call(a, 'signInMethods.start', { service: 'github', style: 'popup' })
  expect(started.ok).toBe(true)
  // account B redeems A's request: refused (bound to A and A's session)
  const b = other.page
  expect(await call(b, 'signInMethods.finish', { token: started.value.token, secret: 'anything' })).toMatchObject({ ok: false, error: 'expired' })
  expect(await call(b, 'signInMethods.merge', { token: started.value.token })).toMatchObject({ ok: false, error: 'expired' })
  // a token nobody made
  expect(await call(a, 'signInMethods.finish', { token: 'x'.repeat(43), secret: 'y' })).toMatchObject({ ok: false, error: 'expired' })
  // malformed input never reaches the rules
  expect(await call(a, 'signInMethods.start', { service: 'facebook' })).toMatchObject({ ok: false, error: 400 })
  // nothing to remove
  expect(await call(a, 'signInMethods.disconnect', { service: 'github' })).toMatchObject({ ok: false, error: 'not-connected' })
  // a guest
  const context = await browser.newContext()
  const page = await context.newPage()
  await newGuest(page)
  expect(await call(page, 'signInMethods.start', { service: 'github', style: 'popup' })).toMatchObject({ ok: false, error: 'guest' })
  expect(await call(page, 'signInMethods.list')).toMatchObject({ ok: false, error: 'guest' })
  expect((await call(page, 'users.delete')).ok).toBe(true)
  await context.close()
})

test('an old session confirms it\'s you first: a wrong password refused, the 6th try in a minute rate-limited, the right one goes on', async () => {
  test.skip(!probeIdp || !configured.includes('github'), 'Needs GitHub set up and the test server\'s stand-in provider (SLATEBOX_PROBE_IDP=1).')
  const page = member.page
  expect((await call(page, PROBE, { op: 'age' })).ok).toBe(true)
  const card = await openSignInTab(page)
  expect((await call(page, 'signInMethods.list')).value.recent).toBe(false)
  expect(await call(page, 'signInMethods.start', { service: 'github', style: 'popup' })).toMatchObject({ ok: false, error: 'confirm-first' })
  await card.getByRole('button', { name: 'Connect GitHub' }).click()
  const dialog = page.getByTestId('confirm-it-is-you')
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Password').fill('not-the-password')
  await dialog.getByRole('button', { name: 'Confirm with password' }).click()
  await expect(dialog.getByText('That password is not right.')).toBeVisible()
  await dialog.getByLabel('Password').fill(member.password)
  await dialog.getByRole('button', { name: 'Confirm with password' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Thanks. You can change your sign-in methods for the next 15 minutes.')).toBeVisible()
  expect((await call(page, 'signInMethods.list')).value.recent).toBe(true)
  // calls 3 to 6 within the minute: the 6th is refused by the rate limit
  const results = []
  for (let i = 0; i < 4; i += 1) results.push(await call(page, 'signInMethods.confirm', { password: 'wrong-again' }))
  expect(results.slice(0, 3).every((r) => r.error === 'wrong-password')).toBe(true)
  expect(results[3].error).toBe('too-many-requests')
})

test('connect GitHub, see it connected, sign in with it in a fresh browser (this account), then remove it', async ({ browser }) => {
  test.skip(!probeIdp || !configured.includes('github'), 'Needs GitHub set up and the test server\'s stand-in provider (SLATEBOX_PROBE_IDP=1).')
  const page = member.page
  const seen = await standInProviders(member.context)
  const sent = watchMethods(page)
  const card = await openSignInTab(page)
  const data = fakeGitHub('connect-gh')
  const { popup, token } = await clickConnect(page, card, seen)
  await answerInPopup(page, popup, token, data)
  await expect(page.getByText('GitHub is connected. You can sign in with it from now on.')).toBeVisible({ timeout: 15000 })
  await expect(card.getByTestId('connected-github')).toContainText(/c•••@qa\.slatebox\.invalid · Connected /)
  expect((await who(page)).id).toBe(member.id)
  expect(oauthLogins(sent)).toEqual([])
  // the provider's address never replaces the account's own
  expect((await who(page)).email).toBe(member.email)
  // a replay of the same request is refused
  expect(await call(page, 'signInMethods.finish', { token, secret: 'anything' })).toMatchObject({ ok: false, error: 'expired' })

  const context = await browser.newContext()
  const fresh = await context.newPage()
  await fresh.goto(ORIGIN + '/login?probe=1')
  await fresh.waitForFunction(() => Boolean(window.Meteor && window.Package?.['accounts-base']))
  expect(await signInWithFakeGitHub(fresh, data)).toBe(member.id)
  await context.close()

  await card.getByRole('button', { name: 'Remove GitHub' }).click()
  await page.getByRole('button', { name: 'Remove GitHub' }).last().click()
  await expect(page.getByText('GitHub is removed. You can no longer sign in with it.')).toBeVisible({ timeout: 15000 })
  await expect(card.getByTestId('connected-github')).toContainText('Not connected')
})

test('the owner\'s case: an empty account GitHub made by mistake is removed, and GitHub connects to the real account', async ({ browser }) => {
  test.skip(!probeIdp || !configured.includes('github'), 'Needs GitHub set up and the test server\'s stand-in provider (SLATEBOX_PROBE_IDP=1).')
  const data = fakeGitHub('connect-mistake')
  // the mistake: signing in with GitHub (no matching address) made a separate, empty account
  const context = await browser.newContext()
  const mistake = await context.newPage()
  await mistake.goto(ORIGIN + '/login?probe=1')
  await mistake.waitForFunction(() => Boolean(window.Meteor && window.Package?.['accounts-base']))
  const emptyId = await signInWithFakeGitHub(mistake, data)
  expect(emptyId).not.toBe(member.id)
  // its session keeps a sign-in token here (what "signed out" below waits to see gone)
  expect(await mistake.evaluate(() => Boolean(window.localStorage.getItem('Meteor.loginToken')))).toBe(true)

  const page = member.page
  const seen = await standInProviders(member.context)
  const card = await openSignInTab(page)
  const { popup, token } = await clickConnect(page, card, seen)
  await answerInPopup(page, popup, token, data)
  await expect(page.getByText('Remove the empty account?')).toBeVisible({ timeout: 15000 })
  await expect(page.getByText(/This GitHub account made a separate Slatebox account on .+, and nothing is in it/)).toBeVisible()
  await page.getByRole('button', { name: 'Remove it and connect GitHub' }).click()
  await expect(page.getByText('The empty account is removed, and GitHub is connected here. You can sign in with it from now on.')).toBeVisible({ timeout: 15000 })
  await expect(card.getByTestId('connected-github')).toContainText('Connected')
  // the empty account is gone: its own session ended with it. A member's page leaves for the sign-in page as its
  // session ends (signOut.js afterLogout), so the wait runs in whichever page is there: waitForFunction starts again
  // in the new page, where a poll of page.evaluate stopped on 'Execution context was destroyed' (4 of 70 suite runs).
  // Signed out = Meteor loaded, not signing in, no account and no sign-in token kept (a page still resuming the old
  // session would have one).
  await mistake.waitForFunction(() => Boolean(window.Meteor?.loggingIn) && !window.Meteor.loggingIn() && window.Meteor.userId() === null
    && !window.localStorage.getItem('Meteor.loginToken'), null, { timeout: 30000 })
  await context.close()
  // signing in with GitHub now lands in the real account
  const again = await browser.newContext()
  const fresh = await again.newPage()
  await fresh.goto(ORIGIN + '/login?probe=1')
  await fresh.waitForFunction(() => Boolean(window.Meteor && window.Package?.['accounts-base']))
  expect(await signInWithFakeGitHub(fresh, data)).toBe(member.id)
  await again.close()
  expect((await call(page, 'signInMethods.disconnect', { service: 'github' })).ok).toBe(true)
})

test('when the other account holds a slate, nothing is removed: sign in with that account instead', async ({ browser }) => {
  test.skip(!probeIdp || !configured.includes('github'), 'Needs GitHub set up and the test server\'s stand-in provider (SLATEBOX_PROBE_IDP=1).')
  const data = fakeGitHub('connect-busy')
  const context = await browser.newContext()
  const busy = await context.newPage()
  await busy.goto(ORIGIN + '/login?probe=1')
  await busy.waitForFunction(() => Boolean(window.Meteor && window.Package?.['accounts-base']))
  const busyId = await signInWithFakeGitHub(busy, data)
  cleanup.push(busy)
  // a slate in it
  await busy.goto(ORIGIN + '/new?empty=1')
  await busy.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  const key = new URL(busy.url()).pathname.split('/').pop()
  await expect.poll(async () => (await call(busy, 'slates.open', { shareId: key })).value?.slateBase?.userId ?? null, { timeout: 30000 }).toBe(busyId)

  const page = member.page
  const seen = await standInProviders(member.context)
  const card = await openSignInTab(page)
  const { popup, token } = await clickConnect(page, card, seen)
  await answerInPopup(page, popup, token, data)
  await expect(page.getByText(/This GitHub account already signs in to another Slatebox account \(c•••@qa\.slatebox\.invalid\)\. Sign out and continue with GitHub to use that account, or remove GitHub from it there first\./)).toBeVisible({ timeout: 15000 })
  await expect(card.getByTestId('connected-github')).toContainText('Not connected')
  expect((await who(busy)).id).toBe(busyId)
  // a GitHub-only account: removing GitHub is allowed only while another way in stays (an emailed link)
  const listed = (await call(busy, 'signInMethods.list')).value
  const row = listed.providers.find((entry) => entry.service === 'github')
  expect(row.connected).toBe(true)
  expect(row.removable).toBe(listed.emailLink || listed.passkeys > 0)
  expect(listed.password).toBe(false)
})
