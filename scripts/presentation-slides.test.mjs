// A presentation's slides are the frames people see (owner, 2026-12-01): each PowerPoint slide and each
// presentation-PDF page is exactly where the live player's camera comes to rest on that step, cropped
// to the slide, with no pan or zoom. One module says where that is (presentations/presentationCamera.mjs):
// the player's own target (stepTarget) through the engine's camera sums (cameraFor, viewboxFor). These
// tests hold the three ends together:
//   1. the player: the real live player (livePresenter.mountLiveDeck) with the real engine Camera,
//      landing on each step, shows the same part of the slate settledView says, for several steps
//      (fill, cover, roll, deep) and several screen shapes;
//   2. the file: a PowerPoint file made for agents is opened (unzipped) and holds one slide per step,
//      each picture 16:9 at a good size and drawn from exactly that frame, and the speaker notes;
//   3. the dialog (Export, slate/ExportCards.jsx) rendered: one card per kind of file, named, said in
//      plain words, the PowerPoint card and the presentation PDF only with a presentation.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/presentation-slides.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { Camera } from 'slateboxjs'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { DECK_STAGE_HEIGHT, deckStage, settledView, slidePage, stepTarget } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { cameraDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { DECK_ASPECT, DECK_PAGE } from '../web/app/imports/api/common/export-layout.mjs'
import { exportDeckFile } from '../web/app/server/common/slate-export.mjs'
import { slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { renderSvgToPng } from '../web/app/server/common/render-svg.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'

const webApp = createRequire(new URL('../web/app/package.json', import.meta.url))
const sharp = webApp('sharp')
const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b))

// ─── 1. The player's settled camera ─────────────────────────────────────

// Just enough of a document for the live player to mount in: elements that keep their style and
// children, no fonts to wait for, no reduced motion asked.
function fakeDocument() {
  const element = (tag) => ({
    tag, children: [], style: { setProperty() {} }, attributes: {}, className: '', id: '', textContent: '', inert: false,
    setAttribute(k, v) { this.attributes[k] = v },
    getAttribute(k) { return this.attributes[k] },
    appendChild(child) { this.children.push(child); return child },
    append(...kids) { this.children.push(...kids) },
    remove() {},
    animate() {},
    querySelector: () => null,
    querySelectorAll: () => [],
  })
  const doc = { head: element('head'), createElement: element, getElementById: () => null, defaultView: { matchMedia: () => ({ matches: false }) } }
  return doc
}

// The engine behind the stage: the real Camera (slateboxjs core/Camera.ts) over a canvas that only
// records the viewbox it is given.
function fakeEngine() {
  const views = []
  const slate = {
    canvas: { viewbox: (x, y, width, height) => views.push({ x, y, width, height }) },
    nodes: { allNodes: [], one: () => null },
    loadJSON: async () => {},
    disablePanZoom() {},
    destroy() {},
  }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  return { Slatebox, views }
}

const note = (id, x, y, w = 200, h = 100) => ({ options: { id, text: id, xPos: x, yPos: y, width: w, height: h, vectorPath: 'rectangle' }, relationships: { associations: [] } })
const slateJSON = {
  options: { name: 'Launch plan', containerStyle: { backgroundColor: '#fdfcf8' } },
  nodes: [note('a', 0, 0), note('b', 400, 0), note('c', 400, 300), note('d', -900, 1200, 600, 80), note('e', 2600, -500, 40, 30)],
}

// A deck as the player plays it: the camera over the slate's own notes, plus steps that fill less,
// cover, roll, zoom deep, and one that frames a tiny note (the zoom cap).
const deck = (() => {
  const base = cameraDeck(slateJSON, [{ nodeIds: ['a'] }, { nodeIds: ['b', 'c'] }, { nodeIds: ['a', 'b', 'c', 'd', 'e'] }, { nodeIds: ['e'] }])
  const box = (x, y, width, height) => ({ x, y, width, height })
  base.steps.push(
    { ...base.steps[0], box: box(-900, 1200, 600, 80), camera: { fill: 0.6, roll: 0 } },
    { ...base.steps[0], box: box(0, 0, 600, 400), camera: { fill: 0.9, roll: -7 } },
    { ...base.steps[0], box: box(400, 0, 200, 400), camera: { fill: 0.86, roll: 12, cover: true } },
    { ...base.steps[0], box: box(2600, -500, 40, 30), deep: true, camera: { fill: 0.6, roll: 3 } },
  )
  return base
})()

