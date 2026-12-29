// The Export dialog (slate/SlateExport.jsx), rendered and clicked: a PNG holds exactly the picture its row says (the
// selected notes, the background, the size), read back from the bytes that are saved; and what the last file changed
// never stays under another file. The slate's drawing is a stand-in that paints what it was asked for, so the pixels say
// which notes and background it was given.
// Run: node --test scripts/export-dialog-files.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { none } from './dom-assert.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const sharp = appRequire('sharp')
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://app.slatebox.test/canvas/shareX', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'DOMParser', 'XMLSerializer']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
const saved = []
win.HTMLAnchorElement.prototype.click = function click() { saved.push({ name: this.download, href: this.href }) } // a download: jsdom opens nothing
URL.createObjectURL = () => 'blob:x'
URL.revokeObjectURL = () => {}

const calls = []
let answers = {}
globalThis.__paySheetTest = {
  settings: { public: { env: 'cloud' } }, userId: () => 'ada', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, ...args) => {
    calls.push({ name, args })
    const answer = answers[name]
    if (answer === undefined) throw Object.assign(new Error(`no answer for ${name}`), { reason: `no answer for ${name}` })
    return typeof answer === 'function' ? answer(...args) : structuredClone(answer)
  },
}
const { default: React, act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { getDefaultStore } = await import('app:jotai')
const { currentSlate, globalMessage } = await import('../web/app/imports/ui/jotai/atoms.js')
const { default: SlateExport } = await import('../web/app/imports/ui/components/slate/SlateExport.jsx')
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const settle = async () => { for (let i = 0; i < 12; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)) }) }
const click = async (el) => {
  assert.ok(el, 'something to click')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  await settle()
}

// A slate of three 40 x 40 notes side by side, red, green and blue, on yellow.
const NOTES = { a: [255, 0, 0], b: [0, 160, 0], c: [0, 0, 255] }
const YELLOW = [250, 220, 0]
function slateOf(selected, notes = Object.keys(NOTES)) {
  const all = notes.map((id) => ({ id, options: { id } }))
  return {
    options: { name: 'x', containerStyle: {} }, getSelectedNodes: () => all.filter((n) => selected.includes(n.id)),
    svg: ({ nodes } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${40 * (nodes || all).length} 40"></svg>`,
    exportJSON: () => JSON.stringify({ options: { name: 'x' }, nodes: all }), nodes: { allNodes: all, one: (id) => all.find((n) => n.id === id) },
    all,
  }
}
/** The drawing Canvas.jsx answers an export with (slatePng's options), painted for real. */
const drawing = (slate) => async (type, opts, cb) => {
  if (type === 'svg') return cb({ svg: slate.svg(opts) })
  const ids = opts.nodes ?? slate.all.map((n) => n.id)
  const side = 40 * (opts.scale || 2)
  const fill = ([r, g, b], alpha = 1) => ({ r, g, b, alpha })
  const base = sharp({ create: { width: side * ids.length, height: side + 10, channels: 4, background: opts.noBackground && opts.alpha ? fill([0, 0, 0], 0) : fill(YELLOW) } })
  const tiles = await Promise.all(ids.map(async (id, i) => ({ input: await sharp({ create: { width: side, height: side, channels: 4, background: fill(NOTES[id]) } }).png().toBuffer(), left: i * side, top: 0 })))
  const b64 = (await base.composite(tiles).png().toBuffer()).toString('base64')
  return cb(opts.base64 ? b64 : `data:image/png;base64,${b64}`)
}
/** What a saved PNG shows, read from its bytes: its size, the notes on it, and the color under them. */
async function read(href) {
  const base64 = /^data:image\/png;base64,(.+)$/.exec(href)[1]
  const { data, info } = await sharp(Buffer.from(base64, 'base64')).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const at = (x, y) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)]
  const seen = Object.entries(NOTES).filter(([, [r, g, b]]) => { for (let x = 2; x < info.width; x += 5) if (`${at(x, 5)}` === `${[r, g, b, 255]}`) return true; return false }).map(([id]) => id)
  return { width: info.width, notes: seen, under: at(2, info.height - 2) }
}

