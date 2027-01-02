// What Slatebox's own agent makes on an empty slate of theirs is on it at once, in the page: the real panels of a plain slate and of
// a slate with boards, with the server's answers stood in for (first-drawing.test.mjs has the server's half).
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { none } from './dom-assert.mjs'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { realServer } from './first-drawing-server.mjs'
import { LANDED_WORDS, boardStep, landedOn, landedOver, lookAgain, noNotes, notHereBeside, nowLanded } from '../web/app/imports/api/common/landed.mjs'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
const BARE = new Set(['meteor/meteor', 'meteor/react-meteor-data', 'meteor/mongo', 'meteor/tracker', 'meteor/random'])
globalThis.__nothing = new Proxy(function () {}, { get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : globalThis.__nothing), apply: () => globalThis.__nothing, construct: () => globalThis.__nothing })
const nothing = (specifier, parent) => {
  const source = parent?.startsWith('file:') ? readFileSync(fileURLToPath(parent), 'utf8') : ''
  const names = [...source.matchAll(new RegExp(`import\\s*(?:\\w+\\s*,\\s*)?\\{([^}]*)\\}\\s*from\\s*['"]${specifier}['"]`, 'g'))].flatMap((m) => m[1].split(',').map((n) => n.trim().split(/\s+as\s+/)[0])).filter(Boolean)
  return 'data:text/javascript,' + encodeURIComponent([...new Set(names)].map((n) => `export const ${n} = globalThis.__nothing;`).join('') + 'export default globalThis.__nothing;')
}
const TRACKER = 'data:text/javascript,' + encodeURIComponent('export const Tracker = { autorun: (fn) => { const c = { stop() {}, firstRun: true }; fn(c); return c }, nonreactive: (fn) => fn(), Dependency: class { depend() {} changed() {} } }')
globalThis.__meteor = new Proxy({
  isClient: true, isServer: false, startup() {}, userId: () => 'ada', user: () => ({ _id: 'ada', isAnonymous: true, profile: { name: 'Ada' } }), settings: { public: {} },
  callAsync: (...args) => globalThis.__paySheetTest.call(...args), subscribe: () => ({ ready: () => true, stop() {} }),
  status: () => ({ connected: true, status: 'connected' }), setTimeout, clearTimeout, setInterval, clearInterval, absoluteUrl: (path = '') => `http://localhost/${path}`,
  Error: class extends Error { constructor(error, reason) { super(reason || error); this.error = error; this.reason = reason } },
}, { get: (target, key) => (key in target ? target[key] : globalThis.__nothing) })
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'meteor/meteor') return { url: 'data:text/javascript,export const Meteor = globalThis.__meteor', shortCircuit: true }
    if (specifier === 'meteor/tracker') return { url: TRACKER, shortCircuit: true }
    if (/^meteor\//.test(specifier) && !BARE.has(specifier)) return { url: nothing(specifier, context.parentURL), shortCircuit: true }
    if (/\.css$/.test(specifier)) return { url: 'data:text/javascript,', shortCircuit: true }
    if (specifier.startsWith('/imports/')) {
      for (const ext of ['', '.mjs', '.js', '.jsx', '/index.jsx', '/index.js']) {
        const file = app + specifier + ext
        if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true }
      }
    }
    return next(specifier, context)
  },
})
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/x', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'Event', 'CustomEvent', 'KeyboardEvent', 'MutationObserver'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
win.Element.prototype.scrollIntoView = () => {}
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.IS_REACT_ACT_ENVIRONMENT = true
process.env.SLATEBOX_DESIGN = '1'

const note = (id, text, x) => ({ options: { id, text, xPos: x, yPos: 0, width: 160, height: 80 } })
const drawn = (id, names, more = {}) => ({ id, mode: 'draw', format: 'notes', provider: 'ai', title: null, labels: names, links: 0, changes: [], removed: [], warnings: [], calls: [],
  canvas: { nodes: names.map((name, i) => note('n' + i, name, i * 200)) }, lands: true, ...more })
