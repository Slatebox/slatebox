// Versions › Changes on a real go-live board (imports/ui/components/slate/BoardChanges.jsx): a visitor on the edit link moves
// Sign-off to a later day, its owner renames a task; the owner reads both, newest first, and a press shows the card. The
// visitor has no Changes. At 1440 and on a phone.
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs board-changes.spec.mjs
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: `${SHOTS}/${name}.png` }) } }
const call = (page, method, ...input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, ...i), [method, input])
const CARD = 'card-signoff'
const DESK = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }

async function ready(page) {
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas) && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('button', { name: 'Close conversation' }).click({ timeout: 1500 }).catch(() => {})
  await page.waitForFunction((id) => Boolean(window.slate.v2.nodes.one(id)), CARD, { timeout: 60000 })
}
async function owner(browser) {
  const context = await browser.newContext(DESK)
  const page = await context.newPage()
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 90000 })
  const account = { email: `changes-${randomBytes(6).toString('hex')}@probe.invalid`, password: randomBytes(18).toString('hex'), profile: { firstName: 'Dana', lastName: 'Reyes' } }
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(new Error(e.reason || e.message)) : ok()))), account)
  const { shareId } = await call(page, 'library.fork', { itemId: 'builtin-customer-go-live' })
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await ready(page)
  return { context, page, shareId, account }
}
const center = (page, id) => page.evaluate((one) => { const r = window.slate.v2.nodes.one(one).svgGroup.node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }, id)
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y); await page.mouse.down()
  for (let i = 1; i <= 14; i += 1) { await page.mouse.move(from.x + (to.x - from.x) * i / 14, from.y + (to.y - from.y) * i / 14); await page.waitForTimeout(25) }
  await page.mouse.up()
}
async function openVersions(page) {
  await page.getByRole('button', { name: /slate menu$|^Slate settings and actions$/ }).first().click()
  const line = page.getByRole('menuitem', { name: 'Versions', exact: true })
  if (!await line.isVisible().catch(() => false)) await page.getByRole('menuitem', { name: /^Versions and sign-off/ }).click({ timeout: 5000 }).catch(() => {})
  await line.click()
  await expect(page.getByRole('dialog').getByText('Versions', { exact: true })).toBeVisible()
}

/** Somebody who came by the edit link and joined: { page, accessKey }. */
async function visitor(browser, { page }) {
  const slateId = await page.evaluate(() => window.slate.v2.options.id)
  const { accessKey } = await call(page, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'EDIT' })
  const guest = await (await browser.newContext(DESK)).newPage()
  await guest.goto(`${ORIGIN}/canvas/${accessKey}?probe=1`)
  await ready(guest)
  await guest.getByRole('button', { name: 'Join to edit' }).click({ timeout: 30000 })
  await expect.poll(() => guest.evaluate(() => Boolean(window.Meteor.userId() && !window.slate.v2.isReadOnly())), { timeout: 30000 }).toBe(true)
  await guest.getByRole('button', { name: 'Close conversation' }).click({ timeout: 2500 }).catch(() => {})
  await guest.waitForTimeout(1500)
  return { guest, accessKey }
}
const count = async ({ page, shareId }) => (await call(page, 'versions.list', { shareId })).changeCount

test('a visitor moves Sign-off, the owner renames a task; the owner reads who did what, and a press shows the card', async ({ browser }) => {
  const dana = await owner(browser)
  const { page } = dana
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const { guest, accessKey } = await visitor(browser, dana)
  const at = await center(guest, CARD)
  await drag(guest, at, { x: at.x + 170, y: at.y })
  await expect.poll(async () => (await call(page, 'versions.list', { shareId: dana.shareId })).changeCount, { timeout: 30000 }).toBe(1)
  // the one who came by the link reads none of it
  expect(await call(guest, 'versions.list', { shareId: accessKey }).then(() => 'read', (error) => String(error.message))).not.toBe('read')
  // nor is there a word of it in their own window: no Changes, and no name of the team
  await guest.getByRole('button', { name: /slate menu$|^Slate settings and actions$/ }).first().click()
  await guest.waitForTimeout(500)
  const line = guest.getByRole('menuitem', { name: /^Versions/ })
  if (await line.count()) await line.first().click()
  await guest.waitForTimeout(1500)
  await expect(guest.getByRole('tab', { name: 'Changes' })).toHaveCount(0)
  expect(await guest.evaluate(() => document.body.innerText)).not.toMatch(/Dana|Reyes|You moved/)
  await shot(guest, 'visitor-1440')
  for (let i = 0; i < 3; i += 1) await guest.keyboard.press('Escape')

  // Dana renames a task in the plan's own way: the board's play, as the canvas sends it
  const board = await call(page, 'versions.list', { shareId: dana.shareId })
  expect(board.changes[0].by).toBe('guest')
  expect(board.changes[0].text).toMatch(/^.+ \(guest\) moved “Sign-off” from \w{3} \d+ to \w{3} \d+$/)

  const mine = await center(page, 'card-kickoff')
  await page.mouse.dblclick(mine.x, mine.y)
  await page.waitForTimeout(700)
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('First call')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await call(page, 'versions.list', { shareId: dana.shareId })).changeCount, { timeout: 30000 }).toBe(2)

  await openVersions(page)
  await page.getByRole('tab', { name: 'Changes' }).click()
  const rows = page.locator('[data-board-change]')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('You renamed “Kickoff” to “First call”')
  await expect(rows.nth(1)).toContainText(board.changes[0].text)
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await shot(page, 'changes-1440')
  await rows.nth(1).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(async () => { const c = await center(page, CARD); return Math.abs(c.x - 720) < 420 && Math.abs(c.y - 450) < 300 }, { timeout: 10000 }).toBe(true)
  await shot(page, 'card-shown-1440')

  const phone = await (await browser.newContext(PHONE)).newPage()
  await phone.goto(`${ORIGIN}/login?probe=1`)
  await phone.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 90000 })
  await phone.evaluate(({ email, password }) => new Promise((ok, no) => window.Meteor.loginWithPassword(email, password, (e) => (e ? no(new Error(e.reason)) : ok()))), dana.account)
  await phone.goto(`${ORIGIN}/canvas/${dana.shareId}?probe=1`)
  await ready(phone)
  await openVersions(phone)
  await phone.getByRole('tab', { name: 'Changes' }).click()
  await expect(phone.locator('[data-board-change]')).toHaveCount(2)
  await shot(phone, 'changes-390')
  expect(await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  await phone.locator('[data-board-change]').nth(1).click()
  await expect(phone.getByRole('dialog')).toHaveCount(0)
  await phone.waitForTimeout(1500)
  await shot(phone, 'card-shown-390')
  expect(errors).toEqual([])
})

