// KEEP ON A PHONE: an agent's waiting changes in one bar that stays inside the screen, whatever the canvas shows (KeepBar.jsx).
// Its place and the view Show me asks for, as numbers; then the bar on a real slate (jsdom), pressed as a person presses it.
// Run: node --import ./scripts/one-engine.mjs --test scripts/keep-on-phone-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { READABLE_ZOOM } from '../web/app/imports/api/common/conversation-preview.mjs'
import { boxAround, changeView, keepBarAgent, keepBarPlace } from '../web/app/imports/api/common/keep-bar.mjs'
import { boardGoes } from '../web/app/imports/api/common/board-away.mjs'
import { bottomTurn, mayShow } from '../web/app/imports/api/common/bottom-popups.mjs'
import { canvasReserve } from '../web/app/imports/api/client/canvas-reserve.mjs'

const STAND_INS = {
  models: `const rows = () => globalThis.__keeps
    export const AgentPresence = { find: () => ({ fetch: () => [] }), findOne: () => null }
    export const AgentSuggestions = { findOne: () => rows().controls, find: () => ({ fetch: () => rows().list }) }`,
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
// A phone's screen (narrow), as the media queries tell it.
let narrow = true
win.matchMedia = (query) => ({ matches: narrow && /max-width:\s?599/.test(query), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
win.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 })
win.SVGElement.prototype.getComputedTextLength = () => 50
win.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })
globalThis.CSS ??= { escape: String }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const asked = [], watching = new Set()
globalThis.__keeps = { list: [], controls: { _id: 'controls', paused: false, modes: {}, owner: true } }
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'ada', user: () => ({ _id: 'ada' }), subscribe: () => ({ stop() {}, ready: () => true }),
  watch: (bump) => { watching.add(bump); return () => watching.delete(bump) },
  call: async (name, input) => { asked.push([name, input]); return { kept: [{ itemId: 'x' }], refused: [], revision: 2 } } }

const { default: React, act } = await import('app:react'), { createRoot } = await import('app:react-dom/client')
const { Slatebox } = await import('slateboxjs')
const { default: AgentPresenceListener } = await import('../web/app/imports/ui/components/AgentPresenceListener.jsx')
const { default: SolidSuggestions } = await import('../web/app/imports/ui/components/solid/SolidSuggestions.jsx')
const { default: PreviewBar } = await import('../web/app/imports/ui/components/workshop/PreviewBar.jsx')
const { besideZoom, placeBar } = await import('../web/app/imports/api/common/note-style.mjs')
const { facilitationRects } = await import('../web/app/imports/ui/components/stylebar/StyleBar.jsx')
const { SETTLE_MS } = await import('../web/app/imports/ui/components/suggestions/KeepBar.jsx')
const { getDefaultStore } = await import('app:jotai'), { conversationMinimised, conversationOpen } = await import('../web/app/imports/ui/jotai/atoms.js')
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
/** The slate on a phone's canvas, 390 by 724, with what stands along its lower edge. */
async function onPhone(t, list = waits(), { canEdit = true, draws = true } = {}) {
  asked.length = 0
  globalThis.__keeps.list = list
  const container = win.document.body.appendChild(win.document.createElement('div'))
  container.id = 'canvas' + Math.random().toString(36).slice(2)
  const slate = await new Slatebox.slate({ container: container.id, id: 's', viewPort: { allowDrag: true } }, {}).init()
  slate.shareId = 'share'
  await slate.loadJSON(JSON.stringify({ options: { id: 's', name: 'Plan', containerStyle: { backgroundColor: '#ffffff' } }, nodes: [note('mine', 'Ours', 40)] }))
  const engine = slate.v2 ?? slate, element = engine.element
  if (!draws) engine.canvas.group = undefined
  element.getBoundingClientRect = () => ({ x: 0, y: 64, left: 0, top: 64, right: 390, bottom: 788, width: 390, height: 724 })
  t.after(() => { slate.destroy?.(); container.remove() })
  await mount(t, h(AgentPresenceListener, { slate, canEdit }))
  await settle(120)
  return { engine, element, bar: () => element.querySelector('.sb-keep-bar'), button: (name) => element.querySelector(`[data-keep-bar-button="${name}"]`),
    said: () => element.querySelector('.sb-keep-said').textContent }
}
const ready = () => settle(SETTLE_MS + 60)
const other = (id = 'b') => ({ ...waits()[0], _id: id, actionId: id, agentId: 'codex', label: 'Codex', createdAt: 2, prints: ['three.m1'], items: [{ id: 'three', kind: 'add', state: 'pending', nodeId: 'n3', node: note('n3', 'Book the room', 740) }] })
const box = (left, top, right, bottom) => ({ left, top, right, bottom })
/** The bar's own box on that canvas, `tall` px high. */
const stands = ({ left, right, bottom }, width, height, tall) => box(left, height - bottom - tall, width - right, height - bottom)
const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top

