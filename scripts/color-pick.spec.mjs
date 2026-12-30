// A color shows on the slate while it is picked, in a real browser on the real engine, with the app's own bars (StyleBar,
// PageBar, ThingBar, SlateStyle) at 1440 and 390: every move is drawn, nothing is sent or saved until the picker closes,
// then once, and one Undo takes all of it back. No app is needed: the page (fixtures/color-pick) is bundled here.
//   npx playwright test -c scripts/playwright.config.mjs color-pick.spec.mjs
// Needs esbuild: the engine checkout's (web/app/node_modules/slateboxjs, or SLATEBOXJS_ROOT) or this repo's.
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { crowdedNotice } from './fixtures/color-pick/notes.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = resolve(HERE, '../web/app')
const PAGE = join(HERE, 'fixtures/color-pick')
const ORIGIN = 'http://color-pick.test'
const SIZES = { 1440: [1440, 900], 390: [390, 844] }
/** Twenty colors, as a drag through the picker gives them: none is the one before, the last is `last`. */
const drag = (last) => [...Array.from({ length: 19 }, (_, i) => `#${(20 + i * 11).toString(16).padStart(2, '0')}40${(240 - i * 9).toString(16).padStart(2, '0')}`), last]

test.setTimeout(60000)
test.use({ screenshot: 'only-on-failure' })

let out = null
test.beforeAll(async () => {
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('color-pick.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  const { build } = createRequire(import.meta.url)(from)
  out = mkdtempSync(join(tmpdir(), 'color-pick-'))
  const stubs = join(PAGE, 'stubs.js')
  await build({
    entryPoints: [join(PAGE, 'page.jsx')], outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app without Meteor', setup(b) {
      b.onResolve({ filter: /^meteor\// }, () => ({ path: stubs }))
      b.onResolve({ filter: /^stylis\/dist\/umd\/stylis\.js$/ }, () => ({ path: join(APP, 'node_modules/stylis/dist/umd/stylis.js') }))
      // one React for the page, the bars and the engine: the app's
      b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, (one) => (one.pluginData === 'app' ? null : b.resolve(one.path, { resolveDir: APP, kind: one.kind, pluginData: 'app' })))
      b.onResolve({ filter: /^@app\// }, (one) => ({ path: join(APP, one.path.slice(5)) }))
      b.onResolve({ filter: /^\/imports\// }, (one) => b.resolve(`.${one.path}`, { resolveDir: APP, kind: one.kind }))
    } }],
  })
})
test.afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }) })

let broken = []
test.beforeEach(() => { broken = [] })
test.afterEach(() => { expect(broken, 'errors on the page').toEqual([]) })

/** nodes: what the slate holds, when not the invitation and its notes. */
async function open(browser, width, nodes = null) {
  const [w, h] = SIZES[width]
  const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: width === 390 })
  if (nodes) await context.addInitScript((given) => { window.given = given }, nodes)
  const page = await context.newPage()
  page.on('pageerror', (error) => broken.push(error.message))
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/page.css"><body style="margin:0"><div id="root"></div><script type="module" src="/page.js"></script>' })
    const file = join(out, basename(pathname))
    return existsSync(file) ? route.fulfill({ contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
  })
  await page.goto(`${ORIGIN}/`)
  await page.waitForFunction(() => window.page?.ready(), null, { timeout: 20000 })
  await page.waitForTimeout(900) // (the first step of the undo history is the slate as it opened)
  return page
}
const counts = (page) => page.evaluate(() => ({ sent: window.page.count.sent, changed: window.page.count.changed, others: window.page.count.others }))
const options = (page, id) => page.evaluate((one) => window.page.options(one), id)
const doc = (page) => page.evaluate(() => window.page.doc())
/** What the slate holds and what it shows. */
const whole = async (page) => ({ doc: await doc(page), drawn: (await page.evaluate(() => window.page.drawn())).replaceAll(' stroke-dasharray="none"', '').replaceAll(' stroke-opacity="1"', '') }) // (a border put back says these two aloud; they are what a border is without them)
/** Moves of the browser's own picker over a second; what the note's drawing looks like after each. */
const moves = (page, input, colors, id) => page.evaluate(async ([where, list, note]) => {
  const el = document.querySelector(where), looks = []
  for (const color of list) {
    el.value = color
    el.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise((done) => { setTimeout(done, 50) })
    looks.push(note === 'background' ? window.page.background().css : window.page.paint(note))
  }
  return looks
}, [input, colors, id])
const close = async (page, input) => { await page.evaluate((where) => document.querySelector(where).dispatchEvent(new Event('change', { bubbles: true })), input); await page.waitForTimeout(700) }
const differing = (looks) => new Set(looks).size

