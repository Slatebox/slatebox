// The design studio with a thumb: 390 x 844, touch, a stand-in for the phone's keyboard. Against a running app whose design switch is on
// (SLATEBOX_DESIGN=1); where it is off nothing runs. No agent is called: nothing here sends a message to one.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test design-phone.spec.mjs      (SLATEBOX_SHOTS=<folder>: pictures)
import { deflateSync, crc32 } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(180000)
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }

/** The phone's keyboard: 336 px over the foot of the page while a box for words has the focus. The page itself keeps its size. */
const keyboard = (page) => page.addInitScript(() => {
  const view = new EventTarget(); let up = false
  for (const [k, get] of Object.entries({ height: () => innerHeight - (up ? 336 : 0), width: () => innerWidth, offsetTop: () => 0, offsetLeft: () => 0, pageTop: () => 0, pageLeft: () => 0, scale: () => 1 })) Object.defineProperty(view, k, { get })
  Object.defineProperty(window, 'visualViewport', { get: () => view, configurable: true })
  const look = () => setTimeout(() => { const now = /^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName); if (now !== up) { up = now; view.dispatchEvent(new Event('resize')) } }, 100)
  addEventListener('focusin', look, true); addEventListener('focusout', look, true)
})
/** A small picture to add. */
function png(width, height) {
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out }
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8)
  const rows = Buffer.concat(Array.from({ length: height }, (_, y) => Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 90 + Math.round((y / height) * 120))])))
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}
const parts = (page) => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => ({ id: o.id, text: o.text ?? '', page: Boolean(o.page), pageId: o.pageId ?? null, size: Number(o.fontSize), x: o.x ?? o.xPos, y: o.y ?? o.yPos, w: o.width, h: o.height, image: o.image ?? '', fill: o.backgroundColor, ink: o.fontColor ?? o.foregroundColor })))
const boxOf = (page, id) => page.evaluate((i) => { const v = window.slate.v2, o = v.getNode(i).options, x = o.x ?? o.xPos, y = o.y ?? o.yPos, a = v.worldToClient({ x, y }), b = v.worldToClient({ x: x + o.width, y: y + o.height }); return { left: a.x, top: a.y, right: b.x, bottom: b.y } }, id)
const press = (page, name) => page.getByRole('button', { name }).filter({ visible: true }).first().tap()
/** From the question to an invitation on its slate, Ask Slatebox closed. */
async function invitation(page) {
  await keyboard(page)
  await page.goto(ORIGIN + '/new?make=invitation')
  await page.waitForFunction(() => window.Meteor?.settings?.public, null, { timeout: 60000 })
  test.skip(!(await page.evaluate(() => window.Meteor.settings.public.design?.on === true)), 'designs are off here')
  await page.locator('textarea[data-first-text]').fill('Wren and Otis, September 18, in the orchard')
  await page.locator('[data-make-starter]').first().tap()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]{5,}/, { timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes?.().some((n) => n.options.page), null, { timeout: 90000 })
  await page.addLocatorHandler(page.getByRole('button', { name: 'Not now' }), async (later) => { await later.click() }) // a guest is asked to save now and then
  const notice = page.getByRole('button', { name: 'Got it' }); if (await notice.isVisible().catch(() => false)) await notice.tap()
  const shut = page.locator('aside[aria-label="Ask Slatebox"]').getByRole('button', { name: 'Close conversation' }); if (await shut.isVisible().catch(() => false)) await shut.tap()
  await expect(page.locator('.slatebox-zoom-slider')).toBeVisible()
  await page.waitForTimeout(1200)
  const all = await parts(page), sheet = all.find((n) => n.page), words = all.filter((n) => n.pageId === sheet.id && n.text.trim())
  return { sheet, words, names: [...words].sort((a, z) => z.size - a.size)[0], lowest: [...words].sort((a, z) => z.y - a.y)[0] }
}
const tapPart = async (page, id, fx = .5, fy = .5) => { const at = await boxOf(page, id); await page.touchscreen.tap(at.left + (at.right - at.left) * fx, at.top + (at.bottom - at.top) * fy); await expect(page.locator('.sb-style-bar')).toBeVisible(); await page.waitForTimeout(500) }
/** What lies over something pressed in `within`, and what is smaller there than a finger. */
const faults = (page, within) => page.evaluate((q) => [...document.querySelectorAll(q)].flatMap((root) => [...root.querySelectorAll('button,input:not([type=range]):not([type=color]),[role=tab]')]).flatMap((el) => {
  const r = el.getBoundingClientRect(), name = el.getAttribute('aria-label') || el.innerText; if (!r.width || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) return []
  // (scrolled out of its own list, it is reached by scrolling, not covered)
  for (let list = el.parentElement; list && list !== document.body; list = list.parentElement) if (/auto|scroll/.test(getComputedStyle(list).overflow)) { const b = list.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < b.left || x > b.right || y < b.top || y > b.bottom) return [] }
  const over = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
  return [...(over && !el.contains(over) && !over.contains(el) && !el.disabled ? [`${name}: under ${over.className?.baseVal ?? over.className}`] : []), ...(r.height < 43.5 ? [`${name}: ${Math.round(r.height)} high`] : [])]
}), within)

