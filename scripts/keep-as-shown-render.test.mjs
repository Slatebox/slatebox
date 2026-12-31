// Every button that keeps what an agent suggests, pressed as a person presses it: Keep on one note and Keep all on the canvas
// (the engine's own buttons on a real slate, in jsdom), Keep all in the agent's panel, Keep in the conversation, and Keep in 3D.
// Each sends along the marks of what stood on that screen (suggestion-view.mjs asSeen), so that the server saves nothing the
// agent has changed since (scripts/agent-suggestions.test.mjs holds the server's side).
// Run: node --import ./scripts/one-engine.mjs --test scripts/keep-as-shown-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

const STAND_INS = {
  models: `const rows = () => globalThis.__keeps
    export const AgentPresence = { find: () => ({ fetch: () => [] }), findOne: () => null }
    export const AgentSuggestions = { findOne: (what) => (what?.actionId ? rows().list.find(({ actionId }) => actionId === what.actionId) : rows().controls), find: () => ({ fetch: () => rows().list }) }`,
  AgentBoardMoves: 'export const undoMoves = async () => {}, useAgentBoardMoves = () => []',
  EnterpriseSlot: 'export default () => null',
  useOutsideApps: 'export default () => true',
  CanvasCornerDock: "export const DOCK_RESIZED = 'slatebox:dock-resized'",
}
registerHooks({ resolve: (spec, context, next) => {
  const name = spec.split('/').at(-1)
  return STAND_INS[name] && /\/imports\/ui\//.test(context.parentURL ?? '') ? { url: 'stand-in:' + name, shortCircuit: true } : next(spec, context)
}, load: (url, context, next) => (url.startsWith('stand-in:') ? { format: 'module', source: STAND_INS[url.slice(9)], shortCircuit: true } : next(url, context)) })

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share', pretendToBeVisual: true })
for (const key of Object.getOwnPropertyNames(win).filter((name) => /^[A-Z]/.test(name) && !(name in globalThis))) Object.defineProperty(globalThis, key, { value: win[key], configurable: true, writable: true })
for (const key of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'Event', 'CustomEvent', 'getComputedStyle', 'getSelection', 'requestAnimationFrame', 'cancelAnimationFrame'])
  Object.defineProperty(globalThis, key, { value: key === 'window' ? win : typeof win[key] === 'function' && !/^[A-Z]/.test(key) ? win[key].bind(win) : win[key], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
win.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 })
win.SVGElement.prototype.getComputedTextLength = () => 50
win.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const asked = [], watching = new Set()
globalThis.__keeps = { list: [], controls: { _id: 'controls', paused: false, modes: {}, owner: true } }
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'ada', user: () => ({ _id: 'ada' }), subscribe: () => ({ stop() {}, ready: () => true }),
  watch: (bump) => { watching.add(bump); return () => watching.delete(bump) },
  call: async (name, input) => { asked.push([name, input]); return { kept: [{ itemId: 'x' }], refused: [], revision: 2 } } }

const { default: React, act } = await import('app:react'), { createRoot } = await import('app:react-dom/client')
const { Slatebox } = await import('slateboxjs')
const { default: AgentPresenceListener, AgentDetails } = await import('../web/app/imports/ui/components/AgentPresenceListener.jsx')
const { default: SuggestionChoice } = await import('../web/app/imports/ui/components/SuggestionChoice.jsx')
const { PLACE_STAYS } = await import('../web/app/imports/api/common/suggestion-view.mjs')
const { default: SolidSuggestions } = await import('../web/app/imports/ui/components/solid/SolidSuggestions.jsx')
const { decidedBefore } = await import('../web/app/imports/api/common/suggestion-view.mjs')
test.after(() => win.close())

