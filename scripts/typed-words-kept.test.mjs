// Words typed on a slate are kept however their box closes (everyday walk, 2026-12-24: a tap beside a phone's "Edit text"
// sheet threw the typed words away; only Save kept them). The app's own components, React and MUI, in jsdom:
//   - the phone's Edit text sheet: Save, Close, Escape, a tap beside it (the selection goes, the bar with it), the page
//     closed or left (Back) each put the words on the note it was opened on, once; Cancel leaves them out;
//   - a sheet nobody typed in writes nothing, whatever others wrote on the note meanwhile;
//   - Back, with the real engine: what is sent before the slate is taken down has the words of the sheet, of a note open for
//     writing on the canvas, and of a line's label still waiting for the next letter.
// The page that must close the note itself (the right to edit ended): access-ended.test.mjs.
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { none, present } from './dom-assert.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/canvas/s1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'KeyboardEvent', 'MouseEvent', 'localStorage', 'sessionStorage', 'location']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.addEventListener = win.addEventListener.bind(win)
globalThis.removeEventListener = win.removeEventListener.bind(win)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
// what the engine measures
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.DOMParser = win.DOMParser
win.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 })
win.SVGElement.prototype.getComputedTextLength = () => 50
win.Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 })
for (const [side, size] of [['clientWidth', 800], ['clientHeight', 600]]) Object.defineProperty(win.Element.prototype, side, { configurable: true, get: () => size })
win.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })

globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async () => ({ savedAt: 1 }),
}

const { default: React } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: PhoneTextSheet } = await import('../web/app/imports/ui/components/stylebar/PhoneTextSheet.jsx')
const { takePhoneText } = await import('../web/app/imports/api/client/phone-text.mjs')
const { closeTextBox, createLeaveSaves, listenForLeave, sayLeaving } = await import('../web/app/imports/api/common/leave-save.mjs')
const h = React.createElement
const source = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')

let root = null
after(async () => { if (root) await act(async () => root.unmount()); win.close() })

/** The sheet over a note, as NoteBar shows it: `kept` what it put on the note, `closed` how often it asked to go. */
async function sheet(props = {}) {
  if (root) await act(async () => root.unmount())
  root = createRoot(document.getElementById('root'))
  const seen = { kept: [], closed: 0 }
  const draw = (more = {}) => act(async () => root.render(h(PhoneTextSheet, { text: 'olga’s note', noteId: 'n1',
    onSave: (words) => seen.kept.push(words), onClose: () => { seen.closed += 1; root.render(null) }, ...props, ...more })))
  await draw()
  return { ...seen, seen, draw, gone: () => act(async () => root.render(null)) }
}
const box = () => document.querySelector('.sb-text-sheet textarea')
async function type(words) {
  const set = Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set
  await act(async () => { set.call(box(), words); box().dispatchEvent(new win.Event('input', { bubbles: true })) })
}
const press = (selector) => act(async () => document.querySelector(selector).click())

test('a tap beside the sheet, Close, Escape and Save each keep the typed words, once', async () => {
  const ways = {
    'a tap beside it': (s) => s.gone(),
    Close: () => press('.sb-sheet-close'),
    Escape: () => act(async () => box().dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))),
    Save: () => press('[data-text-save]'),
  }
  for (const [way, go] of Object.entries(ways)) {
    const s = await sheet()
    await type('changed on a phone')
    await go(s)
    none(box(), way)
    assert.deepEqual(s.seen.kept, ['changed on a phone'], way)
  }
})

test('Cancel leaves the typed words out', async () => {
  const s = await sheet()
  await type('changed on a phone')
  await press('.sb-text-sheet-actions .sb-quiet')
  none(box())
  assert.deepEqual(s.seen.kept, [])
})

test('a sheet nobody typed in writes nothing, and never puts the old words back over a teammate’s', async () => {
  const s = await sheet()
  await s.draw({ text: 'Ben changed it meanwhile' })
  await press('[data-text-save]')
  assert.deepEqual(s.seen.kept, [])
})

test('the words go on the note the sheet was opened on, whatever is selected by then', async () => {
  const s = await sheet()
  await type('for the first note')
  const other = []
  await s.draw({ text: 'another note', noteId: 'n2', onSave: (words) => other.push(words) })
  await s.gone()
  assert.deepEqual([s.seen.kept, other], [['for the first note'], []])
})

