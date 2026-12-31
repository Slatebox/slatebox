// An infographic's preview counts once it was sent to its person (ui/components/shownPreview.js): the page asks for it when
// somebody can look at it, and never for one that was canceled. The real pages, with React under jsdom; what the server does:
// meteor-owner-guards.test.mjs.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { none } from './dom-assert.mjs'
import { readFileSync } from 'node:fs'

const said = []
let answer = async () => ''
globalThis.__previewShown = (...call) => { said.push(call); return answer(...call) }
const module = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, format: 'module', shortCircuit: true })
// what Ask Slatebox itself brings along and this page does not use
const REST = { 'meteor/accounts-base': 'Accounts', 'meteor/service-configuration': 'ServiceConfiguration', 'meteor/oauth': 'OAuth', 'meteor/universe:i18n': 'i18n', 'meteor/ddp-client': 'DDP' }
registerHooks({ resolve: (spec, context, next) => (spec === 'meteor/meteor'
  ? module('const user = () => ({ _id: "u1" }); export const Meteor = { absoluteUrl: (path = "") => "http://localhost/" + path, loggingIn: () => false, callAsync: (...call) => globalThis.__previewShown(...call), settings: { public: {} }, userId: () => "u1", user, users: { findOne: user, find: () => ({ fetch: () => [] }) }, subscribe: () => ({ ready: () => true, stop() {} }), status: () => ({ connected: true }), startup() {}, connection: { _stream: { on() {} }, onReconnect: null }, isClient: true, isServer: false }')
  : spec === 'meteor/tracker' ? module('export const Tracker = { autorun: () => ({ stop() {} }), nonreactive: (fn) => fn(), Dependency: class { depend() {} changed() {} } }')
  : REST[spec] ? module(`const none = new Proxy(function () {}, { get: (_, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : none), apply: () => none }); export { none as ${REST[spec]}, none as default }`)
    : spec.startsWith('/imports/') ? next(`.${spec.slice(8)}`, { ...context, parentURL: new URL('../web/app/imports/index.js', import.meta.url).href })
      : next(spec, context)) })

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
win.HTMLElement.prototype.scrollIntoView = () => {}
win.ResizeObserver = win.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }
for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'Event', 'CustomEvent', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let hidden = false
Object.defineProperty(win.document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible'), configurable: true })
const look = (away) => { hidden = away; win.document.dispatchEvent(new win.Event('visibilitychange')) }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: shownPreview, dropCanvasPreview } = await import('../web/app/imports/ui/components/shownPreview.js')
const CHARGED = 'This preview was charged, whether you keep it or not.'
const READY = { id: 'p1', mode: 'draw', tellShown: true }
const TOLD = [['canvasConversation.shown', 'share1', 'p1']]

beforeEach(() => { said.length = 0; hidden = false; answer = async () => '' })
test.after(() => win.close())

const tick = () => new Promise((resolve) => { setTimeout(resolve, 5) })

test('a preview is asked for once somebody can look at it, and comes with the words when that charged it; any other answer is as it is', async () => {
  answer = async () => ({ id: 'p1', labels: ['Bread'], charged: CHARGED })
  assert.deepEqual(await shownPreview('share1', READY), { id: 'p1', labels: ['Bread'], charged: CHARGED })
  assert.deepEqual(said, TOLD)
  // an ordinary drawing, a reply, nothing at all: the server is not asked
  for (const other of [{ id: 'p2', labels: [] }, { reply: 'Hello' }, null]) assert.equal(await shownPreview('share1', other), other)
  assert.deepEqual(said, TOLD)
})

test('one that was canceled, or whose tab nobody looks at, is never asked for', async () => {
  // canceled while it was prepared
  assert.equal(await shownPreview('share1', READY, { here: () => false }), READY)
  // a tab in the background: not until it is looked at
  look(true)
  answer = async () => ({ id: 'p1' })
  const waits = shownPreview('share1', READY)
  await tick()
  assert.deepEqual(said, [])
  look(false)
  assert.deepEqual([await waits, said], [{ id: 'p1' }, TOLD])
  // canceled there, or the page left there: it stops waiting
  said.length = 0
  look(true)
  let here = true
  const left = shownPreview('share1', READY, { here: () => here })
  await tick()
  here = false
  assert.equal(await left, READY)
  // a voice session hears of it at once, whoever looks
  assert.deepEqual([await shownPreview('share1', READY, { aloud: true }), said], [{ id: 'p1' }, TOLD])
})

