// A guest who signs in becomes the member, every way in (owner report 2026-12-02: in a Chrome that had a
// guest from /new, /login went back to the guest before the saved password could sign in). The sign-in
// page took the guest, whose flag had not arrived, for a member and sent it to My slates
// (imports/api/common/account-kind.mjs). A guest who signs in brings the slates they made as the guest
// (imports/api/common/guest-handover.mjs). Each transition here starts from a fresh browser:
//   1. guest -> /login (a whole page load) -> sign in            -> the member, with the guest's slate
//   2. guest -> Account menu -> Sign in -> Sign in anyway -> sign in -> the member
//   3. guest -> Account menu -> Save your work                     -> the same account, now a member
//   4. guest -> /signup                                            -> the same account, now a member
//   5. member -> Sign out                                          -> the sign-in page, no guest made
//   6. a stale guest token (its guest gone) + the service worker   -> /login -> sign in -> the member
// Against a deployed app (disposable .invalid accounts and guests, removed at the end; ?probe=1 marks the
// traffic; the user agent stays the browser's own, see SHIP-RUNBOOK "never spoof the whole user agent").
// A guest handed over to the member has no session left to delete it with: the run prints each one
// ("handed-over guest: <id>", an empty account marked handedOverTo) for removal on the server.
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test guest-sign-in.spec.mjs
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

const TOKEN = 'Meteor.loginToken'
const who = page => page.evaluate(() => {
  const user = window.Meteor?.user?.()
  return { id: window.Meteor?.userId?.() ?? null, anonymous: user?.isAnonymous, email: user?.emails?.[0]?.address ?? null }
})
const token = page => page.evaluate(key => localStorage.getItem(key), TOKEN)
const remove = page => page.evaluate(() => window.Meteor.callAsync('users.delete')).catch(() => null)

// DDP methods a page sent, by name (a guest made after the sign-in would show here).
function watchMethods(page) {
  const sent = []
  page.on('websocket', socket => socket.on('framesent', frame => {
    let text = typeof frame.payload === 'string' ? frame.payload : frame.payload.toString('utf8')
    if (text.startsWith('a[')) text = text.slice(1)
    try {
      const parsed = JSON.parse(text)
      for (const item of Array.isArray(parsed) ? parsed : [parsed]) {
        const message = typeof item === 'string' ? JSON.parse(item) : item
        if (message?.msg === 'method') sent.push(message.method)
      }
    } catch { /* not DDP */ }
  }))
  return sent
}

const slateOwner = (page, key) => page.evaluate(async k => (await window.Meteor.callAsync('slates.open', { shareId: k }))?.slateBase?.userId ?? null, key)
const shareKey = page => new URL(page.url()).pathname.split('/').pop()

async function saveYourWork(page, emailPrefix) {
  const claim = page.getByTestId('guest-account-claim')
  const email = `${emailPrefix}-${randomUUID()}@qa.slatebox.invalid`
  await claim.getByLabel('Email address').fill(email)
  await claim.locator('input[type=password]').fill(randomBytes(18).toString('hex'))
  // Saved, the form closes by itself and a toast says how to come back (afterGuestSave). "Verify your email" never covers
  // the page, not for a moment: watched from before the press.
  await page.evaluate(() => {
    const look = () => { if ([...document.querySelectorAll('h1, h2, h3')].some(h => h.textContent.trim() === 'Verify your email')) window.__verifyShown = true }
    window.__verifyShown = false
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true })
  })
  // "Save my Slatebox" when saving work, "Create account" on /signup: the same form.
  await claim.getByRole('button', { name: /^(Save my Slatebox|Create account)$/ }).click()
  await page.waitForFunction(address => window.Meteor?.user()?.emails?.[0]?.address === address, email)
  await expect(page.getByText(/You can sign in with your email and password\.|to confirm your email\.|delivery failed/i)).toBeVisible({ timeout: 30000 })
  await expect(claim).toBeHidden()
  expect(await page.evaluate(() => window.__verifyShown)).toBe(false)
}

