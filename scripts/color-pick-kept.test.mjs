// A color that is only tried on (api/client/tryOn.mjs) is never what the page takes for stored, nor in what it saves: an agent's
// edit drawn on the same note meanwhile, or a save on its way, used to take it along, and then the color that was chosen was
// saved by nobody. The page here is the real engine on a stand-in browser, with the app's own save base and run listener.
// Run: node --import ./scripts/one-engine.mjs --test scripts/color-pick-kept.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { pageAndNotes } from './fixtures/color-pick/notes.mjs'

let runs = null
const React = { useMemo: (make) => make(), useCallback: (run) => run, useRef: (current) => ({ current }), useEffect: (run) => { run() } }
globalThis.__pickReact = React
const LISTENER = '/imports/ui/components/SlateOperationListener.jsx'
registerHooks({
  resolve: (spec, context, next) => (spec === 'react' && context.parentURL?.endsWith(LISTENER) ? { url: 'pick:react', shortCircuit: true } : next(spec, context)),
  load: (url, context, next) => {
    if (url === 'pick:react') return { format: 'module', source: 'export default globalThis.__pickReact', shortCircuit: true }
    return url.endsWith(LISTENER) ? { format: 'module', source: readFileSync(new URL(url), 'utf8'), shortCircuit: true } : next(url, context)
  },
})
meteor.mock('imports/api/common/models', { SlateOperationRuns: { find: () => ({ observe: (observer) => { runs = observer; return { stop() {} } } }) } })
// what this device keeps, by the page's key
const kept = new Map()
let online = true
meteor.mock('imports/api/client/offlineDevice', {
  setLeavingAsks() {},
  deviceSlates: { async keepPending({ key, slate }) { kept.set(key, JSON.parse(JSON.stringify(slate))); return true }, async refuse() { return [] }, async waits() { return [] }, async pending() { return null }, async entries() { return [] } },
  deviceUserId: () => 'ben', forgetOwnName() {}, getOpenPage: () => null, setOpenPage() {}, hasIndexedDB: () => true, signingOut: () => false,
})
Object.assign(meteor.Meteor, { userId: () => 'ben', user: () => null, loggingIn: () => false, status: () => ({ connected: online }), subscribe: () => ({ stop() {}, ready: () => true }) })

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true, url: 'http://localhost/' })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame',
  'cancelAnimationFrame', 'MutationObserver', 'DOMParser', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent']) {
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true })
}
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
dom.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 })
dom.window.SVGElement.prototype.getComputedTextLength = () => 50
dom.window.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })

const { Slatebox } = await import('slateboxjs')
const { default: saveSlateLite, exportForSave, leaveSaveOf, rememberSaveBase } = await import('../web/app/imports/api/client/saveSlateLite.js')
const { notesNow, tryBackground, tryOn } = await import('../web/app/imports/api/client/tryOn.mjs')
const { applySavePatch, savePatch } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { borderChange, fillPackages, linePackage, textColourPackage } = await import('../web/app/imports/api/common/note-style.mjs')
const { setSlateBackground } = await import('../web/app/imports/ui/components/presentations/presentationBake.mjs')
const { default: SlateOperationListener } = await import('../web/app/imports/ui/components/SlateOperationListener.jsx')
const { keepWhileOffline } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { default: executeSlateOperations } = await import('../web/app/imports/api/client/executeSlateOperations.js')
const { livePick } = await import('../web/app/imports/api/client/livePick.mjs')
const { replaceInOwnStep } = await import('../web/app/imports/api/client/replaceSlate.mjs')
const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
const { memoryMongo } = await import('./memory-mongo.mjs')
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })

const note = (id, xPos, more = {}, associations = []) => ({ options: { id, text: `Note ${id}`, xPos, yPos: 40, width: 120, height: 60, vectorPath: 'rectangle', backgroundColor: '#ffffff', foregroundColor: '#222222', fontColor: '#222222', borderColor: '#333333', borderWidth: 2, ...more }, relationships: { associations } })
const { pageId, groupId, xPos, yPos, ...BIRD } = pageAndNotes().find(({ options }) => options.id === 'inv-bird').options
const NOTES = () => [
  note('a', 40, {}, [{ id: 'a->b', parentId: 'a', childId: 'b', lineColor: '#333333', lineWidth: 3, lineOpacity: 1 }]),
  note('b', 240), note('d', 840, { ...BIRD, id: 'd' }), note('c', 440, { isLocked: true }), note('words', 640, { backgroundColor: 'transparent', opacity: 0, borderWidth: 0 }),
]