test('the bar stands inside the screen and over nothing: at 390, at 320 and held sideways', () => {
  for (const width of [390, 320]) {
    const zoom = box(width - 54, 510, width - 12, 711), foot = [box(12, 614, 58, 711), box(66, 674, 175, 711)]
    const at = stands(keepBarPlace({ width, height: 724, foot, zoom }), width, 724, 100)
    assert.ok(at.left >= 12 && at.right <= width - 12 && at.top > 0 && at.bottom <= 724, `${width}: inside`)
    assert.ok(at.right - at.left >= 240, `${width}: room for both buttons`)
    for (const one of [zoom, ...foot]) assert.ok(apart(at, one), `${width}: over nothing`)
  }
  // a phone on its side: in the row of Undo and the zoom bar when they leave room, else over that row
  const foot = [box(12, 205, 108, 255), box(120, 212, 230, 250)]
  const long = keepBarPlace({ width: 844, height: 270, foot, zoom: box(684, 205, 828, 255) })
  assert.deepEqual([long.line, long.bottom], [true, 12])
  const short = keepBarPlace({ width: 667, height: 254, foot: foot.map((one) => ({ ...one, top: one.top - 16, bottom: one.bottom - 16 })), zoom: box(507, 189, 651, 239) })
  assert.equal(short.line, true)
  for (const [place, width, height, zoom] of [[long, 844, 270, box(684, 205, 828, 255)], [short, 667, 254, box(507, 189, 651, 239)]]) {
    const at = stands(place, width, height, 52)
    assert.ok(at.top > 0 && at.left >= 12 && at.right <= width - 12)
    for (const one of [zoom, ...foot]) assert.ok(apart(at, one), `${width}: over nothing`)
  }
  // a small phone on its side has Undo and the zoom bar as columns still: one line over Undo, beside the zoom bar
  const low = { width: 568, height: 200, foot: [box(12, 90, 58, 187), box(66, 150, 175, 187)], zoom: box(514, 4, 556, 187) }
  const place = keepBarPlace(low), at = stands(place, 568, 200, 52)
  assert.equal(place.line, true)
  assert.ok(at.top >= 4 && at.right - at.left >= 400); for (const one of [low.zoom, ...low.foot]) assert.ok(apart(at, one))
  // the same phone with its tools in one row along the foot, and while the cookie notice takes some of the height
  for (const height of [200, 144]) {
    const row = { width: 568, height, foot: [box(16, height - 65, 110, height - 15), box(118, height - 59, 227, height - 21)], zoom: box(319, height - 65, 552, height - 15) }
    const at = stands(keepBarPlace(row), 568, height, 52)
    assert.ok(at.top >= 4 && at.right - at.left >= 410, `${height}: a line over them`); for (const one of [row.zoom, ...row.foot]) assert.ok(apart(at, one))
  }
  assert.equal(keepBarPlace({ width: 320, height: 200, foot: [box(12, 90, 58, 187)], zoom: box(266, 4, 308, 187) }), null, 'no room at all')
  assert.deepEqual(keepBarPlace({ width: 390, height: 724 }), { left: 12, right: 12, bottom: 12, line: false }, 'nothing else there')
})

