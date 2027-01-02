// The files of a message in its box (useChatFiles), drawn: a message that does not go has its files with its words again, also when
// another page's box took it over; words copied with a picture of them are words; and /new takes a file wherever it is let go.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/chat-files-box-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { none } from './dom-assert.mjs'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

// the road to the server, answered here
registerHooks({ resolve: (specifier, context, next) => (/api\/client\/chatFiles\.js$/.test(specifier) ? { url: 'data:text/javascript,' + encodeURIComponent('export const attachFile = (...args) => globalThis.__attach(...args); export const removeAttachment = () => {}'), shortCircuit: true } : next(specifier, context)) })
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/new', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'MutationObserver'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
win.HTMLFormElement.prototype.requestSubmit = function () { this.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })) }
let made = 0
globalThis.URL.createObjectURL = () => `blob:${made += 1}`
globalThis.URL.revokeObjectURL = () => {}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
process.env.SLATEBOX_DESIGN = '1'
const calls = [], answers = {}
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'ada', user: () => ({ _id: 'ada', profile: { name: 'Ada' } }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, ...args) => { calls.push([name, ...args]); return answers[name]?.(...args) } }

const React = (await import('app:react')).default
const { act, useRef, useState } = React
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const { default: useChatFiles } = await import('../web/app/imports/ui/components/useChatFiles.js')
const { default: MakeBox } = await import('../web/app/imports/ui/components/make/MakeBox.jsx')
const { default: useStartTalk } = await import('../web/app/imports/ui/components/start/useStartTalk.js')
const h = React.createElement
const mount = async (node) => {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  await act(async () => root.render(node))
  return { host, find: (q) => host.querySelector(q), draw: (next) => act(async () => root.render(next)), done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const tick = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 5) }) })
const file = (name, type = 'application/pdf') => ({ name, type, size: 40 })
const refused = (code, message) => Object.assign(new Error(message), { code, message })
/** A box of its own: what is in it is read from `out`. */
const Box = ({ out, use = {} }) => { out.now = useChatFiles(use); return null }
const seen = (out) => out.now.items.map(({ name, state }) => `${name} ${state}`)

test('a message handed to another page has its files in that page\'s box when it does not go', async () => {
  const door = {}, slate = {}, first = await mount(h(Box, { out: door })), second = await mount(h(Box, { out: slate, use: { shareId: 'share1' } }))
  const roads = {}
  globalThis.__attach = (one, { shareId }) => new Promise((resolve, reject) => { roads[one.name] = { resolve, reject, shareId } })
  await act(async () => door.now.add([file('list.pdf'), file('hill.png', 'image/png')]))
  await tick()
  let batch
  await act(async () => { batch = door.now.take() })
  await first.done()
  await act(async () => { roads['hill.png'].resolve({ id: 'att_2' }); roads['list.pdf'].reject(refused('not-sent', 'list.pdf did not go')) })
  assert.equal(await batch.ready().catch(() => 'failed'), 'failed')
  assert.deepEqual(batch.missing(), ['list.pdf', ''], 'the one that did not go up, not both')
  await act(async () => batch.back(slate.now))
  assert.deepEqual(seen(slate), ['list.pdf failed', 'hill.png ready'])
  assert.notEqual(slate.now.items[1].picture, null)
  // tried again there, it goes up for that slate, and with the message
  await act(async () => slate.now.retry(slate.now.items[0].key))
  await tick()
  assert.equal(roads['list.pdf'].shareId, 'share1')
  await act(async () => roads['list.pdf'].resolve({ id: 'att_1' }))
  assert.deepEqual(seen(slate), ['list.pdf ready', 'hill.png ready'])
  await act(async () => { batch = slate.now.take() })
  assert.deepEqual((await batch.ready()).map(({ id }) => id), ['att_1', 'att_2'])
  await second.done()
})

test('a file taken back while it is on its way is still on its way; one that can never be taken is said of, and stays away', async () => {
  const out = {}, page = await mount(h(Box, { out }))
  let road
  globalThis.__attach = () => new Promise((resolve, reject) => { road = { resolve, reject } })
  await act(async () => out.now.add([file('list.pdf')]))
  await tick()
  let batch
  await act(async () => { batch = out.now.take() })
  await act(async () => batch.back())
  assert.deepEqual(seen(out), ['list.pdf going'])
  await act(async () => { batch = out.now.take() })
  await act(async () => road.reject(refused('file-locked', '"list.pdf" is locked with a password. Save a copy without one, then attach that.')))
  await batch.ready().catch(() => {})
  await act(async () => batch.back())
  assert.deepEqual(seen(out), [])
  assert.equal(batch.missing()[1], '"list.pdf" is locked with a password. Save a copy without one, then attach that.')
  assert.equal(out.now.error, '', 'the talk says it, once')
  await page.done()
})

