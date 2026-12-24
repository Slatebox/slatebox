// Where the canvas looks once a preview is kept, in a real browser: the real engine with the app's own preview hook and
// board hook (useConversationPreview.js, useWorkshopOnCanvas.js) at 390, 820 and 1440, the chat open and closed. No app
// is needed: the page (fixtures/kept-view) is bundled here, with a stand-in for Meteor, and served to the browser alone.
//   npx playwright test -c scripts/playwright.config.mjs kept-view.spec.mjs
// Needs esbuild: the engine checkout's (web/app/node_modules/slateboxjs, or SLATEBOXJS_ROOT) or this repo's.
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = resolve(HERE, '../web/app')
const PAGE = join(HERE, 'fixtures/kept-view')
const ORIGIN = 'http://kept-view.test'
// The canvas under the page's header at each width: the chat open, and closed.
const SIZES = {
  1440: { window: [1440, 900], open: { width: 1096, height: 835 }, closed: { width: 1440, height: 835 } },
  820: { window: [820, 1124], open: { width: 820, height: 711 }, closed: { width: 820, height: 1059 } },
  390: { window: [390, 788], open: { width: 390, height: 402 }, closed: { width: 390, height: 723 } },
}
const WIDTHS = [1440, 820, 390]
const drawing = (xPos, yPos) => ({ id: 'fox', text: 'fox', xPos, yPos, width: 320, height: 320 })
const previewOf = (note) => ({ canvas: { nodes: [{ options: note }] } })
const BOARD_AT = { x: 5040, y: 5040 }

let out = null
test.beforeAll(async () => {
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('kept-view.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  const { build } = createRequire(import.meta.url)(from)
  out = mkdtempSync(join(tmpdir(), 'kept-view-'))
  const stubs = join(PAGE, 'stubs.js')
  await build({
    entryPoints: [join(PAGE, 'page.jsx')], outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app without Meteor', setup(b) {
      b.onResolve({ filter: /^meteor\// }, () => ({ path: stubs }))
      b.onResolve({ filter: /(creativeSlateStates|createAnonymousUser|client\/learn|delight\/cheer)$/ }, () => ({ path: stubs }))
      // one React for the page, the hooks and the engine: the app's
      b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, (one) => (one.pluginData === 'app' ? null : b.resolve(one.path, { resolveDir: APP, kind: one.kind, pluginData: 'app' })))
      b.onResolve({ filter: /^@app\// }, (one) => ({ path: join(APP, one.path.slice(5)) }))
      b.onResolve({ filter: /^\/imports\// }, (one) => b.resolve(`.${one.path}`, { resolveDir: APP, kind: one.kind }))
    } }],
  })
})
test.afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }) })

/** The page at one width, its chat open, looking at (5000, 5000). */
async function open(browser, width, broken) {
  const { window: [w, h], open: size } = SIZES[width]
  const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: width === 390 })
  const page = await context.newPage()
  page.on('pageerror', (error) => broken.push(error.message))
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="root"></div><script type="module" src="/page.js"></script>' })
    const file = join(out, basename(pathname))
    return existsSync(file) ? route.fulfill({ contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
  })
  await page.goto(`${ORIGIN}/?w=${size.width}&h=${size.height}`)
  await started(page)
  return page
}
async function started(page) {
  await page.waitForFunction(() => window.page?.ready(), null, { timeout: 15000 })
  await page.evaluate(async () => { await window.page.wait(300); window.page.look(5000, 5000) })
}
const change = (page, part, ms) => page.evaluate(([one, time]) => window.page.change(one, time), [part, ms])
const spot = (page, id = 'fox') => page.evaluate((one) => window.page.spot(one), id)
const view = (page) => page.evaluate(() => window.page.view())
/** Keep the preview on show: its notes become the slate's own as it goes. */
const keep = (page, note) => page.evaluate(async (one) => { window.page.stay(); window.page.addNote(one); await window.page.change({ preview: null }) }, note)

