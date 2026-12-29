// Someone's role changes on a slate they have open. A reader's copy leaves out what belongs to the slate's maker and its
// editors (makers-words.mjs), so a page that may edit from now on reads the slate again before it can edit, undo or save
// (client/offlineCanvas.js accessBack, common/role-change.mjs). Their own unsaved work and their place on the canvas stay.
// The page here is the real engine on a stand-in browser, and the server a stand-in that answers and stores as ours does.
// Run: node --import ./scripts/one-engine.mjs --test scripts/role-change.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { mock, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const kept = []
let onTheirWay = false
const device = { async keepPending(entry) { kept.push(entry); return true }, async refuse() { return [] }, async waits() { return [] }, async taken() {}, async saved() {} }
meteor.mock('imports/api/client/offlineDevice', { setLeavingAsks() {}, deviceSlates: device, deviceUserId: () => meteor.Meteor.userId(), forgetOwnName() {}, getOpenPage: () => null, setOpenPage() {}, hasIndexedDB: () => true, signingOut: () => false })
meteor.mock('imports/api/client/connectionWatch', { savesWaiting: () => onTheirWay, trackSave: (save) => save, setWaitingCheck() {} })
Object.assign(meteor.Meteor, { userId: () => 'ben', loggingIn: () => false, status: () => ({ connected: true }) })

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true, url: 'http://localhost/' })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame',
  'cancelAnimationFrame', 'MutationObserver', 'DOMParser', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent']) {
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true })
}
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
dom.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 })
dom.window.SVGElement.prototype.getComputedTextLength = () => 50
// a canvas of a real size: a load that fitted the view to the notes would move it
dom.window.Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 })
for (const [side, size] of [['clientWidth', 800], ['clientHeight', 600]]) Object.defineProperty(dom.window.Element.prototype, side, { configurable: true, get: () => size })
dom.window.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })

const { Slatebox } = await import('slateboxjs')
const { editsOf, followDrawing, rememberLoaded, saveUnsaved, seatSays, unsavedNotice, watchRoom } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { nextNotice } = await import('../web/app/imports/ui/jotai/notices.mjs')
const { followNotes } = await import('../web/app/imports/api/common/came-back.mjs')
const { drewChange, exportForSave, followSlate, rememberSaveBase } = await import('../web/app/imports/api/client/saveSlateLite.js')
const { mirrorLoadedOptions } = await import('../web/app/imports/api/client/slate-load-slices.mjs')
const { openAnswerFor } = await import('../web/app/imports/api/common/makers-words.mjs')
const { NOT_FOR_READERS, slateAgain } = await import('../web/app/imports/api/common/role-change.mjs')
const { applySavePatch, PAGE_FIELDS, propertiesOf, saveBaseOf, savePatch } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { leftToThem } = await import('../web/app/imports/api/common/own-words.mjs')
const { default: saveSlate } = await import('../web/app/imports/api/client/saveSlateLite.js')
const { saveNativeSlate } = await import('../web/app/server/methods/native-slate-save.mjs')
const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
const { createReplacedValues } = await import('../web/app/server/replaced-values.mjs')

const copy = (value) => JSON.parse(JSON.stringify(value))
const note = (id, text, xPos = 40) => ({ options: { id, text, xPos, yPos: 40, width: 120, height: 60 }, relationships: { associations: [] } })
const ORIGINAL = { nodes: [note('gone', 'A note deleted since')], options: {} }
const STORED = {
  shareId: 'share', userId: 'ana', nativeConversationRevision: 0,
  options: {
    id: 's', name: 'Plan', containerStyle: { backgroundColor: '#ffffff' }, style: { look: 'ink' }, styleOriginal: ORIGINAL,
    creationBrief: 'the words it was made from', templatePrompt: 'the prompt', ai: { aid: 'x', isConversation: { id: 'c', active: true }, documents: ['file'] },
  },
  nodes: [note('a', 'A', 40), note('b', 'B', 240), note('c', 'C', 440)],
}
const textOf = (slate, id) => slate.nodes.find((one) => one.options.id === id)?.options.text
const tick = () => new Promise((resolve) => { setImmediate(resolve) })
const settle = async (test, turns = 400) => { for (let i = 0; i < turns && !test(); i += 1) await tick(); return test() }

// (a load fits the view to the notes a frame or two later)
const frames = () => new Promise((resolve) => { setTimeout(resolve, 120) })

/** Ben's page on Ana's slate, opened as `role`, and the server. */
async function open(t, role, { room = false, workshop = false } = {}) {
  const server = { slate: copy(STORED), role, up: true, saves: [], asked: 0, wait: null }
  const answer = async () => {
    server.asked += 1
    if (!server.up) return new Promise(() => {})
    if (server.wait) await server.wait
    return server.role === 'NONE' ? null : openAnswerFor({ slateBase: copy(server.slate), accessLevel: server.role }, 'ben')
  }
  const container = document.body.appendChild(document.createElement('div'))
  container.id = `canvas${Math.random().toString(36).slice(2)}`
  const at = { may: role === 'EDIT', comment: role === 'COMMENT' }
  const slate = await new Slatebox.slate({ container: container.id, id: 's', viewPort: { allowDrag: true } }, { isReadOnly: () => !at.may }).init()
  const sent = []
  slate.v2.broadcast = (type) => { sent.push(type) }
  const live = slate.v2.collab
  const link = { role: role === 'EDIT' ? 'write' : 'read' }
  Object.assign(live, { isCollabConnected: room ? () => link.connected !== false : undefined, isReadOnlyRole: () => room && link.role === 'read' })
  if (room) live.synced = true
  const opened = await answer()
  await slate.loadJSON(JSON.stringify(opened.slateBase))
  rememberSaveBase(slate)
  await frames()
  const key = `k${Math.random()}`
  const seen = { told: [], back: [], drawn: 0, failDraw: 0, drawing: 0, most: 0, putBack: 0, left: [] }
  const stop = saveUnsaved(key, {
    getSlate: () => slate, mayWrite: () => at.may, mayReturn: () => !workshop && role !== 'EDIT' && !at.may,
    look: answer,
    save: async () => {
      assert.ok(at.may, 'only a page that may edit saves')
      const page = exportForSave(slate)
      const patch = savePatch(slate.saveBase, page)
      server.saves.push(patch)
      server.slate = { ...server.slate, nodes: applySavePatch(server.slate.nodes, patch), options: { ...server.slate.options, ...patch.options } }
      rememberSaveBase(slate, page)
    },
    redraw: async (stored, { back = false } = {}) => {
      if (back) { seen.putBack += 1; await slate.v2.loadJSON(JSON.stringify(stored), false, true); return }
      seen.drawn += 1
      if (seen.failDraw > 0) { seen.failDraw -= 1; slate.v2.nodes.clear(); throw new Error('the drawing broke') }
      seen.drawing += 1
      seen.most = Math.max(seen.most, seen.drawing)
      if (seen.whileDrawing) await seen.whileDrawing()
      await slate.v2.loadJSON(JSON.stringify(stored), false, true)
      mirrorLoadedOptions(slate, slate.v2)
      seen.drawing -= 1
    },
    tell: (what, entries, more) => seen.told.push({ what, entries, ...more }),
    onLost: (now) => { at.may = false; if (now !== undefined) seen.left.push(['lost', now, kept.length]) },
    onGone: (now) => { seen.left.push(['gone', now, kept.length]) },
    onBack: (now, how) => { at.may = true; seen.back.push({ now, how }) },
  })
  t.after(() => { stop(); slate.destroy?.(); container.remove() })
  const exported = () => exportForSave(slate)
  const write = (id, text, who = 'mine') => {
    slate.v2.nodes.one(id).options.text = text
    editsOf(key)[who]({ type: 'onNodeTextChanged', data: { id, text } })
  }
  return { slate, server, seen, at, key, link, sent, exported, write, save: () => { const patch = savePatch(slate.saveBase, exported()); return patch } }
}
// where they are on the canvas: the box of the slate the canvas shows
const place = (slate) => ['getZoom', 'getPan'].map((read) => copy(slate.v2.panZoom[read]())).concat(slate.v2.element.querySelector('svg').getAttribute('viewBox'))
const lookAway = (slate) => {
  const at = place(slate)
  slate.v2.panZoom.panBy({ x: 300, y: 200 })
  assert.notDeepEqual(place(slate), at, 'the view moved')
}

