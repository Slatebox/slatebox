// What a page kept on this device, or sends as it comes back, says only what its own person changed (own-words.mjs
// leftToThem): what others left on the page is theirs. What an older page kept says less of who did what, so it never goes
// over what was changed on the server since, and that part is offered to its person (notOver). The first cases run the
// page's own code (offlineCanvas.js, saveSlateLite.js) with a connection and a room that come and go.
import test, { after, mock } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const API = new URL('../web/app/imports/api/', import.meta.url)
const stubs = {
  'meteor/meteor': 'export const Meteor = globalThis.__app.meteor',
  'meteor/random': 'export const Random = { id: () => Math.random().toString(36).slice(2) }',
  'meteor/tracker': 'export const Tracker = globalThis.__app.tracker',
  './connectionWatch': 'export const savesWaiting = () => false; export const trackSave = (promise) => promise',
  './letInAgain': 'export const letInAgain = async () => false',
  './offlineDevice': 'export const { deviceSlates, deviceUserId, forgetOwnName, getOpenPage, hasIndexedDB, setOpenPage, signingOut } = globalThis.__app.device; export const setLeavingAsks = () => {}',
}
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(API.href)) {
      if (stubs[specifier]) return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true }
      const url = new URL(`${specifier}.js`, context.parentURL)
      if (specifier.startsWith('.') && !/\.\w+$/.test(specifier) && existsSync(fileURLToPath(url))) return { url: url.href, format: 'module', shortCircuit: true }
    }
    return next(specifier, context)
  },
})
after(() => hooks.deregister())
mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1.8e12 })
const { whereStands } = await import('../web/app/server/replaced-values.mjs')
const { ownOf } = await import('../web/app/imports/api/common/own-words.mjs')
const { memoryBackend, offlineSlates } = await import('../web/app/imports/api/common/offline-slates.mjs')
const { applySavePatch, foldIntoBase, foldOptionsIntoBase, isPassedOn, saveBaseOf, savePatch, validSavePatch } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
let deviceSlates = offlineSlates({ backend: memoryBackend() })
let connected = true
let server = null
const watching = new Set()
const target = { addEventListener() {}, removeEventListener() {} }
globalThis.window = target
globalThis.document = target
Object.defineProperty(globalThis, 'navigator', { value: { get onLine() { return connected } }, configurable: true })
globalThis.__app = {
  meteor: { status: () => ({ connected }), userId: () => 'ana', user: () => ({ _id: 'ana', isAnonymous: globalThis.__guest === true }), loggingIn: () => false, callAsync: (...args) => server(...args) },
  tracker: { autorun(run) { watching.add(run); run(); return { stop: () => watching.delete(run) } }, nonreactive: (run) => run() },
  device: { get deviceSlates() { return new Proxy({}, { get: (_t, name) => (...args) => deviceSlates[name](...args) }) }, deviceUserId: () => 'ana', forgetOwnName() {}, getOpenPage: () => null, hasIndexedDB: () => true, setOpenPage() {}, signingOut: () => false },
}
const { rememberSaved, drawWaiting, editsOf, followDrawing, keepWhileOffline, openKept, rememberLoaded, saveUnsaved, seatSays, sendKept, unsavedDrawn, wordsWent } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { default: saveSlateLite, rememberSaveBase } = await import('../web/app/imports/api/client/saveSlateLite.js')

const settle = async () => { for (let i = 0; i < 80; i += 1) await Promise.resolve() }
const pass = async (ms) => { for (let gone = 0; gone < ms; gone += 100) { mock.timers.tick(100); await settle() } }
const net = async (on) => { connected = on; [...watching].forEach((run) => run()); await settle() }
const note = (id, text, options = {}) => ({ options: { id, text, xPos: 10, yPos: 10, width: 100, height: 60, shape: 'rect', ...options }, relationships: { associations: [] } })
const lineTo = (parentId, childId) => ({ id: `l-${parentId}${childId}`, parentId, childId })
const start = () => ({ options: { id: 's1', name: 'Plan', theme: 'light' }, nodes: [note('a', 'one'), note('b', 'two'), note('c', 'three')] })
const of = (slate, id) => slate.nodes.find((one) => one.options.id === id)
const texts = (slate) => Object.fromEntries(slate.nodes.map((one) => [one.options.id, one.options.text]))

// The server, a slate on it, and what it was sent.
function served(slate = start()) {
  const held = { ...structuredClone(slate), nativeConversationRevision: 0 }
  const sent = []
  server = async (_method, args) => {
    if (!args.slate) return { slateBase: structuredClone(held), accessLevel: 'none' }
    assert.ok(args.patch && validSavePatch(JSON.parse(JSON.stringify(args.patch))))
    sent.push(structuredClone(args.patch))
    const { stood, without } = whereStands(args.patch, held)
    const taken = without(args.patch)
    await saves(held, (d) => { d.nodes = structuredClone(applySavePatch(d.nodes, taken)); Object.assign(d.options, taken.options) })
    return stood.length || args.asksRevision ? { savedAt: Date.now(), ...(stood.length && { stood }), revision: held.revision } : true
  }
  return { held, sent }
}
// Saves of someone else's: what they change is named on the slate, as the save core does (slate-save-core.mjs recentTouches).
const { STOOD_MOST } = await import('../web/app/server/replaced-values.mjs')
const { propertiesOf } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
async function saves(held, change) {
  const read = () => ({ notes: new Map(held.nodes.map((one) => [one.options.id, propertiesOf(one)])), options: propertiesOf(held.options) })
  const differ = (a = {}, b = {}) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((path) => a[path] !== b[path])
  const was = read()
  await change(held)
  const now = read()
  const properties = [...new Set([...was.notes.keys(), ...now.notes.keys()])].flatMap((id) => (was.notes.has(id) && now.notes.has(id) ? differ(was.notes.get(id), now.notes.get(id)).map((path) => [id, path]) : was.notes.has(id) || now.notes.has(id) ? [[id, '*']] : []))
  held.recentTouches = [...held.recentTouches ?? [], { revision: held.revision = (held.revision ?? 0) + 1, properties: properties.filter(([, path]) => path), fields: differ(was.options, now.options).map((key) => `options.${key}`) }]
}
const savedAndTakenBack = async (held, change) => { const { nodes, options } = structuredClone(held); await saves(held, change); await saves(held, (d) => { Object.assign(d, { nodes }); d.options = options }) }
let pages = 0
// A page with the slate open: `room` is what the live room draws on it, `mine` what its person does.
async function open({ key = `k${pages += 1}`, offline = false, slate: shown = null, from = null, look = async () => undefined, askGone = null, revision = undefined } = {}) {
  const drawing = structuredClone(shown)
  const slate = {
    options: drawing.options,
    nodes: { allNodes: drawing.nodes },
    exportJSON: (only) => JSON.stringify({ options: drawing.options, nodes: only ?? drawing.nodes }),
    collab: { clientID: 1, collabMap: new Map(), synced: false, isCollabConnected() { return this.synced }, handleRemotePackage(pkg) { return pkg.draw(drawing) } },
  }
  const stops = [keepWhileOffline(key, () => slate)]
  const told = []
  const asked = []
  const questions = []
  const notices = []
  rememberSaveBase(slate, undefined, revision)
  if (from) slate.saveBase = from(slate.saveBase)
  followDrawing(key, slate)
  if (!offline) await rememberLoaded({ key, slateBase: drawing, accessLevel: { isEditable: true } })
  const save = () => saveSlateLite({ slate, routeKey: key })
  stops.push(saveUnsaved(key, { getSlate: () => slate, save, look, askGone, mayWrite: () => true, tell: (what, entries, more) => { told.push([what, what === 'replaced' ? more.notes.map(({ options: { id, text } }) => ({ [id]: text })) : entries.map((entry) => texts(entry.slate))]); if (what === 'theirs') asked.push(more); if (what === 'replaced') questions.push(more); notices.push([what, more]) } }))
  slate.collab.synced = !offline
  await settle()
  const redraw = () => { slate.nodes.allNodes = drawing.nodes }
  return { key, slate, drawing, save, told, asked, questions, notices,
    room(type, data, change, timestamp) { const back = slate.collab.handleRemotePackage({ type, data, timestamp, clientID: 2, draw: (d) => { const done = change(d); redraw(); return done } }); if (!back) editsOf(key).theirs({ type, data }); return back },
    mine(type, data, change) { change(drawing); redraw(); if (type) editsOf(key).mine({ type, data }) },
    away: async () => { slate.collab.synced = false; await net(false); await pass(2300) },
    close: async () => { stops.reverse().forEach((stop) => stop()); await settle() } }
}
const send = (key, held) => sendKept(key, 0, { opened: { slateBase: structuredClone(held), accessLevel: EDIT }, open: async () => ({ slateBase: structuredClone(held), accessLevel: EDIT }) })
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const EDIT = CONSTANTS.slateAccessPermissions.edit.id
const fresh = async () => { deviceSlates = offlineSlates({ backend: memoryBackend() }); await net(true) }

// What a teammate can do on the slate, and take back while this person is away.
const THEIRS = {
  words: ['onNodeTextChanged', { id: 'b', text: 'Ben' }, (d) => { of(d, 'b').options.text = 'Ben' }],
  place: ['onNodesMove', { nodes: [{ id: 'b' }] }, (d) => { of(d, 'b').options.xPos = 400 }],
  size: ['onNodeResized', { id: 'b' }, (d) => { of(d, 'b').options.width = 300 }],
  look: ['onNodeShapeChanged', { id: 'b' }, (d) => { of(d, 'b').options.shape = 'ellipse' }],
  'a new note': ['onNodeAdded', { nodeOptions: { id: 'n' } }, (d) => { d.nodes.push(note('n', "Ben's")) }],
  'a deleted note': ['onNodeDeleted', { id: 'b' }, (d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'b'); of(d, 'a').relationships.associations = [] }],
  'a line': ['addRelationship', { id: 'l-bc', parentId: 'b', childId: 'c' }, (d) => { of(d, 'b').relationships.associations.push(lineTo('b', 'c')) }],
  order: ['onNodeToFront', { id: 'a' }, (d) => { d.nodes.push(d.nodes.shift()) }],
  settings: ['onSlateThemeChanged', { theme: 'dark' }, (d) => { d.options.theme = 'dark' }],
  'an undo of theirs': ['onSlateReplaced', { snapshot: '{}' }, async (d) => { of(d, 'a').options.text = 'as Ben had it'; d.nodes = d.nodes.filter((one) => one.options.id !== 'c'); d.options.collabBaseline = { t: 5, id: 's1' } }],
}
const linked = () => { const slate = start(); of(slate, 'a').relationships.associations = [lineTo('a', 'b')]; return slate }
for (const [what, [type, data, change]] of Object.entries(THEIRS)) {
  for (const stays of [false, true]) {
    test(`a teammate's ${what} heard before the connection went, taken back since: nothing goes over it (${stays ? 'the page stayed open' : 'closed, and opened again'})`, async () => {
      await fresh()
      const { held, sent } = served(linked())
      const page = await open({ slate: linked() })
      await page.room(type, data, change)
      await savedAndTakenBack(held, change)
      await page.away()
      if (stays) { await net(true); await pass(4000) }
      await page.close()
      await net(true)
      const answer = await send(page.key, held)
      assert.deepEqual([sent, answer.refused], [[], undefined])
      assert.deepEqual(held.nodes, linked().nodes)
    })
    test(`...and what this person did offline beside it goes, alone (${what}; ${stays ? 'the page stayed open' : 'closed, and opened again'})`, async () => {
      await fresh()
      const { held, sent } = served(linked())
      const page = await open({ slate: linked() })
      await page.room(type, data, change)
      await savedAndTakenBack(held, change)
      await page.away()
      page.mine('onNodeTextChanged', { id: 'a', text: 'mine' }, (d) => { of(d, 'a').options.text = 'mine' })
      await pass(2300)
      if (stays) { await net(true); await pass(4000) }
      await page.close()
      await net(true)
      await send(page.key, held)
      assert.equal(sent.length, 1)
      const wanted = linked()
      of(wanted, 'a').options.text = 'mine'
      assert.deepEqual([held.nodes, held.options.theme], [wanted.nodes, 'light'])
    })
  }
}

