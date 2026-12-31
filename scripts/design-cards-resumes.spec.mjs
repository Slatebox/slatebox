// Business cards and resumes from finished templates, drawn by the real canvas in Chromium and in WebKit with the fonts the app serves:
// every word is there, whole, in its own face and at its own size, on the page, and the browser's picture is the one the server's
// checks looked at. Usual words and very long ones, every page of each.
//
// Needs no running app: it serves the engine and the fonts itself.
//   npx playwright test -c scripts/playwright.config.mjs design-cards-resumes.spec.mjs
// SLATEBOX_SHOTS names a folder for the pictures; SLATEBOX_BROWSERS=chromium runs only that one.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import { chromium, expect, test, webkit } from '@playwright/test'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fontSheet } from '../web/app/imports/api/client/hostFonts.mjs'
import { FAMILIES } from '../web/app/imports/api/common/design/fonts/catalog.mjs'
import { slateOf } from '../web/app/server/design/page.mjs'
import { pictureOf } from '../web/app/server/design/picture.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { opsOf } from '../web/app/server/design/ready/lib/check.mjs'
import { fill } from '../web/app/server/design/ready/lib/fill.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url)), sharp = createRequire(join(app, 'package.json'))('sharp'), SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.setTimeout(120_000)
const ROOTS = { '/dist/': realpathSync(join(app, 'node_modules/slateboxjs/dist')), '/fonts/': join(app, 'public/fonts') }
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
const PAGE = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/fonts/fonts.css"><link rel="stylesheet" href="/dist/slateboxjs.css"><style>html,body{margin:0;overflow:hidden}#c{width:100vw;height:100vh}</style><div id="c"></div>'
let server, origin
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname
    if (path === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE)
    const mount = Object.keys(ROOTS).find((m) => path.startsWith(m)), file = mount && normalize(join(ROOTS[mount], path.slice(mount.length)))
    try {
      if (!file?.startsWith(ROOTS[mount] + sep)) throw new Error('outside')
      const body = readFileSync(file)
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body)
    } catch { res.writeHead(404).end() }
  })
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok) })
  origin = `http://127.0.0.1:${server.address().port}`
})
test.afterAll(async () => { await new Promise((ok) => { server.close(ok) }) })

