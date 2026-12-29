// Nested slates (2026-12-02): a note that links to another slate opens it in place, the trail bar goes back.
// One guest builds three slates, top (L1) › middle (L2) › bottom (L3), with linked notes and parents, and a
// second guest's slate that the first may not open (once, before the tests). Then three tests, each in a fresh
// page of that guest, so a failure in one never hides the others:
//  1. L1 → L2 by the badge, L2 → L3 by Cmd/Ctrl+Enter on the selected note (plain Enter types in it: the guest
//     edits), arriving leaves the keyboard with the canvas (plain Enter edits an ordinary note), Alt+↑ back to
//     L2 from the canvas and to L1 from the trail's Back button (before 2026-12-03 arriving parked the focus
//     in the trail, where neither the trail's keys nor the engine's acted), the browser's Back; a cold open of
//     L3 shows the whole trail; the other guest's slate shows "Deleted, or not shared with you".
//  2. Cmd/Ctrl-click on a badge opens a new tab and this one stays.
//  3. On a phone (390px, touch: a slate opens in view mode there) the trail collapses and a tapped linked note
//     (not a "… ›" drill line, which opens on one tap) opens a sheet with Open (44px tall), which dives; then,
//     at desktop size with reduced motion, going in still works.
// Every step waits for the slate it lands on by the trail's data-trail-for (never just "some notes drawn": the
// slate left is still drawn for a moment), and no page errors anywhere.
//
// Against a deployed app (fresh guests, marked as probes; the user agent stays the browser's own):
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test nested-slates.spec.mjs
// It prints each guest's id ("guest: <id>") so the disposable guests can be removed afterwards.
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.setTimeout(420000)

const shareIdOf = (url) => new URL(url).pathname.split('/').pop()
const trail = (page) => page.getByRole('navigation', { name: 'Slate trail' })

async function newSlate(page) {
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => Boolean(window.Meteor?.userId()), null, { timeout: 60000 })
  return shareIdOf(page.url())
}

// Seeds a note through the page's own engine on that slate (slates.applyOperations is an API/exec action, not a
// Meteor method a page can call), then waits until the server holds it. The engine keeps the id it is given; if it
// ever chose its own, ids[] maps the spec's name to it.
const ids = {}
async function addLinkedNote(page, shareId, { id, text, x, y, link }) {
  if (!page.url().endsWith(`/canvas/${shareId}`)) await page.goto(`${ORIGIN}/canvas/${shareId}`)
  await page.waitForFunction(() => Boolean(window.slate?.v2?.addNode) && Boolean(window.Meteor?.userId()), null, { timeout: 90000 })
  const before = await page.evaluate((key) => window.Meteor.callAsync('slates.open', { shareId: key }).then((v) => v?.slateBase?.nodes?.length ?? 0), shareId)
  ids[id] = await page.evaluate((o) => window.slate.v2.addNode({ id: o.id, text: o.text, x: o.x, y: o.y, width: 220, height: 120,
    ...(o.link ? { link: { show: true, type: 'url', data: o.link } } : {}) }).options.id, { id, text, x, y, link })
  await expect.poll(() => page.evaluate((key) => window.Meteor.callAsync('slates.open', { shareId: key }).then((v) => v?.slateBase?.nodes?.length ?? 0), shareId), { timeout: 30000 }).toBeGreaterThan(before)
}

async function openCanvas(page, shareId) {
  await page.goto(`${ORIGIN}/canvas/${shareId}`)
  await page.waitForFunction(() => document.querySelectorAll('svg [data-node-id]').length > 0, null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 2000 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 2000 }).catch(() => {})
}

const note = (page, id) => page.locator(`svg [data-node-id="${ids[id] || id}"]`)

