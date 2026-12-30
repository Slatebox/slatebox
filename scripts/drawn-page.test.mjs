// A drawing as the page makes it: the page's own code (AIContentListener.jsx, ai.js) with the real engine on a jsdom page.
// Checked are the notes' real places and sizes, once drawn and once more on a slate loaded from what would be stored.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import KINDS from '../web/app/server/methods/ai/generation-kinds-data.mjs'

const app = new URL('../web/app/', import.meta.url).href
const { JSDOM } = await import(pathToFileURL(createRequire(new URL('package.json', app)).resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><div id="slateCanvas" style="width:800px;height:600px"></div>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'DOMParser', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent'])
  Object.defineProperty(globalThis, key, { value: win[key], configurable: true, writable: true })
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
// words are as high as their lines, or tooTall while the test says so
let tooTall = 0
win.SVGElement.prototype.getBBox = function box() {
  if (this.tagName !== 'text') return { x: 0, y: 0, width: 100, height: 20 }
  return { x: 0, y: 0, width: 100, height: tooTall || Math.max(1, this.querySelectorAll('tspan').length) * 1.3 * (parseFloat(this.getAttribute('font-size')) || 16) }
}
win.SVGElement.prototype.getComputedTextLength = () => 50
win.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText(text) { return { width: (String(text).length * (parseFloat(this.font.match(/([\d.]+)px/)?.[1]) || 14)) / 2 } } })
Object.defineProperty(win.document, 'fonts', { value: { load: async () => [], check: () => true, ready: Promise.resolve(), status: 'loaded' } })
console.log = () => {}
console.warn = () => {}

// React, jotai and Meteor as small as this one component needs them
const page = (globalThis.__drawnPage = { context: null, added: null, refs: [], at: 0, failed: [], set: [] })
const STAND_INS = `const page = globalThis.__drawnPage
export const useRef = (value) => (page.refs[page.at++] ??= { current: value })
export const useCallback = (run) => run, useEffect = () => {}
export default { useRef, useCallback, useEffect }
export const atom = (init) => ({ init })
export const useAtom = () => [page.context, (value) => { page.context = value }]
export const useAtomValue = () => page.context ?? {}
export const useSetAtom = (one) => (value) => page.set.push([one, value])
export const useStore = () => ({ get: () => null, set() {} })
export const useTracker = (run) => { run() }
export const Meteor = { subscribe() {}, callAsync: async () => null, isClient: true, settings: { public: {} } }
export const Random = { id: () => Math.random().toString(36).slice(2) }
export const check = () => {}, Match = {}
export const dailyCall = () => null
export const AIContent = { find: () => ({ observe: ({ added }) => { page.added = added; return { stop() {} } } }), insertAsync: async () => {} }
export const Comments = { findOne: () => undefined }`
const isStandIn = /^(react|jotai|meteor\/.*)$|huddle\/daily-call\.mjs$|api\/common\/models$/
registerHooks({
  resolve(specifier, context, next) {
    if (!context.parentURL?.startsWith(app + 'imports/')) return next(specifier, context)
    if (isStandIn.test(specifier)) return { url: 'drawn-page:stand-ins', format: 'module', shortCircuit: true }
    if (specifier.startsWith('.')) for (const end of ['', '.js', '.jsx', '.mjs', '/index.js']) {
      const url = new URL(specifier + end, context.parentURL).href
      if (existsSync(fileURLToPath(url)) && statSync(fileURLToPath(url)).isFile()) return { url, shortCircuit: true }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url === 'drawn-page:stand-ins') return { format: 'module', source: STAND_INS, shortCircuit: true }
    if (!url.startsWith(app + 'imports/') || !/\.jsx?$/.test(url)) return next(url, context)
    let source = readFileSync(fileURLToPath(url), 'utf8')
    // (three names of an older way to draw that the listener still imports and the bundler lets pass)
    if (url.endsWith('api/common/ai.js')) source += ['createAINodes', 'createAISticky', 'updateAINode'].filter((name) => !new RegExp(`^export [^;{]*\\b${name}\\b|^export \\{[^}]*\\b${name}\\b`, 'm').test(source)).map((name) => `\nexport const ${name} = () => {}`).join('')
    return { format: 'module', source, shortCircuit: true }
  },
})
const { Slatebox } = await import('slateboxjs')
const { default: Listener } = await import(app + 'imports/ui/components/ai/AIContentListener.jsx')
const { currentSlateName } = await import(app + 'imports/ui/jotai/atoms.js')

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const newSlate = () => new Slatebox.slate({ container: 'slateCanvas', id: 's1', name: 's1', viewPort: { allowDrag: true }, containerStyle: { backgroundColor: '#ffffff' } }, {}).init()
async function open(kind) {
  const slate = await newSlate(), { layoutType, functions } = KINDS.find((one) => one._id === kind).ai.decisionTree.inline
  slate.shareId = 'sh1'
  Object.assign(page, { refs: [], at: 0, context: { aid: 'a1', asOfDate: 0, palette: ['#ffcc66', '#99ccff'], layoutType, functions, isConversation: { id: kind }, templateCategories: {}, titleFont: 'Manrope', textFont: 'Manrope' } })
  const render = () => { page.at = 0; Listener({ slate, collaboratorInstanceId: 'me' }) }
  render()
  return { slate, async draw(...notes) {
    await Promise.all(notes.map(([id, xPos, yPos, more]) => page.added({ _id: id, aid: 'a1', type: 'conversation', role: 'node', slateShareId: 'sh1', nodeId: `note_${id}`, parentCategoryIds: [], groupId: 'g', nouns: [], defaultShaped: true, isCategory: false, description: id, width: 160, height: 60, ...(xPos == null ? {} : { xPos, yPos }), ...more })))
    await wait(2500)
    render()
  } }
}
const move = (slate, id, x, y) => slate.collab.exe({ type: 'onNodesMove', data: slate.nodes.nodeMovePackage({ dur: 0, moves: [{ id, x, y }] }) })
const where = (slate) => Object.fromEntries(slate.v2.nodes.allNodes.map(({ options: o }) => [o.id.replace('note_', ''), [o.x, o.y, o.width, o.height].map(Math.round)]))
const reloaded = async (slate) => { const next = await newSlate(); await next.loadJSON(JSON.parse(slate.exportJSON())); return where(next) }

