// Add pressed three times draws three notes side by side, none over another, and the first note still takes a drag
// (2026-12-16 TEST collab walk: Add drew every new note on the exact middle, so a press on the first note took the
// one drawn over it; freeSpot.mjs). One screen, no relay needed; join-live-sync.spec.mjs has the two-screen drag.
//
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test add-note-beside.spec.mjs
// Against test.slatebox.com, add SLATEBOX_PROBE=1.
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(240000)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const PROBE = process.env.SLATEBOX_PROBE === '1'
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36' + (PROBE ? ' slatebox-probe' : '')

const noteIds = page => page.evaluate(() => (window.slate.v2.nodes.allNodes || []).map(node => node.options?.id ?? node.id))
const boxOf = (page, id) => page.evaluate(id => { const n = window.slate.v2.nodes.one(id); return { x: n.options.x, y: n.options.y, width: n.options.width, height: n.options.height } }, id)
const overlaps = (a, b) => !(a.x >= b.x + b.width || a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y)

async function addNote(page) {
  const before = new Set(await noteIds(page))
  await page.keyboard.press('Escape').catch(() => {})
  await page.getByRole('button', { name: /^(Slatebox - quickly add a node|\+ Add|Add)$/ }).first().click({ timeout: 15000 })
  await page.locator('[aria-label="stickyNote"],[title="stickyNote"]').first().click({ timeout: 10000 })
  let made = null
  await expect.poll(async () => { made = (await noteIds(page)).find(id => !before.has(id)) ?? null; return made }, { timeout: 15000 }).not.toBeNull()
  return made
}

test('Add three times: three notes side by side, and the first one still drags (1440)', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA })).newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(ORIGIN + '/new?empty=1' + (PROBE ? '&probe=1' : ''))
  await page.getByRole('button', { name: 'Start with an empty slate' }).click({ timeout: 15000 }).catch(() => {})
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('dialog', { name: /welcome/i }).getByRole('button', { name: 'OK' }).click({ timeout: 2500 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1500 }).catch(() => {})
  const ids = [await addNote(page), await addNote(page), await addNote(page)]
  await page.waitForTimeout(500)
  const boxes = await Promise.all(ids.map(id => boxOf(page, id)))
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(overlaps(boxes[i], boxes[j]), `notes ${i + 1} and ${j + 1} overlap`).toBe(false)
  // every note is in view
  for (const id of ids) {
    const r = await page.evaluate(id => { const b = window.slate.v2.nodes.one(id).svgGroup.node.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom } }, id)
    expect(r.l >= 0 && r.t >= 0 && r.r <= 1440 && r.b <= 900, 'the note is in view').toBe(true)
  }
  // the first note is under the pointer at its middle, and a drag there moves it
  await page.keyboard.press('Escape').catch(() => {})
  const c = await page.evaluate(id => { const r = window.slate.v2.nodes.one(id).svgGroup.node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }, ids[0])
  const under = await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return (window.slate.v2.nodes.allNodes || []).find(n => n.svgGroup?.node?.contains(el))?.options?.id ?? null }, [c.x, c.y])
  expect(under, 'the first note is the one under the pointer').toBe(ids[0])
  await page.mouse.click(c.x, c.y)
  await page.waitForTimeout(400)
  await page.mouse.move(c.x, c.y)
  await page.mouse.down()
  await page.mouse.move(c.x + 70, c.y + 40, { steps: 8 })
  await page.mouse.move(c.x + 140, c.y + 80, { steps: 8 })
  await page.mouse.up()
  const after = await boxOf(page, ids[0])
  expect(Math.hypot(after.x - boxes[0].x, after.y - boxes[0].y), 'the drag moves the first note').toBeGreaterThan(20)
  expect(errors).toEqual([])
})
