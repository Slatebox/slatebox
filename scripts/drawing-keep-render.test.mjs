// While another take of a drawing, or a change to it, is being made, Keep waits: pressed in the meantime it would keep the
// old one and the drawing already asked for (and paid for) would come back to nothing. The real Ask Slatebox panel,
// rendered with the app's own JSX, React and MUI under jsdom; the server is a stand-in.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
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
const waiting = {}
const FOX = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>Fox</title><rect width="10" height="10" fill="#c60"/></svg>'
const preview = (picked, all) => ({ id: 'p1', mode: 'draw', format: 'drawing', provider: 'ai', labels: ['Fox'], links: 0, changes: [], removed: [], warnings: [], calls: [], canvas: null,
  drawing: { change: false, picked, candidates: all.map((candidateId) => ({ candidateId, title: 'Fox', svg: FOX, width: 320, height: 320 })) } })
const answers = {
  'workshops.account': () => ({ canGenerate: true }),
  'canvasConversation.preview': () => preview('a', ['a']),
  'canvasConversation.redraw': () => new Promise((resolve, reject) => { waiting.redraw = { resolve, reject } }),
  'canvasConversation.keep': () => true,
}
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'ada', user: () => ({ _id: 'ada', profile: { name: 'Ada' } }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, ...args) => { calls.push(name); return answers[name] ? answers[name](...args) : undefined },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const { getDefaultStore } = await import('app:jotai')
const { agentStarterRun, answerOnItsWay } = await import('../web/app/imports/ui/jotai/atoms.js')
await import('../web/app/imports/ui/studioParts.js') // drawings are on: the studio's part is beside the page's (withStudio.mjs)
const { default: Panel } = await import('../web/app/imports/ui/components/NativeCanvasConversation.jsx')

const { default: BoardPanel } = await import('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx')

const settle = async (until) => {
  for (let i = 0; i < 100; i++) {
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 10) }) })
    if (until()) return
  }
  assert.fail(`never came: ${until}\n${document.body.textContent.slice(0, 600)}`)
}
const button = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name)
const press = (el) => act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })

const props = { shareId: 'share1', readNodes: () => '[]', onClose() {}, onKeep() {}, onKept() {}, onPreview() {} }
// a board's own state, as the page holds it (useWorkshop): nothing selected, focused or previewed
const { createLaneWorkshop, createWorkshopMap } = await import('slateboxjs/workshops/model')
const map = { boardId: 'b1', model: createWorkshopMap(), revision: 1, preview: null, setPreview() {}, selection: null, clearSelection() {}, focus: false, save: async () => true, toCanvas: (p) => p, reshape: async () => true }
const second = { ...map, boardId: 'b2', model: { ...createWorkshopMap(), title: 'Second' } }
const panels = [
  ['on a plain slate', Panel, { ...props, board: { _id: 's1', shareId: 'share1', nodes: [], options: {} } }],
  ['beside boards', BoardPanel, { ...props, board: map, boards: [map, second], onChangeBoard() {} }],
]
for (const [where, View, given] of panels) {
  test(`Ask Slatebox ${where}: Keep waits while another take is drawn, and comes back whether it is drawn or not`, async (t) => {
    calls.length = 0
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    t.after(async () => { await act(async () => root.unmount()); host.remove() })
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(View, given))))
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: where, shareId: 'share1', text: 'draw a fox' }))
    await settle(() => button('Another take') && button('Keep changes'))
    assert.equal(button('Keep changes').disabled, false)

    for (const end of [() => waiting.redraw.resolve(preview('b', ['a', 'b'])), () => waiting.redraw.reject(Object.assign(new Error('no'), { reason: 'It did not come out.' }))]) {
      await press(button('Another take'))
      await settle(() => button('Keep changes').disabled)
      assert.match(document.body.textContent, /Keep the one you want when it is done/)
      await press(button('Keep changes'))
      assert.ok(!calls.some((name) => name.endsWith('.keep')), 'nothing is kept meanwhile')
      await act(async () => end())
      await settle(() => !button('Keep changes').disabled)
      assert.equal(document.querySelectorAll('[aria-label="Drawings to choose from"] button').length, 2)
    }
    await press(button('Keep changes'))
    await settle(() => calls.includes('canvasConversation.keep'))
  })
}