test('an answer in the start talk that fails gives the file back with the words', async () => {
  globalThis.__attach = async () => ({ id: 'att_1', name: 'list.pdf', kind: 'document' })
  answers['start.interview.turn'] = async () => { throw Object.assign(new Error('no'), { error: 'unavailable', reason: 'The agent could not answer.' }) }
  const out = {}, Talk = () => { out.talk = useStartTalk({ shareId: 'share1', brief: '', onBuilt() {}, typing: false }); out.now = useChatFiles({ shareId: 'share1' }); return null }
  const page = await mount(h(Talk))
  await act(async () => out.now.add([file('list.pdf')]))
  await tick()
  let batch, ok
  await act(async () => { batch = out.now.take() })
  assert.deepEqual(seen(out), [])
  await act(async () => { ok = await out.talk.send('it is all in here', { batch }) })
  assert.equal(ok, false)
  assert.deepEqual(seen(out), ['list.pdf ready'])
  await page.done()
})

test('the start talk writes nothing more once its person signs out, also when an answer comes after', async () => {
  const { forgetWordsHere, wordsBack } = await import('../web/app/imports/api/common/clear-browser-storage.mjs'), kept = () => localStorage.getItem('slatebox.startTalk.share2')
  localStorage.removeItem('slatebox.startTalk.share2')
  let answer
  answers['start.interview.turn'] = () => new Promise((resolve) => { answer = () => resolve({ reply: 'Who is the letter for?' }) })
  const out = {}, Talk = () => { out.talk = useStartTalk({ shareId: 'share2', brief: '', onBuilt() {}, typing: false }); return null }
  const page = await mount(h(Talk))
  let sent
  await act(async () => { sent = out.talk.send('the letter to Mrs. Hill') })
  assert.match(kept(), /Mrs\. Hill/, 'kept while they are here')
  // Sign out clears the browser while the page still stands and the answer is on its way
  forgetWordsHere({ local: localStorage, session: sessionStorage, userId: 'ada', everyone: true })
  assert.equal(kept(), null)
  await act(async () => { answer(); await sent })
  assert.equal(out.talk.turns.at(-1).content, 'Who is the letter for?', 'the answer did come')
  assert.equal(kept(), null, 'and none of it is written for whoever sits here next')
  await page.done()
  wordsBack('ada')
})

/** The box under "What should we make?" with a file, as /new has it. */
const Make = ({ got, items = [], made = [], over = false }) => {
  const input = useRef(null), [text, setText] = useState('a newsletter')
  return h(MemoryRouter, null, h(MakeBox, { text, onText: setText, inputRef: input, ready: true, over, onSubmit: () => made.push(text), onClear() {}, files: { items, error: '', accept: '.pdf', add: (list) => got.push(...list.map(({ name }) => name)), remove() {}, retry() {} } }))
}
test('/new: words copied with a picture of them are words, a picture alone is a file, and nothing is made without a file that did not go up', async () => {
  const got = [], made = [], page = await mount(h(Make, { got, made }))
  const paste = (words, list) => Object.assign(new win.Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { files: list, getData: () => words } })
  const box = page.find('textarea'), events = [paste('Our winter services', [file('image.png', 'image/png')]), paste('', [file('shot.png', 'image/png')])]
  for (const event of events) await act(async () => { box.dispatchEvent(event) })
  assert.deepEqual(got, ['shot.png'])
  assert.deepEqual(events.map(({ defaultPrevented }) => defaultPrevented), [false, true])
  const enter = () => act(async () => { page.find('textarea').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
  await page.draw(h(Make, { got, made, items: [{ key: '1', name: 'list.pdf', size: 1, share: 1, state: 'failed', picture: null }] }))
  await enter()
  assert.deepEqual(made, [])
  assert.equal(page.find('[role=alert]').textContent, 'list.pdf didn’t upload. Try again, or remove it.')
  await page.draw(h(Make, { got, made }))
  await enter()
  assert.deepEqual(made, ['a newsletter'])
  await page.draw(h(Make, { got, made, over: true }))
  assert.match(page.find('[data-drop-here]').textContent, /Drop it here/)
  await page.done()
})
test('/new: a file let go anywhere on the page is taken, and never opened by the browser in its place', async () => {
  const { default: DoorPage } = await import('../web/app/imports/ui/components/make/DoorPage.jsx')
  globalThis.__attach = async () => ({ id: 'att_1' })
  const page = await mount(h(MemoryRouter, null, h(DoorPage, { search: '', text: '', setText() {}, act: {}, live: { onOpen() {}, sx: {} }, onLibrary() {} })))
  const event = (name) => Object.assign(new win.Event(name, { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files: [file('list.pdf')] } })
  const over = event('dragover'), drop = event('drop')
  await act(async () => { page.find('h1').dispatchEvent(over) })
  assert.equal(over.defaultPrevented, true)
  assert.ok(page.find('[data-drop-here]'), 'where it goes is shown')
  await act(async () => { page.find('h1').dispatchEvent(drop) })
  await tick()
  assert.equal(drop.defaultPrevented, true)
  none(page.find('[data-drop-here]'))
  assert.equal(page.find('[data-attached]').dataset.attached, 'ready')
  // on the box itself it is taken once
  await act(async () => { page.find('textarea').dispatchEvent(event('drop')) })
  await tick()
  assert.equal(page.host.querySelectorAll('[data-attached]').length, 2)
  await page.done()
})
