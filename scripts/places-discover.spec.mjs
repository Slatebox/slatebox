// Agent places, slice 2 (U6) on a deployed app: the Present menu's Connect rows for a person with nothing
// connected (scratchpad/agent-slots/SPEC.md section 7):
//   1. a Connect row shows ("Connect Gamma"), at most the place's count
//   2. Hide takes it out of the person's menus on the server (gone after a reload, hidden counted), with Undo
//      right away and "Show 1 hidden" later
//   3. Connect opens Integrations in a new tab, on that agent's page, with a way back (resume=<token>); the
//      token is the person's alone, used once; the slate's address with the entry to open is dropped once read
// The probe never signs in to any agent's own page. A disposable .invalid account, removed at the end;
// ?probe=1 marks the traffic; the user agent stays the browser's own. Run from roscoe:
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs places-discover.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome). SLATEBOX_SHOTS: a folder for screenshots.
import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'https://test.slatebox.com'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const host = new URL(ORIGIN).hostname
// Gamma's card is offered on Slatebox Cloud's addresses only; disposable accounts belong on test, never prod.
test.skip(host !== 'test.slatebox.com', 'Connect rows are checked on test.slatebox.com only (disposable accounts).')

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.setTimeout(240000)

const ROW = 'gamma.gamma-deck'
const call = (page, name, ...args) => page.evaluate(async ([n, a]) => {
  try { return { ok: true, value: await window.Meteor.callAsync(n, ...a) } } catch (error) { return { ok: false, error: error?.error ?? null, reason: error?.reason ?? error?.message ?? null } }
}, [name, args])
const shot = async (page, name) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {})
}

// A new slate is created on the server by the page's first save, a moment after its address shows: wait for it
// (places.list answers "not found" for a slate that does not exist yet).
const saved = (page, shareId) => expect.poll(async () => {
  const got = await call(page, 'slates.open', { shareId })
  return Boolean(got.ok && got.value?.slateBase)
}, { timeout: 60000 }).toBe(true)

let member = null

// A disposable member with a password (a guest saves their work on Profile with a .invalid address), on a new slate.
async function newMember(browser) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === true, null, { timeout: 60000 })
  const shareId = new URL(page.url()).pathname.split('/').pop()
  await saved(page, shareId)
  await page.goto(ORIGIN + '/profile?probe=1')
  const claim = page.getByTestId('guest-account-claim')
  const account = { email: `places-probe-${randomUUID()}@qa.slatebox.invalid`, password: randomBytes(18).toString('hex') }
  await claim.getByLabel('Email address').fill(account.email)
  await claim.locator('input[type=password]').fill(account.password)
  await claim.getByRole('button', { name: 'Save my Slatebox' }).click()
  await page.waitForFunction((address) => window.Meteor?.user()?.emails?.[0]?.address === address, account.email)
  return { ...account, context, page, shareId }
}

const list = async (page, shareId) => {
  const answer = await call(page, 'places.list', { shareId, place: 'present.menu', discover: true })
  expect(answer.ok, answer.reason || '').toBe(true)
  return answer.value
}
const presentMenu = async (page) => {
  await page.getByRole('button', { name: 'Presentation options' }).click()
  return page.getByRole('menu')
}

test.afterAll(async () => {
  if (!member) return
  // nothing hidden is left behind either (the account's rows go with it)
  const removed = await call(member.page, 'users.delete').catch(() => null)
  console.log('removed the probe account:', removed?.ok && removed.value === true)
  await member.context.close().catch(() => {})
})

