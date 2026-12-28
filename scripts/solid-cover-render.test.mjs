// On a phone the 3D card lies over the foot of the slate. The stage as the page has it (SolidStage), under jsdom, with a
// stay in 3D that only says what it is told: how much of the view's foot the card covers, so the chosen note comes up from
// under it. That the view does come up is the engine's own test; in a browser, on the app: scripts/solid-surfaces.spec.mjs.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

const STAND_INS = {
  './solidSession.mjs': 'export const openSession = (how) => globalThis.__stay(how)',
  './here.mjs': 'export const solidEngine = () => ({})\nexport const carryOut = async () => {}',
  'slateboxjs/solid/view': 'export const mountSolidView = () => null',
  './SolidSuggestions': 'export default ({ decide }) => { decide.current = (...what) => globalThis.__decided(...what); return null }',
}
registerHooks({ resolve: (spec, context, next) => {
  if (spec.endsWith('.css')) return { url: 'css:' + spec, shortCircuit: true }
  return STAND_INS[spec] && /components\/solid\//.test(context.parentURL ?? '') ? { url: 'stand-in:' + spec, shortCircuit: true } : next(spec, context)
}, load: (url, context, next) => (url.startsWith('css:') ? { format: 'module', source: '', shortCircuit: true } : url.startsWith('stand-in:') ? { format: 'module', source: STAND_INS[url.slice(9)], shortCircuit: true } : next(url, context)) })

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'CustomEvent', 'KeyboardEvent', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) Object.defineProperty(globalThis, k, { value: ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'].includes(k) ? win[k].bind(win) : win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, watch: () => () => {} }
// (jsdom lays nothing out: the stage is 800 high, and the card begins where the test puts it)
const card = { top: 480 }
let heard = null
globalThis.ResizeObserver = class { constructor(tell) { heard = tell } observe() { heard() } disconnect() {} }
win.Element.prototype.getBoundingClientRect = function () { const top = this.matches('.sb-solid-foot') ? card.top : 0; return { top, bottom: 800, height: 800 - top, left: 0, right: 390, width: 390, x: 0, y: top } }

const React = (await import('app:react')).default, { act } = await import('app:react'), { createRoot } = await import('app:react-dom/client')
const { default: SolidStage } = await import('../web/app/imports/ui/components/solid/SolidStage.jsx')
test.after(() => win.close())

/** The stage with one slate of two notes, as it stands once 3D is open. */
async function page(t, phone, { shareId, stay = () => ({}) } = {}) {
  const covers = [], nodes = ['Kitchen', 'Warehouse'].map((id, i) => ({ options: { id, text: id, xPos: 400 * i, yPos: 0, width: 200, height: 100, shape: 'rectangle', backgroundColor: '#336699' } }))
  globalThis.__stay = ({ hear }) => {
    queueMicrotask(() => hear.onSettled())
    return { view: { setCover: (much) => covers.push(much), view() {}, fit() {}, setLayers() {}, setGrid() {} }, slate: () => ({ options: {}, nodes }), select() {}, choose() {}, hides: () => false, showSuggestion() {}, setSuggestions() {}, changed() {}, setUsers() {}, heard() {}, destroy() {}, leave: async () => {}, ...stay(hear) }
  }
  const element = win.document.createElement('div'), slate = { shareId, v2: { element, nodes: { allNodes: nodes }, getNode: (id) => nodes.find((node) => node.options.id === id) } }
  const root = createRoot(win.document.body.appendChild(win.document.createElement('div')))
  const choose = async (...ids) => {
    await act(async () => root.render(React.createElement(SolidStage, { slate, frame: ids.length ? { kind: 'node', ids } : null, editable: true, phone, leave: { current: null }, setTools() {}, onReady() {}, onClose() {} })))
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 30) }) })
  }
  await choose()
  t.after(() => act(async () => root.unmount()))
  return { covers, choose }
}

test('on a phone the view is told how much of its foot the card covers, and that it is free again', async (t) => {
  const { covers, choose } = await page(t, true)
  assert.deepEqual(covers, [], 'nothing is chosen')
  await choose('Kitchen')
  assert.deepEqual(covers, [320])
  card.top = 440
  heard()
  assert.deepEqual(covers, [320, 360], 'the card grew')
  // Held sideways the card takes the height of the slate: there is no room above it to move a note to.
  card.top = 60
  heard()
  assert.equal(covers.at(-1), 0)
  card.top = 480
  heard()
  assert.equal(covers.at(-1), 320)
  await choose()
  assert.equal(covers.at(-1), 0, 'the card is shut')
})

test('a computer has its card at the side, and the view keeps its whole height', async (t) => {
  const { covers, choose } = await page(t, false)
  await choose('Kitchen')
  assert.ok(win.document.querySelector('.sb-solid-side-card'))
  assert.deepEqual(covers, [])
})

test('Keep in 3D: the button hands on the list its picture was drawn from, as the stay in 3D gives it', async (t) => {
  const drawn = [{ actionId: 'k', prints: ['i.m1'] }], decided = []
  globalThis.__decided = async (...what) => { decided.push(what); return { kept: ['i'] } }
  let offer = null
  await page(t, false, { shareId: 'a1', stay: (hear) => {
    offer = (more) => hear.onSuggestion({ id: 'k', label: 'Codex suggests a change to one note', sets: '', more: 0, shown: true, size: null, space: null, ...more })
    return { answer: async (_what, decide) => decide('k', drawn) }
  } })
  await act(async () => offer({ keep: 'ready' }))
  const button = [...win.document.querySelectorAll('.sb-primary')].find((at) => at.textContent === 'Keep')
  await act(async () => { button.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  assert.deepEqual(decided, [['k', 'keep', drawn]])
  assert.equal(decided[0][2], drawn)
})