// What this person can do offline: each arrives, with a teammate's change of the same note heard before.
const MINE = {
  words: ['onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' }, (h) => assert.equal(of(h, 'b').options.text, 'mine')],
  place: ['onNodesMove', { nodes: [{ id: 'b' }] }, (d) => { of(d, 'b').options.xPos = 77 }, (h) => assert.equal(of(h, 'b').options.xPos, 77)],
  size: ['onNodeResized', { id: 'b' }, (d) => { of(d, 'b').options.width = 222 }, (h) => assert.equal(of(h, 'b').options.width, 222)],
  look: ['onNodeShapeChanged', { id: 'b' }, (d) => { of(d, 'b').options.shape = 'star' }, (h) => assert.equal(of(h, 'b').options.shape, 'star')],
  'a look the page was not told of': [null, null, (d) => { of(d, 'b').options.shape = 'star' }, (h) => assert.equal(of(h, 'b').options.shape, 'star')],
  'height in 3D': ['onNodeOptionsChanged', { id: 'b' }, (d) => { of(d, 'b').options.solid = { height: 40 } }, (h) => assert.deepEqual(of(h, 'b').options.solid, { height: 40 })],
  'a new note': ['onNodeAdded', { nodeOptions: { id: 'm' } }, (d) => { d.nodes.push(note('m', 'mine')) }, (h) => assert.equal(of(h, 'm').options.text, 'mine')],
  'a deleted note': ['onNodeDeleted', { id: 'b' }, (d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'b') }, (h) => assert.equal(of(h, 'b'), undefined)],
  'a line': ['addRelationship', { id: 'l-bc', parentId: 'b', childId: 'c' }, (d) => { of(d, 'b').relationships.associations.push(lineTo('b', 'c')) }, (h) => assert.deepEqual(of(h, 'b').relationships.associations, [lineTo('b', 'c')])],
  order: ['onNodeToFront', { id: 'a' }, (d) => { d.nodes.push(d.nodes.shift()) }, (h) => assert.deepEqual(h.nodes.map((one) => one.options.id), ['b', 'c', 'a'])],
  'name and settings': ['onSlateNameChanged', { name: 'Mine' }, (d) => { d.options.name = 'Mine'; d.options.theme = 'dark' }, (h) => assert.deepEqual([h.options.name, h.options.theme], ['Mine', 'dark'])],
}
for (const [what, [type, data, change, check]] of Object.entries(MINE)) {
  for (const reopened of [false, true]) {
    test(`changed offline: ${what} arrives${reopened ? ', also when the slate was closed and opened again offline first' : ''}`, async () => {
      await fresh()
      const { held } = served()
      let page = await open({ slate: start() })
      await page.room(...THEIRS.words)
      await savedAndTakenBack(held, THEIRS.words[2])
      await page.away()
      page.mine(type, data, change)
      await pass(2300)
      await page.close()
      if (reopened) {
        const kept = await openKept(page.key)
        page = await open({ key: page.key, offline: true, slate: kept.slateBase, from: kept.base })
        unsavedDrawn(page.key, page.slate, kept.slateBase, kept.takes)
        await pass(2300)
        await page.close()
      }
      await net(true)
      await send(page.key, held)
      check(held)
      if (what !== 'words' && what !== 'a deleted note') assert.equal(of(held, 'b').options.text, 'two', "Ben's words are his to save")
    })
  }
}
for (const [again, clock] of [[false, 0], [true, 0], [false, -120000], [false, 120000]]) {
  test(`a note a teammate deleted, stored again by a save of this page before it heard of that${again ? ', and another save since' : ''}${clock ? `, their clock ${clock} ms off` : ''}: the page says it is gone, and it stays gone`, async () => {
    await fresh()
    const { held } = served()
    const page = await open({ slate: start() })
    page.mine('onNodesMove', { nodes: [{ id: 'b' }] }, (d) => { of(d, 'b').options.xPos = 77 })
    held.nodes = held.nodes.filter((one) => one.options.id !== 'b')
    const made = Date.now() + clock
    await pass(200)
    await page.save()
    assert.equal(of(held, 'b').options.xPos, 77)
    if (again) {
      await pass(200)
      page.mine('onNodeTextChanged', { id: 'c', text: 'mine' }, (d) => { of(d, 'c').options.text = 'mine' })
      await page.save()
    }
    await pass(200)
    await page.room(...THEIRS['a deleted note'], made)
    await page.away()
    await page.close()
    await net(true)
    await send(page.key, held)
    assert.deepEqual(Object.keys(texts(held)), ['a', 'c'])
  })
}
for (const clock of [-120000, 0, 120000]) {
  for (const away of [false, true]) {
    test(`words this page saved, then a teammate's (their clock ${clock} ms off), then an agent's, and once more ${away ? 'while this page is away' : "just as this person's save goes"}: the last ones stay`, async () => {
      await fresh()
      const { held } = served()
      const page = await open({ slate: start() })
      page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
      await page.save()
      await pass(200)
      await page.room(...THEIRS.words, Date.now() + clock)
      page.mine(null, null, (d) => { of(d, 'b').options.text = 'agent' })
      foldIntoBase(page.slate.saveBase, [of(page.drawing, 'b')])
      if (away) await page.away()
      page.mine('onNodesMove', { nodes: [{ id: 'a' }] }, (d) => { of(d, 'a').options.xPos = 70 })
      of(held, 'b').options.text = 'agent, later'
      if (away) await pass(2300); else await page.save()
      await page.close()
      await net(true)
      if (away) await send(page.key, held)
      assert.deepEqual([of(held, 'b').options.text, of(held, 'a').options.xPos], ['agent, later', 70])
    })
  }
}
test('...and one a teammate deletes after such a save is theirs: this page says nothing of it, and they may bring it back', async () => {
  await fresh()
  const { held, sent } = served()
  const page = await open({ slate: start() })
  page.mine('onNodesMove', { nodes: [{ id: 'b' }] }, (d) => { of(d, 'b').options.xPos = 77 })
  await page.save()
  await pass(200)
  await page.room(...THEIRS['a deleted note'], Date.now())
  await page.away()
  await page.close()
  await net(true)
  await send(page.key, held)
  assert.deepEqual([Object.keys(texts(held)), sent.length], [['a', 'b', 'c'], 1])
})
test("kept with a teammate's words, opened again offline: an agent's change drawn after that counts, and so does a later one", async () => {
  await fresh()
  const { held } = served()
  const first = await open({ key: 'counts', slate: start() })
  await first.room(...THEIRS.words)
  THEIRS.words[2](held)
  await first.away()
  first.mine('onNodeTextChanged', { id: 'a', text: 'mine' }, (d) => { of(d, 'a').options.text = 'mine' })
  await pass(2300)
  await first.close()
  const kept = await openKept('counts')
  const page = await open({ key: 'counts', offline: true, slate: kept.slateBase, from: kept.base })
  unsavedDrawn('counts', page.slate, kept.slateBase, kept.takes)
  await pass(2300)
  of(held, 'b').options.text = 'two'
  await net(true)
  await pass(200)
  page.mine(null, null, (d) => { of(d, 'b').options.text = 'two' })
  foldIntoBase(page.slate.saveBase, [of(page.drawing, 'b')])
  of(held, 'b').options.text = 'agent, later'
  page.slate.collab.synced = true
  page.slate.v2 = whole(page)
  await pass(12000)
  await page.close()
  assert.deepEqual(texts(held), { a: 'mine', b: 'agent, later', c: 'three' })
})
test("a value typed before a teammate's change of the same note goes; their change of it after that is theirs", async () => {
  for (const [type, change, wanted] of [['onNodesMove', (d) => { of(d, 'b').options.xPos = 400 }, 'typed first'], ['onNodeTextChanged', (d) => { of(d, 'b').options.text = 'Ben, later' }, 'two']]) {
    await fresh()
    const { held } = served()
    const page = await open({ slate: start() })
    page.mine('onNodeTextChanged', { id: 'b', text: 'typed first' }, (d) => { of(d, 'b').options.text = 'typed first' })
    await page.room(type, { id: 'b' }, change)
    await savedAndTakenBack(held, change)
    await page.away()
    await page.close()
    await net(true)
    await send(page.key, held)
    assert.deepEqual([of(held, 'b').options.text, of(held, 'b').options.xPos], [wanted, 10])
  }
})
test("with a connection too: what this person puts back, or takes away, after a teammate's change not saved here is saved", async () => {
  await fresh()
  const { held, sent } = served()
  const page = await open({ slate: start() })
  // (the teammate's own page saved both)
  for (const [type, data, change] of [THEIRS.words, THEIRS['a new note']]) { await page.room(type, data, change); change(held) }
  page.mine('onNodeTextChanged', { id: 'b', text: 'two' }, (d) => { of(d, 'b').options.text = 'two' })
  page.mine('onNodeDeleted', { id: 'n' }, (d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'n') })
  await page.save()
  assert.deepEqual([sent.length, held.nodes], [1, start().nodes])
  await page.close()
})
test("with a connection, a teammate's change still goes along with the page's save, as it did", async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.room(...THEIRS.words)
  await page.save()
  assert.equal(of(held, 'b').options.text, 'Ben')
  await page.close()
})
test("a teammate's change drawn while a save was on its way is still theirs; one the save held is saved", async () => {
  await fresh()
  const { held, sent } = served()
  const page = await open({ slate: start() })
  await page.room('onNodeTextChanged', { id: 'a', text: 'Ben 1' }, (d) => { of(d, 'a').options.text = 'Ben 1' })
  page.mine('onNodeTextChanged', { id: 'c', text: 'mine' }, (d) => { of(d, 'c').options.text = 'mine' })
  await pass(100)
  const { promise, resolve } = Promise.withResolvers()
  const answer = server
  server = async (...args) => { const said = await answer(...args); await promise; return said }
  const saving = page.save()
  await pass(100)
  await page.room('onNodeTextChanged', { id: 'b', text: 'Ben 2' }, (d) => { of(d, 'b').options.text = 'Ben 2' })
  resolve()
  await saving
  server = answer
  await page.away()
  await page.close()
  await net(true)
  await send(page.key, held)
  assert.equal(sent.length, 1)
  assert.deepEqual(texts(held), { a: 'Ben 1', b: 'two', c: 'mine' })
})
test("words of this person's on their way as a teammate rewords the note: the teammate's, the later ones, are what stays", async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
  const { promise, resolve } = Promise.withResolvers()
  const answer = server
  server = async (...args) => { await promise; return answer(...args) }
  await pass(100)
  const saving = page.save()
  await pass(100)
  of(held, 'b').options.text = 'Ben, later'
  await page.room('onNodeTextChanged', { id: 'b', text: 'Ben, later' }, (d) => { of(d, 'b').options.text = 'Ben, later' })
  resolve()
  await saving
  server = answer
  await page.away()
  await page.close()
  await net(true)
  await send(page.key, held)
  assert.equal(of(held, 'b').options.text, 'Ben, later')
})
test("a save that waited goes over a teammate's later change, and the room puts theirs back on the page: it goes back to the server too", async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  page.mine('onNodesMove', { nodes: [{ id: 'b' }] }, (d) => { of(d, 'b').options.xPos = 77 })
  const { promise, resolve } = Promise.withResolvers()
  const answer = server
  server = async (...args) => { await promise; return answer(...args) }
  const saving = page.save()
  await pass(1000)
  const [type, data, change] = THEIRS.place
  change(held)
  const made = Date.now()
  await pass(1000)
  resolve()
  await saving
  server = answer
  assert.equal(of(held, 'b').options.xPos, 77)
  await page.room(type, data, change, made)
  await page.away()
  await page.close()
  await net(true)
  await send(page.key, held)
  assert.equal(of(held, 'b').options.xPos, 400)
})
for (const wrote of [false, true]) {
  test(`the right to edit ends with a teammate's changes on the page: ${wrote ? "only this person's words are kept and offered" : 'nothing is kept or offered as unsaved'}`, async () => {
    await fresh()
    served()
    const page = await open({ slate: start() })
    await page.room(...THEIRS.look)
    if (wrote) page.mine('onNodeTextChanged', { id: 'a', text: 'mine' }, (d) => { of(d, 'a').options.text = 'mine' })
    seatSays(page.key, 'read')
    await pass(20000)
    const kept = (await deviceSlates.waits(page.key, 'ana')).map((entry) => ownOf(entry)).map((entry) => savePatch(entry.saveBase, entry.slate).changed.map(({ id, paths }) => [id, paths]))
    assert.deepEqual([page.told.map(([what, offered]) => [what, offered.length]), kept], wrote ? [[['ended', 1]], [[['a', ['options.text']]]]] : [[['ended', 0]], []])
    await page.close()
  })
}
test('a slate opened from the device and not changed sends nothing, whatever the page fills in as it draws', async () => {
  await fresh()
  const { held, sent } = served()
  await (await open({ key: 'filled', slate: start() })).close()
  await net(false)
  const kept = await openKept('filled')
  const drawn = structuredClone(kept.slateBase)
  drawn.nodes.forEach((one) => { one.options.opacity = 1 }) // eslint-disable-line no-param-reassign
  const page = await open({ key: 'filled', offline: true, slate: drawn, from: kept.base })
  await pass(2300)
  held.nodes = held.nodes.filter((one) => one.options.id !== 'b') // (someone deleted it meanwhile)
  await net(true)
  await pass(4000)
  await page.close()
  await send('filled', held)
  assert.deepEqual([sent, Object.keys(texts(held))], [[], ['a', 'c']])
})

// The engine's step that draws a whole slate again.
const whole = (page) => ({ ownStep: async (run) => run(), nodes: page.slate.nodes, invoker: { onSlateReplaced: async ({ data }) => { Object.assign(page.drawing, JSON.parse(data.snapshot)); page.slate.nodes.allNodes = page.drawing.nodes } }, broadcast() {}, collab: page.slate.collab })

