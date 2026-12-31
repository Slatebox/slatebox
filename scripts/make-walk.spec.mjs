// The whole way from "What should we make?" to a file, walked as people walk it: said, picked and asked for on a full slate; two
// people on one flyer; one design to three sizes; every row of the design table (api/common/design/table.mjs) by hand and by
// chat; a guest with nothing to a downloaded file; and boards, talks and courses started as before. The agent is a stand-in
// (make-walk-model.mjs) behind the server's own AI connection, so all of the server's part runs: the steps, the run, Keep.
//   cd scripts && SLATEBOX_ORIGIN=... SLATEBOX_MONGO=<url> SLATEBOX_DRIVER=<the build's mongodb package> npx playwright test make-walk.spec.mjs [--browser=webkit]
// SLATEBOX_WIDTH=390 walks it on a phone. SLATEBOX_SHOTS=<folder> keeps a picture of each step (SLATEBOX_SHARP=2: twice as sharp). Needs settings.design.on, design.steps
// on for everyone, design.templates false (these are the drawn ones; finished pages are walked in design-ready.spec.mjs) and the
// stand-in as ai.use.default; with designs off only the last test runs.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { DESIGN_ACTIONS } from '../web/app/imports/api/common/design/table.mjs'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
const PHONE = process.env.SLATEBOX_WIDTH === '390'
const VIEW = PHONE ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: Number(process.env.SLATEBOX_SHARP) || 1 }
const WORDS = 'Wren and Otis, September 18, in the orchard'
const TAG = PHONE ? '390' : '1440'
test.use({ ...VIEW, acceptDownloads: true, actionTimeout: 30000, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(900000)

let designs = null
test.beforeAll(async ({ browser }) => {
  test.setTimeout(240000)
  const page = await browser.newPage()
  await page.goto(ORIGIN + '/new')
  await page.waitForFunction(() => window.Meteor?.settings?.public, null, { timeout: 200000 })
  designs = await page.evaluate(() => window.Meteor.settings.public.design?.on === true)
  await page.close()
})

// ---- the page ------------------------------------------------------------------------------------------------------------
const shot = async (page, name, wait = 500) => { if (SHOTS) { await page.waitForTimeout(wait); await page.screenshot({ path: `${SHOTS}/${name}-${TAG}.png` }) } }
const errorsOf = (page) => { const list = []; page.on('pageerror', (e) => list.push(e.message)); return list }
const press = (locator, options) => (PHONE ? locator.tap(options) : locator.click(options))
const raw = (page) => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => ({ ...JSON.parse(JSON.stringify(o)), x: o.x ?? o.xPos, y: o.y ?? o.yPos })))
const mine = async (page) => (await raw(page)).filter(({ id }) => !/^preview-/.test(id))
const pagesOf = async (page) => (await mine(page)).filter((o) => o.page)
const round = (n) => Math.round(Number(n) || 0)
/** Everything a person sees of the slate, as words to compare. */
const seen = async (page) => (await mine(page)).map((o) => JSON.stringify([o.id, round(o.x), round(o.y), round(o.width), round(o.height), round(o.rotationAngle ?? o.rotate?.rotationAngle), o.text, o.fontFamily, round(o.fontSize), o.fontWeight, o.fontStyle, o.textTransform, o.letterSpacing, o.fontColor ?? o.foregroundColor, o.backgroundColor, o.opacity, o.image, o.imageCrop, o.artwork?.tokens, String(o.svgContent ?? '').length, o.groupId, o.isLocked, o.page, o.pageId])).sort().join('\n')
const field = (page) => page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
const history = (page) => page.locator('[data-conversation-history]')
const openAsk = async (page) => { if (!(await field(page).isVisible())) await press(page.locator('[data-conversation-toggle]').first()); await expect(field(page)).toBeVisible({ timeout: 30000 }) }
// on a phone a design that was kept has the screen (Canvas.jsx giveScreen), once it is finished: what was said about it is there when
// Ask Slatebox is opened again
const taken = async (page, timeout = 60000) => {
  await expect(page.locator('[data-design-choice]')).toHaveCount(0, { timeout })
  const done = page.locator('[data-design-done]')
  if (PHONE) await expect.poll(async () => (await done.isVisible()) || !(await field(page).isVisible()), { timeout }).toBe(true)
  if (PHONE && !(await done.isVisible())) { await page.waitForTimeout(1200); await openAsk(page) }
  await expect(done).toBeVisible({ timeout })
}
const closeAsk = async (page) => { const shut = page.locator('aside[aria-label="Ask Slatebox"]').getByRole('button', { name: /^Close/ }).first(); if (await shut.isVisible()) await press(shut) }
const where = (page, id) => mine(page).then((all) => all.find((o) => o.id === id))
const say = async (page, text) => { await openAsk(page); await expect(field(page)).toBeEnabled({ timeout: 90000 }); await field(page).fill(text); await field(page).press('Enter') }
const select = (page, ...ids) => page.evaluate((list) => { const v2 = window.slate.v2; v2.selectNodes(list.map((id) => v2.getNode(id)).filter(Boolean)) }, ids)
/** The view on one page, as a person has it who works on that page. */
const look = (page, id) => page.evaluate((one) => { const v2 = window.slate.v2, o = v2.getNode(one)?.options; if (o) v2.fitToWidth({ x: (o.x ?? o.xPos) - 150, y: (o.y ?? o.yPos) - 90, width: o.width + 300, height: o.height + 180 }, 0, 1) }, id)
const settle = (page) => page.waitForTimeout(700)
const onCanvas = async (page) => {
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await expect(page.locator('#slateCanvas svg[viewBox]').first()).toBeVisible({ timeout: 120000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes, null, { timeout: 60000 })
}
const quiet = async (page) => { const ok = page.getByRole('button', { name: 'Got it' }).first(); if (await ok.isVisible().catch(() => false)) await press(ok).catch(() => {}) }
/** A guest becomes a person with a confirmed address, as signing up makes them (this app's own local database). */
async function member(page, name = 'Rosa Lind') {
  await page.waitForFunction(() => window.Meteor?.userId?.(), null, { timeout: 60000 })
  const id = await page.evaluate(() => window.Meteor.userId()), [firstName, lastName] = name.split(' ')
  execFileSync(process.execPath, ['-e', `const { MongoClient } = require(process.env.SLATEBOX_DRIVER); (async () => { const c = await MongoClient.connect(process.env.SLATEBOX_MONGO)
    await c.db().collection('users').updateOne({ _id: process.argv[1] }, { $set: { isAnonymous: false, emails: [{ address: process.argv[1].toLowerCase() + '@walk.invalid', verified: true }], 'profile.firstName': process.argv[2], 'profile.lastName': process.argv[3], 'profile.name': process.argv[2] + ' ' + process.argv[3] } }); await c.close() })()`, id, firstName, lastName])
  await page.waitForFunction(() => window.Meteor.user()?.isAnonymous === false, null, { timeout: 60000 })
}
/** A finished design in their words, picked at the door, on its slate; as a member when an agent is wanted. */
async function opened(page, { kind = 'invitation', words = WORDS, agent = true } = {}) {
  await page.goto(`${ORIGIN}/new?make=${kind}`)
  await expect(page.locator('textarea[data-first-text]')).toBeVisible({ timeout: 60000 })
  await page.locator('textarea[data-first-text]').fill(words)
  const card = page.locator('[data-make-starter]').first()
  await expect(card).toBeEnabled({ timeout: 30000 })
  await press(card)
  await onCanvas(page)
  await page.waitForFunction(() => window.slate.v2.getAllNodes().some((n) => n.options.page), null, { timeout: 60000 })
  if (agent) { await member(page); await page.waitForTimeout(2500); await page.reload(); await onCanvas(page); await page.waitForFunction(() => window.slate.v2.getAllNodes().some((n) => n.options.page), null, { timeout: 60000 }) }
  await quiet(page)
  await openAsk(page)
  await page.waitForTimeout(1200)
  const all = await mine(page), front = all.find((o) => o.page), parts = all.filter((o) => o.pageId === front.id)
  return { all, front, parts, words: parts.filter((o) => String(o.text ?? '').trim()).sort((a, b) => b.fontSize - a.fontSize), drawing: parts.filter((o) => o.svgContent && !String(o.text ?? '').trim()).sort((a, b) => b.width * b.height - a.width * a.height)[0] }
}
/** Whether a page is all on the canvas, or nearly. */
const inView = (page, id) => page.evaluate((one) => { const v2 = window.slate.v2, o = v2.getAllNodes().map((n) => n.options).find((n) => n.id === one), x = o.x ?? o.xPos, y = o.y ?? o.yPos, a = v2.worldToClient({ x, y }), b = v2.worldToClient({ x: x + o.width, y: y + o.height }), r = v2.element.getBoundingClientRect(); return a.x >= r.left - 1 && a.y >= r.top - 1 && b.x <= r.right + 1 && b.y <= r.bottom + 1 }, id)
const wideOfPage = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const takes = (page) => page.locator('[data-design-take]')
const three = async (page) => { await expect(takes(page)).toHaveCount(3, { timeout: 120000 }); await expect(page.locator('[data-design-use]')).toBeEnabled({ timeout: 60000 }) }

/** A plain picture, as a PNG a browser opens. */
function png(width, height) {
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out }
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8)
  const line = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x8a)])
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(line)))), chunk('IEND', Buffer.alloc(0))])
}
const PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067"><rect width="1600" height="1067" fill="#f0d9ae"/><circle cx="1220" cy="270" r="120" fill="#fff4d6"/><path d="M0 760Q500 640 1000 730T1600 700V1067H0Z" fill="#8fa765"/><path d="M0 880Q600 800 1600 860V1067H0Z" fill="#5f7d45"/><g fill="#3f5b33"><circle cx="300" cy="600" r="150"/><circle cx="640" cy="620" r="120"/><circle cx="960" cy="610" r="130"/></g><g fill="#5b3d27"><path d="M288 700h26v110h-26zM630 700h20v90h-20zM950 700h22v95h-22z"/></g></svg>'
/** The uploads go nowhere here: the photo is answered on the spot (no file store in this run). */
async function photos(page) {
  await page.route('**/files/walk-photo.svg', (route) => route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: PHOTO }))
  await page.route('**/sbupload/photo', (route) => route.fulfill({ json: { ok: true, url: '/files/walk-photo.svg', width: 1600, height: 1067 } }))
}
async function addPhoto(page, button) {
  const before = (await mine(page)).filter((o) => o.image).length
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), press(button)])
  await chooser.setFiles({ name: 'orchard.png', mimeType: 'image/png', buffer: png(300, 200) })
  await expect.poll(async () => (await mine(page)).filter((o) => o.image).length, { timeout: 30000 }).toBeGreaterThanOrEqual(Math.max(1, before))
  return (await mine(page)).filter((o) => o.image).at(-1)
}

