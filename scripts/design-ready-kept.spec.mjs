// A page is kept as it was shown: one request for every kind that is made from the finished templates, and the first request there ever
// was, word for word. For each: the page before Keep and the same page after a reload, beside each other in one picture, and every part of
// it compared by its words, its place and its size. After Keep nobody moves the view: the page has to be in it by itself. The agent is a
// stand-in (make-walk-model.mjs) behind the server's own AI connection.
//   cd scripts && SLATEBOX_ORIGIN=... SLATEBOX_MONGO=<url> SLATEBOX_DRIVER=<the build's mongodb package> npx playwright test design-ready-kept.spec.mjs
// SLATEBOX_WIDTH=390 walks it on a phone. SLATEBOX_SHOTS=<folder> keeps the pictures (pairs/<kind>-<width>.png) and what was compared.
// SLATEBOX_KINDS=menu,flyer walks only those. Needs settings.design.on, design.steps on for everyone and the stand-in as ai.use.default.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { ASKED } from './fixtures/design-ready/asked.mjs'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { IN_USE } from '../web/app/server/design/ready/in-use.mjs'

deleteDisposableAccounts(test)
const sharp = createRequire(fileURLToPath(new URL('../web/app/package.json', import.meta.url)))('sharp')
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS, PHONE = process.env.SLATEBOX_WIDTH === '390', TAG = PHONE ? '390' : '1440'
const ONLY = process.env.SLATEBOX_KINDS?.split(',')
if (SHOTS) mkdirSync(`${SHOTS}/pairs`, { recursive: true })
test.use({ ...(PHONE ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } }), actionTimeout: 30000 })
test.setTimeout(420000)

