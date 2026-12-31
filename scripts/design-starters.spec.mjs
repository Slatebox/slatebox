// The design starters drawn by the real canvas in Chromium, every page at its own size, with the fonts the app serves.
// On each page, as made, with every line 60% longer and with ordinary names for headlines: every letter drawn is inside
// its own note, clear of the page edge and readable on what is behind it; no note grows, and words that need more room
// shrink together, to the size design-starters-still.mjs measures; the served faces are the ones drawn; and nothing is
// asked of any other host. Then with the mouse: a page dragged by any part moves whole and alone, and a click on
// letters, or beside a note's words, reaches what is drawn there, and changes nothing in the picture. Letters and colors are read from the browser's pictures.
// The designs that say what they need to be told are also filled in with long names and with another alphabet, in the
// faces the browser falls back to.
//
// Needs no running app: it serves the engine and the fonts itself.
//   npx playwright test -c scripts/playwright.config.mjs design-starters.spec.mjs
// SLATEBOX_SHOTS names a folder for the pictures (one PNG a page, and contact-sheet.png); SLATEBOX_CHROMIUM a
// Chromium executable.
import { expect, test } from '@playwright/test'
import { mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DESIGN_STARTERS, DESIGN_USES } from '../web/app/imports/api/common/library-designs/index.mjs'
import { fillStarter } from '../web/app/imports/api/common/library-designs/kit.mjs'
import { OPEN_ON_PAD, phoneOpening } from '../web/app/imports/api/common/open-on.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'
import { FILLS } from './design-starters-fills.mjs'
import { NAMES, isHeadline, layoutWords, leastContrast, longer, pagesOf, pixels, placeOf, wanted } from './design-starters-still.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const require = createRequire(join(app, 'package.json'))
const { applyPlanToJSON } = require('slateboxjs/operations')
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
if (process.env.SLATEBOX_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } })
/** Pictures of paper pages are finer: a page 480 or 336 units wide is printed at 300 dots to the inch and read closely. */
const DENSITY = { social: 1, invitation: 2, poster: 1, flyer: 2, menu: 2, card: 2, business: 3 }
const kindOf = (starter) => starter.kind || 'social'
const KINDS_DRAWN = [...new Set(DESIGN_STARTERS.map(kindOf))]
/** Each starter's tests, in the density of its kind. */
const each = (starters, make) => { for (const kind of KINDS_DRAWN) test.describe(kind, () => { test.use({ deviceScaleFactor: DENSITY[kind] }); for (const starter of starters.filter((s) => kindOf(s) === kind)) make(starter, DENSITY[kind]) }) }
test.setTimeout(420000)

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
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  origin = `http://127.0.0.1:${server.address().port}`
})
test.afterAll(async () => { await new Promise((ok) => server.close(ok)) })

/** Load a slate on the real canvas and show one page of it, exactly. → what each note with words measures. */
async function draw(page, slate, at, ids) {
  // a window has whole pixels, and an A4 page or a European card does not: the next one up, still drawn at its own size
  const [width, height] = [Math.ceil(at.width), Math.ceil(at.height)]
  await page.setViewportSize({ width, height })
  await page.goto(`${origin}/`)
  // the window takes its new size a moment after it is asked to: on a busy machine a page was measured in the last one's
  await page.waitForFunction(({ width, height }) => innerWidth === width && innerHeight === height && document.getElementById('c').clientWidth === width, { width, height })
  return page.evaluate(async ({ json, at, width, height, ids }) => {
    const { Slate } = await import('/dist/canvas.mjs')
    const slate = new Slate(document.getElementById('c'), { viewPort: {} })
    window.slate = slate
    // Every served face in hand first, as in the app once its pages have loaded, so the words are measured in them.
    await Promise.all([...document.fonts].map((f) => f.load()))
    await slate.loadJSON(json, false, true) // no fit to the whole slate: the page is framed below
    await document.fonts.ready
    slate.canvas.viewbox(at.x, at.y, width, height)
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
    return ids.map((id) => {
      const note = slate.nodes.one(id)
      const text = note.svgGroup.node.querySelector('text')
      const m = note.svgGroup.node.getScreenCTM().inverse().multiply(text.getScreenCTM())
      const css = getComputedStyle(text)
      return { id, width: note.options.width, height: note.options.height, fontSize: parseFloat(css.fontSize) * Math.hypot(m.a, m.b), font: css.fontFamily }
    })
  }, { json: JSON.stringify(slate), at, width, height, ids })
}