async function newGuest(page) {
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === true, null, { timeout: 60000 })
  return (await who(page)).id
}

async function signIn(page, email, password) {
  // The form stays: a guest is never sent on before signing in.
  await page.waitForTimeout(2500)
  expect(new URL(page.url()).pathname).toBe('/login')
  await page.locator('#email').fill(email, { timeout: 15000 })
  await page.locator('#password').fill(password, { timeout: 15000 })
  expect(new URL(page.url()).pathname).toBe('/login')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForFunction(address => window.Meteor?.user()?.isAnonymous === false && window.Meteor.user().emails?.[0]?.address === address, email, { timeout: 30000 })
}

// The member stays the member: a while later, and after a whole new page load.
async function staysMember(page, memberId, sent) {
  const from = sent.length
  await page.waitForTimeout(7000)
  expect(await who(page)).toMatchObject({ id: memberId, anonymous: false })
  await page.reload()
  await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === false, null, { timeout: 30000 })
  expect((await who(page)).id).toBe(memberId)
  // The header names the member, never Guest. A new account lands on /new (the start page, which has no app header,
  // activation-1213), so the header is read on My slates, the place the menu always is.
  if (!(await page.getByRole('button', { name: /^Account, / }).count())) {
    await page.goto(ORIGIN + '/')
    await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === false, null, { timeout: 30000 })
  }
  await expect(page.getByRole('button', { name: /^Account, / }).first()).toBeVisible({ timeout: 20000 })
  await expect(page.getByRole('button', { name: /^Account, / }).first()).not.toHaveAttribute('aria-label', 'Account, Guest')
  expect((await who(page)).id).toBe(memberId)
  expect(sent.slice(from)).not.toContain('users.createAnonymous')
}

let member = null

test.beforeAll(async ({ browser }) => {
  // A disposable member: a guest saves their work on Profile with a .invalid address.
  const context = await browser.newContext()
  const page = await context.newPage()
  await newGuest(page)
  await page.goto(ORIGIN + '/profile')
  const claim = page.getByTestId('guest-account-claim')
  member = { email: `guest-sign-in-${randomUUID()}@qa.slatebox.invalid`, password: randomBytes(18).toString('hex') }
  await claim.getByLabel('Email address').fill(member.email)
  await claim.locator('input[type=password]').fill(member.password)
  await claim.getByRole('button', { name: 'Save my Slatebox' }).click()
  await page.waitForFunction(address => window.Meteor?.user()?.emails?.[0]?.address === address, member.email)
  member.id = (await who(page)).id
  await context.close()
})

test.afterAll(async ({ browser }) => {
  // The member (the guests handed over to it are printed above; the others removed themselves).
  if (!member?.id) return
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(ORIGIN + '/login?probe=1')
  await page.locator('#email').fill(member.email)
  await page.locator('#password').fill(member.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === false, null, { timeout: 30000 })
  expect(await remove(page)).toBe(true)
  await context.close()
})

test('a guest who opens /login signs in there and is the member, with the guest\'s slate', async ({ page }) => {
  const sent = watchMethods(page)
  const guestId = await newGuest(page)
  const slate = shareKey(page)
  // The new slate's first save lands a moment after the canvas opens.
  await expect.poll(() => slateOwner(page, slate), { timeout: 20000 }).toBe(guestId)
  const guestToken = await token(page)
  await page.goto(ORIGIN + '/login')
  await signIn(page, member.email, member.password)
  expect((await who(page)).id).not.toBe(guestId)
  expect(await token(page)).not.toBe(guestToken)
  // The slate made as the guest is the member's now, and the page says so.
  await expect(page.getByText('The slate you made as a guest is now in your account.')).toBeVisible({ timeout: 15000 })
  await expect.poll(() => slateOwner(page, slate), { timeout: 15000 }).toBe(member.id)
  console.log('handed-over guest:', guestId)
  await staysMember(page, member.id, sent)
})

