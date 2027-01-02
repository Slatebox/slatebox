// Ask Slatebox where designs are on, on a plain slate and beside a board: a design asked for, a preview with nothing in it, somebody told
// to sign in, a Keep that can never work. The real panels under jsdom (as drawing-keep-render.test.mjs); the server is a stand-in.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { none } from './dom-assert.mjs'
import test from 'node:test'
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
  isClient: true, isServer: false, startup() {}, userId: () => 'ada', user: () => ({ _id: 'ada', orgId: 'team-of-ada', profile: { name: 'Ada' } }), settings: { public: {} },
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

const calls = []
const answers = { 'workshops.account': () => ({ canGenerate: true }) }
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'ada', user: () => ({ _id: 'ada', profile: { name: 'Ada' } }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, ...args) => { calls.push([name, ...args]); return answers[name] ? answers[name](...args) : undefined },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
await import('../web/app/imports/ui/studioParts.js') // the studio's part is beside the page's (withStudio.mjs)
const { default: Panel } = await import('../web/app/imports/ui/components/NativeCanvasConversation.jsx')
const { default: BoardPanel } = await import('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
const { KEEP_WHY, NOTHING_MADE } = await import('../web/app/imports/api/common/conversation-preview.mjs')
const { createLaneWorkshop } = await import('slateboxjs/workshops/model')

const settle = async (until) => {
  for (let i = 0; i < 200; i++) {
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 10) }) })
    if (until()) return
  }
  assert.fail(`never came: ${until}\n${document.body.textContent.slice(0, 600)}`)
}
const button = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name)
const press = (el) => act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
const box = () => document.querySelector('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])')
const say = async (words) => {
  await settle(() => box() && !box().disabled)
  await act(async () => { Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box(), words); box().dispatchEvent(new win.Event('input', { bubbles: true })) })
  await act(async () => { box().closest('form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })) })
}
const asked = () => calls.filter(([name]) => name === 'canvasConversation.preview')
const drawn = (more = {}) => ({ id: 'p1', mode: 'draw', format: 'notes', provider: 'ai', labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [], canvas: { nodes: [], links: [], changed: [] }, ...more })

const lanes = createLaneWorkshop({ title: 'Sprint plan', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Done' }], cards: [] })
const board = { boardId: 'b1', model: lanes, revision: 1, preview: null, setPreview() {}, selection: null, clearSelection() {}, focus: false, save: async () => true, toCanvas: (p) => p, reshape: async () => true }
const props = { shareId: 'share1', readNodes: () => '[]', slateNow: () => null, readFrame: () => null, onClose() {}, onKeep() {}, onKept() {}, onPreview() {} }
const ORDERS = 'draw how our orders get from the shop to the door'
const FLYER = 'make a flyer for our team offsite, April 9, Pine Lodge'
const panels = [
  ['on a plain slate', Panel, { ...props, canEdit: true, board: { _id: 's1', shareId: 'share1', nodes: [], options: {} } }],
  ['beside a board', BoardPanel, { ...props, board, boards: [board], onChangeBoard() {} }],
]
async function open(t, View, given) {
  calls.length = 0
  localStorage.clear()
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
}

// a slate named after words nobody takes up: a guest where guests have no agent reads whom it is for, with Sign in and the words kept
{
  const PLATE = 'Make a 100 x 60 x 8 mm plate for a NEMA 17 motor'
  const slate = (options = { creationBrief: PLATE }, nodes = []) => ({ ...props, canEdit: true, board: { _id: 's1', shareId: 'share1', nodes, options } })
  const order = [{ options: { id: 'n1', text: 'Order' } }]
  // who, the server's public settings, the slate → their words, "for signed-in members", "guests cannot", Sign in, the press that drafts
  for (const [name, guest, here, given, reads] of [
    ['a guest', true, { start: { textTalk: true } }, slate(), [true, true, false, true, false]],
    ['a guest where no agent answers', true, { start: { textTalk: false } }, slate(), [true, false, true, true, false]],
    ['a guest where guests have the agent', true, { start: { textTalk: true }, metered: true }, slate(), [true, false, false, false, true]],
    ['a member', false, { start: { textTalk: true } }, slate(), [true, false, false, false, true]],
    ['a member of a server with the meter', false, { start: { textTalk: true }, metered: true }, slate(), [true, false, false, false, true]],
    ['a guest who only looks', true, { start: { textTalk: true } }, { ...slate(), canEdit: false }, [true, false, false, false, false]],
    ['a guest, and something stands there', true, { start: { textTalk: true } }, slate(undefined, order), [true, false, false, false, false]],
    ['a guest on a slate of no words', true, { start: { textTalk: true } }, slate({}), [false, false, false, false, false]],
    ['a member on a slate of no words', false, { start: { textTalk: true } }, slate({}), [false, false, false, false, false]],
  ]) test(`words nobody took up, ${name}`, { timeout: 30000 }, async (t) => {
    const { user, settings } = globalThis.__meteor, who = { ...user(), isAnonymous: guest }
    t.after(() => { Object.assign(globalThis.__meteor, { user, settings }) }) // (gives nothing back: the stand-in answers to any name, and would be waited for)
    Object.assign(globalThis.__meteor, { user: () => who, settings: { public: here } })
    await open(t, Panel, given)
    const said = document.body.textContent
    assert.deepEqual([said.includes(PLATE), /for signed-in members of this install/.test(said), /guests cannot use it on this install/.test(said), Boolean(button('Sign in')), Boolean(button('Draft from this brief'))], reads)
    assert.ok(box(), 'the chat is drawn whole, its message box too')
    assert.equal(asked().length, 0)
    if (!button('Sign in')) return
    await press(button('Sign in'))
    assert.equal(JSON.parse(localStorage.getItem('slatebox:ask-draft')).text, PLATE)
  })
}

for (const [where, View, given] of panels) {
  test(`${where}: a flyer is asked for as a design, and one that holds nothing is said, never offered to keep`, async (t) => {
    answers['canvasConversation.preview'] = () => drawn()
    await open(t, View, given)
    await say(FLYER)
    await settle(() => document.body.textContent.includes(NOTHING_MADE))
    assert.equal(asked().length, 1)
    assert.equal(asked()[0][2], FLYER)
    assert.equal(asked()[0][5]?.choose, true, 'there may be some to choose from')
    assert.deepEqual(asked()[0][6], { teamId: 'team-of-ada' }, 'the team the page shows goes with it')
    none(button('Keep changes'))
    await settle(() => !box().disabled)
    assert.equal(box().value, FLYER, 'their words are back in the box')
    assert.ok(button('Try again'))
  })

  test(`${where}: somebody told to sign in has the button right there, and their words`, async (t) => {
    answers['workshops.laneChat'] = answers['canvasConversation.preview'] = () => { throw Object.assign(new Error('no'), { error: 'drafting-off', reason: 'Sign in to use it.', details: { signIn: true } }) }
    await open(t, View, given)
    await say(ORDERS)
    await settle(() => document.querySelector('[data-sign-in-to-ask]') && !box().disabled)
    assert.equal(box().value, ORDERS)
    await press(document.querySelector('[data-sign-in-to-ask]'))
    assert.equal(JSON.parse(localStorage.getItem('slatebox:ask-draft')).text, ORDERS)
  })

  test(`${where}: a Keep that can never work says why, leaves the message box free, and makes it again with one press`, async (t) => {
    answers['canvasConversation.preview'] = () => drawn({ labels: ['Shop'], canvas: { nodes: [{ options: { id: 'n1', text: 'Shop', xPos: 0, yPos: 0, width: 100, height: 60 } }], links: [], changed: [] } })
    answers['canvasConversation.keep'] = () => { throw Object.assign(new Error('no'), { error: 'stale', reason: 'The drawing changed. Preview the request again.' }) }
    await open(t, View, given)
    await say(FLYER)
    await settle(() => button('Keep changes'))
    await press(button('Keep changes'))
    await settle(() => document.body.textContent.includes(KEEP_WHY.stale) && !box().disabled)
    none(button('Keep changes'))
    assert.match(document.querySelector('[data-told]').textContent, /^Your slate changed after this preview/, 'read aloud too, and no longer that it can be kept')
    const asked = calls.filter(([name]) => name === 'canvasConversation.preview').length
    await press(button('Make it again'))
    await settle(() => calls.filter(([name]) => name === 'canvasConversation.preview').length === asked + 1)
    assert.equal(calls.filter(([name]) => name === 'canvasConversation.preview').at(-1)[2], FLYER)
  })
}

test('a phone-wide screen says so with the request; a wide one does not', async (t) => {
  answers['canvasConversation.preview'] = () => drawn()
  const wide = win.innerWidth
  t.after(() => { win.innerWidth = wide })
  const seen = async (width) => {
    win.innerWidth = width
    await t.test(`${width} wide`, async (one) => {
      await open(one, Panel, panels[0][2])
      await say(ORDERS)
      await settle(() => asked().length === 1)
    })
    return asked()[0][5]?.narrow
  }
  assert.equal(await seen(390), true)
  assert.equal(await seen(1440), undefined)
})

test('beside a board: a sentence about the board never asks for a design', async (t) => {
  answers['canvasConversation.preview'] = () => drawn()
  let shown = null
  await open(t, BoardPanel, { ...props, board: { ...board, setPreview: (next) => { shown = next } }, boards: [{ ...board, setPreview: (next) => { shown = next } }], onChangeBoard() {} })
  await say('add a card called Flyer to Done')
  await settle(() => shown || /Flyer/.test(document.querySelector('[data-conversation-history]')?.textContent ?? ''))
  assert.equal(asked().length, 0)
})