/** The page's picture with no words on it, or (id) with that note's words alone, black on white. */
async function only(page, id = null) {
  await page.evaluate((id) => {
    document.getElementById('only')?.remove()
    document.querySelector('.only')?.classList.remove('only')
    const style = document.createElement('style')
    style.id = 'only'
    style.textContent = id ? '#c, #c *{visibility:hidden!important;background:none!important} #c .only, #c .only *{visibility:visible!important;fill:#000!important}' : '#c text, #c text *{visibility:hidden!important}'
    if (id) window.slate.nodes.one(id).svgGroup.node.querySelector('text').classList.add('only')
    document.head.append(style)
  }, id)
  const picture = await pixels(await page.screenshot())
  return { ...picture, scale: await page.evaluate(() => window.devicePixelRatio) }
}

/** Where a note's letters are: on the page, and in the note's own unturned space. */
function inkOf(picture, o, at) {
  const turn = (-(Number(o.rotate?.rotationAngle) || 0) * Math.PI) / 180
  const p = placeOf(o)
  const [cx, cy] = [p.x - at.x + p.width / 2, p.y - at.y + p.height / 2]
  const box = () => ({ left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity })
  const [onPage, inNote] = [box(), box()]
  const add = (b, x, y) => { b.left = Math.min(b.left, x); b.right = Math.max(b.right, x + 1 / picture.scale); b.top = Math.min(b.top, y); b.bottom = Math.max(b.bottom, y + 1 / picture.scale) }
  for (let y = 0; y < picture.height; y++) {
    for (let x = 0; x < picture.width; x++) {
      if (picture.data[(y * picture.width + x) * 3] >= 128) continue
      const [px, py] = [x / picture.scale, y / picture.scale]
      add(onPage, px, py)
      add(inNote, (px - cx) * Math.cos(turn) - (py - cy) * Math.sin(turn) + p.width / 2, (px - cx) * Math.sin(turn) + (py - cy) * Math.cos(turn) + p.height / 2)
    }
  }
  return { onPage, inNote }
}
const text = (box) => JSON.stringify(Object.fromEntries(Object.entries(box).map(([k, v]) => [k, Math.round(v)])))