test('Show me: the change is seen whole and large enough to read, over the bar; a zoom that does already is kept', () => {
  const foot = 210, inside = (box, next, height) => box.x >= next.x && box.x + box.width <= next.x + next.width && box.y >= next.y && box.y + box.height <= next.y + (height - foot) * (next.width / 390)
  const its = boxAround([{ x: 3000, y: 100, w: 160, h: 80 }, null, { x: 3000, y: 260, w: 200, h: 80 }])
  assert.deepEqual(its, { x: 3000, y: 100, width: 200, height: 240 })
  const far = changeView(its, { x: 0, y: 0, width: 3000, height: 5569, zoom: 0.13 }, { foot })
  assert.ok(inside(its, far, 724)); assert.ok(390 / far.width >= READABLE_ZOOM)
  const near = changeView(its, { x: 0, y: 0, width: 487.5, height: 905, zoom: 0.8 }, { foot })
  assert.ok(inside(its, near, 724)); assert.equal(Math.round(390 / near.width * 100), 80)
  const wide = changeView({ x: 0, y: 0, width: 9000, height: 200 }, { x: 5000, y: 0, width: 3000, height: 5569, zoom: 0.13 }, { foot })
  assert.ok(wide.x < 0 && 390 / wide.width >= READABLE_ZOOM / 2, 'too wide to be read whole: from its start')
  assert.equal(changeView(null, { x: 0, y: 0, width: 390, height: 724, zoom: 1 }), null)
})

test('one agent at a time, the one that waits longest; a change outside Slatebox is not counted', () => {
  const card = { id: 'c', kind: 'add', state: 'pending', card: { id: 'x' } }
  const later = { ...waits()[0], actionId: 'a2', alsoSets: 'It also sets the size.', items: [{ id: 'four', kind: 'update', state: 'pending' }, { id: 'five', kind: 'update', state: 'kept' }] }
  const agent = keepBarAgent([{ ...waits()[0], agentId: 'x', items: [card] }, waits()[0], other(), later])
  assert.deepEqual([agent.agentId, agent.label, agent.count, agent.more, agent.sets, agent.actions.map(({ actionId }) => actionId)], ['claude', 'Claude Code', 3, 1, 'It also sets the size.', ['a', 'a2']])
  assert.equal(keepBarAgent([{ ...waits()[0], items: [card] }]), null)
})

const wiping = (id, title, cards, more = {}) => ({ ...waits()[0], _id: id, actionId: id, prints: [`${id}.m1`], alsoSets: boardGoes({ title, cards }), items: [{ id, kind: 'board', state: 'pending', boardId: id, title, cards }], ...more })
test('every board that Keep all would delete is named, and the real size it ends as', () => {
  const size = { ...waits()[0], actionId: 's1', alsoSets: 'Also sets the real size: 1 mm per unit.' }, sets = (...actions) => keepBarAgent(actions).sets
  assert.equal(sets(wiping('b2', 'Sprint 14 retro', 12)), 'Deletes the board “Sprint 14 retro” with its 12 cards. Undo brings it back.')
  assert.equal(sets(wiping('b2', 'Sprint 14 retro', 12), wiping('b3', 'Launch plan', 1), wiping('b4', 'Ideas', 0)),
    'Deletes 3 boards: “Sprint 14 retro” with its 12 cards, “Launch plan” with its 1 card and “Ideas”. Undo brings them back.')
  // a change of the real size that came later leaves the board named; of two sizes the last is what it ends as
  assert.equal(sets(wiping('b2', 'Sprint 14 retro', 12), size), `Deletes the board “Sprint 14 retro” with its 12 cards. Undo brings it back. ${size.alsoSets}`)
  assert.equal(sets(size, wiping('b2', 'Ideas', 0, { alsoSets: `${boardGoes({ title: 'Ideas' })} Also sets the real size: 2 mm per unit.` })), 'Deletes the board “Ideas”. Undo brings it back. Also sets the real size: 2 mm per unit.')
  // one that somebody discarded is no longer said, nor another agent's
  assert.equal(sets(wiping('b2', 'Retro', 2), { ...wiping('b3', 'Plan', 2), alsoSets: undefined, items: [{ id: 'b3', kind: 'board', state: 'discarded', boardId: 'b3', title: 'Plan', cards: 2 }] }, wiping('b4', 'Other', 2, { agentId: 'codex' })), 'Deletes the board “Retro” with its 2 cards. Undo brings it back.')
})