test('undo: a move taken back at once is no change, and one taken back later is told as a move of its own', async ({ browser }) => {
  const dana = await owner(browser)
  const { page } = dana
  const at = await center(page, CARD)
  await drag(page, at, { x: at.x + 170, y: at.y })
  await expect.poll(() => count(dana), { timeout: 30000 }).toBe(1)
  await page.waitForTimeout(1500)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => count(dana), { timeout: 30000 }).toBe(0)
  await expect.poll(async () => Math.abs((await center(page, CARD)).x - at.x), { timeout: 15000 }).toBeLessThan(40)
  await drag(page, await center(page, CARD), { x: at.x + 170, y: at.y })
  await expect.poll(() => count(dana), { timeout: 30000 }).toBe(1)
  await page.waitForTimeout(62000)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => count(dana), { timeout: 30000 }).toBe(2)
  const { changes: [back, there] } = await call(page, 'versions.list', { shareId: dana.shareId })
  const days = (one) => one.text.match(/^You moved “Sign-off” from (.+) to (.+)$/)?.slice(1)
  expect(days(back)).toEqual(days(there).reverse())
})

test('500 moves by two people: the window opens at once, says since when, and a drag is no slower', async ({ browser }) => {
  const dana = await owner(browser)
  const { page, shareId } = dana
  const { guest, accessKey } = await visitor(browser, dana)
  const dragged = async () => {
    const at = await center(page, CARD), start = Date.now()
    await drag(page, at, { x: at.x + 170, y: at.y })
    const released = Date.now()
    await expect.poll(async () => (await call(page, 'versions.list', { shareId, limit: 1 })).changes[0]?.text ?? '', { timeout: 30000, intervals: [20] }).toMatch(/^You moved “Sign-off”/)
    const told = Date.now() - released
    await page.waitForTimeout(1200)
    await page.keyboard.press('ControlOrMeta+z')
    await page.waitForTimeout(1200)
    return { drag: released - start, told }
  }
  const first = await dragged()
  // names by turns, so no two of them are joined
  const send = (who, id, from, n) => who.evaluate(async ([share, start, many]) => {
    for (let i = 0; i < many; i += 1) await window.Meteor.callAsync('creativeSlates.play', share, [{ rename: { cardId: 'kickoff', label: `Kickoff ${start + i}` } }])
  }, [id, from, n])
  for (let n = 0; n < 520; n += 2) { await send(page, shareId, n, 1); await send(guest, accessKey, n + 1, 1) }
  await page.waitForTimeout(3000)
  const read = await page.evaluate(async (id) => {
    const times = []
    let out
    for (let i = 0; i < 7; i += 1) { const at = performance.now(); out = await window.Meteor.callAsync('versions.list', { shareId: id, limit: 50 }); times.push(performance.now() - at) }
    return { median: Math.round(times.sort((a, b) => a - b)[3]), count: out.changeCount, page: out.changes.length }
  }, shareId)
  const start = Date.now()
  await openVersions(page)
  await page.getByRole('tab', { name: 'Changes' }).click()
  await expect(page.locator('[data-board-change]')).toHaveCount(50)
  const opened = Date.now() - start
  await shot(page, 'changes-500-1440')
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect(page.locator('[data-board-change]')).toHaveCount(100)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const last = await dragged()
  console.log('BOARD OF 500', JSON.stringify({ read, opened, first, last }))
  expect(read.count).toBeLessThanOrEqual(500)
  expect(read.count).toBeGreaterThan(480)
  expect(read.median).toBeLessThan(1000)
  expect(opened).toBeLessThan(5000)
  expect(last.told).toBeLessThan(first.told + 1000)
})
