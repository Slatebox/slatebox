// The bar of what is selected on a phone comes once and stays, whatever stands at the foot of the screen. A card that waits for the bar
// may give its place back to the canvas; the canvas grows, the engine says the view moves, and a bar has no place while it does. A bar that
// let the card come back then was taken down and made again 3 to 4 times a second, and nobody could press it (2026-12-27: the cookie
// notice, on every design somebody opened on a phone for the first time). Counted here over time, for each thing that can be selected and
// each card that can stand at the foot, and at every width for what holds the foot of the screen itself (a crop, Swap): on a computer the
// crop's bar turned the same wheel. The app's own JSX, React and MUI under jsdom; the canvas and the engine's words are modeled.
// Run: node --import ./scripts/one-engine.mjs --test scripts/phone-bar-stays-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { absent, same } from './dom-assert.mjs'

const js = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true })
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('.css')) return js('')
    if (/\/(executeSlateOperations|uploadHeaders)$/.test(specifier)) return js('export default () => {}')
    return next(specifier, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'DOMParser', 'XMLSerializer', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'Event', 'CustomEvent', 'MutationObserver', 'localStorage', 'sessionStorage', 'File', 'Blob']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
globalThis.CSS = win.CSS = { escape: (text) => String(text) }
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
// (React draws by its own clock here: inside act() everything waits for the end of it, and a wheel that turns looks still)
globalThis.IS_REACT_ACT_ENVIRONMENT = false
const watched = new Set() // [what is told, the element]
globalThis.ResizeObserver = win.ResizeObserver = class { constructor(told) { this.told = told } observe(el) { watched.add([this.told, el]) } unobserve() {} disconnect() { for (const one of watched) if (one[0] === this.told) watched.delete(one) } }
const resized = (el) => { for (const [told, one] of [...watched]) if (one === el) told([]) }
const settings = { public: { design: { on: true, drawings: true } } }
globalThis.__paySheetTest = { settings, userId: () => 'u1', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
globalThis.Meteor = { settings }

const { default: React } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
await import('../web/app/imports/ui/studioParts.js')
const { BOTTOM_POPUPS, mayShow } = await import('../web/app/imports/api/common/bottom-popups.mjs')
const { useBottomTurn } = await import('../web/app/imports/api/client/bottom-popups.mjs')
const { default: StyleBar } = await import('../web/app/imports/ui/components/stylebar/StyleBar.jsx')
const { default: CookieNotice } = await import('../web/app/imports/ui/components/CookieNotice.jsx')
const { default: UndoRedoControls } = await import('../web/app/imports/ui/components/UndoRedoControls.jsx')
const { default: CanvasCornerDock, CornerDockItem } = await import('../web/app/imports/ui/components/CanvasCornerDock.jsx')
const { applyPlanToJSON } = await import('slateboxjs/operations')
const { sizeOf } = await import('../web/app/imports/api/common/design/sizes.mjs')
const { newPageOps } = await import('../web/app/imports/api/common/design/new-page.mjs')

const h = React.createElement
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const press = (el) => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
const shown = (el) => Boolean(el) && win.getComputedStyle(el).display !== 'none' && win.getComputedStyle(el).visibility !== 'hidden'
const PEAR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="9" height="9" fill="#246b45"/></svg>'
const { id: PAGE, operations } = newPageOps(sizeOf('post'), { x: 0, y: 0 })
const made = applyPlanToJSON({ options: { name: 'Test' }, nodes: [] }, { message: 'A page', operations }, { requireMatches: true }).slate
const on = (id, more) => ({ options: { id, pageId: PAGE, text: '', xPos: 40, yPos: 400, width: 200, height: 150, opacity: 1, ...more } })
const NODES = [...made.nodes, on('photo', { image: '/files/pear.jpg' }), on('drawing', { svgContent: PEAR, artwork: { title: 'A pear' } }), on('words', { text: 'Back in July', fontSize: 40 }), on('large', { pageId: undefined, xPos: -200, yPos: -400, width: 900, height: 1600 }), on('note', { pageId: undefined, text: 'Buy milk', backgroundColor: '#ffffff' })]
  .map(({ options }) => ({ id: options.id, options, canEditTextInline: () => true }))

/** The cards at the foot, by their place in the queue: the cookie notice and a card of the corner are the app's own; the others stand in with their name. */
function Card({ kind }) { return useBottomTurn(kind) ? h('p', { 'data-card': kind }, kind) : null }
const CARDS = Object.fromEntries(BOTTOM_POPUPS.filter((kind) => kind !== 'barInUse').map((kind) => [kind, [() => h(Card, { kind }), `[data-card="${kind}"]`]]))
CARDS.cookie = [() => h(CookieNotice), '.sb-cookie']
CARDS.saveCard = [() => h(React.Fragment, null, h(CanvasCornerDock), h(CornerDockItem, { order: 1, growth: 'together' }, h('p', null, '2 people worked on this together'))), '[data-growth-card]']

const UNDO_SLATE = { v2: { element: document.body }, onUndoRedo: () => () => {}, undo() {}, redo() {} }
const TALL = 724, SHORT = 668, RESTS = 30 // (the engine's rest is 240 ms; here the wheel turns faster, so less waiting shows it)
const box = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top })
/** Undo and who's here, as far up as the app raises them (bar.css), or left where they are by a page whose css does not (`still`). */
let still = false
const raised = () => (still ? 0 : parseFloat(document.documentElement.style.getPropertyValue('--sb-raised')) || 0)
const risen = (at) => box(at.left, at.top - raised(), at.right, at.bottom - raised())
const styleOf = win.getComputedStyle.bind(win)
globalThis.getComputedStyle = win.getComputedStyle = (el, part) => (el.matches('.sb-undo-redo, [data-corner-presence]') ? new Proxy(styleOf(el, part), { get: (style, key) => (key === 'marginBottom' ? `${raised()}px` : typeof style[key] === 'function' ? style[key].bind(style) : style[key]) }) : styleOf(el, part))
let undo = []
afterEach(async () => { for (const back of undo.splice(0).reverse()) await back(); document.body.replaceChildren(); localStorage.clear() })

