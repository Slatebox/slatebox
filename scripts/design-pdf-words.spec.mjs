// The PDF of a design's page holds its words: the app's own Download, on the real canvas with the fonts the app serves, read back.
// A resume with a side column, an invitation, a menu, and pages in other alphabets: every word is in the file, in the order it is
// read, where the picture shows it; links open; what the picture leaves out is not in the words; the picture is the same as before.
//
// Needs no running app: it serves the engine and the fonts itself.
//   npx playwright test -c scripts/playwright.config.mjs design-pdf-words.spec.mjs
// SLATEBOX_SHOTS names a folder for the files (<page>.pdf, and <page>-before.pdf without words); SLATEBOX_PDF_SLATES a folder of
// more slates (<name>.json) to make files of.
import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DESIGN_STARTERS } from '../web/app/imports/api/common/library-designs/index.mjs'
import { makeSlateFile } from '../web/app/server/actions/slate-export.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'
import { COUNT, covered, coveredParts, LINES, SAID, told } from './fixtures/design-pdf/covered.mjs'
import * as PAGES from './fixtures/design-pdf/pages.mjs'
import { readPdf } from './pdf-words-read.mjs'

const HERE = fileURLToPath(new URL('.', import.meta.url)), APP = resolve(HERE, '../web/app'), require = createRequire(join(APP, 'package.json'))
const { applyPlanToJSON } = require('slateboxjs/operations')
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
if (process.env.SLATEBOX_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } })
test.setTimeout(240000)