const press = (locator) => (PHONE ? locator.tap() : locator.click())
const all = (page) => page.evaluate(() => window.slate.v2.getAllNodes().map(({ options: o }) => ({ id: o.id, text: String(o.text ?? '').replace(/\s+/g, ' ').trim(), page: o.page ?? null, pageId: o.pageId ?? null, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height, size: Number(o.fontSize) || 0, line: o.lineHeight ?? null, font: o.fontFamily ?? null, color: o.fontColor ?? o.foregroundColor ?? null, paper: o.backgroundColor ?? null, art: o.artwork ? 1 : 0 })))
const preview = ({ id }) => /^preview-/.test(id)
const pagesOf = async (page) => (await all(page)).filter((one) => one.page && !preview(one))
/** A page as a person sees it, part by part: its words, where they stand on it, how large and in which letters. */
async function partsOf(page, id) {
  const list = await all(page), sheet = list.find((one) => one.id === id), r = Math.round
  return list.filter((one) => one.id === id || one.pageId === id).map((one) => JSON.stringify([one.text, r(one.x - sheet.x), r(one.y - sheet.y), r(one.width), r(one.height), one.size, one.line, one.font, one.color, one.paper, one.art])).sort()
}
const field = (page) => page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()
const aside = (page) => page.locator('aside[aria-label="Ask Slatebox"]')
const quiet = async (page) => { const ok = page.getByRole('button', { name: 'Got it' }).first(); if (await ok.isVisible().catch(() => false)) await press(ok).catch(() => {}) }
const openAsk = async (page) => { if (!(await field(page).isVisible())) await press(page.locator('[data-conversation-toggle]').first()); await expect(field(page)).toBeVisible({ timeout: 30000 }) }
const closeAsk = async (page) => { const shut = aside(page).getByRole('button', { name: /^Close/ }).first(); if (await shut.isVisible().catch(() => false)) await press(shut) }
const say = async (page, text) => { await openAsk(page); await expect(field(page)).toBeEnabled({ timeout: 90000 }); await field(page).fill(text); await field(page).press('Enter') }
const onCanvas = async (page) => {
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await expect(page.locator('#slateCanvas svg[viewBox]').first()).toBeVisible({ timeout: 120000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes, null, { timeout: 60000 })
}
/** A guest becomes a person with a confirmed address, as signing up makes them (this app's own local database). */
async function member(page) {
  await page.goto(`${ORIGIN}/new?empty=1`)
  await onCanvas(page)
  await page.waitForFunction(() => window.Meteor?.userId?.(), null, { timeout: 60000 })
  const id = await page.evaluate(() => window.Meteor.userId())
  execFileSync(process.execPath, ['-e', `const { MongoClient } = require(process.env.SLATEBOX_DRIVER); (async () => { const c = await MongoClient.connect(process.env.SLATEBOX_MONGO)
    await c.db().collection('users').updateOne({ _id: process.argv[1] }, { $set: { isAnonymous: false, emails: [{ address: process.argv[1].toLowerCase() + '@walk.invalid', verified: true }], 'profile.firstName': 'Rosa', 'profile.lastName': 'Lind' } }); await c.close() })()`, id])
  await page.waitForFunction(() => window.Meteor.user()?.isAnonymous === false, null, { timeout: 60000 })
  await page.goto(`${ORIGIN}/new?empty=1`)
  await onCanvas(page)
  await quiet(page)
}
/** Where a page stands in the window. */
const onScreen = (page, id) => page.evaluate((one) => { const v2 = window.slate.v2, o = v2.getNode(one).options, x = o.x ?? o.xPos, y = o.y ?? o.yPos, a = v2.worldToClient({ x, y }), b = v2.worldToClient({ x: x + o.width, y: y + o.height }), r = v2.element.getBoundingClientRect(); return { left: a.x, top: a.y, right: b.x, bottom: b.y, in: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } } }, id)
/** A picture of one page alone, everything that lies over the canvas put away, as large as the window lets it be. */
async function pictureOf(page, id) {
  await page.evaluate((one) => { const v2 = window.slate.v2, o = v2.getNode(one).options; v2.selectNodes([]); v2.fitToWidth({ x: (o.x ?? o.xPos) - 20, y: (o.y ?? o.yPos) - 20, width: Math.max(o.width + 40, ((o.height + 40) * v2.element.clientWidth) / v2.element.clientHeight), height: o.height + 40 }, 0, 1) }, id)
  await page.waitForTimeout(1500)
  const { left, top, right, bottom } = await onScreen(page, id), size = page.viewportSize(), x = Math.max(0, left), y = Math.max(0, top)
  return page.screenshot({ clip: { x, y, width: Math.min(size.width, right) - x, height: Math.min(size.height, bottom) - y }, style: 'body * { visibility: hidden !important } #slateCanvas, #slateCanvas svg, #slateCanvas svg *, #slateCanvas canvas { visibility: visible !important }' })
}
async function beside(name, before, after) {
  const [a, b] = await Promise.all([before, after].map((png) => sharp(png).resize({ height: 1000 }).png().toBuffer({ resolveWithObject: true }))), gap = 40
  const sheet = await sharp({ create: { width: a.info.width + b.info.width + gap * 3, height: 1000 + gap * 2, channels: 3, background: '#8a8f98' } }).composite([{ input: a.data, left: gap, top: gap }, { input: b.data, left: a.info.width + gap * 2, top: gap }]).png().toBuffer()
  if (SHOTS) writeFileSync(`${SHOTS}/pairs/${name}-${TAG}.png`, sheet)
  // (how much of the two pictures differs, for whoever looks: told, and no test by itself)
  const grey = (one) => sharp(one).resize(300, 400, { fit: 'fill' }).greyscale().raw().toBuffer(), [p, q] = await Promise.all([grey(a.data), grey(b.data)])
  return p.reduce((n, v, i) => n + (Math.abs(v - q[i]) > 40 ? 1 : 0), 0) / p.length
}
const ready = async (page) => { await expect(page.locator('[data-design-use]')).toBeEnabled({ timeout: 180000 }); await page.waitForTimeout(2500); await quiet(page) }