test('a guest who signs in from the account menu is the member', async ({ page }) => {
  const sent = watchMethods(page)
  const guestId = await newGuest(page)
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('button', { name: /^Account, / }).first().click()
  await page.getByRole('menuitem', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Sign in anyway' }).click()
  await page.waitForURL(/\/login$/)
  await signIn(page, member.email, member.password)
  console.log('handed-over guest:', guestId)
  await staysMember(page, member.id, sent)
})

test('a guest who saves their work from the account menu is the same account, now a member', async ({ page }) => {
  const sent = watchMethods(page)
  const guestId = await newGuest(page)
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('button', { name: /^Account, / }).first().click()
  await page.getByRole('menuitem', { name: 'Save your work: create an account' }).click()
  await saveYourWork(page, 'guest-save')
  await staysMember(page, guestId, sent)
  expect(await remove(page)).toBe(true)
})

test('a guest who opens /signup becomes that account, now a member', async ({ page }) => {
  const sent = watchMethods(page)
  const guestId = await newGuest(page)
  await page.goto(ORIGIN + '/signup')
  await saveYourWork(page, 'guest-signup')
  await staysMember(page, guestId, sent)
  expect(await remove(page)).toBe(true)
})

// The save's answer, kept from the page: `late` ms, or for ever (null). The account itself arrives as usual, as it does
// while a slow mail server holds the answer.
async function holdSave(page, late) {
  const read = (frame) => { try { return JSON.parse(String(frame).replace(/^a/, '')).map(each => JSON.parse(each)) } catch { return [] } }
  await page.routeWebSocket(/\/websocket$/, (socket) => {
    const server = socket.connectToServer()
    const saves = new Set()
    socket.onMessage((frame) => {
      for (const message of read(frame)) if (message.msg === 'method' && message.method === 'users.identify') saves.add(message.id)
      server.send(frame)
    })
    server.onMessage((frame) => {
      if (!read(frame).some(message => message.msg === 'result' && saves.has(message.id))) return socket.send(frame)
      if (late !== null) setTimeout(() => socket.send(frame), late)
      return undefined
    })
  })
}

for (const [name, late] of [['three seconds late', 3000], ['never comes', null]]) {
  test(`the save's answer is ${name}: the form stays as it is, then closes, and the work is said to be saved`, async ({ page }) => {
    await holdSave(page, late)
    const guestId = await newGuest(page)
    await page.getByRole('button', { name: 'Got it' }).click({ timeout: 3000 }).catch(() => {})
    await page.getByRole('button', { name: /^Account, / }).first().click()
    await page.getByRole('menuitem', { name: 'Save your work: create an account' }).click()
    await saveYourWork(page, 'guest-slow')
    expect(await who(page)).toMatchObject({ id: guestId, anonymous: false })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    expect(await remove(page)).toBe(true)
  })
}

test('a member who signs out lands on the sign-in page with no guest made', async ({ page }) => {
  const sent = watchMethods(page)
  await page.goto(ORIGIN + '/login?probe=1')
  await signIn(page, member.email, member.password)
  const from = sent.length
  await page.getByRole('button', { name: /^Account, / }).first().click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await page.waitForURL(/\/login$/, { timeout: 30000 })
  await page.waitForTimeout(4000)
  expect((await who(page)).id).toBeNull()
  expect(await token(page)).toBeNull()
  expect(sent.slice(from)).not.toContain('users.createAnonymous')
  await expect(page.locator('#email')).toBeVisible()
})

test('a stale guest token with the service worker installed: /login signs in the member', async ({ page }) => {
  const sent = watchMethods(page)
  await newGuest(page)
  // The service worker (PWA) is installed and controls the page.
  await page.evaluate(() => navigator.serviceWorker?.ready)
  await page.reload()
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker?.controller))).toBe(true)
  await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === true, null, { timeout: 30000 })
  // The guest is gone, its token still kept by this browser.
  const stale = await token(page)
  expect(await remove(page)).toBe(true)
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [TOKEN, stale])
  await page.goto(ORIGIN + '/login')
  await signIn(page, member.email, member.password)
  expect(await token(page)).not.toBe(stale)
  await staysMember(page, member.id, sent)
})