const shots = []
each(DESIGN_STARTERS, (starter) => {
  test(starter.title, async ({ page }) => {
    const asked = []
    const errors = []
    const measured = []
    page.on('request', (r) => { if (!r.url().startsWith(origin) && !/^(data|blob):/.test(r.url())) asked.push(r.url()) })
    page.on('pageerror', (e) => errors.push(e.message))
    const { slate } = librarySlateContent(starter, applyPlanToJSON)
    const worded = (change) => ({ ...slate, nodes: slate.nodes.map((n) => (String(n.options.text || '').trim() ? { ...n, options: { ...n.options, text: change(n.options) } } : n)) })
    const long = worded(longer)
    const named = worded((o) => (isHeadline(o) ? NAMES[2] : o.text))
    const pages = new Map([slate, long, named].map((drawn) => [drawn, pagesOf(drawn, starter)]))
    for (const [k, { at, shape }] of pages.get(slate).entries()) {
      for (const [length, drawn] of [['as made', slate], ['longer', long], ['named', named]]) {
        const worded = pages.get(drawn)[k].notes.filter((o) => String(o.text || '').trim())
        const seen = await draw(page, drawn, at, worded.map((o) => o.id))
        if (SHOTS) {
          const file = `${starter.slug.replace(/^design-/, '')}-${at.id}${length === 'as made' ? '' : `-${length}`}.png`
          const path = join(SHOTS, length === 'as made' ? file : `${length}/${file}`)
          await page.screenshot({ path })
          if (length === 'as made') shots.push({ path, title: starter.title, slug: starter.slug, at })
        }
        const bare = await only(page)
        for (const [i, seenNote] of seen.entries()) {
          const o = worded[i]
          const name = `${o.id}, ${length}`
          const letters = await only(page, o.id)
          const { onPage, inNote } = inkOf(letters, o, at)
          expect(inNote.right, `${name}: its letters are drawn`).toBeGreaterThan(inNote.left)
          expect.soft(inNote.left >= -1 && inNote.top >= -1 && inNote.right <= o.width + 1 && inNote.bottom <= o.height + 1, `${name}: every letter is inside its note, ${text(inNote)} of ${o.width} x ${o.height}`).toBe(true)
          expect.soft(onPage.left >= shape.margin - 1 && onPage.right <= at.width - shape.margin + 1 && onPage.top >= shape.safe.top - 1 && onPage.bottom <= at.height - shape.safe.bottom + 1, `${name}: clear of the page edge, ${text(onPage)}`).toBe(true)
          expect.soft([Math.round(seenNote.width), Math.round(seenNote.height)], `${name}: the note keeps its size`).toEqual([Math.round(o.width), Math.round(o.height)])
          const { size } = layoutWords(o)
          if (length === 'as made') expect.soft(size, `${name}: at its own size`).toBe(o.fontSize)
          expect.soft(Math.abs(seenNote.fontSize - size), `${name}: its words are ${seenNote.fontSize.toFixed(1)}, measured ${size.toFixed(1)}`).toBeLessThan(Math.max(0.6, size * 0.02))
          expect.soft(seenNote.font.replace(/["']/g, ''), name).toBe(o.fontFamily.replace(/["']/g, ''))
          const least = await leastContrast(bare, { at }, o, letters)
          expect.soft(least, `${name}: readable on what is behind it`).toBeGreaterThanOrEqual(wanted(o, at))
          measured.push({ name, least: Number(least.toFixed(2)), needs: wanted(o, at) })
        }
      }
    }
    const closest = measured.sort((a, b) => a.least / a.needs - b.least / b.needs)[0]
    console.log(`${starter.slug}: ${measured.length} measured, closest contrast ${closest.least} to 1 (needs ${closest.needs}) ${closest.name}`)
    expect(errors).toEqual([])
    expect(asked, 'nothing is asked of another host').toEqual([])
  })
})

each(DESIGN_STARTERS.filter((s) => s.parts && !s.anew), (starter) => {
  test(`${starter.title}, in somebody's own words`, async ({ page }) => {
    for (const how of ['long', 'other']) {
      const { starter: filled } = fillStarter(starter, FILLS[starter.slug][how])
      const { slate } = librarySlateContent(filled, applyPlanToJSON)
      for (const { at, notes, shape } of pagesOf(slate, filled)) {
        const worded = notes.filter((o) => String(o.text || '').trim())
        const seen = await draw(page, slate, at, worded.map((o) => o.id))
        if (SHOTS) await page.screenshot({ path: join(SHOTS, `filled/${starter.slug.replace(/^design-/, '')}-${at.id}-${how}.png`) })
        for (const [i, o] of worded.entries()) {
          const { onPage, inNote } = inkOf(await only(page, o.id), o, at)
          const name = `${o.id}, ${how}`
          expect(inNote.right, `${name}: its letters are drawn`).toBeGreaterThan(inNote.left)
          expect.soft(inNote.left >= -1 && inNote.top >= -1 && inNote.right <= o.width + 1 && inNote.bottom <= o.height + 1, `${name}: every letter is inside its note, ${text(inNote)} of ${o.width} x ${o.height}`).toBe(true)
          expect.soft(onPage.left >= shape.margin - 1 && onPage.right <= at.width - shape.margin + 1 && onPage.top >= shape.safe.top - 1 && onPage.bottom <= at.height - shape.safe.bottom + 1, `${name}: clear of the page edge, ${text(onPage)}`).toBe(true)
          expect.soft([Math.round(seen[i].width), Math.round(seen[i].height)], `${name}: the note keeps its size`).toEqual([Math.round(o.width), Math.round(o.height)])
          expect.soft(seen[i].fontSize, `${name}: large enough to read`).toBeGreaterThanOrEqual((shape.least || 28) - 0.05)
        }
      }
    }
  })
})

/** Which note a click at a point of the page reaches: its id, or null. */
const hitAt = (page, points) => page.evaluate((points) => points.map(([x, y]) => {
  const el = document.elementFromPoint(x, y)
  return window.slate.nodes.allNodes.find((n) => n.svgGroup.node.contains(el))?.options.id ?? null
}), points)
const placesNow = (page) => page.evaluate(() => Object.fromEntries(window.slate.nodes.allNodes.map((n) => [n.options.id, [Math.round(n.options.x), Math.round(n.options.y)]])))

each(DESIGN_STARTERS, (starter) => {
  test(`${starter.title}, pressed: a click on any part leaves the picture as it was`, async ({ page }) => {
    const { slate } = librarySlateContent(starter, applyPlanToJSON)
    let pressed = 0
    for (const { at, notes } of pagesOf(slate, starter)) {
      await draw(page, slate, at, [])
      const made = await pixels(await page.screenshot())
      const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
      for (const [i, o] of notes.entries()) {
        // only a note with another drawn over it can change anything by coming to the front
        if (!notes.slice(i + 1).some((over) => meets(placeOf(o), placeOf(over)))) continue
        await draw(page, slate, at, [])
        const p = placeOf(o)
        const grid = []
        for (let x = 0.03; x < 1; x += 0.045) for (let y = 0.03; y < 1; y += 0.045) grid.push([Math.round(p.x - at.x + p.width * x), Math.round(p.y - at.y + p.height * y)])
        const spot = grid[(await hitAt(page, grid)).indexOf(o.id)]
        expect(spot, `${o.id} can be pressed somewhere`).toBeTruthy()
        await page.mouse.click(...spot)
        await page.waitForTimeout(60)
        await page.evaluate(() => window.slate.clearSelection())
        await page.waitForTimeout(60)
        const now = await pixels(await page.screenshot())
        let changed = 0
        for (let k = 0; k < now.data.length; k += 3) if (Math.abs(now.data[k] - made.data[k]) + Math.abs(now.data[k + 1] - made.data[k + 1]) + Math.abs(now.data[k + 2] - made.data[k + 2]) > 60) changed++
        pressed++
        expect.soft((100 * changed) / (now.data.length / 3), `${o.id}: clicked once, this share (%) of the page looks different`).toBeLessThan(0.05)
      }
    }
    console.log(`${starter.slug}: ${pressed} notes pressed`)
  })

  test(`${starter.title}, with the mouse`, async ({ page }) => {
    const { slate } = librarySlateContent(starter, applyPlanToJSON)
    for (const { at, notes } of pagesOf(slate, starter)) {
      const fresh = () => draw(page, slate, at, [])
      await fresh()
      // a click on the letters of a note reaches that note
      for (const o of notes.filter((n) => String(n.text || '').trim() && !n.rotate?.rotationAngle)) {
        const p = placeOf(o)
        const points = layoutWords(o).lines.map((l) => [p.x - at.x + l.x + l.width / 2, p.y - at.y + l.y + l.height / 2])
        expect.soft(await hitAt(page, points), `${o.id}: a click on its words`).toEqual(points.map(() => o.id))
      }
      // dragged by the page itself, by a drawing and by words: every note of this page moves the same way, no other note
      const pick = [notes[0], notes.find((n) => n.svgContent), notes.find((n) => String(n.text || '').trim())].filter(Boolean) // one starter has no drawing
      for (const o of pick) {
        await fresh()
        const p = placeOf(o)
        // a coarse look first, then every 6 px: a drawing of small stars has little to press
        const spotOf = async (across, down) => {
          const grid = []
          for (let x = across * 0.7; x < 1; x += across) for (let y = down * 0.7; y < 1; y += down) grid.push([Math.round(p.x - at.x + p.width * x), Math.round(p.y - at.y + p.height * y)])
          return grid[(await hitAt(page, grid)).indexOf(o.id)]
        }
        const spot = await spotOf(0.045, 0.045) || await spotOf(6 / p.width, 6 / p.height)
        // a page under a drawing of its own size (a brick wall) is pressed by that drawing
        if (!spot && o === notes[0] && notes.some((n) => n.svgContent && n.width >= o.width && n.height >= o.height)) continue
        expect(spot, `${o.id} can be pressed somewhere`).toBeTruthy()
        const before = await placesNow(page)
        await page.mouse.move(...spot)
        await page.mouse.down()
        await page.mouse.move(spot[0] + 30, spot[1] + 20, { steps: 4 })
        await page.mouse.move(spot[0] + 90, spot[1] + 60, { steps: 6 })
        await page.mouse.up()
        await page.waitForTimeout(150)
        const after = await placesNow(page)
        const moved = Object.fromEntries(Object.entries(after).map(([id, [x, y]]) => [id, `${x - before[id][0]},${y - before[id][1]}`]))
        const mine = new Set(notes.map((n) => n.id))
        const ways = new Set(Object.entries(moved).filter(([id]) => mine.has(id)).map(([, way]) => way))
        expect.soft([...ways], `${at.id} dragged by ${o.id}: all of it goes one way`).toHaveLength(1)
        expect.soft([...ways][0], `${at.id} dragged by ${o.id}: it moved`).not.toBe('0,0')
        expect.soft(Object.entries(moved).filter(([id, way]) => !mine.has(id) && way !== '0,0'), `${at.id} dragged by ${o.id}: nothing else moved`).toEqual([])
      }
    }
  })
})

test('at phone width each opens on its first page, readable, at the full width', async ({ page }) => {
  for (const starter of DESIGN_STARTERS) {
    const { slate } = librarySlateContent(starter, applyPlanToJSON)
    await draw(page, slate, { x: 0, y: 0, width: 390, height: 700 }, [])
    let asked
    phoneOpening({ element: { clientWidth: 390 }, fitToWidth: (...args) => { asked = args } }, slate)()
    const box = await page.evaluate(([asked, first]) => {
      window.slate.fitToWidth(...asked)
      const { left, right, top, bottom } = window.slate.nodes.one(first).svgGroup.node.getBoundingClientRect()
      return { left, right, top, bottom }
    }, [asked, `${starter.pages[0].shape.id}_page`])
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `phone/${starter.slug.replace(/^design-/, '')}.png`) })
    // the page and the room each side of it fill the window, and a page is never drawn larger than it is (a business card)
    const { width } = starter.pages[0].shape
    expect(box.right - box.left, starter.slug).toBeGreaterThan(Math.min(350, width - 2, (390 * width) / (width + 2 * OPEN_ON_PAD) - 2))
    expect(box.left >= 0 && box.right <= 390 && box.top >= 0 && box.bottom <= 700, `${starter.slug}: all of it is in view, ${text(box)}`).toBe(true)
  }
})