test('on a phone, boards an agent would delete: named in the bar, and no Show me where the canvas has nothing to show', async (t) => {
  const { bar, button } = await onPhone(t, [wiping('b2', 'Sprint 14 retro', 12), wiping('b3', 'Launch plan', 8)])
  assert.match(bar().textContent, /2 changes/)
  assert.equal(bar().querySelector('[data-keep-bar-sets]').textContent, 'Deletes 2 boards: “Sprint 14 retro” with its 12 cards and “Launch plan” with its 8 cards. Undo brings them back.')
  assert.equal(button('show'), null)
  await publish([wiping('b2', 'Sprint 14 retro', 12), ...waits()]); await settle()
  assert.ok(button('show'), 'a note is there to be shown')
  assert.match(bar().querySelector('[data-keep-bar-sets]').textContent, /“Sprint 14 retro”/)
})

test('on a phone: one bar with who and how much, the canvas’s own Keep all out of the way, and the view stays where it is', async (t) => {
  const { engine, element, bar, said } = await onPhone(t, [])
  assert.equal(bar(), null, 'nothing waits')
  const view = () => { const { x, y, width, height } = engine.canvas.viewbox(); return [x, y, width, height] }
  const was = view()
  let fitted = 0
  t.after(canvasReserve.subscribe(() => { fitted++ }))
  await publish(waits()); await settle(200)
  assert.match(bar().textContent, /Claude Code2 changes/)
  assert.deepEqual([...bar().querySelectorAll('button')].map((one) => one.textContent), ['Show me', 'Keep all', 'Discard all'])
  assert.equal(bar().getAttribute('data-placed'), 'yes')
  assert.equal(element.getAttribute('data-keep-bar'), 'on')
  assert.ok(element.querySelector('[data-suggestion-all]'), 'the canvas has its own, which the style sheet puts away meanwhile')
  assert.deepEqual([view(), fitted], [was, 0], 'the view did not move, and nothing was fitted again')
  assert.match(said(), /^Claude Code suggests changes\./)
  // the agent goes on: the number follows, and nothing is said again
  const node = element.querySelector('.sb-keep-said').firstChild
  await publish([...waits(), { ...other('a2'), agentId: 'claude', label: 'Claude Code' }]); await settle()
  assert.match(bar().textContent, /3 changes/)
  assert.equal(element.querySelector('.sb-keep-said').firstChild, node)
  assert.match(said(), /^Claude Code suggests changes\./)
  await click(bar().querySelector('[data-keep-bar-button="show"]'))
  assert.notDeepEqual(view(), was, 'Show me goes to the change')
  await publish([]); await settle()
  assert.deepEqual([bar(), element.hasAttribute('data-keep-bar'), said(), fitted], [null, false, '', 0])
})

test('Keep all sends the marks of what is drawn, answer by answer; Discard all sends none; a press meant for what was there before does nothing', async (t) => {
  const { button } = await onPhone(t, [...waits(), other(), { ...other('a2'), agentId: 'claude', prints: ['four.m1'] }])
  await ready()
  await click(button('keep')); await settle()
  assert.deepEqual(sent(), ['a', 'a2'].map((id) => ({ shareId: 'share', decision: 'keep', actionId: { id, seen: ['one.m1', 'two.m1', 'four.m1'] } })))
  await publish([other()]); await settle()
  await click(button('keep')) // the second tap of a double tap
  assert.deepEqual(sent(), [], 'the other agent’s change has only just come up')
  await ready()
  await click(button('discard')); await settle()
  assert.deepEqual(sent(), [{ shareId: 'share', decision: 'discard', actionId: 'b' }])
})

