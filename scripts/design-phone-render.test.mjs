// The phone's bar over words on a page of a design, rendered (the app's own JSX, React and MUI under jsdom).
// Run: node --test scripts/design-phone-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { absent } from './dom-assert.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'Event', 'CustomEvent', 'MutationObserver', 'localStorage', 'sessionStorage', 'DOMParser', 'CSS']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const settings = { public: { design: { on: true } } }
globalThis.__paySheetTest = { settings, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
globalThis.Meteor = { settings }

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
await import('../web/app/imports/ui/studioParts.js') // the studio is on: its part is beside the page's (withStudio.mjs)
const { PHOTOS_EVENT } = await import('../web/app/imports/ui/components/photos/photoBus.js')
const { default: NoteBar } = await import('../web/app/imports/ui/components/stylebar/NoteBar.jsx')

const words = { id: 'names', text: 'Wren', pageId: 'p', xPos: 0, yPos: 0, width: 200, height: 60, fontSize: 84, fontFamily: 'Abril Fatface', backgroundColor: 'transparent', opacity: 0, foregroundColor: '#ff7a59', fontColor: '#ff7a59' }
/** The bar over a note with these options, on a phone; press(label) presses one of its buttons, sheet() is the open sheet. */
async function bar(options, sent = [], props = { mode: 'phone', simple: true }) {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host), node = { id: options.id, options, canEditTextInline: () => true }
  const Held = () => { const [sheet, setSheet] = React.useState(null); return React.createElement(NoteBar, { slate: { options: { id: 's' }, v2: {} }, nodes: [node], ...props, send: (p) => sent.push(p), onAsk() {}, canAsk: Boolean(props.asks), layer: null, barRef: { current: null }, noteRect: null, phoneSheet: sheet, setPhoneSheet: setSheet }) }
  await act(async () => root.render(React.createElement(Held)))
  const press = (el) => act(async () => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })))
  return { host, sent, press: (label) => press(host.querySelector(`[aria-label="${label}"]`)), tap: press, sheet: () => document.querySelector('.sb-sheet'), done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const labels = (sheet) => [...sheet.querySelectorAll('.sb-label')].map((el) => el.textContent)

test('Color of words on a page opens on the words, and a first color is theirs, not a box behind them', async () => {
  const on = await bar(words)
  await on.press('Color')
  assert.equal(on.sheet().querySelector('[role=tab][aria-selected=true]').textContent, 'Text')
  assert.equal(on.sheet().hasAttribute('data-design'), true, 'a finger-high sheet')
  await on.tap(on.sheet().querySelector('.sb-swatch'))
  const [change] = on.sent.map((p) => (typeof p === 'function' ? p({ options: words }) : p))
  assert.ok(JSON.stringify(change).includes('Color') && !JSON.stringify(change).includes('backgroundColor'), JSON.stringify(change))
  await on.done()
})

test('Style of words on a page starts with their font and size; a note keeps its own order', async () => {
  const on = await bar(words)
  await on.press('Style')
  assert.deepEqual(labels(on.sheet()).slice(0, 2), ['Font', 'Text size'])
  assert.ok(!labels(on.sheet()).includes('Fill color'))
  await on.done()
  const note = await bar({ ...words, pageId: undefined, backgroundColor: '#ffffff', opacity: 1 })
  await note.press('Style')
  assert.deepEqual(labels(note.sheet()).slice(0, 4), ['Fill color', 'Text color', 'Text size', 'Font'])
  await note.press('Color')
  assert.equal(note.sheet().querySelector('[role=tab][aria-selected=true]').textContent, 'Fill')
  await note.done()
})

test('designs off: the sheet, its first color and its rows are as they were', async () => {
  settings.public.design.on = false
  const off = await bar(words)
  await off.press('Style')
  assert.deepEqual(labels(off.sheet()).slice(0, 3), ['Fill color', 'Text color', 'Text size'])
  assert.ok(!labels(off.sheet()).includes('Font'))
  assert.equal(off.sheet().hasAttribute('data-design'), false)
  await off.press('Color')
  assert.equal(off.sheet().querySelector('[role=tab][aria-selected=true]').textContent, 'Fill')
  await off.done()
  settings.public.design.on = true
})

const { default: ConversationPanel, ConversationComposer } = await import('../web/app/imports/ui/components/ConversationPanel.jsx')
async function talk({ hold = null } = {}) {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host), input = { current: null }, h = React.createElement
  const composer = h(ConversationComposer, { shareId: null, inputRef: input, value: '', onChange() {}, onSubmit() {}, canSubmit: false, hold, tray: { open: true, onToggle() {}, children: [h('button', { type: 'button', key: 'a' }, 'Check it'), h('span', { key: 'b' }, 'Add to this slate')] } })
  await act(async () => root.render(h(ConversationPanel, { onClose() {}, composer }, 'Hello')))
  return { panel: host.querySelector('aside'), input, form: host.querySelector('form'), done: async () => { await act(async () => root.unmount()); host.remove() } }
}

