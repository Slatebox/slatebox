// The canvas's corner dock as the slate's chrome mounts (canvas boot TBT, 2026-12-17). Its layout effect measured
// where it sits (getBoundingClientRect, getComputedStyle) in the commit that mounts the canvas's chrome: that forced the
// page's whole layout, the slate's drawing too, inside the commit's task (a phone's main thread, 4x CPU: about 12 ms of
// a 0.11 s task). It measures in the next frame now, before that frame paints. In jsdom, with the real component:
//   1. mounting it reads no layout in the commit;
//   2. by the next frame it has placed itself (the reserve it covers, the room it leaves on the right), as before;
//   3. taken down before that frame, it never measures;
//   4. it writes nothing on <html>: a custom property there restyles every element of the slate (14 s on a 2,500-note
//      slate). The reserve goes to those that rest above the dock (cornerReserve), the room on the dock itself.
// Its own file: MUI picks its layout effects when it first loads, so it loads after the page exists.
// Run: node --test scripts/canvas-boot-dock.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
// (Event too: the dock tells the page it moved with the page's own Event)
const own = ['window', 'document', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'Event']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
}
const { React } = await import('./jsx-render.mjs')
const { default: CanvasCornerDock } = await import('../web/app/imports/ui/components/CanvasCornerDock.jsx')
const { cornerReserve } = await import('../web/app/imports/api/common/corner-dock.mjs')
const { createRoot } = appRequire('react-dom/client')
const { flushSync } = appRequire('react-dom')

const doc = dom.window.document
const frame = () => new Promise((resolve) => dom.window.requestAnimationFrame(() => resolve()))

/** Counts the layout reads made until `run`'s promise settles. */
async function layoutReads(run) {
  const proto = dom.window.Element.prototype
  const rect = proto.getBoundingClientRect
  const style = dom.window.getComputedStyle
  let reads = 0
  proto.getBoundingClientRect = function (...args) { reads += 1; return rect.apply(this, args) }
  dom.window.getComputedStyle = (...args) => { reads += 1; return style.apply(dom.window, args) }
  globalThis.getComputedStyle = dom.window.getComputedStyle
  try {
    await run()
  } finally {
    proto.getBoundingClientRect = rect
    dom.window.getComputedStyle = style
    globalThis.getComputedStyle = style
  }
  return reads
}

test('the dock reads no layout in the commit that mounts it, and has placed itself by the next frame', async () => {
  const root = createRoot(doc.getElementById('host'))
  const reads = await layoutReads(async () => flushSync(() => root.render(React.createElement(CanvasCornerDock))))
  assert.ok(doc.querySelector('[data-corner-dock]'), 'the dock is on the page')
  assert.equal(reads, 0, 'no layout read in the commit')
  assert.equal(cornerReserve(), null, 'not placed yet')
  await frame()
  await frame()
  assert.match(cornerReserve(), /^\d+px$/, 'placed by the next frame')
  assert.match(doc.querySelector('[data-corner-dock]').style.getPropertyValue('--sb-dock-right-room'), /^\d+px$/)
  assert.equal(doc.documentElement.getAttribute('style'), null, 'nothing written on <html>')
  flushSync(() => root.unmount())
  assert.equal(cornerReserve(), null, 'taken down: its room goes')
})

test('a dock taken down before its frame never measures', async () => {
  const root = createRoot(doc.getElementById('host'))
  flushSync(() => root.render(React.createElement(CanvasCornerDock)))
  flushSync(() => root.unmount())
  const reads = await layoutReads(async () => { await frame(); await frame() })
  assert.equal(reads, 0)
  assert.equal(cornerReserve(), null)
})
