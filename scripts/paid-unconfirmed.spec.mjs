// Someone who pays before confirming their address, on a deployed app with Stripe in TEST mode: Slatebox Pro works at
// once, and Welcome, Credits and the start page say what the server does. Then a shared Slatebox Business link for a
// visitor: the price first, then the sign-in, also after signing out. Disposable members only, deleted at the end; card
// 4242… Never production. SHOTS_DIR keeps pictures.
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs paid-unconfirmed.spec.mjs
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { chromium, expect, test } from '@playwright/test'
import { deleteTeamOn } from './spec-cleanup.mjs'

const ORIGIN = (process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911').replace(/\/$/, '')
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Real payments elsewhere: a local app or test.slatebox.com only.')
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

const launch = process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {}
let userAgent = null
const shot = (page, name) => (process.env.SHOTS_DIR ? page.screenshot({ path: join(process.env.SHOTS_DIR, `${name}.png`) }) : null)
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }]

test.beforeAll(async () => {
  // the browser's own user agent, marked (a spoofed one breaks the service worker's lazy pages)
  const browser = await chromium.launch(launch)
  try {
    const page = await browser.newPage()
    userAgent = (await page.evaluate(() => navigator.userAgent)).replace('HeadlessChrome', 'Chrome') + ' slatebox-probe/1'
    await page.close()
  } finally {
    await browser.close()
  }
})

const tag = () => randomBytes(4).toString('hex')
const call = (page, method, args) => page.evaluate(async ([m, a]) => {
  try { return await window.Meteor.callAsync(m, ...(a === undefined ? [] : [a])) } catch (e) { return { thrown: true, error: e.error, reason: e.reason || e.message } }
}, [method, args])
const sheet = page => page.locator('.pay-sheet')
const ready = page => page.locator('.pay-sheet[data-pay-stage="ready"]')
const payButton = page => page.locator('.pay-sheet button').filter({ hasText: /^Pay / })

async function freshMember(browser, label, viewport) {
  const context = await browser.newContext({ userAgent, viewport })
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', err => page.errors.push(err.message))
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => Boolean(window.Meteor && window.Accounts), null, { timeout: 90000 })
  // a fresh session: never a login resumed from another test (the session-reuse hazard)
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (/meteor/i.test(key)) localStorage.removeItem(key) })
  const email = `pro2biz-${label}-${tag()}@example.com`
  const password = randomBytes(18).toString('base64url')
  await page.evaluate(({ email: e, password: p }) => new Promise((resolve, reject) => window.Accounts.createUser({ email: e, password: p, profile: { firstName: 'Probe', lastName: 'Pro2Biz' } }, err => (err ? reject(err) : resolve()))), { email, password })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  return { context, page, email, password }
}

// Removes everything the member made: the team (ends Business; the account stays), then the account (ends Pro).
async function cleanup(member) {
  if (!member) return
  const { page } = member
  // signed out by the test: in again, to delete the account
  await page.evaluate(({ email, password }) => (window.Meteor.userId() ? null : new Promise((resolve, reject) => window.Meteor.loginWithPassword(email, password, err => (err ? reject(new Error(err.reason || err.message)) : resolve())))), { email: member.email, password: member.password })
  await page.waitForFunction(() => Boolean(window.Meteor.user()), null, { timeout: 30000 })
  const user = await page.evaluate(() => window.Meteor.user())
  // deleting the team keeps the account (organizations.delete): then the account's own delete
  const team = user?.orgId && user.isOrgOwner ? await deleteTeamOn(page) : null
  expect(team?.thrown ? team : null, 'the team is deleted').toBeNull()
  const gone = await call(page, 'users.delete', {})
  expect(gone?.thrown ? gone : null, 'the account is deleted').toBeNull()
  await member.context.close().catch(() => {})
}

async function fillCard(page, number = '4242424242424242') {
  const frame = page.frameLocator('[data-pay-fields] iframe[title*="Secure payment input"]').first()
  const card = frame.locator('input[name="number"]')
  await card.waitFor({ timeout: 60000 })
  await card.fill(number)
  await frame.locator('input[name="expiry"]').fill('12 / 34')
  await frame.locator('input[name="cvc"]').fill('123')
  const country = frame.locator('select[name="country"]')
  if (await country.count()) await country.selectOption('US')
  const zip = frame.locator('input[name="postalCode"]')
  if (await zip.count()) await zip.fill('10001')
  // the total with Stripe Tax's answer, not "+ tax"
  await page.waitForFunction(() => [...document.querySelectorAll('.pay-sheet button')].some(b => /^Pay \$/.test(b.textContent) && !b.disabled && !/\+ tax/.test(b.textContent)), null, { timeout: 60000 })
}