test('one the server could not send is dropped, and its reason is said; a Discard is for the conversation\'s own only', async () => {
  answer = async (method) => { if (method === 'canvasConversation.shown') throw new Error('gone'); return true }
  await assert.rejects(shownPreview('share1', READY), /gone/)
  assert.deepEqual(said, [...TOLD, ['canvasConversation.discard', 'share1', 'p1']])
  dropCanvasPreview('share1', 'nativeCanvas', 'p1')
  dropCanvasPreview('share1', 'canvasConversation', undefined)
  assert.equal(said.length, 2)
})

test('Ask Slatebox itself: Cancel while a preview is prepared tells the server to drop it and never asks for it; one that is asked for is drawn, and its words stand beside Keep, out of what scrolls', async (t) => {
  globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'u1', user: () => ({ _id: 'u1' }), subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => ({}) }
  const waiting = []
  answer = async (method, _shareId, id) => {
    if (method === 'canvasConversation.preview') return new Promise((resolve) => { waiting.push(resolve) })
    if (method === 'canvasConversation.shown') { assert.equal(id, 'p2'); return { ...MADE(id), charged: CHARGED } }
    return {}
  }
  const { MemoryRouter } = await import('app:react-router')
  const { default: Conversation } = await import('../web/app/imports/ui/components/NativeCanvasConversation.jsx')
  const at = win.document.body.appendChild(win.document.createElement('div')), root = createRoot(at)
  t.after(() => act(async () => root.unmount()))
  const settle = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((resolve) => { setTimeout(resolve, 5) }) })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(Conversation, { shareId: 'share1', canEdit: true, board: { nodes: [{ options: { id: 'a', text: 'First' } }], options: {} }, readNodes: () => '[]', onClose() {}, onKeep() {}, onPreview() {} }))))
  await settle()
  const box = () => at.querySelector('textarea[aria-label="Message Slatebox"]')
  const press = async (name) => { const button = [...at.querySelectorAll('button')].find((b) => b.textContent.trim() === name || b.getAttribute('aria-label') === name); assert.ok(button, name); await act(async () => button.click()); await settle() }
  const ask = async (words) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box(), words)
      box().dispatchEvent(new win.Event('input', { bubbles: true }))
    })
    await act(async () => box().closest('form').requestSubmit())
    await settle()
  }
  const seen = (...names) => said.filter(([method]) => names.includes(method)).map(([method, , id]) => [method, id])
  const MADE = (id) => ({ id, mode: 'draw', format: 'drawing', provider: 'ai', labels: ['An infographic'], links: 0, warnings: [], calls: [] })
  const ready = (id) => ({ id, mode: 'draw', format: 'drawing', provider: 'ai', tellShown: true })
  await ask('Make an infographic about a lantern walk')
  assert.equal(waiting.length, 1, at.textContent)
  await press('Stop')
  waiting[0](ready('p1'))
  await settle()
  assert.deepEqual(seen('canvasConversation.shown', 'canvasConversation.discard'), [['canvasConversation.discard', 'p1']])
  assert.ok(!at.querySelector('[data-preview-charged]'))
  await ask('Make an infographic about a lantern walk')
  waiting[1](ready('p2'))
  await settle()
  assert.deepEqual(seen('canvasConversation.shown'), [['canvasConversation.shown', 'p2']])
  const line = at.querySelector('[data-preview-charged]')
  assert.equal(line?.textContent, CHARGED)
  // on a phone the talk is a few lines high: the line stands with Keep and Discard, stuck to its lower edge, once
  const row = line.parentElement
  assert.equal(win.getComputedStyle(row).position, 'sticky')
  assert.deepEqual([...row.querySelectorAll('[data-keep-row] button')].map((button) => button.textContent.trim()).slice(0, 2), ['Keep changes', 'Discard preview'])
  assert.equal(at.querySelectorAll('[data-preview-charged]').length, 1)
  await press('Discard preview')
  assert.deepEqual(seen('canvasConversation.shown', 'canvasConversation.discard').at(-1), ['canvasConversation.discard', 'p2'])
  assert.ok(!at.querySelector('[data-preview-charged]'))
})