const h = React.createElement
const settle = (ms = 60) => act(async () => { await new Promise((done) => { setTimeout(done, ms) }) })
const note = (id, text, x) => ({ options: { id, text, xPos: x, yPos: 100, width: 160, height: 80, vectorPath: 'rectangle', backgroundColor: '#ffffff', foregroundColor: '#222222', borderColor: '#333333', borderWidth: 1 }, relationships: { associations: [] } })
/** The agent's two waiting notes, as the server publishes them, each with its mark. */
const waits = (mark = 'm1', text = 'Send the letter') => [{ _id: 'a', actionId: 'a', agentId: 'claude', label: 'Claude Code', colorIndex: 1, message: 'Two notes', createdAt: 1, prints: [`one.${mark}`, 'two.m1'],
  items: [{ id: 'one', kind: 'add', state: 'pending', nodeId: 'n1', node: note('n1', text, 300) }, { id: 'two', kind: 'add', state: 'pending', nodeId: 'n2', node: note('n2', 'Call the bank', 520) }] }]
const publish = (list) => act(async () => { globalThis.__keeps.list = list; for (const bump of watching) bump() })
const click = (at) => act(async () => { at.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) })
const sent = () => asked.splice(0).filter(([name]) => name === 'suggestions.decide').map(([, input]) => input)

async function mount(t, element) {
  const host = win.document.body.appendChild(win.document.createElement('div')), root = createRoot(host)
  await act(async () => root.render(element))
  await settle()
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  return host
}
async function onCanvas(t) {
  asked.length = 0
  globalThis.__keeps.list = waits()
  const container = win.document.body.appendChild(win.document.createElement('div'))
  container.id = 'canvas' + Math.random().toString(36).slice(2)
  const slate = await new Slatebox.slate({ container: container.id, id: 's', viewPort: { allowDrag: true } }, {}).init()
  slate.shareId = 'share'
  await slate.loadJSON(JSON.stringify({ options: { id: 's', name: 'Plan', containerStyle: { backgroundColor: '#ffffff' } }, nodes: [note('mine', 'Ours', 40)] }))
  t.after(() => { slate.destroy?.(); container.remove() })
  await mount(t, h(AgentPresenceListener, { slate, canEdit: true }))
  await settle(120)
  return { slate, container, button: (what) => container.querySelector(what) }
}

test('Keep on one note and Keep all, the canvas’s own buttons: each sends the marks of what is drawn there', async (t) => {
  const { button } = await onCanvas(t)
  const one = () => button('[data-suggestion="one"]')
  assert.ok(one(), 'the suggestion is drawn')
  await act(async () => { one().dispatchEvent(new win.Event('pointerenter')) })
  await click(button('[data-suggestion="one"] [data-suggestion-button="keep"]'))
  assert.deepEqual(sent(), [{ shareId: 'share', decision: 'keep', itemIds: ['one'], actionId: { id: 'a', seen: ['one.m1', 'two.m1'] } }])
  const all = [...win.document.querySelectorAll('[data-suggestion-button]')].find((at) => at.textContent === 'Keep all')
  await click(all)
  assert.deepEqual(sent(), [{ shareId: 'share', decision: 'keep', actionId: { id: 'a', seen: ['one.m1', 'two.m1'] } }])
  // the agent's newer version, drawn: its marks from now on
  await publish(waits('m2', 'Cancel the contract'))
  await settle(120)
  await click([...win.document.querySelectorAll('[data-suggestion-button]')].find((at) => at.textContent === 'Keep all'))
  assert.deepEqual(sent()[0].actionId.seen, ['one.m2', 'two.m1'])
})

test('Keep all in the agent’s panel sends the marks of the list the panel shows; Discard all sends none', async (t) => {
  asked.length = 0
  const { getDefaultStore } = await import('app:jotai'), { agentControlsAtom } = await import('../web/app/imports/ui/components/agentPresenceAtoms.mjs')
  await act(async () => getDefaultStore().set(agentControlsAtom, true))
  globalThis.__keeps.list = waits()
  const chip = win.document.body.appendChild(win.document.createElement('button'))
  chip.getBoundingClientRect = () => ({ x: 10, y: 10, left: 10, top: 10, right: 50, bottom: 40, width: 40, height: 30 })
  t.after(() => chip.remove())
  await mount(t, h(AgentDetails, { shareId: 'share', anchorEl: chip, onClose() {}, agent: { agentId: 'claude', label: 'Claude Code', colorIndex: 1, waiting: 2, actions: waits() } }))
  await click(win.document.querySelector('[data-keep-all]')); await settle()
  assert.deepEqual(sent(), [{ shareId: 'share', decision: 'keep', actionId: { id: 'a', seen: ['one.m1', 'two.m1'] } }])
  await click(win.document.querySelector('[data-discard-all]')); await settle()
  assert.deepEqual(sent(), [{ shareId: 'share', decision: 'discard', actionId: 'a' }])
})

