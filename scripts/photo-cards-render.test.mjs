// The photo cards, rendered (the app's own JSX, React and MUI, under jsdom), as a person's walk found them on 2026-12-22:
//   - "2 people worked on this together" lay over the card that asks what the photos show, or says what went wrong. The
//     foot of the screen has one owner (bottom-popups.mjs): the photo card first, the suggestion back once it is closed.
//   - Undo after "Put 2 on the slate" (Photos by link) took away an earlier edit and left the two photos.
// Run: node --test scripts/photo-cards-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

// nothing is drawn or sent in these tests, so the canvas's own drawing (Meteor and the engine) and the upload's headers
// (Meteor's accounts) are not loaded
const app = fileURLToPath(new URL('../web/app', import.meta.url))
registerHooks({
  resolve(specifier, context, next) {
    if (/\/executeSlateOperations$/.test(specifier)) return { url: 'data:text/javascript,export default () => globalThis.__landing?.()', shortCircuit: true }
    if (/\/uploadHeaders$/.test(specifier)) return { url: 'data:text/javascript,export default () => {}', shortCircuit: true }
    if (specifier.startsWith('/imports/')) {
      for (const ext of ['', '.mjs', '.js', '.jsx']) {
        const file = app + specifier + ext
        if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true }
      }
    }
    return next(specifier, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'Event', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia

let answers = {}
// what putting photos on the slate waits for, where a test says so
let landing = null, landed = null
globalThis.__landing = () => landing
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'own1', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, args) => answers[name](args),
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: PhotoLayer } = await import('../web/app/imports/ui/components/photos/PhotoLayer.jsx')
const { default: LinkPhotos } = await import('../web/app/imports/ui/components/photos/LinkPhotos.jsx')
const { default: NewerSlate } = await import('../web/app/imports/ui/components/NewerSlate.jsx')
const { default: CanvasCornerDock } = await import('../web/app/imports/ui/components/CanvasCornerDock.jsx')
const { useBottomTurn } = await import('../web/app/imports/api/client/bottom-popups.mjs')
const { canvasOpened, isOwnRun } = await import('../web/app/imports/api/client/ownRuns.mjs')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const settle = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}
async function mount(node) {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  await act(async () => { root.render(node) })
  await settle()
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const click = async (el) => {
  assert.ok(el, 'a button to click')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  await settle()
}
const named = (host, name) => [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent).trim() === name)

function Suggestion() {
  return useBottomTurn('saveCard') ? h('p', { 'data-suggestion': '' }, '2 people worked on this together.') : null
}
function Page({ upload }) {
  const body = React.useRef(null)
  const slate = React.useMemo(() => ({ v2: { nodes: { allNodes: [] }, clientToWorld: (at) => at } }), [])
  return h('div', null, h('div', { ref: body }), h(Suggestion), h(PhotoLayer, { slate, body, updateNode() {}, upload }))
}

test('a suggestion waits while the photo card is up, and is back once it is closed', async () => {
  const { host, done } = await mount(h(Page))
  assert.ok(host.querySelector('[data-suggestion]'), 'nothing of the photos: the suggestion shows')
  const input = host.querySelector('[data-photo-input]')
  Object.defineProperty(input, 'files', { value: [new win.File(['x'], 'IMG_0001.HEIC', { type: 'image/heic' })], configurable: true })
  await act(async () => { input.dispatchEvent(new win.Event('change', { bubbles: true })) })
  await settle()
  assert.ok(host.querySelector('[data-photo-problem]'), 'the card says why the photo was not added')
  assert.ok(!host.querySelector('[data-suggestion]'), 'and stands alone')
  await click(named(host.querySelector('[data-photo-problem]'), 'Close'))
  assert.ok(!host.querySelector('[data-photo-problem]'))
  assert.ok(host.querySelector('[data-suggestion]'), 'the suggestion is back')
  await done()
})