test('Ask Slatebox on a phone: while words are typed the panel stands on the keyboard and its button is in sight', async () => {
  const view = Object.assign(new win.EventTarget(), { height: 844, offsetTop: 0 })
  Object.defineProperty(win, 'visualViewport', { value: view, configurable: true }); win.innerHeight = 844
  const media = win.matchMedia; win.matchMedia = (query) => ({ ...media(query), matches: /max-width:999/.test(query) })
  const on = await talk()
  on.panel.getBoundingClientRect = () => ({ bottom: 784 - (parseFloat(on.panel.style.bottom) || 0) })
  // Restated (chat that flows, 2026-12-26): what may be picked stands in the tray under the box, which scrolls by itself and is folded while words are typed.
  const tray = on.form.querySelector('[data-ask-tray]')
  assert.ok(tray.textContent.includes('Check it') && tray.textContent.includes('Add to this slate') && !tray.contains(on.input.current) && !tray.contains(on.form.querySelector('[data-ask-send]')), 'the box and its button are not in what scrolls')
  assert.equal(on.input.current.getAttribute('enterkeyhint'), 'send')
  const keys = async (height) => { view.height = height; await act(async () => { view.dispatchEvent(new win.Event('resize')); await new Promise((r) => setTimeout(r, 80)) }) }
  await act(async () => on.input.current.focus())
  await keys(508)
  assert.equal(on.panel.style.bottom, '276px')
  assert.equal(on.panel.style.maxHeight, '424px')
  assert.equal(on.panel.hasAttribute('data-over-keyboard'), true)
  absent(on.form, '[data-ask-tray]')
  assert.ok(on.form.querySelector('[data-ask-send]'))
  await keys(508) // the same again: it stays
  assert.equal(on.panel.style.bottom, '276px')
  await keys(844)
  assert.equal(on.panel.style.bottom, '')
  assert.equal(on.panel.hasAttribute('data-over-keyboard'), false)
  assert.ok(on.form.querySelector('[data-ask-tray]'), 'the tray is back with the keyboard gone')
  await on.done()
  // designs off: the same box (Restated (chat that flows, 2026-12-26): every slate has the one box, and it stands on the keyboard with it)
  settings.public.design.on = false
  const off = await talk()
  off.panel.getBoundingClientRect = () => ({ bottom: 784 })
  assert.equal(off.input.current.getAttribute('enterkeyhint'), 'send')
  await act(async () => off.input.current.focus())
  await keys(508)
  assert.deepEqual([off.panel.style.bottom, off.panel.style.maxHeight, off.panel.hasAttribute('data-over-keyboard')], ['276px', '424px', true])
  await off.done()
  settings.public.design.on = true; win.matchMedia = media
})

