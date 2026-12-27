// The bar of what is selected, in a browser, for somebody who has not answered the cookie notice: words, a shape, a page, a drawing with
// Swap, a photo with Cut out and Crop, at 390, 768, 1024 and 1440. The notice waits while something is open and gives its strip back to
// the canvas; a bar that went with the moving view let it come back, and both turned without end (2026-12-27: 3 to 7 new bars a second,
// and neither Swap on a phone nor Mirror and Done on a computer could be pressed). So before each press the notice must be on the
// screen, and after it everything rests. Against a running app whose design switch is on (SLATEBOX_DESIGN=1):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test bars-notice.spec.mjs       (SLATEBOX_SHOTS=<folder>: pictures)
// No model is called, and the photo is a drawing made here.
import { deflateSync, crc32 } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(300000)
const SOON = 8000 // a press that has to wait longer than this for its button is a bar that does not stand still
const RESTS = 5000

/** A plain picture of one color, as a PNG a browser opens. */
function png(width, height) {
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out }
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x8a)])
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0))])
}
const PHOTO = png(1600, 1067)

const NOTICE = '[data-cookie-notice]', PARTS = { bars: '.sb-style-bar', crops: '[data-crop-bar]', swaps: '[data-swap-panel]', cutOuts: '[data-cut-out]' }
const field = (page) => page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
async function talk(page, on) {
  if ((await field(page).isVisible()) === on) return
  await (on ? page.locator('[data-conversation-toggle]').first() : page.getByRole('button', { name: /^(?:Close|Hide) / }).or(page.locator('[data-conversation-toggle]')).first()).click()
  await expect(field(page)).toBeVisible({ visible: on, timeout: 30000 })
}
/** One of each thing on the design's first page, by what it is. */
const things = (page) => page.evaluate(() => {
  const all = window.slate.v2.getAllNodes().map((n) => n.options).filter((o) => !/^preview-/.test(o.id) && !o.isLocked), paper = all.find((o) => o.page)
  const on = all.filter((o) => o.pageId && !o.page && o.sbRole !== 'background'), drawn = on.filter((o) => o.artwork && o.svgContent)
  return { page: paper?.id, photo: on.find((o) => o.image)?.id, drawing: (drawn.find((o) => /<title>[^<]*ice cream bar/i.test(o.svgContent)) ?? drawn[0])?.id,
    words: on.find((o) => o.text && !o.image && !o.artwork)?.id, shape: on.find((o) => !o.text && !o.image && !o.artwork && !o.svgContent)?.id }
})
const select = (page, id) => page.evaluate((one) => { const { v2 } = window.slate; v2.selectNodes(one ? [v2.getNode(one)] : []) }, id)

