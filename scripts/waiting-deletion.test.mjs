// A deletion that had to wait, because the right to edit was gone for a moment, on a real page and with the server's real save
// (own-words.mjs withUndone, server/replaced-values.mjs whereStands). Several people and other ways of waiting: waited-deletion.test.mjs.
// The page here is the real engine on a stand-in browser, and the server a stand-in that answers and stores as ours does.
// Run: node --import ./scripts/one-engine.mjs --test scripts/waiting-deletion.test.mjs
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
const { editsOf, followDrawing, rememberLoaded, saveUnsaved, seatSays, unsavedNotice } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { nextNotice } = await import('../web/app/imports/ui/jotai/notices.mjs')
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
      if (server.saveReal) return server.saveReal()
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


const clock = (t) => { mock.timers.enable({ apis: ['setTimeout', 'Date'] }); t.after(() => mock.timers.reset()) }
const pass = async (ms) => { for (let left = ms; left > 0; left -= 250) { mock.timers.tick(250); for (let i = 0; i < 12; i += 1) await tick() } }
const oc = await import('../web/app/imports/api/client/offlineCanvas.js')
const sl = await import('../web/app/imports/api/client/saveSlateLite.js')
const { PAGE_FIELDS } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { saveNativeSlate } = await import('../web/app/server/methods/native-slate-save.mjs')
const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
/** The real save of the server on a slate in memory. */
function stored(board) {
  const get = (at, path) => path.split('.').reduce((v, k) => v?.[k], at)
  const set = (at, path, value) => { const keys = path.split('.'); const last = keys.pop(); keys.reduce((v, k) => (v[k] ??= {}), at)[last] = value }
  const match = (selector) => Object.entries(selector).every(([key, value]) => (get(board, key) ?? null) === (value ?? null))
  const slates = {
    async findOne(selector) { return match(selector) ? copy(board) : null },
    async updateOne(selector, update) {
      if (!match(selector)) return { matchedCount: 0 }
      for (const [path, value] of Object.entries(update.$set || {})) set(board, path, structuredClone(value))
      for (const [path, value] of Object.entries(update.$inc || {})) set(board, path, (get(board, path) ?? 0) + value)
      for (const [path, { $each, $slice }] of Object.entries(update.$push || {})) set(board, path, [...(get(board, path) || []), ...$each].slice($slice))
      return { matchedCount: 1 }
    },
    async insertOne() { throw new Error('unexpected insert') },
  }
  const keptFor = []
  const saveCore = createSlateSaveCore({ slates, events: { insertOne: async () => {} } })
  const deps = {
    slates, saveCore, denied: () => new Error('denied'), keepFor: async (slate, ids) => { keptFor.push(...ids.map((id) => textOf(slate, id))); return ids },
    access: { find: () => ({ toArray: async () => [{ slateId: board._id, type: 'unlisted', userId: null, accessKey: 'editkey', slateAccessPermissionId: 'EDIT' }] }) },
    guestViews: { findOne: async () => ({ _id: 'receipt' }) }, isTeamAdmin: async () => false, rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, get now() { return Date.now() },
  }
  const user = (id) => ({ _id: id, orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] })
  return { board, keptFor, save: (id, request) => saveNativeSlate(deps, user(id), copy(request)) }
}
const EDITS = {
  'types a letter': { types: 'onNodeTextChanged', change: (o) => { o.text = `${o.text}!` }, data: (o) => ({ id: 'b', text: o.text }) },
  moves: { types: 'onNodesMove', change: (o) => { o.xPos = 333; if (o.x !== undefined) o.x = 333 }, data: () => ({ nodes: [{ id: 'b', x: 333, y: 40 }] }) },
  colors: { types: 'onNodeColorChanged', change: (o) => { o.backgroundColor = '#ff0000' }, data: () => ({ id: 'b', color: '#ff0000', opacity: 1 }) },
}