async function open(t) {
  const container = document.body.appendChild(document.createElement('div'))
  container.id = `canvas${Math.random().toString(36).slice(2)}`
  const slate = await new Slatebox.slate({ container: container.id, id: 's', viewPort: { allowDrag: true } }, {}).init()
  slate.shareId = 'share'
  await slate.loadJSON(JSON.stringify({ options: { id: 's', name: 'Plan', containerStyle: { backgroundColor: '#ffffff' } }, nodes: NOTES() }))
  await new Promise((done) => { setTimeout(done, 60) })
  rememberSaveBase(slate)
  SlateOperationListener({ slate, revision: 1 })
  t.after(() => { slate.destroy?.(); container.remove() })
  const { v2 } = slate
  const one = (id) => v2.nodes.one(id)
  return {
    slate, one,
    /** What the page's next save says: [note, setting] of each change. */
    says: () => { const { changed, options } = savePatch(slate.saveBase, exportForSave(slate)); return [...changed.flatMap(({ id, paths }) => paths.map((path) => `${id} ${path}`)), ...Object.keys(options).map((key) => `slate ${key}`)].sort() },
    draw: (packages) => packages.forEach((pkg) => v2.invoker[pkg.type](pkg)),
    /** An edit as the bar sends it. */
    edit: (packages) => { slate.collab.invoke(packages); slate.collab.send(packages) },
    /** An agent's saved edit reaches the page and is drawn. */
    async agent(...operations) {
      const revision = (open.revision = (open.revision ?? 1) + 1)
      runs.added({ _id: `run${revision}`, slateShareId: 'share', revision, plan: { message: 'An agent changed it', operations } })
      await new Promise((done) => { setTimeout(done, 80) })
    },
  }
}
const update = (id, changes) => ({ kind: 'update_nodes', target: { ids: [id] }, changes })
const on = (packages, id) => [packages].flat().map((pkg) => ({ ...pkg, data: { ...pkg.data, id } }))
const lineOf = (page) => page.one('a').relationships.getAssociations()[0]

// What can be picked: the packages an edit sends for it, what shows it, and what a save calls it.
const PICKS = {
  'a fill': { notes: ['a'], make: (page, hex, id) => on(fillPackages(page.one(id).options, hex, 1), id), seen: (page, id) => page.one(id).options.backgroundColor, saves: ['a options.backgroundColor'] },
  'the letters': { notes: ['a'], make: (page, hex, id) => on(textColourPackage(hex, page.one(id).options, 1), id), seen: (page, id) => page.one(id).options.fontColor, saves: ['a options.fontColor'] },
  'a border': { notes: ['a'], make: (page, hex, id) => on(borderChange(page.one(id).options, { colour: hex, opacity: 1 }), id), seen: (page, id) => page.one(id).options.borderColor, saves: ['a options.borderColor'] },
  'several notes at once': { notes: ['a', 'b'], make: (page, hex, id) => on(fillPackages(page.one(id).options, hex, 1), id), seen: (page, id) => page.one(id).options.backgroundColor, saves: ['a options.backgroundColor', 'b options.backgroundColor'] },
  'a drawing': { notes: ['d'], make: (page, hex, id) => [{ type: 'onNodeArtworkChanged', data: { id, svgContent: BIRD.svgContent.replace(BIRD.artwork.tokens.main, hex), artwork: { ...BIRD.artwork, tokens: { ...BIRD.artwork.tokens, main: hex } } } }], seen: (page, id) => page.one(id).options.artwork.tokens.main, saves: ['d options.artwork', 'd options.svgContent'] },
  'a line': { notes: ['a'], make: (page, hex) => on([linePackage('lineColor', hex, lineOf(page)), linePackage('lineOpacity', 0.5, lineOf(page))], 'a'), seen: (page) => lineOf(page).lineColor, saves: ['a relationships'] },
}
const MEANWHILE = {
  'its words': [update('a', { text: 'An agent wrote this' })],
  'its place': [update('a', { x: 90, y: 200 })],
  'words of several': ['a', 'b', 'd'].map((id) => update(id, { text: `${id} by an agent` })),
}

