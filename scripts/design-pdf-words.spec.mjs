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