/**
 * A canvas with `cards` at its foot, a phone's unless `width` says more. Each of them takes its room from the canvas while it shows (as the cookie notice does; the
 * others don't today, and are tried as if they did), and a canvas that changes its size is told as the engine tells it: the view moves,
 * and rests a moment later. `side`: a phone held on its side ({ pill: how wide who's here is }), with Undo's row as main.css has it there.
 */
async function phone({ cards, height = 844, width: wide = 390, side = null }) {
  const real = win.Element.prototype.getBoundingClientRect, tallWindow = win.innerHeight
  const taken = () => cards.some((kind) => shown(document.querySelector(CARDS[kind][1])))
  let size = side ? 268 : SHORT, middle = TALL / 2, sheetTop = 640, ids = [], tell = () => {}, timer = null
  const top = () => middle - size / 2 // (the canvas keeps its middle when it grows)
  const node = (id) => NODES.find((one) => one.id === id)
  const frame = (moving) => {
    if (!ids.length) return { kind: 'none', ids: [], rect: null, moving: false }
    const { xPos, x = xPos, yPos, y = yPos, width, height: tall } = node(ids[0]).options, up = top()
    return { kind: 'node', ids, moving, rect: box(x, y - up, x + width, y - up + tall) }
  }
  win.innerHeight = height
  win.Element.prototype.getBoundingClientRect = function rect() { return this.matches('.sb-style-layer, body') ? box(0, 0, wide, size) : this.matches('.sb-sheet') ? box(0, sheetTop, wide, 844) : this.matches('.sb-style-bar') ? box(0, 0, ...(side ? [351, 62] : [300, 52])) : this.matches('.sb-undo-redo') ? risen(side ? box(16, size - 63, 110, size - 15) : box(12, size - 94, 54, size - 12)) : this.matches('[data-corner-presence]') ? risen(side ? box(118, size - 59, 118 + side.pill, size - 21) : box(62, size - 50, 108, size - 12)) : real.call(this) }
  const v2 = { options: { events: {} }, nodes: { allNodes: NODES }, element: document.body, getAllNodes: () => NODES, getNode: node, getSelectedNodes: () => ids.map(node), governanceOf: () => null, capabilitiesOf: () => ({ canEdit: true }), getZoom: () => 1,
    canvas: { viewbox: () => ({ x: 0, y: top(), width: wide, height: size }) }, worldToClient: ({ x, y }) => ({ x, y: y - top() }), panBy: ({ y }) => moved(middle + y), fitToWidth: ({ y, height: tall }) => moved(y + tall / 2) }
  const tellMove = () => { clearTimeout(timer); timer = setTimeout(() => tell(frame(false)), RESTS); tell(frame(true)) }
  const moved = (to) => { middle = to; tellMove() }
  function Page() {
    const [is, set] = React.useState(() => frame(false)); tell = set
    return h('div', null, h(StyleBar, { slate: { v2, options: { id: 's' } }, frame: is, editable: true, simple: wide < 600 || Boolean(side), conversation: true, updateNode() {}, updateLine() {}, onAsk() {} }), side && h(UndoRedoControls, { narrow: false, slate: UNDO_SLATE }), cards.map((kind) => h(React.Fragment, { key: kind }, CARDS[kind][0]())))
  }
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host), bars = new Set()
  let sizes = 0, laid = 0
  const now = () => { const bar = document.querySelector('.sb-style-bar'); if (bar) bars.add(bar); return bar }
  const look = () => {
    now()
    // (as in a browser: what was asked for this frame runs first, then the canvas has its new size and says so)
    if (!laid && !side && (taken() ? SHORT : TALL) !== size) laid = requestAnimationFrame(() => {
      laid = 0
      const next = taken() ? SHORT : TALL
      if (next === size) return
      size = next; sizes += 1
      tellMove(); resized(document.body)
    })
  }
  const every = setInterval(look, 4)
  undo.push(async () => { clearInterval(every); cancelAnimationFrame(laid); clearTimeout(timer); root.unmount(); await wait(20); win.Element.prototype.getBoundingClientRect = real; win.innerHeight = tallWindow })
  root.render(h(Page))
  await wait(60)
  return {
    bar: now, v2, card: (kind) => shown(document.querySelector(CARDS[kind][1])),
    select: async (id) => { ids = id ? [id] : []; bars.clear(); sizes = 0; tell(frame(false)); await wait(20) },
    // the sheet says more than at first, and is higher; where the foot of what is selected is on the screen; the view's middle
    grow: async (to) => { sheetTop = to; resized(document.querySelector('.sb-sheet')) }, foot: () => frame(false).rect.bottom, middle: () => middle,
    counts: () => ({ bars: bars.size, sizes }),
    press: async (label) => { const el = [...document.querySelectorAll('.sb-style-bar button')].find((one) => one.textContent === label); assert.ok(el, `${label} is there`); press(el); await wait(20) },
  }
}
/** The bar is there, can be seen, and is the very same one for `ms`. */
async function rests(on, what, ms = 240) {
  const bar = on.bar()
  assert.ok(bar, `${what}: the bar is there`)
  const { bars, sizes } = on.counts()
  for (let i = 0; i < 6; i += 1) {
    await wait(ms / 6)
    same(on.bar(), bar, `${what}: the very same bar`)
    assert.ok(shown(bar.closest('.sb-style-anchor')), `${what}: and in sight`)
  }
  assert.deepEqual(on.counts(), { bars, sizes }, `${what}: nothing new, and the canvas rests`)
}

