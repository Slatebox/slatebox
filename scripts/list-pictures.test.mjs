// A slate's picture in a list (SnapSlate.jsx) is the stored slate, drawn once: it opens no live room, asks the server for
// nothing, and its drawing is closed when the card goes, so turning pages leaves no drawing behind (2026-12-23). The real
// component under jsdom, on a stand-in engine that counts its drawings.
// Run: node --import ./scripts/one-engine.mjs --test scripts/list-pictures.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
const STUBS = {
  engine: `export const Slatebox = { slate: function (options, events) { return globalThis.__pictures.open(options, events) } }`,
  boards: `export const drawSlateBoards = (...a) => globalThis.__pictures.boards(...a)`,
  team: `export default async () => null`,
  theme: `export default () => {}`,
  still: `export const stillPicture = () => () => {}`,
  cull: `export const cullView = () => {}`,
}
const NAMED = [[/^slateboxjs$/, 'engine'], [/\/workshop\/boardRender$/, 'boards'], [/\/teamSlateStyle$/, 'team'], [/\/useCanvasTheme$/, 'theme'], [/\/stillPicture\.mjs$/, 'still'], [/\/viewCull\.mjs$/, 'cull']]
registerHooks({
  load: (url, context, next) => (url.startsWith('picture-stub:') ? { format: 'module', source: STUBS[url.slice(13)], shortCircuit: true } : next(url, context)),
  resolve(specifier, context, next) {
    const stub = context.parentURL?.includes('/SnapSlate.jsx') && NAMED.find(([name]) => name.test(specifier))
    return stub ? { url: `picture-stub:${stub[1]}`, shortCircuit: true } : next(specifier, context)
  },
})
const { JSDOM } = await import(pathToFileURL(createRequire(`${app}/package.json`).resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? win : win[k], configurable: true, writable: true })
}
const asked = []
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'me', user: () => ({ _id: 'me' }), subscribe: (...a) => { asked.push(a); return { ready: () => true, stop() {} } }, watch: () => () => {}, call: async (...a) => { asked.push(a) } }
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: SnapSlate } = await import('../web/app/imports/ui/components/SnapSlate.jsx')
const { default: ListPicture } = await import('../web/app/imports/ui/components/ListPicture.jsx')
const { LIST_AGAIN_MS, askOnReturn, lastPageLeft } = await import('../web/app/imports/ui/common/listAgain.mjs')
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const later = (ms) => act(() => new Promise((go) => setTimeout(go, ms)))
/** A stand-in engine: every drawing it made, whether it is open, and what it was asked for. */
function pictures({ start = 0, boards = async () => [] } = {}) {
  const made = []
  globalThis.__pictures = {
    boards,
    open(options, events) {
      const one = { options, events, open: true, late: 0, loaded: null }
      const used = () => { if (!one.open) one.late += 1 }
      const facade = { controller: { scaleToFitAndCenter(done) { used(); done?.() } }, loadJSON(json) { used(); one.loaded = JSON.parse(json) }, destroy() { one.open = false } }
      made.push(one)
      return { init: async () => { if (start) await new Promise((go) => setTimeout(go, start)); return facade } }
    },
  }
  return { made, open: () => made.filter((one) => one.open).length }
}
const slate = (n, extra = {}) => ({ shareId: `s${n}`, lastSaved: 1, options: { id: `id${n}`, name: `Slate ${n}`, containerStyle: { backgroundColor: '#fff' } }, nodes: [{ options: { id: `n${n}`, text: `Note ${n}` } }], ...extra })
function list() {
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const show = (slates) => act(async () => { root.render(slates.map((s, index) => React.createElement(SnapSlate, { key: s.shareId, slate: s, index }))) })
  return { show, gone: () => act(async () => root.unmount()) }
}
const all = Array.from({ length: 30 }, (_, n) => slate(n))

test('twelve cards: each slate is drawn once from what is stored, with no live room and nothing asked of the server', async () => {
  const drawn = pictures()
  const page = list()
  await page.show(all.slice(0, 12))
  await later(120)
  assert.equal(drawn.made.length, 12)
  assert.deepEqual(drawn.made.map((one) => one.loaded?.nodes[0].options.text), all.slice(0, 12).map((s) => s.nodes[0].options.text))
  for (const one of drawn.made) {
    assert.equal(one.options.allowCollaboration, false)
    assert.equal(one.events.onInitCollaboration, undefined)
  }
  assert.deepEqual(asked, [])
  await page.gone()
})