// Kept, the picture stays where its preview was: the page is told before the preview goes, and the note the Keep adds,
// which can reach the page before the Keep's answer, is not taken for someone else's change (that took the preview away
// and moved the view back).
test('Ask Slatebox on a plain slate: a Keep that is slow to answer never drops its preview, and says the view stays before the preview goes', async (t) => {
  const was = [answers['canvasConversation.preview'], answers['canvasConversation.keep']]
  const canvas = { nodes: [{ options: { id: 'n1', xPos: 0, yPos: 0, width: 320, height: 320 } }] }
  let answer
  answers['canvasConversation.preview'] = () => ({ ...preview('a', ['a']), canvas })
  answers['canvasConversation.keep'] = () => new Promise((resolve) => { answer = resolve })
  let nodes = '[]'
  const said = []
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  t.after(async () => { [answers['canvasConversation.preview'], answers['canvasConversation.keep']] = was; await act(async () => root.unmount()); host.remove() })
  const given = { ...panels[0][2], readNodes: () => nodes, onPreview: (shown) => said.push(shown ? 'shown' : 'gone'), onStay: (how) => said.push(how?.reload ? 'reload' : 'stay') }
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(Panel, given))))
  await act(async () => getDefaultStore().set(agentStarterRun, { nonce: 'slow keep', shareId: 'share1', text: 'draw a fox' }))
  await settle(() => button('Keep changes'))
  const room = () => document.querySelector('aside[aria-label="Ask Slatebox"]').hasAttribute('data-preview-room')
  assert.equal(room(), true)
  said.length = 0
  await press(button('Keep changes'))
  nodes = '[{"id":"n1"}]' // the kept note is drawn; the answer is still on its way
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 1300) }) })
  assert.deepEqual(said, [], 'the preview is still shown')
  await act(async () => answer({ revisions: [2], nativeConversationRevision: 1 }))
  await settle(() => !button('Keep changes'))
  assert.deepEqual(said.slice(0, 2), ['stay', 'gone'])
  assert.equal(room(), true, 'the sheet stays as low as it was, so it does not cover what was kept')
  answers['canvasConversation.preview'] = () => new Promise(() => {})
  await act(async () => getDefaultStore().set(agentStarterRun, { nonce: 'next', shareId: 'share1', text: 'draw a robot' }))
  await settle(() => !room())
})

test('Ask Slatebox beside boards: the page opens again looking where it looked', async (t) => {
  const was = answers['canvasConversation.preview']
  answers['canvasConversation.preview'] = () => ({ ...preview('a', ['a']), canvas: { nodes: [{ options: { id: 'n1', xPos: 0, yPos: 0, width: 320, height: 320 } }] } })
  getDefaultStore().set(answerOnItsWay, null) // (the test before this one went while it drew)
  const said = []
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  t.after(async () => { answers['canvasConversation.preview'] = was; await act(async () => root.unmount()); host.remove() })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(BoardPanel, { ...panels[1][2], onPreview: (shown) => said.push(shown ? 'shown' : 'gone'), onStay: (how) => said.push(how?.reload ? 'reload' : 'stay') }))))
  await act(async () => getDefaultStore().set(agentStarterRun, { nonce: 'boards keep', shareId: 'share1', text: 'draw a fox' }))
  await settle(() => button('Keep changes'))
  said.length = 0
  await press(button('Keep changes'))
  await settle(() => said.length)
  assert.deepEqual(said, ['reload'])
})

// "draw a fox" beside boards: a picture, with one board or two. A board that has a card called Fox reads the words first
// and, when it has nothing to do with them, they are a picture there too: its own agent is never paid to say it cannot draw.
const lanes = { ...map, model: createLaneWorkshop('retro') }
const withFox = { ...lanes, boardId: 'b3', model: { ...lanes.model, title: 'Zoo', cards: [{ id: 'c1', label: 'Fox', laneId: lanes.model.lanes[0].id }] } }
// So does "draw a quokka", which only the slate's own agent turn can place.
for (const [where, boards, ask = 'draw a fox'] of [['one decision path', [map]], ['one board of lanes', [lanes]], ['two boards', [map, second]], ['a board with a card called Fox', [withFox]], ['two boards, the other with a card called Fox', [map, withFox]],
  ['one decision path', [map], 'draw a quokka'], ['one board of lanes', [lanes], 'draw a quokka'], ['two boards', [map, second], 'draw a quokka'], ['a board with a card called Fox', [withFox], 'draw a fox near the Taj Mahal']]) {
  test(`"${ask}" beside ${where} goes to the slate, which draws it`, async (t) => {
    calls.length = 0
    localStorage.clear()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    t.after(async () => { await act(async () => root.unmount()); host.remove() })
    await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(BoardPanel, { ...props, board: boards[0], boards, onChangeBoard() {} }))))
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: where + ask, shareId: 'share1', text: ask }))
    await settle(() => button('Another take') && button('Keep changes'))
    assert.equal(calls.filter((name) => name === 'canvasConversation.preview').length, 1)
    assert.ok(!calls.some((name) => /laneChat|mapChat/.test(name)), 'the board\'s agent was not asked')
  })
}