// A page moved to a newer release while photos were on their way, and they were gone (2026-12-25): it waits until they are
// on the slate, the second group that waits for the first too.
test('photos on their way hold the page until they are on the slate, and one that fails lets go', async () => {
  const { releaseHeld } = await import('../web/app/imports/api/client/release-hold.mjs')
  const waiting = []
  const upload = (file) => new Promise((resolve, reject) => { waiting.push({ sent: () => resolve({ url: '/' + file.name, width: 40, height: 30 }), failed: () => reject(new Error('gone')) }) })
  const { host, done } = await mount(h(Page, { upload }))
  const input = host.querySelector('[data-photo-input]')
  const pick = async (...names) => {
    Object.defineProperty(input, 'files', { value: names.map((name) => new win.File(['x'], name, { type: 'image/jpeg' })), configurable: true })
    await act(async () => { input.dispatchEvent(new win.Event('change', { bubbles: true })) })
    await settle()
  }
  assert.equal(releaseHeld(), false)
  await pick('one.jpg')
  await pick('two.jpg')
  assert.deepEqual([waiting.length, releaseHeld()], [1, true])
  landing = new Promise((resolve) => { landed = resolve })
  await act(async () => { waiting[0].sent() }); await settle()
  assert.equal(releaseHeld(), true, 'sent, and not on the slate yet')
  await act(async () => { landed() }); await settle()
  assert.deepEqual([waiting.length, releaseHeld()], [2, true], 'the second group')
  await act(async () => { waiting[1].failed() }); await settle()
  assert.equal(releaseHeld(), false)
  await done()
})

test('someone else\'s change this page cannot draw is said of the slate, with the app\'s own button', async () => {
  let reloads = 0
  const { host, done } = await mount(h(NewerSlate, { onReload: () => { reloads += 1 } }))
  assert.equal(host.querySelector('[role=status] span').textContent, 'A teammate updated this slate.')
  assert.doesNotMatch(host.textContent, /drawing/)
  assert.ok(named(host, 'Reload').classList.contains('MuiButton-root'))
  await click(named(host, 'Reload'))
  assert.equal(reloads, 1)
  await done()
})

test('on a slate it stands in the corner\'s stack, above the cards there, so none lies over its button', async () => {
  const { CornerDockItem, DOCK_ORDER } = await import('../web/app/imports/ui/components/CanvasCornerDock.jsx')
  const { host, done } = await mount(h(React.Fragment, null, h(CanvasCornerDock), h(NewerSlate, { onReload() {} }), h(CornerDockItem, { order: DOCK_ORDER.together }, h('p', null, 'a card'))))
  const items = [...host.querySelectorAll('[data-corner-dock] > [data-corner-dock-item]')]
  assert.equal(items.filter((one) => one.querySelector('[data-newer-slate]')).length, 1)
  assert.equal(items.length, 2)
  assert.equal(Math.max(...Object.values(DOCK_ORDER)), DOCK_ORDER.newer)
  assert.ok(getComputedStyle(host.querySelector('[data-newer-slate]')).position !== 'fixed')
  await done()
})

test('photos put on the slate from the link are this person\'s own step, so their Undo takes them off; nobody else\'s run is', async () => {
  const photos = [{ id: 'a', url: '/a.jpg' }, { id: 'b', url: '/b.jpg' }]
  answers = {
    'photoLinks.get': () => ({ ok: true, link: { on: true, url: 'http://localhost/photos/k', endsAt: '2027-01-01T00:00:00Z', added: 2, most: 100, reports: 0 }, photos }),
    'photoLinks.place': () => ({ ok: true, outcome: 'saved', shareId: 'share1', revision: 7, nodeIds: ['n1', 'n2'], message: 'Added.' }),
  }
  const slate = { shareId: 'share1' }
  const closed = canvasOpened('share1', slate)
  const { host, done } = await mount(h(LinkPhotos, { shareId: 'share1' }))
  assert.equal(await isOwnRun(slate, { revision: 7 }), false)
  await click(named(host, 'Put 2 on the slate'))
  assert.match(host.textContent, /Added 2 photos/)
  assert.equal(await isOwnRun(slate, { revision: 7 }), true)
  assert.equal(await isOwnRun(slate, { revision: 8 }), false)
  await done()
  closed()
})
