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
//   3. the dialog (Export, slate/ExportCards.jsx) rendered: a Download list, one row per kind of file,
//      named, said in plain words; PowerPoint and the presentation PDF only with a presentation.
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

test('the words a page writes over a step: the camera shows all of the step below them, on a wide screen and a phone, and a step with none stands where it did', async () => {
  const flat = cameraDeck(slateJSON, ['a', 'c', 'd'].map((id) => ({ nodeIds: [id], camera: { fitFrame: true } })))
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const host = { ownerDocument: fakeDocument(), clientWidth: w, clientHeight: h, appendChild() {} }
    const player = await mountLiveDeck({ host, Slatebox: fakeEngine().Slatebox, slateJSON, deck: flat, reduced: false })
    // where the step's box stands on the screen: its top, its bottom, its sides
    const at = async (i) => {
      await player.goTo(i, { instant: true })
      const cam = player.slate.camera.current(), { box } = flat.steps[i], y = (v) => (v - cam.cy) * cam.scale + h / 2 + (cam.dy || 0), x = (v) => (v - cam.cx) * cam.scale + w / 2
      return { top: y(box.y), bottom: y(box.y + box.height), left: x(box.x), right: x(box.x + box.width) }
    }
    const before = [await at(0), await at(1), await at(2)]
    player.setWords([h - 300, 0, 40])
    const [said, none, short] = [await at(0), await at(1), await at(2)]
    assert.ok(before[0].top < h - 300 && said.top >= h - 300 && said.bottom <= h && said.left >= 0 && said.right <= w, JSON.stringify([w, before[0], said]))
    // none, and words that stay in the room the stage always keeps at the top
    assert.deepEqual([none, short], [before[1], before[2]])
    player.setWords([])
    assert.deepEqual(await at(0), before[0])
    player.destroy()
  }
})

test('the player asks the camera for the same target the slides are taken from (one place, no copy)', () => {
  const live = app('imports/ui/components/presentations/livePresenter.mjs')
  assert.match(live, /import \{ bandsOver, besideStep, clearStep, litOnScreen, stepForScreen, stepTarget \} from '\.\/presentationCamera\.mjs'/)
  // a phone frames the step's phone box (stepForScreen, in presentationCamera.mjs too): still the one target
  // (played: a step laid out for a phone in 3D, while it is flat there, flatOnPhone)
  // (learn mode first takes a stop's closer phone framing, learnMode stopBox: onScreen; course train c11)
  // (framedStep: that step, with what the page's caption or bar would lie half over taken into its box: clearStep, there too)
  assert.match(live, /const step = stepForScreen\(onScreen\(played\(index\)\), size\(\), \{ boxes: learning \? null : notes\.boxes \}\)\n/)
  assert.match(live, /if \(learning \|\| timed \|\| shape \|\| deck\.pages \|\| !step\) return \{ step, aside: \[\] \}/, 'a course, a film, a video\'s shape in the editor and pages are framed as they were')
  assert.match(live, /const targetFor = \(index\) => stepTarget\(framedStep\(index\)\.step, \{ inset: insetAt\(index\), over: over\[index\], foot: under\[index\], calm \}\)/, 'foot: the words of the live stage, which a slide has no bar for')
  // (insetAt is the host's own inset, and more only under a step whose credit needs it: many rows, or the step's words at the foot)
  assert.match(live, /const insetAt = \(index\) => \{\n\s+const foot = under\[index\] \|\| 0\n\s+if \(learning \|\| timed \|\| shape \|\| \(deck\.scenes && isPhoneScreen\(size\(\)\)\) \|\| !deck\.steps\[index\]\?\.credits\?\.length\) return inset\n/)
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
    // Drawn from exactly the frame the player rests on: the same picture as that frame drawn alone. (Slide 2's would cut its neighbor, a, so it goes on until the three notes stand whole on it, as large as they were: whole-notes.test.mjs.)
    const page = slidePage({ box: n === 2 ? { x: 0, y: 0, width: 600, height: 400 } : steps[n - 1].box, camera: steps[n - 1].camera, deep: steps[n - 1].deep })
    const expected = slateSvg(picture, { frame: page.frame, width: 2667, height: 1500, roll: page.roll })
    assert.equal(drawn[n - 1], expected, `slide ${n} is the settled frame`)
  }
})