/** Words for the contact sheet, as a picture as wide as its column. */
const label = (words, width, height, size, weight) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><text x="0" y="${size * 1.05}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="#1b1b1f">${words.replace(/&/g, '&amp;')}</text></svg>`)

test('the contact sheet: every first page, by use, with its name under it', async () => {
  test.skip(!SHOTS || shots.length !== DESIGN_STARTERS.reduce((n, s) => n + s.pages.length, 0), 'SLATEBOX_SHOTS names no folder, or a design was not drawn')
  const sharp = require('sharp')
  const [wide, tall, gap, head, foot] = [600, 750, 44, 84, 74]
  const uses = Object.entries(DESIGN_USES)
  const row = head + tall + foot
  const parts = []
  for (const [r, [use, starters]] of uses.entries()) {
    const top = gap + r * row
    parts.push({ input: label(use, 1600, head, 44, 700), left: gap, top })
    for (const [c, starter] of starters.entries()) {
      const left = gap + c * (wide + gap)
      const { path } = shots.find((s) => s.slug === starter.slug && s.at.id === starter.pages[0].shape.id)
      parts.push({ input: await sharp(path).resize(wide, tall, { fit: 'contain', position: 'left bottom', background: '#e9e8e2' }).png().toBuffer(), left, top: top + head })
      parts.push({ input: label(`${starter.title} (${starter.slug.replace(/^design-/, '')})`, wide, foot, 25, 400), left, top: top + head + tall + 12 })
    }
  }
  const across = gap + Math.max(...uses.map(([, starters]) => starters.length)) * (wide + gap)
  await sharp({ create: { width: across, height: gap + uses.length * row + 30, channels: 3, background: '#e9e8e2' } }).composite(parts).png().toFile(join(SHOTS, 'contact-sheet.png'))
})