// A real press on the pile where it shows: its cards lie under the note, so only their right and lower edges can be
// pressed (the middle of the pile is the note itself, and half way down the edge is the dot a line starts from).
async function pressPile(badge, options = {}) {
  const { width, height } = await badge.boundingBox()
  await badge.click({ ...options, timeout: 15000, position: { x: width - 3, y: height * 0.8 } })
}

// Where a note is drawn once the opening zoom is over: the same place for half a second. While it still grows, "30 to the
// right, 20 down" of its corner is its "… ›" line, which opens the slate.
async function stillBox(locator) {
  let last = null
  let since = 0
  await expect.poll(async () => {
    const box = JSON.stringify(await locator.boundingBox())
    if (box !== last) { last = box; since = Date.now() }
    return box !== 'null' && Date.now() - since
  }, { timeout: 15000, intervals: [50] }).toBeGreaterThanOrEqual(500)
  return JSON.parse(last)
}
const selected = (page) => page.evaluate(() => window.slate.v2.getSelectedNodes().map((n) => n.options.id))

const slates = {}
let guestState = null
const at = (s) => `${ORIGIN}/canvas/${s}`
// Landed on a slate: its trail names it and one of its own notes is drawn (the slate left is still drawn
// for a moment after the address changes, and its trail with it).
async function landed(page, shareId, noteId) {
  await page.waitForURL(at(shareId), { timeout: 30000 })
  await expect(page.locator(`nav[data-trail-for="${shareId}"]`)).toBeVisible({ timeout: 90000 })
  if (noteId) await expect(note(page, noteId)).toBeVisible({ timeout: 30000 })
}
async function guestPage(browser, options = {}) {
  const context = await browser.newContext({ storageState: guestState, ...options })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  context.on('page', (p) => p.on('pageerror', (error) => errors.push(error.message)))
  // the guest's own slate first (a page of this origin), then the session's trail cleared
  await page.goto(at(slates.l1))
  await page.waitForFunction(() => Boolean(window.Meteor?.userId()), null, { timeout: 60000 })
  await page.evaluate(() => sessionStorage.clear())
  return { context, page, errors }
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(420000)
  // the other guest's slate first (a slate the first guest may not open)
  const other = await browser.newContext()
  const otherPage = await other.newPage()
  slates.secret = await newSlate(otherPage)
  console.log('guest:', await otherPage.evaluate(() => window.Meteor.userId()))
  await addLinkedNote(otherPage, slates.secret, { id: 'secret-note', text: 'Secret plans', x: 0, y: 0, link: 'https://example.com' })
  await other.close()

  const context = await browser.newContext()
  const page = await context.newPage()
  const l3 = slates.l3 = await newSlate(page)
  console.log('guest:', await page.evaluate(() => window.Meteor.userId()))
  const l2 = slates.l2 = await newSlate(page)
  const l1 = slates.l1 = await newSlate(page)
  await addLinkedNote(page, l1, { id: 'n-l1-child', text: 'Shop\n2 containers ›', x: 100, y: 100, link: at(l2) })
  await addLinkedNote(page, l1, { id: 'n-l1-secret', text: 'Partner system ›', x: 500, y: 100, link: at(slates.secret) })
  await addLinkedNote(page, l2, { id: 'n-l2-child', text: 'App server\n4 components ›', x: 100, y: 100, link: at(l3) })
  await addLinkedNote(page, l2, { id: 'n-l2-up', text: 'Up: System context: Shop ›', x: -400, y: 0, link: at(l1) })
  await addLinkedNote(page, l2, { id: 'n-l2-plain', text: 'Checkout notes', x: 100, y: 400, link: at(l3) })
  await addLinkedNote(page, l3, { id: 'n-l3-note', text: 'Checkout', x: 100, y: 100 })
  for (const [child, parent] of [[l2, l1], [l3, l2]]) {
    await page.evaluate((a) => window.Meteor.callAsync('trail.setParent', a), { shareId: child, parent })
  }
  // a parent that would make a loop is refused
  const loop = await page.evaluate((a) => window.Meteor.callAsync('trail.setParent', a).then(() => 'set', (e) => e.error), { shareId: l1, parent: l3 })
  expect(loop).toBe('invalid-argument')
  guestState = await context.storageState()
  await context.close()
})