/** A bar's own part is fetched the first time it is wanted: waited for here, so that what is counted afterward is only the bar. */
async function fetched(id, how = {}) {
  const on = await phone({ cards: [], ...how })
  await on.select(id)
  for (let i = 0; i < 200 && !on.bar(); i += 1) await wait(20)
  assert.ok(on.bar(), 'the bar comes')
  for (const back of undo.splice(0).reverse()) await back()
  document.body.replaceChildren()
}

const THINGS = { 'a photo': ['photo', {}], 'a drawing': ['drawing', {}], 'words on a page': ['words', {}], 'a page': [PAGE, {}], 'a note, the phone on its side': ['note', { height: 390 }] }
for (const [name, [id, how]] of Object.entries(THINGS)) {
  test(`the bar of ${name} comes and stays, with each card that can stand at the foot`, async () => {
    await fetched(id, how)
    for (const kind of Object.keys(CARDS)) {
      const on = await phone({ cards: [kind], ...how }), what = `${name}, ${kind}`
      assert.equal(on.card(kind), true, `${what}: the card is there first`)
      await on.select(id)
      await wait(260)
      const { bars, sizes } = on.counts()
      // (a bar's first look can be another's while its own part is fetched, and it is made again once when the canvas has moved for it)
      assert.ok(bars <= 3 && sizes <= 1, `${what}: ${bars} bars made and the canvas moved ${sizes} times`)
      await rests(on, what)
      assert.equal(on.card(kind), mayShow(kind, ['barInUse']), `${what}: what would lie over the bar waits`)
      await on.select(null)
      await wait(kind === 'saveCard' ? 700 : 60)
      assert.equal(on.card(kind), true, `${what}: and is back`)
      for (const back of undo.splice(0).reverse()) await back()
      document.body.replaceChildren()
    }
  })
}

