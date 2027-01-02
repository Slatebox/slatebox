// A preview that waits is changed by words, in the page (rulings 3 and 5): the real panels of a plain slate and of a slate with
// boards, with the server's answers stood in for. chat-revise.test.mjs has the server's half.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { absent, none } from './dom-assert.mjs'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
// Meteor packages the render hooks have no stand-in for answer whatever is asked of them with nothing.
const BARE = new Set(['meteor/meteor', 'meteor/react-meteor-data', 'meteor/mongo', 'meteor/tracker', 'meteor/random'])
globalThis.__nothing = new Proxy(function () {}, { get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : globalThis.__nothing), apply: () => globalThis.__nothing, construct: () => globalThis.__nothing })
const nothing = (specifier, parent) => {
  const source = parent?.startsWith('file:') ? readFileSync(fileURLToPath(parent), 'utf8') : ''
  const names = [...source.matchAll(new RegExp(`import\\s*(?:\\w+\\s*,\\s*)?\\{([^}]*)\\}\\s*from\\s*['"]${specifier}['"]`, 'g'))].flatMap((m) => m[1].split(',').map((n) => n.trim().split(/\s+as\s+/)[0])).filter(Boolean)
  return 'data:text/javascript,' + encodeURIComponent([...new Set(names)].map((n) => `export const ${n} = globalThis.__nothing;`).join('') + 'export default globalThis.__nothing;')
}
const TRACKER = 'data:text/javascript,' + encodeURIComponent('export const Tracker = { autorun: (fn) => { const c = { stop() {}, firstRun: true }; fn(c); return c }, nonreactive: (fn) => fn(), Dependency: class { depend() {} changed() {} } }')
// The app's Meteor: what the test answers, and nothing for the rest.
globalThis.__meteor = new Proxy({
  isClient: true, isServer: false, startup() {}, userId: () => 'ada', user: () => ({ _id: 'ada', profile: { name: 'Ada' } }), settings: { public: {} },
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
// Drawings are part of the design studio (design/parts.mjs): on here, as on a server that turned it on.
process.env.SLATEBOX_DESIGN = '1'

const calls = []
const note = (id, text, x) => ({ options: { id, text, xPos: x, yPos: 0, width: 160, height: 80 } })
const preview = (id, names, more = {}) => ({ id, mode: 'draw', format: 'notes', provider: 'ai', title: null, labels: names, links: 0, changes: [], removed: [], warnings: [], calls: [],
  canvas: { nodes: names.map((name, i) => note('n' + i, name, i * 200)) }, ...more })
let failing = false
const revised = []
let first = null
const answers = {
  'workshops.account': () => ({ canGenerate: true }),
  'canvasConversation.preview': async (...params) => {
    const view = params[4]
    if (!view?.revise) return first?.(...params) ?? preview('first', ['Plan', 'Ship'])
    revised.push([params[1], view.revise])
    if (failing) throw Object.assign(new Error('no'), { error: 'unavailable', reason: 'The agent could not do that.' })
    return preview('second', ['Plan', 'Test', 'Ship'], { before: true, change: 'A test step stands before Ship' })
  },
  'canvasConversation.unrevise': async () => true,
  'canvasConversation.keep': async () => ({ revisions: [], nativeConversationRevision: 2 }),
}
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'ada', user: () => ({ _id: 'ada', profile: { name: 'Ada' } }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, ...args) => { calls.push([name, ...args]); return answers[name] ? answers[name](...args) : undefined },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const { getDefaultStore } = await import('app:jotai')
const { agentStarterRun, answerOnItsWay, conversationHolds } = await import('../web/app/imports/ui/jotai/atoms.js')
await import('../web/app/imports/ui/studioParts.js') // drawings are on: the studio's part is beside the page's (withStudio.mjs)
const { default: Panel } = await import('../web/app/imports/ui/components/NativeCanvasConversation.jsx')

const { default: BoardPanel } = await import('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx')

const { forgetWordsHere } = await import('../web/app/imports/api/common/clear-browser-storage.mjs')
const settle = async (until) => {
  for (let i = 0; i < 100; i++) {
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 10) }) })
    if (until()) return
  }
  assert.fail(`never came: ${until}\n${document.body.textContent.slice(0, 600)}`)
}
const button = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name)