// ---- the wedding invitation, three ways in ---------------------------------------------------------------------------------
test('invitation: said at the door, and three are drawn to choose from', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  await page.addInitScript(() => { const look = () => { if (/A teammate updated this drawing/.test(document.body?.innerText ?? '')) window.sawTeammate = true; requestAnimationFrame(look) }; look() })
  await page.goto(ORIGIN + '/new?empty=1')
  await onCanvas(page)
  await member(page)
  await page.goto(ORIGIN + '/new')
  const text = page.locator('textarea[data-first-text]')
  await expect(text).toBeVisible({ timeout: 60000 })
  await quiet(page)
  await shot(page, 'said-0-door', 1500)
  await text.pressSequentially(`A wedding invitation for ${WORDS}`, { delay: 12 })
  await expect(page.locator('[data-make="invitation"][data-make-on]')).toBeVisible()
  await shot(page, 'said-1-typed')
  await text.press('Enter')
  await onCanvas(page)
  await expect(takes(page).first()).toBeVisible({ timeout: 120000 })
  await quiet(page)
  await shot(page, 'said-2-first')
  await three(page)
  expect(await page.evaluate(() => window.slate.v2.getAllNodes().filter((n) => /^preview-.*-w1$/.test(n.options.id)).map((n) => n.textElement.node.querySelectorAll('tspan').length)), 'the names break where the design breaks them, in its own letters from the first').toEqual([3, 1, 1])
  await shot(page, 'said-3-three', 1500)
  expect(await wideOfPage(page)).toBeLessThanOrEqual(0)
  await press(takes(page).nth(1))
  await shot(page, 'said-4-second', 900)
  await press(page.locator('[data-design-use]'))
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 120000 }).toBe(1)
  await expect(takes(page)).toHaveCount(0)
  const [made] = await pagesOf(page)
  await expect.poll(() => inView(page, made.id), 'the page they chose is in sight').toBe(true)
  const words = (await mine(page)).map((o) => o.text).join(' ')
  for (const one of [/Wren/, /Otis/, /September 18/, /orchard/i]) expect(words).toMatch(one)
  await expect(page.getByText('Wren and Otis, invitation', { exact: true }).first(), 'the slate is called what it is for').toBeVisible({ timeout: 30000 })
  expect(await page.evaluate(() => window.sawTeammate ?? false), 'their own design is never called a teammate\'s').toBe(false)
  await expect.poll(() => page.evaluate(() => [window.slate.options.name, window.slate.v2.options.name]), 'and so are its files').toEqual(['Wren and Otis, invitation', 'Wren and Otis, invitation'])
  await shot(page, 'said-5-done', 1500)
  // every part of it is a note of its own, and stays after a reload
  expect((await mine(page)).filter((o) => o.pageId === made.id).length).toBeGreaterThan(3)
  const names = (await mine(page)).filter((o) => o.pageId === made.id && o.text?.trim()).sort((x, y) => y.fontSize - x.fontSize)[0], held = () => page.evaluate(() => window.slate.v2.getSelectedNodes().map((n) => n.options.id))
  await select(page, names.id)
  expect(await held(), 'its words are pressed on their own').toEqual([names.id])
  await select(page, made.id)
  // all of it by saying so: the page's color, then every size, and only the new page is held after Keep
  await say(page, 'put it on dark blue')
  await expect.poll(async () => (await where(page, made.id)).backgroundColor, { timeout: 30000 }).not.toBe(made.backgroundColor)
  await shot(page, 'said-6-blue', 1500)
  await say(page, 'set it in Gloock')
  await expect.poll(async () => (await where(page, names.id)).fontFamily, { timeout: 30000 }).toBe('Gloock')
  await expect(page.locator('[data-design-tag="page"] [data-starter-page]'), 'the small picture of it is drawn in any font').toBeVisible()
  await shot(page, 'said-7-font', 1500)
  await say(page, 'a post, a story and a poster of this')
  await expect(page.locator('[data-design-keep]')).toBeVisible({ timeout: 60000 })
  await expect(page.locator('[data-page-bar]')).toBeHidden()
  await shot(page, 'said-8-waiting', 1500)
  await press(page.locator('[data-design-keep]'))
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 30000 }).toBe(4)
  await expect.poll(async () => (await held()).length, 'the first of the new pages, not all of them').toBe(1)
  await shot(page, 'said-9-kept', 1500)
  const was = await seen(page)
  await page.waitForTimeout(2500)
  await page.reload()
  await onCanvas(page)
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 60000 }).toBe(4)
  expect((await mine(page)).length).toBe(was.split('\n').length)
  expect(errors).toEqual([])
})