// An agent's change is written into the page's save base as it is drawn, while the page holds what it had before.
const AGENT = {
  'a new note': [(d) => { d.nodes.push(note('x', 'agent')) }, []],
  words: [(d) => { of(d, 'c').options.text = 'agent' }, []],
  'a move': [(d) => { of(d, 'c').options.xPos = 900 }, []],
  'a deleted note': [(d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'c') }, ['c']],
}
test("opened offline and changed, then a teammate's words come with the room: they stay", async () => {
  await fresh()
  const { held } = served()
  await (await open({ key: 'joins', slate: start() })).close()
  await net(false)
  const kept = await openKept('joins')
  const page = await open({ key: 'joins', offline: true, slate: kept.slateBase, from: kept.base })
  unsavedDrawn('joins', page.slate, kept.slateBase, kept.takes)
  page.mine('onNodeTextChanged', { id: 'a', text: 'mine' }, (d) => { of(d, 'a').options.text = 'mine' })
  await pass(2300)
  of(held, 'b').options.text = 'Ben'
  await net(true)
  page.slate.v2 = whole(page)
  await page.room(...THEIRS.words)
  page.slate.collab.synced = true
  await pass(6000)
  await page.close()
  assert.deepEqual([texts(held), texts(page.drawing)], [{ a: 'mine', b: 'Ben', c: 'three' }, { a: 'mine', b: 'Ben', c: 'three' }])
})
for (const [what, [change, removed]] of Object.entries(AGENT)) {
  for (const wrote of [false, true]) {
    test(`opened offline${wrote ? ' and written on' : ''}, an agent's change (${what}) drawn as the connection is back, before the room: it stays`, async () => {
      await fresh()
      const { held, sent } = served()
      const key = `agent ${what} ${wrote}`
      await (await open({ key, slate: start() })).close()
      await net(false)
      const kept = await openKept(key)
      const page = await open({ key, offline: true, slate: kept.slateBase, from: kept.base })
      unsavedDrawn(key, page.slate, kept.slateBase, kept.takes)
      page.mine(wrote ? 'onNodeTextChanged' : null, { id: 'a', text: 'mine' }, (d) => { if (wrote) of(d, 'a').options.text = 'mine'; else d.options.viewPort = { zoom: 2 } })
      await pass(2300)
      change(held)
      await net(true)
      await pass(200)
      const was = structuredClone(page.drawing)
      page.mine(null, null, change)
      foldIntoBase(page.slate.saveBase, page.drawing.nodes.filter((one) => JSON.stringify(one) !== JSON.stringify(of(was, one.options.id))), removed)
      page.slate.collab.synced = true
      page.slate.v2 = whole(page)
      await pass(12000)
      await page.close()
      const wanted = start()
      change(wanted)
      if (wrote) of(wanted, 'a').options.text = 'mine'
      assert.deepEqual(held.nodes, wanted.nodes, JSON.stringify(sent).slice(0, 600))
    })
  }
}
for (const [what, [type, data, change], theirs, later] of [
  ['words', THEIRS.words, (d) => { of(d, 'b').options.text = 'agent' }, (h) => { of(h, 'b').options.text = 'agent, later' }],
  ['a place', THEIRS.place, (d) => { of(d, 'b').options.xPos = 800 }, (h) => { of(h, 'b').options.xPos = 900 }],
  ['a new note, reworded', THEIRS['a new note'], (d) => { of(d, 'n').options.text = 'agent' }, (h) => { of(h, 'n').options.text = 'agent, later' }],
  ['words, back to what they were', THEIRS.words, (d) => { of(d, 'b').options.text = 'two' }, (h) => { of(h, 'b').options.text = 'agent, later' }],
  ['a place, back to where it was', THEIRS.place, (d) => { of(d, 'b').options.xPos = 10 }, (h) => { of(h, 'b').options.xPos = 900 }],
]) {
  test(`an agent changes what a teammate changed (${what}), and once more just as this person's save goes, nobody offline: the later one stays`, async () => {
    await fresh()
    const { held, sent } = served()
    const page = await open({ slate: start() })
    await page.room(type, data, change)
    change(held)
    const was = structuredClone(page.drawing)
    page.mine(null, null, theirs)
    theirs(held)
    foldIntoBase(page.slate.saveBase, page.drawing.nodes.filter((one) => JSON.stringify(one) !== JSON.stringify(of(was, one.options.id))))
    page.mine('onNodesMove', { nodes: [{ id: 'a' }] }, (d) => { of(d, 'a').options.xPos = 70 })
    later(held)
    const wanted = structuredClone(held.nodes)
    wanted[0].options.xPos = 70
    await page.save()
    await page.close()
    assert.deepEqual([held.nodes, sent.map(({ changed, added }) => [changed.map(({ id }) => id), added.length])], [wanted, [[['a'], 0]]])
  })
  test(`an agent changes what a teammate changed (${what}), and once more while this page is away: neither is this person's, and the later one stays`, async () => {
    await fresh()
    const { held, sent } = served()
    const page = await open({ slate: start() })
    await page.room(type, data, change)
    change(held)
    const was = structuredClone(page.drawing)
    page.mine(null, null, theirs)
    theirs(held)
    foldIntoBase(page.slate.saveBase, page.drawing.nodes.filter((one) => JSON.stringify(one) !== JSON.stringify(of(was, one.options.id))))
    await page.away()
    page.mine('onNodeTextChanged', { id: 'a', text: 'mine' }, (d) => { of(d, 'a').options.text = 'mine' })
    await pass(2300)
    await page.close()
    later(held)
    const wanted = structuredClone(held.nodes)
    wanted[0].options.text = 'mine'
    await net(true)
    await send(page.key, held)
    assert.deepEqual([held.nodes, sent.flatMap(({ changed, added }) => [...changed, ...added.map((one) => ({ id: one.options.id }))]).map(({ id }) => id)], [wanted, ['a']])
  })
}
for (const [what, theirs] of [['another', 'blue'], ['the one it was', 'light']]) {
  for (const away of [false, true]) {
    test(`an agent sets a setting a teammate changed (${what}), and once more ${away ? 'while this page is away' : "just as this person's save goes"}: the later one stays`, async () => {
      await fresh()
      const { held, sent } = served()
      const page = await open({ slate: start() })
      await page.room(...THEIRS.settings)
      const before = structuredClone(page.drawing.options)
      page.mine(null, null, (d) => { d.options.theme = theirs })
      foldOptionsIntoBase(page.slate.saveBase, before, page.drawing.options, new Set(['theme']))
      if (away) await page.away()
      page.mine('onNodeTextChanged', { id: 'a', text: 'mine' }, (d) => { of(d, 'a').options.text = 'mine' })
      held.options.theme = 'later'
      if (away) await pass(2300); else await page.save()
      await page.close()
      await net(true)
      if (away) await send(page.key, held)
      assert.deepEqual([held.options.theme, of(held, 'a').options.text, sent.map(({ options }) => options.theme)], ['later', 'mine', [undefined]])
    })
  }
}
test("an agent's run drawn into the base a save has just made is noted there too", async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.save()
  await page.room(...THEIRS.words)
  page.slate.saveBase = saveBaseOf(start()) // (a save read before their words were drawn; nothing has asked the record since)
  page.mine(null, null, (d) => { of(d, 'b').options.text = 'two' })
  foldIntoBase(page.slate.saveBase, [of(page.drawing, 'b')])
  of(held, 'b').options.text = 'agent, later'
  page.mine('onNodesMove', { nodes: [{ id: 'a' }] }, (d) => { of(d, 'a').options.xPos = 70 })
  await page.save()
  await page.close()
  assert.equal(of(held, 'b').options.text, 'agent, later')
})
// What a teammate's change is worth beside an agent's: a page that has heard of it saves it only where the slate still holds
// what it was made on.
const mover = (page) => page.mine('onNodesMove', { nodes: [{ id: 'a' }] }, (d) => { of(d, 'a').options.yPos = 70 })
for (const note of ['b', 'a']) {
  test(`a teammate's words from before an agent's, heard only after them: a move of ${note === 'b' ? 'that note' : 'another note'} leaves the agent's stored`, async () => {
    await fresh()
    const { held, sent } = served()
    const page = await open({ slate: start() })
    const made = Date.now()
    await pass(1000)
    of(held, 'b').options.text = 'agent'
    page.mine(null, null, (d) => { of(d, 'b').options.text = 'agent' })
    foldIntoBase(page.slate.saveBase, [of(page.drawing, 'b')])
    await pass(1000)
    if (note === 'a') await page.save() // (the page's base is another one since)
    await page.room(...THEIRS.words, made)
    page.mine('onNodesMove', { nodes: [{ id: note }] }, (d) => { of(d, note).options.xPos = 55 })
    await page.save()
    await page.close()
    assert.deepEqual([of(held, 'b').options.text, of(held, note).options.xPos, sent.at(-1).changed.map(({ paths }) => paths)], ['agent', 55, [['options.xPos']]])
  })
}
const RACES = {
  words: [THEIRS.words, (d) => { of(d, 'b').options.text = 'agent' }],
  'a place, of which the agent changed one half': [['onNodesMove', { nodes: [{ id: 'b' }] }, (d) => { Object.assign(of(d, 'b').options, { xPos: 400, yPos: 300 }) }], (d) => { of(d, 'b').options.xPos = 800 }],
  'a look': [THEIRS.look, (d) => { of(d, 'b').options.shape = 'star' }],
  'a new note': [THEIRS['a new note'], (d) => { of(d, 'n').options.text = 'agent' }],
  'a new note, taken away': [THEIRS['a new note'], (d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'n') }],
  'a note, deleted': [THEIRS.words, (d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'b') }],
  'a color, taken off': [['onNodesColorChanged', { nodeIds: ['b'], prop: 'backgroundColor', val: '#f00' }, (d) => { of(d, 'b').options.backgroundColor = '#f00' }], (d) => { delete of(d, 'b').options.backgroundColor }],
  'a setting, taken off': [['onSlateThemeChanged', { theme: null }, (d) => { delete d.options.theme }], (d) => { d.options.theme = 'agent' }],
  'a long drawing': [['onNodeShapeChanged', { id: 'b' }, (d) => { of(d, 'b').options.svgString = `M${'1 2 '.repeat(500)}` }], (d) => { of(d, 'b').options.svgString = `M${'1 3 '.repeat(500)}` }],
  'a setting': [THEIRS.settings, (d) => { d.options.theme = 'agent' }],
}
for (const [what, [[type, data, change], agent]] of Object.entries(RACES)) {
  test(`a teammate's change (${what}) that is stored, changed by an agent before this page hears of it: this person's save leaves the agent's`, async () => {
    await fresh()
    const { held } = served()
    const page = await open({ slate: start() })
    await page.room(type, data, change)
    await saves(held, change)
    await saves(held, agent)
    const wanted = structuredClone(held)
    of(wanted, 'a').options.yPos = 70
    mover(page)
    await page.save()
    // ...and the page knows what is stored now: its next save, and what it keeps while away, leave that too
    const { notes, options } = page.slate.saveBase
    assert.deepEqual([[...notes].sort(), options], [[...saveBaseOf(held).notes].sort(), saveBaseOf(held).options])
    of(wanted, 'c').options.text = 'more'
    page.mine('onNodeTextChanged', { id: 'c', text: 'more' }, (d) => { of(d, 'c').options.text = 'more' })
    await page.save()
    await page.away()
    of(wanted, 'c').options.yPos = 33
    page.mine('onNodesMove', { nodes: [{ id: 'c' }] }, (d) => { of(d, 'c').options.yPos = 33 })
    await pass(2300)
    await page.close()
    await net(true)
    await send(page.key, held)
    assert.deepEqual([held.nodes, held.options], [wanted.nodes, wanted.options])
  })
  test(`...and one (${what}) that its own page never saved is saved with this person's`, async () => {
    await fresh()
    const { held } = served()
    const page = await open({ slate: start() })
    await page.room(type, data, change)
    mover(page)
    await page.save()
    await page.close()
    const wanted = start()
    change(wanted)
    of(wanted, 'a').options.yPos = 70
    if (!wanted.options.theme) wanted.options.theme = null // (a setting taken off is stored as none)
    assert.deepEqual([held.nodes, held.options], [wanted.nodes, wanted.options])
  })
}
for (const [what, [type, data, change]] of Object.entries(THEIRS).filter(([one]) => ['words', 'place', 'look', 'a new note', 'settings'].includes(one))) {
  for (const closes of [true, false]) {
    test(`a teammate's change (${what}) their own page never saved, heard before this page was away: it goes along with what this person did (${closes ? 'closed, and opened again' : 'the page stayed open'})`, async () => {
      await fresh()
      const { held } = served()
      const page = await open({ slate: start() })
      await page.room(type, data, change)
      await page.away()
      page.mine('onNodeTextChanged', { id: 'a', text: 'mine' }, (d) => { of(d, 'a').options.text = 'mine' })
      await pass(2300)
      if (closes) { await page.close(); await net(true); await send(page.key, held) } else { await net(true); page.slate.collab.synced = true; page.slate.v2 = whole(page); await pass(6000); await page.close() }
      const wanted = start()
      change(wanted)
      of(wanted, 'a').options.text = 'mine'
      assert.deepEqual([held.nodes, held.options.theme], [wanted.nodes, wanted.options.theme])
    })
  }
}
for (const [what, clock, stays] of [['older', 0, true], ['later, their clock two minutes slow (a limit: taken for older, their own page saves it)', -120000, true], ['later', 1500, false]]) {
  test(`a teammate deletes a note an agent has reworded, ${what}: ${stays ? 'the agent\'s note stays' : 'it goes'}`, async () => {
    await fresh()
    const { held } = served()
    const page = await open({ slate: start() })
    const made = Date.now() + clock
    await pass(1000)
    of(held, 'b').options.text = 'agent'
    page.mine(null, null, (d) => { of(d, 'b').options.text = 'agent' })
    foldIntoBase(page.slate.saveBase, [of(page.drawing, 'b')])
    await pass(1000)
    await page.room(...THEIRS['a deleted note'], made)
    mover(page)
    await page.save()
    await page.close()
    assert.equal(of(held, 'b')?.options.text, stays ? 'agent' : undefined)
  })
}
// The right to edit goes and comes back: the slate is read again, a moment before a teammate's save has stored what the page heard.
const { slateAgain } = await import('../web/app/imports/api/common/role-change.mjs')
const { heardSince, followEdits, leftToThem, onlyWhere, passedOn, passedOver } = await import('../web/app/imports/api/common/own-words.mjs')
const look = (d) => ({ notes: new Map(d.nodes.map((one) => [one.options.id, propertiesOf(one)])), order: d.nodes.map((one) => one.options.id), options: propertiesOf(d.options) })
const readBack = (stored, ...changes) => {
  const edits = followEdits()
  const page = start()
  const base = saveBaseOf(start())
  for (const change of changes) { const before = structuredClone(look(page)); change(page); edits.drewTheirs({ base, at: 1, answered: 1, before, after: look(page) }) }
  const heard = heardSince({ slate: page, saveBase: base, edits: edits.stateFor(base, 1, 1) }, stored)
  const next = slateAgain({ server: stored, page, saveBase: heard.saveBase, edited: true })
  const after = next.base(saveBaseOf(next.slate))
  edits.drewAgain(after, 1, 1, heard.kept)
  const entry = { slate: next.slate, saveBase: after, edits: edits.stateFor(after, 1, 1) }
  const goes = savePatch(leftToThem(entry, { all: false }).saveBase, next.slate)
  return { page, drawn: next.slate, away: savePatch(leftToThem(entry).saveBase, next.slate), goes, where: onlyWhere(goes, entry.edits) }
}
for (const [what, [, , change]] of Object.entries(THEIRS)) {
  test(`the slate read again before a teammate's change (${what}) is stored: the page keeps it, and it stays theirs`, () => {
    const { page, drawn, away } = readBack(start(), change)
    assert.deepEqual([drawn.nodes, drawn.options], [page.nodes, page.options])
    assert.deepEqual([away.changed, away.added, away.removed, away.order, away.options], [[], [], [], null, {}])
  })
  test(`...and before its undo is (${what}): the page doesn't show it again`, () => {
    const stored = start()
    change(stored)
    // (an undo brings a newer mark of the whole slate with it, never none)
    const { page, drawn } = readBack(stored, change, (d) => { const mark = d.options.collabBaseline; Object.assign(d, structuredClone(start())); if (mark) d.options.collabBaseline = { ...mark, t: mark.t + 1 } })
    // (a note the slate doesn't hold is drawn last, as every note a save adds)
    const byName = (nodes) => (what === 'order' ? nodes : nodes.toSorted((a, b) => a.options.id.localeCompare(b.options.id)))
    assert.deepEqual(page.nodes, start().nodes)
    assert.deepEqual([byName(drawn.nodes), drawn.options], [page.nodes, page.options])
  })
}
// The slate holds what it held before the teammate's change, and saves have named that since: changed and changed back, or not stored yet?
for (const [what, named, { saves, notes } = {}, theirs = false] of [
  ['changed and changed back by saves this page does not know', [2, 3]], ['by a note as a whole', [2, 3, '*']],
  ['one save: the change before it is one the page had not noted', [3], {}, true], ['nothing named it', [], {}, true],
  ['one of the two is an edit this page drew', [2, 3], { saves: [2] }, true], ['the last is this page\'s own', [2, 3, 4], { saves: [4] }, true],
  ['both are in the version this page drew', [2, 3], { notes: [['b', 3]] }, true], ['two after that version', [2, 3, 4, 5], { notes: [['b', 3]] }],
]) for (const goes of ['words', 'the note']) {
  test(`the slate read again, ${goes} as before a teammate's change (${what}): ${theirs ? 'the page keeps theirs' : 'as it is stored'}`, () => {
    const all = named.includes('*')
    const stored = { ...start(), recentTouches: named.filter(Number.isInteger).map((revision) => ({ revision, properties: [['b', all || goes === 'the note' ? '*' : 'options.text']], fields: [] })) }
    const edits = followEdits()
    const [page, base] = [start(), saveBaseOf(start())]
    const before = structuredClone(look(page))
    if (goes === 'words') of(page, 'b').options.text = 'Ana'; else page.nodes = page.nodes.filter((one) => one.options.id !== 'b')
    edits.drewTheirs({ base, at: 1, answered: 1, before, after: look(page) })
    const heard = heardSince({ slate: page, saveBase: base, edits: edits.stateFor(base, 1, 1) }, stored, { since: 1, saves: new Set(saves), drawnAt: new Map(notes) })
    const drawn = slateAgain({ server: stored, page, saveBase: heard.saveBase, edited: true }).slate
    assert.equal(of(drawn, 'b')?.options.text, theirs ? of(page, 'b')?.options.text : 'two')
  })
}
// ...of a setting, and of a save that changed very many notes, by the names the server itself gives them.
const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
const { memoryCollection } = await import('./exec-test-world.mjs')
// `made`: what her changes were, one after the other, of which this page heard the first `hears`, and the first `stores` are stored. 1, 2: hers, 0: as before.
const HEARD = {
  'stored, and changed back': { made: [1, 0], hears: 1, stores: 2 }, 'not stored yet': { made: [1], hears: 1, stores: 0, keeps: true },
  'changed back and changed again, that not stored yet': { made: [1, 0, 2], hears: 3, stores: 2, keeps: true }, 'the same, and changed back once more': { made: [1, 0, 2, 0], hears: 3, stores: 4 },
  // (the second is the version itself: it is drawn as stored, not heard as hers)
  'changed back by a version this page drew, and changed again': { made: [1, 0, 2], hears: 3, stores: 2, version: true, keeps: true }, 'in a version this page drew, then stored and changed back twice': { made: [1, 0, 2, 0], hears: 1, stores: 4, version: true },
}
for (const what of ['a setting', 'a setting of the look', 'a note among very many', 'a note deleted']) for (const [when, { made, hears, stores: count, keeps = false, version = false }] of Object.entries(HEARD)) {
  test(`the slate read again, ${what} as before a teammate's change (${when}): ${keeps ? 'the page keeps theirs' : 'as it is stored'}`, async () => {
    const [slates, events] = [memoryCollection(), memoryCollection()]
    const more = Array.from({ length: 300 }, (_, i) => note(`m${i}`, 'as it was'))
    const whole = () => { const doc = start(); Object.assign(doc.options, { name: 'Plan', containerStyle: { backgroundColor: '#ffffff' } }); if (what.endsWith('many')) doc.nodes.push(...structuredClone(more)); return doc }
    const as = (nth) => {
      const d = whole()
      if (!nth) return d
      if (what === 'a setting') d.options.name = `Ana ${nth}`
      else if (what === 'a setting of the look') d.options.containerStyle = { backgroundColor: `#12345${nth}` }
      else if (what === 'a note deleted') d.nodes = d.nodes.filter((one) => one.options.id !== 'b')
      else for (const one of d.nodes) one.options.text = `Ana ${nth}`
      return d
    }
    const at = (d) => ({ 'a setting': d.options.name, 'a setting of the look': JSON.stringify(d.options.containerStyle), 'a note among very many': of(d, 'b')?.options.text, 'a note deleted': Boolean(of(d, 'b')) })[what]
    await slates.insertOne({ _id: 's', shareId: 'share', userId: 'ana', revision: 1, recentTouches: [], ...whole() })
    const core = createSlateSaveCore({ slates, events })
    const stores = (doc) => core.save({ slateId: 's', actor: { kind: 'person', userId: 'ana' }, source: 'canvas', build: () => ({ set: { nodes: structuredClone(doc.nodes), 'options.name': doc.options.name, 'options.containerStyle': doc.options.containerStyle } }) })
    if (what !== 'a note among very many') await stores(whole())
    const [page, first] = [whole(), slates.docs.get('s').revision]
    const drawnAt = new Map()
    const edits = followEdits()
    const base = saveBaseOf(whole())
    for (const [i, nth] of made.slice(0, hears).entries()) { const before = structuredClone(look(page)); Object.assign(page, as(nth)); if (!(version && i === 1)) edits.drewTheirs({ base, at: 1, answered: 1, before, after: look(page) }) }
    for (const nth of made.slice(0, count)) await stores(as(nth))
    const stored = slates.docs.get('s')
    assert.equal(stored.recentTouches.filter(({ revision }) => revision > first).length, count)
    if (version) for (const one of ['b', 'options.name', 'options.containerStyle']) drawnAt.set(one, first + (hears === 1 ? 1 : 2))
    const heard = heardSince({ slate: page, saveBase: base, edits: edits.stateFor(base, 1, 1) }, stored, { since: first, drawnAt })
    const drawn = slateAgain({ server: stored, page, saveBase: heard.saveBase, edited: true }).slate
    assert.equal(at(drawn), at(keeps ? page : whole()))
  })
}
// The answer says how far the slate is, also where this save stored nothing: that revision may be a teammate's save, which this page does not know.
const { readUpTo } = await import('../web/app/imports/api/client/saveSlateLite.js')
for (const [what, own, knows, reads] of [['stored', undefined, [2], 2], ['nothing of it was stored', null, [], 1], ['sent twice, and taken as an earlier one', 1, [1], 1]]) {
  test(`what a page knows of its own saves (${what})`, async () => {
    await fresh()
    served()
    const page = await open({ slate: start(), revision: 1 })
    server = async () => ({ savedAt: Date.now(), revision: 2, ...(own !== undefined && { own }) })
    page.mine('onNodeTextChanged', { id: 'a', text: 'mine' }, (d) => { of(d, 'a').options.text = 'mine' })
    await page.save()
    const { saves: mine, since } = readUpTo(page.slate)
    assert.deepEqual([[...mine], since], [knows, reads])
    await page.close()
  })
}
// Ben deleted b, and took that back; Ana's page had it by then, and she deletes b: hers is stored first, his save brings b back, and he
// hears of hers while that is on its way. The slate has b, every page shows it deleted: his page says so, once.
for (const back of [true, false]) test(`a note a save ${back ? 'brought back' : 'only had'}, deleted by a teammate while it was on its way: ${back ? 'it goes once more' : 'their own page saves that'}`, () => {
  const edits = followEdits()
  const [page, first] = [start(), saveBaseOf(start())]
  edits.stateFor(first, 1, 1)
  const before = structuredClone(look(page))
  const sentAt = Date.now() - 100
  page.nodes = page.nodes.filter((one) => one.options.id !== 'b')
  edits.drewTheirs({ base: first, at: 1, answered: 1, before, after: look(page) })
  const next = Object.assign(saveBaseOf(start()), { back: back ? new Set(['b']) : null })
  const state = edits.stateFor(next, sentAt, Date.now())
  assert.equal(edits.wentOver(), back)
  if (back) assert.deepEqual(savePatch(leftToThem({ slate: page, saveBase: next, edits: state }, { all: false }).saveBase, page).removed, ['b'])
})
for (const [what, [[, , change], agent]] of Object.entries(RACES)) {
  test(`the slate read again after an agent changed what a teammate had (${what}): the agent's is drawn`, () => {
    const stored = start()
    change(stored)
    agent(stored)
    const { page, drawn, goes, where } = readBack(stored, change)
    // (what the slate does not hold may be not stored yet: it is drawn, and sent for the server to say, as "was this, became that")
    const away = what.endsWith(', taken away') || what === 'a color, taken off'
    assert.deepEqual([drawn.nodes, drawn.options.theme], away ? [page.nodes, page.options.theme] : [stored.nodes, stored.options.theme])
    if (away) assert.equal(where.length > 0, true)
    else assert.deepEqual([goes.changed, goes.added, goes.options], [[], [], {}])
  })
}
test("what the server holds at another try of the same save is what counts", () => {
  const patch = { ...savePatch(saveBaseOf(start()), { ...start(), nodes: [note('a', 'one'), note('b', 'Ben'), note('c', 'three')] }), where: [{ id: 'b', path: 'options.text', was: ['"two"'] }] }
  assert.equal(whereStands(patch, start()).stood.length, 0)
  const later = start()
  of(later, 'b').options.text = 'agent'
  assert.deepEqual([whereStands(patch, later).stood, whereStands(patch, later).without(patch).changed], [[{ id: 'b', path: 'options.text', value: '"agent"' }], []])
})
test('a teammate moves a note twice and only the first is stored: the second is saved with this person\'s', async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.room(...THEIRS.place)
  await saves(held, THEIRS.place[2])
  await page.room('onNodesMove', { nodes: [{ id: 'b' }] }, (d) => { of(d, 'b').options.xPos = 500 })
  mover(page)
  await page.save()
  await page.close()
  assert.equal(of(held, 'b').options.xPos, 500)
})
test("this person's words on a note a teammate has just added, and an agent has changed: only the words are theirs to say", async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.room(...THEIRS['a new note'])
  await saves(held, THEIRS['a new note'][2])
  await saves(held, (d) => { of(d, 'n').options.shape = 'star' })
  page.mine('onNodeTextChanged', { id: 'n', text: 'mine' }, (d) => { of(d, 'n').options.text = 'mine' })
  await page.save()
  await page.close()
  assert.deepEqual([of(held, 'n').options.text, of(held, 'n').options.shape], ['mine', 'star'])
})
test('what a save says of others is within limits, or the save is refused', () => {
  const patch = savePatch(saveBaseOf(start()), start())
  assert.equal(validSavePatch({ ...patch, where: [{ id: 'b', path: 'options.text', was: ['"two"'] }, { id: null, path: 'theme', was: ['null'] }] }), true)
  for (const where of ['b', [{ id: 'b', path: 'options.text' }], [{ id: 7, path: 'options.text', was: [] }], [{ id: 'b', path: 'options.text', was: [1] }], [{ id: 'b', path: 'x', was: Array(6).fill('1') }], [{ id: 'b', path: 'options.a.b', was: [] }], [{ id: null, path: '*', was: [] }], [{ id: 'b', path: 'options.text', was: ['1'.repeat(101)] }]]) assert.equal(validSavePatch({ ...patch, where }), false)
})
test("a teammate's deletion reads the note and those with a line to it, not the whole slate", async () => {
  await fresh()
  served(linked())
  const page = await open({ slate: linked() })
  const read = []
  const { exportJSON } = page.slate
  page.slate.exportJSON = (only) => { read.push(only?.map((one) => one.options.id)); return exportJSON(only) }
  await page.room(...THEIRS['a deleted note'])
  assert.deepEqual(read, [['a', 'b'], ['a']])
  assert.deepEqual([...editsOf(page.key).state.drawn].map(([id, paths]) => [id, [...paths.keys()]]), [['a', ['relationships']], ['b', ['\u0000gone']]])
  await page.close()
})
test('the first load of the app is without own-words.mjs: offline-slates.mjs is in it, and asks for that file only when something waits', async () => {
  const { readFileSync } = await import('node:fs')
  assert.doesNotMatch(readFileSync(new URL('common/offline-slates.mjs', API), 'utf8'), /^import [^\n]*own-words/m)
})
test('what is kept is one moment of the page: the save base may be written in while the device is asked', async () => {
  const slate = start()
  const saveBase = saveBaseOf(slate)
  const device = offlineSlates({ backend: memoryBackend() })
  const keeping = device.keepPending({ key: 'k', userId: 'ana', access: 'edit', slate: { ...slate, nodes: [note('a', 'mine'), ...slate.nodes.slice(1)] }, saveBase })
  foldIntoBase(saveBase, [note('x', 'agent')])
  await keeping
  const { slate: held, saveBase: base } = await device.pending('k', 'ana')
  assert.deepEqual(savePatch(base, held).removed, [])
})