const noSideways = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

for (const viewport of SIZES) {
  const at = viewport.width
  test(`paid before the address is confirmed: Pro at once, and every page says so (${at})`, async () => {
    const browser = await chromium.launch(launch)
    let member = null
    try {
      member = await freshMember(browser, `u${at}`, viewport)
      const { page } = member
      expect(await page.evaluate(() => window.Meteor.user()?.emails?.[0]?.verified ?? false)).toBe(false)
      const live = await call(page, 'live.status', {})
      await page.goto(`${ORIGIN}/?pay=pro&plan=monthly`)
      await ready(page).waitFor({ timeout: 90000 })
      await fillCard(page)
      await payButton(page).click()
      await page.locator('[data-pay-welcome="ready"]').waitFor({ timeout: 90000 })
      const after = await call(page, 'live.status', {})
      console.log(at, 'live before', live?.code, 'after', after?.code)
      if (after?.code === 'needs-confirmed-email') {
        await expect(page.locator('[data-live-waits]')).toHaveText('Listening starts once your email address is confirmed.')
        await expect(page.locator('.pay-sheet [data-send-confirmation] button')).toBeVisible()
      } else await expect(page.locator('[data-live-waits]')).toHaveCount(0)
      expect(await noSideways(page)).toBe(true)
      await shot(page, `welcome-${at}`)
      await page.locator('[data-pay-welcome-go]').click()
      await expect(sheet(page)).toHaveCount(0, { timeout: 15000 })
      const summary = await call(page, 'meter.summary')
      expect([summary.pro, summary.emailVerified]).toEqual([true, false])
      await page.goto(`${ORIGIN}/profile?tab=credits`)
      await expect(page.locator('[data-credits-confirm]')).toHaveText('Your plan is on. Confirm your email address when you can, so receipts and sign-in links reach you.', { timeout: 60000 })
      await expect(page.locator('main')).not.toContainText('none of it is available')
      expect(await noSideways(page)).toBe(true)
      await page.waitForTimeout(1500)
      await shot(page, `credits-${at}`)
      await page.goto(`${ORIGIN}/new`)
      await page.waitForTimeout(6000)
      await shot(page, `new-${at}`)
      expect(page.errors).toEqual([])
    } finally {
      await cleanup(member)
      await browser.close()
    }
  })

  test(`a visitor at a shared Business link sees the price, then the sign-in; someone who signed out signs in first, with the plan and price in words (${at})`, async () => {
    const browser = await chromium.launch(launch)
    let member = null
    try {
      const context = await browser.newContext({ userAgent, viewport })
      const visitor = await context.newPage()
      const seesPrice = async (page, name) => {
        await page.goto(`${ORIGIN}/team?pay=business&plan=yearly`)
        await expect(sheet(page)).toContainText(/\$[\d.]+ .*per member/i, { timeout: 60000 })
        await expect(sheet(page)).toContainText('First, sign in')
        await expect(payButton(page)).toHaveCount(0)
        expect(await noSideways(page)).toBe(true)
        await page.waitForTimeout(1000)
        await shot(page, name)
      }
      await seesPrice(visitor, `business-visitor-${at}`)
      await context.close()
      member = await freshMember(browser, `b${at}`, viewport)
      await member.page.goto(`${ORIGIN}/team?pay=business&plan=yearly`)
      await expect(member.page.locator('[data-business-team-step], .pay-sheet').first()).toBeVisible({ timeout: 60000 })
      await member.page.waitForTimeout(1500)
      await shot(member.page, `business-member-${at}`)
      // someone who signed out on this device signs in first: the plan they picked and its price are on that page
      await member.page.evaluate(() => new Promise(resolve => window.Meteor.logout(resolve)))
      await member.page.goto(`${ORIGIN}/team?pay=business&plan=yearly`)
      await expect(member.page.locator('main')).toContainText('You picked Slatebox Business, paid yearly.', { timeout: 60000 })
      await expect(member.page.locator('main')).toContainText(/\$[\d.]+ per member a year/)
      expect(await noSideways(member.page)).toBe(true)
      await shot(member.page, `business-signed-out-${at}`)
    } finally {
      await cleanup(member)
      await browser.close()
    }
  })
}