test('the small picture of a page is drawn in whatever font its words are in now, not only the fonts of the starters', async () => {
  const { default: StarterPage } = await import('../web/app/imports/ui/components/make/StarterPage.jsx')
  const note = (id, fontFamily) => ({ ids: [id], text: id, x: 0, y: 0, width: 200, height: 60, style: { fontFamily, fontSize: 40, foregroundColor: '#ff7a59' } })
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  await act(async () => root.render(React.createElement(StarterPage, { page: { shape: { id: 'invitation', width: 480, height: 672 }, notes: [note('Wren', 'Bungee'), note('Otis', 'Press Start 2P'), note('Knot', 'Anton'), note('Day', undefined)] } })))
  const family = (text) => [...host.querySelectorAll('div')].filter((el) => el.textContent === text).at(-1).style.fontFamily
  assert.match(family('Wren'), /^['"]?Bungee['"]?, Manrope, sans-serif$/)
  assert.match(family('Otis'), /^['"]Press Start 2P['"], Manrope, sans-serif$/)
  assert.match(family('Knot'), /^Anton, Impact/)
  assert.match(family('Day'), /^['"]?Manrope/)
  await act(async () => root.unmount()); host.remove()
})

// ---- a place that waits for a photo ----------------------------------------------------------------------------------------------
const place = { id: 'photo', slot: 'picture', text: 'Put your photo here', pageId: 'p', xPos: 0, yPos: 0, width: 400, height: 300, fontSize: 20, backgroundColor: '#48898c', opacity: 1, foregroundColor: '#1c1c1c' }
const PHOTO = '/files/biscuit.jpg'
for (const [where, props] of [['a phone', { mode: 'phone', simple: true }], ['a small screen', { mode: 'compact' }], ['a big screen', { mode: 'full' }]]) {
  test(`an empty place for a photo has its own Add photo in the bar on ${where}, first of all, and it opens the photos for that place`, async () => {
    const asked = [], heard = (event) => asked.push(event.detail)
    win.addEventListener(PHOTOS_EVENT, heard)
    const on = await bar(place, [], props), button = on.host.querySelector('[data-add-photo]')
    assert.ok(button, 'there is a button')
    assert.equal(button.textContent, 'Add photo')
    assert.ok(on.host.querySelector('.sb-style-bar button') === button, 'it is the first one')
    await on.tap(button)
    assert.deepEqual(asked.map(({ noteId }) => noteId), ['photo'])
    await on.done()
    // with a photo in it, on another note, on a locked one: none
    for (const other of [{ ...place, image: PHOTO }, { ...place, slot: undefined }, { ...place, isLocked: true }]) {
      const no = await bar(other, [], props)
      absent(no.host, '[data-add-photo]')
      await no.done()
    }
    win.removeEventListener(PHOTOS_EVENT, heard)
  })
}

// ---- Copy, to paste on any slate (components/clipboard) -----------------------------------------------------------------------------
test('a phone copies from the bar of a note, and from Style where the bar holds seven buttons already; a comment stays', async () => {
  const { CLIPBOARD_EVENT } = await import('../web/app/imports/ui/components/clipboard/clipboardBus.js')
  const asked = [], heard = (event) => asked.push(event.detail.what), phone = { mode: 'phone', simple: true, asks: true, onConnect() {} }
  win.addEventListener(CLIPBOARD_EVENT, heard)
  const names = (on) => [...on.host.querySelectorAll('.sb-phone-btn')].map((el) => el.textContent)
  const note = await bar({ ...words, pageId: undefined }, [], phone)
  assert.deepEqual(names(note), ['Text', 'Color', 'Style', 'Ask', 'Connect', 'Copy', 'Delete'])
  await note.press('Copy this note')
  assert.deepEqual(asked, ['copy'])
  await note.press('Style')
  assert.equal([...note.sheet().querySelectorAll('button')].some((el) => /^Copy/.test(el.textContent)), false, 'once is enough')
  await note.done()
  const photo = await bar({ ...words, pageId: undefined, image: PHOTO }, [], phone)
  assert.deepEqual(names(photo), ['Text', 'Color', 'Style', 'Replace', 'Ask', 'Connect', 'Delete'])
  await photo.press('Style')
  await photo.tap([...photo.sheet().querySelectorAll('button')].find((el) => el.textContent === 'Copy this note'))
  assert.deepEqual(asked, ['copy', 'copy'])
  assert.equal(photo.sheet(), null)
  await photo.done()
  const locked = await bar({ ...words, pageId: undefined, isLocked: true }, [], phone)
  assert.ok(names(locked).includes('Copy'), 'copying changes nothing here')
  await locked.done()
  const remark = await bar({ ...words, pageId: undefined, isComment: true }, [], phone)
  assert.equal(names(remark).includes('Copy'), false)
  await remark.done()
  win.removeEventListener(CLIPBOARD_EVENT, heard)
})