for (const [what, pick] of Object.entries(PICKS)) {
  for (const [edit, operations] of Object.entries(MEANWHILE)) {
    test(`${what} is picked while an agent changes ${edit}: the color chosen is saved, one taken back is not`, async (t) => {
      const page = await open(t)
      const was = pick.notes.map((id) => pick.seen(page, id))
      for (const end of ['kept as it was when the agent changed it', 'kept after one more move', 'taken back']) {
        const last = end === 'kept as it was when the agent changed it' ? '#aa1111' : '#bb2222'
        const look = tryOn(page.slate), all = (hex) => pick.notes.flatMap((id) => pick.make(page, hex, id))
        look.show(() => all('#aa1111'))
        assert.deepEqual(page.says(), [], 'a color that is only tried on is nothing to save')
        await page.agent(...operations) // eslint-disable-line no-await-in-loop
        if (last !== '#aa1111') look.show(() => all(last))
        assert.deepEqual(pick.notes.map((id) => pick.seen(page, id).toLowerCase()), pick.notes.map(() => last), 'it shows')
        assert.deepEqual(page.says(), [], 'and still is nothing to save')
        if (end === 'taken back') look.leave(); else look.back()
        assert.deepEqual(pick.notes.map((id) => pick.seen(page, id)), was)
        assert.deepEqual(page.says(), [], 'what is there again is what is stored')
        if (end === 'taken back') continue
        page.draw(all(last))
        assert.deepEqual(page.says().filter((one) => pick.saves.includes(one)), pick.saves, `the color chosen is saved: ${end}`)
        page.draw(pick.notes.flatMap((id, i) => pick.make(page, was[i], id)))
        rememberSaveBase(page.slate)
      }
      if (edit === 'its words') assert.equal(page.one('a').options.text, 'An agent wrote this')
    })
  }
}

test('an agent changes the very color that is being picked: taken back, the agent\'s is there; chosen, the chosen one is saved', async (t) => {
  const page = await open(t), { make, seen } = PICKS['a fill']
  let look = tryOn(page.slate)
  look.show(() => make(page, '#aa1111', 'a'))
  await page.agent(update('a', { backgroundColor: '#00aa00' }))
  assert.deepEqual(page.says(), [])
  look.leave()
  assert.equal(seen(page, 'a').toLowerCase(), '#00aa00')
  assert.deepEqual(page.says(), [])
  look = tryOn(page.slate)
  look.show(() => make(page, '#bb2222', 'a'))
  await page.agent(update('a', { backgroundColor: '#0000aa' }))
  look.show(() => make(page, '#cc3333', 'a'))
  assert.deepEqual(page.says(), [])
  look.back()
  page.draw(make(page, '#cc3333', 'a'))
  assert.ok(page.says().includes('a options.backgroundColor'))
})

test('one Undo takes the picked color back and leaves what the agent wrote meanwhile; a pick taken back is no step', async (t) => {
  const page = await open(t), { make, seen } = PICKS['a fill'], { undoRedo } = page.slate.v2
  let look = tryOn(page.slate)
  look.show(() => make(page, '#aa1111', 'a'))
  await page.agent(...MEANWHILE['its words'])
  look.leave()
  assert.equal(undoRedo.canUndo(), false)
  look = tryOn(page.slate)
  look.show(() => make(page, '#aa1111', 'a'))
  const drawing = page.agent(update('a', { text: 'And this' }))
  look.show(() => make(page, '#ab1111', 'a')) // (the picker goes on while it is drawn)
  await drawing
  await page.slate.v2.othersChange(() => page.slate.collab.exe({ type: 'onNodeTextChanged', data: { id: 'b', text: 'A teammate wrote this' } }))
  look.show(() => make(page, '#bb2222', 'a'))
  look.back()
  page.edit(make(page, '#bb2222', 'a'))
  await new Promise((done) => { setTimeout(done, 700) })
  assert.equal(seen(page, 'a').toLowerCase(), '#bb2222')
  undoRedo.undo()
  await new Promise((done) => { setTimeout(done, 100) })
  assert.deepEqual([seen(page, 'a'), page.one('a').options.text, page.one('b').options.text], ['#ffffff', 'And this', 'A teammate wrote this'])
  assert.equal(undoRedo.canUndo(), false)
})