test('Ask Slatebox itself: whoever goes to another page while a preview is prepared never sees it, so it is dropped and not asked for; an answer in words still waits for them', async () => {
  globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'u1', user: () => ({ _id: 'u1' }), subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => ({}) }
  const waiting = []
  answer = async (method) => (method === 'canvasConversation.preview' ? new Promise((resolve) => { waiting.push(resolve) }) : {})
  const { MemoryRouter } = await import('app:react-router')
  const { default: Conversation } = await import('../web/app/imports/ui/components/NativeCanvasConversation.jsx')
  const at = win.document.body.appendChild(win.document.createElement('div')), root = createRoot(at)
  const settle = () => act(async () => { for (let i = 0; i < 20; i++) await tick() })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(Conversation, { shareId: 'share1', canEdit: true, board: { nodes: [{ options: { id: 'a', text: 'First' } }], options: {} }, readNodes: () => '[]', onClose() {}, onKeep() {}, onPreview() {} }))))
  await settle()
  const box = at.querySelector('textarea[aria-label="Message Slatebox"]')
  await act(async () => {
    Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box, 'Make an infographic about a lantern walk')
    box.dispatchEvent(new win.Event('input', { bubbles: true }))
  })
  await act(async () => box.closest('form').requestSubmit())
  await settle()
  assert.equal(waiting.length, 1, at.textContent)
  win.history.pushState({}, '', '/slates')
  await act(async () => root.unmount())
  waiting[0]({ id: 'p1', mode: 'draw', format: 'drawing', provider: 'ai', tellShown: true })
  await settle()
  assert.deepEqual(said.filter(([method]) => /\.(shown|discard)$/.test(method)).map(([method, , id]) => [method, id]), [['canvasConversation.discard', 'p1']])
  // words are kept in the conversation on this device, for when they come back
  win.history.pushState({}, '', '/canvas/share1')
  const again = createRoot(at)
  await act(async () => again.render(React.createElement(MemoryRouter, null, React.createElement(Conversation, { shareId: 'share1', canEdit: true, board: { nodes: [{ options: { id: 'a', text: 'First' } }], options: {} }, readNodes: () => '[]', onClose() {}, onKeep() {}, onPreview() {} }))))
  await settle()
  const second = at.querySelector('textarea[aria-label="Message Slatebox"]')
  await act(async () => {
    Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(second, 'What is a lantern walk?')
    second.dispatchEvent(new win.Event('input', { bubbles: true }))
  })
  await act(async () => second.closest('form').requestSubmit())
  await settle()
  win.history.pushState({}, '', '/slates')
  await act(async () => again.unmount())
  waiting[1]({ reply: 'A walk at dusk with paper lanterns.' })
  await settle()
  assert.match(win.localStorage.getItem('slatebox:native-chat:u1:share1') ?? '', /A walk at dusk with paper lanterns\./)
})

// An empty slate of theirs (useLanded.jsx landNow): the server sends the empty sheet alone, and what it was made of comes with the save.
const ON_ITS_WAY = { id: 'p1', mode: 'draw', format: 'drawing', provider: 'ai', labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [], lands: true, counts: true,
  picker: { content: { title: 'A lantern walk' } }, canvas: { nodes: [{ options: { id: 'page', text: '', xPos: 0, yPos: 0, width: 800, height: 1200 } }], links: [] } }
