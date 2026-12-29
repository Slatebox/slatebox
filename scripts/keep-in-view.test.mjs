// After "Keep changes" the person looks at what was made: the page's own code, rendered (React and MUI under jsdom), on a
// canvas that keeps a view as the engine does. The hook that draws a preview (useConversationPreview), what the page does
// as it is kept (common/keptDrawing.mjs), and Ask Slatebox beside a board (WorkshopConversation).
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Event', 'CustomEvent', 'MouseEvent', 'KeyboardEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
let pageWidth = 1440
Object.defineProperty(win, 'innerWidth', { get: () => pageWidth, configurable: true })
win.matchMedia = (query) => ({ matches: pageWidth <= Number(/max-width: ?([\d.]+)px/.exec(query)?.[1] ?? 0), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
win.HTMLElement.prototype.scrollIntoView ??= () => {}
const watchers = new Set()
globalThis.ResizeObserver = class { constructor(run) { this.run = run } observe(node) { this.node = node; watchers.add(this) } unobserve() {} disconnect() { watchers.delete(this) } }
win.ResizeObserver = globalThis.ResizeObserver
let answer = async () => null
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'person1', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: (name, ...args) => answer(name, ...args) }

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: useConversationPreview } = await import('../web/app/imports/ui/components/useConversationPreview.js')
const { default: keptDrawing } = await import('../web/app/imports/ui/common/keptDrawing.mjs')
const { MemoryRouter } = await import('app:react-router')
const { default: WorkshopConversation } = await import('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
const { createLaneWorkshop } = appRequire('slateboxjs/workshops/model')
const { registerVoice } = await import('../web/app/imports/ui/voice/voiceReload.js')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

/** A slate's canvas: `notes` on it, looked at by `view` (its middle and zoom) on `width` × `height` pixels. */
function slateOf({ width, height, view, notes = [] }) {
  const element = document.createElement('div')
  document.body.appendChild(element)
  let size = { width, height }
  Object.defineProperty(element, 'clientWidth', { get: () => size.width })
  Object.defineProperty(element, 'clientHeight', { get: () => size.height })
  element.getBoundingClientRect = () => ({ left: 0, top: 0, right: size.width, bottom: size.height, x: 0, y: 0, ...size })
  const around = ({ cx, cy, zoom }) => ({ x: cx - size.width / zoom / 2, y: cy - size.height / zoom / 2, width: size.width / zoom, height: size.height / zoom })
  let box = around(view)
  const all = new Map()
  const draw = (options) => { const node = { id: options.id, options, ready: Promise.resolve() }; all.set(options.id, node); return node }
  for (const note of notes) draw(note)
  let policy = null
  const hearing = new Set()
  const engine = {
    element,
    canvas: { viewbox(x, y, w, tall) { if (x !== undefined) box = { x, y, width: w, height: tall }; return box } },
    freeNodes: () => [...all.values()].filter((node) => !policy?.governs(node)),
    setDragPolicy(next) { policy = next; return () => { policy = null } },
    withPolicyAuthority: (run) => run(),
    nodes: { add: draw, one: (id) => all.get(id), remove: (id) => all.delete(id) },
    onUndoRedo(listener) { hearing.add(listener); return () => hearing.delete(listener) },
  }
  const look = () => ({ cx: Math.round(box.x + box.width / 2), cy: Math.round(box.y + box.height / 2), zoom: Math.round((size.width / box.width) * 1000) / 1000 })
  return {
    engine, look, hearing,
    pan(x) { box = { ...box, x: box.x + x } },
    resize(next) { const { cx, cy } = { cx: box.x + box.width / 2, cy: box.y + box.height / 2 }, zoom = size.width / box.width; size = next; box = around({ cx, cy, zoom }); for (const watcher of [...watchers]) watcher.run() },
    /** What the server saved is drawn, or undone, or done again. */
    save: (canvas) => canvas.nodes.forEach(({ options: o }) => draw({ id: `saved-${o.id}`, x: o.xPos, y: o.yPos, width: o.width, height: o.height })),
    undo() { for (const id of [...all.keys()]) if (id.startsWith('saved-')) all.delete(id); for (const run of [...hearing]) run({}, { action: 'undo', done: true }) },
    /** Whether a box is wholly on the canvas. */
    shows: (b) => b.x >= box.x && b.y >= box.y && b.x + b.width <= box.x + box.width && b.y + b.height <= box.y + box.height,
  }
}
const note = (id, xPos, yPos, width, height, text = id) => ({ options: { id, xPos, yPos, width, height, text }, relationships: { associations: [] } })
const FLYER = { canvas: { nodes: [note('design-page', 3000, 0, 600, 800), note('title', 3040, 40, 500, 90, 'Bake sale')], links: [] } }
const FLYER_BOX = { x: 3000, y: 0, width: 600, height: 800 }
const MAP = { canvas: { nodes: [note('a', 3000, 0, 180, 70), note('b', 3000, 160, 180, 70), note('c', 3240, 160, 180, 70)], links: [] } }
const MAP_BOX = { x: 3000, y: 0, width: 420, height: 230 }
const DESKTOP = { width: 1096, height: 748, view: { cx: 100, cy: 100, zoom: 1 }, notes: [{ id: 'theirs', x: 0, y: 0, width: 200, height: 80 }] }
const PHONE = { ...DESKTOP, width: 390, height: 410, view: { cx: 100, cy: 100, zoom: 0.26 } }

/** The hook on a slate: show(preview) draws or takes away, keep() is the page's keepView. */
const open = new Set()
test.afterEach(async () => { for (const leave of [...open]) await leave() })
async function previewOn(slate) {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  let keep = null
  const Page = ({ preview }) => { keep = useConversationPreview(slate.engine, preview); return null }
  const show = (preview) => act(async () => { root.render(h(Page, { preview })) })
  await show(null)
  const leave = async () => { open.delete(leave); await act(async () => root.unmount()); host.remove() }
  open.add(leave)
  return { show, keep: () => keep(), leave }
}

test('kept, the lines are laid over the real frame once the preview is gone', async () => {
  const slate = slateOf(DESKTOP), laid = []
  const saved = MAP.canvas.nodes.map(({ options }) => `saved-${options.id}`)
  slate.engine.keepLinesUnderNotes = () => laid.push([...slate.engine.freeNodes()].map((node) => node.id))
  const page = await previewOn(slate)
  await page.show(MAP)
  page.keep()
  slate.save(MAP.canvas)
  laid.length = 0
  await page.show(null)
  assert.deepEqual(laid.at(-1), ['theirs', ...saved], 'the preview’s notes were gone by then')
  await page.leave()
})

for (const [screen, width, start] of [['a desktop', 1440, DESKTOP], ['a phone', 390, PHONE]]) {
  for (const [name, drawing, box] of [['a flyer', FLYER, FLYER_BOX], ['a small map', MAP, MAP_BOX]]) {
    test(`${screen}: ${name} kept stays in view as its preview goes; Discard gives the view back`, async () => {
      pageWidth = width
      const slate = slateOf(start)
      const page = await previewOn(slate)
      const theirs = slate.look()
      await page.show(drawing)
      assert.ok(slate.shows(box), 'the preview is brought into view')
      await page.show(null)
      assert.deepEqual(slate.look(), theirs, 'Discard')
      await page.show(drawing)
      assert.ok(page.keep())
      slate.save(drawing.canvas)
      await page.show(null)
      assert.ok(slate.shows(box), 'Keep')
      assert.equal(page.keep(), null, 'nothing is on show any more')
      await page.leave()
    })

    test(`${screen}: Undo of ${name} just kept gives the view back, unless they have moved it since`, async () => {
      pageWidth = width
      const slate = slateOf(start)
      const page = await previewOn(slate)
      const theirs = slate.look()
      const keepIt = async () => { await page.show(drawing); page.keep(); slate.save(drawing.canvas); await page.show(null) }
      await keepIt()
      const kept = slate.look()
      // the press on Undo is on the canvas; so is a sheet closing over it
      slate.engine.element.dispatchEvent(new win.Event('pointerdown', { bubbles: true }))
      slate.undo()
      assert.deepEqual(slate.look(), theirs)
      // Redo: what was made is there again, and looked at again
      slate.save(drawing.canvas)
      for (const run of [...slate.hearing]) run({}, { action: 'redo', done: true })
      assert.deepEqual(slate.look(), kept)
      slate.pan(40)
      const moved = slate.look()
      slate.undo()
      assert.deepEqual(slate.look(), moved, 'a view they moved is theirs')
      // an undo of something else changes nothing
      await keepIt()
      const again = slate.look()
      for (const run of [...slate.hearing]) run({}, { action: 'undo', done: true })
      assert.deepEqual(slate.look(), again)
      await page.leave()
      assert.equal(slate.hearing.size, 0, 'and nothing listens once the page has left')
    })
  }
}

test('once kept, a press, a wheel or a key on the canvas makes the view theirs: it no longer follows the canvas\'s size', async () => {
  pageWidth = 390
  for (const take of ['pointerdown', 'wheel', 'keydown', null]) {
    const slate = slateOf(PHONE)
    const page = await previewOn(slate)
    await page.show(FLYER)
    page.keep()
    await page.show(null)
    const zoom = slate.look().zoom
    if (take) slate.engine.element.dispatchEvent(new win.Event(take, { bubbles: true }))
    slate.resize({ width: 390, height: 668 })
    if (take) assert.equal(slate.look().zoom, zoom, take)
    else assert.ok(slate.look().zoom > zoom, 'untouched, it grows with the room')
    await page.leave()
  }
})

test('a phone, far out: a small drawing is shown at a size that can be read, and says when there was no room for that', async () => {
  pageWidth = 390
  const slate = slateOf(PHONE)
  const page = await previewOn(slate)
  await page.show(MAP)
  assert.ok(slate.look().zoom >= 0.59, `at ${slate.look().zoom}`)
  assert.deepEqual(page.keep(), { page: false, small: false })
  await page.show(null)
  assert.ok(slate.look().zoom >= 0.59)
  // a tall sheet leaves a strip: it asks for the screen, and is read once it has it
  const strip = slateOf({ ...PHONE, height: 150 })
  const other = await previewOn(strip)
  await other.show(MAP)
  assert.ok(strip.shows(MAP_BOX))
  assert.deepEqual(other.keep(), { page: false, small: true })
  await other.show(null)
  strip.resize({ width: 390, height: 668 })
  assert.ok(strip.look().zoom >= 0.59, `at ${strip.look().zoom}`)
  assert.ok(strip.shows(MAP_BOX))
  await page.leave()
  await other.leave()
})

test('Keep on a phone: the sheet gives the screen to a page or a drawing too small to read; not on a desktop, nor while something waits or they are talking', () => {
  const kept = (drawn, { width = 390, stay = false } = {}) => {
    pageWidth = width
    const heard = []
    const slate = {}
    keptDrawing({ revisions: [4], nativeConversationRevision: 7 }, { slate, stay, keepView: () => { heard.push('view'); return drawn }, holdRevision: (n) => heard.push(n), giveScreen: () => heard.push('screen') })
    assert.equal(slate.nativeConversationRevision, 7)
    return heard
  }
  assert.deepEqual(kept({ page: true }), [7, 'view', 'screen'])
  assert.deepEqual(kept({ page: false, small: true }), [7, 'view', 'screen'])
  assert.deepEqual(kept({ page: false, small: false }), [7, 'view'])
  assert.deepEqual(kept(null), [7, 'view'])
  assert.deepEqual(kept({ page: true }, { width: 1440 }), [7, 'view'])
  assert.deepEqual(kept({ page: true }, { stay: true }), [7, 'view'])
  const off = registerVoice({ pauseForReload: async () => {} })
  assert.deepEqual(kept({ page: true }), [7, 'view'])
  off()
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /takeKeptDrawing\(kept, \{ slate: slate\.current, stay, keepView,/)
  assert.match(canvas, /giveScreen: \(\) => \{\s+setNativeChatOpen\(false\)/)
})

test('Keep beside a board: a drawing the page draws in place opens no page again; one that changed more than its notes does', async (t) => {
  pageWidth = 1440
  const model = createLaneWorkshop()
  const board = { boardId: 'b1', model, revision: 1, preview: null, setPreview() {}, selection: null, focus: null, saving: false, save: async () => {} }
  // a page opened again is heard of here: it waits for whoever is talking first (voiceReload.js), and this one never ends
  let reloads = 0
  t.after(registerVoice({ pauseForReload: () => { reloads += 1; return new Promise(() => {}) } }))
  for (const revisions of [[12], undefined]) {
    reloads = 0
    localStorage.clear()
    const called = [], kept = [], previews = []
    answer = async (name, ...args) => {
      called.push(name)
      if (name === 'workshops.account') return { canGenerate: true }
      if (name.endsWith('.preview')) return { id: 'draft1', mode: 'draw', labels: ['Ask the venue'], canvas: MAP.canvas, summary: 'One note.' }
      if (name.endsWith('.keep')) return { nativeConversationRevision: 5, ...(revisions && { revisions }) }
      return null
    }
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    t.after(() => act(async () => root.unmount())) // (its timers end with it)
    await act(async () => { root.render(h(MemoryRouter, null, h(WorkshopConversation, { board, boards: [board], shareId: 'share1', onClose() {}, onChangeBoard() {}, readNodes: () => 'same', onPreview: (p) => previews.push(p), onKept: (k) => kept.push(k) }))) })
    const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 120)) })
    await settle()
    const box = host.querySelector('textarea')
    await act(async () => {
      Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box, 'Draw a mind map about volcanoes')
      box.dispatchEvent(new win.Event('input', { bubbles: true }))
    })
    await act(async () => { box.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
    for (let i = 0; i < 40 && !previews.some(Boolean); i++) await settle()
    assert.ok(previews.at(-1)?.canvas, `drawn on the slate (${called.join(', ')}) ${host.textContent.slice(-600)}`)
    const keep = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Keep changes')
    await act(async () => { keep.click() })
    await settle()
    assert.ok(called.some((name) => name.endsWith('.keep')))
    if (revisions) {
      assert.deepEqual(kept, [{ revisions, nativeConversationRevision: 5 }])
      assert.equal(reloads, 0)
      assert.equal(previews.at(-1), null, 'the preview goes')
      assert.equal([...host.querySelectorAll('button')].some((b) => b.textContent === 'Keep changes'), false)
    } else {
      assert.deepEqual(kept, [])
      assert.equal(reloads, 1)
    }
  }
})
