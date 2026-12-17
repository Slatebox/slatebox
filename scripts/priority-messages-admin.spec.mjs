// Admin › Messages in a real browser. Against a running app with its database, each person in a fresh context (no
// cookies, no storage):
//   1. a member who is not an administrator gets no admin page at /admin/messages, and messages.priority.send and
//      messages.priority.sent refuse them (403);
//   2. a server administrator writes a priority message on /admin/messages; its preview is balanced exactly as the
//      dialog is (the same padding left and right, the X on the title's line, title, words and OK on one left edge);
//   3. Review and send shows who gets it (one person) and sends nothing; Send sends it;
//   4. the member, signed in on another page, sees its dialog once; OK marks it read; after a reload it does not
//      open again;
//   5. the administrator's sent list reads "1 of 1 person read" for it.
//
//   SLATEBOX_ORIGIN=http://localhost:3977 SLATEBOX_MONGO=mongodb://127.0.0.1:3978/meteor \
//     npx playwright test -c scripts/playwright.config.mjs priority-messages-admin.spec.mjs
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
test.use({ viewport: { width: 1280, height: 900 }, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(300000)

const mongo = (script) => execFileSync('mongosh', ['--quiet', MONGO, '--eval', script], { encoding: 'utf8' }).trim()
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true }) : null)
const RUN = randomBytes(3).toString('hex')

/** A fresh person: a new context, a new account on a .invalid address, signed in. */
async function person(browser, first) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(ORIGIN + '/login')
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 120000 })
  const email = `priority-admin-${first.toLowerCase()}-${RUN}@priority.invalid`
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(e) : ok()))),
    { email, password: randomBytes(16).toString('hex'), profile: { firstName: first, lastName: 'Priority' } })
  const id = await page.evaluate(() => window.Meteor.userId())
  expect(id).toBeTruthy()
  return { context, page, errors, id, email }
}

/** The card's balance, measured: the same rule for the dialog and its preview. */
const balanceOf = (card) => card.evaluate((el) => {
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
    width: r.width,
  }
})
function expectBalanced(box) {
  expect(box.pad[0]).toBe(24)
  expect(box.pad[0]).toBe(box.pad[1])
  expect(box.pad[2]).toBe(box.pad[3])
  for (const left of box.left) expect(Math.abs(left - box.pad[0])).toBeLessThanOrEqual(1)
  expect(Math.abs(box.glyphRight - box.pad[1])).toBeLessThanOrEqual(2)
  expect(Math.abs(box.closeCenter - box.titleLineCenter)).toBeLessThanOrEqual(2)
  expect(box.closeInHead).toBe(true)
  expect(Math.abs(box.bottomGap - box.pad[3])).toBeLessThanOrEqual(1)
}