test('invitation: picked at the door, their words on it', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  await page.goto(ORIGIN + '/new')
  await expect(page.locator('[data-make="invitation"]')).toBeVisible({ timeout: 60000 })
  await quiet(page)
  await press(page.locator('[data-make="invitation"]'))
  await expect(page.locator('[data-make-starter]').first()).toBeEnabled({ timeout: 30000 })
  await shot(page, 'picked-1-asked', 1200)
  await page.locator('textarea[data-first-text]').pressSequentially(WORDS, { delay: 12 })
  await expect(page.locator('[data-starter-page]').first()).toContainText('Wren')
  // one of their own stands beside the finished ones, as large as they are
  const cards = await page.locator('[data-make-starter], [data-make-draw]').evaluateAll((all) => all.map((el) => { const box = el.getBoundingClientRect(); return [Math.round(box.width), Math.round(box.height)].join() }))
  expect(new Set(cards).size, cards.join(' ')).toBe(1)
  await shot(page, 'picked-2-words', 900)
  await press(page.locator('[data-make-starter]').first())
  await onCanvas(page)
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 60000 }).toBeGreaterThan(0)
  await expect(page.getByText('Wren and Otis, invitation', { exact: true }).first()).toBeVisible({ timeout: 30000 })
  await quiet(page)
  await shot(page, 'picked-3-open', 3000)
  expect(errors).toEqual([])
})

/** A slate full of a team's own notes. */
async function fullSlate(page, name = 'Rosa Lind') {
  await page.goto(ORIGIN + '/new?empty=1')
  await onCanvas(page)
  await member(page, name)
  const notes = ['Book the orchard', 'Ask about the barn', 'Chairs for 80', 'Call the band', 'Cider, not wine?', 'Lanterns in the trees', 'Who drives Nan?', 'Rain plan: the barn', 'Vows, two minutes each', 'Photos before four', 'Bread from Ember Row', 'Send invitations by June']
  const fills = ['#f6cf86', '#cfe3c7', '#f3c9b8', '#cfe0ee']
  await page.evaluate(({ notes, fills }) => {
    for (const [i, text] of notes.entries()) window.slate.v2.addNode({ id: `plan-${i}`, text, x: 200 + (i % 4) * 230, y: 200 + Math.floor(i / 4) * 150, width: 200, height: 120, shape: 'rectangle', backgroundColor: fills[i % 4], foregroundColor: '#1f3d33', fontSize: 18, borderWidth: 0 })
  }, { notes, fills })
  await expect.poll(async () => (await mine(page)).length, { timeout: 30000 }).toBe(notes.length)
  await page.evaluate(() => window.slate.v2.fitToWidth?.({ x: 160, y: 160, width: 980, height: 500 }, 0, 1))
  await page.waitForTimeout(2500)
}
test('invitation: asked for on a full slate, and not one note moves', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  await fullSlate(page)
  await quiet(page)
  await shot(page, 'full-0-slate')
  const before = await seen(page), had = before.split('\n').length
  await say(page, `make a wedding invitation for ${WORDS}`)
  await three(page)
  expect(await seen(page), 'nothing on the slate changes while they choose').toBe(before)
  await shot(page, 'full-1-three', 1500)
  await say(page, 'the second one')
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 120000 }).toBe(1)
  if (PHONE) await shot(page, 'full-2-page', 1800)
  await taken(page)
  await shot(page, 'full-2-done', 1800)
  const after = (await seen(page)).split('\n')
  for (const note of before.split('\n')) expect(after).toContain(note)
  // none of it lies on theirs
  const all = await mine(page), made = all.find((o) => o.page)
  for (const o of all.filter(({ id }) => id.startsWith('plan-'))) expect(o.x + o.width <= made.x || made.x + made.width <= o.x || o.y + o.height <= made.y || made.y + made.height <= o.y, o.id).toBe(true)
  await press(page.locator('[data-design-undo]'))
  await expect.poll(async () => (await mine(page)).length, { timeout: 30000 }).toBe(had)
  expect(await seen(page)).toBe(before)
  expect(errors).toEqual([])
})

// ---- a team's flyer, two people --------------------------------------------------------------------------------------------
test('a flyer with two people on it at once', async ({ page, browser }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  const { front, words } = await opened(page, { kind: 'flyer', words: 'Open day at Alder & Finch, October 8, four to eight' })
  const slateId = await page.evaluate(() => window.slate.v2.options.id)
  const { accessKey } = await page.evaluate((id) => window.Meteor.callAsync('slateAccess.configureLink', { slateId: id, type: 'unlisted', permission: 'EDIT' }), slateId)
  const context = await browser.newContext(VIEW), other = await context.newPage(), theirErrors = errorsOf(other)
  await other.goto(ORIGIN + '/new?empty=1')
  await onCanvas(other)
  await member(other, 'Bo Finch')
  await other.waitForTimeout(1500)
  await other.goto(`${ORIGIN}/canvas/${accessKey}`)
  await onCanvas(other)
  await quiet(other)
  const edit = other.getByRole('button', { name: /^(Edit|Join to edit)/ }).first()
  if (await edit.waitFor({ timeout: 15000 }).then(() => true, () => false)) { await press(edit).catch(() => {}); await other.waitForTimeout(2500) }
  await expect.poll(async () => (await pagesOf(other)).length, { timeout: 60000 }).toBeGreaterThan(0)
  // both at once: one asks for a larger headline while the other puts the page on another color
  await select(page, words[0].id)
  await select(other, front.id)
  await openAsk(other)
  await Promise.all([say(page, 'smaller'), say(other, 'put it on dark green')])
  await expect.poll(async () => (await where(other, words[0].id)).fontSize, { timeout: 30000, message: 'the words reach the other screen' }).toBeLessThan(words[0].fontSize)
  await expect.poll(async () => (await where(page, front.id)).backgroundColor, { timeout: 30000, message: 'and the color comes back' }).not.toBe(front.backgroundColor)
  await shot(page, 'team-1-owner', 900)
  await shot(other, 'team-2-other')
  // each takes back only their own
  await press(page.locator('[data-design-undo]')).catch(() => {})
  await page.waitForTimeout(1500)
  expect((await where(page, front.id)).backgroundColor, 'the other person’s color stays').not.toBe(front.backgroundColor)
  await expect.poll(async () => JSON.stringify((await mine(page)).map((o) => [o.id, round(o.x), round(o.width), round(o.fontSize), o.backgroundColor]).sort()) === JSON.stringify((await mine(other)).map((o) => [o.id, round(o.x), round(o.width), round(o.fontSize), o.backgroundColor]).sort()), { timeout: 30000, message: 'both screens show the same' }).toBe(true)
  expect(errors).toEqual([])
  expect(theirErrors).toEqual([])
  await context.close()
})