const WHOLE = { id: 'p1', mode: 'draw', format: 'drawing', provider: 'ai', labels: ['Lanterns'], links: 0, warnings: [], calls: [], canvas: { nodes: [{ options: { id: 'n1', text: 'Lanterns', xPos: 0, yPos: 0, width: 80, height: 80 } }], links: [] }, charged: CHARGED }
for (const [what, land, shown, expected] of [
  ['on the slate: said so, with nothing to keep and no preview asked for', async () => ({ landed: { revisions: [1], nativeConversationRevision: 1 } }), null, { says: /Drew an infographic: A lantern walk\./, keep: false }],
  ['somebody has something there by now: it is seen, and says that it was charged', async () => ({ waits: { ...READY } }), async () => WHOLE, { keep: true }],
  ['it could not be saved: it is seen and waits', async () => { throw Object.assign(new Error('away'), { error: 'unavailable', reason: 'The change could not be prepared. Try again.' }) }, async () => WHOLE, { keep: true }],
  ['neither saved nor there any more: no empty sheet to keep', async () => { throw Object.assign(new Error('away'), { error: 'unavailable', reason: 'The change could not be prepared. Try again.' }) }, async () => { throw Object.assign(new Error('gone'), { error: 'stale' }) }, { says: /could not be prepared/, keep: false }],
]) {
  test(`Ask Slatebox itself, an infographic for an empty slate, ${what}`, async (t) => {
    globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'u1', user: () => ({ _id: 'u1' }), subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => ({}) }
    win.localStorage.clear(); win.sessionStorage.clear()
    answer = async (method) => (method.endsWith('.preview') ? { ...ON_ITS_WAY } : method.endsWith('.land') ? land() : method.endsWith('.shown') ? shown() : {})
    const { MemoryRouter } = await import('app:react-router')
    const { default: Conversation } = await import('../web/app/imports/ui/components/NativeCanvasConversation.jsx')
    const at = win.document.body.appendChild(win.document.createElement('div')), root = createRoot(at)
    t.after(() => act(async () => root.unmount()))
    const settle = () => act(async () => { for (let i = 0; i < 30; i++) await tick() })
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(Conversation, { shareId: 'share1', canEdit: true, board: { nodes: [], options: {} }, readNodes: () => '[]', onClose() {}, onKeep() {}, onPreview() {} }))))
    await settle()
    const box = at.querySelector('textarea[aria-label="Message Slatebox"]')
    await act(async () => {
      Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box, 'Make an infographic about a lantern walk')
      box.dispatchEvent(new win.Event('input', { bubbles: true }))
    })
    await act(async () => box.closest('form').requestSubmit())
    await settle()
    assert.ok(said.some(([method]) => method.endsWith('.land')), at.textContent)
    assert.equal(said.filter(([method]) => method.endsWith('.shown')).length, shown ? 1 : 0)
    if (expected.says) assert.match(at.textContent, expected.says)
    assert.equal([...at.querySelectorAll('button')].some((button) => button.textContent.trim() === 'Keep changes'), expected.keep)
    assert.equal(at.querySelector('[data-preview-charged]')?.textContent ?? null, expected.keep ? CHARGED : null)
  })
}

test('both conversations drop what comes after a Cancel, before it is asked for and after', () => {
  const read = (path) => readFileSync(new URL(`../web/app/imports/ui/components/${path}`, import.meta.url), 'utf8')
  const native = read('NativeCanvasConversation.jsx'), board = read('workshop/WorkshopConversation.jsx')
  const inOrder = (source, ...parts) => parts.reduce((from, part) => { const at = source.indexOf(part, from); assert.ok(at >= 0, part); return at }, 0)
  inOrder(native, "let given=under?.answer", "const answering=given ?? withPreview(", "if(await hand.overtaken(going)) return null", "const ready=await answering", 'if(turn!==asked.current) {dropPreview(via,ready?.id);return null}', 'const answer=withLeft(await shownPreview(shareId,ready,{here:()=>turn===asked.current && !left.current,aloud:outside}))', 'if(turn!==asked.current || (left.current && ready?.tellShown)) {dropPreview(via,ready?.id);return null}', 'return answer', 'let res=await ask(seen)\n      if(!res) return\n', 'res=await askUsual(out.unfit)\n        if(!res) return\n', 'if(turn!==asked.current) {dropPreview(via,res.id);return}', 'setDraft({...res,message,via')
  // (a design that does not fit is asked for once more, the usual way: through the same function, so a Cancel ends that one too)
  assert.match(native, /const askUsual=unfit=>ask\(\{/)
  assert.deepEqual([native.split('askUsual(').length - 1, native.split('res=await askUsual(out.unfit)\n        if(!res) return\n').length - 1], [2, 2])
  assert.equal(native.match(/given \?\? withPreview\(shareId,changes \? revising : null/g).length, 1)
  assert.match(native, /const dropPreview=\(via,id\)=>dropCanvasPreview\(shareId,via,id\)/)
  inOrder(board, "const answer = viaAgent(under ? under.answer : withPreview(", 'const ready = await answer', 'const draft = await shownPreview(shareId, ready, {', 'if (draft?.tellShown) return { drawing: { ...draft, via } }')
  inOrder(board, 'if (!mounted.current || turn !== asked.current) {', 'dropCanvasPreview(shareId, proposal?.drawing?.via, proposal?.drawing?.id)', 'setDrawing({ ...proposal.drawing')
  assert.match(board, /function discardDrawing\(\) \{[^}]*dropCanvasPreview\(shareId, drawing\.via, drawing\.id\)/)
  // one place asks for a preview
  for (const source of [native, board]) assert.ok(!source.includes('canvasConversation.shown'))
})
