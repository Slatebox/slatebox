// Nested slates (2026-12-02): a note that links to another slate opens it in place, the trail bar goes back.
// One guest builds three slates, top (L1) › middle (L2) › bottom (L3), with linked notes and parents, and a
// second guest's slate that the first may not open. Then, in a fresh page: L1 → L2 by the badge, L2 → L3 by
// Cmd/Ctrl+Enter on the selected note (plain Enter types in it: the guest edits), Alt+↑ twice back to L1,
// the browser's Back; a cold open of L3 shows the whole trail; Cmd/Ctrl-click opens a new tab; the other
// guest's slate shows "Not shared with you"; at phone width the trail collapses and a tapped linked note
// (not a "… ›" drill line, which opens on one tap) opens a sheet with Open; reduced motion; no page errors.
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
  const before = await page.evaluate((key) => window.Meteor.callAsync('slates.get', { shareId: key }).then((v) => v?.slateBase?.nodes?.length ?? 0), shareId)
  ids[id] = await page.evaluate((o) => window.slate.v2.addNode({ id: o.id, text: o.text, x: o.x, y: o.y, width: 220, height: 120,
    ...(o.link ? { link: { show: true, type: 'url', data: o.link } } : {}) }).options.id, { id, text, x, y, link })
  await expect.poll(() => page.evaluate((key) => window.Meteor.callAsync('slates.get', { shareId: key }).then((v) => v?.slateBase?.nodes?.length ?? 0), shareId), { timeout: 30000 }).toBeGreaterThan(before)
}

async function openCanvas(page, shareId) {
  await page.goto(`${ORIGIN}/canvas/${shareId}`)
  await page.waitForFunction(() => document.querySelectorAll('svg [data-node-id]').length > 0, null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 2000 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 2000 }).catch(() => {})
}

const note = (page, id) => page.locator(`svg [data-node-id="${ids[id] || id}"]`)