// ---- one design, three sizes -----------------------------------------------------------------------------------------------
test('one design to three sizes, asked for and pressed', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  const { front } = await opened(page, { agent: false }), had = (await pagesOf(page)).length, before = await seen(page)
  await select(page, front.id)
  await say(page, 'a post, a story and a poster of this')
  await expect(page.locator('[data-design-keep]')).toBeVisible({ timeout: 60000 })
  await expect(page.locator('[data-design-keep]')).toBeInViewport({ ratio: 0.95, timeout: 6000 }) // the whole button, on a phone too
  await shot(page, 'sizes-1-waiting', 1500)
  expect(await seen(page), 'nothing changes before Keep').toBe(before)
  await press(page.locator('[data-design-keep]'))
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 30000 }).toBe(had + 3)
  await shot(page, 'sizes-2-kept', 1500)
  const made = (await pagesOf(page)).slice(-3).map(({ page: p }) => `${p.w} x ${p.h} ${p.unit}`)
  expect(made).toEqual(['1080 x 1350 px', '1080 x 1920 px', '18 x 24 in'])
  // no words of any of them leave their page
  const all = await mine(page)
  for (const sheet of all.filter((o) => o.page)) for (const o of all.filter((one) => one.pageId === sheet.id && String(one.text ?? '').trim())) expect(o.x >= sheet.x - 2 && o.y >= sheet.y - 2 && o.x + o.width <= sheet.x + sheet.width + 2 && o.y + o.height <= sheet.y + sheet.height + 2, `${sheet.page.name}: ${o.text}`).toBe(true)
  await page.evaluate(() => { const v2 = window.slate.v2, pages = v2.getAllNodes().map((n) => n.options).filter((o) => o.page), x = (o) => o.x ?? o.xPos, y = (o) => o.y ?? o.yPos, left = Math.min(...pages.map(x)), top = Math.min(...pages.map(y)); v2.selectNodes([]); v2.fitToWidth({ x: left - 80, y: top - 160, width: Math.max(...pages.map((o) => x(o) + o.width)) - left + 160, height: Math.max(...pages.map((o) => y(o) + o.height)) - top + 320 }, 0, 1) })
  await shot(page, 'sizes-3-all', 1500)
  // the same by the page's bar: Size, Also as
  await closeAsk(page)
  await select(page, front.id)
  await press(page.locator('[data-page-bar]').getByRole('button', { name: PHONE ? 'Size' : /^Page size/ }))
  await press(page.locator('[data-page-also]'))
  await expect(page.locator('[data-design-keep]')).toBeVisible({ timeout: 60000 })
  await press(page.locator('[data-design-drop]'))
  await expect.poll(async () => (await pagesOf(page)).length).toBe(had + 3)
  expect(errors).toEqual([])
})

// ---- a guest, from nothing to a file -----------------------------------------------------------------------------------------
test('a guest goes from nothing to a file on their machine', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page), from = Date.now()
  await page.goto(ORIGIN + '/new')
  await expect(page.locator('[data-make="invitation"]')).toBeVisible({ timeout: 60000 })
  await page.locator('textarea[data-first-text]').fill(`an invitation for ${WORDS}`)
  await press(page.locator('[data-make="invitation"]'))
  await press(page.locator('[data-make-starter]').first())
  await onCanvas(page)
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 60000 }).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.Meteor.user()?.isAnonymous ?? true), 'nobody signed in').toBe(true)
  await quiet(page)
  if (PHONE) await closeAsk(page)
  await select(page, (await pagesOf(page))[0].id)
  const bar = page.locator('[data-page-bar]')
  await expect(bar).toBeVisible({ timeout: 30000 })
  await press(bar.getByRole('button', { name: /^Download/ }))
  await shot(page, 'guest-1-download', 900)
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), press(page.locator('[data-page-download]'))])
  const bytes = readFileSync(await file.path())
  expect(file.suggestedFilename()).toMatch(/^Wren-and-Otis-invitation.*\.pdf$/)
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  expect(bytes.length).toBeGreaterThan(20000)
  console.log(`[walk] a guest had ${file.suggestedFilename()} (${Math.round(bytes.length / 1024)} KB) ${Math.round((Date.now() - from) / 1000)} s after opening the page`)
  await shot(page, 'guest-2-done', 900)
  expect(errors).toEqual([])
})

// ---- the table ---------------------------------------------------------------------------------------------------------------
const done = { hand: new Map(), chat: new Map() }
/** Undo, until the slate is as it was. */
const back = async (page, was) => { await settle(page); for (let i = 0; i < 8 && (await seen(page)) !== was; i += 1) { await page.evaluate(() => window.slate.v2.undo()); await settle(page) } }
/** One row, once: what it does shows, it comes to what it should, and it is taken back. */
async function once(page, id, how, act, check, { undo = true } = {}) {
  await test.step(`${id}, ${how}`, async () => {
    const before = await mine(page), was = await seen(page)
    try {
      await act(before)
      if (check) await expect.poll(async () => { try { return (await check(await mine(page), before)) !== false } catch { return false } }, { timeout: 45000, message: `${id}, ${how}` }).toBe(true)
      if (undo) {
        await settle(page)
        for (let i = 0; i < 6 && (await seen(page)) !== was; i += 1) { await page.evaluate(() => window.slate.v2.undo()); await settle(page) }
        expect(await seen(page), `${id}, ${how}: one step back`).toBe(was)
      }
      done[how].set(id, 'ok')
    } catch (error) {
      done[how].set(id, String(error.message).split('\n')[0].slice(0, 200))
      await shot(page, `FAILED-${how}-${id}`)
      expect.soft(null, `${id}, ${how}: ${String(error.message).slice(0, 600)}`).toBe('ok')
      await page.keyboard.press('Escape')
      const drop = page.locator('[data-design-drop]')
      if (await drop.isVisible().catch(() => false)) await press(drop).catch(() => {})
      for (let i = 0; i < 8 && (await seen(page)) !== was; i += 1) { await page.evaluate(() => window.slate.v2.undo()); await settle(page) }
    }
  })
}
const inkOf = (o) => o.fontColor ?? o.foregroundColor
const of = (all, id) => all.find((o) => o.id === id)
const card = (page, name) => page.locator(`[data-chat-card="${name}"]`).last()
const report = (how) => console.log(`[walk] ${how} at ${TAG}: ${[...done[how].values()].filter((v) => v === 'ok').length} of ${done[how].size} ok${[...done[how]].filter(([, v]) => v !== 'ok').map(([id, v]) => `\n   ${id}: ${v}`).join('')}`)
test.afterAll(() => { for (const how of ['hand', 'chat']) if (done[how].size) { report(how); console.log(`[walk] not here, ${how}: ${DESIGN_ACTIONS.filter(({ id }) => !done[how].has(id)).map(({ id }) => id).join(', ') || 'none'}`) } })

