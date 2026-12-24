// Draws the app's own components in Chromium at a phone's width (MIT, test support): rendered under jsdom with the app's
// theme and MUI's styles, as the other render tests do, then laid out by a real browser with the app's fonts.
//   import '../pay-sheet-render-hooks.mjs' first; then
//   const { React, load, laidOut } = await import('./lib/render-in-chromium.mjs')
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
let playwright = null
try { playwright = createRequire(import.meta.url)('playwright') } catch { /* the test says it is skipped */ }
export const chromium = playwright?.chromium ?? null

const win = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'http://localhost/canvas/demo', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent', 'localStorage', 'sessionStorage'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest ??= { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true, stop() {} }), call: async () => null, watch: () => () => {} }
const rules = []
const insert = win.CSSStyleSheet.prototype.insertRule
win.CSSStyleSheet.prototype.insertRule = function rule(text, index) { rules.push(text); try { return insert.call(this, text, index) } catch { return 0 } }

export const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { ThemeProvider } = await import('app:@mui/material/styles')
/** A module of the app's: load('imports/ui/components/CanvasBottomBar.jsx') */
export const load = (path) => import(new URL(`../../web/app/${path}`, import.meta.url).href)
const { default: theme } = await load('imports/ui/common/muiThemes.js')

/** Renders an element, lays it out at each width on a touch screen, and gives measure()'s answer for each. css: the app's own sheets the page has. */
export async function laidOut(element, widths, measure, { css = '', wrap = (html) => html } = {}) {
  win.document.body.innerHTML = '<div id="root"></div>'
  const root = createRoot(win.document.getElementById('root'))
  await act(async () => { root.render(React.createElement(ThemeProvider, { theme }, element)) })
  const styles = [...[...win.document.head.querySelectorAll('style')].map((s) => s.textContent), ...rules, css].join('\n')
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/fonts/fonts.css"><style>${styles}</style></head><body style="margin:0">${wrap(win.document.getElementById('root').innerHTML)}</body></html>`
  await act(async () => { root.unmount() })
  const browser = await chromium.launch()
  try {
    const out = {}
    for (const width of widths) {
      const page = await (await browser.newContext({ viewport: { width, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage()
      await page.route('http://sb.test/**', (route) => {
        const path = new URL(route.request().url()).pathname
        if (path === '/') return route.fulfill({ contentType: 'text/html', body: html })
        if (/^\/fonts\/[a-z0-9/._-]+$/i.test(path) && !path.includes('..')) {
          try { return route.fulfill({ contentType: path.endsWith('.css') ? 'text/css' : 'font/woff2', body: readFileSync(new URL(`../../web/app/public${path}`, import.meta.url)) }) } catch { /* not served */ }
        }
        return route.fulfill({ status: 404, body: '' })
      })
      await page.goto('http://sb.test/')
      await page.evaluate(async () => { await Promise.all([400, 500, 600, 700, 800].map((weight) => document.fonts.load(`${weight} 16px Manrope`))); await document.fonts.ready })
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}-${width}.png` })
      out[width] = await page.evaluate(measure)
    }
    return out
  } finally {
    await browser.close()
  }
}