// A note that fills the screen leaves its bar no place but the foot, where Undo and who's here stand: they covered Text and Color.
for (const width of [390, 360, 320]) test(`at ${width} Undo and who's here stand over the bar of a note that fills the screen, and at the foot again after it`, async () => {
  await fetched('large', { width })
  const on = await phone({ cards: [], width }), corner = ['sb-undo-redo', 'presence'].map((name) => document.body.appendChild(Object.assign(document.createElement('div'), { className: name })))
  corner[1].setAttribute('data-corner-presence', '')
  for (const el of corner) el.getClientRects = () => [el.getBoundingClientRect()] // (jsdom lays nothing out)
  let told = 0
  const hear = () => { told += 1 }
  window.addEventListener('sb-corner-raised', hear); undo.push(() => window.removeEventListener('sb-corner-raised', hear))
  const at = () => { const { left, top } = on.bar().closest('.sb-style-anchor').style; return box(parseFloat(left), parseFloat(top), parseFloat(left) + 300, parseFloat(top) + 52) }
  const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  assert.equal(raised(), 0)
  await on.select('large'); await wait(120)
  const bar = at()
  assert.ok(bar.top > 600 && corner.some((el) => meets(bar, box(el.getBoundingClientRect().left, 630, el.getBoundingClientRect().right, 712))), 'the bar has their corner')
  for (const el of corner) assert.ok(el.getBoundingClientRect().bottom <= bar.top - 8, `${el.className} stands over the bar`)
  await rests(on, 'the bar'); assert.equal(told, 1, 'raised once, and at rest')
  const high = raised()
  on.v2.panBy({ y: 0 }); assert.equal(raised(), high, 'while the view moves they stay'); await wait(120)
  assert.equal(raised(), high)
  await on.select('note'); await wait(60)
  assert.equal(raised(), 0, 'a small note has its bar elsewhere')
  await on.select('large'); await wait(60); assert.equal(raised(), high)
  await on.select(null); await wait(60)
  assert.equal(raised(), 0, 'nothing in hand')
})

// A phone on its side is wider than 600 px. The code raised them there and the css did not: raised by its own word, at the foot on the
// screen, the two were sent up and down until React stopped the bar ("Maximum update depth exceeded"), and it was gone. Both are tried
// here: a page that raises them, and one that does not. Notes as people have them: [name, x, y (from the canvas's top), width, height].
const PEOPLE = [['a note of 260x150 in the lower left', 40, 40, 260, 150], ['a note that fills the height', 60, -20, 400, 320], ['one of 180x90 high up on the left', 60, 90, 180, 90], ['a wide one in the middle', 200, 20, 300, 200]]
for (const moves of [true, false]) for (const [width, pill] of [[844, 46], [667, 46], [667, 109]]) for (const [name, x, y, w, t] of PEOPLE) test(`a phone on its side, ${width}, who's here ${pill} wide${moves ? '' : ', a page that raises nothing'}: the bar of ${name} comes and rests`, async () => {
  still = !moves; undo.push(() => { still = false })
  const errors = [], boom = (event) => { errors.push(String(event.error?.message ?? event.message)); event.preventDefault() }, was = console.error
  let told = 0
  const hear = () => { told += 1 }
  console.error = () => {}
  win.addEventListener('error', boom); win.addEventListener('sb-corner-raised', hear)
  undo.push(() => { console.error = was; win.removeEventListener('error', boom); win.removeEventListener('sb-corner-raised', hear) })
  const large = NODES.find(({ id }) => id === 'large'), before = { ...large.options }
  undo.push(() => { large.options = before })
  large.options = { ...before, xPos: x, yPos: TALL / 2 - 134 + y, width: w, height: t }
  const on = await phone({ cards: [], width, side: { pill } })
  document.body.appendChild(document.createElement('div')).setAttribute('data-corner-presence', '')
  const corner = [...document.querySelectorAll('.sb-undo-redo, [data-corner-presence]')]
  for (const el of corner) el.getClientRects = () => [el.getBoundingClientRect()]
  await on.select('large')
  for (let i = 0; i < 40 && !on.bar(); i += 1) await wait(20)
  await wait(120)
  assert.deepEqual(errors, [])
  const count = told
  assert.ok(count <= 1, `raised ${count} times`)
  await rests(on, name)
  assert.equal(told, count, 'and at rest')
  const { left, top } = on.bar().closest('.sb-style-anchor').style, at = box(parseFloat(left), parseFloat(top), parseFloat(left) + 351, parseFloat(top) + 62)
  if (moves) for (const el of corner) { const one = el.getBoundingClientRect(); assert.ok(one.top >= 0 && !(at.left < one.right && at.right > one.left && at.top < one.bottom && at.bottom > one.top), `${el.className || "who's here"} is clear of the bar`) }
})