const props = { shareId: 'share1', readNodes: () => '[]', onClose() {}, onKeep() {}, onKept() {}, onPreview() {} }
// a board's own state, as the page holds it (useWorkshop): nothing selected, focused or previewed
const { createLaneWorkshop, createWorkshopMap } = await import('slateboxjs/workshops/model')
const map = { boardId: 'b1', model: createWorkshopMap(), revision: 1, preview: null, setPreview() {}, selection: null, clearSelection() {}, focus: false, save: async () => true, toCanvas: (p) => p, reshape: async () => true }
const second = { ...map, boardId: 'b2', model: { ...createWorkshopMap(), title: 'Second' } }
const panels = [
  ['on a plain slate', Panel, { ...props, board: { _id: 's1', shareId: 'share1', nodes: [], options: {} } }],
  ['beside boards', BoardPanel, { ...props, board: map, boards: [map, second], onChangeBoard() {} }],
]
const words = () => document.querySelector('[data-conversation]').textContent
const say = async (text) => {
  const box = document.querySelector('textarea[aria-label="Message Slatebox"]')
  await act(async () => {
    Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box, text)
    box.dispatchEvent(new win.Event('input', { bubbles: true }))
  })
  await act(async () => { box.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
}
const named = (name) => calls.filter(([called]) => called === name)

for (const [where, View, given] of panels) {
  test(`${where}: words change the preview that waits, a change that fails leaves it, one step back, and "keep it" is the button`, async (t) => {
    calls.length = 0; revised.length = 0; failing = false; localStorage.clear()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    t.after(async () => { await act(async () => root.unmount()); host.remove() })
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: where, shareId: 'share1', text: 'draw a flow from plan to ship' }))
    await settle(() => button('Keep changes'))
    assert.equal(document.querySelectorAll('[data-preview-card]').length, 1)
    assert.doesNotMatch(words(), /connection|Agent preview/)

    await say('add a test step before Ship')
    await settle(() => /A test step stands before Ship/.test(words()))
    assert.deepEqual(revised, [['add a test step before Ship', 'first']])
    assert.equal(document.querySelectorAll('[data-preview-card]').length, 1, 'one card, the newest')
    assert.equal(words().split('add a test step before Ship').length, 2, 'said once, as typed')

    failing = true
    await say('make it round')
    await settle(() => /still the one you saw/.test(words()))
    assert.equal(button('Keep changes').disabled, false)
    failing = false

    await say('undo that')
    await settle(() => named('canvasConversation.unrevise').length === 1)
    await settle(() => /This is the one from before/.test(words()))
    assert.equal(revised.length, 2, 'going back asks no agent')

    const asked = named('canvasConversation.preview').length
    await say('keep it')
    await settle(() => named('canvasConversation.keep').length === 1)
    await settle(() => !button('Keep changes'))
    assert.equal(named('canvasConversation.preview').length, asked, 'a yes asks no agent')
    assert.equal(named('canvasConversation.keep')[0][2], 'first', 'the one before the change')
  })

  test(`${where}: words still being written stay in the message box when the preview is kept or discarded with its button`, async (t) => {
    localStorage.clear()
    const box = () => document.querySelector('textarea[aria-label="Message Slatebox"]')
    const write = (text) => act(async () => {
      Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box(), text)
      box().dispatchEvent(new win.Event('input', { bubbles: true }))
    })
    for (const [i, way] of ['Keep changes', 'Discard preview'].entries()) {
      calls.length = 0; revised.length = 0; failing = false
      const host = document.createElement('div')
      document.body.appendChild(host)
      const root = createRoot(host)
      t.after(async () => { await act(async () => root.unmount()); host.remove() })
      await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
      await act(async () => getDefaultStore().set(agentStarterRun, { nonce: where + way, shareId: 'share1', text: 'draw a flow from plan to ship' }))
      await settle(() => button('Keep changes'))
      assert.equal(box().value, '', 'what was asked has left the box')
      await write('and then a step for')
      await act(async () => { button(way).dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
      await settle(() => !button('Keep changes'))
      if (!i) assert.equal(named('canvasConversation.keep').length, 1)
      assert.equal(box().value, 'and then a step for', way)
      await act(async () => root.unmount())
      host.remove()
    }
  })

  test(`${where}: while it is changed, the one shown is kept with one press, and the change that comes later adds nothing`, async (t) => {
    calls.length = 0; revised.length = 0; failing = false; localStorage.clear()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host), answer = answers['canvasConversation.preview']
    let go
    t.after(async () => { answers['canvasConversation.preview'] = answer; await act(async () => root.unmount()); host.remove() })
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: where + 1, shareId: 'share1', text: 'draw a flow from plan to ship' }))
    await settle(() => button('Keep changes'))
    answers['canvasConversation.preview'] = async (...params) => { await new Promise((resolve) => { go = resolve }); return answer(...params) }
    await say('add a test step before Ship')
    await settle(() => go)
    assert.deepEqual([button('Keep changes').disabled, button('Discard preview').disabled], [false, false])
    await act(async () => { button('Keep changes').dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
    await settle(() => named('canvasConversation.keep').length === 1 && !button('Keep changes'))
    assert.equal(named('canvasConversation.keep')[0][2], 'first')
    await act(async () => go())
    await settle(() => true)
    assert.ok(!button('Keep changes'), 'the late one is not shown')
  })

  test(`${where}: "discard it" is the button, and another thing asked for is said, not made on top`, async (t) => {
    calls.length = 0; revised.length = 0; failing = false; localStorage.clear()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    t.after(async () => { await act(async () => root.unmount()); host.remove() })
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: where + 2, shareId: 'share1', text: 'draw a flow from plan to ship' }))
    await settle(() => button('Keep changes'))
    await say('now make a poster for the launch')
    await settle(() => document.querySelector('[data-answers]'))
    assert.deepEqual(revised, [])
    assert.equal(document.querySelectorAll('[data-preview-card]').length, 1, 'it still waits')
    assert.deepEqual([...document.querySelectorAll('[data-answers] button')].map((b) => b.textContent), ['Keep it and make the poster', 'Drop it and make the poster', 'Stay with this one'])
    absent(document, '[data-keep-row]', 'one way to answer, never two rows that say nearly the same')
    await say('never mind')
    await settle(() => /Still this one, then/.test(words()))
    assert.ok(button('Keep changes'))
    await say('discard it')
    await settle(() => !button('Keep changes'))
    assert.equal(named('canvasConversation.preview').length, 1)
    assert.equal(named('canvasConversation.keep').length, 0)
  })
}

