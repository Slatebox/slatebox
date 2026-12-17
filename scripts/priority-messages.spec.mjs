// Priority messages in a real browser (PROD v2.59.0: none ever opened its dialog; MessageListener read them through an
// async tracker). Against a running app with its database, each person in a fresh context (no cookies, no storage):
//   1. a server administrator sends a member a priority message (messages.sendPriority); a member who is not an
//      administrator is refused (403);
//   2. the member, signed in on another page, sees its dialog: its title and words, balanced (the same padding left and
//      right, the X on the title's line, the title, words and OK on one left edge);
//   3. OK closes it and marks it read (in the database);
//   4. after a reload it does not open again.
//
//   SLATEBOX_ORIGIN=http://localhost:3977 SLATEBOX_MONGO=mongodb://127.0.0.1:3978/meteor \
//     npx playwright test -c scripts/playwright.config.mjs priority-messages.spec.mjs
// SLATEBOX_MONGO (a local database only) makes the administrator. SLATEBOX_SHOTS names a folder for screenshots;
// SLATEBOX_CHROMIUM a Chromium executable. Accounts are on .invalid addresses, deleted after the test.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const MONGO = process.env.SLATEBOX_MONGO || ''
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.skip(!MONGO, 'needs SLATEBOX_MONGO: the administrator is made in the local database')
test.use({ viewport: { width: 1280, height: 860 }, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(240000)

const mongo = (script) => execFileSync('mongosh', ['--quiet', MONGO, '--eval', script], { encoding: 'utf8' }).trim()
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)
const RUN = randomBytes(3).toString('hex')

/** A fresh person: a new context, a new account on a .invalid address, signed in. */
async function person(browser, first) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(ORIGIN + '/login')
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 120000 })
  const email = `priority-${first.toLowerCase()}-${RUN}@priority.invalid`
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(e) : ok()))),
    { email, password: randomBytes(16).toString('hex'), profile: { firstName: first, lastName: 'Priority' } })
  const id = await page.evaluate(() => window.Meteor.userId())
  expect(id).toBeTruthy()
  return { context, page, errors, id, email }
}

const dialog = (page) => page.getByTestId('priority-message')

test('an administrator sends a priority message: the member sees its dialog once, balanced, read when closed, not after a reload', async ({ browser }) => {
  const admin = await person(browser, 'Ada')
  mongo(`db.permissions.updateOne({ _id: 'uber-${admin.id}' }, { $set: { userId: '${admin.id}', claimId: 'uberMensch' } }, { upsert: true }); print('ok')`)
  const member = await person(browser, 'Max')
  await member.page.goto(ORIGIN + '/')
  await member.page.waitForFunction(() => window.Meteor?.userId(), null, { timeout: 60000 })
  // nothing to show yet
  await member.page.waitForTimeout(1500)
  await expect(dialog(member.page)).toHaveCount(0)

  // a member who is not an administrator may not send one
  const refused = await member.page.evaluate((to) => window.Meteor.callAsync('messages.sendPriority', { to, title: 'No', text: 'No' }).then(() => null, (e) => String(e.error)), admin.email)
  expect(refused).toBe('403')

  const title = `Maintenance tonight ${RUN}`
  const text = 'Slatebox restarts at 10 pm for a few minutes. Your slates are saved.'
  const sent = await admin.page.evaluate(([to, t, w]) => window.Meteor.callAsync('messages.sendPriority', { to, title: t, text: w }), [member.email, title, text])
  expect(sent.messageId).toBeTruthy()

  // the member's open page shows it, live
  await expect(dialog(member.page)).toBeVisible({ timeout: 30000 })
  const card = member.page.locator('[data-sb-card="priority-message"]')
  await expect(card.getByRole('heading', { name: title })).toBeVisible()
  await expect(card).toContainText(text)
  await expect(dialog(member.page)).toHaveCount(1)
  await shot(member.page, 'priority-message-1280')

  // balanced: padding left = right and top = bottom; the X on the title's line; title, words and OK on one left edge
  const box = await card.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    const px = (v) => parseFloat(v)
    const head = el.querySelector('[data-sb-card-head]').getBoundingClientRect()
    const titleBox = el.querySelector('h2').getBoundingClientRect()
    const close = el.querySelector('[data-sb-card-close]').getBoundingClientRect()
    const glyph = el.querySelector('[data-sb-card-close] svg').getBoundingClientRect()
    const words = el.querySelector('p').getBoundingClientRect()
    const ok = el.querySelector('[data-sb-card-actions] button').getBoundingClientRect()
    return {
      pad: [px(cs.paddingLeft), px(cs.paddingRight), px(cs.paddingTop), px(cs.paddingBottom)],
      left: [titleBox.left - r.left, words.left - r.left, ok.left - r.left],
      glyphRight: r.right - glyph.right,
      closeCenter: close.top + close.height / 2,
      titleLineCenter: titleBox.top + Math.min(titleBox.height, 28) / 2,
      closeInHead: close.top >= head.top - 8 && close.bottom <= head.bottom + 8,
      bottomGap: r.bottom - ok.bottom,
    }
  })
  expect(box.pad[0]).toBe(box.pad[1])
  expect(box.pad[2]).toBe(box.pad[3])
  for (const left of box.left) expect(Math.abs(left - box.pad[0])).toBeLessThanOrEqual(1)
  expect(Math.abs(box.glyphRight - box.pad[1])).toBeLessThanOrEqual(2)
  expect(Math.abs(box.closeCenter - box.titleLineCenter)).toBeLessThanOrEqual(2)
  expect(box.closeInHead).toBe(true)
  expect(Math.abs(box.bottomGap - box.pad[3])).toBeLessThanOrEqual(1)

  // OK: closed, and read in the database
  await card.getByRole('button', { name: 'OK' }).click()
  await expect(dialog(member.page)).toHaveCount(0)
  await expect.poll(() => mongo(`print(db.messages.findOne({ _id: '${sent.messageId}' })?.read)`), { timeout: 15000 }).toBe('true')

  // after a reload it does not open again
  await member.page.reload()
  await member.page.waitForFunction(() => window.Meteor?.userId(), null, { timeout: 60000 })
  await member.page.waitForTimeout(5000)
  await expect(dialog(member.page)).toHaveCount(0)
  expect(member.errors, member.errors.join('\n')).toEqual([])
  expect(admin.errors, admin.errors.join('\n')).toEqual([])
})
