// Line from the + menu, as a person sees it: drawn on the light and the dark canvas, after a reload, and in the PNG and
// the SVG (2026-12-23: not one pixel in any of them). A note added after it looks like a note. line-shape.test.mjs has why.
//
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test line-shape.spec.mjs
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(240000)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const PROBE = process.env.SLATEBOX_PROBE === '1'
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36' + (PROBE ? ' slatebox-probe' : '')
const SHOTS = process.env.SLATEBOX_SHOTS

const options = (page) => page.evaluate(() => window.slate.v2.nodes.allNodes.map(({ options: o }) => ({ id: o.id, height: o.height, border: o.borderWidth, fill: o.backgroundColor, filters: o.filters?.vect || null, line: o.vectorPath === 'M0,30 L100,30' })))

/** How many of a picture's pixels stand off its most common color (its ground). */
const ink = (page, src) => page.evaluate(async (src) => {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
  const at = canvas.getContext('2d')
  at.drawImage(image, 0, 0)
  const { data } = at.getImageData(0, 0, canvas.width, canvas.height)
  const seen = new Map()
  for (let i = 0; i < data.length; i += 4) { const key = data.slice(i, i + 4).join(); seen.set(key, (seen.get(key) || 0) + 1) }
  const [ground] = [...seen].sort((a, b) => b[1] - a[1])[0]
  const g = ground.split(',').map(Number)
  return [...seen].reduce((sum, [key, count]) => sum + (key.split(',').reduce((d, v, i) => d + Math.abs(v - g[i]), 0) > 120 ? count : 0), 0)
}, src)

/** The ink where a note is on the screen. */
async function inkOf(page, id) {
  const clip = await page.evaluate((id) => {
    const note = window.slate.v2.nodes.one(id)
    const to = note.svgGroup.node.getScreenCTM()
    const a = new DOMPoint(0, 0).matrixTransform(to)
    const b = new DOMPoint(note.options.width, note.options.height).matrixTransform(to)
    return { x: a.x - 6, y: a.y - 6, width: b.x - a.x + 12, height: b.y - a.y + 12 }
  }, id)
  return ink(page, `data:image/png;base64,${(await page.screenshot({ clip })).toString('base64')}`)
}

async function ready(page, notes) {
  await page.waitForFunction((n) => window.slate?.v2?.nodes?.allNodes?.length >= n, notes, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1500 }).catch(() => {})
}

async function add(page, label) {
  const before = (await options(page)).map((o) => o.id)
  await page.keyboard.press('Escape').catch(() => {})
  await page.getByRole('button', { name: /^(Add to the slate|\+ Add|Add)$/ }).first().click({ timeout: 15000 })
  await page.locator(`:is(.sb-add-dock, #sb-add-sheet) [aria-label="${label}"]`).first().click({ timeout: 10000 })
  await expect.poll(async () => (await options(page)).length, { timeout: 15000 }).toBe(before.length + 1)
  const made = (await options(page)).find((o) => !before.includes(o.id))
  // let go of it with a click on the empty canvas
  await page.mouse.click(200, 700)
  await page.waitForTimeout(600)
  return made
}

for (const scheme of ['light', 'dark']) test(`a line from the + menu is drawn (${scheme})`, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA, colorScheme: scheme })
  await context.addInitScript((mode) => localStorage.setItem('mui-mode', mode), scheme)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(ORIGIN + '/new?empty=1' + (PROBE ? '&probe=1' : ''))
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await ready(page, 0)

  // 120 long and 3 thick: 360 pixels
  const line = await add(page, 'Line')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/line-${scheme}.png` })
  expect(await inkOf(page, line.id), 'the line on an empty slate').toBeGreaterThan(300)
  const pictures = await page.evaluate(async () => {
    const svg = window.slate.v2.svg({})
    const png = await new Promise((resolve) => window.slate.v2.png({}, resolve))
    return { svg: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(typeof svg === 'string' ? svg : svg.svg)}`, png }
  })
  expect(await ink(page, pictures.svg), 'the line in the SVG').toBeGreaterThan(300)
  expect(await ink(page, pictures.png), 'the line in the PNG').toBeGreaterThan(300)

  // a note after it is a note, and a line after that note is a line
  const note = await add(page, 'Rectangle')
  expect(note).toMatchObject({ border: 0, filters: 'postItNote', line: false })
  expect(note.fill).not.toBe('transparent')
  const second = await add(page, 'Line')
  expect(second).toMatchObject({ border: 3, filters: null, line: true })
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/line-after-note-${scheme}.png` })
  expect(await inkOf(page, second.id), 'the line after a note').toBeGreaterThan(300)

  await page.waitForTimeout(3000)
  await page.reload()
  await ready(page, 3)
  await page.waitForTimeout(1500)
  expect(await inkOf(page, line.id), 'the line after a reload').toBeGreaterThan(300)
  expect(errors).toEqual([])
  await context.close()
})