test('the cookie notice has a strip of its own: the canvas does not jump under the finger that selects something', async () => {
  await fetched('drawing'); await fetched(PAGE)
  const on = await phone({ cards: ['cookie'] })
  for (const id of ['drawing', null, 'words', null, PAGE]) { await on.select(id); await wait(150); assert.equal(on.counts().sizes, 0, String(id)); assert.equal(on.card('cookie'), true) }
  // with a card of the corner that waits for the bar too, the notice still stands behind that card
  for (const back of undo.splice(0).reverse()) await back()
  const both = await phone({ cards: ['cookie', 'saveCard'] })
  await both.select('drawing'); await wait(260)
  assert.deepEqual([both.card('cookie'), both.card('saveCard')], [false, false])
  await rests(both, 'two cards')
})

for (const [name, id, label] of [['a note', 'note', 'Color'], ['a note', 'note', 'Style'], ['words on a page', 'words', 'Style'], ['a drawing', 'drawing', 'More'], ['a photo', 'photo', 'More']]) {
  test(`${label} of ${name} on a phone: the sheet opens once and stays, though what waits for it moves the canvas`, async () => {
    await fetched(id)
    const on = await phone({ cards: ['cookie'] })
    await on.select(id)
    await wait(200)
    await on.press(label)
    await wait(120)
    const sheet = document.querySelector('.sb-sheet')
    assert.ok(sheet, 'the sheet is open')
    assert.equal(on.card('cookie'), false, 'one thing at a time')
    const before = on.counts()
    assert.ok(before.sizes <= 1, `the canvas moved ${before.sizes} times`)
    for (let i = 0; i < 6; i += 1) { await wait(40); same(document.querySelector('.sb-sheet'), sheet, 'the very same sheet') }
    assert.deepEqual(on.counts(), before)
    press(sheet.querySelector('[aria-label="Close"]'))
    // (the notice comes back, the canvas moves for it and the bar is made once more when it rests: waited for, however busy the machine)
    for (let i = 0; i < 100 && !(on.card('cookie') && on.counts().sizes > before.sizes); i += 1) await wait(20)
    await wait(120)
    for (let i = 0; i < 100 && !on.bar(); i += 1) await wait(20)
    absent(document, '.sb-sheet')
    assert.equal(on.card('cookie'), true, 'and the notice is back')
    await rests(on, 'after the sheet')
  })
}

test('a sheet that grows after the notice gave its strip back still leaves what it is about in sight, and gives the view back', async () => {
  await fetched('drawing')
  const on = await phone({ cards: ['cookie'] })
  await on.select('drawing')
  await wait(200)
  await on.press('More')
  await wait(120)
  assert.equal(on.counts().sizes, 1, 'the canvas has grown under the open sheet')
  assert.equal(on.middle(), TALL / 2)
  await on.grow(300)
  await wait(120)
  assert.ok(on.foot() <= 300, `the drawing ends at ${on.foot()}, above the sheet`)
  const sheet = document.querySelector('.sb-sheet')
  press(sheet.querySelector('[aria-label="Close"]'))
  await wait(160)
  assert.equal(on.middle(), TALL / 2, 'the view is the one it was')
  assert.equal(on.card('cookie'), true)
})