/** One pick with the browser's own picker, from the first move to the undo and the redo. */
async function pick(page, { input, id, last, chosen }) {
  const before = await whole(page), at = await counts(page)
  const looks = await moves(page, input, drag(last), id)
  expect(differing(looks), 'every move is drawn').toBe(20)
  expect(await counts(page), 'nothing sent, saved or counted as someone else\'s while it is picked').toEqual(at)
  const seen = id === 'background' ? null : await page.evaluate((one) => window.page.paint(one), id)
  await close(page, input)
  // (told to the page once for each note whose color changes, all in one moment: one save, which color-pick-live.spec.mjs counts)
  const now = await counts(page)
  expect(now.sent - at.sent, 'sent once').toBe(1)
  expect(now.changed, 'and saved').toBeGreaterThan(at.changed)
  if (seen) expect(await page.evaluate((one) => window.page.paint(one), id), 'what is kept looks as what was seen').toBe(seen)
  await chosen(page)
  const after = await whole(page)
  await page.evaluate(() => window.page.undo()); await page.waitForTimeout(400)
  expect((await doc(page)).nodes, 'one Undo takes the whole pick back').toEqual(before.doc.nodes)
  await page.evaluate(() => window.page.redo()); await page.waitForTimeout(400)
  expect((await doc(page)).nodes).toEqual(after.doc.nodes)
}
/** Escape in the middle of a pick: the slate is as it was, in its data and in its drawing, and nothing was sent. */
async function escape(page, { input, id }) {
  const before = await whole(page), at = await counts(page), was = await page.locator(input).inputValue()
  await moves(page, input, drag('#010203'), id)
  await page.evaluate((where) => document.querySelector(where).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })), input)
  await page.waitForTimeout(700)
  expect(await whole(page)).toEqual(before)
  expect(await counts(page)).toEqual(at)
  if (await page.locator(input).count()) expect(await page.locator(input).inputValue()).toBe(was)
}
const press = (page, selector) => page.locator(selector).first().click()
const lower = (value) => String(value).toLowerCase()

for (const width of [1440, 390]) {
  test(`${width}px: the color of a drawing on a page`, async ({ browser }) => {
    const page = await open(browser, width), input = '[data-thing-color]'
    await page.evaluate(() => window.page.select('inv-bird'))
    const colors = page.getByRole('button', { name: /colors/i }).first()
    await colors.click({ timeout: 10000 })
    await page.locator(input).waitFor()
    expect(await page.locator(input).inputValue(), 'the picker opens on the drawing\'s own color').toBe('#c8372d')
    await escape(page, { input, id: 'inv-bird' })
    if (!(await page.locator(input).count())) await colors.click()
    await pick(page, { input, id: 'inv-bird', last: '#2a7fba', chosen: async () => {
      const { artwork } = await options(page, 'inv-bird')
      expect(lower(artwork.tokens.main)).toBe('#2a7fba')
    } })
    await page.context().close()
  })

  test(`${width}px: the color of a page`, async ({ browser }) => {
    const page = await open(browser, width), input = '[data-page-color]'
    await page.evaluate(() => window.page.select('inv'))
    const look = page.getByRole('button', { name: /look|colors/i }).first()
    await look.click({ timeout: 10000 })
    await page.locator(input).waitFor({ state: 'attached' })
    await escape(page, { input, id: 'inv' })
    if (!(await page.locator(input).count())) await look.click()
    // a dark page: its words turn light, as for a color chosen at once
    await pick(page, { input, id: 'inv', last: '#10202b', chosen: async () => {
      expect(lower((await options(page, 'inv')).backgroundColor)).toBe('#10202b')
      expect(lower((await options(page, 'inv-names')).foregroundColor)).not.toBe('#3b1f14')
    } })
    await page.context().close()
  })
}

test('a gradient of the slate\'s background', async ({ browser }) => {
  const page = await open(browser, 1440), input = '[data-slate-gradient-color="0"]'
  await page.evaluate(() => window.page.showBackground())
  await press(page, '[data-slate-background-mode="gradient"]')
  await page.locator(input).waitFor()
  const before = await page.evaluate(() => window.page.background())
  await escape(page, { input, id: 'background' })
  expect(await page.evaluate(() => window.page.background())).toEqual(before)
  await pick(page, { input, id: 'background', last: '#2a7fba', chosen: async () => expect(JSON.stringify((await page.evaluate(() => window.page.background())).style)).toContain('#2a7fba') })
  await page.context().close()
})

