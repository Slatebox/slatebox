// A picture's empty place on a page of a design shows one thing, on the real canvas in Chromium with the app's own style
// sheet: its words when it has some ("Your picture"), else the canvas's small picture mark. Never the mark over the words.
//
// Needs no running app: it serves the engine and the style sheet itself.
//   npx playwright test -c scripts/playwright.config.mjs empty-slot.spec.mjs
// SLATEBOX_SHOTS names a folder for a picture; SLATEBOX_CHROMIUM a Chromium executable.
import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })

const DIST = realpathSync(join(app, 'node_modules/slateboxjs/dist'))
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css' }
const PAGE = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/dist/slateboxjs.css"><link rel="stylesheet" href="/main.css"><style>html,body{margin:0}#c{width:900px;height:600px}</style><div id="c"></div>'
let server
let origin
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x')
    if (pathname === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE)
    if (pathname === '/canvasTheme.mjs') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(readFileSync(join(app, 'imports/ui/common/canvasTheme.mjs')))
    if (pathname === '/main.css') return res.writeHead(200, { 'content-type': 'text/css' }).end(readFileSync(join(app, 'imports/ui/common/main.css')))
    try {
      const file = normalize(join(DIST, pathname.replace(/^\/dist\//, '')))
      if (!file.startsWith(DIST + sep)) throw new Error('outside')
      const body = readFileSync(file)
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body)
    } catch { res.writeHead(404).end() }
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  origin = `http://127.0.0.1:${server.address().port}`
})
test.afterAll(async () => { await new Promise((ok) => server.close(ok)) })

test('a picture slot shows its words or the mark of a picture, never one over the other', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 })
  await page.goto(`${origin}/`)
  await page.evaluate(async () => {
    const { Slate } = await import('/dist/canvas.mjs')
    // the canvas page's own hold on what is drawn: it tells the mark whether its place has words
    const { themeCanvas } = await import('/canvasTheme.mjs')
    themeCanvas(document.getElementById('c'), { mode: 'light' })
    const slot = (id, xPos, more) => ({ options: { id, xPos, yPos: 100, width: 200, height: 160, shape: 'rectangle', vectorPath: 'rectangle', backgroundColor: '#ffffff', foregroundColor: '#222222', fontSize: 20, text: '', pageId: 'page', slot: 'picture', ...more } })
    const slate = new Slate(document.getElementById('c'), { viewPort: {} })
    window.slate = slate
    await slate.loadJSON(JSON.stringify({ options: { id: 's' }, nodes: [
      { options: { id: 'page', xPos: 0, yPos: 0, width: 800, height: 500, shape: 'rectangle', vectorPath: 'rectangle', backgroundColor: '#f4f1ea', text: '', page: { v: 1, unit: 'px', w: 800, h: 500 } } },
      slot('empty', 30), slot('words', 280, { text: 'Your picture' }), slot('logo', 530, { text: 'Your logo', slot: 'logo' }),
    ] }), false, true)
    await slate.pagesReady
  })
  const mark = (id) => page.locator(`[data-node-id="${id}"] [data-empty-slot]`)
  await expect(mark('empty')).toBeVisible()
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, 'empty-slot.png') }) }
  for (const id of ['words', 'logo']) {
    await expect(page.locator(`[data-node-id="${id}"] text`)).toContainText('Your')
    await expect(mark(id)).toBeHidden()
  }
  // the words taken away, the mark is back; written again, it goes
  const say = (id, text) => page.evaluate(([nodeId, words]) => { window.slate.collab.invoke({ type: 'onNodeTextChanged', data: { id: nodeId, text: words } }) }, [id, text])
  await say('words', '')
  await expect(mark('words')).toBeVisible()
  await say('empty', 'Add a photo')
  await expect(mark('empty')).toBeHidden()
})