test('by chat: every change to a page and what is on it', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  await photos(page)
  const { front, words, drawing } = await opened(page), top = words[0], small = words.at(-1)
  const chat = (id, ids, sentence, check, options) => once(page, id, 'chat', async () => { await look(page, front.id); await select(page, ...ids); await settle(page); await say(page, sentence) }, check, options)
  const taste = (id, ids, sentence, check) => chat(id, ids, sentence, async () => (await takes(page).count()) >= 2, { undo: false }).then(() => test.step(`${id}: one of them`, async () => {
    const was = await seen(page)
    await shot(page, `chat-${id}`, 1200)
    await expect(page.locator('[data-design-use]')).toBeEnabled({ timeout: 90000 })
    await press(page.locator('[data-design-use]'))
    await taken(page, 90000)
    await expect.poll(async () => (await seen(page)) !== was, { timeout: 30000 }).toBe(true)
    if (check) expect(await check(await mine(page))).not.toBe(false)
    await settle(page)
    for (let i = 0; i < 6 && (await seen(page)) !== was; i += 1) { await page.evaluate(() => window.slate.v2.undo()); await settle(page) }
    expect(await seen(page), `${id}: one step back`).toBe(was)
  }).catch((error) => { done.chat.set(id, `taking one: ${String(error.message).split('\n')[0].slice(0, 200)}`); expect.soft(null, `${id}: ${String(error.message).slice(0, 500)}`).toBe('ok') }))
  const F = [front.id], T = [top.id], D = [drawing.id]
  const keep = async () => { const button = page.locator('[data-design-keep]'); if (await button.isVisible()) await press(button) }
  await chat('size', F, 'make it square', async (all) => { await keep(); const p = of(all, front.id).page; return p.w === p.h })
  await chat('addPage', F, 'add a back', (all, was) => all.filter((o) => o.page).length === was.filter((o) => o.page).length + 1)
  await chat('copyPage', F, 'copy this page', (all, was) => all.length > was.length + 3)
  await chat('removePage', F, 'delete this page', async (all) => { await keep(); return !of(all, front.id) })
  // (pages of one design are the ones of one size: a second one first)
  const single = await seen(page), second = async (add) => { await select(page, front.id); await settle(page); await add(); await expect.poll(async () => (await pagesOf(page)).length, { timeout: 30000 }).toBe(3); await settle(page) }
  await second(() => say(page, 'add a back'))
  await chat('pageOrder', F, 'put this page second', (all, was) => JSON.stringify(all.filter((o) => o.page).map((o) => [o.id, o.page.index, round(o.x)])) !== JSON.stringify(was.filter((o) => o.page).map((o) => [o.id, o.page.index, round(o.x)])))
  await back(page, single)
  await chat('words', T, 'change it to "Wren & Otis"', (all) => all.some((o) => o.text === 'Wren & Otis'))
  await taste('rewrite', [small.id], 'shorter')
  await chat('addWords', F, 'add "Dinner to follow"', (all) => all.some((o) => o.text === 'Dinner to follow' && o.pageId === front.id))
  await shot(page, 'chat-addWords')
  await chat('font', T, 'set it in Gloock', (all) => /Gloock/.test(of(all, top.id).fontFamily))
  await chat('textSize', T, 'smaller', (all, was) => of(all, top.id).fontSize < of(was, top.id).fontSize)
  await chat('textStyle', T, 'all capitals', (all) => of(all, top.id).textTransform === 'uppercase' || of(all, top.id).text === top.text.toUpperCase())
  await chat('fitWords', T, 'make the words fit', async () => /\S/.test(await history(page).innerText()))
  await chat('color', T, 'make it red', (all, was) => inkOf(of(all, top.id)) !== inkOf(of(was, top.id)))
  await taste('colors', F, 'make it warmer')
  await taste('look', F, 'bolder')
  await chat('brand', F, 'use our brand', async () => /brand/i.test(await history(page).innerText()))
  await chat('background', F, 'put it on dark blue', (all, was) => of(all, front.id).backgroundColor !== of(was, front.id).backgroundColor)
  await chat('findPicture', F, 'find a picture of an orchard', async () => card(page, 'pictures').isVisible(), { undo: false })
  await shot(page, 'chat-findPicture')
  let photo = null
  await chat('ownPhoto', F, 'use our photo', async () => page.locator('[data-chat-card="photos"] button, [data-photos-choose]').last().isVisible(), { undo: false })
  photo = await addPhoto(page, page.locator('[data-chat-card="photos"] button, [data-photos-choose]').last())
  await shot(page, 'chat-ownPhoto', 900)
  const P = [photo.id]
  await chat('crop', P, 'crop it closer', (all, was) => (of(all, photo.id).imageCrop?.w ?? 1) < (of(was, photo.id).imageCrop?.w ?? 1))
  await chat('photoShape', P, 'put the photo in a circle', (all) => of(all, photo.id).shape === 'circle')
  await chat('mirror', P, 'mirror it', (all) => of(all, photo.id).imageCrop?.flipX === true)
  await chat('straighten', P, 'straighten it a little', (all) => of(all, photo.id).imageCrop?.rotate === 2)
  await chat('fillPage', P, 'fill the page with it', (all) => { const o = of(all, photo.id), p = of(all, front.id); return round(o.width) >= round(p.width) && round(o.height) >= round(p.height) })
  await chat('fade', P, 'fade it', (all) => Number(of(all, photo.id).opacity) < 1)
  await chat('swap', P, 'swap it for another', async () => page.locator('[data-chat-card="photos"] button, [data-photos-choose]').last().isVisible(), { undo: false })
  await chat('cutOut', P, 'cut out the background', async () => /cut/i.test(await history(page).innerText()), { undo: false })
  await chat('move', D, 'move it up a little', (all, was) => of(all, drawing.id).y < of(was, drawing.id).y)
  await chat('resize', D, 'make it twice as big', (all, was) => round(of(all, drawing.id).width) > round(of(was, drawing.id).width))
  await chat('turn', D, 'tilt it a little', (all, was) => JSON.stringify(of(all, drawing.id)) !== JSON.stringify(of(was, drawing.id)))
  await chat('order', D, 'bring it to the front', async (all, was) => all.map((o) => o.id).join() !== was.map((o) => o.id).join() || /front/i.test(await history(page).innerText()))
  await chat('recolorDrawing', D, 'make it blue', (all, was) => JSON.stringify([of(all, drawing.id).artwork, of(all, drawing.id).svgContent]) !== JSON.stringify([of(was, drawing.id).artwork, of(was, drawing.id).svgContent]))
  await chat('lock', D, 'lock it', (all) => of(all, drawing.id).isLocked === true)
  await chat('copyThing', D, 'another one of these on the right', (all, was) => all.length === was.length + 1)
  await chat('remove', D, 'take it out', (all) => !of(all, drawing.id))
  await chat('align', words.slice(0, 3).map(({ id }) => id), 'line these up on the left', (all) => new Set(words.slice(0, 3).map(({ id }) => round(of(all, id).x))).size === 1)
  await chat('space', words.slice(0, 4).map(({ id }) => id), 'space these evenly', async (all, was) => words.slice(0, 4).some(({ id }) => round(of(all, id).y) !== round(of(was, id).y) || round(of(all, id).x) !== round(of(was, id).x)))
  await chat('group', words.slice(0, 2).map(({ id }) => id), 'group these', (all) => { const [a, b] = words.slice(0, 2).map(({ id }) => of(all, id).groupId); return Boolean(a) && a === b })
  await chat('draw', F, 'draw two chairs under the tree', async () => page.locator('[data-design-choice="drawing"] [data-design-use]').isVisible(), { undo: false })
  await shot(page, 'chat-draw', 1500)
  await chat('draw', F, 'make them blue', async () => (await takes(page).count()) === 2, { undo: false })
  await shot(page, 'chat-draw-two', 1500)
  await test.step('draw: kept', async () => {
    const was = await seen(page), had = (await mine(page)).length
    await press(page.locator('[data-design-use]'))
    await expect.poll(async () => (await mine(page)).length, { timeout: 30000 }).toBe(had + 1)
    const drawn = (await mine(page)).at(-1), sheet = of(await mine(page), front.id), new_ = (await mine(page)).find((o) => !was.includes(o.id)) ?? drawn
    expect(new_.x >= sheet.x && new_.y >= sheet.y && new_.x + new_.width <= sheet.x + sheet.width && new_.y + new_.height <= sheet.y + sheet.height, 'on the page').toBe(true)
    await shot(page, 'chat-draw-kept', 1500)
    await press(page.locator('[data-design-undo]'))
    await expect.poll(async () => (await mine(page)).length, { timeout: 30000 }).toBe(had)
    expect(await seen(page), 'one step back').toBe(was)
  }).catch((error) => { done.chat.set('draw', `keeping it: ${String(error.message).split('\n')[0]}`); expect.soft(null, `draw, kept: ${error.message.slice(0, 400)}`).toBe('ok') })
  await chat('redraw', D, 'draw it again, simpler', async () => page.getByRole('button', { name: /^(Keep|Use)/ }).first().isVisible(), { undo: false })
  await shot(page, 'chat-redraw', 1500)
  const drop = page.getByRole('button', { name: /^(Discard|None of these|No thanks)/ }).last()
  if (await drop.isVisible().catch(() => false)) await press(drop)
  await chat('sizes', F, 'a post, a story and a poster of this', async () => page.locator('[data-design-keep]').isVisible(), { undo: false })
  await press(page.locator('[data-design-drop]')).catch(() => {})
  await chat('check', F, 'is it ready to print?', async () => card(page, 'design-check').isVisible(), { undo: false })
  await shot(page, 'chat-check', 900)
  await chat('download', F, 'download it as a PDF', async () => card(page, 'design-file').isVisible(), { undo: false })
  await chat('print', F, 'get it ready to print', async () => card(page, 'design-file').isVisible() && /real size/.test(await history(page).innerText()), { undo: false })
  await shot(page, 'chat-print', 900)
  await chat('share', [], 'send me a link', async () => /see it/i.test(await history(page).innerText()), { undo: false })
  await shot(page, 'chat-share', 1200)
  await chat('present', F, 'show the pages as slides', async () => /slide/i.test(await history(page).innerText()), { undo: false })
  await shot(page, 'chat-present', 1200)
  await chat('sendOut', F, 'send it to Canva', async () => /Where should it go|Canva/.test(await history(page).innerText()), { undo: false })
  await shot(page, 'chat-sendOut', 1200)
  await once(page, 'undo', 'chat', async () => { await select(page, ...T); await say(page, 'bigger'); await expect.poll(async () => of(await mine(page), top.id).fontSize).toBeGreaterThan(top.fontSize); await settle(page); await say(page, 'undo that') }, (all) => of(all, top.id).fontSize === top.fontSize, { undo: false })
  expect(errors).toEqual([])
})