// The custom color of a note's fill, border and words, and of a line: the app's own picker, under a real pointer.
const WHAT = {
  fill: { select: 'n1', button: 'Fill color', seen: 'n1', read: async (page) => lower((await options(page, 'n1')).backgroundColor) },
  border: { select: 'n1', button: /^Border/, seen: 'n1', read: async (page) => lower((await options(page, 'n1')).borderColor) },
  words: { select: 'n1', button: 'Text color', seen: 'n1', read: async (page) => lower((await options(page, 'n1')).fontColor) },
  line: { select: 'line', button: 'Line color', read: async (page) => lower((await page.evaluate(() => window.page.line())).lineColor) },
}
async function custom(page, { select, button }) {
  await page.evaluate((id) => window.page.select(id), select)
  await page.waitForTimeout(500)
  await page.getByRole('toolbar').getByRole('button', { name: button }).first().click({ timeout: 10000 })
  await page.locator('.sb-plus').last().click()
  await page.locator('.react-colorful__saturation').waitFor()
}
/** A drag through the picker in twenty steps, the button still down at the end; the color the slate holds after each. */
async function dragThrough(page, read) {
  const box = await page.locator('.react-colorful__saturation').boundingBox(), held = []
  await page.mouse.move(box.x + box.width - 6, box.y + 8)
  await page.mouse.down()
  for (let i = 1; i <= 20; i += 1) {
    await page.mouse.move(box.x + box.width - 6 - i * (box.width / 30), box.y + 8 + i * (box.height / 30))
    await page.waitForTimeout(50)
    held.push(await read(page))
  }
  return held
}

for (const [what, { read, ...where }] of Object.entries(WHAT)) {
  test(`the custom color of ${what === 'line' ? 'a line' : `a note's ${what}`}`, async ({ browser }) => {
    const page = await open(browser, 1440)
    await custom(page, where)
    const before = await whole(page), at = await counts(page)
    expect(differing(await dragThrough(page, read)), 'every move is on the slate').toBeGreaterThan(17)
    await page.mouse.up()
    expect(await counts(page)).toEqual(at)
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.waitForTimeout(700)
    expect(await whole(page), 'Cancel puts it back').toEqual(before)
    expect(await counts(page)).toEqual(at)

    await page.locator('.sb-plus').last().click()
    await page.locator('.react-colorful__saturation').waitFor()
    await dragThrough(page, read); await page.mouse.up()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(700)
    expect(await whole(page), 'Escape too').toEqual(before)
    expect(await counts(page)).toEqual(at)

    if (!(await page.locator('.sb-plus').count())) await page.getByRole('toolbar').getByRole('button', { name: where.button }).first().click()
    await page.locator('.sb-plus').last().click()
    await page.locator('.react-colorful__saturation').waitFor()
    const last = (await dragThrough(page, read)).at(-1); await page.mouse.up()
    await page.getByRole('button', { name: 'Use color' }).click()
    await page.waitForTimeout(700)
    expect(await read(page)).toBe(last)
    // (a line's color and its opacity are two changes in the room, as they were; what the bar sends passes `others` too, as a swatch does)
    const now = await counts(page)
    expect(now.sent - at.sent, 'sent').toBeLessThanOrEqual(what === 'line' ? 2 : 1)
    await page.evaluate(() => window.page.undo()); await page.waitForTimeout(400)
    expect((await doc(page)).nodes, 'one Undo').toEqual(before.doc.nodes)
    await page.context().close()
  })
}

test('a page that is hidden in the middle of a pick keeps the color; a teammate\'s change meanwhile stays', async ({ browser }) => {
  const page = await open(browser, 1440), input = '[data-page-color]'
  await page.evaluate(() => window.page.select('inv'))
  await page.getByRole('button', { name: /look|colors/i }).first().click()
  await page.locator(input).waitFor({ state: 'attached' })
  const at = await counts(page)
  await moves(page, input, drag('#dfe9f2').slice(0, 10), 'inv')
  await page.evaluate(() => window.page.heard({ type: 'onNodeTextChanged', data: { id: 'inv-line', text: 'will be married' } }))
  await moves(page, input, ['#dfe9f2'], 'inv')
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  })
  expect(lower((await options(page, 'inv')).backgroundColor), 'at once: the page may be gone after this').toBe('#dfe9f2')
  await page.waitForTimeout(700)
  const now = await counts(page)
  expect([now.sent - at.sent, now.changed - at.changed]).toEqual([1, 1])
  expect((await options(page, 'inv-line')).text).toBe('will be married')
  await page.context().close()
})