const calls = []
let slate = [], server = {}, kept = [], shown = [], steps = [], marks = []
const answers = {
  'workshops.account': () => ({ canGenerate: true }),
  'canvasConversation.preview': (...params) => server.preview(...params),
  'canvasConversation.land': (...params) => server.land(...params),
  'canvasConversation.keep': () => ({ revisions: [], nativeConversationRevision: 2 }),
}
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'ada', user: () => ({ _id: 'ada', isAnonymous: true, profile: { name: 'Ada' } }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, ...args) => { calls.push([name, ...args]); return answers[name] ? answers[name](...args) : undefined },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const { getDefaultStore } = await import('app:jotai')
const { agentStarterRun, answerOnItsWay } = await import('../web/app/imports/ui/jotai/atoms.js')
await import('../web/app/imports/ui/studioParts.js')
const { default: Panel } = await import('../web/app/imports/ui/components/NativeCanvasConversation.jsx')
const { default: BoardPanel } = await import('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
const { markKeptChange, OWN_CHANGE_EVENT } = await import('../web/app/imports/ui/common/ownChange.mjs')
const { AGENT_KEPT_EVENT, agentKeptKey } = await import('../web/app/imports/api/common/guest-save.mjs')
const { TEAMMATE_KEPT_EVENT, teammateKeptKey } = await import('../web/app/imports/api/common/teammate-nudge.mjs')
const { previewArtwork } = await import('../web/app/imports/api/common/conversation-preview.mjs')
const { createLaneWorkshop } = await import('slateboxjs/workshops/model')
await import('slateboxjs/workshops/behaviour')

const settle = async (until) => {
  for (let i = 0; i < 300; i++) {
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 10) }) })
    if (until()) return
  }
  assert.fail(`never came: ${until}\n${document.body.textContent.slice(0, 900)}`)
}
const button = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name)
const press = (name) => act(async () => { button(name).click() })
const words = () => document.querySelector('[data-conversation]').textContent
const box = () => document.querySelector('textarea[aria-label="Message Slatebox"]')
const say = async (text) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box(), text)
    box().dispatchEvent(new win.Event('input', { bubbles: true }))
  })
  await act(async () => { box().dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
}
const named = (name) => calls.filter(([called]) => called === name)
const left = () => named('canvasConversation.leave').map(([, ...at]) => at)
for (const event of [OWN_CHANGE_EVENT, AGENT_KEPT_EVENT, TEAMMATE_KEPT_EVENT]) win.addEventListener(event, () => marks.push(event))

// The canvas as the page has it: what landed is drawn a moment after the answer, as one step of its undo history.
let taken = null
const props = {
  shareId: 'share1', canEdit: true, readNodes: () => JSON.stringify(slate), onClose() {}, onStay() {},
  onPreview: (one) => shown.push(one),
  onKeep: (one) => { kept.push(one); markKeptChange('share1', one); setTimeout(() => { slate = server.notes ?? ['a', 'b'] }, 30) },
  onKept: (one) => { kept.push(one); markKeptChange('share1', one); setTimeout(() => { slate = server.notes ?? ['a', 'b'] }, 30) },
  onCanvasKey: (kind) => {
    steps.push(kind)
    if (kind === 'undo') { if (!slate.length) return false; taken = slate; setTimeout(() => { slate = [] }, 20); return true }
    if (!taken) return false
    slate = taken; taken = null
    return true
  },
}
const lane = { boardId: 'b1', model: createLaneWorkshop({ title: 'Launch', lanes: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: [] }), revision: 0, preview: null, setPreview() {}, selection: null, clearSelection() {}, focus: false, save: async () => true, toCanvas: (p) => p, reshape: async () => true }
const panels = [
  ['on a plain slate', Panel, { ...props, board: { _id: 's1', shareId: 'share1', nodes: [], options: {} } }],
  ['beside the boards of the start page', BoardPanel, { ...props, board: lane, boards: [lane, { ...lane, boardId: 'b2', model: createLaneWorkshop({ title: 'Second', lanes: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: [] }) }], onChangeBoard() {} }],
]
async function open(t, View, given, ask) {
  calls.length = 0; slate = []; kept = []; shown = []; steps = []; marks = []; taken = null
  server = { n: 0, preview: () => drawn('p' + ++server.n, ['Order', 'Pay']), land: async () => { await new Promise((resolve) => { setTimeout(resolve, 20) }); return { landed: { revisions: [7], nativeConversationRevision: 1 } } } }
  localStorage.clear(); landedOver('share1'); getDefaultStore().set(answerOnItsWay, null)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
  if (ask) await act(async () => getDefaultStore().set(agentStarterRun, { nonce: Math.random(), shareId: 'share1', text: ask }))
}

for (const [where, View, given] of panels) {
  test(`${where}: the first drawing is on the slate at once: no Keep, no lock, Undo and Make it again under what it says`, async (t) => {
    await open(t, View, given, 'draw a flow from order to pay')
    await settle(() => button(LANDED_WORDS.undo))
    assert.match(named('canvasConversation.preview')[0][5]?.lands, /^[A-Za-z0-9]{17}$/, 'asked for on an empty slate, by a name of its own')
    assert.deepEqual(named('canvasConversation.land').map(([, ...at]) => at), [['share1', 'p1']])
    assert.equal(named('canvasConversation.keep').length, 0)
    assert.ok(!button('Keep changes') && !button('Discard'), 'nothing to decide')
    assert.match(words(), /Order/)
    assert.ok(!box().disabled && !box().readOnly, 'the message box is free')
    const last = kept.at(-1)
    assert.equal(last.landed, true)
    assert.deepEqual(last.revisions, [7])
    assert.ok(shown.some((one) => one?.landing === true), 'drawn in its own look while it is saved')
    assert.ok(!shown.some((one) => one && !one.landing), 'never as a preview')
    assert.equal(shown.at(-1), null)
  })

  test(`${where}: that what landed is an example is said with it, as it would stand above Keep`, async (t) => {
    await open(t, View, given)
    server.preview = () => ({ ...drawn('p1', ['Example: Order', 'Example: Pay']), warnings: [{ rule: 'own_facts', words: 'These are examples: put your own in their place.' }] })
    await say('draw an example of a flow')
    await settle(() => button(LANDED_WORDS.undo))
    assert.equal(words().split('These are examples: put your own in their place.').length, 2, 'once')
  })

  test(`${where}: it is nothing its person did: "How did you hear about Slatebox?", the tips and "Bring a teammate" go on waiting, until they ask for something else`, async (t) => {
    await open(t, View, given, 'draw a flow from order to pay')
    await settle(() => button(LANDED_WORDS.undo))
    assert.deepEqual(marks, [])
    assert.equal(localStorage.getItem(teammateKeptKey('share1')), null)
    assert.equal(localStorage.getItem(agentKeptKey('share1')), null)
    // Make it again is still about the same one
    await press(LANDED_WORDS.again)
    await settle(() => named('canvasConversation.land').length === 2 && button(LANDED_WORDS.undo) && !button(LANDED_WORDS.undo).disabled)
    assert.deepEqual(marks, [])
    server.preview = () => new Promise(() => {})
    await say('add a step for refunds')
    await settle(() => marks.length)
    assert.deepEqual([...new Set(marks)].sort(), [AGENT_KEPT_EVENT, TEAMMATE_KEPT_EVENT].sort())
    assert.ok(!button(LANDED_WORDS.undo), 'its time is over')
  })

  test(`${where}: Undo is the canvas's own step, says so, and Make it again asks the same words for an empty slate`, async (t) => {
    await open(t, View, given, 'draw a flow from order to pay')
    await settle(() => button(LANDED_WORDS.undo))
    await press(LANDED_WORDS.undo)
    await settle(() => /I took it off/.test(words()))
    assert.deepEqual(steps, ['undo'])
    assert.ok(!button(LANDED_WORDS.undo))
    await settle(() => button(LANDED_WORDS.again) && !button(LANDED_WORDS.again).disabled)
    await press(LANDED_WORDS.again)
    await settle(() => button(LANDED_WORDS.undo))
    assert.equal(named('canvasConversation.preview').length, 2)
    assert.equal(named('canvasConversation.preview')[1][2], named('canvasConversation.preview')[0][2], 'the same words')
    assert.notEqual(named('canvasConversation.preview')[1][5].lands, named('canvasConversation.preview')[0][5].lands, 'and another request')
    assert.deepEqual(steps, ['undo'], 'it was off already')
  })

  test(`${where}: a key that takes it off and brings it back is told as the buttons are; a change by hand ends the offer`, async (t) => {
    await open(t, View, given, 'draw a flow from order to pay')
    await settle(() => button(LANDED_WORDS.undo))
    const said = words()
    given.onCanvasKey('undo')
    await settle(() => /I took it off/.test(words()))
    given.onCanvasKey('redo')
    await settle(() => button(LANDED_WORDS.undo))
    assert.equal(words(), said)
    slate = ['a', 'moved']
    await settle(() => !button(LANDED_WORDS.undo))
    assert.ok(!button(LANDED_WORDS.again))
  })

  test(`${where}: Make it again that comes to nothing brings the one before back`, async (t) => {
    await open(t, View, given, 'draw a flow from order to pay')
    await settle(() => button(LANDED_WORDS.undo))
    server.preview = () => { throw Object.assign(new Error('no'), { error: 'unavailable', reason: 'The agent could not do that.' }) }
    await press(LANDED_WORDS.again)
    await settle(() => steps.includes('redo'))
    assert.deepEqual(steps, ['undo', 'redo'])
    assert.deepEqual(slate, ['a', 'b'])
  })

  test(`${where}: somebody wrote something while it was made: it waits for Keep, as anything does`, async (t) => {
    await open(t, View, given)
    server.land = () => { slate = ['theirs']; return { waits: {} } }
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: Math.random(), shareId: 'share1', text: 'draw a flow from order to pay' }))
    await settle(() => button('Keep changes'))
    assert.equal(kept.length, 0)
    assert.equal(document.querySelectorAll('[data-preview-card]').length, 1)
    assert.ok(shown.at(-1) && !shown.at(-1).landing, 'drawn as a preview')
  })

  test(`${where}: it could not be saved: nothing is lost, it waits for Keep`, async (t) => {
    await open(t, View, given)
    server.land = () => { throw Object.assign(new Error('gone'), { error: 503, reason: 'Try again.' }) }
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: Math.random(), shareId: 'share1', text: 'draw a flow from order to pay' }))
    await settle(() => button('Keep changes'))
    assert.equal(kept.length, 0)
  })

  test(`${where}: Stop tells the server, so that nothing comes once the page is closed`, async (t) => {
    await open(t, View, given)
    server.preview = () => new Promise(() => {})
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: Math.random(), shareId: 'share1', text: 'draw a flow from order to pay' }))
    const stop = () => document.querySelector('[data-ask-stop]')
    await settle(() => named('canvasConversation.preview').length === 1 && stop())
    assert.deepEqual(left(), [])
    await act(async () => { stop().click() })
    assert.deepEqual(left(), [['share1']])
  })

  test(`${where}: so does Discard, and a drawing that waits because something of theirs is not saved yet`, async (t) => {
    await open(t, View, given)
    server.land = () => ({ waits: {} })
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: Math.random(), shareId: 'share1', text: 'draw a flow from order to pay' }))
    await settle(() => button('Discard preview'))
    assert.deepEqual(left(), [], 'the server said itself that it waits')
    await press('Discard preview')
    assert.deepEqual(left(), [['share1']])
    calls.length = 0
    const { landNow } = await import('../web/app/imports/ui/components/useLanded.jsx')
    const { setOpenPage } = await import('../web/app/imports/api/client/offlineDevice.js')
    setOpenPage({ save: async () => {}, changed: () => true })
    t.after(() => setOpenPage(null))
    const draft = drawn('p9', ['Order'])
    const { waits } = await landNow({ shareId: 'share1', draft })
    assert.equal(waits.id, 'p9')
    assert.equal(named('canvasConversation.land').length, 0)
    assert.deepEqual(left(), [['share1']])
  })

  // The chat said "29 notes drawn" over an empty slate (2026-12-31): the page of whoever asked is looked at before anything is said.
  test(`${where}: saved, and nothing of it on this page: nothing is said to be drawn, and Try again asks no agent`, async (t) => {
    const notes = [], stored = []
    const noteOf = (id) => ({ options: { id, text: id, width: 100, height: 60 }, relationships: { associations: [] } })
    const page = { shareId: 'share1', options: { id: 's1' }, exportJSON: () => JSON.stringify({ options: { id: 's1' }, nodes: notes }), invoker: { onSlateReplaced: async ({ data }) => { notes.splice(0, notes.length, ...JSON.parse(data.snapshot).nodes) } },
      othersChange: (draw) => draw(), ownStep: (draw) => draw(), nodes: { get allNodes() { return notes.map((one) => ({ id: one.options.id, ...one })) }, one: (id) => notes.find((one) => one.options.id === id) } }
    answers['slates.open'] = () => ({ slateBase: { revision: 1, options: { id: 's1' }, nodes: structuredClone(stored) } })
    t.after(() => { delete answers['slates.open'] })
    await open(t, View, { ...given, slateNow: () => page })
    server.preview = () => drawn('p1', ['Order', 'Pay'])
    server.land = async (_share, _id, _n, again) => ({ landed: again ? null : { revisions: [7], nativeConversationRevision: 1 } })
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: Math.random(), shareId: 'share1', text: 'draw a flow from order to pay' }))
    await settle(() => named('slates.open').length)
    await settle(() => /isn’t on your slate yet/.test(words()))
    assert.doesNotMatch(words(), /Drew|Added 2|Added a note/)
    assert.ok(!button(LANDED_WORDS.undo) && !button('Keep changes'), 'nothing there to take off or to keep')
    assert.deepEqual(named('canvasConversation.land').map(([, , ...at]) => at), [['p1'], ['p1', null, true]], 'put there once more by itself')
    assert.ok(!box().disabled && !box().readOnly, 'the message box is free')
    if (View !== Panel) return
    // the server has it now: the same drawing, no request to the agent
    stored.push(...drawn('p1', ['Order', 'Pay']).canvas.nodes.map(({ options }) => noteOf(options.id)))
    await press('Try again')
    await settle(() => /Drew Order/.test(words()))
    await settle(() => button(LANDED_WORDS.undo))
    assert.doesNotMatch(words(), /isn’t on your slate yet/)
    assert.deepEqual([notes.length, named('canvasConversation.preview').length], [2, 1])
  })

  test(`${where}: a slate with something on it is asked about as ever`, async (t) => {
    await open(t, View, given)
    slate = ['theirs']
    server.preview = () => drawn('p1', ['Order', 'Pay'], { lands: undefined })
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: Math.random(), shareId: 'share1', text: 'draw a flow from order to pay' }))
    await settle(() => button('Keep changes'))
    assert.ok(!named('canvasConversation.preview')[0][5]?.lands)
    assert.equal(named('canvasConversation.land').length, 0)
  })
}