// A question of Slatebox's is what a yes answers, plain words press the buttons, and a Keep that can't be done loses nothing (2026-12-28).
for (const [where, View, given] of panels) {
  const opened = async (t, nonce, more = null) => {
    calls.length = 0; revised.length = 0; failing = false; localStorage.clear(); sessionStorage.clear()
    const was = { ...answers }, host = document.createElement('div'), makes = was['canvasConversation.preview'], sealed = async (...params) => ({ ...await makes(...params), ...more })
    document.body.appendChild(host)
    let root = createRoot(host)
    t.after(async () => { for (const name of Object.keys(answers)) delete answers[name]; Object.assign(answers, was); await act(async () => root.unmount()); host.remove() })
    if (more) answers['canvasConversation.preview'] = sealed
    // the page loaded again in the same tab: nothing is left but what the browser keeps
    makes.reload = async (bring) => { answers['canvasConversation.bring'] = bring; await act(async () => root.unmount()); root = createRoot(host); await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given)))) }
    makes.again = async () => { await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, { ...given })))) }
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: where + nonce, shareId: 'share1', text: 'draw a flow from plan to ship' }))
    await settle(() => button('Keep changes'))
    return makes
  }
  const speaks = (reply) => async (...params) => { revised.push([params[1], params[4]?.revise]); return { id: 'q', mode: 'draw', format: 'drawing', provider: 'ai', reply, labels: [], links: 0, warnings: [], calls: [] } }

  test(`${where}: "yes" to what Slatebox asked does what it offered; it never keeps the preview without it`, async (t) => {
    const makes = await opened(t, 'offer')
    answers['canvasConversation.preview'] = speaks('The title is 40 now. I can make it bigger too. Shall I?')
    await say('is the title easy to read?')
    await settle(() => /Shall I\?/.test(words()))
    answers['canvasConversation.preview'] = makes
    await say('yes')
    await settle(() => /A test step stands before Ship/.test(words()))
    assert.equal(named('canvasConversation.keep').length, 0)
    assert.deepEqual(revised.at(-1), ['Yes. You asked: “I can make it bigger too. Shall I?”', 'first'], 'with the question it answers')
    assert.equal(words().includes('You asked:'), false, 'they said yes, and that is what is shown')
    assert.ok(button('Keep changes'))
    // now nothing is asked but whether to keep it
    await say('yes')
    await settle(() => named('canvasConversation.keep').length === 1)
  })

  test(`${where}: "no" to what Slatebox asked leaves the preview, and asks no agent`, async (t) => {
    await opened(t, 'declined')
    answers['canvasConversation.preview'] = speaks('I can make the title bigger too. Shall I?')
    await say('is the title easy to read?')
    await settle(() => /Shall I\?/.test(words()))
    const asked = named('canvasConversation.preview').length
    await say('no thanks')
    await settle(() => words().includes('Still this one, then.'))
    assert.ok(button('Keep changes'))
    assert.deepEqual([named('canvasConversation.preview').length, named('canvasConversation.keep').length], [asked, 0])
  })

  test(`${where}: "Take it off or leave it on?" has two buttons that say what they do, under a reply and under the preview itself, and a typed "no" throws nothing away`, async (t) => {
    const ask = '“555-0133” is on the page. Take it off or leave it on?', makes = await opened(t, 'held', { tell: ask })
    await settle(() => button('Take it off'))
    assert.ok(button('Leave it on') && button('Keep changes'))
    answers['canvasConversation.preview'] = speaks('OK, still on the page: “555-0133”.')
    await act(async () => { button('Leave it on').click() })
    await settle(() => /still on the page/.test(words()))
    assert.deepEqual(revised.at(-1), ['Leave it on: “555-0133”', 'first']); none(button('Take it off'), 'answered')
    answers['canvasConversation.preview'] = speaks(`It is blue now. ${ask}`)
    await say('is it blue?')
    await settle(() => button('Take it off'))
    answers['canvasConversation.preview'] = makes
    await say('no')
    await settle(() => /A test step stands before Ship/.test(words()))
    assert.deepEqual(revised.at(-1), ['no', 'first']); assert.ok(button('Keep changes')); assert.equal(named('canvasConversation.keep').length, 0)
  })

  for (const [how, first] of [['after a change', true], ['on a page that was kept first', false]]) for (const by of ['put it back', 'the button', ...(first ? ['Undo'] : [])]) test(`${where}: what was taken off comes back by ${by === 'put it back' ? 'saying "put it back"' : by}, ${how}, and stays with the next change`, async (t) => {
    const took = 'I took “555-0133” off the page. Say “put it back” if you want it there.', ask = '“555-0133” is on the page. Take it off or leave it on?', sent = []
    const makes = await opened(t, `back ${by} ${first}`, { tell: ask })
    await settle(() => button('Take it off'))
    if (!first) { await act(async () => { button('Keep changes').click() }); await settle(() => !button('Keep changes') && button('Take it off')) }
    const made = answers['canvasConversation.preview']
    answers['canvasConversation.preview'] = async (...params) => { sent.push([params[1], params[2]]); return { ...await made(...params), ...(by !== 'Undo' && { change: undefined }), tell: took, ...(!first && { before: undefined }) } }
    await act(async () => { button('Take it off').click() })
    await settle(() => /I took/.test(words()) && button('Put it back'))
    assert.deepEqual(sent.at(-1)[0], 'Take it off: “555-0133”'); assert.ok(sent.at(-1)[1].at(-1).reply.includes(ask), 'the question goes along')
    const asked = sent.length
    if (by === 'put it back') await say(by); else await act(async () => { (by === 'Undo' ? button('Undo') : button('Put it back')).click() })
    await settle(() => /Back on the page: “555-0133”/.test(words()))
    assert.equal(sent.length, asked, 'no request'); assert.equal(Boolean(button('Keep changes')), first); assert.doesNotMatch(words(), /no earlier one/)
    await say('draw a flow from ship to test')
    await settle(() => sent.length > asked)
    const { heldBack } = await import('../web/app/imports/api/common/design/held-back.mjs'), { answersIn } = await import('../web/app/imports/api/common/design/held-asked.mjs'), [message, history] = sent.at(-1)
    assert.deepEqual(heldBack({ messages: [...history.map((turn) => turn.message), message], answers: answersIn(history, message) })?.values ?? [], [], 'the next change leaves it there')
  })

  test(`${where}: after it was taken off, "keep it" is the button Keep, and a change that did more is not undone by "put it back"`, async (t) => {
    const took = 'I took “555-0133” off the page. Say “put it back” if you want it there.', sent = []
    await opened(t, 'fine so', { tell: '“555-0133” is on the page. Take it off or leave it on?' })
    await settle(() => button('Take it off'))
    const made = answers['canvasConversation.preview']
    answers['canvasConversation.preview'] = async (...params) => { sent.push(params[1]); return { ...await made(...params), tell: took } }
    await say('take it off and make it blue')
    await settle(() => /I took/.test(words()) && button('Put it back'))
    await say('put it back')
    await settle(() => sent.length === 2)
    assert.equal(sent.at(-1), 'put it back'); assert.doesNotMatch(words(), /Back on the page/, 'the blue is not lost in silence')
    await settle(() => button('Put it back') && button('Keep changes'))
    await say('keep it')
    await settle(() => !button('Keep changes'))
    assert.equal(sent.length, 2, 'no request'); assert.doesNotMatch(words(), /Back on the page/)
  })

  test(`${where}: "Put it back or leave it off?" has its two buttons; one changes nothing and asks nobody, the other asks for the page with it`, async (t) => {
    const took = 'I took “555-0133” off the page. Say “put it back” if you want it there.', offer = '“555-0133” is off the page. Put it back or leave it off?', sent = []
    await opened(t, 'offered', { tell: '“555-0133” is on the page. Take it off or leave it on?' })
    await settle(() => button('Take it off'))
    const made = answers['canvasConversation.preview'], then = [took, offer, offer]
    answers['canvasConversation.preview'] = async (...params) => { sent.push(params[1]); return { ...await made(...params), tell: then.shift() ?? 'Done.' } }
    await act(async () => { button('Take it off').click() })
    await settle(() => /I took/.test(words()))
    await say('people have to be able to reach me')
    await settle(() => button('Leave it off') && button('Put it back'))
    await act(async () => { button('Leave it off').click() })
    await settle(() => !button('Leave it off'))
    assert.equal(sent.length, 2, 'no request'); assert.ok(button('Keep changes'), 'the page still waits')
    await say('people have to be able to reach me by phone')
    await settle(() => sent.length === 3 && button('Put it back'))
    await act(async () => { button('Put it back').click() })
    await settle(() => sent.length === 4)
    assert.equal(sent.at(-1), 'Put it back: “555-0133”'); assert.doesNotMatch(words(), /Back on the page/, 'only once it is')
  })

  test(`${where}: asked "Put it back or leave it off?" about the page as it is, "Put it back" is one step back, with no agent`, async (t) => {
    const took = 'I took “555-0133” off the page. Say “put it back” if you want it there.', offer = '“555-0133” is off the page. Put it back or leave it off?', sent = []
    await opened(t, 'offered as it is', { tell: '“555-0133” is on the page. Take it off or leave it on?' })
    await settle(() => button('Take it off'))
    const made = answers['canvasConversation.preview']
    answers['canvasConversation.preview'] = async (...params) => { sent.push(params[1]); return sent.length === 1 ? { ...await made(...params), tell: took } : { id: params[4]?.revise ?? 'x', reply: offer } }
    await act(async () => { button('Take it off').click() })
    await settle(() => /I took/.test(words()))
    await say('should I put it back?')
    await settle(() => button('Leave it off') && button('Put it back'))
    assert.ok(button('Keep changes'), 'the page still waits')
    await act(async () => { button('Put it back').click() })
    await settle(() => /Back on the page: “555-0133”/.test(words()))
    assert.equal(sent.length, 2, 'no request')
  })

  for (const by of ['the button', 'saying it', 'Undo']) test(`${where}: two things were taken off and one is asked about: ${by === 'Undo' ? 'Undo brings both back and names both' : `by ${by}, "Put it back" is no step back, which would bring both`}`, async (t) => {
    const two = '“555-0133”, “rosa@example.com”', sent = []
    await opened(t, `one of two ${by}`, { tell: `${two} are on the page. Take them off or leave them on?` })
    await settle(() => button('Take them off'))
    const made = answers['canvasConversation.preview'], then = [`I took ${two} off the page. Say “put it back” if you want it there.`, null, 'Back on the page: “555-0133”.']
    answers['canvasConversation.preview'] = async (...params) => { sent.push(params[1]); const tell = then[sent.length - 1]; return tell ? { ...await made(...params), change: undefined, tell } : { id: params[4]?.revise ?? 'x', reply: '“555-0133” is off the page. Put it back or leave it off?' } }
    await act(async () => { button('Take them off').click() })
    await settle(() => /I took/.test(words()))
    await say('put the number back')
    await settle(() => button('Leave it off') && button('Put it back'))
    if (by === 'saying it') await say('put it back'); else await act(async () => { button(by === 'Undo' ? 'Undo' : 'Put it back').click() })
    if (by === 'Undo') { await settle(() => /Back on the page/.test(words())); assert.ok(words().includes(`Back on the page: ${two}.`)); assert.equal(sent.length, 2); return }
    await settle(() => sent.length === 3)
    assert.equal(sent[2], by === 'saying it' ? 'put it back' : 'Put it back: “555-0133”'); assert.doesNotMatch(words(), /Back on the page: “555-0133”, /)
  })

  test(`${where}: while the question is open, words about something else go where they always go, and its two buttons stay`, async (t) => {
    const ask = '“555-0133” is on the page. Take it off or leave it on?', routes = {}, was = { ...answers }
    const tried = async (held) => {
      calls.length = 0; revised.length = 0; localStorage.clear(); sessionStorage.clear(); for (const name of Object.keys(answers)) delete answers[name]; Object.assign(answers, was)
      const host = document.createElement('div'), root = createRoot(host), out = []
      document.body.appendChild(host)
      answers['canvasConversation.preview'] = speaks(held ? `Here it is. ${ask}` : 'Here it is.')
      await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
      await act(async () => getDefaultStore().set(agentStarterRun, { nonce: `${where} open ${held}`, shareId: 'share1', text: 'draw a flow from plan to ship' }))
      await settle(() => /Here it is/.test(words()))
      answers['canvasConversation.preview'] = speaks('Done with that.')
      for (const said of ['make a workshop', 'every Monday post the issues from Linear here', 'pode mudar a cor para azul?', 'who can see this slate?']) {
        const from = calls.length
        await say(said)
        await settle(() => words().includes(said))
        await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 150) }) })
        out.push([said, ...calls.slice(from).map(([name]) => name).filter((name) => /preview|chat|Chat/i.test(name))])
        if (held) assert.ok(button('Take it off') && button('Leave it on') && words().includes(ask), `${said}: still asked: ${words()}`)
      }
      await act(async () => root.unmount()); host.remove()
      return out
    }
    t.after(() => { for (const name of Object.keys(answers)) delete answers[name]; Object.assign(answers, was); document.body.replaceChildren(); localStorage.clear(); sessionStorage.clear() })
    routes.without = await tried(false); routes.open = await tried(true)
    assert.deepEqual(routes.open, routes.without)
  })

  for (const said of ['never mind', 'forget it', 'cancel']) test(`${where}: "${said}" to a question of Slatebox's is a no to that; the preview stays`, async (t) => {
    await opened(t, 'asked ' + said)
    answers['canvasConversation.preview'] = speaks('I can make the title bigger too. Shall I?')
    await say('is the title easy to read?')
    await settle(() => /Shall I\?/.test(words()))
    await say(said)
    await settle(() => words().includes('Still this one, then.'))
    assert.ok(button('Keep changes'))
  })

  for (const said of ['never mind', 'stop', 'cancel that']) test(`${where}: "${said}" while it is being changed stops the change, and the one before still waits`, async (t) => {
    const makes = await opened(t, 'during ' + said)
    let go
    answers['canvasConversation.preview'] = async (...params) => { await new Promise((resolve) => { go = resolve }); return makes(...params) }
    await say('add a test step before Ship')
    await settle(() => go)
    await say(said)
    await settle(() => words().includes('Stopped. It is still the one you saw.'))
    await act(async () => { go(); await new Promise((resolve) => { setTimeout(resolve, 30) }) })
    assert.ok(button('Keep changes'))
    assert.doesNotMatch(words(), /A test step stands before Ship/)
    answers['canvasConversation.preview'] = makes
    await say('keep it')
    await settle(() => named('canvasConversation.keep').length === 1)
    assert.equal(named('canvasConversation.keep')[0][2], 'first')
  })

  test(`${where}: a server that has the preview no longer gets it back from the page, for Keep and for a change`, async (t) => {
    await opened(t, 'brought', { seal: 'sealed' })
    let has = false
    const makes = answers['canvasConversation.preview'], needs = (answer) => async (...params) => { if (!has) throw Object.assign(new Error('x'), { error: 'gone' }); return answer(...params) }
    Object.assign(answers, { 'canvasConversation.bring': async (_share, seal) => { has = seal === 'sealed'; return has && 'here' }, 'canvasConversation.preview': needs(makes), 'canvasConversation.keep': needs(answers['canvasConversation.keep']) })
    await say('add a test step before Ship')
    await settle(() => /A test step stands before Ship/.test(words()))
    assert.deepEqual(revised.at(-1), ['add a test step before Ship', 'first'], 'changed, not made anew')
    has = false
    await say('keep it')
    await settle(() => !button('Keep changes'))
    assert.equal(named('canvasConversation.bring').length, 2)
  })

  test(`${where}: a page loaded again while it waits shows it again, and Keep keeps it`, async (t) => {
    const at = await opened(t, 'loaded', { seal: 'sealed' })
    await at.reload(async () => 'here')
    await settle(() => button('Keep changes'))
    assert.equal(document.querySelectorAll('[data-preview-card]').length, 1)
    await say('keep it')
    await settle(() => named('canvasConversation.keep').length === 1 && !button('Keep changes'))
    await at.reload(async () => 'here')
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 60) }) })
    none(button('Keep changes'), 'and once kept it waits no more')
  })

  test(`${where}: signing out with a change that waits leaves none of it in the tab, whatever is drawn again meanwhile`, async (t) => {
    const at = await opened(t, 'leaves', { seal: 'sealed' }), kept = () => Object.keys(sessionStorage).filter((key) => key.startsWith('slatebox:waits:'))
    t.after(() => { globalThis.__meteor.userId = () => 'ada' })
    assert.deepEqual(kept().map((key) => key.split(':')[2]), ['ada'])
    // somebody signs in or out while it is on the screen: it is not theirs
    for (const next of [null, 'ben']) {
      globalThis.__meteor.userId = () => next
      sessionStorage.clear()
      await at.again()
      assert.deepEqual(kept(), [])
    }
    // Sign out itself takes a few seconds, in which the person is still signed in
    globalThis.__meteor.userId = () => where
    await say('make it bigger')
    await settle(() => kept().some((key) => key.includes(where)))
    forgetWordsHere({ session: sessionStorage, local: localStorage, userId: where, everyone: true })
    await say('and once more')
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 60) }) })
    assert.deepEqual(kept(), [])
  })

  test(`${where}: what was said is kept for who said it, under nobody's name when they leave, and not for who is here next`, async (t) => {
    const at = await opened(t, 'whose'), talks = () => Object.keys(localStorage).filter((key) => /^(slatebox:native-chat|slatebox-(workshop|map)-studio):/.test(key)).map((key) => key.split(':').at(-2)).sort()
    t.after(() => { globalThis.__meteor.userId = () => 'ada' })
    await say('make the title blue')
    await settle(() => talks().length === 1)
    assert.deepEqual(talks(), ['ada'])
    for (const next of [null, 'ben']) {
      globalThis.__meteor.userId = () => next
      localStorage.clear()
      await at.again()
      await say('make it red')
      await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 60) }) })
      assert.deepEqual(talks(), [], `signed in: ${next}`)
    }
  })

  test(`${where}: loaded again after the slate moved on, it says so and can be made again; one that is kept already is gone`, async (t) => {
    const at = await opened(t, 'moved', { seal: 'sealed' })
    await at.reload(async () => 'stale')
    await settle(() => button('Make it again'))
    assert.match(words(), /Your slate changed after this preview/)
    await at.reload(async () => 'kept')
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 60) }) })
    assert.equal(button('Keep changes') ?? button('Make it again'), undefined)
  })

  for (const [said, kept] of [['accept', 1], ['save it', 1], ['decline', 0], ['never mind', 0], ['discard the changes', 0]]) test(`${where}: "${said}" ${kept ? 'keeps' : 'discards'} it, and no agent is asked`, async (t) => {
    await opened(t, said)
    const asked = named('canvasConversation.preview').length
    await say(said)
    await settle(() => !button('Keep changes'))
    assert.deepEqual([named('canvasConversation.keep').length, named('canvasConversation.preview').length], [kept, asked])
  })

  for (const back of ['undo', 'bring it back', null]) test(`${where}: discarded, then ${back ? `"${back}"` : 'the button'} brings it back, to be kept`, async (t) => {
    await opened(t, 'back ' + back)
    const asked = named('canvasConversation.preview').length, press = (name) => act(async () => { button(name).dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
    if (back) await say('never mind'); else await press('Discard preview')
    await settle(() => !button('Keep changes') && button('Bring it back'))
    if (back) await say(back); else await press('Bring it back')
    await settle(() => button('Keep changes'))
    none(button('Bring it back'))
    assert.equal(document.querySelectorAll('[data-preview-card]').length, 1)
    await say('keep it')
    await settle(() => named('canvasConversation.keep').length === 1)
    assert.deepEqual([named('canvasConversation.keep')[0][2], named('canvasConversation.preview').length], ['first', asked], 'the same one, and no agent asked')
  })

  for (const [error, why] of [['gone', /I no longer have this one/], ['refused', /didn’t take this one/], ['stale', /Your slate changed after this preview/]]) test(`${where}: a Keep that can't be done (${error}) says why, and what was shown is still there, to be made again`, async (t) => {
    await opened(t, error)
    answers['canvasConversation.keep'] = async () => { throw Object.assign(new Error('x'), { error, reason: 'x' }) }
    await say('keep it')
    await settle(() => button('Make it again'))
    assert.match(words(), why)
    if (error !== 'stale') assert.doesNotMatch(words(), /Your slate changed/)
    assert.equal(document.querySelectorAll('[data-preview-card]').length, 1)
    await act(async () => { button('Make it again').dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
    await settle(() => button('Keep changes'))
    assert.equal(named('canvasConversation.preview').at(-1)[2], 'draw a flow from plan to ship')
  })
}

// Somebody who changes their mind while a preview waits: "Keep the newsletter first?" is answered by a yes or a no, typed or
// pressed, and what they asked for is made next; words that waited to change a preview are theirs again when it is discarded.
const THING = 'make a flyer for the bake sale'
const openedWith = async (t, View, given, nonce) => {
  calls.length = 0; revised.length = 0; failing = false; localStorage.clear()
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  const draw = (props) => act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, { ...given, ...props }))))
  await draw()
  await act(async () => getDefaultStore().set(agentStarterRun, { nonce, shareId: 'share1', text: 'draw a flow from plan to ship' }))
  await settle(() => button('Keep changes'))
  return { root, draw }
}
for (const [where, View, given] of panels) {
  const waiting = (t, nonce, more = {}) => openedWith(t, View, { ...given, ...more }, where + nonce)
  const press = (name) => act(async () => { button(name).dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  const ways = { 'a typed yes': [() => say('yes'), 1], 'a typed no': [() => say('no'), 0], 'Keep it': [() => press('Keep it and make the flyer'), 1], 'Drop it': [() => press('Drop it and make the flyer'), 0] }
  for (const [name, [answer, kept]] of Object.entries(ways)) {
    test(`${where}: another thing asked for while a preview waits is made after ${name}`, async (t) => {
      await waiting(t, name)
      await say(THING)
      await settle(() => document.querySelector('[data-answers]'))
      assert.equal(document.querySelector('textarea[aria-label="Message Slatebox"]').placeholder, 'Answer in your own words')
      await answer()
      await settle(() => named('canvasConversation.preview').length === 2)
      assert.deepEqual(revised, [], 'it is no change to the one that waited')
      assert.equal(named('canvasConversation.preview')[1][2], THING)
      assert.equal(named('canvasConversation.keep').length, kept)
      await settle(() => button('Keep changes'))
      assert.equal(words().split(THING).length, 2, 'their words stand once: ' + words())
    })
  }
  test(`${where}: words that waited to change a preview are in the box again when it is discarded, and nothing is sent`, async (t) => {
    const answer = answers['canvasConversation.preview']
    t.after(() => { answers['canvasConversation.preview'] = answer })
    await waiting(t, 'next')
    let go
    answers['canvasConversation.preview'] = async (...params) => { await new Promise((resolve) => { go = resolve }); return answer(...params) }
    await say('make it warmer')
    await settle(() => go)
    await say('and make it blue')
    await settle(() => document.querySelector('[data-next-words]'))
    const asked = named('canvasConversation.preview').length
    await press('Discard preview')
    await settle(() => !button('Keep changes'))
    await act(async () => go())
    await settle(() => true)
    assert.equal(named('canvasConversation.preview').length, asked, 'sent, with nothing there to change')
    assert.equal(document.querySelector('textarea[aria-label="Message Slatebox"]').value, 'and make it blue')
    absent(document, '[data-next-words]')
    assert.doesNotMatch(words(), /still the one you saw/, 'it is gone')
  })
  test(`${where}: closed with a preview waiting, its keys stand over the canvas, and Ask Slatebox says it holds something`, async (t) => {
    const over = document.body.appendChild(document.createElement('div'))
    t.after(() => over.remove())
    let opened = 0
    const { draw } = await waiting(t, 'closed')
    absent(over, '[data-preview-bar]')
    await draw({ canvasBar: over, away: true, onOpen: () => { opened += 1 } })
    const bar = over.querySelector('[data-preview-bar]')
    assert.deepEqual([...bar.querySelectorAll('button')].map((b) => b.textContent), ['Keep changes', 'Discard preview', 'Open Ask Slatebox'])
    assert.equal(bar.querySelector('[role=status]').textContent, 'Proposed change on the canvas. It is not kept yet.')
    await act(async () => { bar.querySelector('[data-preview-bar-open]').dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
    assert.equal(opened, 1)
    await act(async () => { bar.querySelector('button').dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
    await settle(() => named('canvasConversation.keep').length === 1 && !over.querySelector('[data-preview-bar]'))
    // words not sent yet hold it too
    assert.equal(getDefaultStore().get(conversationHolds), false)
    await act(async () => {
      const box = document.querySelector('textarea[aria-label="Message Slatebox"]')
      Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box, 'and then')
      box.dispatchEvent(new win.Event('input', { bubbles: true }))
    })
    assert.equal(getDefaultStore().get(conversationHolds), true)
  })
}

test('beside one board too, another thing is the slate\'s own, however they begin', async (t) => {
  // (a map somebody has named: one nobody has touched takes the first words as its own)
  const plan = { ...map, model: { ...map.model, title: 'Spring plan' } }
  await openedWith(t, BoardPanel, { ...panels[1][2], board: plan, boards: [plan] }, 'one board')
  await say('actually ' + THING)
  await settle(() => document.querySelector('[data-answers]'))
  await say('yes')
  await settle(() => named('canvasConversation.preview').length === 2)
  assert.equal(named('canvasConversation.preview')[1][2], 'actually ' + THING)
  await settle(() => button('Keep changes'))
})
// TEST, 2026-12-31: a first request in German for a drawing and a board: the board came, and the drawing's words went to the board's agent.
const PLANNED = {
  German: 'Draw zeichne den Umzug unseres Teams von Jira zu Linear: die Phasen, die \u00dcbergaben und wer sie macht',
  Spanish: 'Draw la mudanza de nuestro equipo de Jira a Linear: las fases, las entregas y qui\u00e9n las hace',
  French: 'Draw les \u00e9tapes du lancement de notre application, de la version b\u00eata au jour du lancement',
  Japanese: 'Draw \u5f15\u3063\u8d8a\u3057\u5f53\u65e5\u306e\u6d41\u308c',
  // English, naming two parts of the board and its own words, and one that reads like a card of the page's own
  English: 'Draw how the columns of our board move from Plan to Ship',
  'like a share': 'Draw who may share this slate and export it',
}
const beside = async (t, more = {}, { again = false } = {}) => {
  calls.length = 0
  if (!again) localStorage.clear()
  const host = document.createElement('div'), root = createRoot(host)
  document.body.appendChild(host)
  const leave = async () => { await act(async () => root.unmount()); host.remove() }
  t.after(leave)
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(BoardPanel, { ...panels[1][2], board: map, boards: [map], ...more }))))
  return leave
}
const asks = () => calls.filter(([name]) => /\.preview$|Chat$/.test(name))
const lanes = { ...map, model: createLaneWorkshop() }
for (const [language, text] of Object.entries(PLANNED)) {
  for (const [kind, one] of [['a map', map], ['a board of lanes', lanes]]) {
    test(`the drawing a start page planned beside ${kind} is drawn on the slate: ${language}`, async (t) => {
      await beside(t, { board: one, boards: [one], planned: text })
      await act(async () => getDefaultStore().set(agentStarterRun, { nonce: language + kind, shareId: 'share1', text, quiet: true }))
      await settle(() => asks().length)
      assert.deepEqual(asks().map(([name, , words]) => [name, words]), [['canvasConversation.preview', text]])
      await settle(() => button('Keep changes'))
    })
  }
}
test('the plan\'s drawing that failed is drawn on the slate when it is asked again, on a page opened anew too', async (t) => {
  const was = answers['canvasConversation.preview'], text = PLANNED.German
  t.after(() => { answers['canvasConversation.preview'] = was })
  answers['canvasConversation.preview'] = async () => { throw Object.assign(new Error('no'), { error: 'unavailable', reason: 'The agent could not do that.' }) }
  const leave = await beside(t, { planned: text })
  await act(async () => getDefaultStore().set(agentStarterRun, { nonce: 'again', shareId: 'share1', text, quiet: true }))
  await settle(() => button('Try again'))
  await leave()
  await beside(t, { planned: text }, { again: true })
  await settle(() => button('Try again'))
  answers['canvasConversation.preview'] = was
  await act(async () => { button('Try again').dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  await settle(() => button('Keep changes'))
  assert.deepEqual(asks().map(([name, , words]) => [name, words]), [['canvasConversation.preview', text]])
})
// The opposite: only the plan's own words, whole, are the slate's. What a person says of the board is asked of the board first.
for (const text of ['Verschiebe die Karte Entwurf in die letzte Spalte', 'Mueve la tarjeta Borrador a la \u00faltima columna', 'D\u00e9place la carte Brouillon dans la derni\u00e8re colonne', 'Why is this board so full?', PLANNED.German + ', bitte in der letzten Spalte']) {
  test(`on a slate whose plan had a drawing, the board is still asked first: ${text}`, async (t) => {
    answers['workshops.laneChat'] = async () => ({ reply: 'Which card do you mean?' })
    t.after(() => { delete answers['workshops.laneChat'] })
    await beside(t, { board: lanes, boards: [lanes], planned: PLANNED.German })
    await settle(() => document.querySelector('textarea[aria-label="Message Slatebox"]'))
    await say(text)
    await settle(() => asks().length)
    assert.equal(asks()[0][0], 'workshops.laneChat')
  })
}
for (const [where, View, given, made, kept] of [['a board that is kept brings another panel', Panel, panels[0][2], { mode: 'play' }, { kept: true }], ['a Keep that opens the page again', BoardPanel, panels[1][2], {}, {}]])
  test(`${where}: what was asked for next is in the message box there`, async (t) => {
    const was = answers['canvasConversation.keep']
    t.after(() => { first = null; answers['canvasConversation.keep'] = was })
    first = () => preview('first', ['Plan', 'Ship'], made)
    answers['canvasConversation.keep'] = async () => kept
    await openedWith(t, View, given, where)
    await say(THING)
    await settle(() => document.querySelector('[data-answers]'))
    await say('yes')
    await settle(() => named('canvasConversation.keep').length === 1 && localStorage.getItem('slatebox:ask-draft'))
    assert.equal(JSON.parse(localStorage.getItem('slatebox:ask-draft')).text, THING)
    assert.equal(named('canvasConversation.preview').length, 1, 'nothing is made in a panel that goes away')
  })

test('what was typed on the start page goes on in the message box: it has focus, except where a finger would bring up a keyboard', async (t) => {
  const { makeAtom } = await import('../web/app/imports/ui/jotai/make.mjs')
  const finger = win.matchMedia
  t.after(() => { win.matchMedia = globalThis.matchMedia = finger })
  for (const coarse of [true, false]) {
    calls.length = 0; localStorage.clear()
    win.matchMedia = globalThis.matchMedia = (query) => ({ ...finger(query), matches: coarse && /coarse/.test(query) })
    const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
    const gone = async () => { if (host.isConnected) { await act(async () => root.unmount()); host.remove() } }
    t.after(gone)
    getDefaultStore().set(makeAtom, { make: null, text: 'a mind map of our church year', via: 'page', at: Date.now() })
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(Panel, { ...panels[0][2], canEdit: true }))))
    await settle(() => button('Keep changes'))
    assert.equal(document.activeElement?.getAttribute('aria-label') ?? 'nothing', coarse ? 'nothing' : 'Message Slatebox')
    await gone()
  }
})

// A talk in which a file was sent (kept in this browser), and what is said after it.
const FILE = { id: 'att_1', name: 'January events.docx', kind: 'document' }
const KEPT = {
  'on a plain slate': (reply) => localStorage.setItem('slatebox:native-chat:ada:share1', JSON.stringify([{ id: 't1', message: 'make a newsletter from this', reply, files: [FILE] }])),
  'beside boards': (reply) => localStorage.setItem('slatebox-map-studio:ada:share1', JSON.stringify([{ role: 'user', content: 'make a newsletter from this', files: [FILE] }, { role: 'assistant', content: reply }])),
}
// A flyer told in nine short messages, after one that is done: all nine go along, the done one does not.
const TOLD = ['the chili cook-off', 'Saturday, October 9', '2 to 6 pm', 'Lincoln Park', '210 Elm Avenue', 'entry is $5', 'call Dana at 555-0142', 'bring a bowl', `kids eat free ${'and so does the band '.repeat(60)}until five`]
const TALKS = {
  'on a plain slate': (rows) => localStorage.setItem('slatebox:native-chat:ada:share1', JSON.stringify(rows.map(([message, reply], i) => ({ id: `t${i}`, message, reply })))),
  'beside boards': (rows) => localStorage.setItem('slatebox-map-studio:ada:share1', JSON.stringify(rows.flatMap(([message, reply]) => [{ role: 'user', content: message }, { role: 'assistant', content: reply }]))),
}
for (const [where, View, given] of panels) {
  test(`${where}: everything said since the last finished piece goes along with the next message, whole`, async (t) => {
    calls.length = 0; revised.length = 0; failing = false; localStorage.clear()
    TALKS[where]([['draw the bake sale', 'Added 3 notes: Cakes, Tea and Till.'], ...TOLD.map((said) => [said, 'Noted. What else?'])])
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    t.after(async () => { await act(async () => root.unmount()); host.remove() })
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
    await settle(() => /kids eat free/.test(words()))
    await say('draw three notes with all of that')
    await settle(() => named('canvasConversation.preview').length === 1)
    const [, , , history] = named('canvasConversation.preview')[0]
    assert.deepEqual(history.map(({ message }) => message), TOLD)
  })
}
for (const [where, View, given] of panels) {
  test(`${where}: the answer to a question about a file takes the file along, says what was left out, and the server is told a file is in the talk`, async (t) => {
    calls.length = 0; revised.length = 0; failing = false; localStorage.clear()
    KEPT[where]('Which of the two evenings?')
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    t.after(async () => { first = null; await act(async () => root.unmount()); host.remove() })
    let gone = false
    first = (...params) => {
      if (gone && params[4]?.files) throw Object.assign(new Error('gone'), { error: 'file-gone', reason: 'That file is no longer kept.' })
      return { id: 'r', mode: 'draw', format: 'drawing', provider: 'ai', reply: 'The ninth, then?', files: [{ ...FILE, used: true, say: 'I read the first 30 of 61 pages.' }], labels: [], links: 0, warnings: [], calls: [] }
    }
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
    await settle(() => /Which of the two evenings/.test(words()))
    await say('draw the first one with its times')
    await settle(() => /The ninth, then/.test(words()))
    assert.match(words(), /I read the first 30 of 61 pages\./)
    const [, , , history, , view] = named('canvasConversation.preview')[0]
    assert.deepEqual(view.files, [FILE.id])
    assert.deepEqual(history.map(({ files }) => files), [true])
    assert.equal(words().split(FILE.name).length, 2, 'its chip stands once, with the message it was sent with')
    // a file that is no longer kept: the same words go without it, once
    gone = true
    await say('draw the ninth and no other one')
    await settle(() => named('canvasConversation.preview').length === 3)
    assert.deepEqual(named('canvasConversation.preview').slice(1).map((params) => params[5]?.files ?? null), [[FILE.id], null])
    await settle(() => words().split('The ninth, then').length === 3)
    assert.doesNotMatch(words(), /no longer kept/)
  })
}

test("a board's own change that waited is brought back after Discard, as it was, and Keep saves it", async (t) => {
  calls.length = 0; localStorage.clear(); sessionStorage.clear()
  const lanes = createLaneWorkshop({ title: 'Plan', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Done' }], cards: [] }), saved = []
  function Held() {
    const [preview, setPreview] = React.useState(null)
    const one = { ...map, model: lanes, preview, setPreview, save: async (...of) => { saved.push(of); return true } }
    return React.createElement(MemoryRouter, null, React.createElement(BoardPanel, { ...props, board: one, boards: [one], onChangeBoard() {} }))
  }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  await act(async () => root.render(React.createElement(Held)))
  await say('add a card called Print the posters to To do')
  await settle(() => button('Keep changes'))
  await say('never mind')
  await settle(() => button('Bring it back'))
  await say('undo')
  await settle(() => button('Keep changes'))
  assert.match(words(), /Here it is again/)
  await say('keep it')
  await settle(() => saved.length === 1)
  assert.match(JSON.stringify(saved[0]), /Print the posters/)
})

test('the card lists the words that change on arrows beside the notes it rewrites', async () => {
  const { PreviewChanges } = await import('../web/app/imports/ui/components/PreviewCard.jsx')
  const host = document.createElement('div'), root = createRoot(host), lineWords = [{ id: 'l1', on: 'api → db', before: 'DATABASE_URL', after: 'billing data' }, { id: 'l2', on: 'web → api', before: 'api:4000', after: '' }]
  await act(async () => root.render(React.createElement(PreviewChanges, { draft: { labels: ['Changes 2 lines'], changes: [], what: ['The words on 2 arrows change.'], lineWords } })))
  const list = host.querySelector('[aria-label="Words this changes on lines"]')
  assert.deepEqual([...list.querySelectorAll('li')].map((li) => li.textContent), ['api → db: DATABASE_URL → billing data', 'web → api: api:4000 → no words'])
  await act(async () => root.render(React.createElement(PreviewChanges, { draft: { labels: [], changes: [], what: ['The arrow from “api” to “db” says “billing data” now.'], lineWords: lineWords.slice(0, 1) } })))
  assert.equal(host.querySelectorAll('li').length, 0, 'said once')
  await act(async () => root.unmount())
})

// Finished designs that wait (the agent makes no new one today) and something else asked for meanwhile: both stay (design/useDesignTalk.jsx).
const engine = { getAllNodes: () => [], getNode: () => null, getSelectedNodes: () => [], element: document.createElement('div') }
for (const [where, View, given] of panels) test(`${where}: ready-made designs are offered at the day's pause, go on waiting while a drawing is made, and are taken after it`, async (t) => {
  calls.length = 0; failing = false; localStorage.clear()
  const reason = "Designs didn't work out several times today, so new ones go on tomorrow. You weren't charged for them. You can still ask for a board, a drawing or a presentation."
  let hold = null
  first = async (_share, message) => {
    if (/Instagram/.test(message)) throw Object.assign(new Error(reason), { error: 'nothing-made-limit', reason, details: { paused: 'designs' } })
    if (/slowly/.test(message)) await new Promise((resolve) => { hold = resolve })
    return preview('boxes', ['Welcome', 'This week', 'Bake sale'])
  }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  t.after(async () => { first = null; hold?.(); await act(async () => root.unmount()); host.remove() })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, { ...given, canEdit: true, slateNow: () => ({ shareId: 'share1', options: {}, v2: engine }) }))))
  await settle(() => document.querySelector('textarea[aria-label="Message Slatebox"]'))
  const use = () => document.querySelector('[data-design-use]'), waits = () => [...document.querySelectorAll('[data-designs-wait]')].map((el) => el.textContent.trim())
  await say("Make an Instagram post for our bakery grand opening, Saturday May 3 at 9am, 12 Oak Street")
  await settle(() => use())
  assert.ok(words().includes(`${reason} These are ready-made, and cost nothing.`), words().slice(-900))
  assert.deepEqual([use().disabled, waits()], [false, []])

  // stopped on the way: they are still there
  await say('Draw three boxes slowly: Welcome, This week, Bake sale')
  await settle(() => hold)
  await act(async () => { document.querySelector('[data-ask-stop]').click() })
  hold()
  await settle(() => /Stopped\. Nothing was added\./.test(words()))
  assert.ok(use(), 'they go on waiting')

  await say('Draw three boxes: Welcome, This week, Bake sale')
  await settle(() => button('Keep changes'))
  assert.doesNotMatch(words(), /I did not understand that|One thing at a time/)
  assert.deepEqual(waits(), ['The three designs still wait.'])
  assert.equal(use().disabled, true, 'what waits for its Keep comes first')
  assert.match(document.querySelector('[data-design-after]').textContent, /^Keep or discard what is on the slate first\.$/)
  const asked = calls.length
  await say('the second one')
  await settle(() => /the second one[^]*Keep or discard what is on the slate first\./.test(words()))
  assert.equal(calls.length, asked, 'said without the agent')
  assert.ok(document.querySelector('[data-designs-wait]').classList.contains('MuiTypography-body2'), 'in the size of the reply it stands under')
  await act(async () => { button('Discard preview').click() })
  await settle(() => !button('Keep changes'))
  assert.deepEqual([use().disabled, waits(), document.querySelector('[data-design-after]')], [false, ['The three designs still wait.'], null])
  await act(async () => { document.querySelector('[data-design-drop]').click() })
  await settle(() => !use())
  assert.deepEqual(waits(), [], 'put away, and no longer said to wait')
})