const near = (now, was, what) => { for (const side of ['left', 'top']) expect(Math.abs(now[side] - was[side]), `${what}: ${side} ${was[side]} → ${now[side]}`).toBeLessThan(1) }
const sameView = (now, was, what) => { for (const side of ['x', 'y', 'zoom']) expect(Math.abs(now[side] - was[side]), `${what}: ${side} ${was[side]} → ${now[side]}`).toBeLessThan(side === 'zoom' ? 0.001 : 1) }
const whole = (at, size, what) => {
  expect(Math.min(at.left, at.top, size.width - at.left - at.width, size.height - at.top - at.height), `${what}: all of it in view, ${JSON.stringify(at)}`).toBeGreaterThanOrEqual(-1)
}

let broken = []
test.beforeEach(() => { broken = [] })
test.afterEach(() => { expect(broken, 'errors on the page').toEqual([]) })

for (const width of WIDTHS) {
  const { open: opened, closed } = SIZES[width]

  test(`${width}px: a drawing is kept where its preview was, and stays there as the chat closes and opens`, async ({ browser }) => {
    const page = await open(browser, width, broken)
    const fox = drawing(5040, 5040)
    await change(page, { preview: previewOf(fox) })
    const before = await view(page)
    await keep(page, fox)
    sameView(await view(page), before, 'kept')
    const kept = await spot(page)
    whole(kept, opened, 'kept')
    await change(page, closed)
    near(await spot(page), kept, 'the chat closed')
    await change(page, opened)
    near(await spot(page), kept, 'the chat opened')
    await page.context().close()
  })

  test(`${width}px: kept while part of it is out of view, it is shown whole, and the chat closing does not move it again`, async ({ browser }) => {
    const page = await open(browser, width, broken)
    const fox = drawing(5040, 5040)
    await change(page, { preview: previewOf(fox) })
    // the person looks away from it, across and down, so its far corner is cut off
    await page.evaluate(({ height, width: across }) => { const { x, y, zoom } = window.page.view(); window.page.look(x - across * 0.6 / zoom, y - height * 0.6 / zoom, zoom) }, opened)
    const away = await view(page)
    await keep(page, fox)
    expect(await view(page), 'Keep moved the view').not.toEqual(away)
    const kept = await spot(page)
    whole(kept, opened, 'kept')
    await change(page, closed)
    near(await spot(page), kept, 'the chat closed')
    await change(page, opened)
    near(await spot(page), kept, 'the chat opened')
    await page.context().close()
  })

  test(`${width}px: a preview of plain notes keeps its view while a board just drawn settles`, async ({ browser }) => {
    const page = await open(browser, width, broken)
    await page.evaluate(async (origin) => { window.page.saveBoard(window.page.retro()); await window.page.change({ board: true, origin }, 900) }, BOARD_AT)
    const fitted = await view(page)
    // well past the board, so the view has to move to show it
    await change(page, { preview: previewOf(drawing(8000, 5040)) }, 300)
    const shown = await view(page)
    expect(Math.abs(shown.x - fitted.x), 'the preview was brought into view').toBeGreaterThan(100)
    await page.waitForTimeout(3600)
    sameView(await view(page), shown, 'once the board has settled')
    await page.context().close()
  })

  test(`${width}px: notes kept beside a board: the page opens again looking where it looked`, async ({ browser }) => {
    const page = await open(browser, width, broken)
    const fox = drawing(8000, 5040)
    const board = (origin) => page.evaluate(async (at) => { window.page.saveBoard(window.page.retro()); await window.page.change({ board: true, origin: at }, 900) }, origin)
    await board(BOARD_AT)
    await change(page, { preview: previewOf(fox) })
    const shown = await view(page)
    await page.evaluate(() => window.page.remember())
    await page.reload()
    await started(page)
    await page.evaluate((note) => window.page.addNote(note), fox)
    await board(BOARD_AT)
    sameView(await view(page), shown, 'opened again')
    // what a slate still loading does: it frames its own notes, and the board puts the view back
    await page.evaluate(async () => { window.page.look(0, 0); await window.page.wait(400) })
    sameView(await view(page), shown, 'after the load framed something else')
    const kept = await spot(page)
    await page.waitForTimeout(3400)
    // (a phone's canvas is as wide with the chat closed, so its board is not fitted again either)
    await change(page, closed, 700)
    near(await spot(page), kept, 'the chat closed')
    await page.context().close()
  })
}