// What an older page kept: no record of what others left on the page.
const older = async (change, { edits = null, held = start() } = {}) => {
  await fresh()
  const { sent, held: there } = served(held)
  const slate = start()
  change(slate)
  await deviceSlates.keepPending({ key: 'old', userId: 'ana', access: 'edit', slate, saveBase: saveBaseOf(start()), edits })
  const answer = await send('old', there)
  return { sent, held: there, answer, again: () => send('old', there) }
}
const oldEdits = (own = [], others = []) => ({ own: new Map(own), others: new Set(others), reworded: new Set(others), labels: new Set(), theirLabels: new Set(), all: false, settings: false })
test('an older page kept it, and nothing was changed on the server since: all of it is sent', async () => {
  const { held, answer } = await older((d) => { of(d, 'a').options.text = 'mine'; of(d, 'b').options.xPos = 500; d.nodes.push(note('m', 'new')); d.options.name = 'Mine' })
  assert.deepEqual([texts(held), of(held, 'b').options.xPos, held.options.name, answer.refused], [{ a: 'mine', b: 'two', c: 'three', m: 'new' }, 500, 'Mine', undefined])
})
test('an older page kept it, and the same words were changed on the server since: those stay, the rest is sent, and the person is offered theirs', async () => {
  const there = start()
  of(there, 'a').options.text = 'newer'
  const { held, answer, again } = await older((d) => { of(d, 'a').options.text = 'mine'; of(d, 'b').options.text = 'mine too' }, { held: there })
  assert.deepEqual(texts(held), { a: 'newer', b: 'mine too', c: 'three' })
  assert.equal(answer.refused, 'part')
  assert.deepEqual(answer.entries.map((entry) => texts(entry.slate)), [{ a: 'mine' }])
  // (until its person has it, it is said again, and never sent)
  const later = await again()
  assert.deepEqual([later.refused, later.entries.map((entry) => texts(entry.slate)), held.nodes[0].options.text], ['part', [{ a: 'mine' }], 'newer'])
})
test("an older page kept a teammate's words and left out an agent's note: neither is taken for its person's", async () => {
  const there = start()
  there.nodes.push(note('x', 'agent'))
  await fresh()
  const { sent, held } = served(there)
  const slate = start()
  of(slate, 'b').options.text = 'Ben, since undone'
  // (the base had the agent's note already, the slate beside it did not)
  await deviceSlates.keepPending({ key: 'old', userId: 'ana', access: 'edit', slate, saveBase: saveBaseOf(there), edits: oldEdits([], ['b']) })
  const answer = await send('old', held)
  assert.deepEqual([sent, texts(held), answer.refused], [[], { a: 'one', b: 'two', c: 'three', x: 'agent' }, undefined])
})
test('an older page kept that its person deleted a note: it goes, unless someone changed it since', async () => {
  const without = (d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'b') }
  assert.deepEqual(Object.keys(texts((await older(without, { edits: oldEdits([['b', null]]) })).held)), ['a', 'c'])
  const there = start()
  of(there, 'b').options.text = 'newer'
  const { held, answer } = await older(without, { edits: oldEdits([['b', null]]), held: there })
  assert.deepEqual([texts(held).b, answer.refused], ['newer', 'part'])
})
test('drawn on the page while it cannot be sent yet, it is the same: only what is its own counts as a change', async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.room(...THEIRS.words)
  await page.away()
  page.mine('onNodeTextChanged', { id: 'a', text: 'mine' }, (d) => { of(d, 'a').options.text = 'mine' })
  await pass(2300)
  await page.close()
  await net(true)
  const { waiting } = await (async () => { const answers = server; server = async (_m, args) => { if (args.slate) throw new Error('busy'); return answers(_m, args) }; try { return await send(page.key, held) } finally { server = answers } })()
  const drawn = drawWaiting(page.key, held, waiting)
  assert.deepEqual(texts(drawn.slateBase), { a: 'mine', b: 'two', c: 'three' })
  assert.deepEqual(savePatch(drawn.base(saveBaseOf(drawn.slateBase)), drawn.slateBase).changed.map((one) => [one.id, one.paths]), [['a', ['options.text']]])
})