test('the page itself goes: the words are on the note before the page sends what waits, and in what it sends', async () => {
  // Chromium calls a window's pagehide listeners in the order they were added, whether they capture or not; jsdom calls the
  // capturing ones first. Here they run as in the browser (2026-12-24: 11 of 11 reloads sent the slate without the words).
  const { addEventListener } = win
  win.addEventListener = (type, listener, options) => addEventListener.call(win, type, listener, type === 'pagehide' ? false : options)
  const note = { text: 'olga’s note' }
  const posted = []
  const saves = createLeaveSaves({ post: (text) => posted.push(JSON.parse(text).input.words) })
  saves.watch('slate:s1', () => ({ method: 'slates.update', input: { words: note.text } }))
  // the canvas's leave save listens from the page's first load, long before a sheet opens
  sayLeaving(win)
  const stop = listenForLeave(win, () => saves.leave())
  try {
    const s = await sheet({ onSave: (words) => { note.text = words } })
    await type('typed, then the tab closed')
    await act(async () => win.dispatchEvent(new win.Event('pagehide')))
    none(box())
    assert.deepEqual(posted, ['typed, then the tab closed'])
    // the page comes back as it was left (Back again): a sheet that has gone has no more to say
    await s.gone()
    note.text = 'Ben changed it meanwhile'
    await act(async () => win.dispatchEvent(new win.Event('pagehide')))
    assert.equal(note.text, 'Ben changed it meanwhile')
  } finally { stop(); win.addEventListener = addEventListener }
})

test('the phone\'s app goes to the background with the sheet open: the words are sent, and the writing goes on', async () => {
  const note = { text: 'olga’s note' }
  const posted = []
  const saves = createLeaveSaves({ post: (text) => posted.push(JSON.parse(text).input.words) })
  saves.watch('slate:s1', () => (note.text === posted.at(-1) || note.text === 'olga’s note' && !posted.length ? null : { method: 'slates.update', input: { words: note.text } }))
  sayLeaving(win)
  const stop = listenForLeave(win, () => saves.leave())
  const look = (state) => act(async () => { Object.defineProperty(win.document, 'visibilityState', { value: state, configurable: true }); win.document.dispatchEvent(new win.Event('visibilitychange')) })
  const kept = []
  const onSave = (words) => { kept.push(words); note.text = words }
  try {
    await sheet({ onSave })
    await look('hidden'); await look('visible')
    assert.deepEqual([kept, posted], [[], []], 'nothing typed, nothing written')
    await type('typed, then a call came in')
    await look('hidden')
    assert.deepEqual([kept, posted], [['typed, then a call came in'], ['typed, then a call came in']])
    present(document, '.sb-text-sheet textarea', 'the sheet stays open')
    assert.equal(box().value, 'typed, then a call came in')
    await look('visible'); await look('hidden'); await look('visible')
    assert.equal(kept.length, 1, 'the same words are written once')
    await type('typed, then a call came in, and more')
    await press('[data-text-save]')
    assert.deepEqual(kept, ['typed, then a call came in', 'typed, then a call came in, and more'])
    // Cancel still leaves the typed words out, those already stored too
    Object.assign(note, { text: 'olga’s note' }); kept.length = 0
    await sheet({ onSave })
    await type('no, not this'); await look('hidden'); await look('visible')
    await press('.sb-text-sheet-actions .sb-quiet')
    assert.deepEqual([kept, note.text], [['no, not this', 'olga’s note'], 'olga’s note'])
  } finally { stop(); await look('visible') }
})

test('a page that closes the note itself takes the words, and the sheet keeps nothing after it', async () => {
  const s = await sheet()
  assert.equal(takePhoneText(), null, 'nothing typed')
  const again = await sheet()
  await type('no right to edit any more')
  assert.deepEqual(takePhoneText(), { id: 'n1', text: 'no right to edit any more' })
  await again.gone()
  assert.deepEqual([s.seen.kept, again.seen.kept], [[], []])
  assert.equal(takePhoneText(), null, 'no sheet, no words')
})

const { Slatebox } = await import('slateboxjs')
const { leaveSaveOf, rememberSaveBase } = await import('../web/app/imports/api/client/saveSlateLite.js')
const { default: LineBar } = await import('../web/app/imports/ui/components/stylebar/LineBar.jsx')

/**
 * A slate of the real engine, and its page going as Canvas.jsx goes (Back): `Bar` is what stands on the page, `before` what is
 * done on it. Answers what was sent before the slate was taken down: each changed note, what of it, and its words.
 */