test('1440px: notes kept beside a board while part of them is out of view: shown whole once open again, and not moved again', async ({ browser }) => {
  const page = await open(browser, 1440, broken)
  const fox = drawing(8000, 5040)
  await change(page, { preview: previewOf(fox) })
  await page.evaluate(() => { const { x, y } = window.page.view(); window.page.look(x - 650, y); window.page.remember() })
  await page.reload()
  await started(page)
  await page.evaluate(async ([note, origin]) => { window.page.addNote(note); window.page.saveBoard(window.page.retro()); await window.page.change({ board: true, origin }, 900) }, [fox, BOARD_AT])
  const kept = await spot(page)
  whole(kept, SIZES[1440].open, 'opened again')
  // the chat closes while the board still settles
  await change(page, SIZES[1440].closed, 700)
  near(await spot(page), kept, 'the chat closed')
  await page.context().close()
})

test('1440px: the chat closing beside a preview of plain notes does not fit the board under it', async ({ browser }) => {
  const page = await open(browser, 1440, broken)
  await page.evaluate(async (origin) => { window.page.saveBoard(window.page.retro()); await window.page.change({ board: true, origin }, 900) }, BOARD_AT)
  await change(page, { preview: previewOf(drawing(8000, 5040)) })
  const middle = async (size) => { const { x, y, zoom } = await view(page); return { x: x + size.width / zoom / 2, y: y + size.height / zoom / 2, zoom } }
  const shown = await middle(SIZES[1440].open)
  await change(page, SIZES[1440].closed, 700)
  sameView(await middle(SIZES[1440].closed), shown, 'the middle of the view')
  await page.context().close()
})

const UPRIGHT = SIZES[390].open, ON_ITS_SIDE = { width: 844, height: 300 }
for (const [turn, was, turned] of [['on its side', UPRIGHT, ON_ITS_SIDE], ['upright', ON_ITS_SIDE, UPRIGHT]]) for (const how of ['discarded', 'kept', 'replaced by another take, then discarded', 'a draft of another board, discarded'])
  test(`a phone turned ${turn} under a preview: the board waits, and is fitted once that is discarded, not kept: ${how}`, async ({ browser }) => {
    const page = await open(browser, 390, broken)
    // Its lanes wrap otherwise there, so giving back the center and zoom the person had does not pass for a fit.
    const middle = async (size) => { const { x, y, zoom } = await view(page); return { x: x + size.width / zoom / 2, y: y + size.height / zoom / 2, zoom } }
    await change(page, was)
    await page.evaluate(async (origin) => { window.page.saveBoard(window.page.retro()); await window.page.change({ board: true, origin }, 900) }, BOARD_AT)
    // what the board's own fit makes of the turned phone, with no preview in the way
    await change(page, turned, 700)
    const fitted = await view(page), fittedTurned = await middle(turned)
    await change(page, was, 700)
    const fittedWas = await middle(was)
    expect(Math.max(Math.abs(fittedWas.x - fittedTurned.x), Math.abs(fittedWas.y - fittedTurned.y), 100 * Math.abs(fittedWas.zoom - fittedTurned.zoom)), 'the two ways up are fitted differently').toBeGreaterThan(10)

    const fox = drawing(8000, 5040)
    if (how.startsWith('a draft')) {
      await page.evaluate(() => window.page.change({ preview: { canvas: { workshop: window.page.retro(), origin: { x: 8000, y: 5040 } } } }, 1200))
      expect(await page.locator('[data-workshop-draft]').count(), 'the draft is drawn').toBeGreaterThan(0)
      expect((await view(page)).x, 'the draft was brought into view').toBeGreaterThan(7000)
    } else await change(page, { preview: previewOf(fox) })
    const shown = await middle(was)
    await change(page, turned, 700)
    // The board has not taken the view: it is on what is shown still. A draft stays as it was; a drawing is seen whole on the
    // turned phone too, about the same middle (previewCamera.mjs), whatever zoom that takes.
    const now = await middle(turned)
    if (how.startsWith('a draft')) sameView(now, shown, 'the middle of the view')
    else {
      sameView({ ...now, zoom: shown.zoom }, shown, 'the middle of the view')
      const drawn = await page.locator('[data-node-id^="preview-"]').first().getAttribute('data-node-id')
      whole(await spot(page, drawn), turned, 'the drawing, on the turned phone')
    }
    if (how.startsWith('replaced')) {
      await change(page, { preview: previewOf({ ...fox, text: 'another fox' }) }, 700)
      expect(Math.abs((await view(page)).x - fitted.x), 'the next take is still on show').toBeGreaterThan(100)
    }
    if (how === 'kept') {
      // (a phone on its side is too short for it, so Keep may move the view, just enough to show all of it)
      await keep(page, fox)
      await page.waitForTimeout(500)
      whole(await spot(page), turned, 'kept')
    } else {
      await change(page, { preview: null }, 700)
      sameView(await view(page), fitted, 'the board, fitted to the turned phone')
    }
    await page.context().close()
  })