const ASPECTS = [16 / 9, 4 / 3, 1, 21 / 9, 9 / 16]

test('each slide is the frame the live player shows once its camera lands: the real player and the engine\'s Camera, for every step and screen shape', async () => {
  assert.ok(deck.steps.length >= 8 && deck.steps.some((s) => s.camera.roll) && deck.steps.some((s) => s.camera.cover) && deck.steps.some((s) => s.deep))
  for (const aspect of ASPECTS) {
    const { w, h } = deckStage(aspect)
    const doc = fakeDocument()
    const host = { ownerDocument: doc, clientWidth: w, clientHeight: h, appendChild() {} }
    const { Slatebox, views } = fakeEngine()
    const player = await mountLiveDeck({ host, Slatebox, slateJSON, deck, reduced: false })
    assert.equal(player.reduced, false, 'played with its rolls, as most people see it')
    for (const [i, step] of deck.steps.entries()) {
      await player.goTo(i, { instant: true })
      // The canvas is a square `side` pixels across, centered on the stage, turned by the roll; the
      // stage shows its middle w × h. In canvas units that is the viewbox's middle, at its scale.
      const vb = views.at(-1)
      const cam = player.slate.camera.current()
      const side = vb.width * cam.scale
      const shown = { width: (vb.width * w) / side, height: (vb.height * h) / side, cx: vb.x + vb.width / 2, cy: vb.y + vb.height / 2 }
      const settled = settledView(step, { aspect })
      const where = `step ${i}, aspect ${aspect.toFixed(3)}`
      assert.ok(near(settled.width, shown.width) && near(settled.height, shown.height), `${where}: size ${settled.width}×${settled.height} vs ${shown.width}×${shown.height}`)
      assert.ok(near(settled.x + settled.width / 2, shown.cx) && near(settled.y + settled.height / 2, shown.cy), `${where}: centre`)
      assert.equal(settled.roll, cam.roll, `${where}: roll`)
      // The frame has the screen's shape, so a 16:9 slide holds a 16:9 frame, uncut and unstretched.
      assert.ok(near(settled.width / settled.height, w / h), `${where}: shape`)
    }
    player.destroy()
  }
})