async function back(t, Bar, before) {
  const place = document.body.appendChild(document.createElement('div'))
  place.id = `canvas${Math.random().toString(36).slice(2)}`
  const note = (id, text, xPos, lines = []) => ({ options: { id, text, xPos, yPos: 40, width: 120, height: 60 },
    relationships: { associations: lines.map((childId) => ({ id: `${id}-${childId}`, parentId: id, childId, isActive: true })) } })
  const slate = await new Slatebox.slate({ container: place.id, id: 's1' }, {}).init()
  t.after(() => place.remove())
  await slate.loadJSON(JSON.stringify({ options: { id: 's1', name: 'Plan' }, nodes: [note('n1', 'olga’s note', 40, ['n2']), note('n2', 'written by Ben', 240)] }))
  slate.shareId = 'sh1'
  slate.v2.collab.send = () => {}
  rememberSaveBase(slate)
  const seen = { request: null, taken: 0 }
  const Page = () => {
    React.useLayoutEffect(() => () => closeTextBox(document), [])
    React.useEffect(() => () => { seen.request = leaveSaveOf({ slate, routeKey: 'sh1' }); slate.destroy(); seen.taken += 1 }, [])
    return Bar ? h(Bar, { slate }) : null
  }
  if (root) await act(async () => root.unmount())
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(h(Page)))
  await before(slate)
  await act(async () => { root.unmount(); root = null })
  assert.equal(seen.taken, 1)
  assert.deepEqual(seen.request?.input.patch.removed ?? [], [], 'no note is taken away')
  return (seen.request?.input.patch.changed ?? []).map(({ id, paths, note: sent }) => ({ id, paths, text: sent.options.text }))
}

test('Back with the Edit text sheet open: its words are in what is sent before the slate is taken down', async (t) => {
  const Sheet = ({ slate }) => h(PhoneTextSheet, { text: 'olga’s note', noteId: 'n1', onClose() {},
    onSave: (text) => slate.collab.invoke([{ type: 'onNodeTextChanged', data: { id: 'n1', text } }]) })
  assert.deepEqual(await back(t, Sheet, () => type('typed, then Back')), [{ id: 'n1', paths: ['options.text'], text: 'typed, then Back' }])
})

test('Back while writing in a note on the canvas: the same', async (t) => {
  const sent = await back(t, null, (slate) => {
    slate.v2.nodes.one('n1').editor.startInline()
    document.querySelector('.sb-inline-editor').textContent = 'on a computer, then Back'
    assert.ok(document.activeElement.classList.contains('sb-inline-editor'))
  })
  assert.deepEqual(sent, [{ id: 'n1', paths: ['options.text'], text: 'on a computer, then Back' }])
})

test('Back a moment after typing a line’s label: the same, and once', async (t) => {
  const out = []
  const layer = document.body.appendChild(document.createElement('div'))
  const rect = { left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 }
  const Bar = ({ slate }) => h(LineBar, { slate, mode: 'phone', layer, barRef: { current: null }, noteRect: rect,
    line: { association: { id: 'n1-n2', parentId: 'n1', childId: 'n2', lineOptions: {} }, node: { id: 'n1', options: { id: 'n1' } } },
    sendLine: (pkg) => { out.push(slate.v2._destroyed ? 'too late' : pkg) } })
  await back(t, Bar, async () => {
    await press('.sb-style-bar button[aria-label="Label"]')
    present(document, '#sb-pop-line-label input')
    const input = document.querySelector('#sb-pop-line-label input')
    const set = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set
    await act(async () => { set.call(input, 'depends on'); input.dispatchEvent(new win.Event('input', { bubbles: true })) })
    assert.equal(out.length, 0, 'it waits for the next letter')
  })
  assert.equal(out.length, 1)
  assert.match(JSON.stringify(out[0]), /depends on/)
  await new Promise((resolve) => setTimeout(resolve, 450))
  assert.equal(out.length, 1, 'once')
})

test('the canvas goes as the page above does, and a note taken away takes no words', () => {
  const canvas = source('ui/pages/Canvas.jsx')
  assert.match(canvas, /\n  React\.useLayoutEffect\(\(\) => \(\) => closeTextBox\(document\), \[\]\)\n/)
  // the words are sent, then the slate is taken down: by an effect's end, which React runs after every layout effect's
  const [sent, down] = [canvas.indexOf('flushLeave(leaveKeyOf(slate.current))'), canvas.lastIndexOf('slate.current?.destroy?.()')]
  assert.ok(sent > 0 && down > sent && canvas.lastIndexOf('useEffect(', sent) > canvas.lastIndexOf('useLayoutEffect(', sent))
  // a save still on its way then: its page has no slate to go on with
  assert.match(canvas, /if \(!slate\.current\) return\n[^\n]*prior to getting here/)
  assert.match(source('ui/components/stylebar/NoteBar.jsx'), /engine\.getNode\(nodes\[0\]\.id\)\) saveText\(words\)/)
})