// A save on its way (a slow line, or a line that is gone): the save after it knows only what it says, not whether it arrived.
const onItsWay = () => {
  const { promise, resolve, reject } = Promise.withResolvers()
  const answer = server
  let first = true
  server = async (...args) => { if (!first) return answer(...args); first = false; await promise; return answer(...args) }
  return { arrives: resolve, isLost: () => reject(new Error('gone')) }
}
for (const [what, [type, data, change]] of Object.entries(MINE)) {
  for (const arrives of [true, false]) {
    test(`changed (${what}) and undone while the save of it is on its way, which ${arrives ? 'arrives' : 'is lost'}: the undo is what is stored`, async () => {
      await fresh()
      const { held } = served()
      const page = await open({ slate: start() })
      page.mine(type, data, change)
      const way = onItsWay()
      const saving = page.save().catch(() => {})
      await pass(100)
      page.mine('onSlateReplaced', { snapshot: '{}' }, (d) => { Object.assign(d.options, start().options); d.nodes = structuredClone(start().nodes) })
      if (arrives) way.arrives(); else way.isLost()
      const again = page.save()
      await Promise.all([saving, again])
      await page.close()
      const byName = (nodes) => (what === 'order' ? nodes : nodes.toSorted((a, b) => a.options.id.localeCompare(b.options.id)))
      assert.deepEqual([byName(held.nodes), held.options], [start().nodes, start().options])
    })
  }
}
// ...and what a teammate stored between that save and the undo is newer than both: the undo leaves it, however many saves were on their way.
const BOTH = {
  words: ['b', 'text', 'mine', 'Ben', 'mine again'], place: ['b', 'xPos', 700, 400, 900], look: ['b', 'shape', 'triangle', 'ellipse', 'star'],
  'a color, new': ['c', 'fontColor', '#111111', '#222222', '#333333'], 'a color, taken off': ['b', 'backgroundColor', undefined, '#222222', '#333333'],
  settings: [null, 'theme', 'dark', 'sepia', 'blue'],
}
for (const [what, [id, key, mine, theirs, more]] of Object.entries(BOTH)) for (const twice of [false, true]) for (const both of [true, false]) {
  test(`changed ${twice ? 'twice ' : ''}(${what}) and undone, ${both ? 'a teammate changes the same before the undo is stored: theirs stays' : 'all on their way at once, nobody else there: the undo is stored'}`, async () => {
    await fresh()
    const begin = start()
    of(begin, 'b').options.backgroundColor = '#ff0000'
    const { held, sent } = served(begin)
    const page = await open({ slate: begin })
    const put = (d, value) => { const to = id ? of(d, id).options : d.options; if (value === undefined) delete to[key]; else to[key] = value }
    const has = (d) => (id ? of(d, id).options : d.options)[key]
    const was = has(begin)
    assert.notEqual(was, mine)
    // (the saves are on their way together, and arrive one after the other)
    const answer = server
    const arrive = []
    server = async (...args) => { await new Promise((resolve) => { arrive.push(resolve) }); return answer(...args) }
    const all = []
    for (const value of [mine, ...(twice ? [more] : []), was]) {
      page.mine('onSlateReplaced', { snapshot: '{}' }, (d) => put(d, value))
      all.push(page.save())
      await pass(100)
    }
    assert.equal(arrive.length, all.length)
    for (const [i, saving] of all.entries()) {
      if (both && i === all.length - 1) await saves(held, (d) => put(d, theirs))
      arrive[i]()
      await saving
    }
    server = answer
    assert.ok(sent.length > 1)
    assert.equal(has(held), both ? theirs : was)
    // (and nothing this page sends later goes over it, whether or not it has heard of theirs)
    mover(page)
    await page.save()
    await page.close()
    assert.equal(has(held), both ? theirs : was)
  })
}
for (const agent of [false, true]) {
  test(`a teammate rewords a note this person has just added, and theirs is stored first: ${agent ? 'an agent\'s words after both stay' : 'theirs stays, though nobody changes it again'}`, async () => {
    await fresh()
    const { held, sent } = served()
    const page = await open({ slate: start() })
    page.mine(...THEIRS['a new note'])
    const way = onItsWay()
    const saving = page.save()
    await pass(100)
    await page.room('onNodeTextChanged', { id: 'n', text: 'Cy' }, (d) => { of(d, 'n').options.text = 'Cy' })
    await saves(held, (d) => { d.nodes.push(note('n', 'Cy')) })
    way.arrives()
    await saving
    assert.equal(of(held, 'n').options.text, "Ben's")
    if (agent) await saves(held, (d) => { of(d, 'n').options.text = 'agent' })
    rememberSaved(page.key, page.slate)
    await pass(1000)
    assert.equal(of(held, 'n').options.text, agent ? 'agent' : 'Cy')
    rememberSaved(page.key, page.slate)
    await pass(3000)
    assert.equal(sent.length, 2, 'said again once')
    await page.close()
  })
}
// (the room has one place for a note's words: what it draws here is what every page shows, whoever wrote first)
test("a teammate's words from before this person's, drawn by the room after them: they are stored as every page shows them, and this person's are offered to them", async () => {
  await fresh()
  const { held, sent } = served()
  const page = await open({ slate: start() })
  const made = Date.now()
  await saves(held, THEIRS.words[2])
  await pass(400)
  page.mine('onNodeTextChanged', { id: 'b', text: 'mine, later' }, (d) => { of(d, 'b').options.text = 'mine, later' })
  const way = onItsWay()
  const saving = page.save()
  await pass(100)
  await page.room(...THEIRS.words, made)
  way.arrives()
  await saving
  rememberSaved(page.key, page.slate)
  await pass(1000)
  assert.equal(sent.length, 2)
  mover(page)
  await page.save()
  await page.close()
  assert.deepEqual(texts(held), { a: 'one', b: 'Ben', c: 'three' })
  assert.deepEqual(page.told, [['replaced', [{ b: 'mine, later' }]]])
})

// A page that is out of date: its room still shows a note, or a line, that is gone from the slate. Its person goes on working.
const gone = async (held) => { await saves(held, (d) => d.nodes.push(note('n', "Ben's"))); await saves(held, (d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'n') }) }
for (const [what, own] of Object.entries({ words: (d) => { of(d, 'n').options.text = 'mine' }, 'a move': (d) => { of(d, 'n').options.xPos = 555 } })) {
  test(`${what} on a note a teammate added and an agent deleted, still shown here: it stays deleted, and the person is told, once`, async () => {
    await fresh()
    const { held } = served()
    await gone(held)
    const page = await open({ slate: start() })
    await page.room('onNodeAdded', { nodeOptions: { id: 'n' } }, (d) => { d.nodes.push(note('n', "Ben's")) })
    page.mine('onNodeTextChanged', { id: 'n', text: 'mine' }, own)
    await page.save()
    mover(page)
    await page.save()
    // (not at once: the note may be back with them by itself, offlineCanvas.js BACK_MS)
    await pass(2100)
    await page.close()
    assert.deepEqual(texts(held), { a: 'one', b: 'two', c: 'three' })
    assert.deepEqual(page.told, [['refused', what === 'words' ? [{ n: 'mine' }] : []]])
  })
}
test('the same with the slate never deleted from: words on a note whose own save never came are saved with it', async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.room('onNodeAdded', { nodeOptions: { id: 'n' } }, (d) => { d.nodes.push(note('n', "Ben's")) })
  page.mine('onNodeTextChanged', { id: 'n', text: 'mine' }, (d) => { of(d, 'n').options.text = 'mine' })
  await page.save()
  await page.close()
  assert.equal(of(held, 'n').options.text, 'mine')
  assert.deepEqual(page.told, [])
})
test('words on such a note, kept without a connection: it stays deleted as they are sent, and they are kept and told', async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.room('onNodeAdded', { nodeOptions: { id: 'n' } }, (d) => { d.nodes.push(note('n', "Ben's")) })
  await page.away()
  page.mine('onNodeTextChanged', { id: 'n', text: 'mine' }, (d) => { of(d, 'n').options.text = 'mine' })
  mover(page)
  await pass(2300)
  await page.close()
  await gone(held)
  await net(true)
  const sent = await send(page.key, held)
  assert.deepEqual(Object.keys(texts(held)), ['a', 'b', 'c'])
  assert.equal(sent.refused, 'part')
  assert.deepEqual(sent.entries.map((entry) => texts(entry.slate)), [{ n: 'mine' }])
})
test('a line drawn from a note whose other line is gone from the slate: only the new one is stored, and one a teammate drew stays', async () => {
  await fresh()
  const line = (id, childId) => ({ id, parentId: 'a', childId })
  const begin = start()
  of(begin, 'a').relationships.associations = [line('old', 'b'), line('kept', 'c')]
  const { held, sent } = served(begin)
  await saves(held, (d) => { of(d, 'a').relationships.associations = [{ ...line('kept', 'c'), color: 'red' }, line('hers', 'c')] })
  const page = await open({ slate: begin })
  page.mine('onLineAdded', { id: 'a' }, (d) => { of(d, 'a').relationships.associations.push(line('new', 'b')) })
  await page.save()
  assert.deepEqual(sent[0].lines, [{ id: 'a', put: ['new'], gone: [] }])
  assert.deepEqual(of(held, 'a').relationships.associations, [{ ...line('kept', 'c'), color: 'red' }, line('hers', 'c'), line('new', 'b')])
  page.mine('onLineDeleted', { id: 'a' }, (d) => { of(d, 'a').relationships.associations = of(d, 'a').relationships.associations.filter((one) => one.id !== 'kept') })
  await page.save()
  await page.close()
  assert.deepEqual(of(held, 'a').relationships.associations.map((one) => one.id), ['hers', 'new'])
})
test("a note taken away before this person wrote in it, or before that is saved: their words are offered", async () => {
  for (const later of [false, true]) {
    await fresh()
    served()
    const page = await open({ slate: start() })
    const made = Date.now()
    await pass(100)
    page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
    await pass(100)
    await page.room(...THEIRS['a deleted note'], later ? Date.now() : made)
    // (they are held for them at once, and asked about once the note is not back by itself: offlineCanvas.js BACK_MS)
    assert.deepEqual(page.told, [])
    await pass(2100)
    await page.close()
    assert.deepEqual(page.told, [['replaced', [{ b: 'mine' }]]], 'nobody could have read them')
  }
})
// An undo or a redo while the saves before it are on their way: what the teammate stored meanwhile was seen here or not.
for (const redo of [false, true]) for (const saw of [false, true]) {
  test(`${redo ? 'a redo' : 'an undo'} on its way, a teammate rewords the note ${saw ? 'and this person sees it before: theirs goes in' : 'unseen: the teammate\'s stays'}`, async () => {
    await fresh()
    const { held } = served()
    const page = await open({ slate: start() })
    const answer = server
    const arrive = []
    server = async (...args) => { await new Promise((resolve) => { arrive.push(resolve) }); return answer(...args) }
    const all = []
    const put = async (text) => { page.mine('onNodeTextChanged', { id: 'b', text }, (d) => { of(d, 'b').options.text = text }); all.push(page.save()); await pass(100) }
    await put('mine')
    if (redo) await put('two')
    if (saw) { await page.room(...THEIRS.words); await pass(100) }
    await put(redo ? 'mine' : 'two')
    for (const [i, saving] of all.entries()) {
      if (i === all.length - 1) await saves(held, THEIRS.words[2])
      arrive[i]()
      await saving
    }
    server = answer
    await page.close()
    assert.equal(of(held, 'b').options.text, saw ? (redo ? 'mine' : 'two') : 'Ben')
    // (what they had written was drawn over before the server had it: theirs to take back. A redo's words the slate had all along)
    assert.deepEqual(page.told, redo === saw ? [] : [[saw ? 'replaced' : 'refused', [{ b: 'mine' }]]])
  })
}
test('an answer that is cut short: the page reads the slate for the rest, and never takes its own for stored', async () => {
  for (const answers of [true, false]) {
    await fresh()
    const { held, sent } = served()
    const long = 'x'.repeat(STOOD_MOST)
    const page = await open({ slate: start(), look: async () => (answers ? { slateBase: structuredClone(held), accessLevel: EDIT } : undefined) })
    await page.room(...THEIRS.words)
    await saves(held, (d) => { of(d, 'b').options.text = long })
    // (heard before the page was away, so it goes along with what it was)
    mover(page)
    page.slate.collab.synced = false
    await page.save()
    await pass(100)
    const known = JSON.parse(page.slate.saveBase.notes.get('b')['options.text'])
    assert.ok(sent[0].where)
    assert.equal(known, answers ? long : 'two')
    assert.equal(of(held, 'b').options.text, long)
    await page.save()
    await page.close()
    assert.equal(of(held, 'b').options.text, long)
  }
})

