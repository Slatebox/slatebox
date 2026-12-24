// Designs made in steps (web/app/server/design), drawn by the real canvas in Chromium and in WebKit (Safari's engine), with
// the fonts the app serves. The answers come from a stand-in for the model (design-steps-model.mjs), so this proves what
// the steps do with an answer, not how well any model draws. For each request: every note is on the canvas, every word is
// whole, in its own face, inside its own note and clear of the page's edge; the drawings are there; nothing is asked of
// another host; and the browser's picture is the server's (the one the look and the measures read), within a little.
//
// Needs no running app: it serves the engine and the fonts itself.
//   npx playwright test -c scripts/playwright.config.mjs design-steps.spec.mjs
// SLATEBOX_SHOTS names a folder for the pictures.
import { chromium, expect, test, webkit } from '@playwright/test'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { slateOf } from '../web/app/server/design/page.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { makeDesign } from '../web/app/server/design/steps.mjs'
import { lineUp, REQUESTS, standIn } from './design-steps-model.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const require = createRequire(join(app, 'package.json'))
const sharp = require('sharp')
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.setTimeout(180_000)

const ROOTS = { '/dist/': realpathSync(join(app, 'node_modules/slateboxjs/dist')), '/fonts/': join(app, 'public/fonts') }
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
const PAGE = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/fonts/fonts.css"><link rel="stylesheet" href="/dist/slateboxjs.css"><style>html,body{margin:0;overflow:hidden}#c{width:100vw;height:100vh}</style><div id="c"></div>'
let server
let origin
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname
    if (path === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE)
    const mount = Object.keys(ROOTS).find((m) => path.startsWith(m))
    const file = mount && normalize(join(ROOTS[mount], path.slice(mount.length)))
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

const PRICE = { inPerMillion: 0.07, outPerMillion: 0.35 }
const routes = { idea: { own: false, price: PRICE }, draw: { own: false, price: PRICE, sees: true }, look: { own: false, price: PRICE, sees: true } }
const made = new Map()
async function versionsOf(which) {
  if (!made.has(which)) {
    const versions = []
    const design = designContext(kindIn(REQUESTS[which]), REQUESTS[which], null, new Date('2026-12-21T12:00:00Z'))
    await makeDesign({ ask: standIn(which).ask, picture: pictureOf, pixels: pixelsOf, publish: (version) => { versions.push(version) } }, { design, config: designConfig(), routes })
    made.set(which, { versions, page: design.page })
  }
  return made.get(which)
}