test('placed notes stand where the agent said, in the size it said, and still do after a reload', async () => {
  const { slate, draw } = await open('timeline-visualizer')
  await draw(['bg', 0, 0, { width: 900, height: 500 }], ['tang', 60, 60], ['song', 360, 60, { borderWidth: 8, borderColor: '#78350F' }], ['ming', 660, 260])
  const planned = { bg: [0, 0, 900, 500], tang: [60, 60, 160, 60], song: [360, 60, 160, 60], ming: [660, 260, 160, 60] }
  assert.deepEqual(where(slate), planned)
  assert.deepEqual(await reloaded(slate), planned)
  assert.deepEqual(slate.v2.nodes.allNodes.map((note) => note.options.id), ['note_bg', 'note_tang', 'note_song', 'note_ming'], 'the background first')
  assert.equal(slate.v2.nodes.one('note_song').options.borderColor, '#78350F')

  // a later answer brings one with a place and one without
  const before = where(slate)
  await draw(['qing', 960, 260], ['loose'])
  const { qing, loose, ...rest } = where(slate)
  assert.deepEqual(rest, before)
  assert.deepEqual(qing, [960, 260, 160, 60])
  assert.ok(loose[1] >= 500 && loose[1] < 700 && loose[0] >= 0 && loose[0] < 900, String(loose))
  assert.deepEqual(await reloaded(slate), where(slate))

  // the agent rewords a note a person has moved, and says its old place again
  move(slate, 'note_tang', 40, 500)
  await wait(600)
  const moved = where(slate)
  assert.notDeepEqual(moved.tang, before.tang)
  await draw(['tang', null, null, { isUpdate: true, description: 'Tang' }])
  assert.deepEqual(where(slate), moved)
  await draw(['tang', 60, 60, { isUpdate: true, description: 'Tang dynasty' }])
  assert.deepEqual(where(slate), moved)
  assert.equal(slate.v2.nodes.one('note_tang').options.text.replace(/\n/g, ' '), 'Tang dynasty')
})

test('a change that names only a color or a place leaves the words', async () => {
  const { slate, draw } = await open('timeline-visualizer')
  await draw(['tang', 60, 60, { description: 'Tang' }], ['song', 360, 60, { description: 'Song' }])
  await draw(['tang', null, null, { isUpdate: true, description: undefined, color: '#336699' }], ['song', 360, 300, { isUpdate: true, description: undefined }])
  const [tang, song] = ['tang', 'song'].map((id) => slate.v2.nodes.one(`note_${id}`).options)
  assert.deepEqual([tang.text, tang.backgroundColor, song.text], ['Tang', '#336699', 'Song'])
  assert.deepEqual(where(slate).song.slice(0, 2), [360, 300])
})