// An agent's run, stored by the server and drawn here (SlateOperationListener.jsx): only what it changed becomes what the page knows as stored.
const { foldRun } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
async function runs(page, held, change, plan = {}) {
  await saves(held, change)
  const before = new Map(page.drawing.nodes.map((one) => [one.options.id, JSON.stringify(one)]))
  page.slate.collab.handleRemotePackage({ type: 'run', data: {}, draw: change })
  page.mine(null, null, () => {})
  return foldRun(page.slate.saveBase, { plan, before, after: structuredClone(page.drawing.nodes) })
}
test("a run rewords a note a teammate colored and this person moved, neither saved yet: the move is saved as this person's, the color never as theirs", async () => {
  await fresh()
  const { held, sent } = served()
  const page = await open({ slate: start() })
  await page.room('onNodeColorChanged', { id: 'b' }, (d) => { of(d, 'b').options.backgroundColor = 'red' })
  page.mine('onNodesMove', { nodes: [{ id: 'b' }] }, (d) => { of(d, 'b').options.xPos = 300 })
  await runs(page, held, (d) => { of(d, 'b').options.text = 'by an agent' })
  await page.save()
  await page.close()
  const { text, xPos, backgroundColor } = of(held, 'b').options
  assert.deepEqual([text, xPos, backgroundColor], ['by an agent', 300, 'red'])
  // (the color goes along as "was this, became that")
  assert.deepEqual(sent[0].where.filter((one) => !one.own).map(({ id, path }) => [id, path]), [['b', 'options.backgroundColor']])
  assert.ok(!sent[0].changed.some((one) => one.paths.includes('options.text')))
})
test('a run rewords a note a teammate reworded before it: its words stay, on the page and on the server', async () => {
  await fresh()
  const { held, sent } = served()
  const page = await open({ slate: start() })
  await page.room(...THEIRS.words)
  await runs(page, held, (d) => { of(d, 'b').options.text = 'by an agent' })
  mover(page)
  await page.save()
  await page.close()
  assert.equal(of(held, 'b').options.text, 'by an agent')
  assert.deepEqual(sent[0].changed.map((one) => one.id), ['a'])
})
test('a run adds and takes lines of a note this person drew a line from, not saved yet: theirs is the only one sent', async () => {
  await fresh()
  const line = (id, childId) => ({ id, parentId: 'a', childId })
  const begin = start()
  of(begin, 'a').relationships.associations = [line('old', 'b')]
  const { held, sent } = served(begin)
  const page = await open({ slate: begin })
  page.mine('onLineAdded', { id: 'a' }, (d) => { of(d, 'a').relationships.associations.push(line('mine', 'c')) })
  await runs(page, held, (d) => { const at = of(d, 'a').relationships; at.associations = [...at.associations.filter((one) => one.id !== 'old'), line('run', 'c')] })
  await page.save()
  await page.close()
  assert.deepEqual(sent[0].lines, [{ id: 'a', put: ['mine'], gone: [] }])
  assert.deepEqual(of(held, 'a').relationships.associations.map((one) => one.id).sort(), ['mine', 'run'])
})

// A note this person has just added, not stored yet, that a teammate deletes: their page's save comes first, and has nothing to take off.
test('a note deleted by a teammate while the save that brings it is on its way: this page takes it off the server again, as theirs, once', async () => {
  await fresh()
  const { held, sent } = served()
  const page = await open({ slate: start() })
  const answer = server
  let arrive = null
  server = async (...args) => { await new Promise((resolve) => { arrive = resolve }); return answer(...args) }
  page.mine('onNodeAdded', { nodeOptions: { id: 'n' } }, (d) => { d.nodes.push(note('n', 'mine')) })
  const saving = page.save()
  await pass(100)
  await page.room('onNodeDeleted', { id: 'n' }, (d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'n') })
  server = answer
  arrive()
  await saving
  rememberSaved(page.key, page.slate)
  assert.deepEqual(Object.keys(texts(held)), ['a', 'b', 'c', 'n'])
  await pass(1500)
  assert.deepEqual(Object.keys(texts(held)), ['a', 'b', 'c'])
  assert.deepEqual(sent.map((one) => one.removed), [[], ['n']])
  await pass(20000)
  await page.close()
  assert.equal(sent.length, 2)
})
for (const undone of [false, true]) for (const cut of [false, true]) {
  test(`a teammate's new note this person deletes before the server has it${undone ? ', and undoes that' : ''}${cut ? ', the connection gone for a while' : ''}: ${undone ? 'the note stays' : 'it is taken off once more, when it is there'}`, async () => {
    await fresh()
    const { held, sent } = served()
    const page = await open({ slate: start() })
    await page.room('onNodeAdded', { nodeOptions: { id: 'n' } }, (d) => { d.nodes.push(note('n', "Ben's")) })
    page.mine('onNodeDeleted', { id: 'n' }, (d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'n') })
    await page.save()
    assert.deepEqual(sent.map((one) => one.removed), [['n']])
    if (cut) await page.away()
    await saves(held, (d) => { d.nodes.push(note('n', "Ben's")) })
    if (undone) page.mine('onNodeAdded', { nodeOptions: { id: 'n' } }, (d) => { d.nodes.push(note('n', "Ben's")) })
    if (cut) { await pass(6000); page.slate.collab.synced = true; await net(true) }
    await pass(9000)
    assert.deepEqual(Object.keys(texts(held)), undone ? ['a', 'b', 'c', 'n'] : ['a', 'b', 'c'])
    const before = sent.length
    await pass(20000)
    await page.close()
    assert.equal(sent.length, before)
  })
}

test('who moved a note last, of all this page heard: an own move, resize or undo, not words, and never after a teammate moved it', async () => {
  await fresh()
  served()
  const page = await open({ slate: start() })
  const last = (id) => editsOf(page.key).movedLast(id)
  page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
  assert.equal(last('b'), false)
  for (const [type, data] of [['onNodesMove', { nodes: [{ id: 'b', x: 5, y: 5 }] }], ['onNodeResized', { id: 'b' }], ['onSlateReplaced', { snapshot: '{}', did: { changed: [{ id: 'b', keys: ['xPos'] }] } }], ['onNodeOptionsChanged', { id: 'b', options: { xPos: 9 } }]]) {
    page.mine(type, data, () => {})
    assert.equal(last('b'), true, type)
    await page.room('onNodeTextChanged', { id: 'b', text: `after ${type}` }, (d) => { of(d, 'b').options.text = `after ${type}` })
    assert.equal(last('b'), true, type)
    await page.room('onNodesMove', { nodes: [{ id: 'b' }] }, (d) => { of(d, 'b').options.xPos += 100 })
    assert.equal(last('b'), false, type)
  }
  await page.close()
})

// What a teammate changed and never saved (their page is gone) is saved by a page that saw it, as theirs.
const kept = () => { const all = new Map(); return { getItem: (key) => all.get(key) ?? null, setItem: (key, value) => { all.set(key, value) } } }
const drawsWhole = (page) => Object.assign(page.slate, whole(page), { othersChange: async (run) => run() })
/** A page that was away as `first` had happened, `between` meanwhile on the server, and is back with nothing of its own. */
async function backAfter(first, { then = null, between = async () => {}, users = [], fresh: isNew = true, ...more } = {}) {
  if (isNew) await fresh()
  const { held, sent } = more.server ?? served()
  held.revision ??= 0
  const page = await open({ slate: held, revision: held.revision, ...more })
  drawsWhole(page)
  page.slate.collab.getCollabUsers = () => users.map((clientID) => ({ clientID }))
  await page.room(...first)
  if (then) await page.room(...then)
  await page.away()
  await between(held)
  await net(true)
  page.slate.collab.synced = true
  await pass(9000)
  return { page, held, sent, now: () => of(held, 'b')?.options }
}
test('a teammate moved a note and their page is gone: a page that saw it saves it as theirs, once, and asks nobody', async () => {
  window.localStorage = kept()
  const { page, sent, now } = await backAfter(THEIRS.place)
  assert.equal(now().xPos, 400)
  assert.deepEqual(sent.map((patch) => [patch.theirs, patch.changed.map((one) => [one.id, one.paths]), patch.removed]), [[true, [['b', ['options.xPos']]], []]])
  await pass(20000)
  assert.equal(sent.length, 1)
  assert.deepEqual(page.asked, [])
  await page.close()
})
test('...not while they are in the room, never a deletion, and never over a note deleted or changed since', async () => {
  window.localStorage = kept()
  const cases = [
    [THEIRS.place, { users: [2] }, (held) => of(held, 'b').options.xPos === 10],
    [THEIRS['a deleted note'], {}, (held) => Boolean(of(held, 'b'))],
    [THEIRS.words, { between: (held) => saves(held, (d) => { d.nodes = d.nodes.filter((one) => one.options.id !== 'b') }) }, (held) => !of(held, 'b')],
    [THEIRS.words, { between: (held) => saves(held, (d) => { of(d, 'b').options.text = 'Cy, later' }) }, (held) => of(held, 'b').options.text === 'Cy, later'],
  ]
  for (const [first, more, holds] of cases) {
    const { page, held } = await backAfter(first, more)
    assert.ok(holds(held), `${first[0]} ${JSON.stringify(more)}`)
    assert.deepEqual(page.asked, [])
    await page.close()
  }
})
const takenBack = { between: (held) => savedAndTakenBack(held, (d) => { of(d, 'b').options.text = 'Ben' }) }
test('one that may have been saved and taken back: the page shows what is stored, and its person is asked once', async () => {
  window.localStorage = kept()
  const { page, held, sent, now } = await backAfter(THEIRS.words, takenBack)
  assert.equal(now().text, 'two')
  assert.equal(of(page.drawing, 'b').options.text, 'two')
  assert.equal(page.asked.length, 1)
  assert.deepEqual(page.asked[0].values.map(({ id, path, value }) => [id, path, value]), [['b', 'options.text', '"Ben"']])
  const before = sent.length
  await pass(20000)
  assert.equal(sent.length, before, 'left: nothing is sent')
  assert.equal(page.asked.length, 1)
  page.asked[0].use()
  await pass(3000)
  assert.equal(of(held, 'b').options.text, 'Ben')
  assert.equal(sent.at(-1).theirs, undefined, 'used: a change of the person who chose it')
  await page.close()
  // (the same thing on another page of this browser)
  const again = await backAfter(THEIRS.words, { ...takenBack, key: page.key })
  assert.equal(again.page.asked.length, 0)
  await again.page.close()
})
test('...used after somebody has changed it: that stays', async () => {
  window.localStorage = kept()
  const { page, held } = await backAfter(THEIRS.words, takenBack)
  await page.room('onNodeTextChanged', { id: 'b', text: 'Cy' }, (d) => { of(d, 'b').options.text = 'Cy' })
  await saves(held, (d) => { of(d, 'b').options.text = 'Cy' })
  page.asked[0].use()
  await pass(3000)
  assert.equal(of(held, 'b').options.text, 'Cy')
  assert.equal(page.told.at(-1)[0], 'usedNone')
  await page.close()
})
test('kept and opened again: a change of a teammate goes as theirs; two kept copies of one that is unsure ask once', async () => {
  window.localStorage = kept()
  for (const [between, stored, asks] of [[async () => {}, 'Ben', 0], [takenBack.between, 'two', 1]]) {
    await fresh()
    const { held, sent } = served()
    held.revision = 0
    const page = await open({ slate: held, revision: 0 })
    await page.room(...THEIRS.words)
    await page.away()
    await page.close()
    const [entry] = await deviceSlates.waits(page.key, 'ana')
    if (entry) await deviceSlates.keepPending({ ...entry, saveId: 'second', page: 'another' })
    await between(held)
    await net(true)
    await send(page.key, held)
    assert.equal(of(held, 'b').options.text, stored)
    assert.ok(sent.every((patch) => patch.theirs), 'never as this person\'s')
    const later = await open({ key: page.key, slate: held, revision: held.revision })
    drawsWhole(later)
    unsavedDrawn(page.key, later.slate, structuredClone(held))
    await pass(4000)
    assert.equal(later.asked.length, asks)
    await later.close()
  }
})
test('a note a teammate added is saved, and what they changed of it after that may not be: asked, field by field', () => {
  const edits = followEdits()
  const base = saveBaseOf(start())
  const step = (before, after) => edits.drewTheirs({ base, before: look(before), after: look(after), by: 2, since: 1 })
  const [zero, one, two] = [start(), start(), start()]
  one.nodes.push(note('n', 'new'))
  two.nodes.push(note('n', 'new', { xPos: 700 }))
  step(zero, one)
  step(one, two)
  const state = edits.stateFor(base)
  const { patch } = passedOn({ slate: two, saveBase: base, edits: state })
  assert.ok(isPassedOn(patch))
  const { stood } = whereStands(patch, { ...one, revision: 2, recentTouches: [{ revision: 2, properties: [['n', '*']] }] })
  assert.deepEqual(passedOver(patch, stood, state), [{ id: 'n', path: 'options.xPos', value: '700', was: '10' }])
  for (const more of [{ removed: ['a'] }, { order: ['a'] }, { options: { theme: 'dark' } }, { where: [] }, { theirs: undefined }]) assert.equal(isPassedOn({ ...patch, ...more }), false)
})
test("a teammate's move of a note that had no second name for its place (x) is saved, whole", async () => {
  window.localStorage = kept()
  const moves = ['onNodesMove', { nodes: [{ id: 'b' }] }, (d) => { Object.assign(of(d, 'b').options, { xPos: 400, yPos: 90, x: 400, y: 90 }) }]
  const { page, held } = await backAfter(moves)
  const { xPos, yPos } = of(held, 'b').options
  assert.deepEqual([xPos, yPos], [400, 90])
  assert.deepEqual(page.asked, [])
  await page.close()
})
const again = (id, value) => ['onNodesMove', { nodes: [{ id }] }, (d) => { of(d, id).options.xPos = value }]
const UNSURE = {
  'moved a note, saved, and moved it again': [again('b', 400), again('b', 500), (d) => { of(d, 'b').options.xPos = 400 }, ['b', 'options.xPos', '500', '400']],
  'added a note, saved, and moved it': [THEIRS['a new note'], again('n', 700), (d) => { d.nodes.push(note('n', "Ben's")) }, ['n', 'options.xPos', '700', '10']],
  'added a note, saved, and restyled it': [THEIRS['a new note'], ['onNodeShapeChanged', { id: 'n' }, (d) => { of(d, 'n').options.shape = 'ellipse' }], (d) => { d.nodes.push(note('n', "Ben's")) }, ['n', 'options.shape', '"ellipse"', '"rect"']],
}
for (const [what, [first, then, saved, [id, path, value, was]]] of Object.entries(UNSURE)) {
  test(`a teammate ${what}, then their page is gone: neither written nor dropped, but asked once`, async () => {
    window.localStorage = kept()
    const { page, held, sent } = await backAfter(first, { then, between: (d) => saves(d, saved) })
    const holds = (d) => propertiesOf(of(d, id))[path]
    assert.deepEqual([holds(held), holds(page.drawing)], [was, was])
    assert.deepEqual(page.asked.map(({ values }) => values), [[{ id, path, value, was }]])
    const before = sent.length
    await pass(20000)
    assert.deepEqual([sent.length, page.asked.length], [before, 1])
    page.asked[0].use()
    await pass(3000)
    assert.deepEqual([holds(held), holds(page.drawing)], [value, value])
    await page.close()
  })
}