// ─── 3. The Export dialog ───────────────────────────────────────────────
// Restated (2026-12-04, export modal cleanup): six cards became two lists, Download (one row per kind of
// file, one Download button each, extras in the row's More menu, options behind Options) and Send to.

const { default: ExportCards, DECK_PDF_ITEM, NO_DECK, COPY_LINK_ITEM } = await import('../web/app/imports/ui/components/slate/ExportCards.jsx')
const noop = () => {}
const cardsHtml = (props = {}) => renderToStaticMarkup(React.createElement(ExportCards, {
  pngScale: 2, onPngScale: noop, layout: 'fit', onLayout: noop, paper: 'letter', onPaper: noop,
  onPng: noop, onPngLink: noop, onSvg: noop, onSvgLink: noop, onPdf: noop, onDeckPdf: noop, onPptx: noop, onDiagram: noop, onMermaid: noop,
  slides: 6, ...props,
})).replace(/<style[^>]*>[^<]*<\/style>/g, '')
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&apos;/g, '\'').replace(/\s+/g, ' ')
const buttonOf = (html, marker) => new RegExp(`<button[^>]*${marker}[^>]*>`).exec(html)?.[0] || ''

test('the dialog: a Download list, a named region with one plain line, one row per kind of file, each said plainly with one Download button', () => {
  const html = cardsHtml()
  const sections = [...html.matchAll(/<section([^>]*)>/g)].map((m) => m[1])
  assert.equal(sections.length, 1, 'Download only: Send to is the agent place\'s, drawn by enterprise code')
  const labelled = /aria-labelledby="([^"]+)"/.exec(sections[0])[1]
  assert.match(html, new RegExp(`<h3[^>]*id="${labelled}"[^>]*>Download</h3>`))
  assert.deepEqual([...html.matchAll(/data-export-row="([a-z]+)"/g)].map((m) => m[1]), ['png', 'svg', 'pdf', 'pptx', 'video', 'diagram'])
  assert.deepEqual([...html.matchAll(/<h4[^>]*>([^<]+)<\/h4>/g)].map((m) => m[1]), ['PNG', 'SVG', 'PDF', 'PowerPoint', 'Save as video (MP4)', 'Diagram tools'])
  const words = text(html)
  for (const said of ['A picture of the whole slate, at 2x.', 'Sharp at any size, for the web or to edit in a design tool.', 'The whole slate on one Letter page.', '6 slides with your speaker notes.', 'For draw.io, Excalidraw or Mermaid.'])
    assert.ok(words.includes(said), said)
  // each Download button names its file for a screen reader; one main button (PNG, the most common)
  for (const [marker, name] of [['data-export-png', 'PNG'], ['data-export-svg', 'SVG'], ['data-export-pdf=""', 'PDF'], ['data-export-pptx', 'PowerPoint']])
    assert.match(buttonOf(html, marker), new RegExp(`aria-label="Download ${name}"`), marker)
  assert.match(buttonOf(html, 'data-export-png'), /MuiButton-contained/)
  assert.doesNotMatch(buttonOf(html, 'data-export-svg'), /MuiButton-contained/)
  // Restated (2026-12-21): SVG (for the web, for design tools) and PowerPoint (editable notes, slides) open a menu of their two kinds
  for (const marker of ['data-export-svg', 'data-export-pptx']) assert.match(buttonOf(html, marker), /aria-haspopup="menu"[^>]*aria-expanded="false"/)
  // the diagram tools are one menu button, not three
  assert.match(buttonOf(html, 'data-export-diagram'), /aria-haspopup="menu"[^>]*aria-expanded="false"/)
  assert.doesNotMatch(html, /data-export-(drawio|excalidraw|mermaid)=""/, 'in the menu, not on the dialog')
  // side by side on a wide screen, one above the other on a phone; the dialog is md for Export only
  const source = app('imports/ui/components/slate/ExportCards.jsx')
  assert.match(source, /gridTemplateColumns: \{ xs: '1fr', md: 'repeat\(auto-fit, minmax\(320px, 1fr\)\)' \}/)
  assert.match(app('imports/ui/components/slate/SlateOutputDialog.jsx'), /maxWidth=\{wide \? 'md' : 'xs'\}/)
  // plain words: no "AI"; the options are not on the dialog until asked for
  assert.doesNotMatch(words, /\bAI\b/)
  assert.doesNotMatch(html, /data-export-options=""/)
  assert.doesNotMatch(words, /\b1x\b|Tiled, true size/)
})

