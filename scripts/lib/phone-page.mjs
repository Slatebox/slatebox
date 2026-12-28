// The app's own parts on a page of a phone's size, in Chromium, with no app running: an entry (scripts/fixtures/phone-page)
// is bundled with the app's source, with the stand-in for Meteor of project-phone.spec.mjs, and opened from memory.
// Layout is what is checked with it (what is in sight, what lies over what), as jsdom has none.
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const APP = join(REPO, 'web/app')
const FIXTURES = join(REPO, 'scripts/fixtures')
const ORIGIN = 'http://phone-page.test'
const require = createRequire(import.meta.url)

let chromium = null
try { ({ chromium } = require('playwright')) } catch { /* said below */ }
const esbuild = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), REPO].filter((one) => one && existsSync(join(one, 'package.json')))
  .map((one) => { try { return createRequire(join(realpathSync(one), 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
/** Why these checks cannot run here, or false. */
export const missing = !chromium ? 'playwright is not installed' : !esbuild ? 'esbuild is not installed' : false

/** Bundles `entry` (a file of fixtures/phone-page) → { open(options), close() }; open → a page with the entry drawn. */
export async function phonePage(entry) {
  const out = mkdtempSync(join(tmpdir(), 'phone-page-'))
  const stubs = join(FIXTURES, 'project-page/stubs.js')
  await require(esbuild).build({
    entryPoints: { page: join(FIXTURES, 'phone-page', entry) }, outdir: out, bundle: true, splitting: true, format: 'esm', jsx: 'automatic', loader: { '.js': 'jsx', '.css': 'empty' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app without Meteor', setup(b) {
      // sign-in with a vendor is not on these pages: its two Meteor packages have no stand-in, so they are nothing here
      b.onLoad({ filter: /\/api\/client\/(microsoft|social)-signin\.js$/ }, async ({ path }) => ({ contents: readFileSync(path, 'utf8').replace(/^import \{ (OAuth|ServiceConfiguration) \} from .*$/gm, 'const $1 = {}'), loader: 'js' }))
      // the payment window is not on these pages either: a pointer over Get Pro loads it ahead of time, and all of sign-in with it
      b.onLoad({ filter: /\/billing\/pay\/PaySheet\.jsx$/ }, () => ({ contents: 'export default () => null', loader: 'js' }))
      b.onResolve({ filter: /^meteor\// }, () => ({ path: stubs }))
      b.onResolve({ filter: /^stylis\/dist\/umd/ }, () => ({ path: join(APP, 'node_modules/stylis/dist/umd/stylis.js') }))
      // one React for the page and the fixture: the app's
      b.onResolve({ filter: /^react(-dom)?(\/|$)/ }, (one) => (one.pluginData === 'app' ? null : b.resolve(one.path, { resolveDir: APP, kind: one.kind, pluginData: 'app' })))
      b.onResolve({ filter: /^@app\// }, (one) => b.resolve(`./${one.path.slice(5)}`, { resolveDir: APP, kind: one.kind }))
      b.onResolve({ filter: /^\/imports\// }, (one) => b.resolve(`.${one.path}`, { resolveDir: APP, kind: one.kind }))
    } }],
  })
  const browser = await chromium.launch()
  return {
    /** `world`: what the stand-in server answers from (window.world); `text`: the size of text people chose, 1 is usual; `motion`: things glide, as for someone who did not ask for less of it. */
    async open({ width = 390, height = 844, touch = true, world = {}, text = 1, motion = false } = {}) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: motion ? 'no-preference' : 'reduce' })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.addInitScript((one) => { window.world = one }, { slates: [], folders: [], ...world })
      await page.route(`${ORIGIN}/**`, (route) => {
        const { pathname } = new URL(route.request().url())
        if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/fonts/fonts.css"><style>html{font-size:${text * 100}%}body{margin:0}</style><div id="root"></div><script type="module" src="/page.js"></script>` })
        const file = pathname.startsWith('/fonts/') ? join(APP, 'public', pathname) : join(out, pathname)
        const type = { css: 'text/css', js: 'text/javascript', woff2: 'font/woff2' }[pathname.split('.').pop()] || 'application/octet-stream'
        return existsSync(file) ? route.fulfill({ contentType: type, body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
      })
      await page.goto(`${ORIGIN}/`)
      return { page, errors, close: () => context.close() }
    },
    async close() {
      await browser.close()
      rmSync(out, { recursive: true, force: true })
    },
  }
}

/** Whether all of `selector`'s first element can be seen and pressed: the middle of each side and its own (its corners may be round), nothing over them. */
export const inSight = (page, selector) => page.locator(selector).first().evaluate((el) => {
  const box = el.getBoundingClientRect()
  const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2
  return [[box.left + 3, y], [box.right - 3, y], [x, box.top + 3], [x, box.bottom - 3], [x, y]].every(([x, y]) => {
    const hit = document.elementFromPoint(x, y)
    return Boolean(hit && el.contains(hit))
  })
})