test('the whole invitation is in sight, nothing over it; the bar of its lowest words is all there to press', async ({ page }) => {
  const { sheet, lowest } = await invitation(page)
  const at = await boxOf(page, sheet.id), over = await page.evaluate(() => [...document.querySelectorAll('.slatebox-zoom-slider,.sb-undo-redo,[data-corner-presence]')].map((el) => el.getBoundingClientRect().toJSON()).filter((r) => r.width))
  await shot(page, 'phone-01-invitation')
  expect(at.left >= 0 && at.right <= 390 && at.top >= 60, JSON.stringify(at)).toBe(true)
  for (const c of over) expect(c.top >= at.bottom || c.left >= at.right || c.right <= at.left, JSON.stringify([at, c])).toBe(true)
  await tapPart(page, lowest.id)
  await shot(page, 'phone-02-lowest-words')
  expect(await faults(page, '.sb-style-bar')).toEqual([])
  await expect(page.locator('.sb-style-bar').getByRole('button', { name: 'Connect to another note' })).toHaveCount(0)
})

test('color and font of the names: their own color first, the fonts at the top, each a finger high, one Undo each', async ({ page }) => {
  const { names } = await invitation(page), now = async () => (await parts(page)).find((n) => n.id === names.id)
  await tapPart(page, names.id)
  await press(page, 'Color')
  await expect(page.locator('.sb-sheet [role=tab][aria-selected=true]')).toHaveText('Text')
  await page.waitForTimeout(400); await shot(page, 'phone-03-color')
  expect(await faults(page, '.sb-sheet')).toEqual([])
  expect((await boxOf(page, names.id)).bottom).toBeLessThan((await page.locator('.sb-sheet').boundingBox()).y)
  await page.locator('.sb-sheet .sb-swatch').first().tap()
  await expect.poll(async () => (await now()).ink).not.toBe(names.ink)
  expect((await now()).fill).toBe(names.fill)
  await page.locator('.sb-sheet-close').tap()
  await press(page, 'Style')
  await page.locator('.sb-sheet').getByText('Choose a font').tap()
  await expect(page.locator('.sb-sheet .fs-font').first()).toBeAttached(); await page.waitForTimeout(1200); await shot(page, 'phone-04-fonts')
  expect(await faults(page, '.sb-sheet')).toEqual([])
  const list = await page.locator('.sb-sheet .fs-list').boundingBox({ timeout: 5000 }); expect(list.y + 150).toBeLessThan(844) // still there when the view has moved for the taller sheet
})

test('a Look is chosen with the page in sight, and the view comes back; a photo lands on the page', async ({ page }) => {
  const { sheet } = await invitation(page)
  await tapPart(page, sheet.id, .12, .93)
  const before = await boxOf(page, sheet.id)
  await press(page, /^Look/); await page.waitForTimeout(600); await shot(page, 'phone-05-look')
  const at = await boxOf(page, sheet.id), top = (await page.locator('.sb-sheet').boundingBox()).y
  expect(at.top >= 60 && at.bottom <= top && at.right <= 390, JSON.stringify([at, top])).toBe(true)
  await expect(page.locator('[data-page-bar]')).toBeHidden() // it lay over the head of the page
  await page.locator('.sb-sheet-close').tap(); await page.waitForTimeout(600)
  await expect(page.locator('[data-page-bar]')).toBeVisible()
  const after = await boxOf(page, sheet.id)
  for (const k of ['left', 'top', 'right', 'bottom']) expect(Math.abs(after[k] - before[k])).toBeLessThan(2)
  // moved half out of sight, as a thumb does: the photo still goes on the page
  await page.evaluate(() => window.slate.v2.panBy({ x: 0, y: 420 }))
  await press(page, /^Add$/)
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.sb-sheet').getByText('Photos').tap()])
  await chooser.setFiles({ name: 'orchard.png', mimeType: 'image/png', buffer: png(640, 480) })
  await expect.poll(async () => (await parts(page)).find((n) => n.image)?.pageId, { timeout: 30000 }).toBe(sheet.id)
  await page.waitForTimeout(800); await shot(page, 'phone-06-photo')
})