const { STAYED_SENTENCE, UNDO_LEFT } = await import('../web/app/imports/api/common/undone-notes.mjs')
const { followNotes } = await import('../web/app/imports/api/common/came-back.mjs')
const WORDS = 'and much more, by Ana'
// A deletion that had to wait (the right to edit was gone) gives way to words somebody else has stored in that note meanwhile: the note
// stays with them, and whoever deleted it is told. Without new words it counts, also where the note was moved. A deletion with the right
// never gone goes over them: they are kept for who wrote them, and the one who deleted is told.
for (const which of ['a new note', 'an older note']) for (const right of ['she loses the right for a moment', 'she keeps the right']) for (const meanwhile of ['nothing', 'Ana writes more in it', 'Ana moves it']) {
  test(`a deletion of ${which}, ${right}, meanwhile: ${meanwhile}`, async (t) => {
    const page = await open(t, 'EDIT', { room: true })
    const { slate, server, seen, at, key, link } = page
    clock(t)
    // (the quiet line that says why a note stayed goes to the canvas as an event)
    const lines = []
    const line = ({ detail }) => { if (detail.slate === slate) lines.push(detail.text) }
    window.addEventListener(UNDO_LEFT, line); t.after(() => window.removeEventListener(UNDO_LEFT, line))
    const { log } = console; t.after(() => { console.log = log }); console.log = () => {}
    const srv = stored({ _id: 's', ...copy(STORED), options: { ...copy(exportForSave(slate).options), isUnlisted: true }, nodes: copy(exportForSave(slate).nodes), orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) })
    Object.defineProperty(server, 'slate', { get: () => srv.board, set() {} })
    const failed = []; const answers = []; const sent = []
    const { callAsync } = meteor.Meteor
    meteor.Meteor.callAsync = async (name, request) => { if (!request?.slate) return null; sent.push({ removed: request.patch?.removed, added: request.patch?.added?.length }); try { const said = await srv.save('ben', { ...request, routeKey: STORED.shareId }); answers.push(said); return said } catch (error) { failed.push(`${error?.message}`); throw error } }
    t.after(() => { meteor.Meteor.callAsync = callAsync })
    server.saveReal = () => sl.default({ slate, routeKey: key, hasLocalEdit: true })
    slate.saveBase = saveBaseOf(srv.board)
    slate.readRevision = 1
    oc.followDrawing?.(key, slate)
    sl.followSlate?.(slate, followNotes(page.exported().nodes.map((one) => one.options.id)))
    const ana = async (change) => { const now = copy(srv.board); const base = saveBaseOf(srv.board); change(now); await srv.save('ana', { slate: now, patch: savePatch(base, now), routeKey: STORED.shareId, fields: PAGE_FIELDS, asksRevision: true, saveId: `ana-${Math.random()}` }) }
    const id = which === 'a new note' ? 'n' : 'b'
    if (id === 'n') {
      const added = note('n', 'New by Ana', 400)
      const pkg = { clientID: 77, timestamp: Date.now(), type: 'onNodeAdded', data: { id: 'n', nodeOptions: added.options } }
      await slate.v2.collab.handleRemotePackage(pkg); editsOf(key).theirs(copy(pkg)); sl.drewChange(slate, copy(pkg), false)
      await pass(300)
      await ana((now) => { now.nodes.push(copy(added)) })
    }
    slate.v2.removeNode(id)
    const gone = { type: 'onNodeDeleted', data: { id } }
    editsOf(key).mine(gone); sl.drewChange(slate, gone, true)
    await pass(250)
    const loses = right.includes('loses')
    if (loses) { link.role = 'read'; server.role = 'READ'; seatSays(key, 'read'); await pass(1000) }
    if (meanwhile !== 'nothing') await ana((now) => { const o = now.nodes.find((one) => one.options.id === id).options; if (meanwhile.includes('writes')) o.text = WORDS; else { o.xPos = 555; o.x = 555 } })
    if (loses) { link.role = 'write'; server.role = 'EDIT'; seatSays(key, 'write') }
    await pass(1500)
    const soon = textOf(page.exported(), id) ?? null
    if (!loses) await server.saveReal().catch(() => {})
    await pass(20000)
    const now = [page.exported(), srv.board].map((one) => textOf(one, id) ?? null)
    const writes = meanwhile.includes('writes')
    const says = seen.told.map(({ what }) => what).filter((what) => !['ended', 'back'].includes(what))
    assert.deepEqual(failed, [], 'no save was refused')
    assert.deepEqual(now, loses && writes ? [WORDS, WORDS] : [null, null], 'the page, and the slate')
    assert.deepEqual(lines, loses && writes ? [STAYED_SENTENCE] : [], 'why the note stayed, once')
    if (writes) assert.ok(says.length || lines.length, 'they are told')
    else assert.deepEqual(says, [])
    if (writes && !loses) assert.deepEqual(srv.keptFor, [WORDS], 'kept for who wrote them')
  })
}