// The plan's board is on the page a moment after its drawing was asked for: the plain slate's chat gives way to the board's (seen on
// TEST, 2026-12-31: 14 notes on the slate and not a word about them). The answer is the slate's, whichever chat is there when it comes.
const [plain, beside] = panels
const swapped = async (t, from, to, { quiet = true, text = 'Draw a plan for the launch', when = () => named('canvasConversation.preview').length === 1 } = {}) => {
  let swap = null, answer = null
  function Page() {
    const [, View, given] = from, [on, setOn] = React.useState(false)
    swap = () => act(async () => setOn(true))
    return on ? React.createElement(to[1], { key: 'to', ...to[2] }) : React.createElement(View, { key: 'from', ...given })
  }
  await open(t, Page, {})
  const made = server.preview
  server.preview = () => new Promise((resolve, reject) => { answer = { gives: resolve, comes: (one) => act(async () => resolve(one ?? made())), fails: (error) => act(async () => reject(error)) } })
  await act(async () => getDefaultStore().set(agentStarterRun, { nonce: Math.random(), shareId: 'share1', text, quiet }))
  await settle(when)
  return { swap: () => swap(), answer: () => answer }
}
const later = (ms) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
for (const [way, from, to] of [['the plain chat gives way to the board\'s', plain, beside], ['the board\'s chat gives way to the plain one', beside, plain]]) {
  test(`${way} while the drawing is made: it lands once, and the chat that is there says so, with Undo and Make it again`, async (t) => {
    const at = await swapped(t, from, to)
    await at.swap()
    await later(60)
    await at.answer().comes()
    await settle(() => button(LANDED_WORDS.undo) && button(LANDED_WORDS.again))
    assert.match(words(), /Order/)
    assert.equal(words().split('Draw a plan for the launch').length, 1, 'the plan\'s own words are never shown as theirs')
    assert.equal(named('canvasConversation.preview').length, 1, 'asked for once')
    assert.deepEqual(named('canvasConversation.land').map(([, ...given]) => given), [['share1', 'p1']], 'and put there once')
    assert.deepEqual([named('canvasConversation.discard').length, left().length], [0, 0])
    assert.ok(!box().disabled && !box().readOnly, 'the message box is free')
    await press(LANDED_WORDS.undo)
    await settle(() => /I took it off/.test(words()))
  })

  test(`${way} while the drawing is put on the slate: said once, by the chat that is there`, async (t) => {
    const at = await swapped(t, from, to)
    let put = null
    server.land = () => (put ? { landed: { revisions: [7], nativeConversationRevision: 1 } } : new Promise((resolve) => { put = () => act(async () => resolve({ landed: { revisions: [7], nativeConversationRevision: 1 } })) }))
    await at.answer().comes()
    await settle(() => put)
    await at.swap()
    await later(60)
    await put()
    await settle(() => button(LANDED_WORDS.undo))
    assert.equal(named('canvasConversation.preview').length, 1)
    assert.equal(kept.length, 1, 'the page is told once')
  })

  test(`${way}, and the drawing may not land by itself: it waits for Keep in the chat that is there`, async (t) => {
    const at = await swapped(t, from, to)
    await at.swap()
    await at.answer().comes(drawn('p1', ['Order', 'Pay'], { lands: undefined }))
    await settle(() => button('Keep changes') && button('Discard preview'))
    assert.equal(named('canvasConversation.discard').length, 0, 'never thrown away unseen')
    assert.equal(named('canvasConversation.preview').length, 1)
  })

  for (const [what, error, says] of [['fails', { error: 'unavailable', reason: 'The agent could not do that.' }, /The agent could not do that\./], ['is past the free allowance', { error: 'guest', reason: 'Save your work to go on.', details: { pay: true } }, /Save your work/]]) {
    test(`${way}, and the drawing ${what}: the chat that is there says so, and nothing is asked again by itself`, async (t) => {
      const at = await swapped(t, from, to)
      await at.swap()
      await at.answer().fails(Object.assign(new Error('no'), error))
      await settle(() => says.test(words()))
      await later(200)
      assert.equal(named('canvasConversation.preview').length, 1)
      assert.ok(!box().disabled && !box().readOnly)
    })
  }

  test(`${way} while words they typed are answered: their words stand there once, with the answer`, async (t) => {
    const at = await swapped(t, from, to, { quiet: false })
    await at.swap()
    await at.answer().comes({ id: 'p1', reply: 'A launch has three phases.' })
    await settle(() => /A launch has three phases\./.test(words()))
    assert.equal(words().split('Draw a plan for the launch').length, 2)
    assert.equal(named('canvasConversation.preview').length, 1)
  })

  test(`${way} while the agent draws a pasted diagram its importer could not read: the importer is not tried again, nor the agent asked again`, async (t) => {
    answers['slates.importMermaid'] = async () => { throw Object.assign(new Error('no'), { error: 'mermaid_unsupported', reason: 'Line 2: That arrow has no end.' }) }
    t.after(() => { delete answers['slates.importMermaid'] })
    const at = await swapped(t, from, to, { quiet: false, text: 'flowchart TD\n  A[Order] -->' })
    await at.swap()
    await later(60)
    await at.answer().comes()
    await settle(() => button(LANDED_WORDS.undo))
    await later(200)
    assert.deepEqual(['slates.importMermaid', 'canvasConversation.preview', 'canvasConversation.land'].map((name) => named(name).length), [1, 1, 1])
  })
}