for (const [from, room] of [['READ', true], ['COMMENT', false]]) {
  test(`${room ? 'viewer' : 'commenter, with no live room,'} to editor: the slate is read again before the page edits, undoes or saves`, async (t) => {
    const page = await open(t, from, { room })
    const { slate, server, seen, at, key, link } = page
    for (const field of ['styleOriginal', 'creationBrief', 'templatePrompt']) assert.ok(!page.exported().options[field], `a reader has no ${field}`)
    lookAway(slate)
    const was = place(slate)
    // Ana goes on meanwhile: one change this page hears live and one it does not
    page.write('b', 'B by Ana, live', 'theirs')
    server.slate.nodes[2].options.text = 'C by Ana, saved'
    server.role = 'EDIT'
    link.role = 'write'
    let answerNow
    server.wait = new Promise((resolve) => { answerNow = resolve })
    seatSays(key, 'write')
    await settle(() => server.asked > 1)
    for (let i = 0; i < 20; i += 1) await tick()
    assert.deepEqual([at.may, slate.v2.undo(), seen.drawn, server.saves.length], [false, false, 0, 0], 'nothing before the server has answered')
    answerNow()
    assert.ok(await settle(() => at.may), 'they may edit, with no reload')
    assert.deepEqual([seen.drawn, seen.back[0].how.first], [1, true])
    const { options, nodes } = page.exported()
    // the page is what one opened as an editor's is
    const editors = await open(t, 'EDIT')
    for (const field of NOT_FOR_READERS) {
      assert.deepEqual(options[field], editors.exported().options[field], `${field} is on the page`)
      assert.deepEqual(slate.options[field], editors.slate.options[field], `${field} is where the app reads it`)
    }
    for (const field of ['styleOriginal', 'templatePrompt', 'ai']) assert.deepEqual(options[field], STORED.options[field])
    // (without the live room the page may be behind: then it is the server's slate)
    assert.deepEqual(['a', 'b', 'c'].map((id) => textOf({ nodes }, id)), ['A', room ? 'B by Ana, live' : 'B', 'C by Ana, saved'])
    await frames()
    assert.deepEqual(place(slate), was, 'their place on the canvas stays')
    assert.equal(slate.v2.canUndo(), false, 'no step from before is left to undo to')
    // their first edit, undone: the fields are still there, and a save sends only what they changed
    page.write('a', 'A by Ben')
    slate.v2.undoRedo.snap(true)
    assert.deepEqual(Object.keys(page.save().options), [])
    assert.deepEqual(page.save().changed.map((one) => [one.id, one.paths]), [['a', ['options.text']], ...(room ? [['b', ['options.text']]] : [])])
    assert.equal(slate.v2.undo(), true)
    assert.ok(await settle(() => textOf(page.exported(), 'a') === 'A'))
    assert.deepEqual(page.exported().options.styleOriginal, ORIGINAL)
    assert.equal(page.save().options.styleOriginal, undefined)
    assert.deepEqual(seen.told.map(({ what, first }) => [what, first]), [['back', true]])
    assert.equal(unsavedNotice('back', { first: true }).text, 'You can now edit this slate.')
    const pressed = []
    const replaced = (went) => unsavedNotice('replaced', { key: 'k', notes: [{ options: { id: 'a', text: 'her  words' } }], inVersions: true, went, use: () => pressed.push(went) })
    assert.deepEqual([false, true].map((went) => { const { text, line2, action, also, stay } = replaced(went); action.run(); return [text, line2, action.label, also.label, stay] }), [
      ['Someone had just written in the same note, and your words replaced theirs.', 'They wrote: “her words”', 'Use theirs', 'Keep mine', true],
      ['Someone had just written in a note you deleted.', 'They wrote: “her words”', 'Put it back', 'Leave it deleted', true]])
    assert.deepEqual(pressed, [false, true])
  })
}

test('editor to viewer: editing, undo and saving stop at once, and the page and its place stay', async (t) => {
  const page = await open(t, 'EDIT')
  const { slate, server, seen, at, key } = page
  page.write('a', 'A by Ben')
  slate.v2.undoRedo.snap(true)
  lookAway(slate)
  const was = place(slate)
  server.role = 'READ'
  seatSays(key, 'read')
  assert.deepEqual([at.may, slate.v2.undo()], [false, false])
  assert.ok(await settle(() => seen.told.length))
  assert.deepEqual([seen.told[0].what, seen.told[0].access, seen.told[0].entries.length], ['ended', 'read', 1])
  assert.equal(textOf(seen.told[0].entries[0].slate, 'a'), 'A by Ben', 'their unsaved words are offered to them')
  assert.equal(textOf(page.exported(), 'a'), 'A by Ben')
  await frames()
  assert.deepEqual(place(slate), was)
  assert.deepEqual([server.saves.length, seen.drawn], [0, 0])
})

test('editor to viewer and back: unsaved work is saved once, on the slate as it is by then', async (t) => {
  const page = await open(t, 'EDIT', { room: true })
  const { slate, server, seen, at, key, link } = page
  page.write('a', 'A by Ben')
  slate.v2.undoRedo.snap(true)
  lookAway(slate)
  const was = place(slate)
  server.role = 'READ'
  link.role = 'read'
  seatSays(key, 'read')
  assert.ok(await settle(() => seen.told.length))
  // meanwhile: a change the page did not hear, a new style with its own original, and one heard live and not saved yet
  server.slate.nodes[2].options.text = 'C by Ana, saved'
  server.slate.options.styleOriginal = { nodes: [], options: { later: true } }
  page.write('b', 'B by Ana, live', 'theirs')
  // a page from before this release sent the whole slate without the maker's fields
  delete slate.v2.options.templatePrompt
  server.role = 'EDIT'
  link.role = 'write'
  seatSays(key, 'write')
  assert.ok(await settle(() => server.saves.length && seen.told.length > 1))
  assert.equal(at.may, true)
  assert.deepEqual(server.slate.nodes.map((one) => one.options.text), ['A by Ben', 'B by Ana, live', 'C by Ana, saved'])
  assert.deepEqual(server.slate.options.styleOriginal, { nodes: [], options: { later: true } })
  for (const field of ['creationBrief', 'templatePrompt', 'ai']) assert.deepEqual(server.slate.options[field], STORED.options[field], `${field} is still stored`)
  assert.deepEqual([server.saves.length, seen.drawn], [1, 1])
  await frames()
  assert.deepEqual(place(slate), was)
  assert.deepEqual([seen.told[1].what, seen.told[1].saved], ['back', true])
})

const clock = (t) => { mock.timers.enable({ apis: ['setTimeout', 'Date'] }); t.after(() => mock.timers.reset()) }
const pass = async (ms) => { for (let left = ms; left > 0; left -= 250) { mock.timers.tick(250); for (let i = 0; i < 6; i += 1) await tick() } }

for (const from of ['READ', 'EDIT']) {
  test(`offline at that moment (${from === 'READ' ? 'a viewer made an editor' : 'an editor made a viewer and an editor again'}): no editing until the slate has been read`, async (t) => {
    const page = await open(t, from)
    const { slate, server, seen, at, key } = page
    clock(t)
    if (from === 'EDIT') page.write('a', 'A by Ben')
    server.up = false
    if (from === 'EDIT') seatSays(key, 'read')
    await pass(1000)
    seatSays(key, 'write')
    await pass(90000)
    assert.deepEqual([at.may, slate.v2.undo(), seen.drawn, server.saves.length], [false, false, 0, 0])
    assert.equal(textOf(page.exported(), 'a'), from === 'EDIT' ? 'A by Ben' : 'A', 'what the page shows stays')
    server.role = 'EDIT'
    server.up = true
    await pass(40000)
    assert.deepEqual([at.may, seen.drawn], [true, 1])
    assert.deepEqual(page.exported().options.styleOriginal, ORIGINAL)
    assert.deepEqual(server.slate.options, STORED.options)
    assert.equal(textOf(server.slate, 'a'), from === 'EDIT' ? 'A by Ben' : 'A')
  })
}

test('the right to edit is taken back while the slate is being read: the page stays view only', async (t) => {
  const page = await open(t, 'READ')
  let answerNow
  page.server.wait = new Promise((resolve) => { answerNow = resolve })
  page.server.role = 'EDIT'
  seatSays(page.key, 'write')
  await settle(() => page.server.asked > 1)
  seatSays(page.key, 'read')
  answerNow()
  for (let i = 0; i < 50; i += 1) await tick()
  assert.deepEqual([page.at.may, page.seen.back.length, page.seen.told.length], [false, 0, 0])
})

test('a drawing that breaks: the page stays view only, tries again, and no note is taken for deleted', async (t) => {
  const page = await open(t, 'EDIT')
  clock(t)
  page.write('a', 'A by Ben')
  page.server.role = 'READ'
  seatSays(page.key, 'read')
  await pass(1000)
  page.seen.failDraw = 1
  page.server.role = 'EDIT'
  seatSays(page.key, 'write')
  await pass(5000)
  assert.deepEqual([page.at.may, page.seen.drawn], [false, 1])
  await pass(30000)
  assert.deepEqual([page.at.may, page.seen.drawn], [true, 2])
  assert.deepEqual(page.server.slate.nodes.map((one) => one.options.text), ['A by Ben', 'B', 'C'])
})

test('role-change: a reader\'s page never decides the maker\'s fields, an editor\'s keeps its own unsaved ones', () => {
  const server = { options: { id: 's', name: 'Plan', ai: { aid: 'x', documents: ['file'] }, styleOriginal: ORIGINAL }, nodes: [note('a', 'A')] }
  const reader = { options: { id: 's', name: 'Plan', ai: { aid: 'x', isConversation: null } }, nodes: [note('a', 'A')] }
  const saveBase = saveBaseOf(reader)
  const page = { ...reader, options: { ...reader.options, ai: { aid: 'x', isConversation: { id: 'c2' } } } }
  const again = slateAgain({ server, page, saveBase })
  assert.deepEqual(again.slate.options, server.options)
  assert.deepEqual(savePatch(again.base(saveBaseOf(again.slate)), again.slate).options, {})
  const mine = { ...server, options: { ...server.options, ai: { aid: 'x', documents: ['file', 'mine'] } } }
  delete mine.options.styleOriginal
  const back = slateAgain({ server, page: mine, saveBase: saveBaseOf(server), edited: true })
  assert.deepEqual(back.slate.options, { ...server.options, ai: mine.options.ai })
  assert.deepEqual(savePatch(back.base(saveBaseOf(back.slate)), back.slate).options, { ai: mine.options.ai })
  // two notes with one name: nothing is dropped
  const twice = { options: { id: 's' }, nodes: [note('a', 'A'), note('a', 'Again')] }
  assert.equal(slateAgain({ server: twice, page: { ...twice, nodes: [...twice.nodes, note('n', 'New')] }, saveBase: saveBaseOf(twice), edited: true }).slate.nodes.length, 3)
  assert.equal(slateAgain({ server: twice, page: twice, saveBase: saveBaseOf(twice) }).slate.nodes.length, 2)
  for (const field of ['styleOriginal', 'ai', 'templatePrompt', 'creationBrief', 'startTalk', 'up']) assert.ok(NOT_FOR_READERS.includes(field))
})