test('linked slates open in place, the trail goes back, and what you may not open is never named', async ({ browser }) => {
  const { l1, l2, l3 } = slates
  const { context, page, errors } = await guestPage(browser)
  // A fresh trail: the session's stack cleared (guestPage)
  await openCanvas(page, l1)
  await expect(trail(page)).toBeVisible({ timeout: 20000 })

  // the other guest's slate: listed, never named
  await trail(page).getByRole('button', { name: /Linked slates \(2\)/ }).click()
  await expect(page.getByRole('menuitem', { name: 'Deleted, or not shared with you' })).toBeVisible()
  await expect(page.getByText('Secret plans')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // L1 → L2 by the badge (a pile of cards, named for the slate)
  const badge = note(page, 'n-l1-child').locator('.node-link-badge')
  await expect(badge).toHaveAttribute('role', 'link')
  await expect(badge).toHaveAttribute('aria-label', /^Open slate/)
  await expect(badge).toHaveAttribute('data-link-stack', /^[123]$/)
  expect(await badge.locator('.node-link-stack-card').count()).toBeGreaterThan(0)
  await pressPile(badge)
  await landed(page, l2, 'n-l2-child')
  await expect(trail(page).locator('[aria-current="page"]')).toBeVisible()
  await expect(trail(page).getByRole('button', { name: /^Back to / })).toBeVisible()
  // the "Up:" row is a parent, not a slate inside this one (the two notes inside open the same slate)
  await expect(trail(page).getByRole('button', { name: 'Linked slates (1) ▾' })).toBeVisible()

  // L2 → L3: select the note by its name (only that note; its "… ›" line would open it on the click).
  // The guest edits here, so plain Enter types in the note and stays; Cmd/Ctrl+Enter opens the slate.
  const box = await stillBox(note(page, 'n-l2-child'))
  await page.mouse.click(box.x + 30, box.y + 20)
  await page.waitForTimeout(400)
  expect(await selected(page)).toEqual([ids['n-l2-child'] || 'n-l2-child'])
  expect(page.url()).toBe(at(l2))
  await page.keyboard.press('Enter')
  await page.waitForTimeout(600)
  expect(page.url()).toBe(at(l2))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await page.mouse.click(box.x + 30, box.y + 20)
  await page.waitForTimeout(400)
  await page.keyboard.press('ControlOrMeta+Enter')
  await landed(page, l3, 'n-l3-note')
  await expect(trail(page).locator('li')).toHaveCount(3, { timeout: 20000 })

  // an ordinary note (no slate link): plain Enter still edits it, nothing opens
  const plain = await stillBox(note(page, 'n-l3-note'))
  await page.mouse.click(plain.x + 30, plain.y + 20)
  await expect.poll(() => page.evaluate((nid) => window.slate.v2.getSelectedNodes().map((n) => n.options.id).includes(nid), ids['n-l3-note'] || 'n-l3-note'), { timeout: 10000 }).toBe(true)
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.isContentEditable && document.activeElement.classList.contains('sb-inline-editor'))), { timeout: 10000 }).toBe(true)
  expect(page.url()).toBe(at(l3))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)

  // Alt+↑ twice: back to L1. Arriving never leaves the focus in the trail (the 2026-12-02 failure: there
  // neither the trail's keys nor the engine's acted); the first from the canvas, the second from the trail's
  // Back button (Alt+↑ acts from the trail too).
  const focusInTrail = () => page.evaluate(() => Boolean(document.activeElement?.closest?.('[data-slate-trail]')))
  expect(await focusInTrail()).toBe(false)
  await page.keyboard.press('Alt+ArrowUp')
  await landed(page, l2, 'n-l2-child')
  await expect.poll(focusInTrail, { timeout: 10000 }).toBe(false)
  await trail(page).getByRole('button', { name: /^Back to / }).focus()
  await page.keyboard.press('Alt+ArrowUp')
  await landed(page, l1, 'n-l1-child')
  await expect.poll(focusInTrail, { timeout: 10000 }).toBe(false)
  // the browser's Back: one step, as people expect
  await page.goBack()
  await landed(page, l2, 'n-l2-child')

  // a cold open of L3 (a new tab, no session trail) shows the whole trail from the parents
  const cold = await context.newPage()
  await cold.evaluate(() => sessionStorage.clear()).catch(() => {})
  await openCanvas(cold, l3)
  await expect(trail(cold).locator('li')).toHaveCount(3, { timeout: 30000 })

  expect(errors).toEqual([])
  await context.close()
})