test('the invitation is sent as a picture from the phone\'s own share sheet, and downloaded as well', async ({ page }) => {
  await page.addInitScript(() => { window.__sent = []; navigator.canShare = (d) => Boolean(d?.files?.length || d?.url); navigator.share = async (d) => { window.__sent.push(...(d.files ?? []).map((f) => [f.name, f.type, f.size])) } })
  const { sheet } = await invitation(page)
  await tapPart(page, sheet.id, .12, .93)
  await press(page, /^Download/); await page.waitForTimeout(500); await shot(page, 'phone-09-send')
  expect(await faults(page, '.sb-sheet')).toEqual([])
  await page.locator('[data-page-send]').tap()
  await expect(page.locator('.sb-sheet .sb-page-words[role=status]')).toHaveText('Sent.', { timeout: 30000 })
  const [[name, type, size]] = await page.evaluate(() => window.__sent)
  expect([name.endsWith('.png'), type, size > 20000]).toEqual([true, 'image/png', true])
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator('[data-page-download]').tap()])
  expect(file.suggestedFilename()).toBe(name)
})

test('a page added from the bar is shown, and one Undo takes it away', async ({ page }) => {
  const { sheet } = await invitation(page), pages = () => page.evaluate(() => window.slate.v2.getAllNodes().filter((n) => n.options.page).map((n) => n.options.id))
  const were = await pages()
  await tapPart(page, sheet.id, .12, .93)
  await press(page, /^More/)
  await page.locator('[data-page-row="add"]').tap()
  await expect.poll(async () => (await pages()).length, { timeout: 20000 }).toBe(were.length + 1)
  await page.waitForTimeout(900); await shot(page, 'phone-10-second-page')
  const fresh = (await pages()).find((id) => !were.includes(id)), at = await boxOf(page, fresh)
  expect(at.left >= 0 && at.right <= 390 && at.top >= 60 && at.bottom <= 844, JSON.stringify(at)).toBe(true)
  expect(await page.evaluate(() => window.slate.v2.getSelectedNodes().map((n) => n.options.id))).toEqual([fresh])
  await press(page, /^Undo/)
  await expect.poll(pages, { timeout: 20000 }).toEqual(were)
})

test('Ask Slatebox: the message box and its button in sight, above the keyboard while typing', async ({ page }) => {
  const { sheet } = await invitation(page), before = await boxOf(page, sheet.id)
  await press(page, /^Ask Slatebox/)
  const form = page.locator('aside form[aria-label="Message Slatebox"]'), send = form.locator('button[type=submit]'), box = form.locator('textarea:not([aria-hidden])')
  await expect(send).toBeVisible(); await page.waitForTimeout(700); await shot(page, 'phone-07-ask')
  const bar = await page.evaluate(() => document.querySelector('aside[aria-label="Ask Slatebox"]').getBoundingClientRect().bottom)
  const foot = async (el) => { const b = await el.boundingBox(); return b.y + b.height }
  expect(await foot(send)).toBeLessThanOrEqual(bar)
  const seen = await boxOf(page, sheet.id), over = await page.evaluate(() => document.querySelector('aside[aria-label="Ask Slatebox"]').getBoundingClientRect().top)
  expect(seen.top >= 60 && seen.bottom <= over && seen.left >= 0 && seen.right <= 390, JSON.stringify([seen, over])).toBe(true) // the page, whole
  await box.tap(); await box.fill('Move the names up a little'); await page.waitForTimeout(700); await shot(page, 'phone-08-ask-typing')
  expect(await foot(send)).toBeLessThanOrEqual(844 - 336)
  expect((await box.boundingBox()).y).toBeGreaterThan(84)
  await page.locator('aside[aria-label="Ask Slatebox"] h2').tap(); await box.evaluate((el) => el.blur()); await page.waitForTimeout(500)
  expect(await foot(send)).toBeGreaterThan(844 - 336)
  await page.locator('aside[aria-label="Ask Slatebox"]').getByRole('button', { name: 'Close conversation' }).tap(); await page.waitForTimeout(900)
  const after = await boxOf(page, sheet.id)
  for (const k of ['left', 'top', 'right', 'bottom']) expect(Math.abs(after[k] - before[k]), JSON.stringify([before, after])).toBeLessThan(4)
})