test('the canvas page: only access given back (after the slate was read) makes an open page an editor\'s', () => {
  const source = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.equal(source.split('isEditable: true').length, 2)
  const at = source.indexOf('onBack: (now')
  assert.ok(at > 0 && source.indexOf('isEditable: true') > at)
  assert.match(source, /redraw: async \(stored\) => \{[\s\S]{0,200}loadJSON\(JSON\.stringify\(stored\), false, true\)[\s\S]{0,80}mirrorLoadedOptions/)
})

// ---- the five cases asked for in review ---------------------------------------------------------------------------

const turns = async (n = 60) => { for (let i = 0; i < n; i += 1) await tick() }

test('1. edit rights lost with changes made offline: they are kept, offered, and never dropped by the reread', async (t) => {
  const page = await open(t, 'EDIT')
  const { slate, server, seen, key } = page
  kept.length = 0
  meteor.Meteor.status = () => ({ connected: false })
  t.after(() => { meteor.Meteor.status = () => ({ connected: true }) })
  page.write('a', 'A by Ben, offline')
  await slate.v2.nodes.add(note('mine', 'A new note by Ben', 700).options)
  editsOf(key).mine({ type: 'onNodeAdded', data: { id: 'mine' } })
  server.role = 'READ'
  meteor.Meteor.status = () => ({ connected: true })
  seatSays(key, 'read')
  assert.ok(await settle(() => seen.told.length))
  const words = (entry) => [textOf(entry.slate, 'a'), textOf(entry.slate, 'mine')]
  assert.deepEqual([words(seen.told[0].entries[0]), words(kept.at(-1))], [['A by Ben, offline', 'A new note by Ben'], ['A by Ben, offline', 'A new note by Ben']])
  assert.match(unsavedNotice('ended', { key, entries: seen.told[0].entries, access: 'read' }).line2, /Save your words|Download your words/)
  server.role = 'EDIT'
  server.slate.nodes[2].options.text = 'C by Ana, saved'
  seatSays(key, 'write')
  assert.ok(await settle(() => seen.told.length > 1))
  assert.deepEqual(server.slate.nodes.map((one) => one.options.text), ['A by Ben, offline', 'B', 'C by Ana, saved', 'A new note by Ben'])
})

test('2. edit rights gained: the save base comes from the copy that was read, not from the reader\'s', async (t) => {
  const page = await open(t, 'READ')
  const { slate, server, seen, at, key } = page
  const before = slate.saveBase
  server.slate.nodes[2].options.text = 'C by Ana, saved'
  server.role = 'EDIT'
  const during = []
  seen.whileDrawing = async () => { during.push(at.may, slate.v2.undo(), slate.saveBase === before) }
  seatSays(key, 'write')
  assert.ok(await settle(() => at.may))
  assert.deepEqual(during, [false, false, true])
  assert.notEqual(slate.saveBase, before)
  assert.equal(slate.saveBase.options.styleOriginal, JSON.stringify(ORIGINAL))
  assert.equal(slate.saveBase.notes.get('c')['options.text'], '"C by Ana, saved"')
  const { changed, added, removed, order, options } = page.save()
  assert.deepEqual([changed, added, removed, order, options], [[], [], [], null, {}])
})

test('3. the reread fails: view only, said once, asked less and less often, and drawn at most twice', async (t) => {
  const page = await open(t, 'READ')
  const { server, seen, at, key } = page
  clock(t)
  server.up = false
  server.role = 'EDIT'
  seatSays(key, 'write')
  await pass(600000)
  assert.deepEqual([at.may, seen.drawn, seen.told.map((one) => one.what)], [false, 0, ['unread']])
  assert.match(unsavedNotice('unread', seen.told[0]).line2, /view only until the server answers/)
  assert.ok(server.asked < 40, `asked ${server.asked} times in ten minutes`)
  // the server is back, and the slate cannot be drawn
  server.up = true
  seen.failDraw = 100
  await pass(600000)
  assert.deepEqual([at.may, seen.drawn, seen.told.map((one) => one.what)], [false, 2, ['unread', 'unread']])
  const notice = unsavedNotice('unread', seen.told[1])
  assert.deepEqual([notice.text, notice.line2, notice.action.label, notice.stay], ['This slate could not be opened for editing.', 'It stays view only here until you reload the page.', 'Reload the page', true])
  const { asked } = server
  await pass(600000)
  assert.deepEqual([server.asked, seen.drawn, server.saves.length], [asked, 2, 0], 'it has stopped')
})

test('3b. an editor\'s own words are still offered when the slate cannot be drawn again', async (t) => {
  const page = await open(t, 'EDIT')
  clock(t)
  page.write('a', 'A by Ben')
  page.server.role = 'READ'
  seatSays(page.key, 'read')
  await pass(1000)
  page.seen.failDraw = 100
  page.server.role = 'EDIT'
  seatSays(page.key, 'write')
  await pass(120000)
  const last = page.seen.told.at(-1)
  assert.deepEqual([last.what, last.broken, textOf(last.entries[0].slate, 'a')], ['unread', true, 'A by Ben'])
  const notice = unsavedNotice('unread', { key: page.key, ...last })
  assert.match(notice.line2, /until you reload the page\. Download what you wrote last first\. It is also kept/)
  assert.deepEqual([notice.action.label, notice.also.label, notice.stay], ['Download', 'Reload the page', true])
  // what the page showed is back after each try
  assert.deepEqual([page.seen.putBack, page.exported().nodes.map((one) => one.options.text)], [2, ['A by Ben', 'B', 'C']])
})

for (const alone of [true, false]) {
  test(`3b, what was being written on a board's card, ${alone ? 'and nothing else' : 'with a note of the slate'}: its words are offered as well`, async (t) => {
    const page = await open(t, 'EDIT')
    clock(t)
    const { slate: { v2 }, seen, server, key } = page
    let writing = true
    const card = { ...note('card', 'A card'), editor: { isInlineEditing: () => writing, draft: () => ({ text: 'On the card, by Ben' }), cancelInline() { writing = false } } }
    // (a card is the board's: it stands beside the slate's own notes)
    const { nodes, governanceOf } = v2
    v2.governanceOf = (one) => (one === card ? { capabilities: { persist: false } } : governanceOf.call(v2, one))
    v2.nodes = new Proxy(nodes, { get: (own, name) => (name === 'allNodes' ? [...own.allNodes, card] : own[name]) })
    if (!alone) page.write('a', 'A by Ben')
    server.role = 'READ'
    seatSays(key, 'read')
    await pass(1000)
    assert.equal(writing, false)
    v2.nodes = nodes
    seen.failDraw = 100
    server.role = 'EDIT'
    seatSays(key, 'write')
    await pass(120000)
    const last = seen.told.at(-1)
    const words = last.entries.flatMap((entry) => entry.slate.nodes.map((one) => one.options.text))
    assert.deepEqual([last.what, last.broken, words.includes('On the card, by Ben'), words.includes('A by Ben')], ['unread', true, true, !alone])
    assert.match(unsavedNotice('unread', { key, ...last }).line2, /Download what you wrote last first/)
  })
}

test('3c. the same after a quick flip, before they were told anything: the words are offered, and not said to be kept', async (t) => {
  const page = await open(t, 'EDIT')
  clock(t)
  page.write('a', 'A by Ben')
  page.seen.failDraw = 100
  seatSays(page.key, 'read')
  seatSays(page.key, 'write')
  await pass(120000)
  assert.deepEqual(page.seen.told.map((one) => [one.what, one.broken, one.kept, one.entries.length]), [['unread', true, false, 1]])
  seatSays(page.key, 'read')
  seatSays(page.key, 'write')
  await pass(120000)
  assert.deepEqual([page.seen.drawn, page.at.may], [2, false], 'it has stopped, whatever is said later')
  assert.deepEqual(page.seen.told.map((one) => [one.what, one.broken, one.entries.length]), [['unread', true, 1], ['unread', true, 1]], 'made an editor again: said again, with the words')
  assert.equal(textOf(page.seen.told[0].entries[0].slate, 'a'), 'A by Ben')
  assert.doesNotMatch(unsavedNotice('unread', { key: page.key, ...page.seen.told[0] }).line2, /also kept/)
  // Reload, with words held nowhere else: the notice has closed, and the browser still asks first
  const asks = []
  const { addEventListener, removeEventListener } = window
  window.addEventListener = (type) => asks.push(['on', type])
  window.removeEventListener = (type) => asks.push(['off', type])
  t.after(() => { Object.assign(window, { addEventListener, removeEventListener }) })
  const notice = unsavedNotice('unread', { key: page.key, ...page.seen.told[0] })
  notice.onClose()
  try { notice.also.run() } catch { /* jsdom does not load pages */ }
  assert.deepEqual(asks.at(-1), ['on', 'beforeunload'])
  unsavedNotice('unread', { key: page.key, ...page.seen.told[0] }).onClose()
})

test('3d. a drawing fails once and a teammate changes the slate before the second: theirs is the later word, and this person\'s own stays', async (t) => {
  for (const from of ['READ', 'EDIT']) {
    const page = await open(t, from, { room: true })
    const { slate, server, seen, at, key, link } = page
    if (from === 'EDIT') page.write('a', 'A by Ben')
    page.write('b', 'B by Ana, live', 'theirs')
    server.slate.nodes[1].options.text = 'B by Ana, live'
    await slate.v2.nodes.add(note('extra', 'Added by Ana', 700).options)
    editsOf(key).theirs({ type: 'onNodeAdded', data: { id: 'extra' } })
    server.slate.nodes.push(note('extra', 'Added by Ana', 700))
    mock.timers.enable({ apis: ['setTimeout', 'Date'] })
    try {
      seen.failDraw = 1
      if (from === 'EDIT') { server.role = 'READ'; link.role = 'read'; seatSays(key, 'read'); await pass(1000) }
      server.role = 'EDIT'
      link.role = 'write'
      seatSays(key, 'write')
      await pass(3000)
      assert.deepEqual([seen.drawn, at.may], [1, false])
      server.slate.nodes[1].options.text = 'B by Ana, later'
      server.slate.nodes.pop()
      await pass(40000)
    } finally { mock.timers.reset() }
    assert.deepEqual([seen.drawn, at.may], [2, true])
    const { changed, added } = page.save()
    assert.deepEqual([changed, added], [[], []])
    for (const held of [page.exported(), server.slate]) assert.deepEqual(held.nodes.map((one) => one.options.text), [from === 'EDIT' ? 'A by Ben' : 'A', 'B by Ana, later', 'C'])
  }
})

test('3e. the last drawing fails while the right to edit is taken away: given back, they are told', async (t) => {
  const page = await open(t, 'READ')
  const { server, seen, at, key } = page
  clock(t)
  seen.failDraw = 2
  server.role = 'EDIT'
  seatSays(key, 'write')
  await pass(3000)
  const { loadJSON } = page.slate.v2
  seen.failDraw = 0
  page.slate.v2.loadJSON = async () => { seatSays(key, 'read'); throw new Error('the drawing broke') }
  await pass(40000)
  page.slate.v2.loadJSON = loadJSON
  assert.deepEqual([seen.drawn, seen.told.length], [2, 0])
  seatSays(key, 'write')
  assert.deepEqual([at.may, seen.told.map((one) => [one.what, one.broken])], [false, [['unread', true]]])
})

for (const from of ['READ', 'EDIT']) {
  test(`3f. the canvas is taken down while the slate is drawn for an editor (opened with ${from}): nothing is read off it, and the page asks again`, async (t) => {
    const page = await open(t, from)
    const { slate, server, seen, at, key } = page
    clock(t)
    if (from === 'EDIT') { page.write('a', 'A by Ben'); server.role = 'READ'; seatSays(key, 'read'); await pass(5000) }
    const base = slate.saveBase
    const { exportJSON } = slate
    seen.whileDrawing = async () => {
      seen.whileDrawing = null
      // Slate.destroy: marked, then no notes
      slate.v2._destroyed = true
      slate.exportJSON = () => JSON.stringify({ options: slate.options, nodes: [] })
    }
    server.role = 'EDIT'
    seatSays(key, 'write')
    await pass(5000)
    assert.deepEqual([seen.drawn, at.may, slate.saveBase === base, server.saves, seen.back.length], [1, false, true, [], 0])
    slate.v2._destroyed = false
    slate.exportJSON = exportJSON
    await pass(40000)
    assert.deepEqual([seen.drawn, at.may, seen.told.some((one) => one.what === 'unread')], [2, true, false])
    assert.deepEqual(server.slate.nodes.map((one) => one.options.text), [from === 'EDIT' ? 'A by Ben' : 'A', 'B', 'C'])
  })
}

test('4. the role flips back and forth while the slate is read or drawn: one reread; the same role again: none', async (t) => {
  const page = await open(t, 'EDIT', { room: true })
  const { server, seen, at, key } = page
  for (let i = 0; i < 3; i += 1) seatSays(key, 'write')
  await turns()
  assert.deepEqual([seen.drawn, server.asked], [0, 1], 'an editor\'s page told that it may edit does nothing')
  let answerNow
  server.wait = new Promise((resolve) => { answerNow = resolve })
  for (const role of ['read', 'write', 'read', 'write']) { seatSays(key, role); await turns(3) }
  seen.whileDrawing = async () => { seen.whileDrawing = null; seatSays(key, 'read'); seatSays(key, 'write'); await turns(10) }
  answerNow()
  assert.ok(await settle(() => at.may))
  await turns()
  assert.deepEqual([seen.drawn, seen.most, seen.back.length], [1, 1, 1])
  for (let i = 0; i < 3; i += 1) seatSays(key, 'write')
  await turns()
  assert.equal(seen.drawn, 1)
  const viewer = await open(t, 'READ')
  for (let i = 0; i < 3; i += 1) seatSays(viewer.key, 'read')
  await turns()
  assert.deepEqual([viewer.seen.drawn, viewer.server.asked, viewer.at.may], [0, 1, false])
})

for (const [role, access] of [['NONE', null], ['READ', 'read']]) {
  test(`4b. given back, and taken away for good before the page had read the slate again (${role}): told once, with their words kept before the page goes`, async (t) => {
    const page = await open(t, 'EDIT', { room: true })
    const { server, seen, at, key, link } = page
    page.write('a', 'A by Ben')
    kept.length = 0
    // the first word is a slip: the server still lets them edit, so the page begins to come back
    link.role = 'read'
    seatSays(key, 'read')
    await turns()
    assert.deepEqual([at.may, seen.told, server.asked], [false, [], 2])
    server.role = role
    seatSays(key, role === 'NONE' ? 'none' : 'read')
    seatSays(key, role === 'NONE' ? 'none' : 'read')
    assert.ok(await settle(() => seen.left.length))
    await turns()
    assert.deepEqual(seen.told.map((one) => [one.what, one.access, one.kept, one.entries.length]), [['ended', access, true, 1]])
    assert.deepEqual([textOf(kept[0].slate, 'a'), kept.length], ['A by Ben', 1])
    assert.deepEqual(seen.left.map(([how, , before]) => [how, before]), [['lost', 1]])
    assert.deepEqual([at.may, seen.drawn, server.saves.length], [false, 0, 0])
  })
}

test('5. signing in, and joining a workshop: nothing is read again in the middle', async (t) => {
  let signingIn = true
  meteor.Meteor.loggingIn = () => signingIn
  t.after(() => { meteor.Meteor.loggingIn = () => false })
  // a guest who may edit signs in: the connection says less for a moment, then the same again
  const editor = await open(t, 'EDIT')
  for (const role of ['none', 'read', 'write']) seatSays(editor.key, role)
  // a guest who may only view signs in as someone who may edit: once, after they are signed in
  const viewer = await open(t, 'READ')
  viewer.server.role = 'EDIT'
  seatSays(viewer.key, 'write')
  await turns()
  assert.deepEqual([editor.seen.drawn, editor.at.may, viewer.seen.drawn, viewer.server.asked], [0, true, 0, 1])
  signingIn = false
  assert.ok(await settle(() => viewer.at.may, 40000))
  await turns()
  assert.deepEqual([editor.seen.drawn, viewer.seen.drawn], [0, 1])
  // a workshop's visitor is view only until they join, on a page that opened with an editor's copy: joining is not a role change
  const visitor = await open(t, 'EDIT', { workshop: true })
  visitor.at.may = false
  seatSays(visitor.key, 'write')
  visitor.at.may = true
  seatSays(visitor.key, 'write')
  await turns()
  assert.deepEqual([visitor.seen.drawn, visitor.server.asked, visitor.at.may], [0, 1, true])
  const source = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(source, /mayReturn: \(\) => !checkCopy\.current && \(grantedReadOnly\.current \|\| Boolean\(accessLevel\.current\?\.isCommentOnly\)\)/)
  assert.ok(source.indexOf('grantedReadOnly.current = Boolean(accessLevel.current.isReadOnly)') < source.indexOf("kind === 'workshop' && !Meteor.userId()) accessLevel.current.isReadOnly = true"), 'the join rule is not what the sharing grants')
})

test('6. a drawing that breaks: what the page showed is back at once, in its place', async (t) => {
  const page = await open(t, 'EDIT', { room: true })
  const { slate, seen, at, key, link } = page
  page.write('a', 'A by Ben')
  lookAway(slate)
  const was = [place(slate), page.exported().nodes.map((one) => one.options.text)]
  link.role = 'read'
  seatSays(key, 'read')
  seen.failDraw = 100
  link.role = 'write'
  seatSays(key, 'write')
  assert.ok(await settle(() => seen.putBack))
  await frames()
  assert.deepEqual([place(slate), page.exported().nodes.map((one) => one.options.text), at.may, slate.v2.undo()], [...was, false, false])
})

test('7. a slow drawing, quick flips, and a teammate\'s newer words on the same note: theirs stay, and nothing is sent twice', async (t) => {
  const page = await open(t, 'EDIT', { room: true })
  const { slate, server, seen, at, key, link } = page
  page.write('a', 'A by Ben')
  // (the page's own save, answered)
  const mine = exportForSave(slate)
  server.slate.nodes[0].options.text = 'A by Ben'
  rememberSaveBase(slate, mine)
  // Ana's later words on it, which this page has not heard
  server.slate.nodes[0].options.text = 'A by Ana, newer'
  const says = (role) => { link.role = role; seatSays(key, role) }
  let drawNow
  seen.whileDrawing = () => new Promise((resolve) => { drawNow = resolve })
  says('read')
  says('write')
  assert.ok(await settle(() => drawNow))
  for (let i = 0; i < 3; i += 1) { says('read'); await turns(5); says('write'); await turns(5) }
  assert.deepEqual([seen.drawn, seen.most, at.may, server.saves.length], [1, 1, false, 0])
  drawNow()
  assert.ok(await settle(() => at.may))
  await turns()
  assert.deepEqual([seen.drawn, seen.back.length, server.saves.length], [1, 1, 0], 'what was saved is not sent again')
  assert.deepEqual([textOf(page.exported(), 'a'), textOf(server.slate, 'a')], ['A by Ana, newer', 'A by Ana, newer'])
  page.write('b', 'B by Ben')
  assert.deepEqual(page.save().changed.map((one) => one.id), ['b'])
})

test('8. a save on its way when the role flips: the slate is read once it is answered, so its answer is not taken for the slate as it is', async (t) => {
  const page = await open(t, 'EDIT')
  const { slate, server, at, key } = page
  page.write('a', 'A by Ben')
  const sent = exportForSave(slate)
  server.slate.nodes[0].options.text = 'A by Ben'
  onTheirWay = true
  t.after(() => { onTheirWay = false })
  seatSays(key, 'read')
  seatSays(key, 'write')
  await turns(100)
  assert.deepEqual([at.may, page.seen.drawn], [false, 0])
  rememberSaveBase(slate, sent)
  onTheirWay = false
  server.slate.nodes[0].options.text = 'A by Ana, newer'
  assert.ok(await settle(() => at.may, 40000))
  await turns()
  assert.deepEqual([page.save().changed, server.saves.length, textOf(server.slate, 'a')], [[], 0, 'A by Ana, newer'])
})

test('9. the slate could not be drawn, and the server says "write" again: the notice they closed does not come back', async (t) => {
  const page = await open(t, 'READ')
  const { seen, key } = page
  clock(t)
  seen.failDraw = 100
  page.server.role = 'EDIT'
  seatSays(key, 'write')
  await pass(120000)
  assert.equal(seen.told.length, 1)
  // (the page subscribes again: the same role is said once more)
  for (let i = 0; i < 3; i += 1) seatSays(key, 'write')
  await pass(120000)
  assert.equal(seen.told.length, 1)
  seatSays(key, 'read')
  seatSays(key, 'write')
  assert.equal(seen.told.length, 2, 'made an editor again: said again')
})

for (const from of ['READ', 'EDIT']) {
  test(`10. what the room says between two drawings is on the second (opened as ${from.toLowerCase()}), and nobody's newer words are taken back`, async (t) => {
    const page = await open(t, from, { room: true })
    const { slate, server, seen, at, key, link } = page
    clock(t)
    if (from === 'EDIT') { page.write('a', 'A by Ben'); page.write('c', 'C by Ben') }
    seen.failDraw = 1
    if (from === 'EDIT') { link.role = 'read'; server.role = 'READ'; seatSays(key, 'read'); await pass(1000) }
    link.role = 'write'
    server.role = 'EDIT'
    seatSays(key, 'write')
    await pass(3000)
    assert.deepEqual([seen.drawn, seen.putBack, at.may], [1, 1, false])
    // Ana, live and not saved yet: another note, and one Ben had written on before her
    page.write('b', 'B by Ana, live', 'theirs')
    page.write('c', 'C by Ana, after Ben', 'theirs')
    slate.v2.nodes.one('b').options.xPos = 260
    await pass(40000)
    assert.deepEqual([seen.drawn, at.may], [2, true])
    assert.deepEqual(page.exported().nodes.map((one) => one.options.text), [from === 'EDIT' ? 'A by Ben' : 'A', 'B by Ana, live', 'C by Ana, after Ben'])
    assert.deepEqual(page.exported().options.styleOriginal, ORIGINAL)
  })
}

for (const from of ['READ', 'EDIT']) {
  test(`10b. the room is lost between two drawings (opened as ${from.toLowerCase()}): what it said last may be old, and the server's word stands`, async (t) => {
    const page = await open(t, from, { room: true })
    const { server, seen, at, key, link } = page
    clock(t)
    if (from === 'EDIT') page.write('a', 'A by Ben')
    seen.failDraw = 1
    if (from === 'EDIT') { link.role = 'read'; server.role = 'READ'; seatSays(key, 'read'); await pass(1000) }
    link.role = 'write'
    server.role = 'EDIT'
    seatSays(key, 'write')
    await pass(3000)
    assert.deepEqual([seen.drawn, at.may], [1, false])
    page.write('b', 'B by Ana, live', 'theirs')
    link.connected = false
    server.slate.nodes[1].options.text = 'B by Ana, saved later'
    await pass(60000)
    assert.deepEqual([seen.drawn, at.may], [2, true])
    assert.deepEqual(page.exported().nodes.map((one) => one.options.text), [from === 'EDIT' ? 'A by Ben' : 'A', 'B by Ana, saved later', 'C'])
    page.save()
    assert.equal(textOf(server.slate, 'b'), 'B by Ana, saved later')
  })
}

// Ana wrote on b, and Ben's page drew it. She took it back while Ben's page could not hear of it. The slate holds what it held before
// she wrote: by the value alone that could be a word of hers not stored yet. The saves that named it tell the two apart.
for (const [what, { room, touches, stays }] of Object.entries({
  'the room is lost': { room: false, touches: [2, 3], stays: false },
  'he is in the room, and both her saves are in': { room: true, touches: [2, 3], stays: false },
  'he is in the room, and her word is on its way to the slate': { room: true, touches: [], stays: true },
})) {
  test(`10c. a teammate's word, drawn here and taken back since (${what}): ${stays ? 'it stays, as hers' : 'the slate as it is stored, and nothing of it is saved'}`, async (t) => {
    const page = await open(t, 'EDIT', { room: true })
    const { slate, server, seen, at, key, link } = page
    clock(t)
    slate.readRevision = 1
    followDrawing(key, slate)
    const hers = { type: 'onNodeTextChanged', data: { id: 'b', text: 'B by Ana' }, clientID: 77, timestamp: Date.now() }
    await slate.v2.collab.handleRemotePackage(hers)
    editsOf(key).theirs(hers)
    await pass(1000)
    assert.equal(textOf(page.exported(), 'b'), 'B by Ana')
    if (!room) link.connected = false
    link.role = 'read'; server.role = 'READ'; seatSays(key, 'read')
    await pass(1000)
    Object.assign(server.slate, { revision: 1 + touches.length, recentTouches: touches.map((revision) => ({ revision, properties: [['b', 'options.text']], fields: [] })) })
    link.role = 'write'; server.role = 'EDIT'; seatSays(key, 'write')
    await pass(60000)
    assert.deepEqual([seen.drawn, at.may], [1, true])
    assert.equal(textOf(page.exported(), 'b'), stays ? 'B by Ana' : 'B')
    if (!stays) assert.deepEqual([page.save()?.changed ?? [], server.saves.flatMap((one) => one.changed)], [[], []])
  })
}
// What the page shows of a teammate's change is not what the slate holds, and nothing else tells it so: it looks once more a little later (looksOnce.mjs).
const heardOfB = async ({ slate, key }, text) => {
  const hers = { type: 'onNodeTextChanged', data: { id: 'b', text }, clientID: 77, timestamp: Date.now() }
  await slate.v2.collab.handleRemotePackage(hers)
  drewChange(slate, hers, false)
}
// (what this person changed, less what a teammate did)
const ownBase = ({ slate, key, exported }) => leftToThem({ slate: exported(), saveBase: slate.saveBase, edits: editsOf(key).stateFor(slate.saveBase, slate.savedExportAt, slate.savedAnswerAt) }).saveBase
// The server's own answer to a page that asks what is stored. `log`: the event log's rows of these saves.
const log = []
const replaced = createReplacedValues({ savesAfter: async (_slate, revision) => log.filter((row) => row.revision > revision && row.stored) })
// (Ana saved b, saying `text`, as revision `revision`)
const sheSaved = (server, revision, text) => {
  Object.assign(server.slate, { revision, recentTouches: [...server.slate.recentTouches ?? [], { revision, properties: [['b', 'options.text']], fields: [] }] })
  log.push({ revision, stored: replaced.storedOf(server.slate._id, Date.now(), [['b', 'options.text']], [{ options: { id: 'b', text } }]) })
}
const watched = (page) => {
  const asked = []
  log.length = 0
  followDrawing(page.key, page.slate)
  followSlate(page.slate, followNotes(page.exported().nodes.map((one) => one.options.id)))
  Object.assign(page.slate.v2.collab, { joined: true, writeToRoom: (pkg) => { page.sent.push(pkg.type) } })
  const stop = watchRoom(page.key, page.slate, async (values, now) => {
    if (now !== true) return { stored: [] }
    asked.push(values)
    if (asked.length <= (page.unanswered ?? 0)) throw new Error('no answer')
    return replaced.answer(page.server.slate, copy(values), true, { mayEdit: true })
  }, async () => null)
  return { asked, stop }
}
test('10d. read again just before a teammate\'s save was stored: the page draws the older words, and theirs as soon as they are stored', async (t) => {
  const page = await open(t, 'EDIT', { room: true })
  const { slate, server, seen, key, link } = page
  clock(t)
  const { asked, stop } = watched(page); t.after(stop)
  slate.readRevision = 1
  // (she undid her "B, first"; the slate has it still)
  await heardOfB(page, 'B by Ana'); await heardOfB(page, 'B')
  await pass(1000)
  link.role = 'read'; server.role = 'READ'; seatSays(key, 'read')
  await pass(1000)
  server.slate.nodes.find((one) => one.options.id === 'b').options.text = 'B, first'
  Object.assign(server.slate, { revision: 2, recentTouches: [{ revision: 2, properties: [['b', 'options.text']], fields: [] }] })
  link.role = 'write'; server.role = 'EDIT'; seatSays(key, 'write')
  await pass(2000)
  assert.deepEqual([seen.drawn, textOf(page.exported(), 'b')], [1, 'B, first'])
  // (nor by the first question: it asks again)
  await pass(5000)
  assert.deepEqual([asked.length, textOf(page.exported(), 'b')], [1, 'B, first'])
  server.slate.nodes.find((one) => one.options.id === 'b').options.text = 'B'
  sheSaved(server, 3, 'B')
  await pass(8000)
  assert.equal(textOf(page.exported(), 'b'), 'B')
  await pass(300000)
  assert.deepEqual([asked.length, page.save()?.changed ?? []], [2, []])
})
for (const [what, { meanwhile = async () => {}, unanswered = 0, came = true, shows, asks = 1, saves = 0 }] of Object.entries({
  'the page still shows it': { shows: 'B, stored' },
  'the server does not answer at first': { unanswered: 2, asks: 3, shows: 'B, stored' },
  'this person has written there since': { meanwhile: async (page) => page.write('b', 'B, mine'), shows: 'B, mine', asks: 0, saves: 1 },
  'a teammate has written there since': { meanwhile: (page) => heardOfB(page, 'B by Ana, later'), shows: 'B by Ana, later', asks: 0 },
  'a version was put back since': { meanwhile: async ({ slate }) => { slate.saveBase.options.collabBaseline = JSON.stringify({ id: 's', t: Date.now(), c: 0, k: 'restored', all: Date.now() }) }, shows: 'B by Ana', asks: 0 },
  'the slate holds something newer still by then': { meanwhile: async ({ server }) => { server.slate.nodes.find((one) => one.options.id === 'b').options.text = 'B, later still' }, shows: 'B, later still' },
  'her own word is still on its way to the slate': { came: false, shows: 'B by Ana', asks: 2 },
  'it is stored a little later': { came: false, meanwhile: async (page) => { await pass(6000); Object.assign(page.server.slate.nodes.find((one) => one.options.id === 'b').options, { text: 'B by Ana' }); sheSaved(page.server, 3, 'B by Ana') }, shows: 'B by Ana', asks: 2 },
  'the slate holds the same by then': { meanwhile: async ({ server }) => { server.slate.nodes.find((one) => one.options.id === 'b').options.text = 'B by Ana' }, shows: 'B by Ana' },
})) test(`10e. a save passed a teammate's words on, and the slate held others (${what})`, async (t) => {
  const page = await open(t, 'EDIT', { room: true })
  const { slate, server, sent } = page
  clock(t)
  Object.assign(page, { unanswered })
  const { asked, stop } = watched(page); t.after(stop)
  await heardOfB(page, 'B by Ana')
  await pass(500)
  if (came) sheSaved(server, 2, 'B by Ana')
  server.slate.nodes.find((one) => one.options.id === 'b').options.text = 'B, stored'
  const patch = savePatch(slate.saveBase, page.exported())
  assert.deepEqual(patch.changed.map(({ id, paths }) => [id, paths]), [['b', ['options.text']]])
  slate.savedAnswerAt = Date.now()
  slate.notTaken([{ id: 'b', path: 'options.text', value: '"B, stored"' }], { ...patch, where: [{ id: 'b', path: 'options.text', was: ['"B"'] }] })
  await pass(1000)
  await meanwhile(page)
  await pass(12000)
  assert.deepEqual([textOf(page.exported(), 'b'), asked.length], [shows, asks])
  // (nothing of it is told the room, and none of it is this person's to save)
  assert.deepEqual([sent.filter((type) => type === 'onUndoneStays').length, savePatch(ownBase(page), page.exported()).changed.length], [0, saves])
})
/** The server's real save, on a slate in memory. `save(who, request)`; `core`: what an agent, an import and a restore save by */
function realSaves(board) {
  const get = (at, path) => path.split('.').reduce((v, k) => v?.[k], at)
  const set = (at, path, value) => { const keys = path.split('.'); const last = keys.pop(); keys.reduce((v, k) => (v[k] ??= {}), at)[last] = value }
  const match = (selector) => Object.entries(selector).every(([key, value]) => (get(board, key) ?? null) === (value ?? null))
  const slates = {
    findOne: async (selector) => (match(selector) ? copy(board) : null),
    async updateOne(selector, update) {
      if (!match(selector)) return { matchedCount: 0 }
      for (const [path, value] of Object.entries(update.$set || {})) set(board, path, structuredClone(value))
      for (const [path, value] of Object.entries(update.$inc || {})) set(board, path, (get(board, path) ?? 0) + value)
      for (const [path, { $each, $slice }] of Object.entries(update.$push || {})) set(board, path, [...(get(board, path) || []), ...$each].slice($slice))
      return { matchedCount: 1 }
    },
  }
  const deps = {
    slates, replaced, saveCore: createSlateSaveCore({ slates, events: { insertOne: async (row) => { log.push(row) } } }), denied: () => new Error('denied'),
    access: { find: () => ({ toArray: async () => [{ slateId: board._id, type: 'unlisted', userId: null, accessKey: 'editkey', slateAccessPermissionId: 'EDIT' }] }) },
    guestViews: { findOne: async () => ({ _id: 'receipt' }) }, isTeamAdmin: async () => false, rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, get now() { return Date.now() },
  }
  return { core: deps.saveCore, save: (who, request) => saveNativeSlate(deps, { _id: who, orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] }, copy(request)) }
}
/** Ben's page, in the room and watching it, saving through the server's real save. `theirs(who, text, from, more)`: a teammate's save of b, measured from `from`. */
async function realPage(t) {
  const page = await open(t, 'EDIT', { room: true })
  const { slate, server, key } = page
  clock(t)
  const board = { _id: 's', ...copy(STORED), options: { ...copy(exportForSave(slate).options), isUnlisted: true }, nodes: copy(exportForSave(slate).nodes), orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) }
  Object.defineProperty(server, 'slate', { get: () => board, set() {} })
  const { save, core } = realSaves(board)
  const requests = []
  const { callAsync } = meteor.Meteor
  meteor.Meteor.callAsync = async (name, request) => { if (!request?.slate) return null; requests.push(request); return save('ben', { ...request, routeKey: STORED.shareId }) }
  t.after(() => { meteor.Meteor.callAsync = callAsync })
  slate.saveBase = saveBaseOf(board)
  slate.readRevision = 1
  slate.v2.collab.clientID = 5
  const { asked, stop } = watched(page); t.after(stop)
  const did = (id, change, type, data) => { change(slate.v2.nodes.one(id).options); const pkg = { type, data: data(slate.v2.nodes.one(id).options) }; editsOf(key).mine(pkg); drewChange(slate, pkg, true) }
  return {
    ...page, asked, core, save, board, requests, first: copy(board),
    saves: () => saveSlate({ slate, routeKey: key, hasLocalEdit: true }),
    moves: (id, x) => did(id, (o) => { o.xPos = x; if (o.x !== undefined) o.x = x }, 'onNodesMove', () => ({ nodes: [{ id, x, y: 40 }] })),
    shapes: (id, shape) => did(id, (o) => { o.shape = shape }, 'onNodeShapeChanged', () => ({ id, shape })),
    types: (id, more) => did(id, (o) => { o.text += more }, 'onNodeTextChanged', (o) => ({ id, text: o.text })),
    theirs: (who, text, from = board, more = {}) => {
      const now = copy(from); now.nodes.find((one) => one.options.id === 'b').options.text = text
      return save(who, { slate: now, patch: savePatch(saveBaseOf(from), now), routeKey: STORED.shareId, fields: PAGE_FIELDS, roomTime: Date.now(), asksRevision: true, saveId: `${who}-${Date.now()}`, ...more })
    },
  }
}
// (offline-reviewer's case) The room keeps the last word said, the slate the last one saved. Ana's line to the server is away for a while.
for (const late of [2000, 8000, 30000]) test(`10g. Cy and Ana write on b at once, his is stored and hers ${late / 1000} s later: a page that heard hers goes on showing it, and what is typed there goes onto it`, async (t) => {
  const page = await realPage(t)
  const { board, exported, requests } = page
  await heardOfB(page, 'Ana')
  await page.theirs('cy', 'Cy')
  await pass(500)
  page.moves('a', 77)
  await page.saves()
  assert.deepEqual([requests.length, textOf(board, 'b')], [1, 'Cy'])
  const said = Date.now()
  const seen = new Set()
  while (Date.now() - said < late) { await pass(250); seen.add(textOf(exported(), 'b')) } // eslint-disable-line no-await-in-loop
  await page.theirs('ana', 'Ana', page.first)
  assert.equal(textOf(board, 'b'), 'Ana')
  for (let i = 0; i < 60; i += 1) { await pass(250); seen.add(textOf(exported(), 'b')) } // eslint-disable-line no-await-in-loop
  assert.deepEqual([...seen], ['Ana'], 'at no moment his')
  page.types('b', '!')
  await page.saves()
  assert.deepEqual([textOf(exported(), 'b'), textOf(board, 'b')], ['Ana!', 'Ana!'])
})
test('10g. ... and where hers was stored first, and his went over it: his is drawn', async (t) => {
  const page = await realPage(t)
  await heardOfB(page, 'Ana')
  await page.theirs('ana', 'Ana')
  await page.theirs('cy', 'Cy')
  page.moves('a', 77)
  await page.saves()
  assert.equal(textOf(page.exported(), 'b'), 'Ana')
  await pass(8000)
  assert.deepEqual([textOf(page.exported(), 'b'), textOf(page.board, 'b')], ['Cy', 'Cy'])
})
// What reaches the slate with nothing of the live room in it: the page keeps what it heard while it may still come, and asks five times in
// all. The page that said it has closed by then and never saved it: what is stored is drawn, and nobody is told.
const cores = (kind, source) => ({ core, board }) => core.save({ slateId: 's', actor: { kind, userId: 'cy' }, source, build: (current) => ({ set: { nodes: copy(current.nodes).map((one) => (one.options.id === 'b' ? { ...one, options: { ...one.options, text: 'Stored' } } : one)) } }) }).then(() => assert.equal(textOf(board, 'b'), 'Stored'))
for (const [what, stores] of Object.entries({
  'a page open since before this release': (page) => page.theirs('cy', 'Stored', page.board, { roomTime: undefined }),
  'a page that says a time far ahead': (page) => page.theirs('cy', 'Stored', page.board, { roomTime: Date.now() * 2 }),
  'somebody who says they heard her, and stored other words': (page) => page.theirs('cy', 'Stored', page.board, { roomTime: Date.now() + 1000 }),
  'an agent': cores('agent', 'api'),
  'an import': cores('person', 'import'),
  'a recipe': cores('agent', 'recipe'),
  'a version, from the server': cores('person', 'restore'),
})) test(`10i. words stored by ${what}, and the one heard never comes: the page keeps the one heard for three minutes, then draws what is stored`, async (t) => {
  const page = await realPage(t)
  await heardOfB(page, 'Ana')
  await stores(page)
  page.moves('a', 77)
  await page.saves()
  await pass(180000)
  assert.deepEqual([textOf(page.exported(), 'b'), page.asked.length], ['Ana', 4])
  await pass(420000)
  assert.deepEqual([textOf(page.exported(), 'b'), page.asked.length, page.requests.length], ['Stored', 5, 1])
  await pass(600000)
  assert.equal(page.asked.length, 5)
  // (and what is typed there now goes onto the stored words)
  page.types('b', '!')
  await page.saves()
  assert.equal(textOf(page.board, 'b'), 'Stored!')
})
for (const comes of [true, false]) test(`10o. the page that said a word is still in the room: it may save it yet, and is waited for ten minutes longer (${comes ? 'it does' : 'it never does'})`, async (t) => {
  const page = await realPage(t)
  const live = page.slate.v2.collab
  live.getCollabUsers = () => [{ clientID: 77, userName: 'Ana' }]
  await heardOfB(page, 'Ana')
  await page.theirs('cy', 'Cy')
  page.moves('a', 77)
  await page.saves()
  await pass(500000)
  assert.equal(textOf(page.exported(), 'b'), 'Ana')
  if (comes) await page.theirs('ana', 'Ana', page.first)
  await pass(900000)
  assert.deepEqual([textOf(page.exported(), 'b'), textOf(page.board, 'b')], comes ? ['Ana', 'Ana'] : ['Cy', 'Cy'])
  const { length } = page.asked
  assert.ok(length <= 10, `${length} questions`)
  await pass(900000)
  assert.equal(page.asked.length, length)
})
test('10p. ... and somebody has typed onto that word: it is theirs by now, saved with it, and nothing is drawn over it', async (t) => {
  const page = await realPage(t)
  await heardOfB(page, 'Ana')
  await page.theirs('cy', 'Cy')
  page.moves('a', 77)
  await page.saves()
  page.types('b', '!')
  await page.saves()
  await pass(900000)
  assert.deepEqual([textOf(page.exported(), 'b'), textOf(page.board, 'b')], ['Ana!', 'Ana!'])
})
test('10i. ... and an agent\'s, after hers had come: the agent\'s are drawn', async (t) => {
  const page = await realPage(t)
  await heardOfB(page, 'Ana')
  await page.theirs('ana', 'Ana')
  await cores('agent', 'api')(page)
  page.moves('a', 77)
  await page.saves()
  await pass(8000)
  assert.equal(textOf(page.exported(), 'b'), 'Stored')
})
// (offline-reviewer's gap) her x is stored and Cy's word over it; before the page asks she says y, and x again, and her line is slow.
test('10j. a word said again since is not taken for the one that came before', async (t) => {
  const page = await realPage(t)
  const { asked, exported } = page
  await heardOfB(page, 'x'); await page.theirs('ana', 'x')
  await page.theirs('cy', 'Cy')
  page.moves('a', 77)
  await page.saves()
  await pass(3000)
  await heardOfB(page, 'y'); await pass(300); await heardOfB(page, 'x')
  await pass(12000)
  assert.deepEqual([textOf(exported(), 'b'), asked.length > 0], ['x', true])
  await page.theirs('ana', 'x')
  await pass(300)
  await page.theirs('cy', 'z')
  await pass(300000)
  assert.equal(textOf(exported(), 'b'), 'z')
})
test('10k. words typed on: the half that was heard is never stored by itself, the whole is, and drawn', async (t) => {
  const page = await realPage(t)
  await heardOfB(page, 'Ana wri')
  await page.theirs('ana', 'Ana writes')
  page.moves('a', 77)
  await page.saves()
  assert.equal(textOf(page.exported(), 'b'), 'Ana wri')
  await pass(8000)
  assert.deepEqual([textOf(page.exported(), 'b'), textOf(page.board, 'b')], ['Ana writes', 'Ana writes'])
})
test('10l. a page asleep for ten minutes: it asks as it wakes, and draws what is newer by then', async (t) => {
  const page = await realPage(t)
  await heardOfB(page, 'Ana')
  await page.theirs('cy', 'Cy')
  page.moves('a', 77)
  await page.saves()
  await pass(300)
  await page.theirs('ana', 'Ana', page.first)
  await page.theirs('cy', 'Cy, after her')
  mock.timers.tick(600000)
  await pass(1000)
  assert.deepEqual([textOf(page.exported(), 'b'), page.asked.length], ['Cy, after her', 1])
})
// (round 968) Two move one note at once: hers, a moment older, is drawn over his here; her page has taken his, and that is what is stored.
test('10n. an older change that crossed this person\'s newer one is drawn over it: the page asks for the newer, and shows it once it is stored', async (t) => {
  const page = await realPage(t)
  const { board, exported, slate } = page
  const at = () => exported().nodes.find((one) => one.options.id === 'b').options.xPos
  const before = Date.now()
  await pass(250)
  page.moves('b', 1002)
  const hers = { type: 'onNodesMove', data: { nodes: [{ id: 'b', x: 1001, y: 40 }] }, clientID: 77, timestamp: before }
  await slate.v2.collab.handleRemotePackage(hers); drewChange(slate, hers, false)
  assert.equal(at(), 1001)
  const now = copy(page.first); Object.assign(now.nodes.find((one) => one.options.id === 'b').options, { x: 1002, xPos: 1002 })
  await page.save('ana', { slate: now, patch: savePatch(saveBaseOf(page.first), now), routeKey: STORED.shareId, fields: PAGE_FIELDS, roomTime: Date.now(), asksRevision: true, saveId: 'ana-place' })
  await page.saves()
  await pass(8000)
  assert.deepEqual([at(), board.nodes.find((one) => one.options.id === 'b').options.xPos], [1002, 1002])
})
test('10n2. the same of a shape, which the room says by another name than the slate stores it under', async (t) => {
  const page = await realPage(t)
  const { board, exported, slate } = page
  const shapeOf = (one) => one.options.shape ?? one.options.shapeHint
  const at = () => shapeOf(exported().nodes.find((one) => one.options.id === 'b'))
  const before = Date.now()
  await pass(250)
  page.shapes('b', 'ellipse')
  const hers = { type: 'onNodeShapeChanged', data: { id: 'b', shape: 'diamond' }, clientID: 77, timestamp: before }
  await slate.v2.collab.handleRemotePackage(hers); drewChange(slate, hers, false)
  assert.equal(at(), 'diamond')
  const now = copy(page.first); now.nodes.find((one) => one.options.id === 'b').options.shape = 'ellipse'
  await page.save('ana', { slate: now, patch: savePatch(saveBaseOf(page.first), now), routeKey: STORED.shareId, fields: PAGE_FIELDS, roomTime: Date.now(), asksRevision: true, saveId: 'ana-shape' })
  await page.saves()
  await pass(8000)
  assert.deepEqual([at(), shapeOf(board.nodes.find((one) => one.options.id === 'b'))], ['ellipse', 'ellipse'])
})
test('10m. twenty things to look at one after another are one look; and three hundred pages of a slate spread theirs', async (t) => {
  const page = await realPage(t)
  await heardOfB(page, 'Ana')
  for (let i = 0; i < 20; i += 1) { await page.theirs('cy', `Cy ${i}`, page.board, { roomTime: undefined }); page.moves('a', 100 + i); await page.saves(); await pass(500) } // eslint-disable-line no-await-in-loop
  await pass(600000)
  assert.deepEqual([textOf(page.exported(), 'b'), page.asked.length <= 7], ['Cy 19', true], `${page.asked.length}`)
  const { looksOnce } = await import('../web/app/imports/api/client/looksOnce.mjs')
  const board = JSON.stringify({ options: {}, nodes: [note('b', 'Ana')] })
  const at = []
  const began = Date.now()
  for (let i = 0; i < 300; i += 1) {
    const looks = [{ id: 'b', path: 'options.text', value: '"Ana"', said: '"Ana"' }]
    looksOnce({ exportJSON: () => board, saveBase: saveBaseOf(JSON.parse(board)) }, { more: () => looks.splice(0), heard: (all) => all.map((one) => ({ ...one, heard: 1 })), people: () => 300, stopped: () => false,
      ask: async () => { at.push(Math.floor((Date.now() - began) / 1000)); return { now: [{ id: 'b', path: 'options.text', value: 'null' }] } } })
  }
  await pass(300000)
  const most = Math.max(...Object.values(Object.groupBy(at, (second) => second)).map((all) => all.length))
  assert.equal(at.length, 1500)
  assert.ok(most <= 45, `${most} questions in one second`)
})
// (the lead's case) Ana wrote on b, took it back and wrote again; her third is on its way as Ben's page reads the slate again. Then he types there.
test('10h. a teammate\'s third change of a note, not stored as the page was read again: what is typed after it goes onto her newest words', async (t) => {
  const page = await realPage(t)
  const { board, exported, link, server, key } = page
  for (const text of ['B by Ana', 'B', 'B by Ana, again']) { await heardOfB(page, text); await pass(300) } // eslint-disable-line no-await-in-loop
  link.role = 'read'; server.role = 'READ'; seatSays(key, 'read')
  await pass(1000)
  await page.theirs('ana', 'B by Ana'); await page.theirs('ana', 'B')
  link.role = 'write'; server.role = 'EDIT'; seatSays(key, 'write')
  await pass(3000)
  assert.equal(textOf(exported(), 'b'), 'B by Ana, again')
  await page.theirs('ana', 'B by Ana, again')
  page.types('b', '!')
  await page.saves()
  await pass(20000)
  assert.deepEqual([textOf(exported(), 'b'), textOf(board, 'b')], ['B by Ana, again!', 'B by Ana, again!'])
})
// (round 2933) The page's save base does not have a note a teammate just added, so nothing there said that it went.
for (const [who, stays] of [['this person', false], ['a teammate', true]]) test(`10f. a teammate's new note, taken away by ${who} just before the right to edit went, and that right is back: ${stays ? 'it stays off the page, and that is not said for them' : 'it goes from the slate, too'}`, async (t) => {
  const page = await open(t, 'EDIT', { room: true })
  const { slate, server, seen, at, key, link } = page
  clock(t)
  const { stop } = watched(page); t.after(stop)
  const added = note('n', 'New by Ana', 400)
  const says = (pkg) => ({ clientID: 77, timestamp: Date.now(), ...pkg })
  const live = slate.v2.collab
  await live.handleRemotePackage(says({ type: 'onNodeAdded', data: { id: 'n', nodeOptions: added.options } }))
  await pass(300)
  assert.ok(page.exported().nodes.some((one) => one.options.id === 'n'))
  server.slate.nodes.push(copy(added))
  Object.assign(server.slate, { revision: 2, recentTouches: [{ revision: 2, properties: [['n', '*']], fields: [] }] })
  const gone = says({ type: 'onNodeDeleted', data: { id: 'n' } })
  if (stays) await live.handleRemotePackage(gone)
  else { slate.v2.removeNode('n'); editsOf(key).mine({ type: 'onNodeDeleted', data: { id: 'n' } }) }
  await pass(200)
  assert.ok(!page.exported().nodes.some((one) => one.options.id === 'n'))
  link.role = 'read'; server.role = 'READ'; seatSays(key, 'read')
  await pass(1000)
  link.role = 'write'; server.role = 'EDIT'; seatSays(key, 'write')
  await pass(20000)
  assert.deepEqual([seen.drawn, at.may], [1, true])
  assert.deepEqual([page.exported(), server.slate].map(({ nodes }) => nodes.some((one) => one.options.id === 'n')), [false, stays])
})
test('11. notes that cannot be named one by one: the second drawing is of the page as it is by then', async (t) => {
  const page = await open(t, 'EDIT', { room: true })
  const { slate, server, seen, key, link } = page
  clock(t)
  const exportJSON = slate.exportJSON.bind(slate)
  slate.exportJSON = () => { const json = JSON.parse(exportJSON()); json.nodes.push({ ...json.nodes.at(-1) }); return JSON.stringify(json) }
  seen.failDraw = 1
  link.role = 'read'
  server.role = 'READ'
  seatSays(key, 'read')
  await pass(1000)
  link.role = 'write'
  server.role = 'EDIT'
  seatSays(key, 'write')
  await pass(3000)
  assert.equal(seen.drawn, 1)
  page.write('b', 'B by Ana, later', 'theirs')
  await pass(20000)
  assert.equal(seen.drawn, 2)
  assert.equal(textOf(page.exported(), 'b'), 'B by Ana, later')
})