test('by chat: designs asked for, three more, and one chosen in other colors', async ({ page }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  const { all } = await opened(page), had = all.filter((o) => o.page).length
  await select(page)
  await once(page, 'start', 'chat', () => say(page, 'a birthday invitation for Mina, turning six, on Saturday at 2'), async () => (await takes(page).count()) === 3, { undo: false })
  await three(page)
  await shot(page, 'chat-start', 1500)
  const first = await takes(page).first().innerText()
  await once(page, 'more', 'chat', async () => { await say(page, 'three more'); await page.waitForTimeout(2500) }, async () => (await takes(page).count()) === 3, { undo: false })
  await three(page)
  await shot(page, 'chat-more', 1500)
  expect(first.length).toBeGreaterThan(0)
  await once(page, 'pick', 'chat', () => say(page, 'the second one, in green'), async (now) => { if (now.filter((o) => o.page).length !== had + 1) return false; if (PHONE) await openAsk(page); return /green/i.test(await history(page).innerText()) }, { undo: false })
  await shot(page, 'chat-pick', 2000)
  // the ones not chosen come back, and go
  if (await page.locator('[data-design-others]').isVisible().catch(() => false)) {
    await press(page.locator('[data-design-others]'))
    await expect(takes(page).first()).toBeVisible({ timeout: 30000 })
    await shot(page, 'chat-others', 1200)
    await press(page.locator('[data-design-drop]'))
  }
  expect(errors).toEqual([])
})