// Words that went under somebody else's save: one question at a time that may interrupt nothing.
const { nextNotice } = await import('../web/app/imports/ui/jotai/notices.mjs')
const { unsavedNotice } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { shortOf } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { sayOffered } = await import('../web/app/imports/api/client/saveSlateLite.js')
const bens = (text = 'Ben') => { const one = note('b', text); return { options: one.options, relationships: one.relationships } }
const replacedOnes = (page) => page.told.filter(([what]) => what === 'replaced').map(([, words]) => words)
/** Ana's save goes over words of Ben's that her page did not know: the server's answer names them. */
async function wentOver({ change = () => {}, room = null, open: shows = null } = {}) {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  const answer = server
  const asked = []
  server = async (method, args) => {
    const said = await answer(method, args)
    if (!args.patch) return said
    asked.push(args.knew)
    return asked.length > 1 ? said : { savedAt: Date.now(), revision: held.revision, over: [bens()] }
  }
  if (shows) document.querySelectorAll = () => shows
  page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
  await page.save()
  change(page)
  if (room) page.slate.heardOffered(room)
  await pass(4000)
  return { page, held, asked, done: async () => { delete document.querySelectorAll; await page.close() } }
}
test('a save says what its page knew of the words it goes over, and words it did not know are offered once', async () => {
  const { page, asked, done } = await wentOver()
  assert.deepEqual(asked, [[['b', ['\"two\"']]]])
  assert.deepEqual(replacedOnes(page), [[{ b: 'Ben' }]])
  page.slate.wentOver([bens()])
  await pass(4000)
  assert.equal(replacedOnes(page).length, 1, 'never asked twice')
  await done()
})
test('... not where the note holds those words again, or the page of whoever wrote them has offered them', async () => {
  const back = await wentOver({ change: (page) => page.mine('onNodeTextChanged', { id: 'b', text: 'mine, and Ben' }, (d) => { of(d, 'b').options.text = 'mine, and Ben' }) })
  assert.deepEqual(replacedOnes(back.page), [])
  await back.done()
  const told = await wentOver({ change: (page) => {
    const said = []
    const his = { clientID: 9, collabMap: new Map(), writeToRoom: ({ data }) => said.push(...data.offered) }
    sayOffered({ collab: his }, [['b', `b ${shortOf(JSON.stringify('Ben'))}`]])
    page.slate.heardOffered(said)
  } })
  assert.deepEqual(replacedOnes(told.page), [])
  await told.done()
})
test('... and never while a dialog is open: every one of them waits, and none is lost', async () => {
  const dialog = [{ getAttribute: () => null, closest: () => null }]
  const { page, done } = await wentOver({ open: dialog })
  page.slate.wentOver([{ ...bens(), options: { ...bens().options, id: 'c', text: 'Cy' } }])
  await pass(6000)
  assert.deepEqual(replacedOnes(page), [])
  dialog.length = 0
  await pass(3000)
  assert.deepEqual(replacedOnes(page).map(([one]) => Object.values(one)[0]).sort(), ['Ben', 'Cy'])
  await done()
})
test('this person is not offered their own words back once they have written on in that note', async () => {
  for (const further of [false, true]) {
    await fresh()
    served()
    const page = await open({ slate: start() })
    page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
    await pass(100)
    const dialog = [{ getAttribute: () => null, closest: () => null }]
    document.querySelectorAll = () => dialog
    await page.room(...THEIRS.words, Date.now())
    await pass(500)
    if (further) page.mine('onNodeTextChanged', { id: 'b', text: 'something new' }, (d) => { of(d, 'b').options.text = 'something new' })
    dialog.length = 0
    await pass(3000)
    delete document.querySelectorAll
    assert.deepEqual(replacedOnes(page), further ? [] : [[{ b: 'mine' }]])
    await page.close()
  }
})
for (const [what, back, names] of [['are back in a moment', true, 'a'], ['stay away', false, 'a'], ['are changed by that undo itself', false, 'b']]) {
  test(`a teammate undoes something, and their page had not heard this person's words yet, which ${what}: ${back ? 'nothing is asked' : 'they are offered'}`, async () => {
    await fresh()
    served()
    const page = await open({ slate: start() })
    page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
    await pass(100)
    const snapshot = JSON.stringify({ options: page.drawing.options, nodes: page.drawing.nodes })
    await page.room('onSlateReplaced', { snapshot, did: { changed: [{ id: names, keys: ['text'] }] } }, (d) => { of(d, 'b').options.text = 'two'; of(d, 'a').options.text = 'as Ben had it' }, Date.now())
    await pass(500)
    assert.deepEqual(replacedOnes(page).length, names === 'b' ? 1 : 0)
    if (back) page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
    await pass(4000)
    assert.deepEqual(replacedOnes(page), back ? [] : [[{ b: 'mine' }]])
    await page.close()
  })
}
test('a change kept on the device says, as it is sent later, what its page knew of the words it goes over', async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.away()
  page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
  await pass(2300)
  await page.close()
  await saves(held, THEIRS.words[2])
  const answer = server
  const asked = []
  server = async (method, args) => { if (args.patch) asked.push(args.knew); return answer(method, args) }
  await net(true)
  await send(page.key, held)
  assert.deepEqual(asked, [[['b', ['\"two\"']]]])
})
test('a change delivered after its page closed: what the room still shows of a teammate from before goes back to the server, and its person is offered their own words', async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.away()
  page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
  await pass(2300)
  await page.close()
  const made = Date.now()
  await saves(held, THEIRS.words[2])
  await pass(1000)
  await net(true)
  await send(page.key, held)
  assert.equal(of(held, 'b').options.text, 'mine')
  const next = await open({ key: page.key, slate: held })
  unsavedDrawn(next.key, next.slate, structuredClone(held))
  await next.room(...THEIRS.words, made)
  await pass(6000)
  assert.deepEqual([of(held, 'b').options.text, replacedOnes(next)], ['Ben', [[{ b: 'mine' }]]])
  await next.close()
})
// What the browser asks as the page is closed.
const asksToStay = () => {
  const [{ addEventListener: add, removeEventListener: remove }, on] = [target, new Set()]
  Object.assign(target, { addEventListener: (what, run) => { if (what === 'beforeunload') on.add(run) }, removeEventListener: (what, run) => { if (what === 'beforeunload') on.delete(run) } })
  return { now: () => on.size > 0, stop: () => Object.assign(target, { addEventListener: add, removeEventListener: remove }) }
}
const said = (all) => all.reduce(nextNotice, { shown: { visible: false }, line: [] })
let asking = 0
test('words that were asked about and are on their note again, here and as stored: the question goes by itself; replaced once more, it is asked once more', async () => {
  const asks = asksToStay()
  const { page, held, done } = await wentOver()
  assert.deepEqual(replacedOnes(page), [[{ b: 'Ben' }]])
  const toast = () => said(page.notices.map(([what, more]) => unsavedNotice(what, { key: page.key, ...more })))
  assert.equal(toast().shown.line2, 'They wrote: “Ben”')
  // here only, not stored: it stays
  page.mine('onNodeTextChanged', { id: 'b', text: 'mine, and Ben' }, (d) => { of(d, 'b').options.text = 'mine, and Ben' })
  await pass(9000)
  assert.equal(page.told.filter(([what]) => what === 'stands').length, 0)
  await page.save()
  assert.equal(of(held, 'b').options.text, 'mine, and Ben')
  await pass(5000)
  assert.deepEqual([page.told.filter(([what]) => what === 'stands').length, page.questions[0].question.now().notes, asks.now()], [1, [], false])
  assert.equal(said([{ visible: true, holds: true, stay: true, text: 'x', about: page.notices.at(-1)[1].about }, unsavedNotice('stands', { key: page.key, ...page.notices.at(-1)[1] })]).shown.visible, false)
  // and once more
  page.mine('onNodeTextChanged', { id: 'b', text: 'only mine' }, (d) => { of(d, 'b').options.text = 'only mine' })
  await page.save()
  page.slate.wentOver([bens()])
  await pass(4000)
  assert.equal(replacedOnes(page).length, 2)
  asks.stop()
  await done()
})
const question = () => { const key = `q${asking += 1}`; return (text, mine, ids = ['b'], inVersions = !mine, more = {}) => unsavedNotice('replaced', { key, notes: ids.map((id) => ({ ...bens(text), options: { ...bens(text).options, id } })), mine, inVersions, went: false, use: () => true, ...more }) }
test('a question about a teammate\'s words leaves by itself; this person\'s own stay until they are answered, and the browser asks before it closes the page', () => {
  const asks = asksToStay()
  const of = question()
  const theirs = of('Ben', false)
  assert.deepEqual([theirs.stay, theirs.leaves > 0, asks.now()], [true, true, false])
  theirs.onClose()
  // a teammate's that Versions does not have (a guest's, on a class slate, past twenty an hour): it stays too
  const only = of('a guest wrote this', false, ['b'], false)
  assert.deepEqual([only.stay, only.leaves, asks.now()], [true, undefined, true])
  only.onClose()
  assert.equal(asks.now(), false)
  // questions about two notes: both stand, and both are asked about
  const [own, other] = [of('mine', true), of('mine too', true, ['c'])]
  assert.deepEqual([own.stay, own.leaves, asks.now()], [true, undefined, true])
  assert.deepEqual(said([own, other]).line, [other])
  own.onClose()
  assert.equal(asks.now(), true)
  other.onClose()
  assert.equal(asks.now(), false)
  const line = { visible: true, severity: 'info', text: 'An earlier version was being put back just then, so that step did not last.' }
  const twice = said([line, { ...line }])
  assert.deepEqual([twice.shown.text, twice.line], [line.text, []], 'the same line said twice is one')
  asks.stop()
})
test('a question names its notes, and to keep what somebody else wrote it can say what that is', () => {
  const asks = asksToStay()
  const of = question()
  const asked = (ids, now) => { const one = of('mine', true, ids, false, { now }); one.onClose(); return [one.ids, one.line2, one.under] }
  assert.deepEqual(asked(['b'], ['Ben\n wrote']), [['b'], 'You wrote: “mine”', 'They wrote: “Ben wrote”'])
  assert.deepEqual(asked(['b', 'c'], ['Ben', 'Cy']), [['b', 'c'], 'You wrote: “mine” and 1 more', 'They wrote: “Ben” and 1 more'])
  assert.equal(asked(['b'], [' '])[2], 'They emptied the note.')
  // (the note is gone: nothing stands there)
  assert.equal(asked(['b'], [])[2], undefined)
  // their words went, and this person's are what is kept: they know them
  const theirs = of('Ben', false, ['b'], true, { now: ['mine'] })
  assert.deepEqual([theirs.ids, theirs.under], [['b'], undefined])
  theirs.onClose()
  asks.stop()
})
test('a note written over again before the first question is answered: one notice with both texts, oldest first, each to put back or copy by itself', async () => {
  const asks = asksToStay()
  const list = () => null
  const used = []
  const of = question()
  const more = { list, use: ([one]) => { used.push(one.options.text); return true } }
  const first = of('Ben wrote', false, ['b'], false, more)
  assert.equal(first.Body, undefined)
  // typed on: what holds the older words already is one text
  assert.equal(of('Ben wrote more', false, ['b'], false, more).texts, undefined)
  const second = of('something else', false, ['b'], true, more)
  assert.deepEqual([second.Body, second.texts.map(({ text }) => text), second.leaves, second.action], [list, ['“Ben wrote more”', '“something else”'], undefined, undefined])
  const up = said([first, second])
  assert.deepEqual([up.shown, up.line], [second, []], 'one notice at a time')
  const [one, two] = second.texts
  assert.equal(await one.put(), true)
  assert.deepEqual([used, one.last(), asks.now()], [['Ben wrote more'], false, true])
  // one that can't be put back now stays
  const third = of('and a third', false, ['b'], false, { ...more, use: () => false })
  assert.deepEqual(third.texts.map(({ text }) => text), ['“something else”', '“and a third”'])
  assert.equal(await third.texts[0].put(), false)
  assert.equal(asks.now(), true)
  const wrote = []
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  let may = true
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (text) => { if (!may) throw new Error('no'); wrote.push(text) } } } })
  try {
    await third.texts[0].copy()
    assert.equal(third.texts[0].last(), false)
    may = false
    assert.equal(await third.texts[1].copy(), false)
    assert.equal(asks.now(), true)
    may = true
    await third.texts[1].copy()
    assert.deepEqual([wrote, third.texts[1].last(), asks.now()], [['something else', 'and a third'], true, false])
    // more than five: "Copy all", and it does not leave, also where Versions has them
    let last
    for (const text of ['one', 'two', 'three', 'four', 'five', 'six', 'seven']) last = of(text, false, ['b'], true, { ...more, show: (notice) => { last = notice } }) // eslint-disable-line no-loop-func
    assert.deepEqual([last.texts.length, last.more, last.leaves, last.action.label, asks.now()], [5, 2, undefined, 'Copy all', true])
    may = false
    last.onClose()
    const { run } = last.action
    await run()
    assert.deepEqual([last.visible, last.texts.length, asks.now()], [true, 5, true], 'not copied: they are shown again')
    may = true
    last.onClose()
    await last.action.run()
    assert.deepEqual([wrote.at(-1), asks.now()], [['one', 'two', 'three', 'four', 'five', 'six', 'seven'].join('\n\n'), false])
  } finally { Object.defineProperty(globalThis, 'navigator', had); asks.stop() }
  assert.ok(two)
})
test('somebody else at this page is not shown what was asked before them', () => {
  const asks = asksToStay()
  const of = question()
  const first = of('Ben wrote', false, ['b'], false, { list: () => null })
  globalThis.__guest = true
  try {
    const next = of('something else', false, ['b'], false, { list: () => null })
    assert.deepEqual([next.texts, next.line2], [undefined, 'They wrote: “something else”'])
    next.onClose()
  } finally { globalThis.__guest = false }
  first.onClose()
  assert.equal(asks.now(), false)
  asks.stop()
})
test('words of two teammates in one question, and Versions has only one of them: it stays', async () => {
  const seen = []
  for (const kept of [['b'], ['b', 'c'], undefined]) {
    await fresh() // eslint-disable-line no-await-in-loop
    served()
    const page = await open({ slate: start() }) // eslint-disable-line no-await-in-loop
    page.slate.wentOver([bens(`Ben ${seen.length}`), { ...bens(), options: { ...bens().options, id: 'c', text: `Cy ${seen.length}` } }], kept)
    await pass(4000) // eslint-disable-line no-await-in-loop
    seen.push(...page.questions.map(({ inVersions }) => inVersions))
    await page.close() // eslint-disable-line no-await-in-loop
  }
  assert.deepEqual(seen, [false, true, false])
})
// A tab's storage: what is in it after a reload.
const tabStore = () => { const all = new Map(); return { getItem: (key) => all.get(key) ?? null, setItem: (key, value) => { all.set(key, String(value)) }, removeItem: (key) => { all.delete(key) }, key: (i) => [...all.keys()][i], get length() { return all.size } } }
const heldIn = (store) => JSON.parse(store.getItem('slatebox:offered') ?? '[]').map(({ mine, notes }) => [mine, notes.map(({ options: { id, text } }) => `${id} ${text}`)])
for (const [who, overKept, stays, guest] of [['a guest\'s, which nobody finds in Versions', undefined, true], ['another note\'s are kept', ['x'], true], ['a member\'s, which Versions has', ['b'], false], ['and this one is a guest', undefined, true, true]]) {
  const stored = stays && !guest
  test(`words of a teammate that this person\'s save went over, ${who}: ${stored ? 'asked again after a reload, until they are answered' : 'nothing is stored, asked once'}`, async () => {
    await fresh()
    globalThis.__guest = guest === true
    const store = tabStore()
    const had = Object.getOwnPropertyDescriptor(target, 'sessionStorage')
    Object.defineProperty(target, 'sessionStorage', { value: store, configurable: true })
    const asks = asksToStay()
    try {
      const { held } = served()
      const page = await open({ slate: start() })
      page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
      const answer = server
      server = async (method, args) => { const said = await answer(method, args); return args.patch ? { ...(said === true ? { savedAt: Date.now() } : said), over: [bens()], ...(overKept && { overKept }) } : said }
      await page.save()
      server = answer
      await pass(4000)
      assert.deepEqual(replacedOnes(page), [[{ b: 'Ben' }]])
      const notice = unsavedNotice('replaced', { key: page.key, ...page.questions.at(-1) })
      assert.deepEqual([notice.leaves === undefined, asks.now(), heldIn(store)], [stays, stays, stored ? [[false, ['b Ben']]] : []])
      assert.deepEqual([notice.ids, page.questions.at(-1).now], [['b'], ['mine']])
      await page.close()
      // the tab is loaded anew
      const next = await open({ key: page.key, slate: held })
      await pass(3000)
      assert.deepEqual(replacedOnes(next), stored ? [[{ b: 'Ben' }]] : [])
      if (!stored) notice.onClose()
      else {
        unsavedNotice('replaced', { key: next.key, ...next.questions.at(-1) }).onClose()
        assert.deepEqual([asks.now(), heldIn(store)], [false, []])
      }
      await next.close()
      const last = await open({ key: page.key, slate: held })
      await pass(3000)
      assert.deepEqual(replacedOnes(last), [])
      await last.close()
    } finally { globalThis.__guest = false; asks.stop(); if (had) Object.defineProperty(target, 'sessionStorage', had); else delete target.sessionStorage }
  })
}
const inTab = async (work) => {
  const store = tabStore()
  const had = Object.getOwnPropertyDescriptor(target, 'sessionStorage')
  Object.defineProperty(target, 'sessionStorage', { value: store, configurable: true })
  try { await work(store) } finally { if (had) Object.defineProperty(target, 'sessionStorage', had); else delete target.sessionStorage }
}
test('one of two texts is to be put back, and the page is left before that could happen: both are asked about after a reload', () => inTab(async (store) => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  for (const text of ['Ben wrote', 'something else']) { page.slate.wentOver([bens(text)]); await pass(4000) } // eslint-disable-line no-await-in-loop
  // (the notice as it is shown last)
  let notice
  for (const one of page.questions) notice = unsavedNotice('replaced', { key: page.key, list: () => null, ...one })
  assert.deepEqual(heldIn(store), [[false, ['b Ben wrote', 'b something else']]])
  const dialog = [{ getAttribute: () => null, closest: () => null }]
  document.querySelectorAll = () => dialog
  try {
    assert.equal(await notice.texts[0].put(), true)
    await page.close()
    await pass(3000)
  } finally { delete document.querySelectorAll }
  assert.deepEqual(heldIn(store), [[false, ['b something else']], [false, ['b Ben wrote']]])
  const next = await open({ key: page.key, slate: held })
  await pass(3000)
  assert.deepEqual(next.questions.at(-1).question.now().notes.map(({ options }) => options.text), ['something else', 'Ben wrote'])
  unsavedNotice('replaced', { key: next.key, ...next.questions.at(-1) }).onClose()
  assert.deepEqual(heldIn(store), [])
  await next.close()
}))
test('a question asked after a reload does not take the place of one that still waits from before it', () => inTab(async (store) => {
  const key = 'reloaded'
  const more = { key, mine: false, inVersions: false, went: false, use: () => true }
  // (each load of the page begins anew)
  const [before, after] = [await import('../web/app/imports/api/client/offlineCanvas.js?before'), await import('../web/app/imports/api/client/offlineCanvas.js?after')]
  const theirs = (text, id) => { const one = bens(text); return { ...one, options: { ...one.options, id } } }
  before.unsavedNotice('replaced', { ...more, notes: [theirs('Ben', 'b')] })
  const later = after.unsavedNotice('replaced', { ...more, notes: [theirs('Cy', 'c')] })
  assert.deepEqual(heldIn(store), [[false, ['b Ben']], [false, ['c Cy']]])
  later.onClose()
  assert.deepEqual(heldIn(store), [[false, ['b Ben']]])
}))
test('words a teammate\'s change replaced before the server had them: also while the question waits for a dialog the browser asks before it closes the page', async () => {
  await fresh()
  served()
  const asks = asksToStay()
  const page = await open({ slate: start() })
  page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
  const dialog = [{ getAttribute: () => null, closest: () => null }]
  document.querySelectorAll = () => dialog
  await page.room(...THEIRS.words, Date.now())
  await pass(500)
  assert.deepEqual([replacedOnes(page), asks.now()], [[], true])
  dialog.length = 0
  await pass(3000)
  delete document.querySelectorAll
  assert.deepEqual(replacedOnes(page), [[{ b: 'mine' }]])
  await page.close()
  asks.stop()
})
test('a change delivered late that went over a teammate\'s words: its person is offered those, once', async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.away()
  page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
  await pass(2300)
  await page.close()
  await saves(held, THEIRS.words[2])
  const answer = server
  server = async (method, args) => { const said = await answer(method, args); return args.patch ? { ...(said === true ? { savedAt: Date.now() } : said), over: [bens()] } : said }
  await net(true)
  await send(page.key, held)
  const next = await open({ key: page.key, slate: held })
  unsavedDrawn(next.key, next.slate, structuredClone(held))
  await pass(4000)
  assert.deepEqual(replacedOnes(next), [[{ b: 'Ben' }]])
  await next.close()
})
test('a change delivered late whose words a teammate\'s stand over here already: its person is offered their own', async () => {
  await fresh()
  const { held } = served()
  const page = await open({ slate: start() })
  await page.away()
  page.mine('onNodeTextChanged', { id: 'b', text: 'mine' }, (d) => { of(d, 'b').options.text = 'mine' })
  await pass(2300)
  await page.close()
  await net(true)
  const next = await open({ key: page.key, slate: held })
  await next.room(...THEIRS.words, Date.now())
  await pass(200)
  await send(page.key, held)
  unsavedDrawn(next.key, next.slate, structuredClone(held))
  await pass(6000)
  assert.deepEqual(next.told.filter(([, words]) => JSON.stringify(words).includes('mine')).length, 1, JSON.stringify(next.told))
  await next.close()
})
test('what of a late change counts as stored: not what the server left out, nor what went along of others\', and as it was delivered, however often it is asked', async () => {
  const { followEdits, storedOf } = await import('../web/app/imports/api/common/own-words.mjs')
  const changed = [{ id: 'a', paths: ['options.text', 'options.xPos'], note: note('a', 'x') }, { id: 'b', paths: ['options.text'], note: note('b', 'y') }, { id: 'c', paths: ['options.width'], note: note('c', 'three') }]
  const patch = { changed, added: [], removed: [], options: {}, where: [{ id: 'c', path: 'options.width', was: '1' }] }
  const stored = storedOf(patch, [{ id: 'a', path: 'options.xPos', value: '5' }, { id: 'b', path: '*', value: 'null' }])
  assert.deepEqual(stored, [['a', ['options.text']]])
  // a teammate's move after the delivery is theirs, also once the same change has been looked at again much later
  const { saveBaseOf } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
  const base = saveBaseOf(start())
  const edits = followEdits()
  const entry = { saveBase: base, slate: { ...start(), nodes: [note('a', 'mine'), note('b', 'two'), note('c', 'three')] }, sent: Date.now(), stored: [['a', ['options.text', 'options.xPos']]] }
  edits.had(entry)
  const made = Date.now() + 1000
  mock.timers.tick(60_000)
  edits.had(entry)
  const as = (xPos) => ({ notes: new Map(start().nodes.map((one) => [one.options.id, propertiesOf(one.options.id === 'a' ? note('a', 'one', { xPos }) : one)])), order: ['a', 'b', 'c'], options: null })
  edits.drewTheirs({ base, at: 1, answered: 1, made, by: 2, names: new Map(), before: as(10), after: as(400) })
  assert.equal(edits.wentOver(), false, 'not to be said again as this person\'s')
})
// Her save with his move is on its way as his undo of it is drawn: the store gets the move after his own page took it back, and his page
// has nothing to save. So hers says it. The engine then tells its host that somebody's whole slate stands here now: no step of hers.
for (const [action, says] of [['superseded', ['b']], ['undo', []]]) test(`a teammate's quick undo, drawn while a save with what it takes back is on its way${action === 'undo' ? ', and then an undo of this person: that is newer' : ': said once more'}`, async () => {
  const { saveBaseOf } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
  const at = (xPos) => ({ ...start(), nodes: start().nodes.map((one) => (one.options.id === 'b' ? note('b', 'two', { xPos }) : one)) })
  const as = (xPos) => ({ notes: new Map(at(xPos).nodes.map((one) => [one.options.id, propertiesOf(one)])), order: ['a', 'b', 'c'], options: null })
  const base = saveBaseOf(at(10))
  const edits = followEdits()
  edits.drewTheirs({ base, at: 1, answered: 1, made: Date.now(), by: 2, before: as(10), after: as(400) })
  mock.timers.tick(100)
  const read = Date.now()
  mock.timers.tick(100)
  const made = Date.now()
  mock.timers.tick(100)
  edits.drewTheirs({ base, at: 1, answered: 1, made, by: 2, before: as(400), after: as(10) })
  edits.mine({ type: 'onSlateReplaced', data: { action } })
  mock.timers.tick(100)
  const stored = saveBaseOf(at(400))
  const entry = { slate: at(10), saveBase: stored, edits: edits.stateFor(stored, read, Date.now()) }
  assert.deepEqual(savePatch(leftToThem(entry, { all: false }).saveBase, at(10)).changed.map(({ id }) => id), says)
})