// A pasted diagram is saved by its importer in one go, which Stop does not reach: what is said is true at every moment, and
// Try again has the diagram's own text (pasted-diagram.mjs, both panels' putPasted).
const PASTED = 'graph TD\nA[Late parcel]-->B[Ask the carrier]\nB-->C[Refund]'
for (const [where, View, given] of panels) {
  const openTalk = async (t) => {
    // (an import the test before left under way is not this one's to go on with: useHandOver.js)
    getDefaultStore().set(answerOnItsWay, null)
    calls.length = 0; localStorage.clear(); sessionStorage.clear(); forgetWordsHere()
    let nodes = '[]', answer, refuse
    answers['slates.importMermaid'] = () => new Promise((resolve, reject) => { answer = () => { nodes = '["drawn"]'; resolve({ ok: true, message: 'Imported a Mermaid flowchart: 3 notes, 2 lines.', warnings: [], revision: 7 }) }; refuse = () => reject(Object.assign(new Error('no'), { error: 'rate_limited', reason: 'Wait a moment.' })) })
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    t.after(async () => { delete answers['slates.importMermaid']; await act(async () => root.unmount()); host.remove() })
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, { ...given, canEdit: true, readNodes: () => nodes, onKeeping: (p) => { p.catch(() => {}) } }))))
    await settle(() => document.querySelector('textarea[aria-label="Message Slatebox"]'))
    return { answer: () => act(async () => answer()), refuse: () => act(async () => refuse()) }
  }
  const stop = async () => { await act(async () => document.querySelector('button[aria-label^="Stop"]').click()) }

  test(`${where}: a pasted diagram stopped too late is said to be there, and Try again sends only what was asked about it`, async (t) => {
    const importer = await openTalk(t)
    await say('Make this nicer:\n' + PASTED)
    await settle(() => named('slates.importMermaid').length === 1)
    await stop()
    assert.match(words(), /already on its way/)
    assert.doesNotMatch(words(), /Nothing was added/)
    assert.equal(button('Try again'), undefined, 'not twice while the first may still land')
    await importer.answer()
    await settle(() => /on the slate before you stopped/.test(words()))
    assert.equal(named('canvasConversation.preview').length, 0, 'the words wait')
    await act(async () => button('Try again').click())
    await settle(() => named('canvasConversation.preview').length === 1)
    assert.equal(named('canvasConversation.preview')[0][2], 'Make this nicer')
    assert.equal(named('slates.importMermaid').length, 1)
  })

  test(`${where}: stopped, and the importer took nothing: that is said, and Try again has the whole text`, async (t) => {
    const importer = await openTalk(t)
    await say('Make this nicer:\n' + PASTED)
    await settle(() => named('slates.importMermaid').length === 1)
    await stop()
    await importer.refuse()
    await settle(() => /Nothing was added/.test(words()))
    await act(async () => button('Try again').click())
    await settle(() => named('slates.importMermaid').length === 2)
    assert.equal(named('slates.importMermaid')[1][1].mermaid, PASTED)
  })

  test(`${where}: a question about a pasted diagram goes to the agent whole, and nothing is drawn first`, async (t) => {
    await openTalk(t)
    await say('What does this do?\n' + PASTED)
    await settle(() => named('canvasConversation.preview').length === 1)
    assert.equal(named('canvasConversation.preview')[0][2], 'What does this do?\n' + PASTED)
    assert.equal(named('slates.importMermaid').length, 0)
  })
}