test('by hand: every change to a page and what is on it', async ({ page, browserName }) => {
  test.skip(!designs, 'designs are off here')
  const errors = errorsOf(page)
  await photos(page)
  const { front, words, drawing } = await opened(page), top = words[0]
  await closeAsk(page)
  const bar = page.locator('.sb-style-bar').last(), pageBar = page.locator('[data-page-bar]')
  const hand = (id, ids, act, check, options) => once(page, id, 'hand', async (before) => { await page.keyboard.press('Escape'); await closeAsk(page); await look(page, front.id); if (ids) { await select(page, ...ids); await expect(bar).toBeVisible({ timeout: 15000 }); await settle(page) } await act(before) }, check, options)
  const button = (name) => bar.getByRole('button', { name }).first()
  const shut = async () => { const x = page.locator('.sb-sheet-close').first(); if (await x.isVisible().catch(() => false)) await press(x); else await page.keyboard.press('Escape') }
  const F = [front.id], T = [top.id], D = [drawing.id]
  const more = async (row) => { await press(pageBar.getByRole('button', { name: 'More', exact: true })); await press(page.locator(`[data-page-row="${row}"]`)) }
  const noteMore = async (label) => { await press(button('More')); await press(page.locator('.sb-menu .sb-row').filter({ hasText: label }).first()) }
  const middle = (id) => page.evaluate((one) => { const v2 = window.slate.v2, o = v2.getNode(one).options, x = o.x ?? o.xPos, y = o.y ?? o.yPos; return v2.worldToClient({ x: x + o.width / 2, y: y + o.height / 2 }) }, id)

  // the page's bar
  await hand('size', F, async () => { await press(pageBar.getByRole('button', { name: PHONE ? 'Size' : /^Page size/ })); await shot(page, 'hand-size', 700); await press(page.locator('[data-page-size="post"]')); await shut() }, (all) => of(all, front.id).page.w === 1080 && of(all, front.id).page.h === 1350)
  await hand('sizes', F, async () => { await press(pageBar.getByRole('button', { name: PHONE ? 'Size' : /^Page size/ })); await press(page.locator('[data-page-also]')) }, async () => page.locator('[data-design-keep]').isVisible(), { undo: false })
  await press(page.locator('[data-design-drop]')).catch(() => {})
  await hand('addPage', F, async () => { if (PHONE) await more('add'); else await press(page.locator('[data-page-add]')) }, (all, was) => all.filter((o) => o.page).length === was.filter((o) => o.page).length + 1)
  await hand('copyPage', F, () => more('copy'), (all, was) => all.length > was.length + 3)
  await hand('removePage', F, () => more('delete'), (all) => !of(all, front.id))
  const single = await seen(page)
  await select(page, front.id)
  if (PHONE) await more('add'); else await press(page.locator('[data-page-add]'))
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 30000 }).toBe(3)
  await settle(page)
  await hand('pageOrder', F, () => more('later'), (all, was) => JSON.stringify(all.filter((o) => o.page).map((o) => [o.id, o.page.index, round(o.x)])) !== JSON.stringify(was.filter((o) => o.page).map((o) => [o.id, o.page.index, round(o.x)])))
  await back(page, single)
  await hand('colors', F, async () => { await press(pageBar.getByRole('button', { name: /^Look/ })); await shot(page, 'hand-look', 700); await press(page.locator('[data-page-palette][aria-checked="false"]').nth(2)); await shut() }, (all, was) => of(all, front.id).backgroundColor !== of(was, front.id).backgroundColor)
  await hand('background', F, async () => { await press(pageBar.getByRole('button', { name: /^Look/ })); await page.locator('[data-page-color]').evaluate((el) => { el.value = '#224466'; el.dispatchEvent(new Event('change', { bubbles: true })) }); await settle(page); await shut() }, (all) => of(all, front.id).backgroundColor === '#224466')
  await hand('look', F, async () => { await press(pageBar.getByRole('button', { name: /^Look/ })); await press(page.locator('[data-page-look]')) }, async () => (await takes(page).count()) >= 2, { undo: false })
  await three(page).catch(() => {})
  await shot(page, 'hand-look-takes', 1500)
  await once(page, 'more', 'hand', async () => { await press(page.locator('[data-design-more]')); await page.waitForTimeout(2500) }, async () => (await takes(page).count()) === 3, { undo: false })
  await three(page).catch(() => {})
  await once(page, 'pick', 'hand', async () => { await press(takes(page).nth(1)); await press(page.locator('[data-design-use]')) }, async (all, was) => all.filter((o) => o.page).length === was.filter((o) => o.page).length + 1)
  await hand('brand', F, async () => { await press(pageBar.getByRole('button', { name: /^Look/ })); await press(page.locator('[data-page-brand]')) }, async () => /brand/i.test(await history(page).innerText()), { undo: false })
  await hand('check', F, async () => { await press(pageBar.getByRole('button', { name: /^Download/ })) }, async () => page.locator('[data-page-panel="download"] [data-page-findings], [data-page-panel="download"] [data-page-file]').first().isVisible(), { undo: false })
  await shot(page, 'hand-download', 900)
  await once(page, 'download', 'hand', async () => { const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), (async () => { await press(page.locator('[data-page-panel="download"]').getByRole('radio', { name: 'PNG' })); await press(page.locator('[data-page-download]')) })()]); expect(file.suggestedFilename()).toMatch(/\.png$/) }, null, { undo: false })
  await once(page, 'print', 'hand', async () => { const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000, predicate: (one) => /\.pdf$/.test(one.suggestedFilename()) }) /* the second page's PNG may still come */, (async () => { await press(page.locator('[data-page-panel="download"]').getByRole('radio', { name: 'PDF' })); await press(page.locator('[data-page-download]')) })()]); expect(file.suggestedFilename()).toMatch(/\.pdf$/) }, null, { undo: false })
  await shut()

  // words
  if (!PHONE) {
    await hand('words', null, async () => { const at = await middle(top.id); await page.mouse.dblclick(at.x, at.y); await settle(page); await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.type('Ana'); await page.keyboard.press('Escape'); await settle(page) }, (all) => all.some((o) => o.id === top.id && /^Ana/.test(o.text)))
    await hand('font', T, async () => { await noteMore('Font'); await shot(page, 'hand-font', 900); await press(page.locator('.fs-font, .sb-font').nth(3)); await page.keyboard.press('Escape') }, (all, was) => of(all, top.id).fontFamily !== of(was, top.id).fontFamily)
    await hand('textStyle', T, async () => { await noteMore('Font'); await press(page.getByRole('switch', { name: /^Bold/ })); await page.keyboard.press('Escape') }, (all, was) => JSON.stringify([of(all, top.id).fontWeight, of(all, top.id).fontStyle]) !== JSON.stringify([of(was, top.id).fontWeight, of(was, top.id).fontStyle]))
    await hand('textSize', T, async () => { await press(bar.getByRole('radio', { name: 'Extra large text' })) }, (all, was) => of(all, top.id).fontSize < of(was, top.id).fontSize)
    await hand('fitWords', T, async () => { await press(bar.getByRole('radio', { name: /^Custom size/ })); const size = page.getByLabel('Custom size', { exact: true }).last(); await size.fill('60'); await size.press('Enter') }, (all, was) => of(all, top.id).fontSize < of(was, top.id).fontSize)
    await hand('color', T, async () => { await press(button('Text color')); await press(page.locator('.sb-swatches [role="radio"][aria-checked="false"]').nth(2)); await page.keyboard.press('Escape') }, (all, was) => inkOf(of(all, top.id)) !== inkOf(of(was, top.id)))
    await shot(page, 'hand-words')
    await hand('rewrite', [words.at(-1).id], async () => { await press(bar.locator('.sb-ask')); await say(page, 'friendlier') }, async () => (await takes(page).count()) >= 2, { undo: false })
    await press(page.locator('[data-design-drop]')).catch(() => {})
    await hand('addWords', F, async () => { await press(page.locator('.sb-add-dock .MuiSpeedDial-fab')); await press(page.getByRole('button', { name: 'Add Text' })); await settle(page); await page.keyboard.press('Escape') }, (all, was) => all.length === was.length + 1)
    // several things
    await hand('align', words.slice(0, 3).map(({ id }) => id), async () => { await press(button('Arrange')); await shot(page, 'hand-arrange'); await press(page.getByRole('button', { name: 'Line up left edges' })) }, (all) => new Set(words.slice(0, 3).map(({ id }) => round(of(all, id).x))).size === 1)
    await hand('space', words.slice(0, 4).map(({ id }) => id), async () => { await press(button('Arrange')); await press(page.getByRole('button', { name: 'Space evenly up and down' })) }, (all, was) => words.slice(0, 4).some(({ id }) => round(of(all, id).y) !== round(of(was, id).y)))
    await hand('group', words.slice(0, 2).map(({ id }) => id), () => press(button('Group')), (all) => { const [a, b] = words.slice(0, 2).map(({ id }) => of(all, id).groupId); return Boolean(a) && a === b })
    // a drawing, with the mouse and the keys
    await hand('move', D, async () => { await page.locator('#slateCanvas').focus().catch(() => {}); for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowUp') }, (all, was) => of(all, drawing.id).y < of(was, drawing.id).y)
    const grab = async (names, dx, dy) => {
      const at = await page.evaluate((list) => { for (const name of list) { const el = document.querySelector(name); if (el) { const r = el.getBoundingClientRect(); if (r.width) return { x: r.x + r.width / 2, y: r.y + r.height / 2, name } } } return null }, names)
      expect(at, names.join(' or ')).not.toBeNull()
      await page.mouse.move(at.x, at.y); await page.mouse.down(); await page.mouse.move(at.x + dx / 2, at.y + dy / 2, { steps: 6 }); await page.mouse.move(at.x + dx, at.y + dy, { steps: 6 }); await page.mouse.up()
    }
    const HANDLES = ['[data-sb-handle="se"]', '[data-handle="se"]', '.svg_select_handle_rb', '.svg-select-handle-rb', '.svg_select_points_rb']
    const TURN = ['[data-sb-handle="rotate"]', '[data-handle="rotate"]', '.svg_select_handle_rot', '.svg-select-handle-rot', '.svg_select_points_rot']
    const one = words[1]
    await hand('resize', [one.id], () => grab(HANDLES, 40, 20), (all, was) => round(of(all, one.id).width) !== round(of(was, one.id).width))
    await hand('turn', [one.id], () => grab(TURN, 60, 20), (all, was) => JSON.stringify(of(all, one.id)) !== JSON.stringify(of(was, one.id)))
    await hand('remove', D, () => page.keyboard.press('Delete'), (all) => !of(all, drawing.id))
  }
  const thing = page.locator('[data-thing-bar]'), thingMore = async (row) => { await press(thing.getByRole('button', { name: 'More', exact: true })); await press(page.locator(`[data-thing-row="${row}"]`)) }
  await hand('recolorDrawing', D, async () => { await press(thing.getByRole('button', { name: /^Colors/ })); await shot(page, 'hand-drawing'); await press(page.locator('.sb-thing-chip').nth(1)); await shut() }, (all, was) => JSON.stringify([of(all, drawing.id).artwork, of(all, drawing.id).svgContent]) !== JSON.stringify([of(was, drawing.id).artwork, of(was, drawing.id).svgContent]))
  await hand('copyThing', D, () => thingMore('copy'), (all, was) => all.length === was.length + 1)
  await hand('order', D, () => thingMore('front'), (all, was) => all.map((o) => o.id).join() !== was.map((o) => o.id).join() || JSON.stringify(of(all, drawing.id)) !== JSON.stringify(of(was, drawing.id)))
  await hand('fade', D, () => thingMore('fade'), (all) => Number(of(all, drawing.id).opacity) < 1)
  await hand('lock', D, () => thingMore('lock'), (all) => of(all, drawing.id).isLocked === true)
  await hand('redraw', D, () => press(thing.getByRole('button', { name: PHONE ? 'Swap' : 'Draw it another way' })), async () => page.getByRole('button', { name: /^(Keep|Use)/ }).first().isVisible(), { undo: false })
  const no = page.getByRole('button', { name: /^(Discard|None of these|No thanks)/ }).last()
  if (await no.isVisible().catch(() => false)) await press(no)
  // the agent, from the page's bar
  await hand('draw', F, async () => { if (PHONE) await more('ask'); else await press(pageBar.locator('.sb-ask')); await expect(field(page)).toBeVisible(); await say(page, 'draw two chairs under the tree') }, async () => page.getByRole('button', { name: /^(Keep|Use)/ }).first().isVisible(), { undo: false })
  if (await no.isVisible().catch(() => false)) await press(no)

  // a photo of theirs: Add, then its bar
  let photo = null
  await hand('ownPhoto', F, async () => {
    if (PHONE) { await press(page.getByRole('button', { name: 'Add', exact: true })); photo = await addPhoto(page, page.locator('#sb-add-sheet').getByRole('button', { name: /^Photo/ })) }
    else { await press(page.locator('.sb-add-dock .MuiSpeedDial-fab')); photo = await addPhoto(page, page.getByRole('button', { name: /^(Add )?Photos?$/ })) }
  }, (all) => all.some((o) => o.image), { undo: false })
  if (photo) {
    const P = [photo.id]
    await page.evaluate(({ id, at }) => { const v2 = window.slate.v2, o = v2.getNode(id).options; o.pageId ??= at }, { id: photo.id, at: front.id })
    await hand('swap', P, async () => { await addPhoto(page, thing.getByRole('button', { name: /^Swap/ })) }, (all) => all.some((o) => o.image), { undo: false })
    await hand('crop', P, async () => {
      if (PHONE) { await press(thing.getByRole('button', { name: 'Crop' })); await press(page.locator('[data-thing-row="closer"]')); return }
      await press(page.locator('[data-thing-crop]')); await expect(page.locator('[data-crop-bar]')).toBeVisible({ timeout: 20000 }); await page.locator('[data-crop-bar] input[aria-label="Closer"]').fill('2'); await shot(page, 'hand-crop'); await press(page.locator('[data-crop-keep]'))
    }, (all) => (all.find((o) => o.image).imageCrop?.w ?? 1) < 0.9)
    await hand('fillPage', P, () => thingMore('fill'), (all) => { const o = all.find((one) => one.image), p = of(all, front.id); return round(o.width) >= round(p.width) })
    await shot(page, 'hand-photo')
    if (PHONE) {
      // who is here, Undo and the zoom buttons share the foot of the screen, and one card at a time stands at its top
      const clear = () => page.evaluate(() => {
        const box = (q) => [...document.querySelectorAll(q)].map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height)
        const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
        const foot = [...box('[data-corner-presence]'), ...box('.slatebox-zoom-slider'), ...box('.sb-undo-redo')], top = [...box('[data-photo-card=top]'), ...box('[data-made-told]')]
        const crossed = (all) => all.some((a, i) => all.some((b, j) => j > i && hit(a, b)))
        return { foot: foot.length, crossed: crossed(foot) || crossed(top) }
      })
      const { width, height } = page.viewportSize()
      for (const wide of [width, 375, 360, 320]) {
        await page.setViewportSize({ width: wide, height })
        await expect.poll(clear, { message: `${wide} px wide`, timeout: 8000 }).toEqual({ foot: 3, crossed: false })
      }
      await page.setViewportSize({ width, height })
    }
  }
  if (!PHONE) {
    await hand('findPicture', T, async () => { await noteMore('Picture') }, async () => (await page.getByRole('searchbox', { name: 'Search for a picture' }).isVisible()) || page.getByText(/Picture search is not on for you on this server\. You can still upload/).isVisible() /* a server with no search says so */, { undo: false })
    await shot(page, 'hand-findPicture')
    await page.keyboard.press('Escape')
  }
  await hand('sendOut', F, () => more('send'), async () => /Where should it go/.test(await history(page).innerText()), { undo: false })
  await closeAsk(page)
  // the header
  await hand('share', null, () => press(page.getByRole('button', { name: 'Share', exact: true }).first()), async () => page.getByText('Share this slate').first().isVisible(), { undo: false })
  await shot(page, 'hand-share', 900)
  await page.keyboard.press('Escape')
  await once(page, 'undo', 'hand', async () => { await select(page, ...T); await page.evaluate((id) => window.slate.v2.getNode(id), top.id); await select(page, front.id); await press(pageBar.getByRole('button', { name: /^Look/ })); await press(page.locator('[data-page-palette][aria-checked="false"]').first()); await shut(); await settle(page); await press(page.getByRole('button', { name: 'Undo', exact: true })) }, (all, was) => of(all, front.id).backgroundColor === of(was, front.id).backgroundColor, { undo: false })
  await hand('present', null, async () => { await press(page.getByRole('button', { name: 'Present', exact: true }).first()); if (PHONE) await press(page.getByText('Present on this screen')) }, async () => page.getByText(/^\d+ ?\/ ?\d+$/).first().isVisible(), { undo: false })
  await shot(page, 'hand-present', 2000)
  done.hand.set('start', 'ok') // the door's tile: "invitation: picked at the door"
  expect(errors).toEqual([])
  void browserName
})

