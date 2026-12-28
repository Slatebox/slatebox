// What Export says once the PNG is saved, from the real dialog (SlateExport.jsx), clicked under jsdom: that it has fewer
// pixels so it can be emailed, that a photo is missing, and that a board still hides a note. Each needs its own words, and
// none may take another's place.
// Run: node --import ./scripts/one-engine.mjs --test scripts/export-says.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.__paySheetTest = { settings: { public: { env: 'selfhost' } }, userId: () => 'u1', user: () => ({ _id: 'u1' }), subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
after(() => setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref())

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { flushSync } = await import('app:react-dom')
const { createStore, Provider } = await import('app:jotai')
const { default: SlateExport } = await import('../web/app/imports/ui/components/slate/SlateExport.jsx')
const { EXPORT_OPTIONS_KEY } = await import('../web/app/imports/ui/components/slate/exportOptions.mjs')
const { currentSlate, globalMessage } = await import('../web/app/imports/ui/jotai/atoms.js')
const { hideInFiles } = await import('../web/app/imports/ui/common/hiddenNotes.mjs')

/** The PNG row's Download, clicked: what is asked of the canvas, the file's name, and what the person is told. */
async function savePng(t, { size = 2, hidden = [], said }) {
  localStorage.setItem(EXPORT_OPTIONS_KEY, JSON.stringify({ pngScale: size }))
  const engine = { nodes: { allNodes: [], one: (id) => ({ id, options: {} }) }, options: {}, svg: () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"/>', exportJSON: () => '{"options":{},"nodes":[]}' }
  t.after(hideInFiles(engine, 'board', () => hidden))
  const store = createStore(), asked = [], files = []
  store.set(currentSlate, { shareId: 's1', options: { name: 'Bees' } })
  t.mock.method(dom.window.HTMLAnchorElement.prototype, 'click', function () { files.push(this.download) })
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  t.after(() => { root.unmount(); host.remove() })
  const onExport = (kind, { wait, ...opts }, done) => {
    // every PNG can be waited for, or stopped
    assert.ok(wait.signal instanceof AbortSignal && !wait.signal.aborted && typeof wait.onWait === 'function')
    asked.push([kind, opts])
    done(`data:image/png;base64,${'A'.repeat(40)}`, said)
  }
  flushSync(() => root.render(React.createElement(Provider, { store }, React.createElement(SlateExport, { onExport, slate: { v2: engine } }))))
  await new Promise((done) => { setTimeout(done, 40) })
  flushSync(() => host.querySelector('[data-export-png]').click())
  await new Promise((done) => { setTimeout(done, 20) })
  const { visible, text, line2 } = store.get(globalMessage)
  return { asked, files, told: visible ? [text, line2] : null }
}
const smaller = { width: 4100, height: 3350, bytes: 14_200_000, full: 38_400_000 }
const FEWER = /^At this size the PNG is 38 MB, too large to email\. Saved it at 4,100 × 3,350 pixels \(14 MB\)\./
const HIDDEN = /1 note stays hidden until its board is answered/, PHOTO = /photo|picture/i

test('a PNG with fewer pixels that leaves out a hidden note and a photo says all three', async (t) => {
  const { asked, files, told } = await savePng(t, { hidden: ['answer'], said: { missing: 1, smaller } })
  assert.deepEqual(asked, [['png', { scale: 2, maxBytes: 15e6 }]])
  assert.equal(files.length, 1)
  assert.match(told[0], FEWER)
  assert.match(told[1], HIDDEN)
  assert.match(told[1], PHOTO)
})

test('each by itself: the hidden note at full size, the size with nothing hidden, and nothing to say', async (t) => {
  const note = await savePng(t, { size: 4, hidden: ['answer'], said: { missing: 0 } })
  assert.deepEqual(note.asked, [['png', { scale: 4 }]], '4x asks for every pixel')
  assert.equal(note.told[0], 'Saved the PNG.')
  assert.match(note.told[1], HIDDEN)
  const size = await savePng(t, { said: { missing: 0, smaller } })
  assert.match(size.told[0], FEWER)
  assert.equal(size.told[1], '')
  assert.equal((await savePng(t, { said: { missing: 0 } })).told, null)
})