test('through the pages of thirty slates and back: as many drawings as cards on the page, none after leaving', async () => {
  const drawn = pictures()
  const page = list()
  for (const from of [0, 12, 24, 12, 0]) {
    const shown = all.slice(from, from + 12)
    await page.show(shown)
    await later(60)
    assert.equal(drawn.open(), shown.length)
  }
  await page.gone()
  assert.equal(drawn.open(), 0)
  await later(320)
  assert.equal(drawn.made.reduce((n, one) => n + one.late, 0), 0, 'nothing touches a closed drawing')
})

test('a card that goes while its canvas is being made leaves no drawing', async () => {
  const drawn = pictures({ start: 40 })
  const page = list()
  await page.show(all.slice(0, 3))
  await later(5)
  await page.gone()
  await later(100)
  assert.equal(drawn.made.length, 3)
  assert.equal(drawn.open(), 0)
})

test('the boards a card draws go with it, those that arrive after it has gone too', async () => {
  let closed = 0
  const board = () => ({ destroy() { closed += 1 } })
  const withBoard = [slate(1, { creative: { model: { kind: 'workshop' } } })]
  for (const slow of [0, 80]) {
    closed = 0
    const drawn = pictures({ boards: async () => { if (slow) await new Promise((go) => setTimeout(go, slow)); return [board(), board()] } })
    const page = list()
    await page.show(withBoard)
    await later(50)
    await page.gone()
    await later(120)
    assert.equal(closed, 2, slow ? 'arriving late' : 'already drawn')
    assert.equal(drawn.open(), 0)
    assert.equal(drawn.made[0].late, 0)
  }
})

test('a board that cannot be drawn: the card shows its slate all the same, and says nothing once it has gone', async () => {
  const withBoard = [slate(1, { creative: { model: { kind: 'workshop' } } })]
  const said = [], unheard = [], warn = console.warn, hear = (err) => unheard.push(err.message)
  console.warn = (...words) => said.push(words[0])
  process.on('unhandledRejection', hear)
  try {
    for (const slow of [0, 80]) {
      said.length = 0
      const drawn = pictures({ boards: async () => { if (slow) await new Promise((go) => setTimeout(go, slow)); throw new Error('no board') } })
      const page = list()
      await page.show(withBoard)
      await later(50)
      if (!slow) assert.equal(getComputedStyle(document.body.lastElementChild.firstElementChild).visibility, 'visible')
      await page.gone()
      await later(120)
      assert.equal(said.length, slow ? 0 : 1)
      assert.equal(drawn.open(), 0)
      assert.equal(drawn.made[0].late, 0)
    }
    assert.deepEqual(unheard, [])
  } finally {
    console.warn = warn
    process.off('unhandledRejection', hear)
  }
})

test('the list came again: only a slate saved since is drawn again, once its card is in view', async () => {
  const watched = new Map()
  globalThis.IntersectionObserver = class {
    constructor(tell) { this.tell = tell }
    observe(el) { watched.set(el, this) }
    disconnect() { for (const [el, one] of watched) if (one === this) watched.delete(el) }
  }
  try {
    const drawn = pictures()
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    const show = (slates) => act(async () => { root.render(slates.map((slate, index) => React.createElement(ListPicture, { key: slate.shareId, slate, index }))) })
    const texts = () => drawn.made.filter((one) => one.open).map((one) => one.loaded.nodes[0].options.text).sort()
    await show([slate(1), slate(2), slate(3)])
    await later(80)
    assert.equal(drawn.made.length, 3)
    assert.equal(watched.size, 0, 'nothing is watched while nothing has changed')
    // the same three again, new objects, one of them saved since
    const changed = (n, at) => slate(n, { lastSaved: at, nodes: [{ options: { id: `n${n}`, text: `Changed ${at}` } }] })
    await show([slate(1), changed(2, 2), slate(3)])
    await later(80)
    assert.equal(drawn.made.length, 3, 'out of view it keeps the drawing it has')
    const [[card, watch]] = [...watched]
    await act(async () => watch.tell([{ target: card, isIntersecting: false }]))
    assert.equal(drawn.made.length, 3)
    // saved once more before anyone looked: the newest is drawn, once
    await show([slate(1), changed(2, 3), slate(3)])
    const [[now, last]] = [...watched]
    await act(async () => last.tell([{ target: now, isIntersecting: true }]))
    await later(80)
    assert.equal(drawn.made.length, 4)
    assert.deepEqual(texts(), ['Changed 3', 'Note 1', 'Note 3'])
    assert.equal(watched.size, 0)
    await act(async () => root.unmount())
    assert.equal(drawn.open(), 0)
  } finally { delete globalThis.IntersectionObserver }
})

