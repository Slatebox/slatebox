// Deleting a board, in a real browser on the real engine with the app's own bar, menu, question, key and Undo, at 1440 and 390:
// the board goes with everything on it, the other one stays as it is drawn, and one Undo brings it back as it was. No app is
// needed: the page (fixtures/board-away) is bundled here. The server's part: board-away.test.mjs.
//   npx playwright test -c scripts/playwright.config.mjs board-away.spec.mjs
// Needs esbuild: the engine checkout's (web/app/node_modules/slateboxjs, or SLATEBOXJS_ROOT) or this repo's.
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = resolve(HERE, '../web/app')
const PAGE = join(HERE, 'fixtures/board-away')
const ORIGIN = 'http://board-away.test'
const SIZES = { 1440: [1440, 900], 390: [390, 844] }
const SHOTS = process.env.SHOTS || null

test.setTimeout(60000)
test.use({ screenshot: 'only-on-failure' })

let out = null
test.beforeAll(async () => {
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('board-away.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  const { build } = createRequire(import.meta.url)(from)
  out = mkdtempSync(join(tmpdir(), 'board-away-'))
  const stubs = join(PAGE, 'stubs.js')
  await build({
    entryPoints: [join(PAGE, 'page.jsx')], outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app without Meteor', setup(b) {
      b.onResolve({ filter: /^meteor\// }, () => ({ path: stubs }))
      b.onResolve({ filter: /(creativeSlateStates|createAnonymousUser|client\/learn|delight\/cheer)$/ }, () => ({ path: stubs }))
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

async function open(browser, width, query = '') {
  const [w, h] = SIZES[width]
  const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: width === 390 })
  const page = await context.newPage()
  page.on('pageerror', (error) => broken.push(error.message))
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/page.css"><body style="margin:0"><div id="root"></div><script type="module" src="/page.js"></script>' })
    const file = join(out, basename(pathname))
    return existsSync(file) ? route.fulfill({ contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
  })
  await page.goto(`${ORIGIN}/${query}`)
  await page.waitForFunction(() => window.page?.ready(), null, { timeout: 20000 })
  await page.waitForTimeout(900) // (the first step of the undo history is the slate as it opened)
  return page
}
const drawn = (page) => page.evaluate(() => window.page.drawn())
const slate = (page) => page.evaluate(() => window.page.slate())
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)
const said = (page) => page.locator('[data-board-away]')
/** (the board's own hook frames the first board once it is drawn; the second one stands beside it) */
const look = (page) => page.waitForTimeout(600)
/** The menu of a board: by the chip beside its gear on a laptop, on the bar of a column on a phone. */
async function menu(page, width, id = 'main') {
  if (width === 390) { await page.locator('[data-node-id^="lane-"]').first().tap({ position: { x: 20, y: 10 } }); await page.locator('.sb-style-bar [data-board-more]').click() }
  else {
    const box = await page.evaluate((one) => window.page.box(one), id)
    await page.mouse.move((box.left + box.right) / 2, box.top + 8, { steps: 4 })
    await page.locator('.sb-gears [data-board-more]').click()
  }
  await expect(page.locator('[role="menu"]')).toBeVisible()
}

for (const width of [1440, 390]) {
  test(`at ${width}: the first board goes by its menu, the other stays, and Undo brings it back as it was`, async ({ browser }) => {
    const page = await open(browser, width)
    await look(page)
    const was = await slate(page), before = await drawn(page)
    await menu(page, width)
    await page.waitForTimeout(350)
    await shot(page, `menu-${width}`)
    const paper = await page.locator('[role="menu"]').boundingBox()
    expect(paper.x >= 0 && paper.x + paper.width <= SIZES[width][0], 'the menu is on the screen').toBe(true)
    await page.locator('[data-board-delete]').click()
    await expect(said(page)).toContainText('Deleted “Sprint 14 retro”.')
    await expect.poll(() => drawn(page)).toEqual({ main: 0, b2: before.b2 })
    await page.waitForTimeout(350)
    await shot(page, `deleted-${width}`)
    await page.locator('[data-board-undo]').click()
    await expect.poll(() => drawn(page)).toEqual(before)
    const back = await slate(page)
    expect(back.creative.model).toEqual(was.creative.model)
    expect(back.boards.b2).toEqual(was.boards.b2)
    await expect(said(page)).toHaveCount(0)
    await shot(page, `back-${width}`)
  })
}

test('somebody else’s change is drawn with no error on the page, and a field that waits for its card hears of it', async ({ browser }) => {
  const page = await open(browser, 1440)
  await look(page)
  const before = await page.evaluate(() => window.page.told())
  await page.evaluate(() => window.page.others('Deploys went out hourly'))
  await expect(page.locator('[data-node-id^="card-"]').filter({ hasText: 'went out hourly' })).toHaveCount(1)
  await expect.poll(() => page.evaluate(() => window.page.told())).toBeGreaterThan(before)
})

test('on a phone the words that a board was deleted leave its neighbor’s menu free; the canvas’s own Undo takes them away', async ({ browser }) => {
  const page = await open(browser, 390)
  await look(page)
  const before = await drawn(page)
  await page.evaluate(() => window.page.remove('b2'))
  await expect(said(page)).toContainText('Deleted “Launch week retro”.')
  await page.waitForTimeout(400)
  await menu(page, 390)
  await shot(page, 'beside-the-words-390')
  const [words, bar] = [await said(page).boundingBox(), await page.locator('.sb-style-bar').boundingBox()]
  expect(bar.y >= words.y + words.height || bar.y + bar.height <= words.y, 'neither lies on the other').toBe(true)
  await page.keyboard.press('Escape')
  await page.evaluate(() => { window.page.undo() })
  await expect.poll(() => drawn(page)).toEqual(before)
  await expect(said(page)).toHaveCount(0)
})

test('Undo moves nobody’s view: the board comes back where it was, whatever the person looks at by then', async ({ browser }) => {
  const page = await open(browser, 1440)
  await look(page)
  const before = await drawn(page), view = () => page.evaluate(() => window.page.view())
  await menu(page, 1440)
  await page.locator('[data-board-delete]').click()
  await expect.poll(() => drawn(page)).toEqual({ main: 0, b2: before.b2 })
  await page.mouse.move(700, 500)
  await page.mouse.wheel(240, 90)
  await page.waitForTimeout(400)
  const seen = await view()
  await page.locator('[data-board-undo]').click()
  await expect.poll(() => drawn(page)).toEqual(before)
  await page.waitForTimeout(1200)
  expect(await view()).toEqual(seen)
})

test('a slate that stored no place for its first board: deleted by anybody and undone, it stands where it stood', async ({ browser }) => {
  const page = await open(browser, 1440, '?place=none')
  await look(page)
  const box = () => page.evaluate(() => window.page.box('main')), stood = await box(), before = await drawn(page)
  await page.evaluate(() => window.page.keepOff('main'))
  await expect.poll(async () => (await drawn(page)).main).toBe(0)
  await said(page).locator('[data-board-undo]').click()
  await expect.poll(() => drawn(page)).toEqual(before)
  await look(page)
  expect(await box()).toEqual(stood)
  await shot(page, 'no-place-back')
})

test('a deletion an agent suggested, kept by this person: said, and one Undo of the canvas brings the board back', async ({ browser }) => {
  const page = await open(browser, 1440)
  await look(page)
  const before = await drawn(page)
  await page.evaluate(() => window.page.keepOff('main'))
  await expect(said(page)).toContainText('Deleted “Sprint 14 retro”.')
  await expect.poll(() => drawn(page)).toEqual({ main: 0, b2: before.b2 })
  await page.evaluate(() => window.page.undo())
  await expect.poll(() => drawn(page)).toEqual(before)
  expect(await page.evaluate(() => window.page.decided), 'by that suggestion’s own Undo').toEqual(['undo', 'a1'])
})

// Two people kept the same deletion at once: the phone's was the one that counted, and its page said nothing.
for (const width of [1440, 390]) test(`at ${width}: the answer to a Keep that comes while the page goes on to the next board is said too, with its Undo`, async ({ browser }) => {
  const page = await open(browser, width)
  await look(page)
  const before = await drawn(page)
  await page.evaluate(() => window.page.keepOff('main', true))
  await expect(said(page)).toContainText('Deleted “Sprint 14 retro”.')
  await page.locator('[data-board-undo]').click()
  await expect.poll(() => drawn(page)).toEqual(before)
  await expect(said(page)).toHaveCount(0)
})
for (const width of [1440, 390]) test(`at ${width}: whoever opened the slate by its link and keeps the deletion reads it too, and their Undo is of that slate`, async ({ browser }) => {
  const page = await open(browser, width, '?link=1')
  await look(page)
  const before = await drawn(page)
  await page.evaluate(() => window.page.keepOff('main'))
  await expect(said(page)).toContainText('Deleted “Sprint 14 retro”.')
  await page.locator('[data-board-undo]').click()
  await expect.poll(() => drawn(page)).toEqual(before)
  expect(await page.evaluate(() => [window.page.decidedOn, ...window.page.decided])).toEqual(['s1', 'undo', 'a1'])
})
test('the Delete key with the board in focus, then the canvas’s own Undo and Redo', async ({ browser }) => {
  const page = await open(browser, 1440)
  await look(page)
  const before = await drawn(page)
  await page.keyboard.press('Delete')
  expect(await drawn(page), 'no board in focus: the key does nothing').toEqual(before)
  await page.evaluate(() => window.page.focus('b2'))
  await expect.poll(() => page.evaluate(() => window.page.boards().find(({ focus }) => focus)?.boardId)).toBe('b2')
  await page.waitForTimeout(700)
  await shot(page, 'focus-1440')
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-lane-add]:not([data-workshop-focused])')).opacity), 'the other board’s Add a card fades with it').toBe('0.32')
  await page.keyboard.press('Delete')
  await expect.poll(() => drawn(page)).toEqual({ main: before.main, b2: 0 })
  await page.evaluate(() => window.page.undo())
  await expect.poll(() => drawn(page)).toEqual(before)
  await page.evaluate(() => window.page.redo())
  await expect.poll(() => drawn(page)).toEqual({ main: before.main, b2: 0 })
})

test('a board others worked on asks once, saying how many cards; Keep it keeps it', async ({ browser }) => {
  const page = await open(browser, 1440, '?others=1')
  await look(page)
  const before = await drawn(page)
  await menu(page, 1440)
  await page.locator('[data-board-delete]').click()
  await expect(page.getByRole('dialog')).toContainText('Its 3 cards go with it.')
  await page.waitForTimeout(350)
  await shot(page, 'asks-1440')
  await page.getByRole('button', { name: 'Keep it' }).click()
  await page.waitForTimeout(300)
  expect(await drawn(page)).toEqual(before)
  await menu(page, 1440)
  await page.locator('[data-board-delete]').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete board' }).click()
  await expect.poll(() => drawn(page)).toEqual({ main: 0, b2: before.b2 })
})

test('where it isn’t theirs to delete, the menu says why, with no dead button', async ({ browser }) => {
  const page = await open(browser, 390, '?no=' + encodeURIComponent('Only whoever runs this class can delete this board.'))
  await look(page)
  await menu(page, 390)
  await expect(page.locator('[data-board-stays]')).toHaveText('Only whoever runs this class can delete this board.')
  await expect(page.locator('[data-board-delete]')).toHaveCount(0)
  await page.waitForTimeout(350)
  await shot(page, 'why-390')
})