test('Admin › Messages: an administrator sends a member a priority message; the member sees it once; the sent list counts the read', async ({ browser }) => {
  const admin = await person(browser, 'Ada')
  mongo(`db.permissions.updateOne({ _id: 'uber-${admin.id}' }, { $set: { userId: '${admin.id}', claimId: 'uberMensch' } }, { upsert: true }); print('ok')`)
  const member = await person(browser, 'Max')

  // 1. not an administrator: no admin page, and the methods refuse
  await member.page.goto(ORIGIN + '/admin/messages')
  await member.page.waitForFunction(() => window.Meteor?.userId(), null, { timeout: 60000 })
  await member.page.waitForTimeout(3000)
  await expect(member.page.getByTestId('admin-messages')).toHaveCount(0)
  const refused = await member.page.evaluate(() => Promise.all([
    window.Meteor.callAsync('messages.priority.send', { audience: { kind: 'everyone' }, title: 'No', text: 'No', confirm: true }).then(() => null, (e) => String(e.error)),
    window.Meteor.callAsync('messages.priority.sent').then(() => null, (e) => String(e.error)),
  ]))
  expect(refused).toEqual(['403', '403'])
  await member.page.goto(ORIGIN + '/')
  await member.page.waitForFunction(() => window.Meteor?.userId(), null, { timeout: 60000 })

  // 2. the administrator writes it; the preview is the members' card, balanced
  const { page } = admin
  await page.goto(ORIGIN + '/admin/messages')
  await expect(page.getByTestId('admin-messages')).toBeVisible({ timeout: 60000 })
  const title = `Maintenance tonight ${RUN}`
  const text = 'Slatebox restarts at 10 pm for a few minutes. Your slates are saved.'
  await page.locator('[data-priority-title]').fill(title)
  await page.locator('[data-priority-text]').fill(text)
  await page.locator('[data-priority-kind="person"]').check()
  await page.locator('[data-priority-to]').fill(member.id)
  const preview = page.locator('[data-sb-card="priority-message-preview"]')
  await expect(preview.getByRole('heading', { name: title })).toBeVisible()
  await expect(preview).toContainText(text)
  const previewBox = await balanceOf(preview)
  expectBalanced(previewBox)
  await shot(page, 'admin-messages-1280')

  // an outside link is refused before anything is sent
  await page.locator('[data-priority-url]').fill('https://example.com')
  await page.locator('[data-priority-review]').click()
  await expect(page.locator('[data-priority-problem]')).toContainText('page of this app')
  await page.locator('[data-priority-url]').fill('')

  // 3. the confirm step names who gets it and sends nothing; Send sends
  await page.locator('[data-priority-review]').click()
  await expect(page.locator('[data-priority-confirm]')).toContainText(`Send to ${member.id}: 1 person?`)
  expect(mongo(`print(db.messages.countDocuments({ userId: '${member.id}', title: '${title}' }))`)).toBe('0')
  await page.locator('[data-priority-send]').click()
  await expect(page.locator('[data-priority-done]')).toContainText('Sent to 1 person')
  const audit = JSON.parse(mongo(`print(JSON.stringify(db.audit.findOne({ type: 'priority-message', userId: '${admin.id}', title: '${title}' })))`))
  expect(audit).toMatchObject({ to: member.id, recipients: 1, audience: { kind: 'person', id: member.id } })
  const row = page.locator(`[data-priority-sent-row="${audit.sendId}"]`)
  await expect(row).toContainText(title)
  await expect(row.locator('[data-priority-read]')).toHaveAttribute('data-priority-read', '0/1')

  // 4. the member's open page shows it, live, once; OK marks it read; not after a reload
  const dialog = member.page.getByTestId('priority-message')
  await expect(dialog).toBeVisible({ timeout: 30000 })
  const card = member.page.locator('[data-sb-card="priority-message"]')
  await expect(card.getByRole('heading', { name: title })).toBeVisible()
  await expect(card).toContainText(text)
  await expect(dialog).toHaveCount(1)
  // the preview is the dialog: the same balance, the same width at this size
  const dialogBox = await balanceOf(card)
  expectBalanced(dialogBox)
  expect(Math.abs(dialogBox.width - previewBox.width)).toBeLessThanOrEqual(1)
  await shot(member.page, 'admin-messages-member-1280')
  await card.getByRole('button', { name: 'OK' }).click()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => mongo(`print(db.messages.findOne({ sendId: '${audit.sendId}' })?.read)`), { timeout: 15000 }).toBe('true')
  await member.page.reload()
  await member.page.waitForFunction(() => window.Meteor?.userId(), null, { timeout: 60000 })
  await member.page.waitForTimeout(5000)
  await expect(dialog).toHaveCount(0)

  // 5. the sent list counts the read
  await page.reload()
  await expect(page.getByTestId('admin-messages')).toBeVisible({ timeout: 60000 })
  await expect(page.locator(`[data-priority-sent-row="${audit.sendId}"] [data-priority-read]`)).toHaveAttribute('data-priority-read', '1/1')
  await expect(page.locator(`[data-priority-sent-row="${audit.sendId}"]`)).toContainText('1 of 1 person read')
  expect(member.errors, member.errors.join('\n')).toEqual([])
  expect(admin.errors, admin.errors.join('\n')).toEqual([])
})