/** The engine's crop of the photo, as far as the bar knows it: it says what changed, and that it is over. */
function cropOn({ v2 }) {
  const told = new Set(), now = { flipX: false }, kept = []
  const over = () => v2.options.events.onPictureCrop(null)
  v2.options.events.onPictureCrop({ id: 'photo', zoom: () => 1, crop: () => ({ ...now }), onChange: (tell) => { told.add(tell); return () => told.delete(tell) }, zoomTo() {}, turnTo() {},
    flip: () => { now.flipX = !now.flipX; told.forEach((tell) => tell()) }, keep: () => { kept.push({ ...now }); over() }, cancel: over })
  return kept
}
const CROP = '[data-crop-bar]', SWAP = '[data-swap-panel]'
async function came(query) { for (let i = 0; i < 200 && !document.querySelector(query); i += 1) await wait(20); assert.ok(document.querySelector(query), `${query} comes`) }
/** What `query` finds is the very same one for a while, and nothing under it moves. */
async function staysOne(on, query, what) {
  const seen = new Set(), before = on.counts()
  for (let i = 0; i < 60; i += 1) { seen.add(document.querySelector(query)); await wait(5) }
  assert.ok(!seen.has(null) && seen.size === 1, `${what}: made ${[...seen].filter(Boolean).length} times${seen.has(null) ? ', and away in between' : ''}`)
  assert.equal(on.counts().sizes, before.sizes, `${what}: the canvas rests`)
}
for (const width of [390, 768, 1024, 1440]) {
  test(`with the cookie notice there, ${width} wide: the crop's bar comes once, Mirror and Done can be pressed, and the notice is back`, async () => {
    // (the crop's own part is fetched the first time: what is counted afterward is only the bar)
    await fetched('photo', { width })
    const first = await phone({ cards: [], width })
    await first.select('photo'); await wait(60); cropOn(first); await came(CROP)
    for (const back of undo.splice(0).reverse()) await back()
    document.body.replaceChildren()

    const on = await phone({ cards: ['cookie'], width })
    await on.select('photo'); await wait(200)
    assert.equal(on.card('cookie'), true, 'the notice is there just before')
    await rests(on, 'the bar of the photo')
    const kept = cropOn(on)
    await came(CROP); await wait(200)
    await staysOne(on, CROP, 'the crop')
    assert.equal(on.card('cookie'), false, 'one thing at a time')
    assert.equal(on.counts().sizes, 1, 'the canvas has the strip of the notice, once')
    if (width >= 600) assert.ok(shown(document.querySelector(CROP).closest('.sb-style-anchor')), 'and it is in sight')
    const bar = document.querySelector(CROP)
    press(bar.querySelector('[data-crop-mirror]')); await wait(20)
    same(document.querySelector(CROP), bar, 'the very same bar after Mirror')
    assert.equal(bar.querySelector('[data-crop-mirror]').getAttribute('aria-pressed'), 'true')
    press(bar.querySelector('[data-crop-keep]')); await wait(200)
    assert.deepEqual(kept, [{ flipX: true }], 'Done keeps it')
    absent(document, CROP)
    assert.equal(on.card('cookie'), true, 'and the notice is back')
    await rests(on, 'after the crop')
  })

  test(`with the cookie notice there, ${width} wide: Swap comes once, and the notice is back after it`, async () => {
    await fetched('drawing', { width })
    for (const cards of [[], ['cookie']]) {
      const on = await phone({ cards, width })
      await on.select('drawing'); await wait(200)
      assert.equal(on.card('cookie'), cards.length > 0, 'the notice is there just before')
      press(width < 600 ? [...on.bar().querySelectorAll('button')].find((el) => el.textContent === 'Swap') : on.bar().querySelector('[data-thing-swap]'))
      await came(SWAP); await wait(200)
      if (cards.length) {
        assert.equal(on.card('cookie'), false, 'one thing at a time')
        await staysOne(on, SWAP, 'Swap')
        await staysOne(on, '.sb-style-bar', 'the bar under it')
        await on.select(null); await wait(200)
        absent(document, SWAP)
        assert.equal(on.card('cookie'), true, 'and the notice is back')
      }
      for (const back of undo.splice(0).reverse()) await back()
      document.body.replaceChildren()
    }
  })
}

test('on a computer nothing at the foot goes for a bar alone, and the bar of each thing is the very same one', async () => {
  for (const width of [768, 1024, 1440]) for (const id of ['photo', 'drawing', 'words', PAGE, 'note']) {
    await fetched(id, { width })
    const on = await phone({ cards: ['cookie'], width }), what = `${id}, ${width}`
    await on.select(id); await wait(120)
    await rests(on, what)
    assert.deepEqual([on.card('cookie'), on.counts().sizes], [true, 0], what)
    for (const back of undo.splice(0).reverse()) await back()
    document.body.replaceChildren()
  }
})