// A pasted diagram goes to its importer, and the chat gives way meanwhile, often because of it: a kanban becomes a board, and a board brings
// its own chat. The words beside it, or the agent where the importer could not read it, are asked once by the chat that is there.
const KANBAN = 'kanban\n  todo[To do]\n    a[Buy paint]', importing = async (t, from, to, { text, reads = true }) => {
  let give = null
  answers['slates.importMermaid'] = () => new Promise((resolve, reject) => {
    give = () => act(async () => (reads ? resolve({ message: 'Added the board.', revision: 2, warnings: [], board: true }) : reject(Object.assign(new Error('no'), { error: 'mermaid_invalid', reason: 'Line 2: That arrow has no end.' }))))
  })
  t.after(() => { delete answers['slates.importMermaid'] })
  const at = await swapped(t, from, to, { quiet: false, text, when: () => give })
  return { ...at, gives: async ({ drawn: there = true } = {}) => { if (there) slate = ['Buy paint']; await give() } }
}
const said = (part) => words().split(part).length - 1
// (on another page of the app nobody waits for a chat that may come)
const elsewhere = (t) => { win.history.pushState({}, '', '/slates'); t.after(() => win.history.pushState({}, '', '/canvas/x')) }
for (const [way, from, to] of [['the plain chat gives way to the board\'s', plain, beside], ['the board\'s chat gives way to the plain one', beside, plain]]) {
  test(`${way} while a pasted diagram is brought in: the words beside it are asked once, and all of it is said once`, async (t) => {
    const at = await importing(t, from, to, { text: KANBAN + '\n\nmake this nicer' })
    await at.swap()
    await later(60)
    await at.gives()
    await settle(() => named('canvasConversation.preview').length === 1)
    assert.equal(named('canvasConversation.preview')[0][2], 'make this nicer')
    await at.answer().comes({ id: 'p1', reply: 'Which color do you want?' })
    await settle(() => /Which color do you want\?/.test(words()))
    await later(200)
    assert.deepEqual([named('slates.importMermaid').length, named('canvasConversation.preview').length, said('Added the board.')], [1, 1, 1])
    assert.ok(!box().disabled && !box().readOnly)
  })

  test(`${way} once the pasted diagram is drawn, before its words are asked: they are asked once all the same`, async (t) => {
    const at = await importing(t, from, to, { text: KANBAN + '\n\nmake this nicer' })
    await at.gives({ drawn: false })
    await later(200)
    slate = ['Buy paint']
    await at.swap()
    await settle(() => named('canvasConversation.preview').length === 1)
    await at.answer().comes({ id: 'p1', reply: 'Which color do you want?' })
    await settle(() => /Which color do you want\?/.test(words()))
    assert.deepEqual([named('slates.importMermaid').length, named('canvasConversation.preview').length, said('Added the board.')], [1, 1, 1])
  })

  test(`${way} in the very moment the words beside a pasted diagram are sent: asked once, and the answer is shown`, async (t) => {
    const at = await importing(t, from, to, { text: KANBAN + '\n\nmake this nicer' })
    await at.gives()
    for (let i = 0; i < 400 && !named('canvasConversation.preview').length; i++) await later(5)
    await at.swap()
    await at.answer().comes({ id: 'p1', reply: 'Which color do you want?' })
    await settle(() => /Which color do you want\?/.test(words()))
    assert.deepEqual([named('slates.importMermaid').length, named('canvasConversation.preview').length], [1, 1])
  })

  test(`${way} while a pasted diagram without a word is brought in: what came in is said once, and no agent is asked`, async (t) => {
    const at = await importing(t, from, to, { text: KANBAN })
    await at.swap()
    await at.gives()
    await settle(() => said('Added the board.'))
    await later(300)
    assert.deepEqual([named('slates.importMermaid').length, named('canvasConversation.preview').length, said('Added the board.')], [1, 0, 1])
  })

  test(`${way} while the importer looks at a diagram it can not read: that is said, and the agent draws it once`, async (t) => {
    const at = await importing(t, from, to, { text: 'flowchart TD\n  A[Order] -->', reads: false })
    await at.swap()
    await later(60)
    await at.gives({ drawn: false })
    await settle(() => named('canvasConversation.preview').length === 1)
    await at.answer().comes()
    await settle(() => button(LANDED_WORDS.undo))
    assert.equal(said('up to line 2'), 1)
    assert.deepEqual(['slates.importMermaid', 'canvasConversation.preview', 'canvasConversation.land'].map((name) => named(name).length), [1, 1, 1])
  })

  test(`${way} while a pasted diagram is brought in, and they press Stop there: the words are not asked`, async (t) => {
    const at = await importing(t, from, to, { text: KANBAN + '\n\nmake this nicer' })
    await at.swap()
    await settle(() => document.querySelector('button[aria-label^="Stop"]'))
    await act(async () => document.querySelector('button[aria-label^="Stop"]').click())
    await at.gives()
    await settle(() => /on the slate before you stopped/.test(words()))
    assert.deepEqual([named('slates.importMermaid').length, named('canvasConversation.preview').length], [1, 0])
  })

  test(`${from === plain ? 'the plain' : 'the board\'s'} chat is gone while a pasted diagram is brought in, and no other one comes: nothing is asked, and the talk says so when they are back`, async (t) => {
    const at = await importing(t, from, [null, () => null, {}], { text: KANBAN + '\n\nmake this nicer' })
    elsewhere(t)
    await at.swap()
    await at.gives()
    await later(1200)
    assert.equal(named('canvasConversation.preview').length, 0)
    const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
    t.after(async () => { await act(async () => root.unmount()); host.remove() })
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(from[1], from[2]))))
    await later(300)
    assert.equal(said('was not sent, because you left'), 1, words())
    assert.deepEqual([named('slates.importMermaid').length, named('canvasConversation.preview').length], [1, 0])
  })
}