const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
const PAGE = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/fonts/fonts.css"><link rel="stylesheet" href="/dist/slateboxjs.css"><style>html,body{margin:0;overflow:hidden}#c{width:100vw;height:100vh}</style><div id="c"></div><script type="module" src="/kit/page.js"></script>'
let server, origin, out, late = 0 // (ms a studio font's files take to come)
test.beforeAll(async () => {
  const roots = [process.env.SLATEBOXJS_ROOT, join(APP, 'node_modules/slateboxjs'), resolve(HERE, '..')].filter((one) => one && existsSync(join(one, 'package.json'))).map((one) => realpathSync(one))
  const from = roots.map((one) => { try { return createRequire(join(one, 'package.json')).resolve('esbuild') } catch { return null } }).find(Boolean)
  if (!from) throw new Error('design-pdf-words.spec needs esbuild: link an engine checkout with its packages installed, or name one in SLATEBOXJS_ROOT.')
  out = mkdtempSync(join(tmpdir(), 'design-pdf-'))
  await createRequire(import.meta.url)(from).build({
    entryPoints: [join(HERE, 'fixtures/design-pdf/page.js')], outdir: out, bundle: true, splitting: true, format: 'esm', loader: { '.js': 'jsx' }, jsx: 'automatic', logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' }, nodePaths: [join(APP, 'node_modules')],
    plugins: [{ name: 'the app without Meteor', setup(b) {
      b.onResolve({ filter: /^@app\// }, (one) => ({ path: join(APP, one.path.slice(5)) }))
      b.onResolve({ filter: /^\/imports\// }, (one) => b.resolve(`.${one.path}`, { resolveDir: APP, kind: one.kind }))
      b.onResolve({ filter: /^meteor\// }, () => ({ path: 'none', namespace: 'none' }))
      b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'export const Meteor = { isClient: true, settings: { public: {} }, startup() {} }; export default {}', loader: 'js' }))
    } }],
  })
  const ROOTS = { '/dist/': realpathSync(join(APP, 'node_modules/slateboxjs/dist')), '/fonts/': join(APP, 'public/fonts'), '/kit/': realpathSync(out) }
  server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname
    if (late && path.startsWith('/fonts/lib/')) await new Promise((ok) => setTimeout(ok, late))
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
test.afterAll(async () => { if (server) await new Promise((ok) => { server.close(ok) }); if (out) rmSync(out, { recursive: true, force: true }) })

/** The file Download › PDF saves of every page of a slate, and the letters the canvas shows on them. */
async function made(page, name, slate, { hide = [], atOnce = false, unwritten = false } = {}) {
  const errors = [], warned = []
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'warning') warned.push(m.text()) })
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto(`${origin}/`)
  await page.waitForFunction(() => window.kit)
  const seen = await page.evaluate(async ({ json, hide, atOnce, unwritten }) => {
    const { Slate } = await import('/dist/canvas.mjs'), slate = new Slate(document.getElementById('c'), { viewPort: {} })
    await Promise.all([...document.fonts].map((f) => f.load()))
    await slate.loadJSON(json, false, true)
    if (!atOnce) await document.fonts.ready
    const sizes = () => [...document.querySelectorAll('#c text')].map((one) => `${getComputedStyle(one).fontSize}${one.getAttribute('transform')}`).join()
    for (let last = null, still = 0, n = 0; !atOnce && still < 5 && n < 100; n += 1) { const now = sizes(); still = now === last ? still + 1 : 0; last = now; await new Promise((ok) => setTimeout(ok, 60)) }
    window.slate = slate
    if (hide.length) window.kit.hideInFiles(slate, 'b1', () => new Set(hide))
    const pages = window.kit.readPages(JSON.parse(json).nodes), files = []
    const started = performance.now()
    const { normalize } = String.prototype // (a file's words are written with it, and named with another form)
    if (unwritten) String.prototype.normalize = function (form) { if (form === 'NFC') throw new Error('no'); return normalize.call(this, form) }
    const { says } = await window.kit.downloadPages(slate, pages, { format: 'pdf', slateName: 'Words', save: (bytes) => files.push(bytes) })
    let text = ''
    for (const byte of files[0]) text += String.fromCharCode(byte)
    return { says, file: btoa(text), pages: pages.map(({ box }) => box), took: performance.now() - started, left: document.querySelectorAll('svg[aria-hidden="true"] text').length }
  }, { json: JSON.stringify(slate), hide, atOnce, unwritten })
  expect(errors, name).toEqual([])
  expect(warned.filter((one) => /words of this page/.test(one)), name).toEqual([])
  expect(seen.left, 'nothing of the measuring stays on the page').toBe(0)
  const bytes = Buffer.from(seen.file, 'base64')
  if (SHOTS) writeFileSync(join(SHOTS, `${name}.pdf`), bytes)
  return { ...seen, bytes, read: await readPdf(bytes) }
}
const squash = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim()
const RIGHT = /[\u0590-\u08ff]/
/** A page's words as they are said, a line at a time: what is read from the right lies the other way round in the file, its words and their letters. */
function said({ runs }) {
  const lines = Map.groupBy(runs, (run) => run.line)
  return squash([...lines.values()].map((line) => {
    const out = [], right = (run) => RIGHT.test(run.text)
    for (let i = 0; i < line.length; i += 1) {
      if (!right(line[i])) { out.push(line[i].text); continue }
      let to = i
      for (let k = i + 1; k < line.length && !/\p{Script=Latin}/u.test(line[k].text); k += 1) if (right(line[k])) to = k
      out.push(...line.slice(i, to + 1).reverse().map((run) => (right(run) ? [...run.text].reverse().join('') : run.text)))
      i = to
    }
    return out.join('')
  }).join('\n'))
}
function inOrder(text, wanted, name) {
  let at = -1
  for (const words of wanted) { const next = text.indexOf(words, at + 1); expect(next, `${name}: "${words}" after what is read before it, in "${text}"`).toBeGreaterThan(at); at = next }
}

for (const [name, { slate, order, links = [] }] of Object.entries(PAGES)) {
  test(`${name}: every word, in the order it is read, and its links`, async ({ page }) => {
    const { read: [one], says } = await made(page, name, slate), text = said(one)
    expect(says, 'nothing is missing').toBe('')
    inOrder(text, order, name)
    const letters = (words) => [...words.normalize('NFC').replace(/\s+/g, '')].sort().join('')
    expect(letters(text), 'nothing lost, nothing twice').toBe(letters(slate.nodes.map(({ options }) => options.text).join('')))
    expect(one.links.map(({ url }) => url)).toEqual(links)
    for (const { at, tall } of one.runs) { expect(at[4]).toBeGreaterThan(-1); expect(at[4]).toBeLessThan(one.size[0]); expect(at[5]).toBeGreaterThan(-1); expect(at[5]).toBeLessThan(one.size[1]); expect(tall).toBeGreaterThan(1) }
  })
}

test('pressed while its font is still on its way, the page is drawn in its own font all the same, its lines as they are', async ({ page, context }) => {
  const slate = structuredClone(PAGES.resume.slate)
  for (const { options } of slate.nodes) options.fontFamily = 'EB Garamond'
  const usual = await made(page, 'garamond', slate)
  late = 2500
  try {
    const early = await made(await context.newPage(), 'garamond-early', slate, { atOnce: true })
    const lines = ({ read: [one] }) => one.runs.map(({ text, line, at }) => [text, line, Math.round(at[4]), Math.round(at[5])])
    expect(lines(early)).toEqual(lines(usual))
    expect(early.bytes.length / usual.bytes.length, 'the same picture').toBeCloseTo(1, 1)
  } finally { late = 0 }
})
test('words that cannot be written never cost the download: it is saved with its pictures, and says so', async ({ page }) => {
  const { read, says } = await made(page, 'unwritten', PAGES.resume.slate, { unwritten: true })
  expect(read.map(({ text, links }) => [text, links])).toEqual([['', []]])
  expect(says).toBe('The words in this PDF are part of the picture: they cannot be selected, searched or read aloud.')
})
test('each word lies where the picture shows it', async ({ page }) => {
  const { read: [one], pages: [box] } = await made(page, 'resume-place', PAGES.resume.slate)
  const shown = await page.evaluate(({ box }) => {
    const slate = window.slate, home = slate.canvas.node.getScreenCTM().inverse(), found = {}
    for (const id of ['name', 'year1', 'skillsHead', 'about']) {
      const text = slate.nodes.one(id).svgGroup.node.querySelector('text'), b = text.getBoundingClientRect(), at = (x, y) => ({ x: home.a * x + home.e, y: home.d * y + home.f }), from = at(b.left, b.top), to = at(b.right, b.bottom)
      found[id] = [from.x - box.x, from.y - box.y, to.x - box.x, to.y - box.y].map((n) => n * 0.75)
    }
    return found
  }, { box })
  const first = { name: 'Maya', year1: '2021', skillsHead: 'SKILLS', about: 'Fifteen' }
  for (const [id, word] of Object.entries(first)) {
    const run = one.runs.find(({ text }) => text === word), [left, top] = shown[id]
    expect(Math.abs(run.at[4] - left), `${id} starts where it is drawn`).toBeLessThan(2)
    const foot = (one.size[1] - run.at[5] - top) / run.tall
    expect(foot, `${id} is as high as it is drawn`).toBeGreaterThan(0.9)
    expect(foot, `${id} is as high as it is drawn`).toBeLessThan(1.6)
  }
})

test('what the picture leaves out is not in the words: a note a board hides, a place that waits for a photo, one off the page', async ({ page }) => {
  const { slate } = structuredClone(PAGES.accents), like = (id, text, more) => ({ options: { ...structuredClone(slate.nodes[1].options), id, text, yPos: 1300, ...more } })
  slate.nodes.push(like('gone', 'Secret answer'), like('photo', 'Put your photo here', { slot: 'picture', yPos: 1420 }), like('outside', 'Next page', { xPos: 5000 }))
  const { read: [one] } = await made(page, 'left-out', slate, { hide: ['gone'] }), text = said(one)
  expect(text).toContain('Crème brûlée')
  expect(text).not.toContain('Next page')
  expect(text).not.toContain('Secret')
  expect(text).not.toContain('photo')
  // (shown to everyone, the same note is in the file)
  const { read: [open] } = await made(page, 'left-in', slate)
  expect(said(open)).toContain('Secret answer')
})

test('a word nobody can see is not in the file: an answer under a card, words in the color of the page', async ({ page }) => {
  const { slate } = structuredClone(PAGES.accents), at = (id, more) => ({ options: { ...structuredClone(slate.nodes[1].options), id, yPos: 1340, width: 420, height: 120, ...more } })
  slate.nodes.push(at('answer', { text: 'Answer forty-two', fontSize: 40 }), at('card', { text: 'Turn me over', fontSize: 40, backgroundColor: '#ffd54a', backgroundOpacity: 1 }),
    at('pale', { text: 'Keywords nobody sees', xPos: 1560, fontSize: 30, fontColor: '#ffffff' }), at('faint', { text: 'Small print', xPos: 1560, yPos: 1450, height: 60, fontSize: 14, fontColor: '#9aa4ad' }))
  const { read: [one] } = await made(page, 'under-a-card', slate), text = said(one)
  expect(text).toContain('Turn me over')
  expect(text).toContain('Small print')
  expect(text).toContain('Crème brûlée à volonté')
  expect(text).not.toContain('forty-two')
  expect(text).not.toContain('Answer')
  expect(text).not.toContain('Keywords')
})

test('an older slate whose background is a gradient no pen reads is white in the file: words are judged on white too', async ({ page }) => {
  const paper = PAGES.resume.slate.nodes.find(({ options }) => options.page).options, clear = { page: undefined, pageName: undefined, pageId: 'p', width: 700, height: 80, fontSize: 30, backgroundColor: 'transparent', borderWidth: 0 }
  const say = (id, text, yPos, color) => ({ options: { ...structuredClone(paper), ...clear, id, text, xPos: 100, yPos, fontColor: color, foregroundColor: color } })
  const { read: [one] } = await made(page, 'older-gradient', { options: { name: 'Older', containerStyle: { backgroundColor: '90-#203040-#8090a0' } },
    nodes: [{ options: { ...structuredClone(paper), id: 'p', page: { unit: 'px', w: 960, h: 960 }, xPos: 0, yPos: 0, width: 960, height: 960, text: '', backgroundColor: 'transparent' } }, say('dark', 'Read me', 100, '#111111'), say('pale', 'Nobody sees this', 300, '#ffffff')] })
  expect(said(one)).toBe('Read me')
})

test('a letter is judged by its own ink: words under a large letter of another note, or in their note\'s own color with a sign, are not in the file', async ({ page }) => {
  const paper = PAGES.resume.slate.nodes.find(({ options }) => options.page).options
  const at = (id, more) => ({ options: { ...structuredClone(paper), page: undefined, pageName: undefined, id, pageId: 'p', textAlign: 'middle', textXAlign: 'middle', fontColor: '#000000', foregroundColor: '#000000', backgroundOpacity: 0, borderWidth: 0, ...more } })
  const both = { xPos: 100, yPos: 100, width: 400, height: 700 }, side = { xPos: 560, width: 300, height: 80, fontSize: 24, backgroundOpacity: 1 }
  const nodes = [{ options: { ...structuredClone(paper), id: 'p', page: { unit: 'px', w: 960, h: 960 }, xPos: 0, yPos: 0, width: 960, height: 960, text: '' } },
    at('under', { ...both, text: '4821', fontSize: 14, fontFamily: 'Roboto' }), at('stem', { ...both, text: 'I', fontSize: 600, fontFamily: 'Bebas Neue', fontColor: '#1565c0', foregroundColor: '#1565c0' }),
    at('own', { ...side, yPos: 100, text: 'Lima\u2122', backgroundColor: '#ffeeaa', fontColor: '#ffeeaa', foregroundColor: '#ffeeaa' }),
    at('pink', { ...side, yPos: 300, text: 'Slatebox\u2122', backgroundColor: '#e11d8f', fontColor: '#ffffff', foregroundColor: '#ffffff' })]
  const { read: [one] } = await made(page, 'own-ink', { options: { name: 'I' }, nodes })
  expect(one.runs.map(({ text }) => text.trim()).filter(Boolean).sort()).toEqual(['I', 'Slatebox\u2122'])
})

test('small words on a poster, some of them covered: beside, under or above the words that are seen, level and turned', async ({ page }) => {
  const paper = PAGES.resume.slate.nodes.find(({ options }) => options.page).options, cases = [...Object.keys(SAID).map((kind) => [kind, 0]), ['the second line', -30]].flatMap(([kind, angle]) => [14, 8].map((fontSize) => ({ kind, angle, fontSize })))
  const nodes = (await Promise.all(cases.map(async ({ kind, angle, fontSize }, i) => [
    { options: { ...structuredClone(paper), id: `p${i}`, page: { unit: 'in', w: 24, h: 36 }, xPos: i * 3000, yPos: 0, width: 2304, height: 3456 } },
    ...await covered(kind, { angle, fontSize, name: `c${i}-`, x: i * 3000 + 200, y: 300, more: { pageId: `p${i}` } }),
  ]))).flat()
  const { read } = await made(page, 'covered', { options: { name: 'C' }, nodes })
  expect(read.map((one, i) => [Object.values(cases[i]).join(' '), ...told([one])])).toEqual(cases.map((one) => [Object.values(one).join(' '), 2 * COUNT, []]))
})

test('a line without spaces, or a long word, partly under a card: only what is seen of it is in the file, in one piece', async ({ page }) => {
  const paper = PAGES.resume.slate.nodes.find(({ options }) => options.page).options, cases = Object.keys(LINES).flatMap((kind) => [0, -30].map((angle) => ({ kind, angle, fontSize: 14 })))
  // (how wide each line comes out in the fonts of this very page: a card laid by any others stands beside its letters)
  const poster = (id, x) => ({ options: { ...structuredClone(paper), id, page: { unit: 'in', w: 24, h: 36 }, xPos: x, yPos: 0, width: 2304, height: 3456 } })
  await made(page, 'lines', { options: { name: 'C' }, nodes: [poster('l', 0), ...Object.values(LINES).map((text, i) => ({ options: { ...structuredClone(paper), page: undefined, pageName: undefined, id: `l${i}`, pageId: 'l', text, xPos: 200, yPos: 300 + i * 100, width: 500, height: 60, fontSize: 14, fontFamily: 'Roboto', textAlign: 'left', textXAlign: 'left' } }))] })
  const byLine = await page.evaluate((lines) => lines.map((line) => {
    const text = [...document.querySelectorAll('#c text')].find((one) => one.textContent.trim() === line)
    if (!text) throw new Error(`"${line}" is not on the slate in one line`)
    let to = 0
    return Array.from(new Intl.Segmenter().segment(line), ({ segment }) => text.getSubStringLength(0, to += segment.length))
  }), Object.values(LINES)), widths = cases.map(({ kind }) => byLine[Object.keys(LINES).indexOf(kind)])
  const parts = await Promise.all(cases.map(({ kind, angle, fontSize }, i) => coveredParts(LINES[kind], { angle, fontSize, widths: widths[i], name: `c${i}-`, x: i * 3000 + 200, y: 600, more: { pageId: `p${i}` } })))
  const nodes = parts.flatMap((part, i) => [poster(`p${i}`, i * 3000), ...part.nodes])
  const { read } = await made(page, 'covered-parts', { options: { name: 'C' }, nodes }), name = ({ kind, angle }) => `${kind} ${angle}`
  expect(read.map(({ runs }, i) => [name(cases[i]), runs.map(({ text }) => text.normalize('NFC')).filter((text) => text.trim()).sort()])).toEqual(cases.map((one, i) => [name(one), parts[i].seen.flat().map((text) => text.normalize('NFC')).sort()]))
})

test('a last sign that leans out of its word\'s box is not in the file under a card there', async ({ page }) => {
  const paper = { ...PAGES.resume.slate.nodes.find(({ options }) => options.page).options, id: 'l', page: { unit: 'in', w: 8, h: 10 }, xPos: 0, yPos: 0, width: 768, height: 960 }, words = (id, text, yPos) => ({ options: { ...structuredClone(paper), page: undefined, pageName: undefined, id, pageId: paper.id, text, xPos: 100, yPos, width: 400, height: 90, fontSize: 40, fontFamily: 'Kalam', fontStyle: 'italic', textXAlign: 'left' } })
  const open = { options: { name: 'C' }, nodes: [{ options: structuredClone(paper) }, words('a', 'taj`', 200), words('b', 'beef`', 500)] }
  const { read: [seen], says: nothing } = await made(page, 'leaning-open', open)
  expect(nothing, 'all of it is seen: nothing to say').toBe('')
  expect(seen.runs.map(({ text }) => text).filter((text) => text.trim()).sort()).toEqual(['beef`', 'taj`'])
  // (where the ink of the last sign is, from the word's own start: all but a hair of it is past the word's box)
  const signs = await page.evaluate(() => ['taj`', 'beef`'].map((said) => {
    const text = [...document.querySelectorAll('#c text')].find((one) => one.textContent.trim() === said), style = getComputedStyle(text.querySelector('tspan') ?? text), ink = document.createElement('canvas').getContext('2d')
    ink.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const word = ink.measureText(said), sign = ink.measureText('`')
    const first = text.getExtentOfChar(0) // (in the note's own units; it begins the font's own rise above the line the letters stand on)
    return { left: first.x, foot: first.y + word.fontBoundingBoxAscent, from: word.width - sign.width - sign.actualBoundingBoxLeft, to: word.actualBoundingBoxRight, up: sign.actualBoundingBoxAscent, down: sign.actualBoundingBoxDescent, wide: word.width }
  }))
  for (const { from, wide } of signs) expect(from).toBeGreaterThan(wide - 1)
  const cards = signs.map(({ left, foot, from, to, up, down }, i) => ({ options: { ...structuredClone(paper), page: undefined, pageName: undefined, id: `card${i}`, pageId: paper.id, text: '', xPos: 100 + left + from - 1, yPos: [200, 500][i] + foot - up - 1, width: to - from + 2, height: up + down + 2, backgroundColor: '#ffd54a', borderWidth: 0 } }))
  const { read: [covered], says } = await made(page, 'leaning-covered', { ...open, nodes: [...open.nodes, ...cards] })
  expect(covered.runs.map(({ text }) => text).filter((text) => text.trim()).sort()).toEqual(['beef', 'taj'])
  expect(says).toBe('Some words or letters in this PDF could be partly covered, so they are only part of the picture: they cannot be selected, searched or read aloud.')
})

test('an address broken over two lines opens the whole of it, one half under a card nothing', async ({ page }) => {
  const { slate } = structuredClone(PAGES.accents), like = structuredClone(slate.nodes[1].options), whole = 'https://forms.example.com/pages/response.aspx?id=abc123'
  const at = (id, text, xPos, more) => ({ options: { ...like, id, text, xPos, yPos: 1340, width: 200, height: 160, fontSize: 14, ...more } })
  slate.nodes.push(at('open', whole, 1000), at('half', whole.replace('forms', 'plans'), 1300), at('card', '', 1300, { yPos: 1364, height: 80, backgroundColor: '#ffd54a', backgroundOpacity: 1 }))
  const { read: [one] } = await made(page, 'broken-address', slate), links = one.links.map(({ url }) => url).filter((url) => /response\.aspx/.test(url))
  expect(links.length).toBeGreaterThan(1)
  expect([...new Set(links)]).toEqual([whole])
})

test('words that cannot be written cost neither the PDF of a slate nor that of a presentation: both say which pages lack them', async ({ page }) => {
  await page.goto(`${origin}/`)
  await page.waitForFunction(() => window.kit)
  const box = (id, text, xPos) => ({ options: { id, text, xPos, yPos: 0, width: 300, height: 80, vectorPath: 'rectangle', shape: 'rectangle', borderWidth: 0, fontFamily: 'Roboto', fontSize: 24, foregroundColor: '#111111', fontColor: '#111111', backgroundColor: '#ffffff' } })
  const out = await page.evaluate(async (json) => {
    const { Slate } = await import('/dist/canvas.mjs'), slate = new Slate(document.getElementById('c'), { viewPort: {} })
    await slate.loadJSON(json, false, true)
    const { normalize } = String.prototype
    String.prototype.normalize = function (form) { if (form === 'NFC') throw new Error('no'); return normalize.call(this, form) }
    const at = (x) => ({ box: { x, y: -20, width: 340, height: 120 }, fill: 0.9, hide: [], kicker: '', caption: '' }), files = [await window.kit.slatePdfBytes(slate, {}), await window.kit.deckPdfBytes(slate, [at(-20), at(5000), at(880)], {})]
    return files.map(({ bytes, says }) => { let text = ''; for (const byte of bytes) text += String.fromCharCode(byte); return { says, file: btoa(text) } })
  }, JSON.stringify({ options: { id: 'n', name: 'N' }, nodes: [box('one', 'Spring plan', 0), box('two', 'Another room', 900)] }))
  expect(await Promise.all(out.map(async ({ file }) => (await readPdf(Buffer.from(file, 'base64'))).map(({ text }) => text)))).toEqual([[''], ['', '', '']])
  expect(out.map(({ says }) => says)).toEqual(['The words in this PDF', 'The words on pages 1, 3'].map((words) => `${words} are part of the picture: they cannot be selected, searched or read aloud.`))
})
test('a slate cut into tiles whose words cannot be looked for has its file, and says that they are part of the picture', async ({ page }) => {
  await page.goto(`${origin}/`)
  await page.waitForFunction(() => window.kit)
  const box = (id, text, xPos) => ({ options: { id, text, xPos, yPos: 0, width: 300, height: 80, vectorPath: 'rectangle', shape: 'rectangle', borderWidth: 0, fontFamily: 'Roboto', fontSize: 24, foregroundColor: '#111111', fontColor: '#111111', backgroundColor: '#ffffff' } })
  const out = await page.evaluate(async (json) => {
    const { Slate } = await import('/dist/canvas.mjs'), slate = new Slate(document.getElementById('c'), { viewPort: {} })
    await slate.loadJSON(json, false, true)
    const { toBlob } = HTMLCanvasElement.prototype, files = []
    for (const broken of [false, true]) {
      // (the words are read from one small picture of the whole slate, at most 200 pixels a side)
      HTMLCanvasElement.prototype.toBlob = function (done, ...how) { return broken && Math.max(this.width, this.height) <= 201 ? done(null) : toBlob.call(this, done, ...how) }
      const { bytes, says, pages } = await window.kit.slatePdfBytes(slate, { layout: 'tiled' })
      let text = ''
      for (const byte of bytes) text += String.fromCharCode(byte)
      files.push({ says, pages, file: btoa(text) })
    }
    return files
  }, JSON.stringify({ options: { id: 'n', name: 'N' }, nodes: [box('one', 'Spring plan', 0), box('two', 'Another room', 1800)] }))
  const [whole, broken] = await Promise.all(out.map(async ({ file, ...more }) => ({ ...more, text: (await readPdf(Buffer.from(file, 'base64'))).map(({ text }) => text).join(' ').trim() })))
  expect(whole.pages).toBeGreaterThan(1)
  expect(whole.text).toContain('Spring plan')
  expect(whole.says).toBe('')
  expect(broken).toEqual({ pages: whole.pages, text: '', says: 'The words in this PDF are part of the picture: they cannot be selected, searched or read aloud.' })
})
test('a presentation\'s PDF has the words each step shows: none of a note the step hides, none of its caption, and turned with its camera', async ({ page }) => {
  await made(page, 'before-the-talk', PAGES.accents.slate)
  const box = (id, text, xPos, yPos, more) => ({ options: { id, text, xPos, yPos, width: 260, height: 90, vectorPath: 'rectangle', fontSize: 22, fontFamily: 'Inter', backgroundColor: '#ffffff', foregroundColor: '#111111', ...more } })
  const file = await page.evaluate(async (json) => {
    const { Slate } = await import('/dist/canvas.mjs'), holder = document.createElement('div')
    holder.id = 'talk'; holder.style.cssText = 'width:900px;height:600px'; document.body.appendChild(holder)
    const slate = new Slate(holder, { viewPort: {} })
    await slate.loadJSON(json, false, true)
    const step = (more) => ({ box: { x: -60, y: -60, width: 1080, height: 210 }, fill: 0.9, hide: [], kicker: 'Kicker here', caption: 'Said aloud', ...more })
    const { bytes, says } = await window.kit.deckPdfBytes(slate, [step({ hide: ['answer'] }), step(), step({ camera: { fill: 0.9, roll: 12 } }), step({ box: { x: 3950, y: 2950, width: 400, height: 200 } })], { title: 'Talk' })
    let text = ''
    for (const byte of bytes) text += String.fromCharCode(byte)
    return says || btoa(text)
  }, JSON.stringify({ options: { id: 'talk', name: 'Talk' }, nodes: [box('plan', 'Spring plan', 0, 0, { link: { show: true, type: 'url', data: 'https://plan.example' } }), box('answer', 'Forty two', 700, 0), box('far', 'Another room', 4000, 3000)] }))
  const bytes = Buffer.from(file, 'base64'), read = await readPdf(bytes)
  if (SHOTS) writeFileSync(join(SHOTS, 'talk.pdf'), bytes)
  expect(read.map((one) => ['Spring plan', 'Forty two', 'Another room', 'Kicker', 'aloud'].filter((words) => said(one).includes(words)))).toEqual([['Spring plan'], ['Spring plan', 'Forty two'], ['Spring plan', 'Forty two'], ['Another room']])
  expect(read.map((one) => one.links.map(({ url }) => url))).toEqual([['https://plan.example'], ['https://plan.example'], ['https://plan.example'], []])
  const [level, turned] = [read[1], read[2]].map((one) => one.runs.find((run) => run.text === 'Spring').at), angle = (Math.atan2(turned[1], turned[0]) * 180) / Math.PI
  expect(Math.abs(level[1])).toBeLessThan(1e-3)
  expect(angle, 'a PDF counts its angles the other way round').toBeCloseTo(-12, 0)
})

/** Export › PDF of a whole slate, by the browser. */
async function exported(page, slate, { hide = [], bare = false, ...options } = {}) {
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto(`${origin}/`)
  await page.waitForFunction(() => window.kit)
  const out = await page.evaluate(async ({ json, hide, bare, options }) => {
    if (bare) SVGTextContentElement.prototype.getExtentOfChar = () => { throw new Error('no words') }
    const { Slate } = await import('/dist/canvas.mjs'), slate = new Slate(document.getElementById('c'), { viewPort: {} })
    await Promise.all([...document.fonts].map((f) => f.load()))
    await slate.loadJSON(json, false, true)
    if (hide.length) window.kit.hideInFiles(slate, 'b1', () => new Set(hide))
    let held = 0, last = performance.now()
    const beat = setInterval(() => { const now = performance.now(); held = Math.max(held, now - last); last = now }, 5), started = last
    const { bytes, pages, says } = await window.kit.slatePdfBytes(slate, options), took = performance.now() - started
    await new Promise((ok) => setTimeout(ok, 20))
    clearInterval(beat)
    let text = ''
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { file: btoa(text), pages, says, took: Math.round(took), held: Math.round(held) }
  }, { json: JSON.stringify(slate), hide, bare, options })
  return { ...out, read: await readPdf(Buffer.from(out.file, 'base64')) }
}
const box = (id, text, xPos, yPos, more) => ({ options: { id, text, xPos, yPos, width: 260, height: 90, vectorPath: 'rectangle', fontSize: 22, fontFamily: 'Inter', backgroundColor: '#ffffff', foregroundColor: '#111111', ...more } })
const inFile = (read) => read.map((one) => one.runs.map(({ text }) => text.trim()).filter(Boolean).sort())
test('Export › PDF of a wide slate: a word under a card is not in the file, and every small word that is seen is', async ({ page }) => {
  for (const wide of [1500, 4500, 9000, 14_000]) for (const [kind, angle] of [...Object.keys(SAID).map((one) => [one, 0]), ['the second line', -30]]) {
    const { read, says } = await exported(page, { options: { id: 'wide', name: 'Wide' }, nodes: [...await covered(kind, { angle }), box('far', 'far', wide - 260, 0)] }, { layout: 'fit' })
    expect([wide, kind, angle, ...told(read), says]).toEqual([wide, kind, angle, 2 * COUNT, [], ''])
  }
})
test('one slate, both doors: Export › PDF here and the file the server makes hold the same words and links, on one page and cut into tiles', async ({ page }) => {
  // (the server draws the board as well, right of the notes: the last note stands so far out that both slates are cut into the same tiles)
  const nodes = [box('plan', 'Spring plan for the garden', 0, 0, { link: { show: true, type: 'url', data: 'https://plan.example' } }), box('answer', 'Forty two', 400, 0), box('under', 'Nobody reads this', 0, 300), box('card', 'Turn me over', 0, 300, { backgroundColor: '#ffd54a' }),
    box('south', 'Straße nach Süden', 800, 300), box('hindi', 'नमस्ते दुनिया', 400, 300), box('far', 'Another room', 2600, 900)]
  const quiz = { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }], quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } }
  const slate = { options: { id: 'doors', name: 'Doors' }, nodes }
  for (const layout of ['fit', 'tiled']) {
    const here = await exported(page, slate, { hide: ['answer'], layout, paper: 'letter' })
    const there = await makeSlateFile({ shareId: 'D1', ...structuredClone(slate), creative: { revision: 1, model: { kind: 'workshop', version: 1, workshop: quiz } } }, { format: 'pdf', layout, paper: 'letter' }), read = await readPdf(there.bytes)
    if (SHOTS) { writeFileSync(join(SHOTS, `doors-${layout}-here.pdf`), Buffer.from(here.file, 'base64')); writeFileSync(join(SHOTS, `doors-${layout}-there.pdf`), there.bytes) }
    expect(here.pages, layout).toBe(there.pages)
    expect(here.says).toBe('')
    // (the board itself is drawn by the server alone here: this page has the slate's notes and what the board hides, not the board)
    const board = ['0', '0', '1', 'chip', 'no', 'tray', 'yes'], drawn = inFile(read), extra = drawn.flat().filter((word) => board.includes(word))
    expect(extra.sort(), layout).toEqual(board)
    expect(inFile(here.read), layout).toEqual(drawn.map((words) => words.filter((word) => !board.includes(word))))
    expect(here.read.map((one) => one.links.map(({ url }) => url)), layout).toEqual(read.map((one) => one.links.map(({ url }) => url)))
    const all = inFile(here.read).flat()
    for (const word of ['Spring', 'over', 'Straße', 'नमस्ते', 'room']) expect(all, layout).toContain(word)
    for (const word of ['Forty', 'Nobody']) expect(all, layout).not.toContain(word)
  }
})
test('Export › PDF of very many words: the file comes, with them up to a bound, and past it says that they are part of the picture', async ({ page }) => {
  const many = (count, each) => ({ options: { id: 'many', name: 'Many' }, nodes: Array.from({ length: count }, (_, i) => box(`n${i}`, Array.from({ length: each }, (_, w) => `w${(i * each + w).toString(36)}`).join(' '), (i % 30) * 280, Math.floor(i / 30) * 110, { fontSize: 14 })) })
  for (const [count, each, words] of [[600, 6, true], [600, 12, true], [1500, 6, true], [1500, 12, false]]) {
    const bare = await exported(page, many(count, each), { bare: true }), { read, says, took, held } = await exported(page, many(count, each))
    console.log(`${count} notes of ${each} words: ${took} ms, the page held ${held} ms at a stretch, ${read[0].runs.length} runs, (without words ${bare.took} ms, held ${bare.held} ms)`)
    expect(held, 'the page never stands still much longer for its words').toBeLessThan(Math.max(1000, bare.held * 1.5))
    expect(read[0].runs.length > 0).toBe(words)
    expect(says).toBe(words ? '' : 'The words in this PDF are part of the picture: they cannot be selected, searched or read aloud.')
  }
})
test('a heading that runs past the edge of its page: the words on the page are in the file, those cut off are not', async ({ page }) => {
  const { slate } = structuredClone(PAGES.accents), like = structuredClone(slate.nodes[1].options)
  slate.nodes.push({ options: { ...like, id: 'long', text: 'Opening night with Somebodyfamous Unannouncedguest', xPos: 1650, yPos: 1330, width: 2400, height: 90, fontSize: 44 } })
  const { read: [one] } = await made(page, 'past-the-edge', slate), text = said(one)
  expect(text).toContain('Opening night')
  expect(text).not.toContain('Unannouncedguest')
  for (const { at, wide, text: word } of one.runs) expect(at[4] + (at[0] * wide) / 2, word).toBeLessThan(one.size[0])
})

