// A photo in a shape, straightened and mirrored, in a browser: the bar while it is cropped at 1440, the sheet and the bar on a phone,
// Cancel, one Undo for each, and the same by a sentence. Against a running app whose design switch is on (SLATEBOX_DESIGN=1):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test photo-shapes.spec.mjs       (SLATEBOX_SHOTS=<folder>: pictures)
// No model is called, and the photo is a drawing made here.
import { deflateSync, crc32 } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
const desk = { viewport: { width: 1440, height: 900 } }
const phone = (width = 390) => ({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(240000)
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/photo-${name}.png` }) } }

/** A plain picture of one color, as a PNG a browser opens; what the slate shows is SCENE. */
function png(width, height) {
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out }
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x8a)])
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0))])
}
// (a sea that is not level, the sun to its right and a boat to its left: a turn and a mirror are both seen)
const SCENE = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067"><rect width="1600" height="1067" fill="#8fc3d9"/><path d="M0 640L1600 540V1067H0Z" fill="#2b6a86"/><circle cx="1150" cy="260" r="110" fill="#ffd45e"/><path d="M420 640L760 620L700 720H480Z" fill="#8a4b2a"/><path d="M590 625V330L730 600Z" fill="#fff6e6"/></svg>'

async function opened(browser, view, { dark = false } = {}) {
  const context = await browser.newContext({ ...view, colorScheme: dark ? 'dark' : 'light' }), page = await context.newPage(), errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript((mode) => window.localStorage.setItem('mui-mode', mode), dark ? 'dark' : 'light')
  await page.route('**/files/e2e-photo.svg', (route) => route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: SCENE }))
  await page.route('**/sbupload/photo', (route) => route.fulfill({ json: { ok: true, url: '/files/e2e-photo.svg', width: 1600, height: 1067 } }))
  await page.goto(`${ORIGIN}/new?make=post`)
  test.skip(!(await page.waitForFunction(() => window.Meteor?.settings?.public, null, { timeout: 60000 }).then(() => page.evaluate(() => window.Meteor.settings.public.design?.on === true))), 'designs are off here')
  const card = page.locator('[data-make-starter]').first()
  await expect(card).toBeEnabled({ timeout: 60000 })
  await card.click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes?.().some((n) => n.options.page), null, { timeout: 90000 })
  await page.waitForTimeout(1500)
  await talk(page, true)
  await page.evaluate(() => { const { v2 } = window.slate; v2.selectNodes([v2.getAllNodes().find((n) => n.options.page)]) })
  await say(page, 'add my photo')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), page.locator('[data-chat-card="photos"] button, [data-photos-choose]').first().click()])
  await chooser.setFiles({ name: 'sea.png', mimeType: 'image/png', buffer: png(300, 200) })
  await expect.poll(() => photo(page).then((o) => Boolean(o)), { timeout: 30000 }).toBe(true)
  await talk(page, false)
  const first = await photo(page)
  await select(page, first.id)
  await expect(page.locator('[data-thing-bar="photo"]')).toBeVisible({ timeout: 30000 })
  return { context, page, errors, first }
}
const field = (page) => page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
const say = async (page, text) => { await field(page).fill(text); await field(page).press('Enter') }
async function talk(page, on) {
  if ((await field(page).isVisible()) === on) return
  await (on ? page.locator('[data-conversation-toggle]').first() : page.getByRole('button', { name: /^(?:Close|Hide) / }).or(page.locator('[data-conversation-toggle]')).first()).click()
  await expect(field(page)).toBeVisible({ visible: on, timeout: 30000 })
}
const photo = (page) => page.evaluate(() => { const o = window.slate.v2.getAllNodes().map((n) => n.options).find((one) => one.image && !/^preview-/.test(one.id)); return o ? { id: o.id, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height, shape: o.shape, named: o.shapeRef?.name ?? null, crop: o.imageCrop ?? null } : null })
const select = (page, id) => page.evaluate((one) => { const { v2 } = window.slate; v2.selectNodes([v2.getNode(one)]) }, id)
const undo = (page) => page.evaluate(() => window.slate.v2.undo())
const bar = (page) => page.locator('[data-crop-bar]')
/** All of an element is on the screen, and nothing in it is wider than it. */
const fits = (page, query) => page.evaluate((one) => { const el = document.querySelector(one), r = el.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth }, query)
/** The controls of the crop's bar do not lie on each other. */
const apart = (page) => page.evaluate(() => { const all = [...document.querySelectorAll('[data-crop-bar] button, [data-crop-bar] input')].map((el) => el.getBoundingClientRect()); return all.every((a, i) => all.every((b, j) => j <= i || a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5)) })

for (const dark of [false, true]) test(`shapes, Straighten and Mirror while cropping, 1440${dark ? ', dark' : ''}`, async ({ browser }) => {
  const { context, page, errors, first } = await opened(browser, desk, { dark }), name = dark ? '1440-dark' : '1440'
  await shot(page, `01-bar-${name}`)
  await page.locator('[data-thing-crop]').click()
  await expect(bar(page)).toBeVisible({ timeout: 30000 })
  expect(await fits(page, '[data-crop-bar]')).toBe(true)
  expect(await apart(page)).toBe(true)
  await shot(page, `02-cropping-${name}`)
  await page.locator('[data-crop-straighten]').fill('3.5')
  await page.locator('[data-crop-mirror]').click()
  await expect(page.locator('[data-crop-mirror]')).toHaveAttribute('aria-pressed', 'true')
  await shot(page, `03-turned-mirrored-${name}`)
  expect((await photo(page)).crop?.flipX ?? false, 'nothing is kept before Done or a shape').toBe(false)
  for (const [i, shape] of ['circle', 'arch', 'heart', 'rounded', 'torn'].entries()) {
    await page.locator(`[data-photo-shape="${shape}"]`).click()
    await expect(page.locator(`[data-photo-shape="${shape}"]`)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-crop-keep]')).toBeEnabled()
    await shot(page, `1${i}-${shape}-${name}`)
    const now = await photo(page)
    expect(now.crop.flipX && Math.abs(now.crop.rotate) === 3.5, `${shape} keeps the turn and the mirror: ${JSON.stringify(now.crop)}`).toBe(true)
  }
  expect((await photo(page)).width, 'as large as it was, not as large as the heart was').toBeCloseTo(first.width, 0)
  await page.locator('[data-crop-keep]').click()
  await expect(bar(page)).toHaveCount(0)
  await expect(page.locator('[data-thing-bar="photo"]')).toBeVisible()
  await shot(page, `20-done-${name}`)
  await undo(page)
  await expect.poll(async () => (await photo(page)).named, 'one Undo takes one shape back').toBe('Rounded corners')
  expect(errors).toEqual([])
  await context.close()
})

test('Cancel puts back the shape, the size and the crop there were', async ({ browser }) => {
  const { context, page, errors, first } = await opened(browser, desk)
  await page.locator('[data-thing-crop]').click()
  await expect(bar(page)).toBeVisible({ timeout: 30000 })
  await page.locator('[data-photo-shape="circle"]').click()
  await expect.poll(async () => (await photo(page)).shape).toBe('circle')
  await expect(page.locator('[data-crop-mirror]')).toBeEnabled()
  await page.locator('[data-crop-mirror]').click()
  await bar(page).getByRole('button', { name: /^Put the crop back/ }).click()
  await expect(bar(page)).toHaveCount(0)
  await expect.poll(async () => { const { shape, width, height, crop } = await photo(page); return [shape || 'rectangle', Math.round(width), Math.round(height), Boolean(crop?.flipX)] }).toEqual([first.shape || 'rectangle', Math.round(first.width), Math.round(first.height), false])
  // turned, put in a shape and back in the one it had: the turn was kept with the shape, and Cancel takes that back too
  await select(page, first.id)
  const before = await photo(page)
  await page.locator('[data-thing-crop]').click()
  await expect(page.locator('[data-crop-straighten]')).toBeEnabled({ timeout: 30000 })
  await page.locator('[data-crop-straighten]').fill('9')
  for (const shape of ['circle', 'plain']) { await page.locator(`[data-photo-shape="${shape}"]`).click(); await expect(page.locator(`[data-photo-shape="${shape}"]`)).toHaveAttribute('aria-pressed', 'true'); await expect(page.locator('[data-crop-keep]')).toBeEnabled() }
  expect((await photo(page)).crop?.rotate).toBe(9)
  await bar(page).getByRole('button', { name: /^Put the crop back/ }).click()
  await expect(bar(page)).toHaveCount(0)
  await expect.poll(async () => { const { width, height, crop } = await photo(page); return [width, height, crop?.rotate ?? 0] }).toEqual([before.width, before.height, 0])
  await shot(page, '21-cancelled-1440')
  expect(errors).toEqual([])
  await context.close()
})

for (const width of [390, 320]) test(`a finger on a phone, ${width}: a shape, a mirror, a turn`, async ({ browser }) => {
  const { context, page, errors, first } = await opened(browser, phone(width))
  const crop = page.locator('[data-thing-bar="photo"]').getByRole('button', { name: 'Crop' })
  await crop.tap()
  await expect(page.locator('#sb-sheet-crop [data-photo-shape="heart"]')).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(700)
  expect(await fits(page, '#sb-sheet-crop')).toBe(true)
  await shot(page, `30-sheet-${width}`)
  await page.locator('#sb-sheet-crop [data-photo-shape="heart"]').tap()
  await expect.poll(async () => (await photo(page)).named).toBe('Heart')
  await expect(crop).toBeVisible()
  await shot(page, `31-heart-${width}`)
  // one after another from the sheet: the photo is as large at the end as it was
  for (const shape of ['circle', 'arch', 'plain', 'heart']) {
    await crop.tap()
    await page.locator(`#sb-sheet-crop [data-photo-shape="${shape}"]`).tap()
    await expect(page.locator('#sb-sheet-crop')).toHaveCount(0)
    await expect.poll(async () => { const o = await photo(page); return o.named ?? (o.shape === 'circle' ? 'Circle' : 'Straight') }).toBe({ circle: 'Circle', arch: 'Arch', plain: 'Straight', heart: 'Heart' }[shape])
    if (shape === 'plain') expect(await photo(page).then(({ width: w, height: h }) => [Math.round(w), Math.round(h)])).toEqual([Math.round(first.width), Math.round(first.height)])
  }
  await crop.tap()
  await page.locator('[data-thing-row="by-hand"]').tap()
  await expect(bar(page)).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(700)
  expect(await fits(page, '[data-crop-bar]')).toBe(true)
  expect(await apart(page)).toBe(true)
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-crop-bar] button')].every((el) => el.getBoundingClientRect().height >= 44))).toBe(true)
  await page.locator('[data-crop-mirror]').tap()
  await page.locator('[data-crop-straighten]').fill('-4')
  await shot(page, `32-cropping-${width}`)
  await page.locator('[data-crop-keep]').tap()
  await expect.poll(async () => { const { crop: part } = await photo(page); return [part?.flipX, part?.rotate] }).toEqual([true, -4])
  await shot(page, `33-done-${width}`)
  expect(errors).toEqual([])
  await context.close()
})