for (const [name, from] of [['plain', plain], ['board', beside]]) test(`${name === 'plain' ? 'the plain' : 'the board\'s'} chat: Stop, another question and its answer, then they leave while the importer still works: what was said stands there when they are back`, async (t) => {
  const at = await importing(t, from, [null, () => null, {}], { text: KANBAN + '\n\nmake this nicer' })
  await settle(() => document.querySelector('button[aria-label^="Stop"]'))
  await act(async () => document.querySelector('button[aria-label^="Stop"]').click())
  await later(50)
  await act(async () => getDefaultStore().set(agentStarterRun, { nonce: Math.random(), shareId: 'share1', text: 'what is a kanban?', quiet: false }))
  await settle(() => named('canvasConversation.preview').length + named('nativeCanvas.preview').length === 1)
  await at.answer().comes({ id: 'p1', reply: 'A board of columns.' })
  await settle(() => /A board of columns/.test(words()))
  await later(100)
  elsewhere(t)
  await at.swap()
  await at.gives()
  await later(1200)
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(from[1], from[2]))))
  await later(300)
  assert.deepEqual([said('what is a kanban?'), said('A board of columns.'), said('was not sent, because you left')], [1, 1, 0], words())
  assert.equal(named('slates.importMermaid').length, 1)
})

test('a chat that is gone when its next question goes out hands that over too: the chat that comes takes it, once', async (t) => {
  localStorage.clear(); getDefaultStore().set(answerOnItsWay, null)
  const { default: useHandOver, useTaken } = await import('../web/app/imports/ui/components/useHandOver.js')
  let hand = null, took = []
  const First = () => { hand = useHandOver('share1'); return null }, Next = () => { useTaken('share1', true, (one) => took.push(one.text)); return null }
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  t.after(() => act(async () => root.unmount()))
  await act(async () => root.render(React.createElement(First)))
  await act(async () => root.render(React.createElement(Next)))
  let going = null
  await act(async () => { going = hand.begin({ text: 'make this nicer', answer: Promise.resolve({ reply: 'Which color?' }) }) })
  await later(20)
  assert.deepEqual(took, ['make this nicer'])
  assert.equal(await hand.overtaken(going), true, 'the chat that is gone says nothing of it')
})

test('the chat is gone and no other one comes: the drawing is on the slate all the same', async (t) => {
  const at = await swapped(t, plain, [null, () => null, {}])
  await at.swap()
  await at.answer().comes()
  await later(4300)
  assert.deepEqual(named('canvasConversation.land').map(([, ...given]) => given), [['share1', 'p1']])
})

test('they left the chat, the drawing landed by itself, and they come back soon after: its line stands there once, and nothing is put on the slate again', async (t) => {
  const at = await swapped(t, plain, [null, () => null, {}])
  await at.swap()
  await at.answer().comes()
  await later(4300)
  assert.equal(named('canvasConversation.land').length, 1)
  // (while it drew, the slate has it: the chat that opens now is another one)
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(Panel, plain[2]))))
  await later(300)
  assert.equal(words().split('Order').length, 2, words())
  assert.deepEqual([named('canvasConversation.land').length, named('canvasConversation.preview').length], [1, 1])
})

test('they went to another page of the app: what was made goes its way at once, nobody waits for another chat', async (t) => {
  const at = await swapped(t, plain, [null, () => null, {}])
  win.history.pushState({}, '', '/slates')
  t.after(() => win.history.pushState({}, '', '/canvas/x'))
  await at.swap()
  await at.answer().comes()
  await later(300)
  assert.deepEqual(named('canvasConversation.land').map(([, ...given]) => given), [['share1', 'p1']])
})

// The board's chat makes designs too: a flyer the plan asked for beside its board is on its way already, not a new one to ask for.
test('a board and a flyer in one plan: the board\'s chat goes on with the flyer that is being made', async (t) => {
  const at = await swapped(t, plain, [null, BoardPanel, { ...beside[2], slateNow: () => null }], { text: 'Draw a flyer for the launch' })
  await at.swap()
  await later(100)
  await at.answer().comes()
  await settle(() => button(LANDED_WORDS.undo))
  assert.deepEqual([named('canvasConversation.preview').length, named('canvasConversation.land').length], [1, 1])
})