test('the dialog: the presentation PDF is in the PDF row\'s More menu; PowerPoint has the presentation\'s slides with one, and always the editable notes', () => {
  const withDeck = cardsHtml({ slides: 6 })
  assert.match(buttonOf(withDeck, 'data-export-more="pdf"'), /aria-label="More PDF downloads"[^>]*aria-haspopup="menu"[^>]*aria-expanded="false"/)
  assert.deepEqual({ ...DECK_PDF_ITEM }, { primary: 'Presentation PDF', secondary: 'One page per slide of this slate\'s presentation' })
  assert.match(app('imports/ui/components/slate/ExportCards.jsx'), /more=\{hasDeck \? \[\{ key: 'deck', \.\.\.DECK_PDF_ITEM, run: onDeckPdf, attrs: \{ 'data-export-deck-pdf': '' \} \}\] : \[\]\}/)
  assert.doesNotMatch(buttonOf(withDeck, 'data-export-pptx'), /disabled/)

  const none = cardsHtml({ slides: 0 })
  assert.doesNotMatch(none, /data-export-more="pdf"/, 'no menu with nothing in it')
  // Restated (2026-12-21): without a presentation the one file is the editable notes, a plain Download at once; the
  // row says how to get slides too.
  assert.match(buttonOf(none, 'data-export-pptx'), /aria-label="Download PowerPoint"/)
  assert.doesNotMatch(buttonOf(none, 'data-export-pptx'), /disabled|aria-haspopup/)
  assert.ok(text(none).includes(`Every note a shape you can edit. ${NO_DECK}`), 'and says how to make slides, in one line')
  const looking = cardsHtml({ slides: null })
  assert.doesNotMatch(buttonOf(looking, 'data-export-pptx'), /disabled|aria-haspopup/)
  assert.ok(!text(looking).includes(NO_DECK), 'nothing is claimed while it is still looking')
  assert.ok(text(cardsHtml({ slides: 1 })).includes('1 slide with your speaker notes.'))
})

test('the dialog: hosted links are one Copy link in the PNG and SVG rows\' More menus, only where shared links are on; every button waits while a file is made', () => {
  const off = cardsHtml({ cloudLinks: false, slides: 0 })
  // Restated (2026-12-21): the SVG row's More menu always holds Copy for design tools; no other row has an empty one
  assert.deepEqual([...off.matchAll(/data-export-more="([a-z]+)"/g)].map((m) => m[1]), ['svg'], 'no More menus with nothing in them')
  assert.doesNotMatch(off, /Copy hosted link|Copy link/)
  const on = cardsHtml({ cloudLinks: true })
  assert.deepEqual([...on.matchAll(/aria-label="(More [A-Z]+ downloads)"[^>]*data-export-more="([a-z]+)"/g)].map((m) => [m[1], m[2]]),
    [['More PNG downloads', 'png'], ['More SVG downloads', 'svg'], ['More PDF downloads', 'pdf']])
  assert.deepEqual({ ...COPY_LINK_ITEM }, { primary: 'Copy link', secondary: 'Anyone with the link can open the slate, until you turn it off' })
  assert.match(app('imports/ui/components/slate/ExportCards.jsx'), /cloudLinks \? \[\{ key: 'link', \.\.\.COPY_LINK_ITEM, run, attrs: \{ 'data-export-cloud-link': kind \} \}\] : \[\]/)
  assert.doesNotMatch(on, /Copy hosted link/, 'no link buttons on the dialog itself')
  assert.doesNotMatch(app('imports/ui/components/slate/SlateExport.jsx'), /FileCopyIcon|IconButton/)
  const busy = cardsHtml({ busy: true, cloudLinks: true })
  const buttons = [...busy.matchAll(/<button([^>]*)>/g)].map((m) => m[1])
  assert.equal(buttons.length, 10, 'six Downloads, three More menus and Options')
  for (const attrs of buttons) assert.match(attrs, /disabled=""/, attrs)
  assert.match(busy, /aria-busy="true"/)
  assert.match(busy, /role="status" aria-live="polite"/)
})