test('the player asks the camera for the same target the slides are taken from (one place, no copy)', () => {
  const live = app('imports/ui/components/presentations/livePresenter.mjs')
  assert.match(live, /import \{ stepTarget \} from '\.\/presentationCamera\.mjs'/)
  assert.match(live, /const targetFor = \(index\) => stepTarget\(deck\.steps\[index\], \{ inset, calm \}\)/)
  assert.doesNotMatch(live, /maxScale: step\.deep \? 60 : 8/, 'the target is not written out a second time')
  const camera = app('imports/ui/components/presentations/presentationCamera.mjs')
  assert.match(camera, /import \{ cameraFor, viewboxFor \} from 'slateboxjs'/, 'the engine\'s own camera sums')
  // The old crop of our own (a box grown to 16:9 by its fill) is gone from both exports.
  assert.doesNotMatch(app('imports/api/common/export-layout.mjs'), /export function deckFrame/)
  for (const file of ['imports/ui/components/slate/slatePdf.js', 'server/common/slate-export.mjs']) {
    assert.doesNotMatch(app(file), /deckFrame/, file)
    assert.match(app(file), /slidePage\(\{ box: step\.box, camera: step\.camera/, file)
  }
  // The browser and the agents' export carry each step's whole camera (fill, cover, roll) and zoom.
  assert.match(app('imports/ui/components/slate/slatePdf.js'), /camera: step\.camera \|\| \{\},\n\s+deep: Boolean\(step\.deep\)/)
  assert.match(app('server/actions/presentations.mjs'), /camera: frames\[i\]\?\.camera \|\| \{ fill: step\.fill \}, deep: Boolean\(frames\[i\]\?\.deep\)/)
})

test('a slide page: 16:9, the settled frame at 200 dpi; a step whose notes are gone shows the whole slate; a rolled frame keeps the box that holds it', () => {
  const step = deck.steps[1]
  const page = slidePage(step)
  const view = settledView(step, { aspect: DECK_ASPECT })
  assert.deepEqual(page.size, [...DECK_PAGE])
  assert.deepEqual(page.place, { x: 0, y: 0, width: DECK_PAGE[0], height: DECK_PAGE[1] })
  assert.deepEqual(page.frame, { x: view.x, y: view.y, width: view.width, height: view.height })
  assert.ok(near(page.frame.width * page.pixelScale, (DECK_PAGE[0] * 200) / 72), 'the picture is 13.33 in at 200 dpi: 2667 px wide')
  assert.equal(page.roll, 0)
  assert.deepEqual(page.bounds, page.frame)
  const whole = { x: -900, y: -500, width: 3540, height: 1780 }
  const gone = slidePage({ box: null, camera: { fill: 0.86 } }, whole)
  assert.deepEqual(gone.frame, slidePage({ box: whole, camera: { fill: 0.86 } }).frame)
  assert.equal(slidePage({ box: null }, null), null)
  const rolled = slidePage(deck.steps[5])
  assert.equal(rolled.roll, -7)
  assert.ok(rolled.bounds.width > rolled.frame.width && rolled.bounds.height > rolled.frame.height)
  assert.ok(near(rolled.bounds.x + rolled.bounds.width / 2, rolled.frame.x + rolled.frame.width / 2))
  // The stage a slide stands for: a full-screen presenter, 1080 pixels high, no controls over it.
  assert.equal(DECK_STAGE_HEIGHT, 1080)
  assert.deepEqual(deckStage(16 / 9), { w: 1920, h: 1080 })
  assert.equal(stepTarget(step).bottom, 70)
  assert.equal(stepTarget(step, { inset: 48 }).bottom, 118)
  assert.equal(stepTarget(deck.steps[5], { calm: true }).roll, 0)
})

test('the agents\' picture of a rolled slide turns the slate under a level frame, and draws what crosses the turned frame', () => {
  const picture = slateViewModel({ options: slateJSON.options, nodes: slateJSON.nodes })
  const frame = { x: 0, y: 0, width: 300, height: 200 }
  const level = slateSvg(picture, { frame, width: 600, height: 400 })
  const turned = slateSvg(picture, { frame, width: 600, height: 400, roll: 12 })
  assert.doesNotMatch(level, /rotate\(12 /)
  assert.match(turned, /<g transform="rotate\(12 150 100\)"><g>/)
  assert.match(turned, /viewBox="0 0 300 200"/, 'the frame stays level')
})

// ─── 2. The PowerPoint file, opened ─────────────────────────────────────

// The entries of a stored zip (the builder's): name → bytes, read from the central directory.
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1
  assert.ok(end >= 0, 'a zip ends with its directory')
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  const files = new Map()
  for (let i = 0; i < count; i += 1) {
    assert.equal(view.getUint32(at, true), 0x02014b50)
    const method = view.getUint16(at + 10, true)
    const size = view.getUint32(at + 20, true)
    const nameLength = view.getUint16(at + 28, true)
    const extra = view.getUint16(at + 30, true)
    const comment = view.getUint16(at + 32, true)
    const offset = view.getUint32(at + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength))
    assert.equal(method, 0, `${name} is stored`)
    const local = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true)
    files.set(name, bytes.subarray(local, local + size))
    at += 46 + nameLength + extra + comment
  }
  return files
}

test('a PowerPoint file opened: one slide per step, each picture 16:9 at 2667 × 1500 and drawn from the settled frame, the speaker notes on its notes page', async () => {
  const picture = slateViewModel({ options: slateJSON.options, nodes: slateJSON.nodes })
  const steps = deck.steps.slice(0, 3).map((step, i) => ({ box: step.box, fill: step.camera.fill, camera: step.camera, deep: Boolean(step.deep), hide: [], kicker: '', caption: `Step ${i + 1}`, speakerNotes: `Say part ${i + 1}.` }))
  steps.push({ box: deck.steps[5].box, fill: 0.9, camera: deck.steps[5].camera, deep: false, hide: [], kicker: '', caption: 'Turned', speakerNotes: 'A rolled step.' })
  const drawn = []
  const render = async (svg, opts) => { drawn.push(svg); return renderSvgToPng(svg, opts) }
  const made = await exportDeckFile(picture, steps, { format: 'pptx', name: 'Launch plan', shareId: 'Plan1', render, date: new Date(Date.UTC(2026, 11, 1)) })
  assert.equal(made.pages, 4)
  const files = unzip(made.bytes)
  const slides = [...files.keys()].filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
  assert.equal(slides.length, 4)
  assert.match(new TextDecoder().decode(files.get('ppt/presentation.xml')), new RegExp(`<p:sldSz cx="${DECK_PAGE[0] * 12700}" cy="${DECK_PAGE[1] * 12700}"/>`))
  for (let n = 1; n <= 4; n += 1) {
    const media = [...files.keys()].find((name) => name.startsWith(`ppt/media/image${n}.`))
    const meta = await sharp(Buffer.from(files.get(media))).metadata()
    assert.deepEqual([meta.width, meta.height], [2667, 1500], `slide ${n}'s picture`)
    const notes = new TextDecoder().decode(files.get(`ppt/notesSlides/notesSlide${n}.xml`))
    assert.match(notes, new RegExp(`<a:t>${n === 4 ? 'A rolled step\\.' : `Say part ${n}\\.`}</a:t>`))
    // Drawn from exactly the frame the player rests on: the same picture as that frame drawn alone.
    const page = slidePage({ box: steps[n - 1].box, camera: steps[n - 1].camera, deep: steps[n - 1].deep })
    const expected = slateSvg(picture, { frame: page.frame, width: 2667, height: 1500, roll: page.roll })
    assert.equal(drawn[n - 1], expected, `slide ${n} is the settled frame`)
  }
})