test('Connect rows: shown, hidden on the server with Undo and Show hidden, and Connect goes to Integrations with a way back used once', async ({ browser }) => {
  member = await newMember(browser)
  const { page, context, shareId } = member
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await page.waitForFunction(() => document.querySelectorAll('svg').length > 0, null, { timeout: 90000 })
  await saved(page, shareId)

  // 1. a Connect row, at most two
  const first = await list(page, shareId)
  const connect = first.entries.filter((e) => e.state === 'connect')
  expect(connect.map((e) => e.entryId)).toContain(ROW)
  expect(connect.length).toBeLessThanOrEqual(2)
  expect(first.hidden).toBe(0)
  let menu = await presentMenu(page)
  await expect(menu.getByRole('menuitem', { name: /Connect Gamma/ })).toBeVisible({ timeout: 30000 })
  await shot(page, 'places-1-connect-row')

  // 2. Hide: gone at once, Undo brings it back
  await menu.getByRole('button', { name: 'Hide Connect Gamma' }).click()
  // the message's own Undo (the canvas toolbar has an Undo button too)
  const undo = page.locator('[role="alert"], [role="status"]').filter({ hasText: 'is hidden from your menus.' }).getByRole('button', { name: 'Undo' })
  await expect(undo).toBeVisible({ timeout: 15000 })
  await expect.poll(async () => (await list(page, shareId)).hidden, { timeout: 15000 }).toBe(1)
  expect((await list(page, shareId)).entries.some((e) => e.entryId === ROW)).toBe(false)
  await undo.click()
  await expect.poll(async () => (await list(page, shareId)).hidden, { timeout: 15000 }).toBe(0)

  // hidden on the server: after a reload it is still hidden, and the menu offers "Show 1 hidden"
  await page.keyboard.press('Escape').catch(() => {})
  menu = await presentMenu(page)
  await menu.getByRole('button', { name: 'Hide Connect Gamma' }).click()
  await page.reload()
  await page.waitForFunction(() => document.querySelectorAll('svg').length > 0, null, { timeout: 90000 })
  expect((await list(page, shareId)).hidden).toBe(1)
  menu = await presentMenu(page)
  await expect(menu.getByRole('menuitem', { name: /Connect Gamma/ })).toHaveCount(0)
  const showHidden = menu.getByRole('menuitem', { name: 'Show 1 hidden' })
  await expect(showHidden).toBeVisible({ timeout: 30000 })
  await shot(page, 'places-2-show-hidden')
  await showHidden.click()
  await expect.poll(async () => (await list(page, shareId)).hidden, { timeout: 15000 }).toBe(0)

  // 3. Connect: a new tab on Integrations, that agent's page, with the way back
  menu = await presentMenu(page)
  const [tab] = await Promise.all([context.waitForEvent('page'), menu.getByRole('menuitem', { name: /Connect Gamma/ }).click()])
  await tab.waitForURL(/\/integrations\?/, { timeout: 60000 })
  const asked = new URL(tab.url())
  expect(asked.searchParams.get('open')).toBe('gamma')
  const token = asked.searchParams.get('resume')
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
  await shot(tab, 'places-3-integrations')
  // the probe never signs in to Gamma: the way back is taken by hand, once, by its own person
  const back = await call(page, 'places.resumeTake', { token })
  expect(back.ok, back.reason || '').toBe(true)
  // a write action's answer carries the registry's mode beside its own fields (registry.mjs)
  const { mode, ...way } = back.value
  expect(mode).toBe('save')
  expect(way).toEqual({ shareId, entryId: ROW, place: 'present.menu' })
  const again = await call(page, 'places.resumeTake', { token })
  expect(again.ok).toBe(false)
  expect(again.reason).toMatch(/expired/)
  // the slate's address with the entry to open: still not connected, so no card; the address drops it
  await tab.goto(`${ORIGIN}/canvas/${shareId}?place-entry=${ROW}&place=present.menu&probe=1`)
  await tab.waitForFunction(() => !new URLSearchParams(window.location.search).has('place-entry'), null, { timeout: 60000 })
  await expect(tab.getByRole('dialog', { name: 'Make a Gamma version' })).toHaveCount(0)
  await tab.close()

  // nothing was connected
  const listed = await call(page, 'integrations.list', {})
  expect(listed.ok, listed.reason || '').toBe(true)
  expect((listed.value.integrations || []).some((row) => /gamma\.app/.test(row.host || row.address || ''))).toBe(false)
})
