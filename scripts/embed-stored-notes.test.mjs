// An embed is laid for its stored notes before they are drawn, and again for the notes the engine drew. A stored note may
// name no size of its own or of its words (one an agent or an import made): the engine gives it one. Read otherwise before
// than after, the slate was seen small and then jumped (embed-frame.spec.mjs, 2026-12-28). Run on the engine's own canvas (jsdom).
//   node --import ./scripts/one-engine.mjs --test scripts/embed-stored-notes.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true, url: 'http://localhost/' })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame',
  'cancelAnimationFrame', 'MutationObserver', 'DOMParser', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent']) {
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true })
}
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
dom.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 })
dom.window.SVGElement.prototype.getComputedTextLength = () => 50
dom.window.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })
// (after the window: the engine's drawing library takes the document it finds when it loads)
const { Slatebox } = await import('slateboxjs')
const { placeEmbed, sheetFor } = await import('../web/app/imports/api/client/embed-sheet.mjs')
const { loadSlateInSlices } = await import('../web/app/imports/api/client/slate-load-slices.mjs')

/** The sheet laid before the notes are drawn, and the one for the notes as they are drawn. */
async function laid(nodes, w, h) {
  const container = document.body.appendChild(document.createElement('div'))
  container.id = `canvas${Math.random().toString(36).slice(2)}`
  Object.defineProperties(container, { clientWidth: { value: w }, clientHeight: { value: h } })
  container.getBoundingClientRect = () => ({ left: 0, top: 0, right: w, bottom: h, width: w, height: h })
  const slate = await new Slatebox.slate({ container: container.id, id: 's', viewPort: { allowDrag: true } }, {}).init()
  try {
    const stored = { options: { id: 's', name: 'Plan', containerStyle: { backgroundColor: '#ffffff' } }, nodes }, view = () => { const { x, y, width, height } = slate.v2.canvas.viewbox(); return [x, y, width, height].map(Math.round) }
    placeEmbed(slate.v2, stored)
    const before = view()
    await loadSlateInSlices(slate, stored, { pause: async () => {}, budget: 0 })
    const drawn = view(), sheet = sheetFor(slate.v2)
    return { before, drawn, after: [sheet.x, sheet.y, sheet.w / sheet.zoom, sheet.h / sheet.zoom].map(Math.round) }
  } finally { slate.destroy?.(); container.remove() }
}
const notes = (count, across, options) => Array.from({ length: count }, (_, i) => ({ options: { id: `n${i}`, text: `Note ${i + 1}`, xPos: 9000 + (i % across) * 260, yPos: 9000 + Math.floor(i / across) * 150, ...options }, relationships: { associations: [] } }))

for (const [what, options] of [['a size of its words', { width: 220, height: 110, fontSize: 20 }], ['no size of its words', { width: 220, height: 110 }], ['no size at all', {}]]) {
  for (const [w, h] of [[1280, 900], [640, 360], [390, 600]]) test(`stored notes with ${what}, ${w} by ${h}: laid once`, async () => {
    for (const [count, across] of [[24, 6], [40, 1], [1, 1]]) {
      const { before, drawn, after } = await laid(notes(count, across, options), w, h)
      assert.deepEqual(drawn, before, `${count} notes: drawing them moves nothing`)
      assert.deepEqual(after, before, `${count} notes: what is drawn wants the same place`)
    }
  })
}