// "A flyer and a board with the jobs until then" on an open slate: the flyer is chosen and used, and the board is asked for by itself.
const PAIR = 'Make a flyer for our bakery opening on Saturday, May 8. And a board with the jobs until then'
async function flyerAndBoard(t, board = { _id: 's1', shareId: 'share1', nodes: [], options: {} }, early = 0) {
  const page = { nodes: [note('page', '', 0), note('page-title', 'Opening day', 20)].map(({ options }) => ({ options: { ...options, ...(options.id === 'page' && { page: { name: 'Flyer' } }) } })), links: [], design: { x: 0, y: 0, width: 160, height: 80 } }
  const own = { ...answers }
  t.after(() => { for (const name of Object.keys(answers)) delete answers[name]; Object.assign(answers, own) })
  const { notMadeYet } = await import('../web/app/imports/api/common/chat-words.mjs'), { besideOf } = await import('../web/app/imports/api/common/make/pair.mjs'), { part } = besideOf(PAIR)
  answers['canvasConversation.designProgress'] = () => ({ state: 'made', step: 'look', n: 1, takes: [{ n: 1, name: 'Big letters', canvas: page, labels: [], left: [], lang: 'en', say: notMadeYet(part, 'en') }] })
  answers['nativeCanvas.preview'] = (_share, message) => ({ id: 'b'.repeat(17), mode: 'play', format: 'lanes', provider: 'ai', title: 'Opening day', labels: ['Order flour'], links: 0, changes: [], removed: [], warnings: [], calls: [], lands: true, canvas: { nodes: [], workshop: createLaneWorkshop({ title: 'Opening day', lanes: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: [] }) }, message })
  // (early: how often it is asked for before the minute of the flyer's own draft is over)
  const board_ = answers['nativeCanvas.preview']
  let left = early
  answers['nativeCanvas.preview'] = (...asked) => { if (left > 0) { left -= 1; throw Object.assign(new Error('busy'), { error: 'busy', reason: 'Please wait a minute before requesting another draft.', details: { retryAfterMs: 1500 } }) } return board_(...asked) }
  answers['nativeCanvas.land'] = () => ({ landed: { kept: true, boardId: 'main', origin: { x: 900, y: 0 }, nativeConversationRevision: 2, examples: { main: { from: 'examples', cards: {} } } } })
  const v2 = { nodes: { get allNodes() { return slate.map((one) => ({ id: one.options.id, relationships: { associations: [] }, ...one })) } }, getAllNodes: () => slate, getNode: () => null, selectNodes() {}, worldToClient: (at) => at, element: document.createElement('div'), canvas: { viewbox: () => ({ x: 0, y: 0, width: 1000, height: 800 }) }, undoRedoState: () => ({ canUndo: true }) }
  const drawing = { v2, shareId: 'share1', options: { id: 's1', name: 'Untitled slate' }, exportJSON: () => JSON.stringify({ options: { id: 's1' }, nodes: slate }) }
  await open(t, Panel, { ...props, isOwner: true, board, slateNow: () => drawing, readFrame: () => null })
  server.notes = page.nodes
  server.preview = () => ({ id: 'run1', run: true, title: 'flyer' })
  // (its notes come by the feed, as ever)
  server.land = async () => { setTimeout(() => { slate = page.nodes }, 20); return { landed: { revisions: [7], nativeConversationRevision: 1 } } }
  await say(PAIR)
  return part
}
test('a flyer and a board in one sentence: once the flyer is on the slate the board is asked for by itself, lands with an Undo of its own, and is asked for once', async (t) => {
  const part = await flyerAndBoard(t)
  await settle(() => named('nativeCanvas.preview').length)
  const [, , asked, , , view] = named('nativeCanvas.preview')[0]
  assert.deepEqual([asked, view.beside], [part, PAIR])
  assert.match(view.lands, /^[A-Za-z0-9]{17}$/, 'to land by itself, by a name of its own')
  await settle(() => kept.length === 2)
  assert.deepEqual(kept.map(({ landed, board }) => [landed, board]), [[true, undefined], [true, true]])
  assert.ok(kept[1].examples.main, 'its example cards are said to the page')
  await later(700)
  assert.deepEqual([named('canvasConversation.preview').length, named('nativeCanvas.preview').length, named('nativeCanvas.land').length], [1, 1, 1])
  assert.match(words(), /Next: a board with the jobs until then\./)
  assert.doesNotMatch(words(), /Not made yet|Ask for it after this/)
})

test('a flyer chosen within the minute of its own draft: the board counts down, is asked for again by itself as the same board, and lands', async (t) => {
  const part = await flyerAndBoard(t, undefined, 1)
  await settle(() => /One moment/.test(words()))
  assert.match(words(), /One moment: I can start the next one in [12] seconds?\./)
  assert.doesNotMatch(words(), /Please wait a minute|Try again/)
  await later(3200)
  await settle(() => kept.length === 2)
  const asks = named('nativeCanvas.preview').map(([, , asked, , , view]) => [asked, view.beside])
  assert.deepEqual(asks, [[part, PAIR], [part, PAIR]], 'the second time with all they said, too')
  assert.deepEqual(kept.map(({ landed, board }) => [landed, board]), [[true, undefined], [true, true]])
  assert.deepEqual([named('canvasConversation.preview').length, named('nativeCanvas.land').length], [1, 1])
  assert.doesNotMatch(words(), /One moment/)
})

test('they made a board themselves in the moment before theirs is asked for: no second one is asked for', async (t) => {
  const board = { _id: 's1', shareId: 'share1', nodes: [], options: {} }, real = globalThis.setTimeout
  t.after(() => { globalThis.setTimeout = real })
  // (the board's request is set to go a moment after the flyer is there: their own board comes just then)
  let set = false
  globalThis.setTimeout = (run, ms, ...more) => { if (/onBoard/.test(String(run))) { set = true; board.creative = { model: { kind: 'workshop' } } } return real(run, ms, ...more) }
  await flyerAndBoard(t, board)
  await settle(() => set)
  await later(900)
  assert.deepEqual([named('nativeCanvas.preview').length, kept.length], [0, 1])
})

// With the studio on a flyer is made in steps, a minute long: its chat follows the run, and the board comes while it is made.
const flying = async (t, from, to, { quiet = true, just = null } = {}) => {
  const studio = ([where, View, given]) => [where, View, { ...given, slateNow: () => null }]
  let made = false
  const page = { nodes: [note('page', '', 0), note('page-title', 'Launch night', 20)].map(({ options }) => ({ options: { ...options, ...(options.id === 'page' && { page: { name: 'Flyer' } }) } })), links: [], design: { x: 0, y: 0, width: 160, height: 80 } }
  const own = { ...answers }
  t.after(() => { for (const name of Object.keys(answers)) delete answers[name]; Object.assign(answers, own) })
  answers['canvasConversation.designProgress'] = () => (stops() ? { state: 'none', reason: 'stopped', n: 0, step: 'draw' } : made ? { state: 'made', step: 'look', n: 1, label: 'flyer', labels: ['Launch night'], left: [], canvas: page } : { state: 'running', step: 'draw', n: 0, label: 'flyer' })
  answers['canvasConversation.designStop'] = () => true
  const at = await swapped(t, studio(from), to[1] === Nobody ? to : studio(to), { quiet, text: 'Make a flyer for the launch' })
  server.notes = page.nodes
  const run = { id: 'run1', run: true, title: 'flyer' }
  if (just !== null) { await act(async () => { at.answer().gives(run); for (let i = 0; i < just; i += 1) await null; await at.swap() }) } else { await at.answer().comes(run); await settle(() => followed() > 0) }
  return { ...at, made: () => { made = true } }
}
const Nobody = () => null, stopKey = () => document.querySelector('[data-ask-stop]'), stops = () => named('canvasConversation.designStop').length, followed = () => named('canvasConversation.designProgress').length
test('the plain chat gives way to the board\'s while a flyer is made in steps: the run goes on, lands once, and the chat that is there says so, with Undo', async (t) => {
  const at = await flying(t, plain, beside)
  await at.swap()
  const before = followed()
  await settle(() => followed() > before + 1)
  assert.equal(stops(), 0, 'not stopped by the chat that went')
  assert.ok(!/ready-made/i.test(words()), words())
  at.made()
  await settle(() => button(LANDED_WORDS.undo))
  assert.deepEqual([named('canvasConversation.preview').length, named('canvasConversation.land').length, stops()], [1, 1, 0])
  assert.ok(!/ready-made/i.test(words()), words())
  assert.ok(!box().disabled && !box().readOnly, 'the message box is free')
})