async function dialog(slate, { selected = false, clear = false, size = null } = {}) {
  globalThis.localStorage?.clear?.()
  getDefaultStore().set(currentSlate, { shareId: 'shareX', options: { id: 'sid', name: 'x' } })
  calls.length = 0
  saved.length = 0
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(SlateExport, { slate, onExport: drawing(slate) })) })
  await settle()
  const q = (sel) => host.querySelector(sel)
  await click(q('[data-export-options-toggle]'))
  if (selected) await click(q('[data-export-selected]'))
  if (clear) await click(q('[data-export-clear]'))
  if (size) await click(q(`button[value="${size}"]`))
  return {
    q, about: (id = 'png') => q(`[data-export-about="${id}"]`).textContent,
    png: () => click(q('[data-export-png]')),
    said: () => { const m = getDefaultStore().get(globalMessage); return [m.text, m.line2].filter(Boolean).join(' ') },
    done: async () => { await act(async () => root.unmount()); host.remove() },
  }
}
const NO_DECK = { 'presentations.forSlate': null }

test('Download on the PNG row saves the picture the row says: the selected notes, the background, the size', async () => {
  answers = NO_DECK
  const want = [
    [{}, 'A picture of the whole slate, at 2x.', { width: 240, notes: ['a', 'b', 'c'], under: [...YELLOW, 255] }],
    [{ selected: true }, 'A picture of the selected note, at 2x.', { width: 80, notes: ['b'], under: [...YELLOW, 255] }],
    [{ clear: true }, 'A picture of the whole slate, at 2x, on a clear background.', { width: 240, notes: ['a', 'b', 'c'], under: [0, 0, 0, 0] }],
    [{ selected: true, clear: true, size: 4 }, 'A picture of the selected note, at 4x, on a clear background.', { width: 160, notes: ['b'], under: [0, 0, 0, 0] }],
    [{ size: 1 }, 'A picture of the whole slate, at 1x.', { width: 120, notes: ['a', 'b', 'c'], under: [...YELLOW, 255] }],
  ]
  for (const [options, about, picture] of want) {
    const d = await dialog(slateOf(['b']), options)
    assert.equal(d.about(), about)
    await d.png()
    assert.equal(saved.length, 1, about)
    assert.deepEqual(await read(saved[0].href), picture, about)
    await d.done()
  }
})

test('the selected notes were deleted after the dialog opened: nothing is saved, never the whole slate instead', async () => {
  answers = NO_DECK
  const slate = slateOf(['b'])
  const d = await dialog(slate, { selected: true })
  slate.all.splice(1, 1)
  await d.png()
  assert.equal(saved.length, 0)
  assert.match(d.said(), /The notes you selected are no longer on the slate/)
  await d.done()
})

test('the SVG row says it holds the whole slate when the PNG options are on, and does', async () => {
  answers = NO_DECK
  const asked = []
  const slate = slateOf(['b']), svg = slate.svg
  slate.svg = (opts) => { asked.push(opts); return svg(opts) }
  const d = await dialog(slate, { selected: true })
  assert.match(d.about('svg'), /^The whole slate\./)
  await click(d.q('[data-export-svg]'))
  await click(document.querySelector('[data-export-svg-web]'))
  assert.deepEqual(asked.map((opts) => opts?.nodes), [undefined])
  assert.equal(saved.length, 1)
  await d.done()
  const plain = await dialog(slateOf(['b']))
  assert.doesNotMatch(plain.about('svg'), /whole slate/)
  await plain.done()
})

test('what a file changed is cleared as soon as another file is made', async () => {
  answers = { ...NO_DECK, 'slates.editablePowerPoint': { url: 'https://app.slatebox.test/f', fileName: 'x.pptx', warnings: ['Paper grain is left out.'] } }
  const others = {
    'the PNG': (d) => d.png(),
    'the web SVG': async (d) => { await click(d.q('[data-export-svg]')); await click(document.querySelector('[data-export-svg-web]')) },
    'the PDF': (d) => click(d.q('[data-export-pdf]')),
    'a draw.io file': async (d) => { await click(d.q('[data-export-diagram]')); await click(document.querySelector('[data-export-drawio]')) },
  }
  for (const [name, make] of Object.entries(others)) {
    const d = await dialog(slateOf([]))
    await click(d.q('[data-export-pptx]'))
    assert.match(d.q('[data-export-made]')?.textContent ?? '', /Saved the PowerPoint file.*Paper grain is left out/)
    await make(d)
    none(d.q('[data-export-made]'), name)
    await d.done()
  }
})