for (const [what, width, was, turned] of [['1440px: the chat closed', 1440, SIZES[1440].open, SIZES[1440].closed], ['a phone turned upright', 390, ON_ITS_SIDE, UPRIGHT], ['a phone turned on its side', 390, UPRIGHT, ON_ITS_SIDE]])
  for (const kind of ['plain notes', 'a draft of another board'])
    test(`${what} under a preview of ${kind}, on a slate with two boards: once it is discarded the view is on the first, which frames the page`, async ({ browser }) => {
      const page = await open(browser, width, broken)
      await change(page, was)
      await page.evaluate(async (origin) => {
        window.page.saveBoard(window.page.retro())
        window.page.saveBoard(window.page.retro(), { x: origin.x, y: origin.y + 1360 }, 's1:b2')
        await window.page.change({ board: true, second: true, origin }, 900)
      }, BOARD_AT)
      expect(await page.locator('[data-node-id^="b2:lane-"]').count(), 'the second board is drawn').toBeGreaterThan(0)
      // where the same change of size leaves the view with no preview up
      await change(page, turned, 700)
      const fitted = await view(page)
      await change(page, was, 700)
      if (kind === 'plain notes') await change(page, { preview: previewOf(drawing(8000, 5040)) })
      else await page.evaluate(() => window.page.change({ preview: { canvas: { workshop: window.page.retro(), origin: { x: 8000, y: 5040 } } } }, 1200))
      expect((await view(page)).x, 'the preview was brought into view').toBeGreaterThan(7000)
      await change(page, turned, 700)
      await change(page, { preview: null }, 700)
      sameView(await view(page), fitted, 'the first board')
      await page.context().close()
    })

test('1440px: the first board kept on a slate is where its preview was, and is not fitted again', async ({ browser }) => {
  const page = await open(browser, 1440, broken)
  await page.evaluate(async (origin) => { await window.page.change({ preview: { canvas: { workshop: window.page.retro(), origin } } }, 1200) }, BOARD_AT)
  const shown = await view(page)
  const draft = await page.evaluate(() => window.page.lane())
  expect(draft, 'the draft is drawn').toMatch(/^pv:lane-/)
  const lane = draft.replace(/^pv:/, '')
  const was = await spot(page, draft)
  await page.evaluate(async (origin) => { window.page.stay(); window.page.saveBoard(window.page.retro()); await window.page.change({ preview: null, board: true, origin }, 500) }, BOARD_AT)
  sameView(await view(page), shown, 'kept')
  near(await spot(page, lane), was, 'kept')
  await page.waitForTimeout(4000)
  near(await spot(page, lane), was, 'once the board has settled')
  await change(page, SIZES[1440].closed, 700)
  near(await spot(page, lane), was, 'the chat closed')
  await change(page, SIZES[1440].open, 700)
  near(await spot(page, lane), was, 'the chat opened')
  await page.context().close()
})
