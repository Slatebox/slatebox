// A page of a design changed by talking, in a browser: what is selected as a tag, the sentences to try, changes that land at once with
// Undo and a slider, three beside the page to choose from, new pages that wait for Keep, the check, the file, and the bars of a
// photo and of a drawing. Against a running app whose design switch is on (SLATEBOX_DESIGN=1):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test design-talk.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps a picture of each. No agent is called: what needs one is answered by a stand-in here, or by the ready-made designs.
import { deflateSync, crc32 } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
const desk = (width, height) => ({ viewport: { width, height } })
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const WORDS = 'Wren and Otis, September 18, in the orchard'
test.use({ viewport: { width: 1440, height: 900 }, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(240000)

let designs = null
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage()
  await page.goto(ORIGIN + '/new')
  await page.waitForFunction(() => window.Meteor?.settings?.public, null, { timeout: 60000 })
  designs = await page.evaluate(() => window.Meteor.settings.public.design?.on === true)
  await page.close()
})
test.beforeEach(() => { test.skip(!designs, 'designs are off here') })

const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png` }) } }
const errorsOf = (page) => { const list = []; page.on('pageerror', (e) => list.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && /photo/i.test(m.text())) console.log(`page said: ${m.text().slice(0, 400)}`) }); page.on('response', async (r) => { if (/sbupload\/photo/.test(r.url())) console.log(`photo sent: ${r.status()} ${(await r.text().catch(() => '')).slice(0, 200)}`) }); return list }
const notes = (page) => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => ({ id: o.id, text: o.text ?? '', page: o.page ?? null, pageId: o.pageId ?? null, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height, size: Number(o.fontSize), fill: o.backgroundColor, drawing: Boolean(o.svgContent), art: JSON.stringify([o.svgContent ?? '', o.artwork?.tokens ?? null]), image: o.image ?? '', crop: o.imageCrop ?? null, slot: o.slot ?? null })))
// (what is only shown, beside the page, is a preview: its ids say so)
const SHOWN = /^preview-/
const pagesOf = async (page) => (await notes(page)).filter((n) => n.page && !SHOWN.test(n.id))
const fills = (all) => all.map((n) => `${n.id} ${n.fill}`).sort().join()
const select = (page, id) => page.evaluate((one) => { const v2 = window.slate.v2; v2.selectNodes([v2.getAllNodes().find((n) => n.options.id === one)]) }, id)
const box = (page) => page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
const say = async (page, text) => { await box(page).fill(text); await box(page).press('Enter') }
/** Whether all of a page is on the canvas and not under its edge: the first one that is only shown, unless one is named. */
const wholeInSight = (page, id = null) => page.evaluate((one) => {
  const v2 = window.slate.v2, o = v2.getAllNodes().map((n) => n.options).find((n) => n.page && (one ? n.id === one : /^preview-/.test(n.id)))
  const x = o.x ?? o.xPos, y = o.y ?? o.yPos, from = v2.worldToClient({ x, y }), to = v2.worldToClient({ x: x + o.width, y: y + o.height }), r = v2.element.getBoundingClientRect()
  return from.x >= r.left - 1 && from.y >= r.top - 1 && to.x <= r.right + 1 && to.y <= r.bottom + 1
}, id)
const history = (page) => page.locator('[data-conversation-history]')
const wideOfPage = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** A finished design in their words, open on its slate, with Ask Slatebox beside it. */
async function opened(page, kind = 'invitation', words = WORDS, starter = null) {
  await page.goto(`${ORIGIN}/new?make=${kind}`)
  const field = page.locator('textarea[data-first-text]')
  await expect(field).toBeVisible({ timeout: 60000 })
  await field.fill(words)
  const card = starter ? page.locator(`[data-make-starter="${starter}"]`) : page.locator('[data-make-starter]').first()
  await expect(card).toBeEnabled({ timeout: 30000 })
  await card.click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 90000 })
  await expect(page.locator('#slateCanvas svg[viewBox]').first()).toBeVisible({ timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes?.().some((n) => n.options.page), null, { timeout: 60000 })
  if (!(await box(page).isVisible())) await page.locator('[data-conversation-toggle]').first().click()
  await expect(box(page)).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(1200)
  const all = await notes(page), front = all.find((n) => n.page)
  return { all, front, words: all.filter((n) => n.pageId === front.id && n.text.trim()).sort((a, b) => b.size - a.size) }
}

for (const [name, view] of [['1440', desk(1440, 900)], ['1024', desk(1024, 768)], ['390', phone]]) for (const colorScheme of ['light', 'dark']) {
  test(`what is selected is a tag, with sentences to try, at ${name}, ${colorScheme}`, async ({ browser }) => {
    const context = await browser.newContext({ ...view, colorScheme }), page = await context.newPage(), errors = errorsOf(page)
    await page.addInitScript((mode) => window.localStorage.setItem('mui-mode', mode), colorScheme)
    const { front, words, all } = await opened(page), pages = all.filter((n) => n.page).length
    await shot(page, `talk-open-${name}-${colorScheme}`)
    await select(page, front.id)
    const about = page.locator('[data-design-about]')
    await expect(about.locator('[data-design-tag="page"]')).toBeVisible({ timeout: 30000 })
    expect(await about.locator('[data-design-sentence]').count()).toBeGreaterThanOrEqual(3)
    // on a phone the conversation has the lower half: the tag and its sentences stand in for the bar, and the whole page is in sight
    if (name === '390') { await expect(page.locator('[data-page-bar]')).toBeHidden(); await expect.poll(() => wholeInSight(page, front.id)).toBe(true) }
    await shot(page, `talk-page-${name}-${colorScheme}`)
    await select(page, words[0].id)
    await expect(about.locator('[data-design-tag="words"]')).toBeVisible()
    // the bar of the words stands off the page: what is being changed stays in sight
    const offPage = () => page.evaluate((id) => {
      const v2 = window.slate.v2, o = v2.getAllNodes().map((n) => n.options).find((n) => n.id === id), y = o.y ?? o.yPos, bar = document.querySelector('.sb-style-bar').getBoundingClientRect()
      return bar.height > 0 && (bar.bottom <= v2.worldToClient({ x: 0, y }).y || bar.top >= v2.worldToClient({ x: 0, y: y + o.height }).y)
    }, front.id)
    if (name !== '390') {
      await expect.poll(offPage).toBe(true)
      const map = page.locator('#slateCanvas .slateboxjs-birdseye'), bar = await page.locator('.sb-style-bar').boundingBox()
      if (await map.isVisible()) expect((await map.boundingBox()).x).toBeGreaterThanOrEqual(bar.x + bar.width)
    }
    await shot(page, `talk-words-${name}-${colorScheme}`)
    // an exact change lands at once, with Undo and how much
    await say(page, 'bigger')
    await expect(page.locator('[data-design-undo]')).toBeVisible({ timeout: 30000 })
    await expect.poll(async () => (await notes(page)).find((n) => n.id === words[0].id).size).toBeGreaterThan(words[0].size)
    await shot(page, `talk-slider-${name}-${colorScheme}`)
    const now = (await notes(page)).find((n) => n.id === words[0].id).size
    const slider = page.locator('[data-design-slider] input[type="range"]')
    await slider.focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => (await notes(page)).find((n) => n.id === words[0].id).size).toBeGreaterThan(now)
    await page.locator('[data-design-undo]').click()
    await expect.poll(async () => (await notes(page)).find((n) => n.id === words[0].id).size).toBe(words[0].size)
    await expect(history(page)).toContainText('Back as it was.')
    // a matter of taste: three beside the page
    const before = fills(await notes(page))
    await select(page, front.id)
    await say(page, 'try some other colors')
    await expect(page.locator('[data-design-take]')).toHaveCount(3, { timeout: 30000 })
    // on a phone the one that is marked is the one in view, however soon after the press it came
    if (name === '390') await expect.poll(() => page.evaluate(() => { const v2 = window.slate.v2, o = v2.getAllNodes().map((n) => n.options).find((n) => /^preview-/.test(n.id) && n.page), at = v2.worldToClient({ x: o.x ?? o.xPos, y: o.y ?? o.yPos }); return at.x >= 0 && at.x < 390 })).toBe(true)
    await page.waitForTimeout(400)
    await shot(page, `talk-takes-${name}-${colorScheme}`)
    expect(await pagesOf(page)).toHaveLength(pages)
    // by keyboard: the second, and use it
    await page.locator('[data-design-take][tabindex="0"]').focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('[data-design-take]').nth(1)).toHaveAttribute('aria-checked', 'true')
    await shot(page, `talk-second-${name}-${colorScheme}`)
    await page.locator('[data-design-use]').click()
    await expect(page.locator('[data-design-others]')).toBeVisible({ timeout: 30000 })
    await expect(page.locator('[data-design-take]')).toHaveCount(0)
    await shot(page, `talk-landed-${name}-${colorScheme}`)
    await page.locator('[data-design-undo]').click()
    await expect.poll(async () => fills(await notes(page))).toBe(before)
    expect(await wideOfPage(page)).toBeLessThanOrEqual(0)
    expect(errors).toEqual([])
    await context.close()
  })
}

test('new pages wait for Keep, and one press takes them off again', async ({ page }) => {
  const errors = errorsOf(page)
  const { front, all } = await opened(page), had = all.filter((n) => n.page).map((n) => n.id)
  await select(page, front.id)
  await say(page, 'a post of this')
  await expect(page.locator('[data-design-keep]')).toBeVisible({ timeout: 30000 })
  expect(await pagesOf(page)).toHaveLength(had.length)
  expect(await wholeInSight(page)).toBe(true)
  await shot(page, 'talk-keep-1440')
  await page.locator('[data-design-keep]').click()
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 30000 }).toBe(had.length + 1)
  const post = (await pagesOf(page)).find((n) => !had.includes(n.id))
  expect([post.page.w, post.page.h]).toEqual([1080, 1350])
  // the new page is what is spoken about next
  await expect(page.locator('[data-design-tag="page"]')).toContainText('Post')
  await expect.poll(() => page.evaluate((id) => { // its bar at the foot, clear of the page
    const v2 = window.slate.v2, o = v2.getAllNodes().map((n) => n.options).find((n) => n.id === id), bar = document.querySelector('[data-page-bar]')?.getBoundingClientRect(), y = o.y ?? o.yPos
    return Boolean(bar?.height) && (bar.top >= v2.worldToClient({ x: 0, y: y + o.height }).y || bar.bottom <= v2.worldToClient({ x: 0, y }).y)
  }, post.id)).toBe(true)
  await shot(page, 'talk-kept-1440')
  await page.locator('[data-design-undo]').click()
  await expect.poll(async () => (await pagesOf(page)).length).toBe(had.length)
  expect(errors).toEqual([])
})

test('ready to print, and the file: each a card under the reply', async ({ page }) => {
  const errors = errorsOf(page)
  const { front } = await opened(page)
  await select(page, front.id)
  await say(page, 'is it ready to print?')
  await expect(page.locator('[data-chat-card="design-check"]')).toBeVisible({ timeout: 30000 })
  await expect(page.locator('[data-page-findings]')).toBeVisible({ timeout: 30000 })
  await shot(page, 'talk-check-1440')
  await say(page, 'send it to me as a PDF')
  const file = page.locator('[data-chat-card="design-file"]')
  await expect(file).toBeVisible({ timeout: 30000 })
  await shot(page, 'talk-file-1440')
  const [got] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), file.locator('[data-design-download]').click()])
  expect(got.suggestedFilename()).toMatch(/\.pdf$/)
  expect(errors).toEqual([])
})

test('a drawing has its own few buttons, and its colors are one press', async ({ page }) => {
  const errors = errorsOf(page)
  const { all, front } = await opened(page)
  const drawing = all.filter((n) => n.pageId === front.id && n.drawing && !n.text.trim()).sort((a, b) => b.width * b.height - a.width * a.height)[0]
  test.skip(!drawing, 'the first design has no drawing')
  await select(page, drawing.id)
  const bar = page.locator('[data-thing-bar="drawing"]')
  await expect(bar).toBeVisible({ timeout: 30000 })
  await shot(page, 'thing-drawing-1440')
  await bar.getByRole('button', { name: /^Colors/ }).click()
  await expect(page.locator('[data-thing-panel="colors"]')).toBeVisible()
  await shot(page, 'thing-colors-1440')
  await page.locator('.sb-thing-chip').first().click()
  await expect.poll(async () => (await notes(page)).find((n) => n.id === drawing.id).art).not.toBe(drawing.art)
  await page.keyboard.press('Escape')
  await bar.getByRole('button', { name: 'More' }).click()
  await shot(page, 'thing-more-1440')
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

/** A plain picture of one color, as a PNG a browser opens. */
function png(width, height) {
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out }
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x8a)])
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0))])
}
const PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067"><rect width="1600" height="1067" fill="#8fc3d9"/><rect y="700" width="1600" height="367" fill="#4f7d4a"/><circle cx="1180" cy="260" r="110" fill="#ffd45e"/><ellipse cx="620" cy="720" rx="230" ry="170" fill="#8a4b2a"/><circle cx="820" cy="560" r="120" fill="#8a4b2a"/><circle cx="855" cy="540" r="16" fill="#1c1c1c"/></svg>'
for (const [name, view] of [['1440', desk(1440, 900)], ['390', phone]]) test(`a photo: swapped, cropped by hand and by words, at ${name}`, async ({ browser }) => {
  const context = await browser.newContext(view), page = await context.newPage(), errors = errorsOf(page)
  await page.route('**/files/e2e-photo.svg', (route) => route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }))
  await page.route('**/sbupload/photo', (route) => route.fulfill({ json: { ok: true, url: '/files/e2e-photo.svg', width: 1600, height: 1067 } }))
  const { front } = await opened(page)
  await select(page, front.id)
  await say(page, 'add my photo')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), page.locator('[data-chat-card="photos"] button, [data-photos-choose]').first().click()])
  await chooser.setFiles({ name: 'dog.png', mimeType: 'image/png', buffer: png(300, 200) })
  await expect.poll(async () => (await notes(page)).filter((n) => n.image).length, { timeout: 30000 }).toBe(1)
  const photo = (await notes(page)).find((n) => n.image)
  await select(page, photo.id)
  const bar = page.locator('[data-thing-bar="photo"]')
  await expect(bar).toBeVisible({ timeout: 30000 })
  if (name === '390') await expect(page.locator('[data-photo-words]')).toHaveCount(0) // what it shows is asked once the conversation is closed
  await shot(page, `thing-photo-${name}`)
  if (name === '1440') {
    await page.locator('[data-thing-crop]').click()
    const cropping = page.locator('[data-crop-bar]')
    await expect(cropping).toBeVisible({ timeout: 30000 })
    await cropping.locator('input[aria-label="How close"]').fill('2')
    await shot(page, `thing-cropping-${name}`)
    await page.locator('[data-crop-keep]').click()
    await expect(cropping).toHaveCount(0)
    await expect.poll(async () => (await notes(page)).find((n) => n.id === photo.id).crop?.w ?? 1).toBeLessThan(0.6)
    await expect(bar).toBeVisible()
    await shot(page, `thing-cropped-${name}`)
  } else {
    await bar.getByRole('button', { name: 'Crop' }).tap()
    await shot(page, `thing-crop-sheet-${name}`)
    await page.locator('.sb-sheet-close').tap()
  }
  await select(page, photo.id)
  if (!(await box(page).isVisible())) await page.locator('[data-conversation-toggle]').first().click()
  const was = (await notes(page)).find((n) => n.id === photo.id).crop?.w ?? 1
  await say(page, 'crop it closer')
  await expect.poll(async () => (await notes(page)).find((n) => n.id === photo.id).crop?.w ?? 1, { timeout: 30000 }).toBeLessThan(was)
  await expect(page.locator('[data-design-slider]')).toContainText('Closer')
  await shot(page, `talk-crop-${name}`)
  expect(errors).toEqual([])
  await context.close()
})

for (const [name, view] of [['1440', desk(1440, 900)], ['390', phone]]) test(`"swap it for another" said about a photo: the new one takes its place, ${name}`, async ({ browser }) => {
  const context = await browser.newContext(view), page = await context.newPage(), errors = errorsOf(page)
  let sent = 0
  await page.route('**/files/e2e-photo-*.svg', (route) => route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: /-1\./.test(route.request().url()) ? PHOTO : PHOTO.replace('#8fc3d9', '#e8a06a') }))
  await page.route('**/sbupload/photo', (route) => { sent += 1; return route.fulfill({ json: { ok: true, url: `/files/e2e-photo-${sent}.svg`, width: 1600, height: 1067 } }) })
  const { front } = await opened(page)
  const photos = () => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => o).filter((o) => o.image).map((o) => ({ id: o.id, image: o.image, x: Math.round(o.x ?? o.xPos), y: Math.round(o.y ?? o.yPos), width: Math.round(o.width), height: Math.round(o.height), shape: o.shape ?? null, mirrored: Boolean(o.imageCrop?.flipX) })))
  const choose = async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), page.locator('[data-chat-card="photos"] button').last().click()])
    await chooser.setFiles({ name: 'dog.png', mimeType: 'image/png', buffer: png(300, 200) })
    return chooser.isMultiple()
  }
  await select(page, front.id)
  await say(page, 'add my photo')
  expect(await choose(), 'photos to add').toBe(true)
  await expect.poll(async () => (await photos()).length, { timeout: 30000 }).toBe(1)
  await select(page, (await photos())[0].id)
  if (!(await box(page).isVisible())) await page.locator('[data-conversation-toggle]').first().click()
  await say(page, 'put the photo in a circle')
  await expect.poll(async () => (await photos())[0].shape, { timeout: 30000 }).toBe('circle')
  await say(page, 'mirror it')
  await expect.poll(async () => (await photos())[0].mirrored, { timeout: 30000 }).toBe(true)
  await page.waitForTimeout(1500) // it moves to the middle of its old place
  const [was] = await photos(), cards = await page.locator('[data-chat-card="photos"]').count()
  await say(page, 'swap it for another')
  await expect(page.locator('[data-chat-card="photos"]')).toHaveCount(cards + 1, { timeout: 30000 })
  await expect(page.locator('[data-chat-card="photos"]').last()).toContainText('takes the place of the one you have')
  await shot(page, `talk-swap-photo-${name}`)
  expect(await choose(), 'one photo').toBe(false)
  await expect.poll(async () => (await photos())[0].image, { timeout: 30000 }).not.toBe(was.image)
  await page.waitForTimeout(1200)
  expect(await photos(), 'the same note, circle and mirror, with another picture').toEqual([{ ...was, image: expect.stringContaining('e2e-photo-2') }])
  await shot(page, `talk-swapped-photo-${name}`)
  await page.evaluate(() => window.slate.v2.undo())
  await expect.poll(photos, 'one Undo').toEqual([was])
  expect(errors).toEqual([])
  await context.close()
})

test('with no agent on, another look is ready-made ones to choose from, and a board asked for beside a page is a board', async ({ page }) => {
  const errors = errorsOf(page)
  const { front, all } = await opened(page)
  // a server with no agent on, as a Slatebox run without a key answers
  await page.evaluate(() => { const real = window.Meteor.callAsync.bind(window.Meteor); window.Meteor.callAsync = (method, ...args) => (/\.preview$/.test(method) ? Promise.reject(Object.assign(new Error('off'), { error: 'ai-unavailable', reason: 'No agent is on here.' })) : real(method, ...args)) })
  await say(page, 'a birthday invitation for Mina, turning six, on Saturday at 2')
  await expect(page.locator('[data-design-choice]')).toBeVisible({ timeout: 60000 })
  await shot(page, 'talk-ready-1440')
  await page.locator('[data-design-drop]').click()
  await expect(history(page)).toContainText('Nothing on your slate changed')
  expect((await notes(page)).length).toBe(all.length)
  await select(page, front.id)
  await say(page, 'make a retro board for our sprint')
  await page.waitForTimeout(4000)
  await expect(page.locator('[data-design-choice], [data-design-done]')).toHaveCount(0)
  await shot(page, 'talk-retro-1440')
  expect(errors).toEqual([])
})

for (const [name, view] of [['1440', desk(1440, 900)], ['390', phone]]) test(`three by the agent (a stand-in here) come one after another and stand side by side, at ${name}`, async ({ browser }) => {
  const context = await browser.newContext(view), page = await context.newPage(), errors = errorsOf(page)
  const { all } = await opened(page), pages = all.filter((n) => n.page).length
  // the server's part, answered here: three takes of the page that is there, each in its own colors, one more at every look
  await page.evaluate(() => {
    const real = window.Meteor.callAsync.bind(window.Meteor)
    const take = (n, name, paper) => {
      const all = window.slate.v2.getAllNodes().map(({ options }) => { const { x, y, ...o } = JSON.parse(JSON.stringify(options)); return { ...o, xPos: x ?? o.xPos, yPos: y ?? o.yPos } }), front = all.find((o) => o.page)
      const x = front.xPos + 5000 + n * (front.width + 60), dx = x - front.xPos, id = (was) => `t${n}-${was}`
      const nodes = all.filter((o) => o.id === front.id || o.pageId === front.id).map((o) => ({ options: { ...o, id: id(o.id), ...(o.pageId && { pageId: id(front.id) }), groupId: `t${n}`, xPos: o.xPos + dx, ...(o.id === front.id && { backgroundColor: paper }) } }))
      return { n, name, also: [], ours: 'are getting married', left: [], labels: [], canvas: { nodes, links: [], design: { x, y: front.yPos, width: front.width, height: front.height } } }
    }
    const takes = [take(1, 'Under the tree', '#f7efe2'), take(2, 'Big letters', '#dfe9d8'), take(3, 'Rows from above', '#f3d9d2')]
    window.Meteor.callAsync = async (method, ...args) => {
      if (/\.preview$/.test(method)) return { run: true, id: 'stand-in', title: 'invitation', step: 'idea' }
      if (/\.designStop$/.test(method)) return true
      if (!/\.designProgress$/.test(method)) return real(method, ...args)
      await new Promise((resolve) => setTimeout(resolve, 1500))
      const seen = args[2] ?? 0
      return seen >= 3 ? { state: 'choose', step: 'look', n: 3 } : { state: seen >= 2 ? 'choose' : 'running', step: 'draw', n: seen + 1, takes: [takes[seen]] }
    }
  })
  await say(page, 'a wedding invitation for Ana and Luis, May 3, at the lake house')
  await expect(page.locator('[data-design-take]').first()).toBeVisible({ timeout: 30000 })
  await shot(page, `talk-making-${name}`)
  await expect(page.locator('[data-design-take]')).toHaveCount(3, { timeout: 30000 })
  await expect(page.locator('[data-design-use]')).toBeEnabled({ timeout: 30000 })
  await expect(history(page)).toContainText('Which one?')
  await expect.poll(() => wholeInSight(page), 'the marked one, all of it').toBe(true)
  await shot(page, `talk-three-${name}`)
  expect(await pagesOf(page)).toHaveLength(pages)
  await say(page, 'make the names red')
  await expect(history(page)).toContainText('Choose one first')
  expect(errors).toEqual([])
  await context.close()
})