test('its keys are its own: with a note selected Enter and Delete are not the note’s, Enter held down presses once, and Undo still reaches the page', async (t) => {
  const { engine, button } = await onPhone(t)
  await ready()
  engine.selectNodes([engine.getNode('mine')])
  const heard = [], hear = ({ key }) => heard.push(key)
  win.document.addEventListener('keydown', hear); t.after(() => win.document.removeEventListener('keydown', hear))
  const down = (key, more = {}) => { const event = new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }); button('keep').focus(); button('keep').dispatchEvent(event); return event.defaultPrevented }
  assert.deepEqual([down('Enter'), down('Enter', { repeat: true })], [false, true], 'the browser presses the button the first time, and not again')
  for (const key of [' ', 'Delete', 'Backspace', 'a', 'ArrowLeft']) down(key)
  assert.deepEqual([heard.splice(0), Boolean(engine.getNode('mine')), engine.getNode('mine').options.x], [[], true, 40])
  down('Tab'); down('z', { metaKey: true }); down('z', { ctrlKey: true }); down('Escape')
  assert.deepEqual(heard, ['Tab', 'z', 'z', 'Escape'])
  // the canvas is pressed: the keyboard is no longer on the button
  button('keep').focus()
  button('discard').dispatchEvent(new win.Event('pointerdown', { bubbles: true }))
  assert.ok(win.document.activeElement === button('keep'))
  engine.element.dispatchEvent(new win.Event('pointerdown', { bubbles: true }))
  assert.ok(win.document.activeElement === win.document.body)
})

test('the buttons would do something else now: a press right then does nothing', async (t) => {
  const { button } = await onPhone(t, waits())
  await ready()
  const goes = { ...waits()[0], _id: 'r', actionId: 'r', createdAt: 3, prints: ['gone.m1'], items: [{ id: 'gone', kind: 'remove', state: 'pending', nodeId: 'mine' }] }
  for (const list of [[...waits(), goes], [...waits('m2', 'Cancel the contract'), goes]]) {
    await publish(list); await settle(120)
    await click(button('keep')); await settle()
    assert.deepEqual(sent(), [], 'the same agent, another change')
    await ready()
  }
  await click(button('keep')); await settle()
  assert.equal(sent().length, 2)
})

test('never two bars: it waits while Ask Slatebox is open, in 3D, and beside the conversation’s own bar', async (t) => {
  const { element, bar } = await onPhone(t)
  const store = getDefaultStore()
  assert.ok(bar())
  await act(async () => store.set(conversationOpen, true))
  assert.deepEqual([bar(), element.hasAttribute('data-keep-bar')], [null, false], 'the canvas has its buttons back')
  const spoken = element.querySelector('.sb-keep-said').firstChild
  await act(async () => store.set(conversationMinimised, true))
  assert.ok(bar(), 'put away for a moment')
  assert.ok(spoken?.textContent); assert.equal(element.querySelector('.sb-keep-said').firstChild, spoken, 'and nothing is said again')
  await act(async () => store.set(conversationOpen, false))
  for (const part of [h(SolidSuggestions, { shareId: 'share', onList() {}, decide: {} }), h(PreviewBar, { reason: 'Proposed', actions: null })]) {
    const host = win.document.body.appendChild(win.document.createElement('div')), root = createRoot(host)
    await act(async () => root.render(part))
    assert.equal(bar(), null)
    await act(async () => root.unmount()); host.remove()
    assert.ok(bar())
  }
  assert.equal(bottomTurn(['suggestion', 'saveCard', 'madeWith']), 'suggestion')
  assert.equal(mayShow('suggestion', ['inHand']), false, 'a sheet the person has open comes first')
  assert.deepEqual([mayShow('cookie', ['suggestion']), mayShow('cookie', ['barInUse']), mayShow('madeWith', ['suggestion']), mayShow('madeWith', ['barInUse'])], [true, true, true, false])
})