// A decision path whose own step the words name reads them first; with nothing to do there they are still a picture, on the
// path shown and on another one, whether or not the agent may be asked.
const { pickBoard } = await import('../web/app/imports/api/common/board-pick.mjs')
const path = (label, boardId, title) => { const model = structuredClone(createWorkshopMap()); model.title = title; model.cards[0].label = label; return { ...map, boardId, model } }
const foxPath = path('Fox', 'p1', 'Route')
const otherFoxPath = path('Fox', 'p2', 'Route')
const plainPath = path('Start here', 'p3', 'Plan')
for (const said of ['draw a fox', 'draw me a fox in a red scarf', 'draw a picture of a fox'])
  for (const [where, shown, boards] of [['its own path', foxPath, [foxPath]], ['another path', plainPath, [plainPath, otherFoxPath]], ['another path, lanes shown', lanes, [lanes, otherFoxPath]]])
    for (const canGenerate of [true, false]) test(`"${said}", a step of ${where}, is a picture (agent ${canGenerate ? 'on' : 'off'})`, async (t) => {
      const was = answers['workshops.account']
      answers['workshops.account'] = () => ({ canGenerate })
      assert.equal(pickBoard(boards, said).board?.boardId, boards.at(-1).boardId, 'the words go to the board that has the step')
      calls.length = 0
      localStorage.clear()
      const host = document.createElement('div')
      document.body.appendChild(host)
      const root = createRoot(host)
      t.after(async () => { answers['workshops.account'] = was; await act(async () => root.unmount()); host.remove() })
      await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(BoardPanel, { ...props, board: shown, boards, onChangeBoard() {} }))))
      await act(async () => getDefaultStore().set(agentStarterRun, { nonce: said + where + canGenerate, shareId: 'share1', text: said }))
      await settle(() => button('Another take') && button('Keep changes'))
      assert.ok(!calls.some((name) => /laneChat|mapChat/.test(name)), 'no board\'s agent was asked')
    })

// The panel beside a board once declared drawingAsk twice: a file the app cannot build.
test('every component the drawings are part of compiles', () => {
  const babel = appRequire('@babel/core')
  const dir = `${app}/imports/ui/components/`
  const files = ['NativeCanvasConversation.jsx', 'workshop/WorkshopConversation.jsx', ...readdirSync(`${dir}shapes`).filter((f) => f.endsWith('.jsx')).map((f) => `shapes/${f}`)]
  for (const file of files) assert.doesNotThrow(() => babel.parseSync(readFileSync(dir + file, 'utf8'), { babelrc: false, configFile: false, sourceType: 'module', parserOpts: { plugins: ['jsx'] } }), file)
})

// A conversation stays in the browser it was had in, so the server is told that there was one, never what was said: a new
// slate somebody only talked on is in My slates, on their other devices too (server/slates-opened).
test('Ask Slatebox on a plain slate: the first message of a visit tells the server the slate was worked on, without its words, and again when that was not heard', async (t) => {
  const was = answers['canvasConversation.preview']
  const told = []
  answers['canvasConversation.preview'] = () => ({ reply: 'A launch plan.' })
  answers['slates.workedOn'] = (...args) => { told.push(args); if (told.length === 1) throw new Error('gone'); return true }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  t.after(async () => { answers['canvasConversation.preview'] = was; delete answers['slates.workedOn']; await act(async () => root.unmount()); host.remove() })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(Panel, { ...props, shareId: 'talked1', board: { _id: 's2', shareId: 'talked1', nodes: [], options: {} } }))))
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 50) }) })
  assert.deepEqual(told, [], 'opening the conversation is no work')
  for (const [at, text] of ['what is a launch plan good for?', 'and who should read it?', 'and when?'].entries()) {
    await act(async () => getDefaultStore().set(agentStarterRun, { nonce: `talk${at}`, shareId: 'talked1', text }))
    await settle(() => host.textContent.includes(text) && host.textContent.split('A launch plan.').length === at + 3) // (each answer in its turn, and the last one read aloud)
  }
  assert.deepEqual(told, [['talked1'], ['talked1']])
})