test('linked slates open in place, the trail goes back, and what you may not open is never named', async ({ browser }) => {
  // the other guest's slate first (a slate the first guest may not open)
  const other = await browser.newContext()
  const otherPage = await other.newPage()
  const secret = await newSlate(otherPage)
  console.log('guest:', await otherPage.evaluate(() => window.Meteor.userId()))
  await addLinkedNote(otherPage, secret, { id: 'secret-note', text: 'Secret plans', x: 0, y: 0, link: 'https://example.com' })
  await other.close()

  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const l3 = await newSlate(page)
  console.log('guest:', await page.evaluate(() => window.Meteor.userId()))
  const l2 = await newSlate(page)
  const l1 = await newSlate(page)
  const at = (s) => `${ORIGIN}/canvas/${s}`
  await addLinkedNote(page, l1, { id: 'n-l1-child', text: 'Shop\n2 containers ›', x: 100, y: 100, link: at(l2) })
  await addLinkedNote(page, l1, { id: 'n-l1-secret', text: 'Partner system ›', x: 500, y: 100, link: at(secret) })
  await addLinkedNote(page, l2, { id: 'n-l2-child', text: 'App server\n4 components ›', x: 100, y: 100, link: at(l3) })
  await addLinkedNote(page, l2, { id: 'n-l2-up', text: 'Up: System context: Shop ›', x: -400, y: 0, link: at(l1) })
  await addLinkedNote(page, l2, { id: 'n-l2-plain', text: 'Checkout notes', x: 100, y: 400, link: at(l3) })
  await addLinkedNote(page, l3, { id: 'n-l3-note', text: 'Checkout', x: 100, y: 100 })
  for (const [child, parent] of [[l2, l1], [l3, l2]]) {
    await page.evaluate((a) => window.Meteor.callAsync('slates.setParent', a), { shareId: child, parent })
  }
  // a parent that would make a loop is refused
  const loop = await page.evaluate((a) => window.Meteor.callAsync('slates.setParent', a).then(() => 'set', (e) => e.error), { shareId: l1, parent: l3 })
  expect(loop).toBe('invalid-argument')

  // A fresh trail: the session's stack cleared
  await page.evaluate(() => sessionStorage.clear())
  await openCanvas(page, l1)
  await expect(trail(page)).toBeVisible({ timeout: 20000 })

  // the other guest's slate: listed, never named
  await trail(page).getByRole('button', { name: /Linked slates \(2\)/ }).click()
  await expect(page.getByRole('menuitem', { name: 'Not shared with you' })).toBeVisible()
  await expect(page.getByText('Secret plans')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // L1 → L2 by the badge (a stack glyph, named for the slate)
  const badge = note(page, 'n-l1-child').locator('.node-link-badge')
  await expect(badge).toHaveAttribute('role', 'link')
  await expect(badge).toHaveAttribute('aria-label', /^Open slate/)
  await expect(badge.locator('text')).toHaveText('⧉')
  await badge.click()
  await page.waitForURL(at(l2), { timeout: 30000 })
  await page.waitForFunction(() => document.querySelectorAll('svg [data-node-id]').length > 0, null, { timeout: 90000 })
  await expect(trail(page).locator('[aria-current="page"]')).toBeVisible()
  await expect(trail(page).getByRole('button', { name: /^Back to / })).toBeVisible()
  // the "Up:" row is a parent, not a slate inside this one (the two notes inside open the same slate)
  await expect(trail(page).getByRole('button', { name: 'Linked slates (1) ▾' })).toBeVisible()

  // L2 → L3: select the note by its name (only that note; its "… ›" line would open it on the click).
  // The guest edits here, so plain Enter types in the note and stays; Cmd/Ctrl+Enter opens the slate.
  const box = await note(page, 'n-l2-child').boundingBox()
  await page.mouse.click(box.x + 30, box.y + 20)
  await page.waitForTimeout(400)
  expect(page.url()).toBe(at(l2))
  await page.keyboard.press('Enter')
  await page.waitForTimeout(600)
  expect(page.url()).toBe(at(l2))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await page.mouse.click(box.x + 30, box.y + 20)
  await page.waitForTimeout(400)
  await page.keyboard.press('ControlOrMeta+Enter')
  await page.waitForURL(at(l3), { timeout: 30000 })
  await expect(trail(page).locator('li')).toHaveCount(3, { timeout: 20000 })

  // Alt+↑ twice: back to L1, the note you came through lights once
  await page.waitForFunction(() => document.querySelectorAll('svg [data-node-id]').length > 0, null, { timeout: 90000 })
  // an ordinary note (no slate link): plain Enter still edits it, nothing opens
  const plain = await note(page, 'n-l3-note').boundingBox()
  await page.mouse.click(plain.x + 30, plain.y + 20)
  await expect.poll(() => page.evaluate((nid) => window.slate.v2.getSelectedNodes().map((n) => n.options.id).includes(nid), ids['n-l3-note'] || 'n-l3-note'), { timeout: 10000 }).toBe(true)
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.isContentEditable && document.activeElement.classList.contains('sb-inline-editor'))), { timeout: 10000 }).toBe(true)
  expect(page.url()).toBe(at(l3))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await page.keyboard.press('Alt+ArrowUp')
  await page.waitForURL(at(l2), { timeout: 30000 })
  await page.waitForFunction(() => document.querySelectorAll('svg [data-node-id]').length > 0, null, { timeout: 90000 })
  await page.keyboard.press('Alt+ArrowUp')
  await page.waitForURL(at(l1), { timeout: 30000 })
  // the browser's Back: one step, as people expect
  await page.goBack()
  await page.waitForURL(at(l2), { timeout: 30000 })

  // a cold open of L3 (a new tab, no session trail) shows the whole trail from the parents
  const cold = await context.newPage()
  cold.on('pageerror', (error) => errors.push(error.message))
  await cold.evaluate(() => sessionStorage.clear()).catch(() => {})
  await openCanvas(cold, l3)
  await expect(trail(cold).locator('li')).toHaveCount(3, { timeout: 30000 })

  // Cmd/Ctrl-click on a badge opens a new tab, this one stays
  await openCanvas(cold, l1)
  const [tab] = await Promise.all([context.waitForEvent('page'), note(cold, 'n-l1-child').locator('.node-link-badge').click({ modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'] })])
  await tab.waitForURL(at(l2), { timeout: 30000 })
  expect(cold.url()).toBe(at(l1))
  await tab.close()

  // phone width: the trail collapses; a tapped linked note opens a sheet, Open dives
  await cold.setViewportSize({ width: 390, height: 844 })
  await openCanvas(cold, l2)
  await expect(trail(cold).getByRole('button', { name: 'Slate trail and linked slates' })).toBeVisible({ timeout: 20000 })
  const phoneBox = await note(cold, 'n-l2-plain').boundingBox()
  await cold.mouse.click(phoneBox.x + 20, phoneBox.y + 20)
  const open = cold.getByRole('button', { name: 'Open', exact: true })
  await expect(open).toBeVisible({ timeout: 10000 })
  expect((await open.boundingBox()).height).toBeGreaterThanOrEqual(44)
  await open.click()
  await cold.waitForURL(at(l3), { timeout: 30000 })

  // reduced motion: going in still works (a crossfade)
  await cold.emulateMedia({ reducedMotion: 'reduce' })
  await cold.setViewportSize({ width: 1440, height: 900 })
  await openCanvas(cold, l1)
  await note(cold, 'n-l1-child').locator('.node-link-badge').click()
  await cold.waitForURL(at(l2), { timeout: 30000 })

  expect(errors).toEqual([])
  await context.close()
})