test('a slate with nothing on it yet shows its name on plain paper, and is drawn once it has a note', async () => {
  const drawn = pictures()
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  const show = (slates) => act(async () => { root.render(slates.map((slate, index) => React.createElement(ListPicture, { key: slate.shareId, slate, index }))) })
  const talked = slate(1, { nodes: [] })
  await show([talked, slate(2, { nodes: [], creative: { model: { kind: 'workshop' } } }), slate(3, { nodes: [], options: { id: 'id3', name: 'Untitled slate' } })])
  await later(80)
  assert.deepEqual([...document.querySelectorAll('[data-blank-slate]')].map((one) => one.textContent), ['Slate 1'], 'not a board’s, not one nobody named')
  assert.equal(drawn.made.length, 2)
  await show([slate(1, { lastSaved: 2 })])
  await later(80)
  assert.ok(!document.querySelector('[data-blank-slate]'))
  assert.equal(drawn.made.length, 3)
  await act(async () => root.unmount())
})

test('back at the tab the list is asked again: at most every 30 seconds, and never while the page is hidden', () => {
  const heard = new Set(), timers = new Map()
  let now = 1000, asked = 1000, asks = 0, turn = 0
  const doc = { visibilityState: 'visible', addEventListener: (name, run) => { assert.equal(name, 'visibilitychange'); heard.add(run) }, removeEventListener: (_name, run) => heard.delete(run) }
  const stop = askOnReturn({
    doc, now: () => now, lastAsked: () => asked, ask: () => { asks += 1; asked = now },
    wait: (run, ms) => { timers.set(++turn, { run, at: now + ms }); return turn }, drop: (id) => timers.delete(id),
  })
  const look = (state) => { doc.visibilityState = state; for (const run of [...heard]) run() }
  const pass = (ms) => { now += ms; for (const [id, one] of [...timers]) if (one.at <= now) { timers.delete(id); one.run() } }
  assert.equal(LIST_AGAIN_MS, 30_000)
  look('hidden'); pass(60_000)
  assert.equal(asks, 0, 'hidden: nothing')
  look('visible')
  assert.equal(asks, 1, 'back after a minute: at once')
  look('hidden'); pass(5_000); look('visible'); look('hidden'); look('visible')
  assert.equal(asks, 1, 'back after five seconds: not yet')
  pass(24_999); assert.equal(asks, 1)
  pass(1); assert.equal(asks, 2, 'once, when the 30 seconds are up')
  pass(120_000); assert.equal(asks, 2, 'a page that stays in view is not asked again')
  look('hidden'); pass(1_000); look('visible')
  assert.equal(asks, 3, 'back after two minutes: at once')
  look('hidden'); pass(1_000); look('visible'); look('hidden'); pass(60_000)
  assert.equal(asks, 3, 'gone again before the 30 seconds were up')
  look('visible'); assert.equal(asks, 4)
  look('hidden'); pass(1_000); look('visible'); stop(); pass(60_000)
  assert.equal(asks, 4, 'the list is gone: nothing left behind')
  assert.equal(heard.size + timers.size, 0)
})

test('the last page is gone: the last one there is, and nowhere else when the answer can stand', () => {
  const at = (page, shown, total, perPage = 12) => lastPageLeft({ page, shown, total, perPage })
  assert.equal(at(2, 0, 12), 1)
  assert.equal(at(4, 0, 13), 2)
  assert.equal(at(2, 1, 13), null, 'a page with a slate on it')
  assert.equal(at(3, 0, 0), null, 'no slates at all: the list says so')
  assert.equal(at(1, 0, 5), null, 'nothing before the first page')
  assert.equal(at(2, 0, 24), null, 'the count says the page is there: asked no more')
})