const sizeList = async (page, width) => { await page.evaluate(() => window.page.select('notice')); await page.getByRole('button', { name: width === 390 ? 'Size of the page' : /: page size$/ }).click() }
for (const width of [1440, 390]) test(`the size list at ${width}: a size this page is not made in is gray and says why, and nothing happens when it is pressed`, async ({ browser }) => {
  const page = await open(browser, width, crowdedNotice()), row = page.locator('[data-page-size="label"]'), why = row.locator('[data-page-refused]')
  await sizeList(page, width)
  const high = () => page.locator('[data-page-size]').evaluateAll((rows) => rows.map((el) => el.offsetHeight))
  const were = await high()
  await expect(why).toHaveText('Too small for every line')
  await expect(row).toHaveAttribute('aria-disabled', 'true')
  await expect(page.locator('[data-page-size="sticker"]')).not.toHaveAttribute('aria-disabled', 'true')
  expect(await high(), 'no row moves under a finger when the reasons come').toEqual(were)
  await row.scrollIntoViewIfNeeded()
  const [outer, inner] = [await row.boundingBox(), await why.boundingBox()]
  expect(inner.x + inner.width <= outer.x + outer.width && inner.y >= outer.y && inner.y + inner.height <= outer.y + outer.height, 'the reason stands in its row').toBe(true)
  const at = await counts(page), before = await doc(page)
  await row.click({ force: true })
  // the same size typed by hand names the lines, where it was asked for
  await page.locator('[data-page-width]').fill('3'); await page.locator('[data-page-height]').fill('2')
  await page.locator('[data-page-set]').click()
  await expect(page.getByRole('alert').filter({ hasText: 'Choose another size.' })).toHaveText(/^Too small for “.+” and \d more lines\. Choose another size\.$/)
  await page.waitForTimeout(700)
  expect([(await doc(page)).nodes, await counts(page)]).toEqual([before.nodes, at])
  // one that is made still is, with one press
  await page.locator('[data-page-size="sticker"]').click()
  await expect.poll(async () => { const { page: now } = await options(page, 'notice'); return [now.w, now.h, now.unit] }).toEqual([3, 3, 'in'])
  await page.context().close()
})
for (const width of [1440, 390]) test(`the size list at ${width}: with a locked line every size is gray, and one line says why`, async ({ browser }) => {
  const nodes = crowdedNotice(); nodes[3].options.isLocked = true
  const page = await open(browser, width, nodes), stuck = page.locator('[data-page-stuck]')
  await sizeList(page, width)
  await expect(stuck).toHaveText(/is locked, and another size moves everything\. Unlock it first/)
  await expect(page.locator('[data-page-size][aria-disabled="true"]')).toHaveCount(24) // (all but the one it has)
  await page.locator('[data-page-size="photo-8x8"]').scrollIntoViewIfNeeded()
  await expect(stuck).toBeInViewport({ ratio: 1 })
  const before = await doc(page)
  await page.locator('[data-page-size="photo-8x8"]').click({ force: true })
  await page.locator('[data-page-width]').fill('6'); await page.locator('[data-page-set]').click({ force: true })
  await page.waitForTimeout(500)
  expect((await doc(page)).nodes).toEqual(before.nodes)
  await expect(page.getByText(/is locked, and another size/).filter({ visible: true })).toHaveCount(1)
  await page.context().close()
})
test('the size list follows what a teammate changes, and keeps its reasons meanwhile', async ({ browser }) => {
  const page = await open(browser, 1440, crowdedNotice()), gray = page.locator('[data-page-refused]')
  await sizeList(page, 1440)
  await expect(gray).not.toHaveCount(0)
  const most = await gray.count()
  await page.evaluate(() => { window.least = Infinity; const look = () => { window.least = Math.min(window.least, document.querySelectorAll('[data-page-refused]').length); window.frame = requestAnimationFrame(look) }; look() })
  for (let i = 0; i < 6; i += 1) { await page.evaluate((n) => window.page.heard({ type: 'onNodeTextChanged', data: { id: 'notice-3', text: `Children come with a grown-up ${n}` } }), i); await page.waitForTimeout(200) }
  expect(await page.evaluate(() => { cancelAnimationFrame(window.frame); return window.least }), 'they do not come and go while somebody types').toBe(most)
  // a filled line is a plain box, which may take another shape: business cards are made then
  const which = () => page.locator('[data-page-size]:has([data-page-refused])').evaluateAll((rows) => rows.map((el) => el.dataset.pageSize)), were = await which()
  expect(were).toContain('business-card-us')
  await page.evaluate(() => { for (const { options: o } of window.page.doc().nodes) if (o.id !== 'notice') window.page.heard({ type: 'onNodeColorChanged', data: { id: o.id, color: '#ffcc00', backgroundColor: '#ffcc00' } }) })
  await expect.poll(which).not.toContain('business-card-us')
  await page.locator('[data-page-size="business-card-us"]').click()
  await expect.poll(async () => { const { page: now } = await options(page, 'notice'); return [now.w, now.h] }).toEqual([3.5, 2])
  await page.context().close()
})
