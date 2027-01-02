// What the start page hands to Ask Slatebox (jotai/make.mjs makeAtom) is said there, whether the design studio is on or not: a drawing's
// file somebody pasted goes to its importer, the words beside a pasted diagram go to the agent. With the studio off its part of the
// conversation is not on the page at all, and what stands for it has to take the words. The real panel, the server's answers stood in for.
// Run: node --import ./scripts/one-engine.mjs --test scripts/words-handed.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, readFileSync, statSync } from 'node:fs'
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
delete process.env.SLATEBOX_DESIGN // off, as every server starts

const calls = []
const answers = {
  'workshops.account': () => ({ canGenerate: true }),
  'canvasConversation.preview': async () => ({ id: 'first', mode: 'draw', format: 'notes', provider: 'ai', title: null, labels: ['Plan'], links: 0, changes: [], removed: [], warnings: [], calls: [],
    canvas: { nodes: [{ options: { id: 'n0', text: 'Plan', xPos: 0, yPos: 0, width: 160, height: 80 } }] } }),
  'slates.importDiagram': async () => ({ ok: true, message: 'Imported a PlantUML diagram: 2 notes, 2 lines.', warnings: [], revision: 7 }),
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
const { default: Panel } = await import('../web/app/imports/ui/components/NativeCanvasConversation.jsx')
const { forgetWordsHere } = await import('../web/app/imports/api/common/clear-browser-storage.mjs')
const { makeAtom } = await import('../web/app/imports/ui/jotai/make.mjs')
const { default: held } = await import('../web/app/imports/api/common/design/held.mjs')
const store = getDefaultStore()

const base = { shareId: 'share1', readNodes: () => '[]', onClose() {}, onKeep() {}, onKept() {}, onPreview() {}, canEdit: true, canSuggest: true, isOwner: true, board: { _id: 's1', shareId: 'share1', nodes: [], options: {} } }
const wait = (ms) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
const sent = () => calls.filter(([name]) => /import|preview/i.test(name))
/** Ask Slatebox, opened with this handed to it; until: what is waited for, or a second and a half where nothing may come. */
async function opened(t, make, until = null) {
  calls.length = 0; localStorage.clear(); sessionStorage.clear(); forgetWordsHere()
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove(); store.set(makeAtom, null) })
  store.set(makeAtom, make)
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(Panel, base))))
  for (let i = 0; i < (until ? 150 : 40); i += 1) { await wait(20); if (until?.()) break }
}
const UML = '@startuml\nAlice -> Bob: Order in\nBob -> Alice: Ship it\n@enduml', WORDS = 'Color the step where we lose time red'
const handed = (text, more = {}) => ({ make: null, text, via: 'page', at: Date.now(), ...more })

for (const on of [false, true]) {
  const how = on ? 'designs on' : 'designs off'
  const ready = async () => {
    if (!on) { assert.equal(held.ask, undefined, 'the studio is not on this page'); return }
    process.env.SLATEBOX_DESIGN = '1'
    await import('../web/app/imports/ui/studioParts.js')
    assert.ok(held.ask)
  }
  test(`${how}: a drawing's file pasted on the start page goes to its importer`, async (t) => {
    await ready()
    await opened(t, handed(UML), () => sent().length)
    assert.deepEqual(sent().map(([name]) => name), ['slates.importDiagram'], document.body.textContent.slice(0, 300))
    assert.ok(JSON.stringify(sent()[0]).includes('Alice -> Bob: Order in'), 'whole')
    assert.equal(store.get(makeAtom), null, 'once')
  })

  test(`${how}: the words beside a pasted diagram go to the agent, once, and stand in the talk`, async (t) => {
    await ready()
    await opened(t, handed(WORDS), () => sent().length)
    await wait(200)
    assert.deepEqual(sent().map(([name, , words]) => [name, words]), [['canvasConversation.preview', WORDS]], document.body.textContent.slice(0, 300))
    assert.ok(document.body.textContent.includes(WORDS))
    for (let i = 0; i < 100 && document.activeElement?.tagName !== 'TEXTAREA'; i += 1) await wait(20)
    assert.equal(document.activeElement?.tagName, 'TEXTAREA', 'what is typed next goes into the message box')
    assert.equal(store.get(makeAtom), null)
  })

  test(`${how}: nothing is said of what was handed over long ago, or where there is only something to type`, async (t) => {
    await ready()
    await opened(t, handed(WORDS, { at: Date.now() - 180000 }))
    assert.deepEqual(sent(), [])
  })
  test(`${how}: an empty slate asked for has nothing said on it`, async (t) => {
    await ready()
    await opened(t, handed('', { box: true }))
    assert.deepEqual(sent(), [])
  })
}

test('what stands for the studio where it is off answers everything the studio does for the two chats', async () => {
  const read = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
  const { NO_TALK } = await import('../web/app/imports/api/common/design/no-talk.mjs')
  // the hold on designs: every function the real one gives
  const source = read('ui/components/design/useDesignTalk.jsx'), given = source.slice(source.indexOf('\n  return {\n'), source.indexOf('\n  }\n}\n', source.indexOf('\n  return {\n')))
  const functions = [...given.matchAll(/^    (?:async )?(\w+)\(|^    (\w+): (?:async )?\([^)]*\) =>/gm)].map((found) => found[1] ?? found[2])
  for (const name of ['answer', 'take', 'refused', 'leave', 'keepFirst', 'stillWait', 'under']) assert.ok(functions.includes(name), `${name} is read`)
  for (const name of functions) assert.equal(typeof NO_TALK[name], 'function', `design.${name}()`)
  // the hooks: called on every page, so each has its stand-in in each chat
  const hooks = [...read('ui/studioParts.js').match(/ask: \{([^}]*)\}/)[1].matchAll(/\buse\w+/g)].map(([name]) => name)
  assert.ok(hooks.includes('useMakeTurn') && hooks.includes('useDesignTalk'))
  for (const chat of ['NativeCanvasConversation.jsx', 'workshop/WorkshopConversation.jsx']) {
    const text = read(`ui/components/${chat}`), taken = text.match(/const \{([^}]*)\} ?= ?held\.ask \?\? NO_ASK/)[1], stand = text.match(/const NO_ASK ?= ?Object\.freeze\(\{(.*)\}\)/)[1]
    for (const hook of hooks) if (new RegExp(`\\b${hook}\\b`).test(taken)) assert.match(stand, new RegExp(`\\b${hook}\\b`), `${chat}: ${hook}`)
  }
})