test('the plain chat gives way to the board\'s while a flyer is made in steps: Stop there stops the run, and nothing lands', async (t) => {
  const at = await flying(t, plain, beside)
  await at.swap()
  const before = followed()
  await settle(() => followed() > before && stopKey())
  await act(async () => stopKey().click())
  await settle(() => stops() === 1)
  at.made()
  await later(1500)
  assert.equal(named('canvasConversation.land').length, 0)
  assert.ok(!/ready-made/i.test(words()), words())
  assert.ok(!box().disabled && !box().readOnly, 'the message box is free')
})

// (the part that follows a run is loaded when the first one comes: the board may be there before it is)
for (const just of [0, 4, 40]) test(`the chat gives way in the moment after the answer came (${just}), before it follows the run: one chat goes on with it, and it lands once`, async (t) => {
  const at = await flying(t, plain, beside, { just })
  await settle(() => followed() > 1)
  at.made()
  await settle(() => button(LANDED_WORDS.undo))
  await later(600)
  assert.deepEqual([named('canvasConversation.land').length, kept.length, stops()], [1, 1, 0])
})

test('the chat is gone while a flyer is made in steps, and no other one comes: the run is stopped once, and the conversation says so', async (t) => {
  const at = await flying(t, plain, [null, Nobody, {}], { quiet: false })
  await at.swap()
  await later(1000)
  assert.equal(stops(), 0, 'another chat may still come')
  await later(3500)
  assert.equal(stops(), 1)
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(Panel, { ...plain[2], slateNow: () => null }))))
  await later(300)
  assert.match(words(), /Make a flyer for the launch.*Stopped\. Nothing was added\./s)
  assert.ok(!/ready-made/i.test(words()), words())
  assert.equal(named('canvasConversation.land').length, 0)
})

test('the chat is gone in the moment after the answer came, and no other one comes: the run is stopped once all the same', async (t) => {
  await flying(t, plain, [null, Nobody, {}], { just: 0 })
  await later(4600)
  assert.equal(stops(), 1)
})

test('they went to another page of the app while a flyer is made in steps: the run is stopped at once', async (t) => {
  const at = await flying(t, plain, [null, Nobody, {}])
  win.history.pushState({}, '', '/slates')
  t.after(() => win.history.pushState({}, '', '/canvas/x'))
  await at.swap()
  await later(200)
  assert.equal(stops(), 1)
})

test('Stop while a flyer is made in steps: the run is stopped, and no ready-made ones come', async (t) => {
  await flying(t, plain, [null, Nobody, {}], { quiet: false })
  await act(async () => stopKey().click())
  await later(500)
  assert.equal(stops(), 1)
  assert.ok(!/ready-made/i.test(words()), words())
})

// A board, on the server's real methods (first-drawing-server.mjs): the page takes it, takes it off and puts it back as Canvas.jsx does.
test('a design followed to its end is told with what it has to say of its words', async () => {
  const { followRun } = await import('../web/app/imports/ui/components/design/followRun.mjs')
  const now = { state: 'made', step: 'look', n: 1, labels: ['Fiesta'], ours: null, left: ['16h'], lang: 'es', say: 'Escribí enero.', canvas: { notes: [] } }
  const { shown } = await followRun({ call: async () => now, shareId: 'share1', res: { id: 'd1' }, run: { current: null }, onStep() {}, onVersion() {}, onEnd() {} })
  assert.deepEqual([shown.lang, shown.say, shown.left], ['es', 'Escribí enero.', ['16h']])
})

test('a board that landed: Undo, Redo, and Make it again that comes to nothing, each on the real server', async (t) => {
  const real = await realServer()
  t.after(() => real.end())
  await real.fresh()
  let line = 'one', draft = null
  const own = { ...answers }
  t.after(() => { for (const name of Object.keys(answers)) delete answers[name]; Object.assign(answers, own) })
  for (const name of ['nativeCanvas.preview', 'nativeCanvas.land', 'nativeCanvas.takeBack', 'canvasConversation.leave']) answers[name] = (...params) => (name === 'nativeCanvas.preview' && draft ? draft() : real.call(line, name, ...params))
  let step = null, on = null
  function Page() {
    const [board, setBoard] = React.useState(null)
    on = async () => { const { creative } = await real.slate(); setBoard({ ...lane, boardId: 'main', model: creative.model.workshop, revision: creative.revision ?? 0 }) }
    const key = (kind) => { steps.push(kind); if (!step) return false; step[kind]().then((out) => { if (!out.ok) steps.push(out.message) }); return true }
    const given = { ...props, onCanvasKey: key, readNodes: () => '[]',
      onKeep: (one) => { kept.push(one); step = boardStep(one, { call: (method, ...args) => globalThis.__paySheetTest.call(method, 'share1', ...args), off: () => setBoard(null), on: () => on() }); on() } }
    return board ? React.createElement(BoardPanel, { ...given, board, boards: [board] }) : React.createElement(Panel, { ...given, board: { _id: 's1', shareId: 'share1', nodes: [], options: {} } })
  }
  await open(t, Page, {}, 'Add a retro')
  await settle(() => button(LANDED_WORDS.undo) && !button(LANDED_WORDS.undo).disabled)
  assert.equal(kept.at(-1).landed, true)
  const stands = async () => (await real.slate()).creative?.model?.kind === 'workshop'
  assert.equal(await stands(), true)
  await press(LANDED_WORDS.undo)
  await settle(() => /I took it off/.test(words()))
  assert.equal(await stands(), false)
  // (its connection is lost meanwhile)
  await real.close(line); line = 'two'
  let back = null
  await act(async () => { back = await step.redo() })
  assert.deepEqual(back, { ok: true })
  await settle(() => button(LANDED_WORDS.undo) && !button(LANDED_WORDS.undo).disabled)
  assert.equal(await stands(), true)
  // once more, and nothing comes of it: the one before is there again, on the slate too
  let asks = 0
  draft = () => { asks += 1; throw Object.assign(new Error('no'), { error: 'unavailable', reason: 'The agent could not do that.' }) }
  await press(LANDED_WORDS.again)
  await settle(() => asks && steps.includes('redo'))
  await settle(() => button(LANDED_WORDS.undo) && !button(LANDED_WORDS.undo).disabled)
  assert.deepEqual(steps, ['undo', 'undo', 'redo'])
  assert.equal(await stands(), true)
  assert.match(words(), /The one before is back/)
})