/** A design with a photo on it, opened again as by somebody who comes back: nothing at the foot of the screen but the notice. */
async function opened(browser, view, dark) {
  // (made in a large window, and looked at in `view`)
  const context = await browser.newContext({ ...view, ...(!view.isMobile && { viewport: { width: 1440, height: 900 } }), colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' })
  const page = await context.newPage(), errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript((mode) => window.localStorage.setItem('mui-mode', mode), dark ? 'dark' : 'light')
  await page.route('**/files/e2e-photo.png', (route) => route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }))
  await page.route('**/sbupload/photo', (route) => route.fulfill({ json: { ok: true, url: '/files/e2e-photo.png', width: 1600, height: 1067 } }))
  await page.goto(`${ORIGIN}/new?make=post`)
  test.skip(!(await page.waitForFunction(() => window.Meteor?.settings?.public, null, { timeout: 60000 }).then(() => page.evaluate(() => window.Meteor.settings.public.design?.on === true))), 'designs are off here')
  const card = page.locator('[data-make-starter="pistachio-bar"]')
  await expect(card).toBeEnabled({ timeout: 60000 })
  await card.click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes?.().some((n) => n.options.artwork && n.options.svgContent), null, { timeout: 90000 })
  await page.waitForTimeout(1500)
  await talk(page, true)
  await select(page, (await things(page)).page)
  await field(page).fill('add my photo'); await field(page).press('Enter')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), page.locator('[data-chat-card="photos"] button, [data-photos-choose]').first().click()])
  await chooser.setFiles({ name: 'sea.png', mimeType: 'image/png', buffer: PHOTO })
  await expect.poll(() => things(page).then((is) => Boolean(is.photo)), { timeout: 30000 }).toBe(true)
  await talk(page, false)
  await page.evaluate((pageId) => { const { v2 } = window.slate, o = v2.getNode(pageId).options; v2.addNode({ pageId, x: (o.x ?? o.xPos) + 60, y: (o.y ?? o.yPos) + 60, width: 180, height: 120, text: '', shape: 'rectangle', backgroundColor: '#246b45' }) }, (await things(page)).page)
  await page.waitForTimeout(3000) // (saved)
  await page.setViewportSize(view.viewport)
  await page.reload()
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes?.().some((n) => n.options.image), null, { timeout: 90000 })
  await page.waitForTimeout(3000)
  await page.evaluate(({ parts, notice }) => {
    const seen = () => { const el = document.querySelector(notice), r = el?.getBoundingClientRect(); return Boolean(el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' && r.height > 0) }
    const tall = () => Math.round(document.querySelector('.sb-style-layer')?.getBoundingClientRect().height ?? 0)
    const now = window.made = { notice: 0, canvas: 0, ...Object.fromEntries(Object.keys(parts).map((key) => [key, 0])) }
    let was = seen(), size = tall()
    new MutationObserver((told) => { for (const { addedNodes } of told) for (const el of addedNodes) if (el.nodeType === 1) for (const [key, query] of Object.entries(parts)) now[key] += (el.matches(query) ? 1 : 0) + el.querySelectorAll(query).length }).observe(document.body, { childList: true, subtree: true })
    const every = () => { if (seen() !== was) { was = !was; now.notice += 1 } if (tall() !== size) { size = tall(); now.canvas += 1 } requestAnimationFrame(every) }
    every()
  }, { parts: PARTS, notice: NOTICE })
  return { context, page, errors }
}

for (const [width, height, dark] of [[390, 844, false], [768, 1024, false], [1024, 700, true], [1440, 900, false]]) test(`with the cookie notice there, ${width}${dark ? ', dark' : ''}: each bar comes once, stays, and can be pressed`, async ({ browser }) => {
  const phone = width < 600, { context, page, errors } = await opened(browser, { viewport: { width, height }, ...(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) }, dark)
  const press = (el) => (phone ? el.tap({ timeout: SOON }) : el.click({ timeout: SOON })), wrong = []
  const there = (when) => expect(page.locator(NOTICE), `the notice is on the screen ${when}`).toBeInViewport({ ratio: 0.9, timeout: 15000 })
  const count = () => page.evaluate(() => ({ ...window.made }))
  const since = async (was) => { const now = await count(); return Object.fromEntries(Object.entries(now).map(([key, n]) => [key, n - was[key]])) }
  /** What was made since `was`, then that nothing more is made, comes or goes for five seconds. */
  const rests = async (what, was, most) => {
    await page.waitForTimeout(1500)
    const first = await since(was), from = await count()
    await page.waitForTimeout(RESTS)
    const more = await since(from)
    console.log(`MEASURED ${width} ${what}: at first ${JSON.stringify(first)}, then in 5 s ${JSON.stringify(more)}`)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/bars-${width}-${what.replace(/\W+/g, '-')}.png` })
    expect.soft(more, `${what}: everything rests`).toEqual({ notice: 0, canvas: 0, bars: 0, crops: 0, swaps: 0, cutOuts: 0 })
    for (const [key, n] of Object.entries(most)) expect.soft(first[key], `${what}: ${key} made`).toBe(n)
  }
  /** Chosen with nothing else chosen and the notice there: its bar is on the screen, once. */
  const choose = async (what, id) => {
    expect(id, `${what} is on the page`).toBeTruthy()
    await select(page, null)
    await expect(page.locator('.sb-style-bar')).toHaveCount(0)
    await there(`before ${what}`)
    const was = await count()
    await select(page, id)
    await expect(page.locator('.sb-style-bar').first()).toBeVisible({ timeout: 30000 })
    await rests(what, was, {})
    await there(`beside the bar of ${what}`)
  }
  /** One that cannot be pressed is told with the others: the rest is still measured. */
  const step = (name, does) => test.step(name, async () => {
    const was = await count()
    try { await does() } catch (error) { wrong.push(`${name}: ${String(error.message).split('\n').slice(0, 3).join(' ')} MADE ${JSON.stringify(await since(was))}`) }
  })
  const is = await things(page), bar = (kind) => page.locator(`[data-thing-bar="${kind}"]`), closed = async (query) => { await expect(page.locator(query)).toHaveCount(0); await there('again afterward') }

  for (const what of ['words', 'shape', 'page']) await step(what, () => choose(what, is[what]))
  await step('Swap', async () => {
    await choose('drawing', is.drawing)
    const was = await count()
    await press(bar('drawing').getByRole('button', { name: /^Swap/ }))
    await expect(page.locator(PARTS.swaps)).toBeVisible({ timeout: SOON })
    await rests('Swap', was, { swaps: 1, bars: 0 })
    await (phone ? press(page.locator('#sb-sheet-swap').getByRole('button', { name: 'Close' })) : page.keyboard.press('Escape'))
    await closed(PARTS.swaps)
  })
  await step('Cut out', async () => {
    await choose('photo', is.photo)
    const was = await count()
    if (phone) { await press(bar('photo').getByRole('button', { name: 'More' })); await press(page.locator('[data-thing-row="cut-out"]')) } else await press(page.locator('[data-thing-cut-out]'))
    await expect(page.locator(PARTS.cutOuts)).toBeVisible({ timeout: SOON })
    await rests('Cut out', was, { cutOuts: 1 })
    await press(page.locator(PARTS.cutOuts).getByRole('button', { name: 'Close' }))
    await closed(PARTS.cutOuts)
  })
  await step('Crop', async () => {
    await choose('photo again', is.photo)
    const was = await count()
    if (phone) { await press(bar('photo').getByRole('button', { name: 'Crop' })); await press(page.locator('[data-thing-row="by-hand"]')) } else await press(page.locator('[data-thing-crop]'))
    await expect(page.locator(PARTS.crops)).toBeVisible({ timeout: SOON })
    await rests('Crop', was, { crops: 1 })
    await press(page.locator('[data-crop-mirror]'))
    await expect(page.locator('[data-crop-mirror]')).toHaveAttribute('aria-pressed', 'true')
    await press(page.locator('[data-crop-keep]'))
    await expect.poll(() => page.evaluate((id) => window.slate.v2.getNode(id).options.imageCrop?.flipX ?? false, is.photo), 'the photo is mirrored').toBe(true)
    await closed(PARTS.crops)
    await rests('after Crop', await count(), {})
  })
  console.log(`MEASURED ${width}: could not be done: ${JSON.stringify(wrong)}`)
  expect(wrong).toEqual([])
  expect(errors).toEqual([])
  await context.close()
})