/** The page that is chosen is kept, looked at where it lands, and compared after a reload. */
async function kept(page, name) {
  const shownIds = (await all(page)).filter((one) => one.page && preview(one)).map(({ id }) => id)
  expect(shownIds.length, 'a page is shown').toBeGreaterThan(0)
  const shown = await Promise.all(shownIds.map((id) => partsOf(page, id)))
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-1-shown-${TAG}.png` })
  await closeAsk(page)
  const before = await pictureOf(page, shownIds[0])
  await openAsk(page)
  await ready(page)
  await press(page.locator('[data-design-use]'))
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 120000 }).toBe(shownIds.length)
  await page.waitForTimeout(4000)
  // (nobody moves the view here: the page they chose is whole in the room there is)
  const [made] = await pagesOf(page), spot = await onScreen(page, made.id)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-2-kept-${TAG}.png` })
  const now = await Promise.all((await pagesOf(page)).map(({ id }) => partsOf(page, id)))
  await page.reload()
  await onCanvas(page)
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 60000 }).toBe(shownIds.length)
  await page.waitForTimeout(3000)
  await quiet(page)
  const again = await Promise.all((await pagesOf(page)).map(({ id }) => partsOf(page, id)))
  await closeAsk(page)
  const differs = await beside(name, before, await pictureOf(page, made.id))
  if (SHOTS) writeFileSync(`${SHOTS}/${name}-${TAG}.json`, JSON.stringify({ differs, spot, shown, now, again }, null, 1))
  console.log(`   ${name} ${TAG}: ${shown.flat().length} parts, ${(differs * 100).toFixed(2)} % of the picture differs after the reload`)
  const sorted = (pages) => pages.map((one) => one.join('\n')).sort()
  expect(sorted(now), 'kept as it was shown').toEqual(sorted(shown))
  expect(sorted(again), 'the same after a reload').toEqual(sorted(shown))
  expect(Math.min(spot.left - spot.in.left, spot.in.right - spot.right, spot.top - spot.in.top, spot.in.bottom - spot.bottom), `the page kept is whole in view: ${JSON.stringify(spot)}`).toBeGreaterThan(-2)
  return made
}
const wordsOn = async (page, id) => (await all(page)).filter((one) => one.pageId === id).map(({ text }) => text).join(' ')

const CHURCH = 'a newsletter for my church', SLEDS = 'the january sledding tournament'
for (const [from, begin] of [
  ['the start page', async (page) => { await page.goto(`${ORIGIN}/new`); const text = page.locator('textarea[data-first-text]'); await expect(text).toBeVisible({ timeout: 60000 }); await quiet(page); await text.fill(CHURCH); await text.press('Enter'); await onCanvas(page) }],
  ['an empty slate', (page) => say(page, CHURCH)],
]) test(`${CHURCH}, then ${SLEDS}, from ${from}`, async ({ page }) => {
  test.skip(!IN_USE.newsletter, 'newsletters are not made this way')
  await member(page)
  await begin(page)
  await expect(aside(page)).toContainText('?', { timeout: 60000 })
  await page.waitForTimeout(1500)
  expect(await pagesOf(page), 'nothing is made before the question is answered').toHaveLength(0)
  await say(page, SLEDS)
  await ready(page)
  await expect(aside(page)).not.toContainText('Nothing changed')
  const made = await kept(page, `owner-${from.replace(/\W+/g, '-')}`), said = await wordsOn(page, made.id)
  expect(said).toMatch(/sledding tournament/i)
  expect(said).toMatch(/January/)
  // (what the stand-in agent made up is not on it)
  expect(said).not.toMatch(/smooth and white|Hillside|Thank you to all/)
})