// "Add a launch plan" is a board itself. The slate's record brings a board to the page while the answer to saving theirs is still on its way:
// land(on, heard, ...what was asked) says what the server does and when it is heard.
const boardFirst = async (t, land) => {
  const real = await realServer(), at = { real, recorded: [], hears: null }
  t.after(() => real.end())
  await real.fresh()
  const own = { ...answers }
  t.after(() => { for (const name of Object.keys(answers)) delete answers[name]; Object.assign(answers, own) })
  for (const name of ['nativeCanvas.preview', 'nativeCanvas.takeBack', 'canvasConversation.leave']) answers[name] = (...params) => real.call('one', name, ...params)
  let step = null, on = null
  const heard = () => new Promise((resolve) => { at.hears = () => { at.hears = null; return act(async () => resolve()) } })
  answers['nativeCanvas.land'] = (...params) => land({ real, heard, on: (other) => on(other), there: () => real.call('one', 'nativeCanvas.land', ...params), redo: params.length > 2 })
  function Page() {
    const [board, setBoard] = React.useState(null)
    on = async (other = null) => { const creative = other ? null : (await real.slate()).creative; await act(async () => setBoard(other ?? { ...lane, boardId: 'main', model: creative.model.workshop, revision: creative.revision ?? 0 })) }
    const key = (kind) => { steps.push(kind); if (!step) return false; step[kind]().then((out) => { if (!out.ok) steps.push(out.message) }); return true }
    const lands = (one) => { kept.push(one); if (!one?.board || !one.landed) return; at.recorded.push(one.id); step = boardStep(one, { call: (method, ...args) => globalThis.__paySheetTest.call(method, 'share1', ...args), off: () => setBoard(null), on: () => on() }) }
    const given = { ...props, onCanvasKey: key, readNodes: () => '[]', onKeep: lands, onKept: lands }
    return board ? React.createElement(BoardPanel, { ...given, board, boards: [board] }) : React.createElement(Panel, { ...given, board: { _id: 's1', shareId: 'share1', nodes: [], options: {} } })
  }
  await open(t, Page, {}, 'Add a launch plan')
  await settle(() => at.hears)
  await later(400)
  return at
}
const saidOnce = () => { assert.equal(words().split('Add a launch plan').length, 2, 'their words stand there, once'); assert.equal(words().split('Slatebox: ').length, 2, 'and one answer to them') }
const isAdded = async () => {
  await settle(() => document.querySelector('[data-landed="here"]') && button(LANDED_WORDS.undo) && !button(LANDED_WORDS.undo).disabled && button(LANDED_WORDS.again))
  assert.match(words(), /Added/)
  assert.doesNotMatch(words(), /beside your board/, 'there is only this one')
  saidOnce()
}
const times = (at) => [named('nativeCanvas.preview').length, named('nativeCanvas.land').length, at.recorded.length]
const comesFirst = async ({ on, heard, there, redo }) => { const out = await there(); if (!redo) { await on(); await heard() } return out }

test('the page has the board before the chat that asked for it hears that it landed: the board\'s chat has their words and what was made, with Undo, also when it is made again', async (t) => {
  const at = await boardFirst(t, comesFirst), stands = async () => (await at.real.slate()).creative?.model?.kind === 'workshop'
  await at.hears()
  await isAdded()
  assert.equal(await stands(), true)
  assert.deepEqual(times(at), [1, 1, 1], 'made once, put there once, one step to undo')
  // (what a page loaded again reads)
  const read = () => Object.keys(localStorage).filter((key) => key.startsWith('slatebox-workshop-studio:') && key.endsWith(':share1')).flatMap((key) => JSON.parse(localStorage.getItem(key))).map(({ role, content }) => `${role}: ${content}`)
  await settle(() => read().length)
  assert.equal(read().length, 2, 'their words and what was said of them, kept')
  assert.equal(read()[0], 'user: Add a launch plan')
  assert.match(read()[1], /^assistant: Added/)
  await press(LANDED_WORDS.undo)
  await settle(() => /I took it off/.test(words()))
  assert.equal(await stands(), false)
  assert.match(words(), /Add a launch plan/)
  await settle(() => button(LANDED_WORDS.again) && !button(LANDED_WORDS.again).disabled)
  await press(LANDED_WORDS.again)
  await settle(() => at.hears)
  await later(400)
  await at.hears()
  await isAdded()
  assert.equal(await stands(), true)
  assert.deepEqual(times(at), [2, 2, 2])
})

test('the same where the browser keeps nothing', async (t) => {
  const set = win.Storage.prototype.setItem
  t.after(() => { win.Storage.prototype.setItem = set })
  win.Storage.prototype.setItem = () => { throw new Error('off') }
  const at = await boardFirst(t, comesFirst)
  await at.hears()
  await isAdded()
})

for (const [how, end] of [['waits', () => ({ waits: {} })], ['is refused', () => { throw Object.assign(new Error('no'), { error: 'save-failed' }) }]]) {
  test(`somebody's board comes while theirs is being put on the slate, and theirs ${how}: the board's chat has their words and the preview, with Keep`, async (t) => {
    const at = await boardFirst(t, async ({ on, heard }) => { if (named('nativeCanvas.land').length === 1) { await on({ ...lane, boardId: 'main' }); await heard() } return end() })
    await at.hears()
    await settle(() => button('Keep changes'))
    saidOnce()
    none(button(LANDED_WORDS.undo))
    assert.equal(named('nativeCanvas.preview').length, 1, 'made once')
    assert.equal(at.recorded.length, 0)
    await later(4300)
    saidOnce()
  })
}

test('the board is on the slate although the answer to saving it was an error: it is said to be added, with Undo, and is there once', async (t) => {
  const at = await boardFirst(t, async ({ on, heard, there }) => { const out = await there(); if (named('nativeCanvas.land').length > 1) return out; await on(); await heard(); throw Object.assign(new Error('no'), { error: 'save-failed' }) })
  await at.hears()
  await isAdded()
  assert.deepEqual(times(at), [1, 2, 1])
})

test('what is landing is drawn as it will be: no dashes, no frame round a design, its lines in their own color', () => {
  const canvas = { nodes: [note('a', 'Order', 0), { ...note('b', 'Pay', 300), relationships: { associations: [{ id: 'l1', childId: 'a', lineColor: '#112233' }] } }] }
  const look = (more) => previewArtwork(structuredClone(canvas), [], undefined, more)
  const plain = look({ landing: true }), waits = look()
  assert.ok(waits.notes.some((one) => one.options.borderStyle && one.options.borderStyle !== 'solid'), 'a preview is dashed')
  assert.ok(!plain.notes.some((one) => one.options.borderStyle && one.options.borderStyle !== 'solid'))
  assert.equal(plain.notes.length, 2)
})

test('as it landed: only once its notes stand still, gone when the slate is empty, changed by any other look; a board by its revision too', () => {
  const at = 'phases'
  assert.equal(noNotes('[]'), true); assert.equal(noNotes('[1]'), false); assert.equal(noNotes(undefined), false)
  nowLanded(at, { turn: 't', kind: 'drawing' })
  const see = (nodes, board = null) => { lookAgain(at, { nodes: JSON.stringify(nodes), board }); return landedOn(at).phase }
  assert.deepEqual([see([]), see(['a']), see(['a', 'b']), see(['a', 'b']), see([]), see(['a', 'b']), see(['a'])], ['coming', 'coming', 'coming', 'here', 'gone', 'here', 'changed'])
  nowLanded(at, { turn: 't', kind: 'board' })
  assert.deepEqual([see([]), see([], { revision: 0 }), see([], { revision: 0 }), see([], { revision: 1 }), see([])], ['coming', 'coming', 'here', 'changed', 'gone'])
  landedOver(at)
})

test('beside a board, a drawing that is stored and not seen asks for the page alone: only one stored nowhere is asked for again', () => {
  for (const how of ['late', 'refused', 'emptied']) assert.equal(notHereBeside(how), 'The drawing was made, but it isn’t on your slate yet. Load the page again to see it.')
  assert.equal(notHereBeside('missing'), 'The drawing was made, but it isn’t on your slate yet. Ask for it once more.')
  // what is read aloud is what is written, and names no button the board's panel does not have
  const panel = readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(panel, /LANDED_WORDS\.notHere/)
})