test('a gradient that is picked over goes away, and is there again when the pick is taken back', async (t) => {
  const page = await open(t), fillGradient = { type: 'linear', angle: 90, stops: [{ color: '#ffffff', at: 0 }, { color: '#0000ff', at: 1 }] }
  page.one('a').options.fillGradient = fillGradient
  rememberSaveBase(page.slate)
  const look = tryOn(page.slate)
  look.show(() => PICKS['a fill'].make(page, '#aa1111', 'a'))
  await page.agent(...MEANWHILE['its words'])
  assert.deepEqual(page.says(), [])
  look.leave()
  assert.deepEqual(page.one('a').options.fillGradient, fillGradient)
  assert.deepEqual(page.says(), [])
})

for (const [what, value] of [['color', { color: '#101010' }], ['gradient', { gradient: { type: 'linear', angle: 90, colors: ['#101010', '#202060'] } }]]) {
  test(`the slate's background, a ${what}, is picked while an agent writes on it and while a save goes: only the one chosen is saved`, async (t) => {
    const page = await open(t), engine = page.slate.v2, was = JSON.stringify(engine.options.containerStyle), ink = page.one('words').options.fontColor
    let look = tryBackground(page.slate, setSlateBackground)
    look.show(value)
    assert.notEqual(JSON.stringify(engine.options.containerStyle), was, 'it shows')
    assert.notEqual(page.one('words').options.fontColor, ink, 'and the words on it can be read')
    assert.deepEqual(page.says(), [])
    await page.agent(update('words', { text: 'An agent wrote this' }))
    assert.deepEqual(page.says(), [], 'neither it nor the ink is taken for stored')
    rememberSaveBase(page.slate) // a save that went out before the pick is answered
    look.leave()
    assert.deepEqual([JSON.stringify(engine.options.containerStyle), page.one('words').options.fontColor], [was, ink])
    assert.deepEqual(page.says(), [], 'taken back: nothing of it was stored')
    look = tryBackground(page.slate, setSlateBackground)
    look.show(value)
    await page.agent(update('words', { text: 'Once more' }))
    look.rest()
    const doc = setSlateBackground(page.slate.exportJSON(), value)
    const { changed, options } = savePatch(page.slate.saveBase, { ...exportForSave(page.slate), ...doc })
    assert.ok(options.containerStyle, 'chosen: it is saved')
    assert.ok(changed.some(({ id, paths }) => id === 'words' && paths.includes('options.fontColor')), 'with its ink')
  })
}

// What stays of a color that is kept, when a save went out, or the connection was gone, while it was only tried on.
// (One case is left as it is: a color kept or taken back while an agent sets that very color at that very moment. Nothing tells whose it is.)
const WAYS = {
  ...Object.fromEntries(Object.entries(PICKS).map(([what, { notes, make }]) => [what, (page) => {
    const look = tryOn(page.slate), all = () => notes.flatMap((id) => make(page, '#aa1111', id))
    return { show: () => look.show(all), keep: () => { look.back(); page.draw(all()) } }
  }])),
  "the slate's background": (page) => {
    const look = tryBackground(page.slate, setSlateBackground), value = { color: '#aa1111' }
    return { show: () => look.show(value), keep: () => { look.rest(); return replaceInOwnStep(page.slate.v2, setSlateBackground(page.slate.exportJSON(), value), 'style-background') } }
  },
}
const holds = (doc) => JSON.stringify(doc).toLowerCase().includes('#aa1111')
const typed = [{ type: 'onNodeTextChanged', data: { id: 'b', text: 'typed just before' } }]
/** The page's saves, none answered until the test does. */
function line(t) {
  const sent = [], answers = [], was = meteor.Meteor.callAsync
  meteor.Meteor.callAsync = (name, request) => { sent.push(JSON.parse(JSON.stringify(request))); return new Promise((done) => { answers.push(done) }) }
  t.after(() => { meteor.Meteor.callAsync = was })
  return { sent, answers }
}

