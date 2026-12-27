// One thing at a time on the screen while a design is changed, in a browser: 1440 with the mouse, 390 by touch, and the phone held on
// its side (844 x 390). The crop, Swap and the card that says two people worked on this; the zoom's corner; the photo card in Ask
// Slatebox; and Ask Slatebox closed before a reload. Against a running app whose design switch is on (SLATEBOX_DESIGN=1):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test design-tidy.spec.mjs       (SLATEBOX_SHOTS=<folder>: pictures)
// No model is called, and the photo is a drawing made here.
import { deflateSync, crc32 } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(300000)
const finger = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const VIEWS = { 1440: { viewport: { width: 1440, height: 900 } }, 390: { viewport: { width: 390, height: 844 }, ...finger }, turned: { viewport: { width: 844, height: 390 }, ...finger } }

/** A plain picture of one color, as a PNG a browser opens; what the slate shows is SCENE. */
function png(width, height) {
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out }
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x8a)])
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0))])
}
// (a sea that is not level, the sun to its right and a boat to its left: a turn and a mirror are both seen)
const SCENE = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067"><rect width="1600" height="1067" fill="#8fc3d9"/><path d="M0 640L1600 540V1067H0Z" fill="#2b6a86"/><circle cx="1150" cy="260" r="110" fill="#ffd45e"/><path d="M420 640L760 620L700 720H480Z" fill="#8a4b2a"/><path d="M590 625V330L730 600Z" fill="#fff6e6"/></svg>'

