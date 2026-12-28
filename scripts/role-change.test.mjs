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
meteor.mock('imports/api/client/offlineDevice', { setLeavingAsks() {}, deviceSlates: device, deviceUserId: () => 'ben', forgetOwnName() {}, getOpenPage: () => null, setOpenPage() {}, hasIndexedDB: () => true, signingOut: () => false })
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
const { editsOf, saveUnsaved, seatSays, unsavedNotice } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { exportForSave, rememberSaveBase } = await import('../web/app/imports/api/client/saveSlateLite.js')
const { mirrorLoadedOptions } = await import('../web/app/imports/api/client/slate-load-slices.mjs')
const { openAnswerFor } = await import('../web/app/imports/api/common/makers-words.mjs')
const { NOT_FOR_READERS, slateAgain } = await import('../web/app/imports/api/common/role-change.mjs')
const { applySavePatch, saveBaseOf, savePatch } = await import('../web/app/imports/api/common/slate-save-patch.mjs')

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