const BROWSERS = Object.entries({ chromium, webkit }).filter(([name]) => !process.env.SLATEBOX_BROWSERS || process.env.SLATEBOX_BROWSERS.split(',').includes(name))
// (declared by fonts.css already)
const EAGER = new Set(FAMILIES.filter(({ set }) => set === 'eager').map((one) => one.name))
const plain = (text) => text.replace(/\s+/g, '').toLowerCase()
for (const [name, type] of BROWSERS) for (const { id, family, load } of TEMPLATES.filter((one) => ['business', 'resume'].includes(one.family))) {
  test(`${name}: ${id}`, async () => {
    const template = (await load()).default, { CASES } = await import(`./fixtures/design-ready/${id}.cases.mjs`), browser = await type.launch()
    try {
      for (const which of family === 'resume' ? ['usual', 'long', 'life'] : ['usual', 'long']) {
        const { content, size, theme, pair } = CASES[which], made = fill(template, content, { size, theme, pair }), k = made.page.width < 400 ? 2 : 1
        for (const [i, sheet] of made.pages.entries()) {
          const notes = opsOf(sheet.notes, made.page, { name: `Page ${i + 1}` }), slate = slateOf(notes), asked = [], errors = []
          const page = await browser.newPage({ viewport: { width: Math.ceil(made.page.width), height: Math.ceil(made.page.height) }, deviceScaleFactor: k })
          page.on('request', (r) => { if (!r.url().startsWith(origin) && !/^(data|blob):/.test(r.url())) asked.push(r.url()) })
          page.on('pageerror', (e) => errors.push(e.message))
          await page.goto(`${origin}/`)
          const seen = await page.evaluate(async ({ json, size, sheets }) => {
            // the files the app serves for these families, as imports/api/client/hostFonts.mjs names them
            globalThis.SLATEBOX_FONTS = (family) => sheets[family] ?? null
            await Promise.all(Object.values(sheets).filter(Boolean).map((href) => new Promise((ok, no) => { const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href, onload: ok, onerror: () => no(new Error(href)) }); document.head.append(link) })))
            const { Slate } = await import('/dist/canvas.mjs'), slate = new Slate(document.getElementById('c'), { viewPort: {} })
            await Promise.all([...document.fonts].map((f) => f.load()))
            await slate.loadJSON(json, false, true)
            await document.fonts.ready
            slate.canvas.viewbox(0, 0, size.width, size.height)
            // (words are fitted again when their font's file is here: looked at once their sizes stand still)
            const sizes = () => [...document.querySelectorAll('#c text')].map((one) => `${getComputedStyle(one).fontSize}${one.getAttribute('transform')}`).join()
            for (let last = null, still = 0, n = 0; still < 5 && n < 100; n += 1) { const now = sizes(); still = now === last ? still + 1 : 0; last = now; await new Promise((ok) => setTimeout(ok, 60)) }
            return JSON.parse(json).nodes.map(({ options: { id, text } }) => {
              const group = slate.nodes.one(id).svgGroup.node, letters = group.querySelector('text')
              if (!text || !letters) return { id, text }
              const box = letters.getBoundingClientRect(), m = group.getScreenCTM().inverse().multiply(letters.getScreenCTM()), style = getComputedStyle(letters)
              return { id, text, drawn: letters.textContent, box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom }, size: parseFloat(style.fontSize) * Math.hypot(m.a, m.b), face: style.fontFamily }
            })
          }, { json: JSON.stringify(slate), size: made.page, sheets: Object.fromEntries([...new Set(slate.nodes.map(({ options }) => options.fontFamily).filter(Boolean))].filter((family) => !EAGER.has(family)).map((family) => [family, fontSheet(family)])) })
          const at = `${id} ${which} page ${i + 1}`
          const shot = await page.screenshot()
          if (SHOTS) writeFileSync(join(SHOTS, `${id.replace('/', '-')}-${which}-${i + 1}-${name}.png`), shot)
          expect(seen.filter(({ text }) => text).length, at).toBeGreaterThan(0)
          for (const [n, one] of seen.entries()) {
            if (!one.text) continue
            const wanted = slate.nodes[n].options
            expect(plain(one.drawn ?? ''), at).toBe(plain(one.text))
            expect(one.size, `${at}: ${one.text} is at its own size`).toBeGreaterThan(wanted.fontSize * 0.97)
            expect(one.face, at).toContain(String(wanted.fontFamily).split(',')[0].replace(/["']/g, '').trim())
            expect(Math.min(one.box.left, one.box.top), `${at}: ${one.text} on the page`).toBeGreaterThan(-1)
            expect(one.box.right, `${at}: ${one.text} on the page`).toBeLessThan(made.page.width + 1)
            expect(one.box.bottom, `${at}: ${one.text} on the page`).toBeLessThan(made.page.height + 1)
          }
          const theirs = await (await pictureOf(notes, made.page))({ width: Math.round(made.page.width * k) })
          const small = (png) => sharp(png).resize({ width: Math.round((made.page.width * k) / 4), height: Math.round((made.page.height * k) / 4), fit: 'fill' }).removeAlpha().raw().toBuffer(), [a, b] = await Promise.all([small(shot), small(theirs)])
          let off = 0
          for (let p = 0; p < a.length; p += 3) if (Math.max(Math.abs(a[p] - b[p]), Math.abs(a[p + 1] - b[p + 1]), Math.abs(a[p + 2] - b[p + 2])) > 60) off += 1
          console.log(`${name} ${at}: ${((off * 300) / a.length).toFixed(2)}% differs from the server's picture`)
          expect((off * 3) / a.length, `${at}: the picture that was checked is the one people see`).toBeLessThan(0.02)
          expect(asked).toEqual([])
          expect(errors).toEqual([])
          await page.close()
        }
      }
    } finally { await browser.close() }
  })
}