for (const [what, way] of Object.entries(WAYS)) {
  test(`${what}: a save goes out while it is tried on, then it is kept as it was: the second save is not taken for the first`, async (t) => {
    const page = await open(t), { sent } = line(t)
    page.draw(typed)
    const pick = way(page)
    pick.show()
    saveSlateLite({ slate: page.slate })
    await wait(20)
    await pick.keep()
    saveSlateLite({ slate: page.slate })
    await wait(20)
    assert.equal(sent.length, 2)
    assert.deepEqual(sent.map(({ patch }) => holds(patch)), [false, true])
    assert.notEqual(sent[0].saveId, sent[1].saveId)
  })
}

test('with no connection, a color that was tried on for some seconds and then kept as it was is on the device', async (t) => {
  const pages = []
  for (const [what, way] of Object.entries(WAYS)) { const page = await open(t); pages.push({ what, page, pick: way(page) }) } // eslint-disable-line no-await-in-loop
  online = false; kept.clear()
  t.after(() => { online = true })
  const stops = pages.map(({ what, page }) => keepWhileOffline(what, () => page.slate))
  for (const { page, pick } of pages) { page.draw(typed); pick.show() }
  await wait(2300)
  assert.deepEqual(pages.map(({ what }) => holds(kept.get(what))), pages.map(() => false), 'the words are kept, a color that is only tried on is not')
  for (const { pick } of pages) await pick.keep() // eslint-disable-line no-await-in-loop
  await wait(2300)
  const there = pages.filter(({ what }) => holds(kept.get(what))).map(({ what }) => what)
  stops.forEach((stop) => stop())
  assert.deepEqual(there, Object.keys(WAYS))
})

for (const slow of ['the save before is not answered yet, and the page closes', 'both saves go by themselves on a slow connection', 'the save before was answered']) {
  test(`${slow}: the server stores the color that was kept`, async (t) => {
    const page = await open(t), { make } = PICKS['a fill'], slates = memoryMongo(), { sent, answers } = line(t)
    const core = createSlateSaveCore({ slates, events: memoryMongo(), now: () => Date.now() }), actor = { kind: 'person', userId: 'ben' }
    await core.create({ row: { _id: 's', shareId: 'share', userId: 'ben', ...JSON.parse(JSON.stringify(exportForSave(page.slate))) }, actor, source: 'create' })
    const take = ({ saveId, covers, patch }) => core.save({ slateId: 's', actor, source: 'autosave', saveId, covers, build: (stored) => ({ set: { nodes: applySavePatch(stored.nodes, patch) } }) })
    page.draw(typed)
    const pick = livePick({ win: dom.window }), look = tryOn(page.slate)
    pick.move('#aa1111', '#ffffff', () => ({ ...look, show: (hex) => look.show(() => make(page, hex, 'a')), keep: (hex) => { look.back(); page.draw(make(page, hex, 'a')) } }))
    await wait(60)
    assert.equal(page.one('a').options.backgroundColor.toLowerCase(), '#aa1111', 'it is tried on')
    saveSlateLite({ slate: page.slate })
    await wait(20)
    if (slow === 'the save before was answered') { await take(sent[0]); answers[0](true); await wait(20) }
    pick.end()
    if (slow.endsWith('closes')) sent.push(JSON.parse(JSON.stringify(leaveSaveOf({ slate: page.slate }).input)))
    else { saveSlateLite({ slate: page.slate }); await wait(20) }
    for (const one of slow === 'the save before was answered' ? sent.slice(1) : sent) await take(one) // eslint-disable-line no-await-in-loop
    const at = (id, { nodes }) => nodes.find(({ options }) => options.id === id).options, stored = await slates.findOne({ _id: 's' })
    assert.equal(at('b', stored).text, 'typed just before')
    assert.equal(at('a', stored).backgroundColor.toLowerCase(), '#aa1111')
  })
}

test("the page closes as a design's color is kept: its last save has it", async (t) => {
  const page = await open(t)
  await executeSlateOperations({ slate: page.slate, plan: { message: 'x', operations: [update('b', { text: 'warm' })] }, userMessage: 'x', as: 'own' })
  await wait(50)
  rememberSaveBase(page.slate)
  const look = tryOn(page.slate), operations = [update('a', { backgroundColor: '#aa1111' })]
  look.plan(operations, notesNow(page.slate))
  executeSlateOperations({ slate: page.slate, plan: { message: 'x', operations }, userMessage: 'x', as: 'own', before: look.back })
  for (let i = 0; i < 60; i += 1) await Promise.resolve() // eslint-disable-line no-await-in-loop
  assert.ok(page.says().includes('a options.backgroundColor'))
})