test('a button that takes a note away says so, in the conversation, in the agent’s panel and to a screen reader; where other changes go along, how many notes go stands beside it', async (t) => {
  const { getDefaultStore } = await import('app:jotai'), { agentControlsAtom } = await import('../web/app/imports/ui/components/agentPresenceAtoms.mjs')
  await act(async () => getDefaultStore().set(agentControlsAtom, true))
  const chip = win.document.body.appendChild(win.document.createElement('button'))
  chip.getBoundingClientRect = () => ({ x: 10, y: 10, left: 10, top: 10, right: 50, bottom: 40, width: 40, height: 30 })
  t.after(() => chip.remove())
  const goes = (id) => ({ id, kind: 'remove', state: 'pending', nodeId: id }), changes = { id: 'c', kind: 'update', state: 'pending', nodeId: 'n3', changes: { text: 'Other' } }
  const seen = []
  for (const items of [[goes('n1')], [goes('n1'), goes('n2')], [changes, goes('n1')], [changes]]) {
    const list = [{ ...waits()[0], items }]
    globalThis.__keeps.list = list
    const holder = win.document.body.appendChild(win.document.createElement('div')), root = createRoot(holder)
    await act(async () => root.render(h('div', null, h('main', null, h(SuggestionChoice, { shareId: 'share', actionId: 'a' })), h(AgentDetails, { shareId: 'share', anchorEl: chip, onClose() {}, agent: { agentId: 'claude', label: 'Claude Code', colorIndex: 1, waiting: items.length, actions: list } }))))
    await settle()
    const chat = holder.querySelector('[data-suggestion-keep]'), all = win.document.querySelector('[data-keep-all]')
    seen.push([chat.textContent, chat.getAttribute('aria-label'), holder.querySelector('[data-suggestion-removes]')?.textContent ?? null, all.textContent, all.getAttribute('aria-label'), /removes \d notes?/.exec(all.parentElement.textContent)?.[0] ?? null])
    await act(async () => root.unmount()); holder.remove()
  }
  const says = (what) => `Remove ${what}, as Claude Code suggests`
  assert.deepEqual(seen, [
    ['Remove note', says('the note'), null, 'Remove note', says('the note'), 'removes 1 note'],
    ['Remove 2 notes', says('2 notes'), null, 'Remove 2 notes', says('2 notes'), 'removes 2 notes'],
    ['Keep', null, 'Also removes 1 note.', 'Keep all', null, 'removes 1 note'],
    ['Keep', null, null, 'Keep', null, null],
  ])
})

test('Keep in the conversation sends the marks of what is published there', async (t) => {
  asked.length = 0
  globalThis.__keeps.list = waits('m3')
  const host = await mount(t, h(SuggestionChoice, { shareId: 'share', actionId: 'a' }))
  await click(host.querySelector('[data-suggestion-keep]')); await settle()
  assert.deepEqual(sent(), [{ shareId: 'share', decision: 'keep', actionId: { id: 'a', seen: ['one.m3', 'two.m1'] } }])
})

test('what a Keep left out, since somebody had moved the note, is used after all with one press, and one Undo brings theirs back', async (t) => {
  const { slate } = await onCanvas(t), engine = slate.v2 ?? slate, at = () => { const { x, y, backgroundColor } = engine.nodes.one('mine').options; return [x, y, backgroundColor] }
  const left = [{ ...waits()[0], items: [{ id: 'move', kind: 'update', state: 'refused', reason: PLACE_STAYS, nodeId: 'mine', changes: { x: 640, y: 300, backgroundColor: '#ffcc00' }, previous: { x: 10, y: 100, backgroundColor: '#ffffff' } }] }]
  await publish(left)
  const chat = await mount(t, h(SuggestionChoice, { shareId: 'share', actionId: 'a' }))
  assert.match(chat.textContent, /Nothing was kept\. Someone moved a note since, so it stays where it is\./)
  const use = chat.querySelector('[data-agent-words-use]')
  assert.equal(use.textContent, 'Use the agent’s version')
  assert.deepEqual(at(), [40, 100, '#ffffff'])
  await click(use); await settle(900)
  assert.deepEqual(at(), [640, 300, '#ffcc00'])
  assert.match(chat.textContent, /The agent’s version is on the slate now\. Undo brings the other one back\./)
  await act(async () => { await slate.undo() }); await settle(900)
  assert.deepEqual(at(), [40, 100, '#ffffff'])
})