const field = (page) => page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
const TOGETHER = '[data-growth-card="together"]', WORDS = 'input[placeholder="For screen readers"]', BAR = '[data-crop-bar]'
/** What a person can press where the middle of an element is: true when that is the element itself. */
const reached = (page, query) => page.evaluate((one) => { const el = [...document.querySelectorAll(one)].find((e) => e.getBoundingClientRect().width), r = el?.getBoundingClientRect(); if (!r) return 'not there'; const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return el.contains(top) || top?.outerHTML.slice(0, 120) || 'nothing' }, query)
const inside = (page, query) => page.evaluate((one) => { const r = document.querySelector(one)?.getBoundingClientRect(); return Boolean(r) && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 }, query)
const seen = (page, query) => page.evaluate((one) => [...document.querySelectorAll(one)].filter((el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 0).length, query)

for (const [name, view] of Object.entries(VIEWS)) test(`one thing at a time, ${name}`, async ({ browser }) => {
  const context = await browser.newContext(view), page = await context.newPage(), errors = [], touch = name !== '1440'
  const press = (one) => (touch ? one.tap() : one.click()), shot = async (what) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/tidy-${name}-${what}.png` }) } }
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/files/e2e-photo.svg', (route) => route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: SCENE }))
  await page.route('**/sbupload/photo', (route) => route.fulfill({ json: { ok: true, url: '/files/e2e-photo.svg', width: 1600, height: 1067 } }))
  await page.goto(`${ORIGIN}/new?make=post`)
  test.skip(!(await page.waitForFunction(() => window.Meteor?.settings?.public, null, { timeout: 60000 }).then(() => page.evaluate(() => window.Meteor.settings.public.design?.on === true))), 'designs are off here')
  const card = page.locator('[data-make-starter="pistachio-bar"]')
  await expect(card).toBeEnabled({ timeout: 60000 })
  await press(card)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes?.().some((n) => n.options.artwork && n.options.svgContent), null, { timeout: 90000 })
  await page.waitForTimeout(1500)
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 3000 }).catch(() => {})

  // the server's answer about two people is given here; the second person is real
  await page.evaluate(() => { const real = window.Meteor.callAsync.bind(window.Meteor); window.Meteor.callAsync = async (method, ...args) => (method === 'team.togetherCard' ? { view: 'owner', count: 2, people: [{ kind: 'member', name: 'Bo Lee' }] } : real(method, ...args)) })

  if (touch) {
    const [zoom, wide] = await page.evaluate(() => [document.querySelector('.slatebox-zoom-slider').getBoundingClientRect().toJSON(), innerWidth])
    expect(wide - zoom.right, 'the zoom is in its corner').toBeLessThanOrEqual(20)
  }

  // the photo card in Ask Slatebox can be pressed
  const talk = async (on) => { if ((await field(page).isVisible()) !== on) { await press(page.locator('[data-conversation-toggle]').first()); await expect(field(page)).toBeVisible({ visible: on, timeout: 30000 }) } }
  await talk(true)
  await page.evaluate(() => { const { v2 } = window.slate; v2.selectNodes([v2.getAllNodes().find((n) => n.options.page)]) })
  await field(page).fill('add my photo'); await field(page).press('Enter')
  const choose = page.locator('[data-chat-card="photos"] button').first()
  await expect(choose).toBeVisible({ timeout: 30000 })
  await choose.scrollIntoViewIfNeeded()
  expect(await reached(page, '[data-chat-card="photos"] button')).toBe(true)
  if (name === 'turned') expect(await seen(page, '.slatebox-zoom-slider, .sb-undo-redo, [data-corner-presence], .slateboxjs-birdseye'), 'no half button over the conversation').toBe(0)
  await shot('1-chat')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), press(choose)])
  await chooser.setFiles({ name: 'sea.png', mimeType: 'image/png', buffer: png(300, 200) })
  await page.waitForFunction(() => window.slate.v2.getAllNodes().some((n) => n.options.image && !/^preview-/.test(n.options.id)), null, { timeout: 30000 })
  await talk(false)

  // somebody else is there: the card about it waits for the question what the photo shows, for the photo's bar on a phone, and for the crop
  const slateId = await page.evaluate(() => window.slate.v2.options.id)
  const { accessKey } = await page.evaluate((one) => window.Meteor.callAsync('slateAccess.configureLink', { slateId: one, type: 'unlisted', permission: 'EDIT' }), slateId)
  const guest = await browser.newContext(), other = await guest.newPage()
  await other.goto(`${ORIGIN}/canvas/${accessKey}`)
  await expect(page.locator(TOGETHER)).toBeAttached({ timeout: 90000 })
  const pic = await page.evaluate(() => { const { v2 } = window.slate, n = v2.getAllNodes().find((one) => one.options.image && !/^preview-/.test(one.options.id)); v2.selectNodes([n]); return n.options.id })
  await expect(page.locator('[data-thing-bar="photo"]')).toBeVisible({ timeout: 30000 })
  await page.locator(WORDS).fill('The sea in the evening')
  expect(await seen(page, TOGETHER)).toBe(0)
  await shot('2-bar')
  if (touch) { await press(page.locator('[data-thing-bar="photo"]').getByRole('button', { name: 'Crop' })); await press(page.locator('[data-thing-row="by-hand"]')) } else await press(page.locator('[data-thing-crop]'))
  await expect(page.locator(BAR)).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(700)
  await shot('3-crop')
  expect([await seen(page, TOGETHER), await seen(page, WORDS)], 'one panel').toEqual([0, 0])
  expect(await page.locator('button:visible').filter({ hasText: /^Done$/ }).count(), 'one Done').toBe(1)
  expect(await inside(page, BAR)).toBe(true)
  if (touch) {
    expect(await seen(page, '.slatebox-zoom-slider, .sb-undo-redo, [data-corner-presence], .sb-canvas-bar'), 'nothing looks out from under it').toBe(0)
    expect(await page.evaluate((one) => [...document.querySelectorAll(`${one} button`)].every((el) => el.getBoundingClientRect().height >= 44), BAR)).toBe(true)
    const [photo, sheet] = await page.evaluate((id) => [window.slate.v2.getNode(id).svgGroup.node.getBoundingClientRect().toJSON(), document.querySelector('.sb-crop-sheet').getBoundingClientRect().toJSON()], pic)
    expect(photo.top + photo.height / 2, 'the photo is seen above it').toBeLessThan(sheet.top)
  }
  const arch = page.locator('[data-photo-shape="arch"]')
  await press(arch)
  await expect(arch).toHaveAttribute('aria-pressed', 'true')
  expect(await arch.evaluate((el) => [getComputedStyle(el).webkitTapHighlightColor, parseFloat(getComputedStyle(el).borderRadius) > 0])).toEqual(['rgba(0, 0, 0, 0)', true])
  await shot('4-arch')
  await expect(page.locator('[data-crop-keep]')).toBeEnabled({ timeout: 20000 })
  await press(page.locator(BAR).getByRole('button', { name: /^Cancel/ }))
  await expect(page.locator(BAR)).toHaveCount(0)
  await expect(page.locator(WORDS), 'back, with what was typed').toHaveValue('The sea in the evening')

  // Swap: its two sides stay in sight, and what they are called stays true
  await page.evaluate(() => { const { v2 } = window.slate; v2.selectNodes([v2.getAllNodes().find((n) => n.options.artwork && /<title>[^<]*ice cream bar/i.test(n.options.svgContent))]) })
  await press(page.locator('[data-thing-bar="drawing"]').getByRole('button', { name: /^Swap/ }))
  await expect(page.locator('[data-swap-choice]').first()).toBeVisible({ timeout: 30000 })
  await press(page.locator('[data-swap-choice]').first())
  await expect(page.locator('[data-swap-use]')).toBeVisible()
  const sides = page.locator('.sb-swap-cap b')
  await expect(sides).toHaveText(['Before', 'New'])
  for (const side of ['now', 'new']) expect(await inside(page, `[data-swap-side="${side}"]`), side).toBe(true)
  expect(await inside(page, '[data-swap-use]')).toBe(true)
  expect(await seen(page, TOGETHER)).toBe(0)
  await shot('5-swap')
  await press(page.locator('[data-swap-use]'))
  await expect(sides).toHaveText(['Before', 'Now'], { timeout: 20000 })
  await shot('6-swapped')
  await press(page.locator('[data-swap-done]'))
  await page.evaluate(() => window.slate.v2.selectNodes([]))
  await expect.poll(() => seen(page, TOGETHER), { timeout: 20000, message: 'and then the card about two people is there, when nothing lies under it' }).toBeLessThanOrEqual(1)
  await shot('7-after')

  // closed before a reload: closed after it; open before it on a computer: open after it
  for (const open of touch ? [false] : [false, true]) {
    await talk(open)
    await page.reload()
    await page.waitForFunction(() => window.slate?.v2?.getAllNodes?.().length > 0, null, { timeout: 90000 })
    await page.waitForTimeout(3000)
    expect(await field(page).isVisible(), `Ask Slatebox ${open ? 'open' : 'closed'}`).toBe(open)
  }
  expect(errors).toEqual([])
  await guest.close(); await context.close()
})