test('the dialog: Send to is the agent place\'s list (its entries from the server), beside Download; the dialog stays free of gates', () => {
  const places = readFileSync(new URL('../enterprise/client/places/PlaceEntries.jsx', import.meta.url), 'utf8')
  assert.match(places, /<SaveToList place=\{place\} groups=\{groups\.groups\} connects=\{groups\.connects\} hidden=\{hidden\}/)
  const list = readFileSync(new URL('../enterprise/client/places/SaveToList.jsx', import.meta.url), 'utf8')
  assert.match(list, /<ExportCard title="Send to" description=\{SEND_TO_ABOUT\} data-export-card="save-to" data-place=\{place\}>/)
  // nothing to show and nothing hidden: no empty Send to (rows the person hid leave Show hidden, a real control)
  assert.match(places, /if \(!entries\.length && !hidden\) return card \|\| null/, 'nothing connected: no empty Send to')
  assert.match(list, /if \(!groups\.length && !connects\.length && !hidden\) return null/)
  const container = app('imports/ui/components/slate/SlateExport.jsx')
  assert.match(container, /saveTo=\{<EnterpriseSlot name="place\.export\.saveTo" variant="card" shareId=\{slate\?\.shareId\} draw=\{draw\} \/>\}/)
  assert.doesNotMatch(container + app('imports/ui/components/slate/ExportCards.jsx'), /\b(upgrade|Pro|plan|price)\b/)
  // React 19-safe: no defaultProps on these function components.
  for (const file of ['ExportCards.jsx', 'ExportCard.jsx', 'SlateExport.jsx', 'SlateOutputDialog.jsx']) assert.doesNotMatch(app(`imports/ui/components/slate/${file}`), /\.defaultProps\s*=/, file)
})

test('a design\'s pages are counted as pages for who listens, one alone is not, and a page hides the lines of what it hides', async () => {
  const played = async (steps, more) => {
    const doc = fakeDocument(), make = doc.createElement, made = [], line = { style: {}, getAttribute: (name) => ({ 'data-source-node-id': 'a', 'data-target-node-id': 'b' })[name] ?? null }
    doc.createElement = (tag) => { const el = make(tag); el.querySelectorAll = (what) => (what === '[data-source-node-id]' ? [line] : []); made.push(el); return el }
    const player = await mountLiveDeck({ host: { ownerDocument: doc, clientWidth: 1600, clientHeight: 900, appendChild() {} }, Slatebox: fakeEngine().Slatebox, slateJSON, deck: { ...deck, steps, ...more }, reduced: true })
    const at = async (i) => { await player.goTo(i, { instant: true }); return { said: made.map(({ textContent }) => textContent).find((text) => /^(Page|Step|The opening|On screen)/.test(text)) ?? '', line: line.style.opacity } }
    return { at, end: () => player.destroy() }
  }
  const steps = [deck.steps[2], { ...deck.steps[2], hide: ['b'] }, deck.steps[2]]
  const pages = await played(steps, { pages: true })
  assert.match((await pages.at(0)).said, /^Page 1 of 3\. On screen: /)
  const second = await pages.at(1)
  assert.match(second.said, /^Page 2 of 3\. /)
  assert.equal(second.line, '0', 'the line to a note this page hides')
  assert.equal((await pages.at(2)).line, '1')
  pages.end()
  const one = await played(steps.slice(0, 1), { pages: true })
  assert.match((await one.at(0)).said, /^On screen: /)
  one.end()
  const talk = await played(steps, {})
  assert.match((await talk.at(0)).said, /^The opening\. /)
  assert.match((await talk.at(1)).said, /^Step 1 of 2\. /)
  talk.end()
})