test('Keep in 3D sends the marks of the list its picture was drawn from, though the page has a newer one', async (t) => {
  asked.length = 0
  globalThis.__keeps.list = waits()
  const decide = { current: null }, lists = []
  await mount(t, h(SolidSuggestions, { shareId: 'share', onList: (list) => lists.push(list), decide }))
  await publish(waits('m2', 'Cancel the contract'))
  assert.deepEqual(lists.map(([{ prints }]) => prints[0]), ['one.m1', 'one.m2'])
  await decide.current('a', 'keep', lists[0])
  assert.deepEqual(sent(), [{ shareId: 'share', decision: 'keep', actionId: { id: 'a', seen: ['one.m1', 'two.m1'] } }])
  await decide.current('a', 'discard', lists[0])
  assert.deepEqual(sent(), [{ shareId: 'share', decision: 'discard', actionId: 'a' }])
})

test('somebody was quicker: the page says that it is kept already; what one press brought along isn’t asked for twice', async (t) => {
  await onCanvas(t)
  const before = globalThis.__paySheetTest.call, told = () => win.document.querySelector('.MuiSnackbarContent-message')?.textContent ?? null
  t.after(() => { globalThis.__paySheetTest.call = before })
  globalThis.__paySheetTest.call = async (name, input) => { asked.push([name, input]); globalThis.__keeps.list = waits().map((one) => ({ ...one, items: one.items.map((item) => ({ ...item, state: 'kept' })) })); return { kept: [], refused: [], revision: 2 } }
  await click([...win.document.querySelectorAll('[data-suggestion-button]')].find((at) => at.textContent === 'Keep all')); await settle()
  assert.equal(told(), 'This has been kept already. Nothing is lost.')
  assert.equal(decidedBefore({ decision: 'keep' }, { kept: [], refused: [] }, { items: [{ state: 'discarded' }] }), 'This has been decided already.')
  assert.equal(decidedBefore({ decision: 'discard' }, { kept: [], refused: [] }, null), null)
  assert.equal(decidedBefore({ decision: 'keep' }, { kept: [{}] }, null), null)
  // two answers of one agent, the first Keep taking a note of the second along
  const second = { ...waits()[0], actionId: 'a2', items: [{ id: 'three', kind: 'add', state: 'pending', nodeId: 'n3', node: note('n3', 'Book the room', 740) }] }
  const { getDefaultStore } = await import('app:jotai'), { agentControlsAtom } = await import('../web/app/imports/ui/components/agentPresenceAtoms.mjs')
  await act(async () => getDefaultStore().set(agentControlsAtom, true))
  globalThis.__paySheetTest.call = async (name, input) => { asked.push([name, input]); return { kept: ['one', 'two', 'three'].map((itemId) => ({ itemId })), refused: [], revision: 3 } }
  asked.length = 0
  const chip = win.document.body.appendChild(win.document.createElement('button'))
  chip.getBoundingClientRect = () => ({ x: 10, y: 10, left: 10, top: 10, right: 50, bottom: 40, width: 40, height: 30 })
  t.after(() => chip.remove())
  await mount(t, h(AgentDetails, { shareId: 'share', anchorEl: chip, onClose() {}, agent: { agentId: 'claude', label: 'Claude Code', colorIndex: 1, waiting: 3, actions: [...waits(), second] } }))
  await click(win.document.querySelector('[data-keep-all]')); await settle()
  assert.deepEqual(sent().map(({ actionId }) => actionId.id), ['a'])
})