// What is offered at a lost role is theirs, as it was then (owner's lead, 2026-12-28): never a note the board keeps back, nor what came after
for (const how of ['by the live room', 'by an agent\'s run that is still being drawn']) test(`13. what arrives after the role is gone, ${how}, is in no copy, no download and not in Copy my words`, async (t) => {
  const { copyOfWords } = await import('../web/app/imports/api/common/own-words.mjs')
  const { waitingAsText } = await import('../web/app/imports/api/common/offline-slates.mjs')
  const page = await open(t, 'EDIT')
  const { slate, server, seen, key } = page
  page.write('a', 'A by Ben')
  slate.v2.nodes.one('c').editor.startInline()
  document.querySelector('.sb-inline-editor').textContent = 'C, Ben is still writing'
  // the server takes its time: meanwhile the slate goes on
  let answerNow
  server.wait = new Promise((resolve) => { answerNow = resolve })
  server.role = 'READ'
  seatSays(key, 'read')
  await tick()
  const room = how.startsWith('by the live')
  await slate.v2.nodes.add(note('late', 'Late: the price is secret', 900).options)
  slate.v2.nodes.one('b').options.text = 'Late: B reworded'
  slate.v2.nodes.one('a').options.text = 'Late: A reworded'
  slate.v2.nodes.one('a').options.link = { type: 'externalPage', data: 'https://late.example' }
  if (room) {
    editsOf(key).theirs({ type: 'onNodeAdded', data: { id: 'late', nodeOptions: { id: 'late', text: 'Late: the price is secret' } } })
    for (const id of ['a', 'b']) editsOf(key).theirs({ type: 'onNodeTextChanged', data: { id, text: slate.v2.nodes.one(id).options.text } })
  }
  answerNow()
  assert.ok(await settle(() => seen.told.length))
  const [{ entries, writing, access }] = seen.told
  assert.deepEqual([writing, access], ['C, Ben is still writing', 'read'])
  const made = JSON.stringify(copyOfWords(entries, { id: 'n', shareId: 'n' })), file = waitingAsText(entries)
  for (const [name, all] of [['the copy', made], ['the download', file]]) {
    assert.match(all, /A by Ben/, name)
    assert.match(all, /C, Ben is still writing/, name)
    assert.doesNotMatch(all, /late/i, `${name}: ${all}`)
  }
  const notice = unsavedNotice('ended', { key, entries, access, writing })
  assert.deepEqual([notice.main, notice.action.label, [notice.also, notice.more].map(({ label }) => label)], [true, 'Copy my words', ['Save a copy to My slates', 'Download']])
  assert.equal(unsavedNotice('ended', { key, entries, access }).action.label, 'Save a copy to My slates', 'nobody was writing: as before')
})