test('Undo while a color is tried on takes back the step before it, and nobody in the room is told the tried color', async (t) => {
  const page = await open(t), { make, seen } = PICKS['a fill'], engine = page.slate.v2, { undoRedo, broadcast } = engine, said = []
  engine.broadcast = (...all) => { if (!(engine._applyingRemote > 0)) said.push(all); return broadcast?.apply(engine, all) }
  page.edit(make(page, '#00ff00', 'b')); await wait(700)
  page.edit(make(page, '#0000ff', 'a')); await wait(700)
  rememberSaveBase(page.slate)
  const look = tryOn(page.slate)
  look.show(() => make(page, '#aa1111', 'a'))
  await page.agent(update('a', { text: 'By an agent' }))
  undoRedo.undo(); await undoRedo.whenRestored(); await wait(100)
  assert.equal(holds(said), false)
  look.show(() => make(page, '#bb2222', 'a'))
  look.leave()
  assert.deepEqual([seen(page, 'a').toLowerCase(), seen(page, 'b').toLowerCase(), page.one('a').options.text], ['#ffffff', '#00ff00', 'By an agent'])
  assert.ok(page.says().includes('a options.backgroundColor'), 'what was undone is saved')
  undoRedo.redo(); await undoRedo.whenRestored(); await wait(100)
  assert.deepEqual([seen(page, 'a').toLowerCase(), page.one('a').options.text], ['#0000ff', 'By an agent'])
})

test('Undo of a color while another one is tried on: nothing of either stays', async (t) => {
  const page = await open(t), { make, seen } = PICKS['a fill'], { undoRedo } = page.slate.v2
  page.edit(make(page, '#aa1111', 'a')); await wait(700)
  const look = tryOn(page.slate)
  look.show(() => make(page, '#bb2222', 'a'))
  undoRedo.undo(); await undoRedo.whenRestored(); await wait(100)
  look.show(() => make(page, '#cc3333', 'a'))
  look.back()
  page.edit(make(page, '#cc3333', 'a')); await wait(700)
  undoRedo.undo(); await undoRedo.whenRestored(); await wait(100)
  assert.equal(seen(page, 'a').toLowerCase(), '#ffffff')
})

test('an agent deletes the note whose color is being picked: nothing of it is left to save', async (t) => {
  const page = await open(t), look = tryOn(page.slate)
  look.show(() => PICKS['a fill'].make(page, '#aa1111', 'b'))
  await page.agent({ kind: 'delete_nodes', target: { ids: ['b'] } })
  assert.deepEqual(page.says(), [])
  look.leave()
  assert.deepEqual(page.says(), [])
})

for (const [what, changes] of [['the fill, and the letters with it', { backgroundColor: '#101010' }], ['the letters', { foregroundColor: '#00aa00' }], ['the shape', { shape: 'ellipse' }], ['the fill to one that is tried on', { backgroundColor: '#aa1111' }]]) {
  test(`an agent changes ${what} while a color is tried on and taken back: the note is as without the pick`, async (t) => {
    for (const hex of ['#aa1111', '#0a0a20', '#ffffaa']) {
      if (hex === changes.backgroundColor) continue // (the case named above)
      const page = await open(t), look = tryOn(page.slate) // eslint-disable-line no-await-in-loop
      look.show(() => PICKS['a fill'].make(page, hex, 'a'))
      await page.agent(update('a', changes)) // eslint-disable-line no-await-in-loop
      look.leave()
      const plain = await open(t) // eslint-disable-line no-await-in-loop
      await plain.agent(update('a', changes)) // eslint-disable-line no-await-in-loop
      const looks = (one) => ['backgroundColor', 'fontColor', 'opacity', 'vectorPath', 'borderColor'].map((key) => one.one('a').options[key])
      assert.deepEqual(looks(page), looks(plain), hex)
      assert.deepEqual(page.says(), [], hex)
    }
  })
}