test('more notes than one plan holds still all get their heights back', async () => {
  const { slate, draw } = await open('timeline-visualizer')
  tooTall = 400 // (measured while they move in)
  const drawing = draw(...Array.from({ length: 60 }, (_, i) => [`n${i}`, i * 200, 0, { height: 60 + i }]))
  await wait(900)
  assert.ok(Object.values(where(slate)).every(([, , , height]) => height > 200))
  tooTall = 0
  await drawing
  await wait(500)
  assert.deepEqual(Object.values(where(slate)).map(([, , , height]) => height), Array.from({ length: 60 }, (_, i) => 60 + i))
})

test('a size a person gives a note right after it was drawn stays', async () => {
  const { slate, draw } = await open('timeline-visualizer')
  const drawing = draw(['tang', 60, 60], ['song', 360, 60])
  await wait(700)
  slate.v2.nodes.one('note_tang').setSize(240, 140)
  await drawing
  assert.deepEqual(where(slate), { tang: [60, 60, 240, 140], song: [360, 60, 160, 60] })
  assert.deepEqual(await reloaded(slate), where(slate))
})

test('words that do not fit in the smallest letters make their note grow and the note below make room', async () => {
  const { slate, draw } = await open('timeline-visualizer')
  await draw(['bg', 0, 0, { width: 900, height: 400 }], ['long', 60, 60, { description: 'word '.repeat(32).trim(), fontSize: 24 }], ['below', 60, 130], ['beside', 360, 60])
  const now = where(slate), grown = now.long[3] - 60
  assert.ok(grown > 40, JSON.stringify(now))
  assert.deepEqual(now, { bg: [0, 0, 900, 400 + grown], long: [60, 60, 160, 60 + grown], below: [60, 130 + grown, 160, 60], beside: [360, 60, 160, 60] })
  assert.equal(slate.v2.nodes.one('note_long').options.fontSize, 12)
  assert.deepEqual(await reloaded(slate), now)
})

for (const kind of ['scribe', 'expert-collaborator']) test(`${kind}: laid out as a tree at first; what a person moved, and a person's own notes, stay`, async () => {
  const { slate, draw } = await open(kind)
  await draw(['root'], ['left', null, null, { parentCategoryIds: ['note_root'] }], ['right', null, null, { parentCategoryIds: ['note_root'] }])
  const first = where(slate)
  assert.ok(new Set(Object.values(first).map(String)).size === 3 && first.left[1] === first.right[1] && first.left[1] > first.root[1], JSON.stringify(first))
  slate.v2.addNode({ id: 'mine', text: 'mine', x: first.root[0] - 900, y: first.root[1], width: 100, height: 40 })
  move(slate, 'note_right', 700, 300)
  await wait(600)
  const before = where(slate)
  assert.notDeepEqual(before.right, first.right)
  await draw(['later', null, null, { parentCategoryIds: ['note_root'] }])
  const { later, ...rest } = where(slate)
  assert.deepEqual(rest, before)
  assert.ok(later[1] > before.right[1], String(later))
  // the agent rewords two notes, one of them the moved one, with numbers of its own
  const all = where(slate)
  await draw(['left', 1000, 1000, { isUpdate: true, description: 'Left again' }], ['right', 1000, 1100, { isUpdate: true, description: 'Right again' }])
  const places = (list) => Object.fromEntries(Object.entries(list).map(([id, [x, y]]) => [id, [x, y]]))
  assert.deepEqual(places(where(slate)), places(all))
  assert.deepEqual(await reloaded(slate), where(slate))
})

test('a finished drawing names its slate by its title, and only a slate nobody has named', async () => {
  const names = () => page.set.filter(([atom]) => atom === currentSlateName).map(([, value]) => value)
  const titled = { asked: 'Draw the steps from an order to its delivery, please', title: 'Order to delivery' }
  for (const [name, begun, gives] of [['Untitled slate', titled, ['Order to delivery']], ['', titled, ['Order to delivery']], ['Our warehouse', titled, []], ['Untitled slate', undefined, []]]) {
    const { slate, draw } = await open('scribe')
    slate.options.name = name
    page.context.isConversation.intentionInitialData = { titled: begun }
    page.set.length = 0
    await draw(['pack', null, null, { description: 'Pack' }])
    assert.deepEqual([...new Set(names())], gives, `${name} ${JSON.stringify(begun)}`)
  }
})