// ─── 3. The Export dialog ───────────────────────────────────────────────

const { default: ExportCards, DECK_PDF_ITEM, NO_DECK } = await import('../web/app/imports/ui/components/slate/ExportCards.jsx')
const noop = () => {}
const cardsHtml = (props = {}) => renderToStaticMarkup(React.createElement(ExportCards, {
  pngScale: 2, onPngScale: noop, layout: 'fit', onLayout: noop, paper: 'letter', onPaper: noop,
  onPng: noop, onPngLink: noop, onSvg: noop, onSvgLink: noop, onPdf: noop, onDeckPdf: noop, onPptx: noop, onDiagram: noop, onMermaid: noop,
  slides: 6, ...props,
})).replace(/<style[^>]*>[^<]*<\/style>/g, '')
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&apos;/g, '\'').replace(/\s+/g, ' ')

test('the dialog: one bordered card per kind of file, each a named region with one plain line, in three columns, two on a tablet, one on a phone', () => {
  const html = cardsHtml()
  const names = [...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map((m) => m[1])
  assert.deepEqual(names, ['PNG', 'SVG', 'PDF', 'PowerPoint', 'Open in another tool'])
  const sections = [...html.matchAll(/<section([^>]*)>/g)].map((m) => m[1])
  assert.equal(sections.length, 5)
  for (const attrs of sections) {
    const labelled = /aria-labelledby="([^"]+)"/.exec(attrs)[1]
    const described = /aria-describedby="([^"]+)"/.exec(attrs)[1]
    assert.match(html, new RegExp(`<h3[^>]*id="${labelled}"`))
    assert.match(html, new RegExp(`id="${described}"[^>]*>[^<]{10,}<`), 'a line saying what it makes')
  }
  assert.deepEqual([...html.matchAll(/data-export-card="([a-z]+)"/g)].map((m) => m[1]), ['png', 'svg', 'pdf', 'pptx', 'tools'])
  const words = text(html)
  for (const said of ['A picture of the whole slate.', 'Sharp at any size, for web pages and design tools.', 'The whole slate, to print or send.', '6 slides, each the frame the presentation comes to rest on, with your speaker notes.', 'Files other diagram tools open, made from the slate as it is.'])
    assert.ok(words.includes(said), said)
  // Three columns on a wide screen, two on a tablet, one on a phone; the dialog is wide for Export only.
  const source = app('imports/ui/components/slate/ExportCards.jsx')
  assert.match(source, /gridTemplateColumns: \{ xs: '1fr', sm: '1fr 1fr', md: 'repeat\(3, minmax\(0, 1fr\)\)' \}/)
  assert.match(app('imports/ui/components/slate/SlateOutputDialog.jsx'), /maxWidth=\{wide \? 'lg' : 'xs'\}/)
  // Plain words: no "AI", no giant Mermaid button, Mermaid a peer of draw.io and Excalidraw.
  assert.doesNotMatch(words, /\bAI\b/)
  assert.doesNotMatch(words, /Mermaid: export or import/)
  const tools = html.slice(html.indexOf('data-export-card="tools"'))
  assert.deepEqual([...tools.matchAll(/data-export-(drawio|excalidraw|mermaid)=""[^>]*>([^<]+)</g)].map((m) => [m[1], m[2]]), [['drawio', 'draw.io'], ['excalidraw', 'Excalidraw'], ['mermaid', 'Mermaid']])
})