// Words of this person's that went while no page of theirs heard of it: the server names them (slates.open -> wordsGone).
const WENT = [{ id: 'b', text: 'mine, while you were away' }]
test('words the server says went are asked about once; what the person answers is told to the server, what goes by itself with the page is not', async () => {
  const { printOf } = await import('../web/app/imports/api/common/word-times.mjs')
  await fresh()
  served(start())
  const answers = []
  const askGone = async (answered) => { answers.push(answered); return { wordsGone: [] } }
  wordsWent('went', WENT)
  const page = await open({ key: 'went', slate: start(), askGone })
  await pass(3000)
  assert.deepEqual(replacedOnes(page), [[{ b: WENT[0].text }]])
  assert.deepEqual(answers, [], 'not answered yet')
  page.questions[0].question.over()
  assert.deepEqual(answers, [{ said: [['b', printOf(WENT[0].text)]] }])
  await page.close()
  wordsWent('went', WENT)
  const again = await open({ key: 'went', slate: start(), askGone })
  await pass(3000)
  assert.deepEqual([replacedOnes(again), answers.length], [[], 1])
  await again.close()
})
test('words that went are not kept for the next opening of this tab: the page was left before the slate was drawn, or the server names none now', async () => {
  await fresh()
  served(start())
  const first = await open({ key: 'left', slate: start() })
  wordsWent('left', [])
  await first.close()
  for (const leaves of [true, false]) {
    if (leaves) { const stop = saveUnsaved('left', { getSlate: () => null, save: async () => {}, look: async () => undefined, mayWrite: () => true, tell: () => {} }); wordsWent('left', WENT); stop() } // eslint-disable-line no-await-in-loop
    else { wordsWent('left', WENT); wordsWent('left', undefined) }
    const next = await open({ key: 'left', slate: start() }) // eslint-disable-line no-await-in-loop
    await pass(3000) // eslint-disable-line no-await-in-loop
    assert.deepEqual(replacedOnes(next), [], String(leaves))
    await next.close() // eslint-disable-line no-await-in-loop
  }
})