test('words in a notice stay up whatever is said after it, until this opening of the slate can be edited again or they are closed', () => {
  const entries = [{ slate: { options: {}, nodes: [note('a', 'only here', 0)] }, saveBase: saveBaseOf({ options: {}, nodes: [] }), at: 1 }]
  const said = (...all) => all.reduce(nextNotice, { shown: { visible: false }, line: [] })
  const texts = ({ shown, line }) => [shown, ...line].map((one) => one.text)
  const of = (on) => (what, more) => unsavedNotice(what, { key: 'k', on, ...more })
  const [first, later] = [of('k 1'), of('k 2')]
  const ended = first('ended', { entries, access: 'read' }), refused = later('refused', { entries, why: 'part' })
  assert.deepEqual([ended.holds, refused.holds, later('unmade', { entries, reason: 'No.' }).holds, first('back', { entries }).holds], [true, true, true, true])
  assert.deepEqual(texts(said(ended, { visible: true, text: 'Link copied' })), ['You can now only view this slate.', 'Link copied'])
  assert.deepEqual(texts(said(ended, first('ended', { entries, access: null }))), ['You no longer have access to this slate.'], 'the same words, said again: once')
  assert.deepEqual(texts(said(ended, first('back', { saved: true }))), ['You can edit this slate again.'], 'their notes are saved: settled')
  assert.deepEqual(texts(said(ended, later('back', { first: true }))), ['You can now only view this slate.', 'You can now edit this slate.'], 'another opening has not saved them')
  assert.deepEqual(texts(said(ended, refused)).length, 2)
  const card = first('back', { entries })
  assert.deepEqual([texts(said(ended, card)).length, texts(said(ended, card, first('ended', { entries, access: 'read' }))).length], [1, 2], 'a card\'s words are in this notice alone: the next end of the right leaves them up')
  assert.deepEqual(texts(said(refused, first('waiting', { kept: true }), first('saved'))), [refused.text, 'All changes saved.'], 'what is no longer so is not said later')
})