test('the dialog: PDF is a split button whose menu holds the presentation PDF, said plainly; PowerPoint downloads with a presentation and says how to make one without', () => {
  const withDeck = cardsHtml({ slides: 6 })
  assert.match(withDeck, /aria-label="PDF downloads"/)
  assert.match(withDeck, /<button[^>]*aria-label="More PDF downloads"[^>]*aria-haspopup="menu"[^>]*aria-expanded="false"/)
  assert.deepEqual({ ...DECK_PDF_ITEM }, { primary: 'Presentation PDF', secondary: 'One page per slide of this slate\'s presentation' })
  assert.match(app('imports/ui/components/slate/ExportCards.jsx'), /<ListItemText primary=\{DECK_PDF_ITEM\.primary\} secondary=\{DECK_PDF_ITEM\.secondary\} \/>/)
  assert.match(withDeck, /data-export-deck-pptx=""[^>]*>Download PowerPoint</)
  assert.doesNotMatch(withDeck, /data-export-no-deck/)

  const none = cardsHtml({ slides: 0 })
  assert.doesNotMatch(none, /More PDF downloads|data-export-deck-pptx/, 'no menu with nothing in it, no dead button')
  assert.ok(text(none).includes(NO_DECK))
  assert.ok(text(none).includes('One slide per step of this slate\'s presentation, with your speaker notes.'))
  const looking = cardsHtml({ slides: null })
  assert.match(looking, /data-export-deck-looking=""/)
  assert.doesNotMatch(looking, /data-export-deck-pptx|data-export-no-deck/)
  assert.ok(text(cardsHtml({ slides: 1 })).includes('1 slide, each'))
})

test('the dialog: hosted links are named buttons (no bare copy icons), only where the host stores images; every button waits while a file is made', () => {
  const off = cardsHtml({ cloudLinks: false })
  assert.doesNotMatch(off, /Copy hosted link|data-export-cloud-link/)
  const on = cardsHtml({ cloudLinks: true })
  assert.deepEqual([...on.matchAll(/aria-label="(Copy hosted link to the [A-Z]+)"[^>]*data-export-cloud-link="([a-z]+)"[^>]*>(?:<span[^>]*>.*?<\/span>)?Copy hosted link</g)].map((m) => [m[1], m[2]]),
    [['Copy hosted link to the PNG', 'png'], ['Copy hosted link to the SVG', 'svg']])
  assert.doesNotMatch(app('imports/ui/components/slate/SlateExport.jsx'), /FileCopyIcon|IconButton/)
  const busy = cardsHtml({ busy: true, cloudLinks: true })
  const buttons = [...busy.matchAll(/<button([^>]*)>/g)].map((m) => m[1])
  assert.ok(buttons.length >= 14)
  for (const attrs of buttons) assert.match(attrs, /disabled=""/, attrs)
  assert.match(busy, /aria-busy="true"/)
  assert.match(busy, /role="status" aria-live="polite"/)
})

test('the dialog: Save to is the agent place\'s card (its entries from the server), in the same card as the others; the dialog stays free of gates', () => {
  const places = readFileSync(new URL('../enterprise/client/places/PlaceEntries.jsx', import.meta.url), 'utf8')
  assert.match(places, /<ExportCard title="Save to" description="[^"]+" data-export-card="save-to" data-place=\{place\}>/)
  // nothing to show and nothing hidden: no empty Save to card (rows the person hid leave Show hidden, a real control)
  assert.match(places, /if \(!entries\.length && !hidden\) return card \|\| null/, 'nothing connected: no empty Save to card')
  const container = app('imports/ui/components/slate/SlateExport.jsx')
  assert.match(container, /saveTo=\{<EnterpriseSlot name="place\.export\.saveTo" variant="card" shareId=\{slate\?\.shareId\} draw=\{draw\} \/>\}/)
  assert.doesNotMatch(container + app('imports/ui/components/slate/ExportCards.jsx'), /\b(upgrade|Pro|plan|price)\b/)
  // React 19-safe: no defaultProps on these function components.
  for (const file of ['ExportCards.jsx', 'ExportCard.jsx', 'SlateExport.jsx', 'SlateOutputDialog.jsx']) assert.doesNotMatch(app(`imports/ui/components/slate/${file}`), /\.defaultProps\s*=/, file)
})