test('what is selected has its tools beside the bar, never over Keep all; where there is no room the canvas has its own buttons', async (t) => {
  const { element, bar } = await onPhone(t)
  // a note without words, a line and a card, one after another down the whole canvas: 32 places at 390, 18 at 320
  for (const [width, height, places] of [[390, 724, 32], [320, 448, 18]]) {
    const foot = [box(12, height - 110, 58, height - 12), box(66, height - 50, 175, height - 12)], zoom = box(width - 54, height - 214, width - 12, height - 12)
    const keep = stands(keepBarPlace({ width, height, foot, zoom }), width, height, 106)
    bar().getBoundingClientRect = () => ({ ...keep, width: keep.right - keep.left, height: 106 })
    assert.equal(facilitationRects().length, 1, 'the tools know the bar')
    // (six buttons share the room beside the zoom bar down to 40 px each; a line's and a card's bar cannot be made narrower)
    for (const [tools, tall, least] of [[Math.min(352, width - 16), 80, 250], [Math.min(352, width - 16), 80, Infinity], [200, 80, Infinity], [200, 4, Infinity]]) {
      const over = []
      let count = 0
      for (let top = 10; top < height - 90; top += 20) {
        count += 1
        const canvas = box(0, 0, width, height), keepClear = facilitationRects(), planned = placeBar({ frame: { kind: 'node', rect: box(60, top, 240, top + tall) }, bar: { width: tools, height: 62 }, canvas, keepClear })
        // as StyleBar.jsx does it: the place, and then beside the zoom bar or over it
        const at = besideZoom({ place: planned, bar: { width: tools, height: 62, least: () => least }, canvas, zoom, keepClear })
        const own = box(at.left, at.top, at.left + (at.room ?? tools), at.top + 62)
        if (![keep, zoom].every((one) => apart(own, one)) || !apart(box(planned.left, planned.top, planned.left + tools, planned.top + 62), keep)) over.push(top)
      }
      assert.deepEqual([count, over], [places, []], `${width}, tools ${tools} wide`)
    }
  }
  // the tools hear that the bar has moved, once it stands there; a bar that has no room is not in their way
  const heard = [], hear = () => heard.push(facilitationRects().length)
  win.addEventListener('slatebox:photo-card', hear); t.after(() => win.removeEventListener('slatebox:photo-card', hear))
  // a small phone on its side, its canvas 200 high: Undo begins in the upper half and stands at the foot all the same
  const undo = win.document.body.appendChild(win.document.createElement('div'))
  undo.className = 'sb-undo-redo'; t.after(() => undo.remove())
  undo.getBoundingClientRect = () => ({ ...box(12, 154, 58, 251), width: 46, height: 97 })
  element.getBoundingClientRect = () => ({ x: 0, y: 64, left: 0, top: 64, right: 568, bottom: 264, width: 568, height: 200 })
  await act(async () => { win.dispatchEvent(new win.Event('resize')) })
  assert.deepEqual([bar().style.left, bar().hasAttribute('data-line')], ['66px', true], 'beside Undo, in one line')
  element.getBoundingClientRect = () => ({ x: 0, y: 64, left: 0, top: 64, right: 320, bottom: 164, width: 320, height: 100 })
  await act(async () => { win.dispatchEvent(new win.Event('resize')) })
  assert.equal(element.hasAttribute('data-keep-bar'), false)
  assert.equal(bar().getAttribute('data-placed'), 'no')
  assert.deepEqual(heard, [1, 0])
  await publish([]); await settle()
  assert.equal(bar(), null)
})

test('no bar before the changes are drawn: nobody keeps what the canvas does not show', async (t) => {
  const { element, bar } = await onPhone(t, waits(), { draws: false })
  assert.ok(!element.querySelector('[data-suggestion-all]'), 'nothing is drawn')
  assert.equal(bar(), null)
})

test('a wide screen keeps the buttons on the canvas, and who may not edit gets no bar', async (t) => {
  assert.equal((await onPhone(t, waits(), { canEdit: false })).bar(), null)
  narrow = false
  t.after(() => { narrow = true })
  const { element, bar } = await onPhone(t)
  assert.equal(bar(), null)
  assert.equal(element.hasAttribute('data-keep-bar'), false)
  assert.ok(element.querySelector('[data-suggestion-all]'))
})