test('the same by a sentence, with Undo and a slider under the reply', async ({ browser }) => {
  const { context, page, errors } = await opened(browser, desk)
  await talk(page, true)
  for (const [text, reply, is] of [
    ['put the photo in a circle', 'The photo is in a circle now.', (o) => o.shape === 'circle'],
    ['mirror it', 'Mirrored the photo, left to right.', (o) => o.crop?.flipX === true],
    ['straighten it a little', 'Turned the photo 2 degrees to the right', (o) => o.crop?.rotate === 2 && o.crop?.flipX === true],
  ]) {
    await say(page, text)
    await expect.poll(async () => is(await photo(page)), { message: text, timeout: 30000 }).toBe(true)
    await expect(page.locator('[data-conversation-history]')).toContainText(reply)
  }
  await expect(page.locator('[data-design-slider]')).toBeVisible()
  await shot(page, '40-said-1440')
  expect(errors).toEqual([])
  await context.close()
})

for (const [name, view] of [['1440', desk], ['390', phone()]]) test(`a photo swapped by hand keeps its shape and its mirror, and is level, ${name}`, async ({ browser }) => {
  const { context, page, errors, first } = await opened(browser, view), narrow = name === '390'
  const other = '/files/e2e-other.svg', press = (one) => (narrow ? one.tap() : one.click())
  await page.route(`**${other}`, (route) => route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: SCENE.replace('#8fc3d9', '#f0c9a4').replace('width="1600" height="1067"', 'width="1600" height="1067" viewBox="0 0 1600 1067"') }))
  if (narrow) {
    await press(page.locator('[data-thing-bar="photo"]').getByRole('button', { name: 'Crop' }))
    await press(page.locator('#sb-sheet-crop [data-photo-shape="circle"]'))
    await expect.poll(async () => (await photo(page)).shape).toBe('circle')
    await press(page.locator('[data-thing-bar="photo"]').getByRole('button', { name: 'Crop' }))
    await press(page.locator('[data-thing-row="by-hand"]'))
  } else {
    await press(page.locator('[data-thing-crop]'))
    await press(page.locator('[data-photo-shape="circle"]'))
    await expect.poll(async () => (await photo(page)).shape).toBe('circle')
  }
  await expect(page.locator('[data-crop-mirror]')).toBeEnabled({ timeout: 30000 })
  await press(page.locator('[data-crop-mirror]'))
  await page.locator('[data-crop-straighten]').fill('3')
  await press(page.locator('[data-crop-keep]'))
  await expect.poll(async () => { const { crop } = await photo(page); return [crop?.flipX, crop?.rotate] }).toEqual([true, 3])
  await page.waitForTimeout(1200) // changes less than half a second apart are one step (UndoRedo.ts), and nobody finds another photo that fast
  const was = await photo(page)
  await page.unroute('**/sbupload/photo')
  await page.route('**/sbupload/photo', (route) => route.fulfill({ json: { ok: true, url: other, width: 1600, height: 1067 } }))
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), press(page.locator('[data-thing-bar="photo"]').getByRole('button', { name: /^Swap/ }))])
  await chooser.setFiles({ name: 'other.png', mimeType: 'image/png', buffer: png(300, 200) })
  const picture = () => page.evaluate((id) => window.slate.v2.getNode(id).options.image, first.id)
  await expect.poll(picture, { timeout: 30000 }).toContain('e2e-other')
  const now = await photo(page)
  expect([now.id, now.shape, now.x, now.y, now.width, now.height]).toEqual([was.id, 'circle', was.x, was.y, was.width, was.height])
  expect([now.crop?.flipX, now.crop?.rotate]).toEqual([true, undefined])
  expect(now.crop.x * 2 + now.crop.w).toBeCloseTo(1, 5)
  await shot(page, `50-swapped-${name}`)
  await undo(page)
  await expect.poll(async () => ({ image: await picture(), ...(await photo(page)) }), 'one Undo brings the old photo back with all it had').toEqual({ image: '/files/e2e-photo.svg', ...was })
  expect(errors).toEqual([])
  await context.close()
})
