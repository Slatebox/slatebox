// Every finished template drawn by the real canvas in Chromium, with the fonts the app serves: each case of each, every page. The
// words are whole, in their own face and at their own size, on the page, and the browser's picture is the one the server's checks
// looked at (server/design/ready/lib/check.mjs sees only that one).
//
// Needs no running app: it serves the engine and the fonts itself.
//   npx playwright test -c scripts/playwright.config.mjs design-ready-canvas.spec.mjs
// SLATEBOX_SHOTS names a folder for the pictures.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadContent } from 'slateboxjs/design'
import { FAMILIES } from '../web/app/imports/api/common/design/fonts/catalog.mjs'
import { fontSheet } from '../web/app/imports/api/client/hostFonts.mjs'
import { slateOf } from '../web/app/server/design/page.mjs'
import { pictureOf } from '../web/app/server/design/picture.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { opsOf } from '../web/app/server/design/ready/lib/check.mjs'
import { fill } from '../web/app/server/design/ready/lib/fill.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url)), sharp = createRequire(join(app, 'package.json'))('sharp'), SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.setTimeout(240_000)
// (letters where the font puts them, as on a Mac or a phone, not moved to whole pixels: that alone made a large line 4 wider)
test.use({ launchOptions: { args: ['--font-render-hinting=none'] } })
const ROOTS = { '/dist/': realpathSync(join(app, 'node_modules/slateboxjs/dist')), '/fonts/': join(app, 'public/fonts') }
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
const PAGE = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/fonts/fonts.css"><link rel="stylesheet" href="/dist/slateboxjs.css"><style>html,body{margin:0;overflow:hidden}#c{width:100vw;height:100vh}</style><div id="c"></div>'
let server, origin
test.beforeAll(async () => {
  await loadContent()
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

// (declared by fonts.css already)
const EAGER = new Set(FAMILIES.filter(({ set }) => set === 'eager').map((one) => one.name))
const plain = (text) => text.replace(/\s+/g, '').toLowerCase()
for (const { id, load } of TEMPLATES) test(id, async ({ browser }) => {
  const template = (await load()).default, { CASES } = await import(`./fixtures/design-ready/${id}.cases.mjs`), faults = []
  for (const [which, one] of Object.entries(CASES)) {
    const made = fill(template, one.content, one), wide = Math.min(1, 900 / Math.max(made.page.width, made.page.height)), view = { width: Math.round(made.page.width * wide), height: Math.round(made.page.height * wide) }
    for (const [i, sheet] of made.pages.entries()) {
      const at = `${id} ${which} page ${i + 1}`, notes = opsOf(sheet.notes, made.page, { name: `Page ${i + 1}` }), slate = slateOf(notes)
      const page = await browser.newPage({ viewport: view })
      page.on('request', (r) => { if (!r.url().startsWith(origin) && !/^(data|blob):/.test(r.url())) faults.push(`${at}: asked ${r.url()}`) })
      page.on('pageerror', (e) => faults.push(`${at}: ${e.message}`))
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
        for (let last = null, still = 0, n = 0; still < 4 && n < 100; n += 1) { const now = sizes(); still = now === last ? still + 1 : 0; last = now; await new Promise((ok) => setTimeout(ok, 50)) }
        const pen = document.createElement('canvas').getContext('2d')
        return JSON.parse(json).nodes.map(({ options: { id, text } }) => {
          const group = slate.nodes.one(id).svgGroup.node, letters = group.querySelector('text')
          if (!text || !letters) return { id, text }
          const m = group.getScreenCTM().inverse().multiply(letters.getScreenCTM()), style = getComputedStyle(letters), box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
          // where the letters themselves are: an element's own box is as high as its font's line, far more than a capital or a digit
          pen.font = `${style.fontStyle} ${style.fontWeight} 200px ${style.fontFamily}`
          for (const line of letters.querySelector('tspan') ? letters.querySelectorAll('tspan') : [letters]) {
            if (!line.textContent.trim()) continue
            const { left, top, right, bottom } = line.getBoundingClientRect(), drawn = letters.getScreenCTM(), turned = Math.abs(drawn.b) > 1e-6, k = turned ? 0 : (parseFloat(style.fontSize) * drawn.d) / 200
            const ink = pen.measureText(style.textTransform === 'uppercase' ? line.textContent.toUpperCase() : line.textContent)
            Object.assign(box, { left: Math.min(box.left, left), right: Math.max(box.right, right), top: Math.min(box.top, top + (ink.fontBoundingBoxAscent - ink.actualBoundingBoxAscent) * k), bottom: Math.max(box.bottom, bottom - (ink.fontBoundingBoxDescent - ink.actualBoundingBoxDescent) * k) })
          }
          return { id, text, drawn: letters.textContent, box: [box.left, box.top, box.right, box.bottom], size: parseFloat(style.fontSize) * Math.hypot(m.a, m.b), face: style.fontFamily }
        })
      }, { json: JSON.stringify(slate), size: made.page, sheets: Object.fromEntries([...new Set(slate.nodes.map(({ options }) => options.fontFamily).filter(Boolean))].filter((family) => !EAGER.has(family)).map((family) => [family, fontSheet(family)])) })
      for (const [n, one] of seen.entries()) {
        if (!one.text) continue
        const wanted = slate.nodes[n].options, said = `${at}: ${JSON.stringify(one.text.slice(0, 50))}`
        if (plain(one.drawn ?? '') !== plain(one.text)) faults.push(`${said} is drawn as ${JSON.stringify((one.drawn ?? '').slice(0, 50))}`)
        if (!(one.size > wanted.fontSize * 0.97)) faults.push(`${said} is ${one.size?.toFixed(1)}, not ${wanted.fontSize}`)
        if (!String(one.face).includes(String(wanted.fontFamily).split(',')[0].replace(/["']/g, '').trim())) faults.push(`${said} stands in ${one.face}`)
        const [left, top, right, bottom] = one.box ?? []
        if (!(Math.min(left, top) > -1.5 && right < view.width + 1.5 && bottom < view.height + 1.5)) faults.push(`${said} runs off the page (${[left, top, right, bottom].map(Math.round)} of ${view.width} x ${view.height})`)
      }
      const shot = await page.screenshot(), theirs = await (await pictureOf(notes, made.page))({ width: view.width })
      if (SHOTS) writeFileSync(join(SHOTS, `${id.replace('/', '-')}-${which}-${i + 1}.png`), shot)
      const w = Math.round(view.width / 4), h = Math.round(view.height / 4), small = (png) => sharp(png).resize({ width: w, height: h, fit: 'fill' }).removeAlpha().raw().toBuffer(), [a, b] = await Promise.all([small(shot), small(theirs)])
      // (a letter may stand a hair beside where the other painter puts it: a point is off when nothing next to it is of its color)
      const like = (p, q) => Math.max(Math.abs(a[p] - b[q]), Math.abs(a[p + 1] - b[q + 1]), Math.abs(a[p + 2] - b[q + 2])) <= 60
      let off = 0
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
        let same = false
        for (let dy = -1; dy <= 1 && !same; dy += 1) for (let dx = -1; dx <= 1 && !same; dx += 1) if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h) same = like((y * w + x) * 3, ((y + dy) * w + x + dx) * 3)
        if (!same) off += 1
      }
      const share = off / (w * h)
      if (SHOTS && share > 0.02) writeFileSync(join(SHOTS, `${id.replace('/', '-')}-${which}-${i + 1}.checked.png`), theirs)
      if (share > 0.02) faults.push(`${at}: ${(share * 100).toFixed(1)}% is not the picture that was checked`)
      await page.close()
    }
  }
  expect(faults).toEqual([])
})