test('words held nowhere else in two notices: the browser asks before the page closes until both are answered', (t) => {
  const on = new Set()
  const { addEventListener, removeEventListener } = window
  window.addEventListener = (type) => on.add(type)
  window.removeEventListener = (type) => on.delete(type)
  t.after(() => { Object.assign(window, { addEventListener, removeEventListener }) })
  const entries = (text) => [{ slate: { options: {}, nodes: [note('a', text, 0)] }, saveBase: saveBaseOf({ options: {}, nodes: [] }), at: 1 }]
  const asks = () => on.has('beforeunload')
  const [ended, refused] = [unsavedNotice('ended', { key: 'k', entries: entries('one'), kept: false }), unsavedNotice('refused', { key: 'k', entries: entries('two'), kept: false })]
  ended.onClose(); assert.equal(asks(), true, 'the second is still offered')
  refused.onClose(); assert.equal(asks(), false)
  unsavedNotice('ended', { key: 'k', entries: entries('one'), kept: false }); assert.equal(asks(), true)
  unsavedNotice('back', { key: 'k', saved: true }); assert.equal(asks(), false, 'saved after all')
})

test('signed out before they are told: the words are still theirs, and the next one who signs in does not see them', async (t) => {
  const was = { ...meteor.Meteor }
  t.after(() => Object.assign(meteor.Meteor, { user: was.user, userId: was.userId }))
  const here = (id, isAnonymous = false) => Object.assign(meteor.Meteor, { userId: () => id, user: () => (id ? { _id: id, isAnonymous } : null) })
  const entries = [{ slate: { options: {}, nodes: [note('a', 'only here', 0)] }, saveBase: saveBaseOf({ options: {}, nodes: [] }), at: 1 }]
  const ended = (key) => unsavedNotice('ended', { key, entries, kept: false })
  const said = (...all) => all.reduce(nextNotice, { shown: { visible: false }, line: [] }).shown.visible
  here('student-1'); rememberLoaded({ key: 'class', slate: { options: {}, nodes: [] } }); here(null)
  assert.equal(ended('class').of, 'student-1')
  assert.deepEqual([said({ by: 'student-1' }, ended('class')), said({ by: 'student-1' }, ended('class'), { by: 'student-2' })], [true, false])
  here('student-2')
  assert.equal(said({ by: 'student-2' }, ended('class')), false, 'told once the next one is here: not shown at all')
  // signed out by themselves, and a guest came after them before it is told
  const { cameBack, leavesHere } = await import('../web/app/imports/api/common/left-here.mjs')
  leavesHere('student-1'); here('a-guest', true)
  assert.equal(said({ by: 'nobody' }, { by: null }, ended('class')), false, 'nobody else is shown them')
  cameBack('student-1')
  assert.equal(said({ by: 'nobody' }, { by: null }, ended('class')), true, 'a session that only ended')
  // a guest's own words go along with them into their account
  here('guest', true); rememberLoaded({ key: 'guest', slate: { options: {}, nodes: [] } })
  assert.equal(ended('guest').of, null)
})