for (const [name, type] of Object.entries({ chromium, webkit })) {
  for (const which of Object.keys(REQUESTS)) {
    test(`${name}: ${which}`, async () => {
      const { versions, page: size } = await versionsOf(which)
      expect(versions.length).toBeGreaterThan(0)
      const browser = await type.launch()
      try {
        const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 })
        const asked = [], errors = []
        page.on('request', (r) => { if (!r.url().startsWith(origin) && !/^(data|blob):/.test(r.url())) asked.push(r.url()) })
        page.on('pageerror', (e) => errors.push(e.message))
        for (const version of [versions[0], ...(versions.length > 1 ? [versions.at(-1)] : [])]) {
          const slate = slateOf(version.notes)
          await page.goto(`${origin}/`)
          const seen = await page.evaluate(async ({ json, size }) => {
            const { Slate } = await import('/dist/canvas.mjs')
            const slate = new Slate(document.getElementById('c'), { viewPort: {} })
            await Promise.all([...document.fonts].map((f) => f.load()))
            await slate.loadJSON(json, false, true)
            await document.fonts.ready
            slate.canvas.viewbox(0, 0, size.width, size.height)
            await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
            return JSON.parse(json).nodes.map(({ options: { id, text } }) => {
              const note = slate.nodes.one(id)
              const group = note.svgGroup.node
              const letters = group.querySelector('text')
              const box = letters && text ? letters.getBoundingClientRect() : null
              const m = letters && text ? group.getScreenCTM().inverse().multiply(letters.getScreenCTM()) : null
              return { id, text, drawn: letters?.textContent ?? '', width: note.options.width, height: note.options.height, x: note.options.xPos, y: note.options.yPos, box: box && { left: box.left, right: box.right, top: box.top, bottom: box.bottom }, size: m ? parseFloat(getComputedStyle(letters).fontSize) * Math.hypot(m.a, m.b) : 0, face: letters ? getComputedStyle(letters).fontFamily : '', paths: group.querySelectorAll('path,circle,ellipse,rect,polygon,use').length }
            })
          }, { json: JSON.stringify(slate), size })
          const notes = version.notes
          expect(seen.length).toBe(notes.length)
          for (const [i, note] of notes.entries()) {
            const drawn = seen[i]
            expect(drawn.width, `${drawn.id} keeps its size`).toBeCloseTo(note.width, 0)
            expect(drawn.height, `${drawn.id} keeps its size`).toBeCloseTo(note.height, 0)
            if (!note.text) { expect(drawn.paths, `${drawn.id} is drawn`).toBeGreaterThan(0); continue }
            expect(drawn.drawn.replace(/\s+/g, '').toLowerCase()).toBe(note.text.replace(/\s+/g, '').toLowerCase())
            const wanted = slate.nodes[i].options
            expect(drawn.size, `${drawn.id} is at its own size`).toBeGreaterThan(wanted.fontSize * 0.97)
            expect(drawn.face).toContain(String(wanted.fontFamily).split(',')[0].replace(/["']/g, '').trim())
            expect(drawn.box.left, `${drawn.id} on the page`).toBeGreaterThan(-1)
            expect(drawn.box.right, `${drawn.id} on the page`).toBeLessThan(size.width + 1)
            expect(drawn.box.left).toBeGreaterThan(note.x - 4)
            expect(drawn.box.right).toBeLessThan(note.x + note.width + 4)
          }
          const shot = await page.screenshot()
          const server = await (await pictureOf(notes, size))({ width: size.width })
          if (SHOTS) {
            writeFileSync(join(SHOTS, `${which}-${version.n}-${name}.png`), shot)
            writeFileSync(join(SHOTS, `${which}-${version.n}-server.png`), server)
          }
          // each note is where the server drew it, and drawn at all. A face's kerning may differ by a few pixels along a line
          const HALF = 0.5
          const grey = async (png) => { const { data, info } = await sharp(png).resize({ width: Math.round(size.width * HALF) }).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true }); return { data, width: info.width, height: info.height } }
          const [ours, theirs] = await Promise.all([grey(shot), grey(server)])
          for (const note of notes.slice(1)) {
            const at = lineUp(ours, theirs, note, HALF)
            expect(at.like, `${note.ids[0]} looks the same`).toBeGreaterThan(0.6)
            expect(Math.abs(at.dy), `${note.ids[0]} is as high as it should be`).toBeLessThanOrEqual(2)
            expect(Math.abs(at.dx), `${note.ids[0]} is as far along as it should be`).toBeLessThanOrEqual(6)
          }
          // and that check does see a headline 8 pixels too low, or none
          const head = notes.find((note) => note.style.role === 'title')
          const other = async (list) => lineUp(ours, await grey(await (await pictureOf(list, size))({ width: size.width })), head, HALF)
          expect(Math.abs((await other(notes.map((note) => (note === head ? { ...note, y: note.y + 8 } : note)))).dy)).toBeGreaterThan(5)
          expect((await other(notes.filter((note) => note !== head))).like).toBeLessThan(0.5)
          // the whole page, for what no note accounts for (its color, something drawn that should not be), at a quarter of its
          // size: a Mac's browsers draw thin letters a little heavier than the server does
          const small = (png) => sharp(png).resize({ width: Math.round(size.width / 4) }).removeAlpha().raw().toBuffer()
          const [a, b] = await Promise.all([small(shot), small(server)])
          let off = 0
          for (let p = 0; p < a.length; p += 3) if (Math.max(Math.abs(a[p] - b[p]), Math.abs(a[p + 1] - b[p + 1]), Math.abs(a[p + 2] - b[p + 2])) > 60) off += 1
          const share = off / (a.length / 3)
          console.log(`${name} ${which} version ${version.n}: ${(share * 100).toFixed(2)}% of the picture differs from the server's`)
          expect(share, 'the picture the steps judged is the one people see').toBeLessThan(0.02)
        }
        expect(asked).toEqual([])
        expect(errors).toEqual([])
      } finally { await browser.close() }
    })
  }
}
