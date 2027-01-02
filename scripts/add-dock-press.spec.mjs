// The + in the corner of a slate (QuickNodeActions) in a real browser: one press opens its menu and the next shuts it, however long
// each is held, by mouse, finger and keyboard. A press gives the + the focus, which opens the menu before the press is let go;
// letting go shut it again. Only a browser gives that focus, so this is not a simulated page's to say. No app is needed: the page
// (fixtures/add-dock) is bundled here. The same on a whole board, with someone joining: join-race.spec.mjs.
//   npx playwright test -c scripts/playwright.config.mjs add-dock-press.spec.mjs
// Needs esbuild: the engine checkout's (web/app/node_modules/slateboxjs, or SLATEBOXJS_ROOT) or this repo's.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = resolve(HERE, '../web/app')
const ORIGIN = 'http://add-dock.test'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const HOLDS = [0, 90, 600]

test.setTimeout(60000)
if (process.env.SLATEBOX_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } })

let out = null
test.beforeAll(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('add-dock-press.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  const { build } = createRequire(import.meta.url)(from)
  out = mkdtempSync(join(tmpdir(), 'add-dock-'))
  const stubs = join(HERE, 'fixtures/board-away/stubs.js')
  await build({
    entryPoints: [join(HERE, 'fixtures/add-dock/page.jsx')], outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app without Meteor', setup(b) {
      b.onResolve({ filter: /^meteor\// }, () => ({ path: stubs }))
      // the library's row and the shape maker are not what is pressed here
      b.onResolve({ filter: /(library\/libraryBus|shapes\/ShapeMaker)$/ }, () => ({ path: 'none', namespace: 'none' }))
      b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'export const loadBoardsRows = async () => ({ BoardsDock: () => null }); export default () => null', loader: 'js' }))
      b.onResolve({ filter: /^stylis\/dist\/umd\/stylis\.js$/ }, () => ({ path: join(APP, 'node_modules/stylis/dist/umd/stylis.js') }))
      b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, (one) => (one.pluginData === 'app' ? null : b.resolve(one.path, { resolveDir: APP, kind: one.kind, pluginData: 'app' })))
      b.onResolve({ filter: /^@app\// }, (one) => ({ path: join(APP, one.path.slice(5)) }))
      b.onResolve({ filter: /^\/imports\// }, (one) => b.resolve(`.${one.path}`, { resolveDir: APP, kind: one.kind }))
    } }],
  })
})
test.afterAll(() => { if (out) rmSync(out, { recursive: true, force: true }) })

async function open(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options })
  const page = await context.newPage()
  page.broken = []
  page.on('pageerror', (error) => page.broken.push(error.message))
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="margin:0"><div id="root"></div><script type="module" src="/page.js"></script>' })
    const file = join(out, basename(pathname))
    return existsSync(file) ? route.fulfill({ contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
  })
  await page.goto(`${ORIGIN}/`)
  const plus = page.getByRole('button', { name: 'Slatebox - quickly add a node' })
  await plus.waitFor({ state: 'visible', timeout: 20000 })
  return { page, plus }
}

const isOpen = (page) => page.evaluate(() => !document.querySelector('.sb-add-dock .MuiSpeedDial-actions').classList.contains('MuiSpeedDial-actionsClosed'))
/** The menu is as `open` says, and still is a moment later: a press that shuts what it opened does so on its release. */
async function stays(page, open, message) {
  await expect.poll(() => isOpen(page), { timeout: 5000, message }).toBe(open)
  await page.waitForTimeout(600)
  expect(await isOpen(page), message).toBe(open)
}

for (const hold of HOLDS) test(`a press held ${hold} ms opens the menu, and the next shuts it`, async ({ browser }) => {
  const { page, plus } = await open(browser)
  await plus.click({ delay: hold })
  await stays(page, true, 'the first press opens it')
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `add-dock-${hold}.png`) })
  await plus.click({ delay: hold })
  await stays(page, false, 'the next one shuts it')
  expect(page.broken).toEqual([])
})

test('a double click leaves it open; Enter and Space open and shut it', async ({ browser }) => {
  const { page, plus } = await open(browser)
  await plus.dblclick()
  await stays(page, true, 'a double click')
  await plus.press('Enter')
  await stays(page, false, 'Enter shuts it')
  await plus.press('Space')
  await stays(page, true, 'Space opens it')
  await plus.press('Enter')
  await stays(page, false, 'Enter shuts it again')
  expect(page.broken).toEqual([])
})

test('a finger opens it, and the next tap shuts it', async ({ browser }) => {
  const { page, plus } = await open(browser, { viewport: { width: 1180, height: 820 }, hasTouch: true })
  await plus.tap()
  await stays(page, true, 'a tap opens it')
  await plus.tap()
  await stays(page, false, 'the next tap shuts it')
  expect(page.broken).toEqual([])
})