// ---- everything else that starts here ----------------------------------------------------------------------------------------
test('boards, a talk, a course, a call and an empty slate start as they did', async ({ page }) => {
  const errors = errorsOf(page), box = page.locator('textarea[data-first-text]')
  const start = async (id) => { await page.goto(ORIGIN + '/new'); await expect(box).toBeVisible({ timeout: 60000 }); await page.waitForTimeout(600); await quiet(page); const tile = page.locator(designs ? `[data-make="${id}"]` : `[data-first-job="${id}"]`).first(); return tile }
  if (designs) {
    for (const id of ['ship', 'week', 'lookback']) {
      await press(await start(id))
      await onCanvas(page)
      await expect.poll(async () => (await mine(page)).length, { timeout: 60000 }).toBeGreaterThan(3)
      await shot(page, `start-${id}`, 2500)
    }
    for (const id of ['presentation', 'course']) {
      await press(await start(id))
      await expect(box).toHaveAttribute('aria-label', id === 'course' ? /^Course\./ : /^Presentation\./)
      await shot(page, `start-${id}`)
    }
  }
  // a board's words, typed: the same board either way
  await page.goto(ORIGIN + '/new')
  await box.fill('a retro for the spring release')
  await box.press('Enter')
  await onCanvas(page)
  await shot(page, 'start-typed-retro', 4000)
  await page.goto(ORIGIN + '/new?empty=1')
  await onCanvas(page)
  await expect.poll(async () => (await mine(page)).length).toBe(0)
  // a call: where it was (a guest's phone has never had one)
  if (!PHONE) await expect(page.getByText('Huddle', { exact: true }).or(page.getByRole('button', { name: /huddle|call/i })).first()).toBeAttached({ timeout: 30000 })
  await shot(page, 'start-empty', 1500)
  expect(errors).toEqual([])
})