for (const slug of ['reef-knot', 'one-skewer']) {
  test(`${slug}: a finished design's words, and its picture as it was`, async ({ page }) => {
    const starter = DESIGN_STARTERS.find((one) => one.slug === `design-${slug}` || one.slug === slug), { slate } = librarySlateContent(starter, applyPlanToJSON)
    const { bytes, read, took, says } = await made(page, slug, slate)
    expect(says, 'nothing is missing').toBe('')
    const all = squash(read.map(said).join(' ')).toLowerCase()
    for (const { notes } of starter.pages) for (const { text } of notes) for (const word of String(text || '').toLowerCase().split(/\s+/).filter(Boolean)) expect(all).toContain(word.normalize('NFC'))
    console.log(`${slug}: ${read.length} pages, ${bytes.length} bytes, ${read.reduce((sum, one) => sum + one.runs.length, 0)} runs, ${Math.round(took)} ms`)
  })
}

const MORE = process.env.SLATEBOX_PDF_SLATES
for (const file of MORE ? readdirSync(MORE).filter((one) => one.endsWith('.json')) : []) {
  test(`${file}: made`, async ({ page }) => {
    const slate = JSON.parse(readFileSync(join(MORE, file), 'utf8')), { bytes, read } = await made(page, file.replace(/\.json$/, ''), slate)
    console.log(`${file}: ${read.length} pages, ${bytes.length} bytes\n${read.map(said).join('\n---\n')}`)
    expect(read[0].text.length).toBeGreaterThan(0)
  })
}