test('Cmd/Ctrl-click on a slate badge opens it in a new tab and this tab stays', async ({ browser }) => {
  const { l1, l2 } = slates
  const { context, page, errors } = await guestPage(browser)
  await openCanvas(page, l1)
  await expect(page.locator(`nav[data-trail-for="${l1}"]`)).toBeVisible({ timeout: 30000 })
  const badge = note(page, 'n-l1-child').locator('.node-link-badge')
  await expect(badge).toBeVisible({ timeout: 30000 })
  const [tab] = await Promise.all([
    context.waitForEvent('page', { timeout: 30000 }),
    pressPile(badge, { modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] }),
  ])
  await tab.waitForURL(at(l2), { timeout: 30000 })
  await expect(tab.locator(`nav[data-trail-for="${l2}"]`)).toBeVisible({ timeout: 90000 })
  // this tab never moved
  await page.waitForTimeout(1000)
  expect(page.url()).toBe(at(l1))
  await expect(page.locator(`nav[data-trail-for="${l1}"]`)).toBeVisible()
  await tab.close()
  expect(errors).toEqual([])
  await context.close()
})

test('on a phone a tapped linked note opens a sheet whose Open dives; reduced motion still goes in', async ({ browser }) => {
  const { l1, l2, l3 } = slates
  const { context, page, errors } = await guestPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  // the trail collapses
  await openCanvas(page, l2)
  await expect(trail(page).getByRole('button', { name: 'Slate trail and linked slates' })).toBeVisible({ timeout: 30000 })
  const tapNote = async () => {
    const box = await stillBox(note(page, 'n-l2-plain'))
    await page.touchscreen.tap(box.x + 20, box.y + 20)
  }
  const open = page.getByRole('button', { name: 'Open', exact: true })
  // someone's own slate opens editing on a phone (since 2026-12-03): there a tap selects the note, and stays
  await tapNote()
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeVisible({ timeout: 10000 })
  await expect(open).toHaveCount(0)
  expect(page.url()).toBe(at(l2))
  // Done: the slate is viewed, and a tap offers the linked one
  await page.locator('[data-phone-mode="edit"]').tap({ timeout: 10000 })
  await expect(page.locator('[data-phone-mode="view"]')).toBeVisible({ timeout: 10000 })
  await tapNote()
  await expect(open).toBeVisible({ timeout: 10000 })
  expect((await open.boundingBox()).height).toBeGreaterThanOrEqual(44)
  await expect(page.url()).toBe(at(l2))
  await open.click()
  await landed(page, l3, 'n-l3-note')
  expect(errors).toEqual([])
  await context.close()

  // reduced motion (a desktop page): going in still works (a crossfade)
  const desk = await guestPage(browser, { reducedMotion: 'reduce' })
  await openCanvas(desk.page, l1)
  await pressPile(note(desk.page, 'n-l1-child').locator('.node-link-badge'))
  await landed(desk.page, l2, 'n-l2-child')
  expect(desk.errors).toEqual([])
  await desk.context.close()
})