test(`${CHURCH} with samples, kept, then ${SLEDS}`, async ({ page }) => {
  test.skip(!IN_USE.newsletter, 'newsletters are not made this way')
  await member(page)
  await say(page, CHURCH)
  await expect(aside(page)).toContainText('?', { timeout: 60000 })
  await page.waitForTimeout(1500)
  await say(page, 'Start with samples')
  await ready(page)
  await press(page.locator('[data-design-use]'))
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 120000 }).toBe(1)
  await page.waitForTimeout(3000)
  const had = (await all(page)).filter((one) => !preview(one)).map(({ text }) => text).join(' ')
  await say(page, SLEDS)
  await page.waitForTimeout(9000)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/owner-samples-then-${TAG}.png` })
  await expect(aside(page)).not.toContainText('Nothing changed')
  const now = (await all(page)).map(({ text }) => text).join(' ')
  expect(had).not.toMatch(/sledding/i)
  expect(now, 'their sentence is on a page').toMatch(/sledding tournament/i)
})

for (const [kind, words] of Object.entries(ASKED)) if (IN_USE[kind] && (!ONLY || ONLY.includes(kind))) test(`kept as shown: ${kind}`, async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await member(page)
  await say(page, words)
  await ready(page)
  await kept(page, kind)
  expect(errors).toEqual([])
})

const LIFE = `Marisol Vega
Duluth, MN | 555-0170 | marisol@vega.example
Experience
Shift lead, Harbor Bakery, 2021 to 2026
- Opened the shop five days a week
- Trained eight new bakers
Baker, Northside Bread, 2017 to 2021
- Baked 300 loaves a day
Education
Culinary diploma, Lake Superior College, 2017
Skills
Sourdough, inventory, Spanish`
for (const [name, words, sure, never] of [['card-of-a-resume', 'here is my resume, make a business card', [/Marisol Vega/, /555-0170/], /300 loaves|here is my resume/i], ['resume-and-card', 'make me a resume and a business card', [/Harbor Bakery/, /Northside Bread/, /Culinary diploma/, /Trained eight/], /make me a resume/i]]) test(`with a whole resume pasted under it: ${words}`, async ({ page }) => {
  test.skip(!IN_USE.resume || !IN_USE['business-card'], 'not made this way')
  await member(page)
  await say(page, `${words}\n\n${LIFE}`)
  await ready(page)
  const made = await kept(page, name), said = (await all(page)).filter((one) => !preview(one)).map(({ text }) => text).join(' ')
  expect(made).toBeTruthy()
  for (const each of sure) expect(said).toMatch(each)
  expect(said).not.toMatch(never)
})

test('what only says what goes there is named by buttons, and once more before the page goes out', async ({ page }) => {
  test.skip(!IN_USE.resume, 'not made this way')
  await member(page)
  await say(page, ASKED.resume)
  await ready(page)
  await press(page.locator('[data-design-use]'))
  await expect.poll(async () => (await pagesOf(page)).length, { timeout: 120000 }).toBe(1)
  if (PHONE) { await page.waitForTimeout(2500); await openAsk(page) }
  await expect(page.locator('[data-design-fill]').first()).toBeVisible({ timeout: 30000 })
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/stand-ins-${TAG}.png` })
  await say(page, 'send it to me as a PDF')
  await expect(page.locator('[data-chat-card="design-file"]')).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(1500)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/stand-ins-file-${TAG}.png` })
})
for (const [locale, size] of [['de-DE', 'a4'], ['en-GB', 'a4'], ['en-US', 'letter']]) test(`the paper of the place: ${locale}`, async ({ browser }) => {
  test.skip(!IN_USE.menu, 'not made this way')
  const context = await browser.newContext({ locale, viewport: PHONE ? { width: 390, height: 844 } : { width: 1440, height: 900 }, ...(PHONE && { hasTouch: true, isMobile: true }) }), page = await context.newPage()
  await member(page)
  await say(page, ASKED.menu)
  await ready(page)
  const sheet = (await all(page)).find((one) => one.page && preview(one))
  expect(sheet.height / sheet.width).toBeCloseTo(size === 'a4' ? 297 / 210 : 11 / 8.5, 2)
  await context.close()
})
