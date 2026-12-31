// An earlier version is put back by an agent just as someone gets the right to edit back with a change of theirs on the page:
// at each of 25 moments of that way back both open pages, whoever opens the slate next and the store end with the same slate,
// and what the version replaced of theirs is offered to them, never lost or put back without a word. The page is the app's own
// (offlineCanvas.js, drawRestored.mjs, saveSlateLite.js) and so are the server's restore and save; both pages are in one room
// through the engine's Collab, joined by a relay that behaves as y-websocket does (as in offline-yjs-merge.test.mjs).
import { AsyncLocalStorage } from 'node:async_hooks'
import { after, mock, test as run } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const API = new URL('../web/app/imports/api/', import.meta.url)
const stubs = {
  'meteor/meteor': 'export const Meteor = globalThis.__app.meteor',
  'meteor/random': 'export const Random = { id: () => Math.random().toString(36).slice(2) }',
  'meteor/tracker': 'export const Tracker = globalThis.__app.tracker',
  'meteor/ddp-client': 'export const DDP = { onReconnect() {} }',
  './connectionWatch': 'export const savesWaiting = () => false; export const trackSave = promise => promise',
  './letInAgain': 'export const letInAgain = async () => false',
  './offlineDevice': 'export const { deviceSlates, deviceUserId, forgetOwnName, getOpenPage, hasIndexedDB, setOpenPage, signingOut } = globalThis.__app.device; export const setLeavingAsks = () => {}',
}
let drawsAgain = false
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(API.href)) {
      if (stubs[specifier]) return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true }
      if (specifier.startsWith('.') && !/\.\w+$/.test(specifier)) {
        const url = new URL(`${specifier}.js`, context.parentURL)
        if (existsSync(fileURLToPath(url))) return { url: url.href, format: 'module', shortCircuit: true }
      }
    }
    return next(specifier, context)
  },
})
after(() => hooks.deregister())

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const Y = appRequire('yjs')
const { Awareness } = appRequire('y-protocols/awareness')
const engine = await import(appRequire.resolve('slateboxjs'))
const Collab = engine.Collab ?? engine.default?.Collab
const { memoryBackend, offlineSlates } = await import('../web/app/imports/api/common/offline-slates.mjs')
const { foldIntoBase, saveBaseOf, savePatch } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { leftToThem } = await import('../web/app/imports/api/common/own-words.mjs')

mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1.8e12 })
const deviceSlates = offlineSlates({ backend: memoryBackend() })
const { VERSION_SENTENCE } = await import('../web/app/imports/api/common/undone-notes.mjs')
const saidLater = []
const target = { addEventListener() {}, removeEventListener() {}, dispatchEvent(event) { if (event.type === 'slatebox:undo-left') saidLater.push(event.detail) } }
globalThis.window = target
globalThis.document = { ...target }
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })
let answer = async () => 1
// who is signed in here, and whether as a member
let here = 'ana'
let member = false
globalThis.__app = {
  meteor: { status: () => ({ connected: true, status: 'connected', retryCount: 0 }), userId: () => here, user: () => (member ? { isAnonymous: false } : null), loggingIn: () => false, callAsync: (...args) => answer(...args) },
  tracker: { autorun(fn) { fn(); return { stop() {} } }, nonreactive: fn => fn() },
  device: { deviceSlates, deviceUserId: () => here, forgetOwnName() {}, getOpenPage: () => null, hasIndexedDB: () => true, setOpenPage() {}, signingOut: () => false },
}
const page = await import('../web/app/imports/api/client/offlineCanvas.js')
const { default: saveSlateLite } = await import('../web/app/imports/api/client/saveSlateLite.js')
const settle = async () => { for (let i = 0; i < 80; i += 1) await Promise.resolve() } // eslint-disable-line no-await-in-loop
const pass = async (ms) => { for (let gone = 0; gone < ms; gone += 20) { mock.timers.tick(20); await settle() } } // eslint-disable-line no-await-in-loop

// (the engine only warns where it could not draw what the room says)
const notDrawn = []
const { warn } = console
console.warn = (...said) => { if (/^COLLAB(?:_DEBUG)?: (not applied|not drawn|could not apply|unknown type|no invoker)/i.test(said[0])) notDrawn.push(said); warn(...said) }
after(() => { console.warn = warn; assert.deepEqual(notDrawn, []) })

function relay() {
  const doc = new Y.Doc()
  const pages = new Set()
  const hub = { doc, pages }
  doc.on('update', (update, origin) => { for (const one of pages) if (one !== origin && !one.off && !one.deaf) { if (hub.lag) setTimeout(() => { if (pages.has(one) && !one.off) Y.applyUpdate(one.doc, update, hub) }, hub.lag); else Y.applyUpdate(one.doc, update, hub) } })
  hub.Provider = class {
    constructor(url, room, pageDoc) {
      this.doc = pageDoc
      this.awareness = new Awareness(pageDoc)
      this.listeners = {}
      pageDoc.on('update', (update, origin) => { if (origin !== hub && !this.off) Y.applyUpdate(doc, update, this) })
      pages.add(this)
      Y.applyUpdate(pageDoc, Y.encodeStateAsUpdate(doc), hub)
      this.synced = true
    }

    on(name, listener) {
      if (name === 'status') listener({ status: 'connected' })
      if (name === 'sync' || name === 'synced') listener(true)
    }

    disconnect() {}

    destroy() { this.awareness.destroy(); pages.delete(this) }
  }
  return hub
}

const note = (id, text, xPos = 0) => ({ options: { id, text, xPos, yPos: 0 } })
const REDRAW_MS = 200
let drewChangeOf = () => {}
let drewOwn = () => {}
/** Two slates' differences, as slateboxjs SlateDelta.ts says them. */
const diffOf = (before, now) => {
  const said = (one, other) => ({ set: Object.fromEntries(Object.entries(other).filter(([key, value]) => key !== 'collabBaseline' && JSON.stringify(value) !== JSON.stringify(one[key]))), unset: Object.keys(one).filter(key => !(key in other)) })
  const was = new Map(before.nodes.map(each => [each.options.id, each])), is = new Set(now.nodes.map(each => each.options.id))
  const lines = each => each.relationships?.associations ?? []
  return {
    options: said(before.options, now.options), added: now.nodes.filter(each => !was.has(each.options.id)), removed: [...was.keys()].filter(id => !is.has(id)),
    changed: now.nodes.filter(each => was.has(each.options.id)).map((each) => {
      const old = was.get(each.options.id)
      return { id: each.options.id, ...said(old.options, each.options), links: { set: lines(each).filter(one => !lines(old).some(other => JSON.stringify(other) === JSON.stringify(one))), removed: lines(old).filter(one => !lines(each).some(other => other.id === one.id)).map(one => one.id) } }
    }).filter(({ set, unset, links }) => Object.keys(set).length || unset.length || links.set.length || links.removed.length),
  }
}
/** A page on the slate: its notes, changed by what the room says as the engine changes them. */
function canvas(drawing) {
  const one = id => drawing.nodes.find(each => each.options.id === id)
  let loading = null
  // (a slate drawn whole is merged into the options the page has: slateboxjs Serialization.ts)
  const take = ({ options, ...rest }) => { Object.assign(drawing.options, options); Object.assign(drawing, rest) }
  // (its settings and notes are there at once, their lines once every note is drawn: slateboxjs Serialization.ts)
  const redrawn = (whole) => {
    const lines = new Map(whole.nodes.map(each => [each.options.id, each.relationships]))
    take({ ...whole, nodes: whole.nodes.map(({ relationships, ...each }) => each) })
    return new Promise((done) => { setTimeout(() => { for (const each of drawing.nodes) if (lines.get(each.options.id)) each.relationships ??= lines.get(each.options.id); loading = null; done() }, REDRAW_MS) })
  }
  const invoker = {
    onNodeTextChanged: ({ data }) => { if (one(data.id)) one(data.id).options.text = data.text },
    onNodesMove: ({ data }) => { for (const { id, x, y } of data.nodes) if (one(id)) Object.assign(one(id).options, { xPos: x, yPos: y }) },
    onNodeAdded: ({ data }) => { for (const options of [data.nodeOptions].flat()) if (!one(options.id)) drawing.nodes.push({ options: { ...options } }) },
    onNodeOptionsChanged: ({ data }) => { if (one(data.id)) Object.assign(one(data.id).options, data.options) },
    onNodeDeleted: ({ data }) => { drawing.nodes = drawing.nodes.filter(each => each.options.id !== data.id) },
    addRelationship: ({ data }) => {
      const parent = one(data.parentId)
      if (!parent) return
      parent.relationships ??= { associations: [] }
      if (!parent.relationships.associations.some(line_ => line_.id === data.id)) parent.relationships.associations.push({ ...data })
    },
    // (a whole slate takes time to draw; what the room says meanwhile waits for it, Slate.holdUntilLoaded)
    onSlateReplaced: ({ data }) => {
      slate.redrawing?.()
      if (loading) slate.twice += 1
      const whole = JSON.parse(data.snapshot)
      loading = redrawn(whole)
      return loading
    },
  }
  // (the slate as the undo history keeps it: without the listeners in its options, and never an error, slateboxjs UndoRedo.ts beforeRemote)
  const whole = () => { const { events, ...options } = drawing.options; return structuredClone({ ...drawing, options }) }
  let quiet = 0
  for (const [type, draws] of Object.entries(invoker)) invoker[type] = (pkg) => { if (!quiet) drewChangeOf(slate, { ...pkg, type }); return draws(pkg) }
  const slate = {
    nodes: { get allNodes() { return drawing.nodes }, one },
    options: drawing.options, invoker, shareId: drawing.shareId, exportJSON: () => JSON.stringify(drawing), whenBuilt: () => loading,
    ownStep: change => { slate.steps = (slate.steps ?? 0) + 1; return slate.mine(change) }, broadcast: (type, data) => { slate.tells = (slate.tells ?? 0) + 1; slate.collab.send({ type, data }) },
    // (as Canvas.jsx hears of all its page sends: slateboxjs Collab.ts send. Every story saves its people's own changes itself;
    // what a page sends of a version, and where the engine asks for one more save, it saves half a second later)
    emitSlateChange: (type, data) => { slate.collab.noteHostChange(type); drewOwn(slate, { type, data }); if (data.action === 'superseded') slate.onTold?.() },
    // (a change nobody on this page made is told as someone else's, as Canvas.jsx tells it)
    mine: (change) => { quiet += 1; try { return change() } finally { quiet -= 1 } }, othersChange: change => Promise.resolve(slate.mine(change)),
    // (what a step changed goes with it by name, slateboxjs UndoRedo.ts changesSince)
    undoRedo: { beforeRemote: () => whole(), changesSince: (was, now = whole()) => slate.collab.nameChanges?.(diffOf(was, now), was, now), absorbRemote() {} },
    beginRemoteApply() {}, endRemoteApply() {}, recordUndoFor() {}, getZoom: () => 1,
  }
  slate.twice = 0 // (whole slates drawn while another was)
  slate.text = id => one(id)?.options.text
  slate.loadJSON = (json) => {
    loading = redrawn(JSON.parse(json))
    return loading
  }
  slate.join = async (hub) => {
    slate.options.events = { onInitCollaboration: async () => ({ websocketUrl: 'ws://relay.test', userName: 'x' }) }
    slate.collab = new Collab(slate, { Y, WebsocketProvider: hub.Provider, roomName: 'slate-1' })
    await slate.collab.init()
    delete slate.options.events
    await settle()
  }
  return slate
}


const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const say = (slate, type, data) => { slate.mine(() => slate.invoker[type]({ data })); slate.collab.send({ type, data }) }
const { createSlateVersions } = await import('../web/app/server/slate-versions/core.mjs')
const { restoredBetween } = await import('../web/app/server/slate-versions/restored.mjs')
const { restoreOf, standsOn } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { drawRestored } = await import('../web/app/imports/api/client/drawRestored.mjs')
const { withMine } = await import('../web/app/imports/api/common/restored-notes.mjs')
const { drawnOn, drewChange, drewRestored, exportForSave, leaveSaveOf, overtakenDone, overtakenOn, ownOn, followSlate, setAsideWhenOvertaken, tellRoom, whenBehind, whileDrawn } = await import('../web/app/imports/api/client/saveSlateLite.js')
const { saveNativeSlate } = await import('../web/app/server/methods/native-slate-save.mjs')
const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
const { checkRoom } = await import('../web/app/imports/api/client/roomCheck.mjs')
const { createReplacedValues } = await import('../web/app/server/replaced-values.mjs')
const noAgent = createReplacedValues({ masterKey: 'a key', runs: { aggregate: () => ({ toArray: async () => [] }) } })
const clone = value => structuredClone(value)
// A stored slate the save core really writes to: $set (dotted paths), $inc and $push applied.
// (`seen`: whether its clock is right, so that it takes how far the room had gone from the pages' saves)
function storedSlate(doc, seen = true) {
  const board = clone(doc)
  const get = (at, path) => path.split('.').reduce((v, k) => v?.[k], at)
  const set = (at, path, value) => {
    const keys = path.split('.')
    const last = keys.pop()
    const parent = keys.reduce((v, k) => (v[k] ??= {}), at)
    parent[last] = value
  }
  const match = selector => Object.entries(selector).every(([key, value]) => (get(board, key) ?? null) === (value ?? null))
  const slates = {
    async findOne(selector) { return match(selector) ? clone(board) : null },
    async updateOne(selector, update) {
      if (!match(selector)) return { matchedCount: 0 }
      for (const [path, value] of Object.entries(update.$set || {})) set(board, path, clone(value))
      for (const [path, value] of Object.entries(update.$inc || {})) set(board, path, (get(board, path) ?? 0) + value)
      for (const [path, { $each, $slice }] of Object.entries(update.$push || {})) set(board, path, [...(get(board, path) || []), ...$each].slice($slice))
      return { matchedCount: 1 }
    },
    async insertOne() { throw new Error('unexpected insert') },
  }
  const saveCore = createSlateSaveCore({ slates, events: { insertOne: async () => {} } })
  const runs = []
  const restored = { since: async (slateId, number) => runs.filter(run => run.restored.all > number).map(run => run.restored) }
  const versions = (nodes) => createSlateVersions({
    snapshots: { keep: async () => {}, drop: async () => {}, find: async () => [], count: async () => 1, findOne: async () => ({ _id: 'v', snapshot: JSON.stringify({ options: { name: 'Plan' }, nodes }), created: new Date() }) },
    projectRoleOf: async () => null, projectCan: () => false, saveCore, runs: { insertOne: async (row) => { runs.push(clone(row)) } },
  })
  const open = async (standsOn, mayEdit = true) => {
    const slateBase = { options: clone(board.options), nodes: clone(board.nodes), revision: board.revision }
    const back = mayEdit && await restoredBetween(restored, board._id, standsOn, restoreOf(board.options.collabBaseline))
    return { slateBase, ...(back && { restored: back }) }
  }
  const deps = {
    slates, saveCore, restored, denied: () => new Error('denied'),
    access: { find: () => ({ toArray: async () => [{ slateId: board._id, type: 'unlisted', userId: null, accessKey: 'editkey', slateAccessPermissionId: 'EDIT' }] }) },
    guestViews: { findOne: async () => ({ _id: 'receipt' }) }, isTeamAdmin: async () => false,
    rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, get now() { return seen ? Date.now() : 1700000000000 },
  }
  // (by a person in the Versions panel: versions.putBack)
  const putBackBy = (userId, nodes, { restoreId, differs }) => versions(nodes).restore({ kind: 'person', userId }, clone(board), { versionId: 'v', restoreId, differs, canEdit: true, whole: true })
  // (an agent's edit, or its undo: stored at once, and told to the pages as a run. It says nothing of the room)
  const edit = (id, text) => saveCore.save({ slateId: board._id, actor: { kind: 'agent', userId: board.userId }, source: 'agent', build: async (current) => ({ set: { nodes: clone(current.nodes).map((one) => (one.options.id === id ? { ...one, options: { ...one.options, text } } : one)) } }) })
  return { board, runs, open, putBackBy, edit, restore: (nodes) => versions(nodes).restore({ kind: 'agent', userId: board.userId, tokenId: 't' }, clone(board), { versionId: 'v' }), save: (user, request) => saveNativeSlate(deps, user, request) }
}
const { log } = console
/**
 * Ana loses the right to edit with a change on her page, and gets it back. Ben edits on. plan:
 *   fails    so many of her saves fail first       away     her room is away for so long after that (ms)
 *   newer    Ben rewords her note 0.3 s after       readOnly the room keeps her read-only for so long (ms)
 *   before   what Ben does and saves while her room is away and she may not edit yet
 *   change   what she had open (else: she reworded note a)
 *   silent   the server does not answer her question for so long (ms)     meanwhile  what she does 6 s after (a room that is away is waited for 5 s)
 *   during   what Ben does and saves while her page draws the slate again           atOnce     what she does the moment she may edit
 *   moved    Ben moves her note before that: in the room, not saved yet     second     and once more as her last failing save fails, her page not hearing it yet ('saved': his save of it is there before her next)
 *   between  and once between two tries, heard by her page                              kept       this browser keeps the page's changes (keepWhileOffline)
 *   version  an earlier version is put back as her last failing save fails (or, if none does, once her save is through), `by` the server or Ben: her note at this place there. Ben moved note c before, not saved either
 *   breaks   the first drawing of the slate fails, and the version is put back at that moment ('moved': 5 s later, and Ben moves note c before that, heard by her page)
 *   after    and right after that Ben moves note c and adds a note, heard by her page; he saves 5 s later
 *   other    someone else signs in here 2 s after (she is a member then)
 *   typed    the page heard her type it (editsOf, as Canvas.jsx tells it)
 *   atLast   what she does right before her room is back
 *   closes   her canvas is taken down just before the right comes back
 *   later    what she does 5 s after, not saved by hand                    again      her seat is told to her once more, 2 s after
 */
async function story(t, plan) {
  console.log = () => {}
  const key = `back-${Math.random()}`
  here = 'ana'
  member = Boolean(plan.other)
  const stored = { options: { id: key, name: 'Plan', isUnlisted: true }, shareId: key, nodes: [note('a', 'one'), note('ben', 'Ben 0', 100), note('c', 'three', 200)] }
  const hub = relay()
  const ben = canvas(structuredClone(stored)), ana = canvas(structuredClone(stored))
  await ben.join(hub); await ana.join(hub)
  say(ben, 'onNodeTextChanged', { id: 'a', text: 'one' }) // (the room holds the words from before)
  await settle()
  const srv = storedSlate({ _id: key, ...structuredClone(stored), userId: 'ana', orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) })
  const USERS = { ana: { _id: 'ana', orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] }, ben: { _id: 'ben', orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] } }
  const saves = []
  let line = null
  // (whether a save of hers was there before the version)
  let early = false
  const said = []
  let left = 0, writes = true, may = false, who = 'ana', silent = 0
  answer = async (method, request) => {
    if (method !== CONSTANTS.methods.slates.update) return null
    const by = who
    if (by === 'ana' && left) { left -= 1
      if (plan.between && left === plan.fails - 1) setTimeout(() => hears(70, 65), 300)
      if (!left && plan.version !== undefined) putBack()
      if (!left && plan.second) {
        // he moves it again; her page has not drawn that when it saves and tells the room
        line.deaf = true
        say(ben, 'onNodesMove', { nodes: [{ id: 'a', x: 90, y: 70 }] })
        if (plan.second === 'saved') setTimeout(() => saveAs('ben', ben), 10)
      }
      throw Object.assign(new Error('Internal server error'), { error: 500 }) }
    saves.push(by)
    if (by === 'ana' && !srv.runs.length) early = true
    if (by === 'ana') said.push(...(request.patch?.changed ?? []).filter(one => one.id === 'a' && one.paths.includes('options.text')).map(one => one.note.options.text))
    if (by === 'ana' && line?.deaf) setTimeout(() => { line.deaf = false; Y.applyUpdate(line.doc, Y.encodeStateAsUpdate(hub.doc), hub); if (plan.second !== 'saved') setTimeout(() => saveAs('ben', ben), 1000) }, 1500)
    return srv.save(USERS[by], request)
  }
  // an earlier version is put back
  let again = false
  const putBack = () => {
    const version = [note('a', plan.words ?? 'one', plan.version), note('ben', 'Ben 0', 100), note('c', 'three', 200)]
    if (plan.by === 'ben') {
      // he puts an earlier version back in the Versions panel: one step of his, in the room and in his next save (an undo is the same)
      say(ben, 'onSlateReplaced', { action: plan.undo ? 'undo' : 'restored', snapshot: JSON.stringify({ options: { name: 'Plan' }, shareId: key, nodes: version }), removed: [] })
      setTimeout(() => saveAs('ben', ben), 400)
    } else {
      // the server puts it back: every open page is told by the run, as SlateOperationListener.jsx draws it
      srv.restore(version).then(() => { setTimeout(() => saveAs('ben', ben), 3000); for (const one of plan.untold ? [ben] : [ana, ben]) setTimeout(() => tell(one), (one === ana && plan.hers) || (plan.heard ?? 150)) })
    }
    if (plan.benMoves !== undefined) setTimeout(() => { say(ben, 'onNodesMove', { nodes: [{ id: 'c', x: 300, y: 0 }] }); setTimeout(() => saveAs('ben', ben), 500) }, plan.benMoves)
    if (plan.anaMoves !== undefined) setTimeout(() => { say(ana, 'onNodesMove', { nodes: [{ id: 'c', x: 400, y: 0 }] }); setTimeout(() => saveAs('ana', ana), 500) }, plan.anaMoves)
    if (plan.again && !again) { again = true; setTimeout(putBack, plan.again) }
    if (plan.after) setTimeout(async () => { await hears(300, 0, 'c'); if (plan.same) await hears(80, 0, 'a'); await adds('e', 'Ben, after'); setTimeout(() => saveAs('ben', ben), 5000) }, 300)
  }
  const kept = new Map([[ana, []], [ben, []]])
  const heard = new Set()
  const tell = (one) => drawRestored(one, {
    reopen: (standsOn) => srv.open(standsOn, one === ben || may).then(answer => new Promise((done) => { setTimeout(() => done(answer), plan.reads ?? 0) })), exported: exportForSave, ownOn, drawing: (...what) => whileDrawn(one, ...what), overtaken: () => overtakenOn(one), drew: (slate, ...what) => { overtakenDone(slate); return drewRestored(slate, ...what) }, tell: tellRoom,
    offer: (patch) => { if (one !== ana || !page.heldForThem(key, patch)) kept.get(one).push(patch) },
  }).then((drawn) => { if (drawn) heard.add(one === ana ? 'ana' : 'ben') })
  for (const one of [ana, ben]) setAsideWhenOvertaken(one)
  // (what a page tells the room it saves half a second later, as Canvas.jsx does with all it sends)
  for (const [by, one] of [['ana', ana], ['ben', ben]]) one.onTold = () => { clearTimeout(one.soon); one.soon = setTimeout(() => { if (!one._destroyed) saveAs(by, one) }, 500) }
  for (const one of [ana, ben]) whenBehind(one, () => setTimeout(() => tell(one), 3000))
  const saveAs = (name, slate) => { who = name; return saveSlateLite({ slate, hasLocalEdit: true, routeKey: key }) }
  for (const one of [ana, ben]) { one.saveBase = saveBaseOf(stored); one.saveBase.revision = 1 }
  const EDIT = CONSTANTS.slateAccessPermissions.edit.id, READ = CONSTANTS.slateAccessPermissions.read.id
  if (plan.other) await page.rememberLoaded({ key, slateBase: { ...structuredClone(stored), userId: 'teacher' }, accessLevel: { isEditable: true }, requiresTracking: plan.other !== 'kept' })
  if (plan.closes || plan.kept) await page.rememberLoaded({ key, slateBase: { ...structuredClone(stored), userId: 'teacher' }, accessLevel: { isEditable: true } })
  const told = []
  const bases = []
  let given = 0, during = false, broke = false
  const stops = [page.saveUnsaved(key, { getSlate: () => ana, save: () => { bases.push(ana.saveBase.revision); return saveAs('ana', ana) }, mayWrite: () => writes,
    look: (standsOn) => (Date.now() < silent ? new Promise(() => {}) : srv.open(standsOn, may).then(answer => new Promise((done) => { setTimeout(() => done(answer), plan.lookLate ?? 0) })).then(answer => ({ ...answer, accessLevel: may ? EDIT : READ }))),
    tell: (what, entries, more) => { if (more?.notKept) kept.get(ana).push(...more.notKept); told.push({ what, words: (entries ?? []).flatMap(entry => entry.slate.nodes.map(one => one.options.text)), more, entries }) }, onLost: () => { writes = false }, onBack: () => { given += 1; writes = true; plan.atOnce?.(ana) },
    ...(drawsAgain && { redraw: async (stored) => { if (plan.breaks && !broke) { broke = true; if (plan.breaks === 'moved') { setTimeout(() => hears(300, 0, 'c'), 300); setTimeout(putBack, 5000) } else putBack(); throw new Error('not drawn') } const drawn = ana.loadJSON(JSON.stringify(stored)); if (plan.during && !during) { during = true; await plan.during(ben, () => saveAs('ben', ben)) } await drawn } }) })]
  if (plan.kept) stops.push(page.keepWhileOffline(key, () => ana))
  t.after(() => { console.log = log; stops.forEach(stop => stop()); [ana, ben].forEach(one => one.collab.destroy()) })
  // Ben moves her note: the room says it, her page draws it (and hears whose it is, as Canvas.jsx tells it), and his save has not come yet
  const hears = async (x, y, id = 'a') => {
    const move = { type: 'onNodesMove', data: { nodes: [{ id, x, y }] } }
    const notes = () => clone(JSON.parse(ana.exportJSON()).nodes.filter(each => each.options.id === id))
    const [was] = notes()
    say(ben, move.type, move.data)
    await settle()
    assert.equal(notes()[0].options.xPos, x)
    page.editsOf(key).theirs(move, { base: ana.saveBase, before: { pkg: move, notes: new Map([[id, was]]), options: null }, notes, options: () => ({}) })
  }
  // Ben adds a note, not saved yet
  const adds = async (id, text) => {
    const pkg = { type: 'onNodeAdded', data: { id, nodeOptions: note(id, text, 500).options } }
    const notes = () => clone(JSON.parse(ana.exportJSON()).nodes.filter(each => each.options.id === id))
    say(ben, pkg.type, pkg.data)
    await settle()
    assert.equal(notes().length, 1)
    page.editsOf(key).theirs(pkg, { base: ana.saveBase, before: { pkg, notes: new Map([[id, undefined]]), options: null }, notes, options: () => ({}) })
  }
  if (plan.moved) await hears(50, 60)
  if (plan.version !== undefined) await hears(250, 0, 'c')
  let seat = 0
  ana.collab.isReadOnlyRole = () => !may || Date.now() < seat
  // what she had open as the right went: on her page only (the page takes what is hers at that very moment)
  const change = plan.change ?? ['onNodeTextChanged', { id: 'a', text: 'Ana, unsaved' }]
  if (plan.typed) page.editsOf(key).mine({ type: change[0], data: change[1] })
  ana.mine(() => ana.invoker[change[0]]({ data: change[1] }))
  drewChange(ana, { type: change[0], data: change[1] }, true)
  page.seatSays(key, 'read')
  await pass(5000)
  left = plan.fails ?? 0
  line = [...hub.pages].find(one => one.doc === ana.collab.doc) ?? [...hub.pages].at(-1)
  const back = () => { line.off = false; Y.applyUpdate(line.doc, Y.encodeStateAsUpdate(hub.doc), hub); Y.applyUpdate(hub.doc, Y.encodeStateAsUpdate(line.doc), line) }
  if (plan.away) { line.off = true; ana.collab.isCollabConnected = () => !line.off }
  if (plan.before) { plan.before(ben); await pass(500); await saveAs('ben', ben) }
  may = true
  if (plan.readOnly) seat = Date.now() + plan.readOnly
  if (plan.silent) silent = Date.now() + plan.silent
  const begun = saves.length
  if (plan.closes) Object.assign(ana, { _destroyed: true, exportJSON: () => JSON.stringify({ options: stored.options, nodes: [] }) })
  if (plan.sooner) { putBack(); await pass(plan.sooner) }
  page.seatSays(key, 'write')
  await pass(plan.at ?? 300)
  if (plan.version !== undefined && !plan.fails && !plan.breaks && !plan.sooner && !plan.types) putBack()
  // (she has edited for a while: what she types now is in the room, and not saved yet)
  if (plan.types) { await pass(5000); if (!plan.late) { if (plan.roomGone) { line.off = true; ana.collab.isCollabConnected = () => !line.off; setTimeout(back, plan.storedFor + 5000) }
      say(ana, 'onNodeTextChanged', { id: 'a', text: plan.types }); await pass(100)
      if (plan.storedFor) { await saveAs('ana', ana); await pass(plan.storedFor) } }
    putBack()
    if (plan.late) { await pass(plan.late); say(ana, 'onNodeTextChanged', { id: 'a', text: plan.types }); if (plan.sheSaves) setTimeout(() => saveAs('ana', ana), 20) }
    if (plan.benSaves) { say(ben, 'onNodesMove', { nodes: [{ id: 'ben', x: 140, y: 5 }] }); setTimeout(() => saveAs('ben', ben), plan.benSaves) }
  }
  if (plan.newer) { say(ben, 'onNodeTextChanged', { id: 'a', text: 'Ben, newer' }); await pass(500); await saveAs('ben', ben) }
  if (plan.meanwhile) {
    // (view only while her room is still waited for)
    await pass(700); assert.equal(writes, false); await pass(5300); plan.meanwhile(ana, key); assert.equal(writes, true); await saveAs('ana', ana)
  }
  if (plan.again) { await pass(1700); page.seatSays(key, 'write') }
  if (plan.other) { await pass(1700); here = 'carl' }
  if (plan.later) { await pass(4700); assert.equal(writes, true); plan.later(ana) }
  if (plan.silent) { await pass(plan.silent - 1000); assert.deepEqual([saves.slice(begun), writes, told.some(one => one.what === 'back')], [[], false, false], 'nothing is saved without an answer') }
  await pass((plan.away ?? 300) - 300)
  if (plan.atLast) plan.atLast(ana, key)
  if (plan.away) back()
  await pass(90000)
  if (plan.kept) return { entries: await deviceSlates.waits(key, 'ana') }
  if (plan.closes) return { saves: saves.slice(begun), told, waits: await deviceSlates.waits(key, 'ana') }
  const late = canvas(structuredClone({ options: srv.board.options, shareId: key, nodes: srv.board.nodes })); await late.join(hub); await pass(1000)
  const of = (id) => [ana, ben, late].map(one => JSON.parse(one.exportJSON()).nodes.find(each => each.options.id === id)?.options).concat(srv.board.nodes.find(each => each.options.id === id)?.options)
  const linesOf = (id) => [ana, ben, late].map(one => JSON.parse(one.exportJSON())).concat(srv.board).map(({ nodes }) => (nodes.find(each => each.options.id === id)?.relationships?.associations ?? []).map(each => each.id).sort())
  late.collab.destroy()
  return { heard: [...heard].sort(), early, said, twice: ana.twice + ben.twice, tells: (ana.tells ?? 0) + (ben.tells ?? 0), kept: kept.get(ana).concat(kept.get(ben).map(patch => ({ ...patch, ben: true }))), took: page.takenAway(key), lines: linesOf, bases, texts: id => of(id).map(options => options?.text), places: id => of(id).map(options => options?.xPos), shapes: id => of(id).map(options => options?.shape), told, writes, given, saves: saves.slice(begun), waits: async who => (await deviceSlates.waits(key, who)).flatMap(entry => entry.slate.nodes.map(one => one.options.text)) }
}
const four = value => [value, value, value, value]
const offered = told => told.filter(one => one.what === 'back').flatMap(one => one.words)

drewChangeOf = (slate, pkg) => drewChange(slate, pkg, false)
drewOwn = (slate, pkg) => drewChange(slate, pkg, true)
const keptOf = (r) => [...new Set(r.kept.flatMap(patch => patch.changed.map(({ id, note: one }) => `${patch.ben ? 'Ben' : 'Ana'}: ${id} ${one.options.shape ?? one.options.text}`)))]
const shape = ['onNodeOptionsChanged', { id: 'a', options: { shape: 'ellipse' } }]
const cases = {
  'the version has the words from before hers': {},
  'the version has older words': { words: 'Older words' },
  'she changed a shape': { change: shape },
  'the pages hear of it after 2 s': { words: 'Older words', heard: 2000 },
  'her page does not draw the slate again as her right comes back': { words: 'Older words', redraws: false },
  'the same, and the version has the words from before hers': { redraws: false },
  'her room is away for 12 s': { away: 12000 },
  'her room is away for 12 s, and the version has older words': { words: 'Older words', away: 12000 },
}
async function moment(t, plan) {
  drawsAgain = plan.redraws !== false
  const r = await story(t, { typed: true, fails: 0, version: 0, by: 'server', ...plan })
  const own = plan.change ? r.shapes('a') : r.texts('a')
  assert.equal(new Set(own).size, 1, `both pages, a fresh opening and the store agree: ${own}`)
  const mine = plan.change ? 'ellipse' : 'Ana, unsaved'
  const [now] = own
  assert.ok([mine, plan.change ? undefined : plan.words ?? 'one'].includes(now), String(now))
  const offered = keptOf(r).filter(one => one.startsWith('Ana'))
  // hers is on the slate, or she has it offered, once, whether it was stored before the version was put back over it or not
  assert.deepEqual(offered, now === mine ? [] : [`Ana: a ${mine}`])
  assert.equal(r.kept.filter(patch => !patch.ben).length, offered.length)
  if (plan.words) assert.equal(now, 'Older words')
  // nobody is offered what somebody else wrote, and no save of hers says the version's words are hers
  assert.deepEqual(keptOf(r).filter(one => one.startsWith('Ben: a')), [])
  assert.deepEqual(r.said.filter(words => words !== 'Ana, unsaved'), [])
  assert.deepEqual(r.heard, plan.untold ? ['ben'] : ['ana', 'ben'], 'both are told of the version')
  assert.equal(r.twice, 0, 'one whole slate is drawn at a time')
}
// Her right comes back with a change of hers on the page, and an agent puts an earlier version back at this moment (ms after).
for (const [name, plan] of Object.entries(cases)) for (let at = 0; at <= 2400; at += 100) run(`${name}: ${at} ms`, (t) => moment(t, { ...plan, at }))
// or just before it does, and her page hears of it only as it reads the slate again
for (const sooner of [100, 1000]) for (const words of ['Older words', undefined]) run(`put back ${sooner} ms before her right comes back, ${words ? 'with older words' : 'with the words from before hers'}`, (t) => moment(t, { words, sooner, untold: true }))
// and the answer her page then gets may be from before a version it has drawn meanwhile
for (const lookLate of [500, 1500]) run(`the slate as it was before the version arrives ${lookLate} ms late`, (t) => moment(t, { words: 'Older words', at: 0, lookLate }))
// Ben's page has it first, and tells the room before hers has heard of it
for (const at of [0, 300, 1000]) for (const words of ['Older words', undefined]) run(`Ben's page is told 600 ms before hers, at ${at} ms, ${words ? 'with older words' : 'with the words from before hers'}`, (t) => moment(t, { words, at, hers: 750 }))
// She has edited all along, and what she typed last is not saved: whoever's page is first, it is offered to her.
for (const [who, times] of Object.entries({ 'both at once': {}, 'Ben first': { hers: 900 }, 'her page first': { hers: 100, heard: 900 }, 'both read it slowly': { reads: 300 }, 'Ben first, she reads it slowly': { hers: 420, reads: 150 } })) {
  for (const words of ['Older words', undefined]) run(`typed just before, ${who}, ${words ? 'older words' : 'the words from before hers'}`, async (t) => {
    drawsAgain = true
    const r = await story(t, { typed: true, fails: 0, version: 0, by: 'server', words, types: 'Ana, typed', ...times })
    assert.deepEqual(r.texts('a'), Array(4).fill(words ?? 'one'))
    assert.deepEqual(keptOf(r).filter(one => / a /.test(one)), ['Ana: a Ana, typed'])
    assert.deepEqual([r.heard, r.twice], [['ana', 'ben'], 0])
  })
}
// She types after the version is there and before her page has heard of it, and Ben's page, which has it, saves: his save
// doesn't put her words on the store alone.
for (const late of [20, 100, 200, 400, 700]) for (const hers of [150, 800]) for (const benSaves of [undefined, 30, 300, 900]) for (const sheSaves of [false, true]) {
  run(`typed ${late} ms after it, she hears of it after ${hers} ms, he saves ${benSaves ?? 'later'}, ${sheSaves ? 'she at once' : 'she later'}`, async (t) => {
    drawsAgain = true
    const r = await story(t, { typed: true, fails: 0, version: 0, by: 'server', words: 'Older words', types: 'Ana, typed', late, hers, benSaves, sheSaves })
    const texts = r.texts('a')
    assert.deepEqual(texts, Array(4).fill(texts[0]))
    // the last words she typed are on the slate, or she has them offered; if she typed them on the version, those from before it are
    const offered = keptOf(r).filter(one => / a /.test(one))
    if (texts[0] === 'Older words') assert.deepEqual(offered, ['Ana: a Ana, typed'])
    else { assert.equal(texts[0], 'Ana, typed'); assert.deepEqual(offered.filter(one => one !== 'Ana: a Ana, unsaved'), []) }
  })
}
// What was stored before the version was put back is hers just as much: she is offered her last words, not the ones before them.
for (const hers of [30, 150, 800]) for (const wait of [300, 3000]) for (const away of [false, true]) {
  run(`written again and stored, ${wait} ms later the version, she hears of it after ${hers} ms${away ? ', her room away' : ''}`, async (t) => {
    drawsAgain = true
    const r = await story(t, { typed: true, fails: 0, version: 0, by: 'server', words: 'Older words', types: 'Ana, second', storedFor: wait, hers, roomGone: away })
    assert.ok(r.said.includes('Ana, second'))
    assert.deepEqual(r.texts('a'), Array(4).fill('Older words'))
    assert.deepEqual(keptOf(r).filter(one => / a /.test(one)), ['Ana: a Ana, second'])
  })
}
// The room has brought the version, and the page never gets to read the slate itself: what it stores goes on, under the version
// its save base has, so that the server leaves out what the version replaced (and asks the page to read again).
run('on the version by the room alone: a save waits for the notes, and says what the page stands on', async (t) => {
  const stored = { options: { id: 'alone', name: 'Plan' }, shareId: 'alone', nodes: [note('a', 'a now'), note('c', 'c now', 200)] }
  const log = console.log; t.after(() => { console.log = log })
  const ana = canvas(structuredClone(stored))
  ana.saveBase = saveBaseOf(stored)
  t.after(setAsideWhenOvertaken(ana))
  const sent = []
  answer = async (method, request) => { if (method === CONSTANTS.methods.slates.update) sent.push(request); return { revision: sent.length } }
  const saved = () => saveSlateLite({ slate: ana, hasLocalEdit: true, routeKey: 'alone' })
  const said = (request) => [request.patch.changed.map(({ id, note: one }) => `${id}: ${one.options.text}`), standsOn(request.slate)]
  Object.assign(ana, { collab: { send() {} } })
  say(ana, 'onNodeTextChanged', { id: 'c', text: 'c, hers' })
  // (closed now, nobody would read what was left out of its save: it does not ask for that)
  const early = leaveSaveOf({ slate: ana, hasLocalEdit: true, routeKey: 'alone' })
  assert.equal('knowsRestores' in early.input, false)
  const version = { ...stored, options: { ...stored.options, collabBaseline: { id: 'alone', t: 7, c: 0, k: 'restored_7', all: 7 } }, nodes: [note('a', 'a then'), note('c', 'c then', 200)] }
  ana.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { action: 'superseded', snapshot: JSON.stringify(version), restored: { all: 7 } } })
  assert.equal(standsOn(ana), 7)
  // (closed as the notes are drawn: what the page held before, not a slate with half its lines)
  const leaving = leaveSaveOf({ slate: ana, hasLocalEdit: true, routeKey: 'alone' })
  assert.deepEqual([leaving.input.patch.changed.map(({ id, note: one }) => `${id}: ${one.options.text}`), leaving.input.patch.marker ?? null, leaving.input.knowsRestores], [['c: c, hers'], null, true])
  // (a save made now waits, in case the page can read it)
  const first = saved()
  await pass(4000)
  assert.equal(sent.length, 0)
  say(ana, 'onNodeTextChanged', { id: 'c', text: 'c, hers again' })
  await pass(1500); await first
  assert.deepEqual(said(sent[0]), [['a: a then', 'c: c, hers again'], 0])
  // (and the next ones do not wait again)
  say(ana, 'onNodeTextChanged', { id: 'c', text: 'c, the last' })
  await Promise.all([saved(), pass(100)])
  assert.deepEqual(said(sent[1]), [['c: c, the last'], 0])
})
// Two versions one after the other. Ben's own move of a note neither of them set is saved, whatever whole slate his page
// drew of a teammate's in between, and whichever save it falls together with.
for (const again of [100, 700, 3000]) for (let at = 0; at <= 1000; at += 100) run(`and another version ${again} ms after the first: ${at} ms`, async (t) => {
  drawsAgain = true
  const r = await story(t, { typed: true, fails: 0, version: 0, by: 'server', words: 'Older words', again, at })
  assert.deepEqual(r.texts('a'), Array(4).fill('Older words'))
  // (stored before one of the versions, his move is replaced as well, and he is offered it)
  const [c] = r.places('c')
  assert.deepEqual(r.places('c'), Array(4).fill(c))
  const his = r.kept.filter(patch => patch.ben).flatMap(patch => patch.changed).filter(({ id }) => id === 'c').map(({ note: one }) => one.options.xPos)
  assert.deepEqual([c, his], c === 250 ? [250, []] : [200, [250]])
  assert.deepEqual(keptOf(r).filter(one => / a /.test(one)), ['Ana: a Ana, unsaved'])
})
// Ben goes on at once: he moves a note as both pages draw the version and tell the room of it.
for (const benMoves of [0, 50, 100, 150, 200, 250, 300, 400, 600]) for (const heard of [150, 100, 200]) for (const at of [1000, 1500]) run(`he moves a note ${benMoves} ms after the version, his page hears of it after ${heard} ms, hers after 150: ${at} ms`, async (t) => {
  drawsAgain = true
  const r = await story(t, { typed: true, fails: 0, version: 0, by: 'server', words: 'Older words', hers: 150, heard, benMoves, at })
  const [c] = r.places('c')
  assert.deepEqual([r.places('c'), r.texts('a')], [Array(4).fill(c), Array(4).fill('Older words')])
  // (where the version set that note, too, and he had not heard of it: it holds, and he is offered his place)
  const his = r.kept.filter(patch => patch.ben).flatMap(patch => patch.changed).filter(({ id }) => id === 'c').map(({ note: one }) => one.options.xPos)
  assert.deepEqual([c, his], c === 300 ? [300, his.filter(x => x === 250)] : [200, [300]])
})
// Both move that note, and both pages tell the room of the version: one place, on both pages and in the store, and the telling ends.
for (const benMoves of [150, 300, 350, 400, 600]) for (const anaMoves of [150, 300, 350, 400, 600]) run(`both move a note after the version: he ${benMoves} ms, she ${anaMoves} ms`, async (t) => {
  drawsAgain = true
  const r = await story(t, { typed: true, fails: 0, version: 0, by: 'server', words: 'Older words', hers: 150, heard: 150, benMoves, anaMoves, at: 1000 })
  const [c] = r.places('c')
  assert.deepEqual(r.places('c'), Array(4).fill(c))
  assert.ok([300, 400, 200].includes(c), String(c))
  assert.ok(r.tells <= 6, `${r.tells} tellings`)
})
// Two to five pages, everybody busy with their own notes, while a version, or two of them 0.7 s apart, is put back: at the end
// all pages, the store and a page that opens then show the same, whoever's last change is gone is offered it, and the telling ends.
const rand = (seed) => {
  let a = seed * 7919 + 13
  return () => {
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// (`away`: the last one's connection is down for a while, both ways; `undo`: the first one takes a step back, twice; `slow`: how long
// the last one waits for the server's answer)
async function round({ people, mode, lag, restore, seed, twice, thrice, vary, reader, seen, away, undo, slow = 40 }) {
  const next = rand(seed)
  const key = `many-${mode}-${people}-${lag}-${restore}-${twice}-${seed}`
  const names = Array.from({ length: people }, (_, i) => `p${i}`)
  const whose = new AsyncLocalStorage()
  const stored = { options: { id: key, name: 'Plan', isUnlisted: true }, shareId: key, nodes: [note('a', 'one'), note('c', 'three', 200), ...names.map((n, i) => note(n, `${n} now`, 900 + i))] }
  const hub = relay()
  hub.lag = lag
  const srv = storedSlate({ _id: key, ...structuredClone(stored), userId: 'p0', orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) }, seen)
  answer = async (method, request) => {
    if (method !== CONSTANTS.methods.slates.update) return null
    await new Promise((done) => { setTimeout(done, 40) })
    const ans = await srv.save({ _id: whose.getStore(), orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] }, clone(request))
    return ans
  }
  const pages = []
  const offers = []
  const errors = []
  const sent = new Map()
  for (const [i, n] of [...names, ...(reader ? ['reader'] : [])].entries()) {
    const reads = i === people
    const one = canvas(structuredClone(stored))
    await one.join(hub)
    one.saveBase = saveBaseOf(stored)
    one.saveBase.revision = 1
    pages.push(one)
    offers.push([])
    one.tell = () => drawRestored(one, {
      reopen: (from) => srv.open(from, !reads).then((got) => new Promise((done) => { setTimeout(() => done(got), i === people - 1 ? slow : 40) })),
      exported: exportForSave, ownOn, drawing: (...what) => whileDrawn(one, ...what), overtaken: () => overtakenOn(one),
      drew: (slate, ...what) => { overtakenDone(slate); return drewRestored(slate, ...what) }, tell: tellRoom, offer: (patch) => offers[i].push(patch),
    }).catch((error) => errors.push(`${n} ${error.message}`))
    setAsideWhenOvertaken(one)
    one.onTold = () => { clearTimeout(one.soon); one.soon = setTimeout(() => one.save(), 500) }
    whenBehind(one, () => setTimeout(one.tell, 3000))
    // (one save after the other. Two of a page's at once can miss a value that went back to what it was: not the version's doing)
    let last_ = Promise.resolve()
    one.save = reads ? () => {} : () => { last_ = last_.then(() => whose.run(n, () => saveSlateLite({ slate: one, hasLocalEdit: true, routeKey: key }))).catch((error) => errors.push(`${n} save ${error.message}`)); return last_ }
    if (reads) one.collab.isReadOnlyRole = () => true
  }
  await pass(3000)
  const last = new Map()
  const moves = (i, x, id) => {
    say(pages[i], 'onNodesMove', { nodes: [{ id, x, y: 0 }] })
    last.set(id, { i, x })
    if (!sent.has(id)) sent.set(id, [])
    sent.get(id).push(x)
    setTimeout(() => pages[i].save(), 500)
  }
  // their last change is another kind for each: words, a new note, their own note gone
  const does = (i, turn) => {
    const [n, kind] = [names[i], turn && mode === 'mix' ? ['words', 'adds', 'gone'][Math.floor(next() * 3)] : 'move']
    if (kind === 'move') { moves(i, 2000 + i * 100 + turn, mode === 'same' ? 'c' : n); return }
    if (kind === 'words') { say(pages[i], 'onNodeTextChanged', { id: n, text: `${n} words` }); ends.push([i, n, `${n} words`]) }
    if (kind === 'adds') { say(pages[i], 'onNodeAdded', { id: `new-${n}`, nodeOptions: note(`new-${n}`, `${n} new`, 3000 + i).options }); ends.push([i, `new-${n}`, `${n} new`]) }
    if (kind === 'gone') { say(pages[i], 'onNodeDeleted', { id: n }); last.delete(n); ends.push([i, n, undefined]) }
    setTimeout(() => pages[i].save(), kind === 'words' ? 0 : 500)
  }
  const ends = []
  const version = (n) => [note('a', `older ${n}`), note('c', 'three', 200), ...names.map((name, i) => note(name, `${name} first${vary ? n : ''}`, 1000 + i + (vary ? n * 10 : 0)))]
  const putBack = (n) => srv.restore(version(n)).then(() => { for (const one of pages) setTimeout(one.tell, 60 + Math.floor(next() * 300)) })
  if (restore) putBack(1)
  if (restore && twice) setTimeout(() => putBack(2), twice)
  if (thrice) setTimeout(() => putBack(3), 2 * twice)
  for (let i = 0; i < people; i += 1) for (const turn of [0, 1]) setTimeout(() => does(i, turn), Math.floor(next() * 900) + turn * 900 + turn)
  if (away) {
    const one = pages[people - 1]
    const line = [...hub.pages].find((each) => each.doc === one.collab.doc)
    const begins = Math.floor(next() * 900)
    setTimeout(() => { line.off = true }, begins)
    setTimeout(() => { line.off = false; Y.applyUpdate(line.doc, Y.encodeStateAsUpdate(hub.doc), hub); Y.applyUpdate(hub.doc, Y.encodeStateAsUpdate(line.doc), line) }, begins + 300 + Math.floor(next() * 3000))
  }
  // (as the engine does it: what the room said is laid first, then it says the whole slate, and what the step changed by name)
  let undos = 0
  if (undo) for (const nth of [1, 2]) setTimeout(async () => {
    const [one, id, x] = [pages[0], names[0], 5000 + nth]
    do { await one.whenBuilt(); await one.collab.whenApplied() } while (one.whenBuilt()) // eslint-disable-line no-await-in-loop
    const was = JSON.parse(one.exportJSON())
    const now = structuredClone(was)
    const its = now.nodes.find((each) => each.options.id === id)
    if (!its) return
    its.options.xPos = x
    one.mine(() => one.invoker.onSlateReplaced({ data: { snapshot: JSON.stringify(now) } }))
    one.broadcast('onSlateReplaced', { action: 'undo', snapshot: JSON.stringify(now), removed: [], did: one.undoRedo.changesSince(was, now) })
    undos += 1
    last.set(id, { i: 0, x })
    setTimeout(() => one.save(), 500)
  }, 200 + Math.floor(next() * 1300) * nth)
  const told = () => pages.reduce((sum, one) => sum + (one.tells ?? 0), -undos)
  await pass(40000)
  const early = told()
  await pass(15000)
  const most = told()
  const late = canvas(structuredClone({ options: srv.board.options, shareId: key, nodes: srv.board.nodes }))
  await late.join(hub)
  await pass(1000)
  const bad = []
  const all = [...pages, late].map((one) => JSON.parse(one.exportJSON()).nodes).concat([srv.board.nodes])
  for (const [i, id, text] of ends) {
    const now = all.at(-1).find((each) => each.options.id === id)?.options.text
    if (now !== text && !offers[i].some((patch) => patch.removed.includes(id) || [...patch.changed.map((one) => one.note), ...patch.added].some((one) => one.options.id === id && one.options.text === text))) bad.push(`GONE ${id}: ${text}, now ${now}`)
  }
  for (const id of ['a', 'c', ...names, ...names.map((n) => `new-${n}`)]) {
    const now = all.map((nodes) => { const o = nodes.find((each) => each.options.id === id)?.options; return `${o?.text}@${o?.xPos}` })
    if (new Set(now).size !== 1) bad.push(`APART ${id}: ${now.join(' ')}`)
    if (last.has(id)) {
      const { i, x } = last.get(id)
      const has = now.at(-1).endsWith(`@${x}`)
      const offered = offers[i].some((patch) => patch.changed.some((one) => one.id === id && one.note.options.xPos === x))
      const anothers = mode === 'same' && sent.get(id).some((v) => now.at(-1).endsWith(`@${v}`))
      if (!has && !offered && !anothers) bad.push(`GONE ${id}: ${x} of p${i}, now ${now.at(-1)}, offered ${JSON.stringify(offers[i].flatMap((patch) => patch.changed.map((one) => [one.id, one.note.options.xPos])))}`)
    }
  }
  if (most !== early) bad.push(`STILL TELLING ${early} ${most}`)
  bad.push(...errors)
  for (const one of [...pages, late]) one.collab.destroy()
  return { bad, tells: most, twice: pages.reduce((sum, one) => sum + one.twice, 0) }
}

for (const [people, lag, twice] of [[2, 80, 0], [5, 80, 0], [2, 80, 700], [3, 0, 700], [5, 0, 700], [5, 80, 700]]) for (const mode of ['own', 'mix']) run(`${people} people on their own notes (${mode}), ${twice ? 'two versions' : 'one version'}, a room that takes ${lag} ms`, async () => {
  for (let seed = 4; seed <= 12; seed += 1) {
    const { bad, tells } = await round({ people, mode, lag, restore: true, seed, twice }) // eslint-disable-line no-await-in-loop
    assert.deepEqual(bad, [], `round ${seed}`)
    assert.ok(tells <= 3 * people, `round ${seed}: ${tells} whole slates told`)
  }
})
// A slow page is still drawing one version as a teammate's page tells the room of the next: the first is finished, then the
// second is drawn, and what its person had on a note that only the second one changed is offered to them.
run('told of a second version while the first is being drawn', async (t) => {
  const { log: says } = console; t.after(() => { console.log = says }); console.log = () => {}
  const first = [note('a', 'a now'), note('b', 'b now', 100)]
  const srv = storedSlate({ _id: 'slow', options: { id: 'slow', name: 'Plan', isUnlisted: true }, shareId: 'slow', nodes: first, userId: 'ana', orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) })
  answer = async (method, request) => (method === CONSTANTS.methods.slates.update ? srv.save({ _id: 'ana', orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] }, clone(request)) : null)
  const ana = canvas(structuredClone({ options: srv.board.options, shareId: 'slow', nodes: first }))
  await ana.join(relay())
  ana.saveBase = Object.assign(saveBaseOf(srv.board), { revision: 1 })
  t.after(setAsideWhenOvertaken(ana))
  const kept = []
  const tell = () => drawRestored(ana, {
    reopen: (from) => srv.open(from, true), exported: exportForSave, ownOn, drawing: (...what) => whileDrawn(ana, ...what), overtaken: () => overtakenOn(ana),
    drew: (slate, ...what) => { overtakenDone(slate); return drewRestored(slate, ...what) }, tell: tellRoom, offer: (patch) => kept.push(...patch.changed.map((one) => `${one.id}: ${one.note.options.text}`)),
  })
  say(ana, 'onNodeTextChanged', { id: 'b', text: 'b, hers' })
  await pass(20)
  await srv.restore([note('a', 'a older'), note('b', 'b now', 100)])
  const drawn = tell()
  await pass(60)
  await srv.restore([note('a', 'a older'), note('b', 'b older', 100)])
  const told = { options: clone(srv.board.options), shareId: 'slow', nodes: clone(srv.board.nodes) }
  const { collabBaseline: { all, seen } } = srv.board.options
  ana.mine(() => ana.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { action: 'superseded', snapshot: JSON.stringify(told), restored: { all, seen }, removed: [], at: { notes: {}, settings: {} } } }))
  await pass(300)
  await drawn
  tell()
  await pass(2000)
  whenBehind(ana, tell)
  await saveSlateLite({ slate: ana, hasLocalEdit: true, routeKey: 'slow' })
  await pass(5000)
  assert.deepEqual(kept, ['b: b, hers'])
  assert.deepEqual([ana.text('a'), ana.text('b'), ana.twice], ['a older', 'b older', 0])
  assert.deepEqual(srv.board.nodes.map((one) => one.options.text), ['a older', 'b older'])
  assert.equal(standsOn(ana), all)
  ana.collab.destroy()
})
// A slate that had a version put back before: the undo of the next one goes back to a slate with the mark of the first. Its save has to
// say that the page has the later one all the same, or the server takes the undo for older than that version, and it does not last.
for (const own of [true, false]) run(`a version put back ${own ? 'by her' : 'by a teammate'} after an earlier one, then her undo: stored, and it lasts`, async (t) => {
  const { log: says } = console; t.after(() => { console.log = says }); console.log = () => {}
  const first = [note('a', 'a then'), note('b', 'b', 100)]
  const srv = storedSlate({ _id: 'again', options: { id: 'again', name: 'Plan', isUnlisted: true }, shareId: 'again', nodes: first, userId: 'ana', orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) })
  answer = async (method, request) => (method === CONSTANTS.methods.slates.update ? srv.save({ _id: 'ana', orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] }, clone(request)) : null)
  const ana = canvas(structuredClone({ options: srv.board.options, shareId: 'again', nodes: first }))
  await ana.join(relay())
  ana.saveBase = Object.assign(saveBaseOf(srv.board), { revision: 1 })
  t.after(() => ana.collab.destroy())
  ana.ownStep = async (change) => change()
  const save = () => saveSlateLite({ slate: ana, hasLocalEdit: true, routeKey: 'again' })
  const putBackNow = async (mine) => {
    await srv.restore(clone(first))
    const drawn = drawRestored(ana, { reopen: (from) => srv.open(from, true), exported: exportForSave, ownOn, mine: () => mine, drew: drewRestored, drawing: (...what) => whileDrawn(ana, ...what) })
    await pass(300)
    await drawn
  }
  await putBackNow(false)
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, hers' })
  await pass(20)
  await save()
  const before = JSON.parse(ana.exportJSON())
  await putBackNow(own)
  assert.equal(ana.text('a'), 'a then')
  const was = JSON.parse(ana.exportJSON())
  ana.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(before) } })
  ana.broadcast('onSlateReplaced', { action: 'undo', snapshot: ana.exportJSON(), removed: [], did: ana.undoRedo.changesSince(was, JSON.parse(ana.exportJSON())) })
  await pass(600)
  assert.equal(standsOn(ana), srv.board.options.collabBaseline.all, 'the page says it has the later version')
  await save()
  await pass(5000)
  assert.deepEqual([ana.text('a'), srv.board.nodes[0].options.text], ['a, hers', 'a, hers'])
})
// Ana's line to the room is away: she puts a version back, which takes a note of Ben's away, and presses Undo. Since her line went nothing
// has changed for her, so that is what her undo tells the room; but Ben's page has drawn the version. So it names its own step as well.
run("a version put back by somebody whose line to the room is away, then their undo: a teammate's page has the note again", async (t) => {
  const { log: says } = console; t.after(() => { console.log = says }); console.log = () => {}
  const first = [note('a', 'a'), note('b', 'b', 100)]
  const srv = storedSlate({ _id: 'line', options: { id: 'line', name: 'Plan', isUnlisted: true }, shareId: 'line', nodes: [...first, note('n', 'his', 300)], userId: 'ana', orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) })
  answer = async (method, request) => (method === CONSTANTS.methods.slates.update ? srv.save({ _id: 'ana', orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] }, clone(request)) : null)
  const hub = relay()
  const opened = async () => { const one = canvas(clone({ options: srv.board.options, shareId: 'line', nodes: srv.board.nodes })); await one.join(hub); one.saveBase = Object.assign(saveBaseOf(srv.board), { revision: 1 }); one.ownStep = async (change) => change(); t.after(() => one.collab.destroy()); t.after(setAsideWhenOvertaken(one)); return one }
  const [ana, ben] = [await opened(), await opened()]
  const line = ana.collab.provider
  ana.collab.keepAway()
  Object.assign(line, { off: true, synced: false })
  ana.collab.synced = false
  const before = JSON.parse(ana.exportJSON())
  await srv.restore(clone(first))
  const drawn = [ana, ben].map((one) => drawRestored(one, { reopen: (from) => srv.open(from, true), exported: exportForSave, ownOn, mine: () => one === ana, drew: drewRestored, drawing: (...what) => whileDrawn(one, ...what) }))
  await pass(300)
  await Promise.all(drawn)
  assert.deepEqual([ana, ben].map((one) => one.text('n')), [undefined, undefined])
  const was = JSON.parse(ana.exportJSON())
  before.options.collabBaseline = was.options.collabBaseline
  ana.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(before) } })
  ana.broadcast('onSlateReplaced', { action: 'undo', snapshot: ana.exportJSON(), removed: [], did: ana.undoRedo.changesSince(was, JSON.parse(ana.exportJSON())) })
  await pass(300)
  Object.assign(line, { off: false, synced: true })
  Y.applyUpdate(hub.doc, Y.encodeStateAsUpdate(line.doc), line)
  await pass(3000)
  assert.deepEqual([ana, ben].map((one) => one.text('n')), ['his', 'his'])
})
const { followNotes } = await import('../web/app/imports/api/common/came-back.mjs')
// (own-words.mjs heardSince: a save this page has drawn is one it knows)
run('a version drawn on a page is known to it for every note and setting it changed, and for no other', async (t) => {
  const { log: says } = console; t.after(() => { console.log = says }); console.log = () => {}
  const first = [note('a', 'a'), note('b', 'b', 100)]
  const srv = storedSlate({ _id: 'knows', options: { id: 'knows', name: 'Newer', theme: 'dark', isUnlisted: true }, shareId: 'knows', nodes: [note('a', 'newer'), first[1]], userId: 'ana', orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) })
  const ben = canvas(clone({ options: srv.board.options, shareId: 'knows', nodes: srv.board.nodes }))
  await ben.join(relay())
  t.after(() => ben.collab.destroy())
  ben.saveBase = Object.assign(saveBaseOf(srv.board), { revision: 1 })
  await srv.restore(clone(first))
  const drawing = drawRestored(ben, { reopen: (from) => srv.open(from, true), exported: exportForSave, ownOn, mine: () => false, drew: drewRestored, drawing: (...what) => whileDrawn(ben, ...what) })
  await pass(300)
  await drawing
  assert.equal(ben.options.name, 'Plan')
  const { revision } = srv.board
  assert.deepEqual([ben.drawnAt.get('a'), ben.drawnAt.get('options.name'), ben.drawnAt.get('b'), ben.drawnAt.get('options.theme')], [revision, revision, undefined, undefined])
})
// Ben deletes a note and takes that back before any save; Ana deletes it, and hers is stored first. His save brings it back (`back`), and
// his page's base says so: of what a teammate deleted while that save was on its way, his page then says once more that it is gone.
run('a save that brings a note back leaves word of it on the base of its page, until the next', async (t) => {
  const first = [note('a', 'a'), note('b', 'b', 100)]
  const srv = storedSlate({ _id: 'came', options: { id: 'came', name: 'Plan', isUnlisted: true }, shareId: 'came', nodes: first, userId: 'ana', orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) })
  answer = async (method, request) => (method === CONSTANTS.methods.slates.update ? srv.save({ _id: 'ben', orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] }, clone(request)) : null)
  const ben = canvas(clone({ options: srv.board.options, shareId: 'came', nodes: first }))
  await ben.join(relay())
  t.after(() => ben.collab.destroy())
  ben.saveBase = Object.assign(saveBaseOf(srv.board), { revision: 1 })
  const follow = followNotes(['a', 'b'])
  followSlate(ben, follow)
  const whole = JSON.parse(ben.exportJSON())
  follow.heard({ type: 'onNodeDeleted', data: { id: 'b' } })
  follow.heard({ type: 'onSlateReplaced', data: { action: 'undo', snapshot: JSON.stringify(whole), did: { added: ['b'], removed: [], changed: [], options: [] } } })
  ben.options.collabBaseline = { id: 'came', t: 1800000000001, c: 7, k: 'onSlateReplaced_1' }
  srv.board.nodes = srv.board.nodes.filter((one) => one.options.id !== 'b')
  const save = () => saveSlateLite({ slate: ben, hasLocalEdit: true, routeKey: 'came' })
  await save()
  assert.deepEqual([srv.board.nodes.map((one) => one.options.id).sort(), [...ben.saveBase.back ?? []]], [['a', 'b'], ['b']])
  say(ben, 'onNodeTextChanged', { id: 'a', text: 'a, his' })
  await pass(20)
  await save()
  assert.deepEqual([...ben.saveBase.back ?? []], [])
})
// A page that slept hears of two versions at once, and of the agent's edit between them. Each version is drawn as the slate is by then.
run('of several versions that came at once only the last is drawn, after the edits between them; but each a person put back here', async () => {
  const { isOvertaken, restoreCame } = await import('../web/app/imports/api/client/keptElsewhere.mjs')
  const [page, other] = [{}, {}]
  for (const revision of [2, 4]) restoreCame(page, revision)
  assert.deepEqual([2, 3, 4].map((revision) => isOvertaken(page, revision)), [true, true, false])
  restoreCame(page, 3)
  assert.deepEqual([isOvertaken(page, 4), isOvertaken(other, 2)], [false, false])
})
// Ben's line to the room is away: his step is stored, and the room gets it later. A version put back in between is later than the step,
// also for whoever opens the slate once the room has it.
run('a step stored while its page was away from the room, then a version: whoever opens the slate after both sees the version', async (t) => {
  const { log: says } = console; t.after(() => { console.log = says }); console.log = () => {}
  const first = [note('a', 'a then'), note('b', 'b', 100)]
  const srv = storedSlate({ _id: 'away', options: { id: 'away', name: 'Plan', isUnlisted: true }, shareId: 'away', nodes: first, userId: 'ana', orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) })
  answer = async (method, request) => (method === CONSTANTS.methods.slates.update ? srv.save({ _id: 'ben', orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] }, clone(request)) : null)
  const hub = relay()
  const opened = async () => { const one = canvas(clone({ options: srv.board.options, shareId: 'away', nodes: srv.board.nodes })); await one.join(hub); t.after(() => one.collab.destroy()); return one }
  const ben = await opened()
  ben.saveBase = Object.assign(saveBaseOf(srv.board), { revision: 1 })
  const line = ben.collab.provider
  Object.assign(line, { off: true, synced: false })
  ben.collab.synced = false
  say(ben, 'onNodeTextChanged', { id: 'a', text: 'a, his' })
  await pass(20)
  await saveSlateLite({ slate: ben, hasLocalEdit: true, routeKey: 'away' })
  assert.equal(srv.board.nodes[0].options.text, 'a, his')
  await pass(3000)
  await srv.restore(clone(first))
  Object.assign(line, { off: false, synced: true })
  Y.applyUpdate(hub.doc, Y.encodeStateAsUpdate(line.doc), line)
  await pass(3000)
  const cy = await opened()
  await pass(600)
  assert.deepEqual([cy.text('a'), srv.board.nodes[0].options.text], ['a then', 'a then'])
})
// Ben presses Restore in the Versions panel, Ana has the slate open: her words on a note the version changes are offered to her,
// what he had not saved yet is in the slate as it was right before, and the version is one step of his.
const { putBack } = await import('../web/app/imports/api/client/putBack.mjs')
const { isOwnRun, isOwnVersion } = await import('../web/app/imports/api/client/ownRuns.mjs')
async function pressed(t, { heard = 150, benHears = heard, people = ['ana', 'ben'] } = {}) {
  const { log: says } = console; t.after(() => { console.log = says }); console.log = () => {}
  const now = [note('a', 'a now'), note('b', 'b now', 100), note('c', 'c now', 200)]
  const srv = storedSlate({ _id: 'press', options: { id: 'press', name: 'Plan', isUnlisted: true }, shareId: 'press', nodes: now, userId: 'ana', orgId: 'team', revision: 1, recentTouches: [], lastSaved: new Date(0) })
  const by = async (who, work) => { here = who; try { return await work() } finally { here = 'ana' } }
  answer = async (method, request) => (method === CONSTANTS.methods.slates.update ? srv.save({ _id: here, orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] }, clone(request)) : null)
  const hub = relay()
  const pages = {}
  const enter = async (name) => {
    const one = canvas(structuredClone({ options: srv.board.options, shareId: 'press', nodes: srv.board.nodes }))
    await one.join(hub) // eslint-disable-line no-await-in-loop
    one.saveBase = Object.assign(saveBaseOf(srv.board), { revision: srv.board.revision })
    Object.assign(one, { kept: [], patches: [], readRevision: srv.board.revision })
    // (as SlateOperationListener.jsx draws it)
    one.tell = async (run = null) => {
      if (run) await isOwnRun(one, run)
      return drawRestored(one, {
        reopen: async (from) => { const got = await srv.open(from, true); if (one.slow) await new Promise((done) => { setTimeout(done, one.slow) }); return got }, exported: exportForSave, ownOn, drawing: (...what) => whileDrawn(one, ...what), overtaken: () => overtakenOn(one), mine: (all) => isOwnVersion(one, all),
        drew: (slate, ...what) => { overtakenDone(slate); return drewRestored(slate, ...what) }, tell: tellRoom, offer: (patch) => one.patches.push(patch) && one.kept.push(...patch.changed.map((each) => `${each.id}: ${each.note.options.text ?? 'moved'}`)),
      })
    }
    t.after(whenBehind(one, () => one.tell()))
    t.after(setAsideWhenOvertaken(one))
    t.after(() => one.collab.destroy())
    one.save = () => by(name.replace(/\d$/, ''), () => saveSlateLite({ slate: one, hasLocalEdit: true, routeKey: 'press' }))
    pages[name] = one
    return one
  }
  for (const name of people) await enter(name) // eslint-disable-line no-await-in-loop
  const { ana, ben } = pages
  let before = null
  const press = (nodes) => putBack(ben, {
    which: { versionId: 'v' }, version: { nodes }, save: ben.save, exported: () => exportForSave(ben), connected: () => true, newId: () => 'restore-1', behind: () => {},
    send: async (input) => {
      before = clone(srv.board)
      const done = await srv.putBackBy('ben', nodes, input)
      const run = srv.runs.at(-1)
      if (!ana.deaf) setTimeout(() => ana.tell(run), heard)
      setTimeout(() => ben.tell(run), benHears)
      return done
    },
  })
  const texts = (nodes) => nodes.map((one) => one.options.text)
  const shown = () => [ana, ben].map((one) => ['a', 'b', 'c'].map((id) => one.text(id)))
  return { srv, hub, ana, ben, press, texts, shown, before: () => before, pages, enter }
}
const then = [note('a', 'a then'), note('b', 'b now', 100), note('c', 'c now', 200)]
const thrice = (one) => [one, one, one]

run('a person puts a version back while a teammate writes: both pages, the store and the slate as it was', async (t) => {
  const { srv, ana, ben, press, texts, shown, before } = await pressed(t)
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, hers' })
  say(ben, 'onNodeTextChanged', { id: 'c', text: 'c, his' })
  const done = press(then)
  await pass(2000)
  const { all } = await done
  assert.deepEqual(texts(before().nodes), ['a, hers', 'b now', 'c, his'], 'what his page has is saved first: his own changes, and what it heard')
  await ana.save(); await ben.save(); await pass(5000)
  assert.deepEqual([...shown(), texts(srv.board.nodes)], thrice(['a then', 'b now', 'c now']))
  assert.deepEqual([ana.kept, ben.kept], [['a: a, hers'], []], 'hers is offered to her, nothing to him')
  assert.deepEqual([ana.steps ?? 0, ben.steps, standsOn(ana), standsOn(ben)], [0, 1, all, all], 'one step, and his')
})

// What an agent did comes to a page from the server, not from the room (SlateOperationListener.jsx, slateboxjs Collab.ts invoke): with
// no time of the room's and nobody's number. A version put back after it replaced it, however long ago the room was last heard of.
const drawEdit = async (one, id, text, { revision }) => {
  const pkg = { type: 'onNodeTextChanged', data: { id, text } }
  await one.othersChange(() => one.invoker[pkg.type]({ ...pkg }))
  drewChange(one, pkg, false)
  foldIntoBase(one.saveBase, exportForSave(one).nodes.filter((each) => each.options.id === id), [])
  Object.assign(one, { readRevision: revision }).saveBase.revision = revision
}
for (const people of [['ana', 'ben'], ['ana', 'ben', 'ana2']]) for (const [how, steps] of Object.entries({
  'an agent restored, undid that and restores again': ['restore', 'undo', 'restore'],
  'an agent restored and a person took that back, and the agent restores again': ['restore', 'his undo', 'restore'],
  'an agent wrote over her words, then the version': ['edit', 'restore'],
  'an agent wrote over her words, then a person puts the version back': ['edit', 'press'],
})) for (const wait of [0, 20000]) run(`${how} (${wait / 1000} s after, ${people.length} pages): the version stands, and she is told so`, { timeout: 60_000 }, async (t) => {
  const { srv, ana, ben, press, texts, pages } = await pressed(t, { people })
  const all = Object.values(pages)
  const each = async (work) => { for (const one of all) await work(one) } // eslint-disable-line no-await-in-loop
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, hers' })
  await pass(200); await ana.save(); await pass(3000)
  const everywhere = (text, when) => assert.deepEqual([...all.map((one) => one.text('a')), srv.board.nodes[0].options.text], [...all, 0].map(() => text), when)
  everywhere('a, hers', 'her words')
  let last = 'a, hers'
  for (const [i, step] of steps.entries()) {
    if (i === steps.length - 1) { await pass(wait); all.forEach((one) => { one.kept.length = 0 }) } // eslint-disable-line no-await-in-loop
    if (step === 'restore') { await srv.restore(then); const at = srv.runs.at(-1); await pass(40); all.forEach((one) => one.tell(at)); last = 'a then' } // eslint-disable-line no-await-in-loop
    if (step === 'press') { const done = press(then); if (pages.ana2) setTimeout(() => pages.ana2.tell(srv.runs.at(-1)), 200); await pass(1000); await done; last = 'a then' } // eslint-disable-line no-await-in-loop
    if (step === 'undo' || step === 'edit') { last = step === 'undo' ? 'a, hers' : 'a, the agent\'s'; const saved = await srv.edit('a', last); await each((one) => drawEdit(one, 'a', last, saved)) } // eslint-disable-line no-await-in-loop
    if (step === 'his undo') { await undoes(ben, words('a', 'a, hers')); await pass(200); await ben.save(); last = 'a, hers' } // eslint-disable-line no-await-in-loop
    await pass(3000) // eslint-disable-line no-await-in-loop
    if (i < steps.length - 1) everywhere(last, step) // eslint-disable-line no-await-in-loop
  }
  await each((one) => one.save()); await pass(3000)
  everywhere('a then', 'the version stands')
  assert.deepEqual(texts(srv.board.nodes), ['a then', 'b now', 'c now'])
  // (a page tells the room when each thing was last changed, and an agent's change from before the version is over)
  for (const one of all) assert.notEqual(drawnOn(one)?.stamps().notes.a?.['options.text']?.[1], 0, 'no page goes on giving out the old edit as newer')
  // (what his own undo brought back is his change too)
  if (!steps.includes('his undo')) assert.deepEqual(ben.kept, [], 'nothing of anybody else is offered to him')
  assert.ok(ana.kept.every((one) => one === 'a: a, hers'), `she is offered only her own words: ${ana.kept}`)
  // what she writes from here on is hers, on the version; and so is an agent's next edit
  say(ana, 'onNodeTextChanged', { id: 'b', text: 'b, after' })
  await pass(200); await ana.save()
  const saved = await srv.edit('a', 'a, the agent after'); await each((one) => drawEdit(one, 'a', 'a, the agent after', saved))
  await each((one) => one.save()); await pass(3000)
  everywhere('a, the agent after', 'an edit made after it stays')
  assert.deepEqual([...all.map((one) => one.text('b')), srv.board.nodes[1].options.text], [...all, 0].map(() => 'b, after'))
})

for (const late of [0, 300, 900, 2500]) for (const types of [null, 20, 200, 600]) run(`an agent's edit, then a version her page hears of ${late} ms after his${types === null ? '' : `; she types ${types} ms after it was put back`}`, { timeout: 60_000 }, async (t) => {
  const { srv, ana, ben } = await pressed(t)
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, hers' })
  await pass(200); await ana.save(); await pass(3000)
  const saved = await srv.edit('a', 'a, the agent\'s')
  for (const one of [ana, ben]) await drawEdit(one, 'a', 'a, the agent\'s', saved) // eslint-disable-line no-await-in-loop
  await pass(5000)
  await srv.restore(then)
  const at = srv.runs.at(-1)
  setTimeout(() => ben.tell(at), 40); setTimeout(() => ana.tell(at), 40 + late)
  if (types !== null) setTimeout(() => { say(ana, 'onNodeTextChanged', { id: 'b', text: 'b, after' }); setTimeout(() => ana.save(), 500) }, types)
  await pass(6000); await ben.save(); await ana.save(); await pass(3000)
  const b = types === null ? 'b now' : 'b, after'
  assert.deepEqual([ana, ben].map((one) => [one.text('a'), one.text('b')]).concat([srv.board.nodes.slice(0, 2).map((one) => one.options.text)]), thrice(['a then', b]))
  assert.ok([...ana.kept, ...ben.kept].every((one) => one === 'a: a, hers'), 'nobody is offered the agent\'s words as their own')
})
for (const types of [100, 400, 1500]) run(`an agent's edit, then a version, and she writes in that very note ${types} ms after it was put back: her words stand on it`, { timeout: 60_000 }, async (t) => {
  const { srv, ana, ben } = await pressed(t)
  const saved = await srv.edit('a', 'a, the agent\'s')
  for (const one of [ana, ben]) await drawEdit(one, 'a', 'a, the agent\'s', saved) // eslint-disable-line no-await-in-loop
  await pass(5000)
  await srv.restore(then)
  const at = srv.runs.at(-1)
  for (const one of [ana, ben]) setTimeout(() => one.tell(at), 40)
  setTimeout(() => { say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, hers after' }); setTimeout(() => ana.save(), 500) }, types)
  await pass(6000); await ben.save(); await ana.save(); await pass(3000)
  assert.deepEqual([ana.text('a'), ben.text('a'), srv.board.nodes[0].options.text], thrice('a, hers after'))
  assert.deepEqual([ana.kept, ben.kept], [[], []])
})

run('CASE 5: what is written right after a person put a version back stays, whoever saves next', async (t) => {
  const { srv, ana, ben, press, texts, shown } = await pressed(t)
  const done = press(then)
  await pass(1000)
  await done
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, after' })
  await pass(100)
  await ben.save(); await ana.save(); await ben.save(); await pass(3000)
  assert.deepEqual([...shown(), texts(srv.board.nodes)], thrice(['a, after', 'b now', 'c now']))
  assert.deepEqual([ana.kept, ben.kept], [[], []])
})

for (const by of ['a person', 'an agent']) for (const [first, told] of [['room', true], ['save', true], ['room', false], ['save', false]]) run(`CASE 7: a page away for ${by}'s version and an undo after it (back first: ${first}, ${told ? 'told of the version then' : 'its record never comes'}): the version stands, her words are offered`, async (t) => {
  const { srv, hub, ana, ben, press, texts } = await pressed(t)
  const line = [...hub.pages].find((one) => one.doc === ana.collab.doc)
  Object.assign(ana, { deaf: true })
  line.off = true
  ana.collab.isCollabConnected = () => !line.off
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, hers' })
  const done = by === 'an agent' ? srv.restore(then).then(() => { setTimeout(() => ben.tell(srv.runs.at(-1)), 150); return { all: restoreOf(srv.board.options.collabBaseline) } }) : press(then)
  await pass(1000)
  const { all } = await done
  // somebody undoes something afterwards: the newest whole slate in the room is no version
  say(ben, 'onNodeTextChanged', { id: 'b', text: 'b, wrong' })
  await ben.save()
  const back = JSON.parse(ben.exportJSON())
  back.nodes.find((one) => one.options.id === 'b').options.text = 'b now'
  const did = ben.undoRedo.changesSince(JSON.parse(ben.exportJSON()), back)
  ben.mine(() => ben.invoker.onSlateReplaced({ data: { snapshot: JSON.stringify(back) } }))
  ben.broadcast('onSlateReplaced', { action: 'undo', snapshot: JSON.stringify(back), removed: [], ...(did && { did }) })
  await pass(500)
  await ben.save()
  const newest = [...hub.doc.getMap('collabPackages').values()].filter((one) => one?.type === 'onSlateReplaced').map((one) => one.data.action)
  const room = async () => { line.off = false; Y.applyUpdate(line.doc, Y.encodeStateAsUpdate(hub.doc), hub); Y.applyUpdate(hub.doc, Y.encodeStateAsUpdate(line.doc), line); if (told) setTimeout(() => ana.tell(srv.runs.at(-1)), 150); await pass(1000) }
  if (first === 'room') await room()
  // (a save waits for what is being drawn, so the clock goes on meanwhile)
  const saves = async (one, ms) => { const saving = one.save(); await pass(ms); await saving }
  await saves(ana, first === 'room' ? 40_000 : 100)
  if (first === 'save') await room()
  await pass(5000)
  await saves(ana, 40_000)
  await saves(ben, 3000)
  t.diagnostic(`whole slates in the room: ${newest.join(', ')}; offered: ${ana.kept.join(', ')}`)
  assert.deepEqual([ana, ben].map((one) => ['a', 'b', 'c'].map((id) => one.text(id))).concat([texts(srv.board.nodes)]), thrice(['a then', 'b now', 'c now']))
  assert.deepEqual([ana.kept, ben.kept, standsOn(ana)], [['a: a, hers'], [], all])
})

// A person's undo sends the whole slate as their page has it. What crosses it on the way is newer, and stays.
/** One takes a step back, as the engine does it: what the room said is laid first. `step(nodes)` changes the slate. */
const undoes = async (one, step) => {
  do { await one.whenBuilt(); await one.collab.whenApplied() } while (one.whenBuilt()) // eslint-disable-line no-await-in-loop
  const [was, now] = [JSON.parse(one.exportJSON()), JSON.parse(one.exportJSON())]
  step(now.nodes)
  const did = one.undoRedo.changesSince(was, now)
  one.mine(() => one.invoker.onSlateReplaced({ data: { snapshot: JSON.stringify(now) } }))
  one.broadcast('onSlateReplaced', { action: 'undo', snapshot: JSON.stringify(now), removed: [], did })
}
const words = (id, text) => (nodes) => { nodes.find((one) => one.options.id === id).options.text = text }
for (const lag of [0, 60, 200]) for (const gap of [-150, -60, -20, 0, 20, 60, 150]) run(`her words and a teammate's undo cross: both stay (${lag} ms on the way, hers ${gap} ms after the undo)`, async (t) => {
  const { srv, hub, ana, ben, press, texts } = await pressed(t)
  press(then)
  await pass(3000)
  hub.lag = lag
  setTimeout(() => undoes(ben, words('b', 'b, taken back')), 200)
  setTimeout(() => { say(ana, 'onNodeTextChanged', { id: 'c', text: 'c, hers' }); ana.save() }, 200 + gap)
  await pass(4000)
  for (const one of [ben, ana]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  const all = ['a then', 'b, taken back', 'c, hers']
  assert.deepEqual([ana, ben].map((one) => ['a', 'b', 'c'].map((id) => one.text(id))).concat([texts(srv.board.nodes)]), thrice(all))
  assert.deepEqual([ana.kept, ben.kept], [[], []])
})
// An undo of adding a note, with a teammate's change of that note on its way: the note stays, with what they did, for everyone,
// also where their page is gone by the time the undo is stored. Who pressed Undo is told once. Unchanged, the note goes.
const added = async (t, how, look = {}) => {
  const all = await pressed(t, how)
  const { ana, ben } = all
  saidLater.length = 0
  say(ben, 'onNodeAdded', { id: 'd', nodeOptions: { ...note('d', 'd then', 300).options, ...look } })
  await ben.save(); await pass(1000)
  assert.equal(ana.text('d'), 'd then')
  const now = (nodes) => nodes.filter((one) => one.options.id === 'd').map(({ options }) => [options.text, options.xPos])
  return { ...all, all: () => [...[ana, ben].map((one) => now(JSON.parse(one.exportJSON()).nodes)), now(all.srv.board.nodes)], told: () => saidLater.filter((one) => one.slate === ben).length }
}
const goes = (nodes) => { nodes.splice(nodes.findIndex((one) => one.options.id === 'd'), 1) }
for (const versioned of [false, true]) for (const [what, type, data, is] of [
  ['words', 'onNodeTextChanged', { id: 'd', text: 'd, hers' }, ['d, hers', 300]], ['a move', 'onNodesMove', { nodes: [{ id: 'd', x: 777, y: 0 }] }, ['d then', 777]],
]) for (const [lag, gap] of [[80, -60], [80, 20], [250, -200], [250, -60], [250, 20], [250, 200]]) for (const closes of [false, true]) {
  // (each before the undo has reached her, and after he could have heard of hers)
  run(`his undo of a new note and her change of it cross: the note stays (${what}, ${lag} ms on the way, hers ${gap} ms after the undo${closes ? ', and her page closes' : ''}${versioned ? ', on a version' : ''})`, async (t) => {
    const { hub, ana, ben, press, all, told } = await added(t)
    if (versioned) { press([...then, note('d', 'd then', 300)]); await pass(3000) }
    hub.lag = lag
    setTimeout(() => undoes(ben, goes), 200)
    setTimeout(async () => {
      say(ana, type, data)
      const saving = ana.save()
      if (!closes) return
      await saving
      const line = [...hub.pages].find((one) => one.doc === ana.collab.doc)
      line.off = true; hub.pages.delete(line)
    }, 200 + gap)
    await pass(1000)
    for (const one of closes ? [ben] : [ben, ana, ben]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
    const [hers, his, stored] = all()
    assert.deepEqual([his, stored, ...(closes ? [] : [hers])], [[is], [is], ...(closes ? [] : [[is]])])
    assert.equal(told(), 1)
  })
}
// Two teammates change it, neither having heard of the other's change nor of his undo. Whoever tells the room of the note again has it
// without the other's: that is older than what the other said, on every page, on one opened later, and in what that one saves.
for (const lag of [0, 80]) for (const types of [20, 60, 150, 300]) for (const moves of [0, 40, 100, 300, 600]) run(`his undo of a new note and what two teammates did to it: both stay, also on a page opened later (${lag} ms on the way, words ${types} ms and a move ${moves} ms after the undo)`, async (t) => {
  const { srv, hub, ana, ben, pages, enter } = await added(t, { people: ['ana', 'ben', 'cy'] })
  hub.lag = lag
  setTimeout(() => undoes(ben, goes), 200)
  setTimeout(() => { if (ana.text('d') === undefined) return; say(ana, 'onNodeTextChanged', { id: 'd', text: 'd, hers' }); ana.save() }, 200 + types)
  setTimeout(() => { if (!JSON.parse(pages.cy.exportJSON()).nodes.some((one) => one.options.id === 'd')) return; say(pages.cy, 'onNodesMove', { nodes: [{ id: 'd', x: 777, y: 0 }] }); pages.cy.save() }, 200 + moves)
  await pass(3000)
  for (const one of [ben, ana, pages.cy, ben]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  const of = (nodes) => nodes.filter((one) => one.options.id === 'd').map(({ options }) => [options.text, options.xPos])[0] ?? null
  const late = await enter('dee')
  // (as that page does: it asks which of what the room holds is older than an agent's edit. No agent was here, so the answer changes nothing)
  const looks = checkRoom(late, { exported: () => exportForSave(late), typed: () => new Map(), ask: async (values) => ({ stored: await noAgent.storedInstead(clone(srv.board), values) }) })
  t.after(looks.stop)
  await pass(1500); await looks.done
  assert.equal(late.uncheckedRoom?.(exportForSave(late)) ?? null, null)
  const now = () => [...Object.values(pages).map((one) => of(JSON.parse(one.exportJSON()).nodes)), of(srv.board.nodes)]
  // (a change made before the undo was heard there: later than that there is no note to change)
  const is = [types < lag || (moves <= types && moves < lag) ? 'd, hers' : 'd then', moves < lag ? 777 : 300]
  const seen = now()
  assert.equal(new Set(seen.map((one) => JSON.stringify(one))).size, 1, JSON.stringify(seen))
  if (types < lag) assert.equal(seen[0]?.[0], is[0])
  if (moves < lag) assert.equal(seen[0]?.[1], is[1])
  say(late, 'onNodeTextChanged', { id: 'c', text: 'c, by a later page' }); const saving = late.save(); await pass(1000); await saving
  assert.deepEqual(now(), seen)
})
// (the server writes this color without its mark: its own way of writing a value is nobody's change)
run('his undo of a new note the server stored its own way takes it away all the same', async (t) => {
  const { srv, ana, ben, all, told } = await added(t, {}, { backgroundColor: '#ffeeaa;' })
  assert.equal(srv.board.nodes.find((one) => one.options.id === 'd').options.backgroundColor, '#ffeeaa')
  await undoes(ben, goes); await pass(1000)
  for (const one of [ben, ana, ben]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  assert.deepEqual([...all(), told()], [[], [], [], 0])
})
// (the slate remembers its last 64 saves only, and a teammate has made more since)
run('so it does after a teammate has saved many times: they are heard by then', async (t) => {
  const { srv, ana, ben, all, told } = await added(t, {}, { backgroundColor: '#ffeeaa;' })
  const saves = async (one, id, x) => { say(one, 'onNodesMove', { nodes: [{ id, x, y: 0 }] }); const saving = one.save(); await pass(100); await saving }
  for (let i = 0; i < 80; i += 1) await saves(ana, 'c', 1000 + i) // eslint-disable-line no-await-in-loop
  await saves(ben, 'a', 500); await pass(11000)
  assert.ok(srv.board.revision > 80 && srv.board.recentTouches.length <= 64)
  await undoes(ben, goes); await pass(1000)
  for (const one of [ben, ana, ben]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  assert.deepEqual([...all(), told()], [[], [], [], 0])
})
run('her change of his new note stays where he has saved something else since, and has not heard of hers; her page closes', async (t) => {
  const { srv, hub, ana, ben, all, told } = await added(t)
  hub.lag = 400
  setTimeout(() => { say(ana, 'onNodeTextChanged', { id: 'd', text: 'd, hers' }); ana.save() }, 100)
  setTimeout(() => { say(ben, 'onNodesMove', { nodes: [{ id: 'a', x: 500, y: 0 }] }); ben.save() }, 200)
  setTimeout(() => {
    assert.equal(srv.board.nodes.find((one) => one.options.id === 'd').options.text, 'd, hers')
    assert.equal(ben.text('d'), 'd then')
    undoes(ben, goes); ben.save()
    const line = [...hub.pages].find((one) => one.doc === ana.collab.doc)
    line.off = true; hub.pages.delete(line)
  }, 350)
  await pass(3000)
  for (let i = 0; i < 2; i += 1) { const saving = ben.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  assert.deepEqual([...all().slice(1), told()], [[['d, hers', 300]], [['d, hers', 300]], 1])
})
run('his undo of a new note nobody has changed takes it away for everyone, and nothing is said', async (t) => {
  const { ana, ben, all, told } = await added(t)
  await undoes(ben, goes)
  // (a change of another note is no reason to keep this one)
  say(ana, 'onNodeTextChanged', { id: 'c', text: 'c, hers' })
  await pass(1000)
  for (const one of [ana, ben, ana]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  assert.deepEqual([...all(), told()], [[], [], [], 0])
})
// His page tells the room its whole slate (of a version, say) before her slip and her undo of it reach him: that slate is the later
// one, so the room drops the undo, and what it says of the note looks just like what her undo went back to.
for (const tells of [0, 40, 80, 120]) run(`her undo of a slip and a teammate's whole slate cross: the slip is gone for him too (told ${tells} ms after the undo)`, async (t) => {
  const { srv, hub, ana, ben, press, texts } = await pressed(t)
  press(then)
  await pass(3000)
  hub.lag = 250
  setTimeout(() => say(ana, 'onNodeTextChanged', { id: 'b', text: 'b, a slip' }), 200)
  setTimeout(() => undoes(ana, words('b', 'b now')), 300)
  // (a telling waits 150 ms)
  setTimeout(() => tellRoom(ben), 150 + tells)
  await pass(6000)
  for (const one of [ana, ben]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  assert.deepEqual([ana, ben].map((one) => ['a', 'b', 'c'].map((id) => one.text(id))).concat([texts(srv.board.nodes)]), thrice(['a then', 'b now', 'c now']))
})
// An undo made without knowing of a version comes later than it by the clock. On a page that has the version, only what the version
// left alone is drawn of it, and with the time it was made at: what its person did right after is newer.
for (const lag of [0, 250]) for (let at = 60; at <= 900; at += 60) run(`her undo ${at} ms after a teammate pressed Restore, which she hears of after 300: the version stands, and so does what else she took back (${lag} ms on the way)`, async (t) => {
  const { srv, hub, ana, ben, press, texts } = await pressed(t, { heard: 300, benHears: 60 })
  for (const [id, text] of [['a', 'a, a slip'], ['b', 'b, a slip']]) say(ana, 'onNodeTextChanged', { id, text })
  await pass(100)
  await ana.save(); await pass(1000)
  hub.lag = lag
  const back = (nodes) => { words('b', 'b, taken back')(nodes); if (at < 300) words('a', 'a, taken back')(nodes) }
  press([note('a', 'a then'), note('b', 'b, a slip', 100), note('c', 'c now', 200)])
  setTimeout(() => undoes(ana, back), at)
  await pass(6000)
  for (const one of [ben, ana, ben]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  assert.deepEqual([ana, ben].map((one) => ['a', 'b', 'c'].map((id) => one.text(id))).concat([texts(srv.board.nodes)]), thrice(['a then', 'b, taken back', 'c now']))
})
run('an undo from before a version is as old as it was made, on a page that has the version', async (t) => {
  const { hub, ana, ben, press } = await pressed(t, { heard: 2500, benHears: 60 })
  press(then)
  await pass(1500)
  hub.lag = 250
  await undoes(ana, words('b', 'b, taken back'))
  const last = () => [...hub.doc.getMap('collabPackages').values()].findLast((one) => one?.type === 'onSlateReplaced')
  await pass(300)
  const { timestamp, clientID } = last()
  await pass(400)
  assert.equal(ben.text('b'), 'b, taken back')
  hub.lag = 0
  tellRoom(ben)
  await pass(300)
  assert.deepEqual([last().data.action, last().data.at.notes.b['options.text']], ['superseded', [timestamp, clientID]])
  await pass(5000)
})
// What whoever restored did after the press goes with the slate as it was. They are told so, also when they go on with that note
// at once, and when a teammate's page has brought the version here first.
for (const [first, hears] of [['his own page draws it', { heard: 900, benHears: 60 }], ['her page brings it first', { heard: 60, benHears: 700 }]]) for (const goesOn of [false, true]) run(`he writes right after he pressed Restore${goesOn ? ', and moves that note as soon as the version is there' : ''}: he is told (${first})`, async (t) => {
  const { srv, ana, ben, press, texts } = await pressed(t, hears)
  const done = press(then)
  await pass(20)
  say(ben, 'onNodeTextChanged', { id: 'a', text: 'a, his' })
  for (let ms = 0; goesOn && ms < 4000 && !(ben.text('a') === 'a then'); ms += 20) await pass(20) // eslint-disable-line no-await-in-loop
  if (goesOn) say(ben, 'onNodesMove', { nodes: [{ id: 'a', x: 555, y: 0 }] })
  await pass(6000)
  assert.equal((await done).replaced, true)
  for (const one of [ben, ana]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  assert.deepEqual([ana, ben].map((one) => one.text('a')).concat(texts(srv.board.nodes)[0]), thrice('a then'))
})
run('he restores and does nothing else: he is told of nothing', async (t) => {
  const { press } = await pressed(t)
  const done = press(then)
  await pass(6000)
  assert.equal((await done).replaced, false)
})
run('an undo says when each thing was last changed only where the slate stands on a version', async (t) => {
  const { hub, ana, ben, press } = await pressed(t)
  const last = () => [...hub.doc.getMap('collabPackages').values()].findLast((one) => one?.type === 'onSlateReplaced').data
  await undoes(ben, words('b', 'b, before any version')); await pass(500)
  assert.equal(last().at, undefined)
  press(then); await pass(3000)
  say(ana, 'onNodeTextChanged', { id: 'c', text: 'c, hers' }); await pass(300)
  await undoes(ben, words('b', 'b, after it')); await pass(500)
  assert.ok(last().at.notes.c['options.text'])
  assert.deepEqual([ana, ben].map((one) => [one.text('b'), one.text('c')]), [['b, after it', 'c, hers'], ['b, after it', 'c, hers']])
})
for (const slow of [300, 600, 900, 1500]) run(`an answer that comes late (${slow} ms) is not drawn over a later version the room has brought`, async (t) => {
  const { srv, ana, ben, press, texts } = await pressed(t, { heard: 60, benHears: 60 })
  const later = [note('a', 'a, second version'), note('b', 'b now', 100), note('c', 'c now', 200)]
  press(then)
  await pass(60)
  // (her page has asked for the first version: what it is told holds that one, though the second is there by then)
  ana.slow = slow
  await pass(40)
  ana.slow = 0
  // (he had not heard of the second: his page takes this back, and tells the room so with that version on it)
  say(ben, 'onNodeTextChanged', { id: 'a', text: 'a, his' })
  srv.restore(later)
  setTimeout(() => ben.tell(srv.runs.at(-1)), 60)
  setTimeout(() => ana.tell(srv.runs.at(-1)), 2500)
  // (neither her words nor the number of the version her page says it stands on ever go back)
  const seen = []
  const now = () => `${ana.text('a')}, on ${standsOn(ana)}`
  for (let ms = 0; ms < 6000; ms += 20) { await pass(20); if (seen.at(-1) !== now()) seen.push(now()) } // eslint-disable-line no-await-in-loop
  const second = seen.findIndex((one) => one.startsWith('a, second version'))
  assert.deepEqual(seen.slice(second), [`a, second version, on ${standsOn(srv.board)}`], `her page showed: ${seen.join(' | ')}`)
  for (const one of [ben, ana]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  const all = ['a, second version', 'b now', 'c now']
  assert.deepEqual([ana, ben].map((one) => ['a', 'b', 'c'].map((id) => one.text(id))).concat([texts(srv.board.nodes)]), thrice(all))
})
run('an undo reaches a page before the version does: what it took back is not put back there', async (t) => {
  const { srv, ana, ben, press, texts } = await pressed(t, { heard: 900, benHears: 150 })
  press(then)
  await pass(500)
  say(ben, 'onNodeTextChanged', { id: 'b', text: 'b, a slip' })
  await pass(200)
  await undoes(ben, words('b', 'b now'))
  await pass(4000)
  for (const one of [ben, ana]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  const all = ['a then', 'b now', 'c now']
  assert.deepEqual([ana, ben].map((one) => ['a', 'b', 'c'].map((id) => one.text(id))).concat([texts(srv.board.nodes)]), thrice(all))
  assert.deepEqual([ana.kept, ben.kept], [[], []])
})
for (let at = 0; at <= 440; at += 40) run(`the person who restored writes while it is drawn, a teammate's page being quicker (${at} ms after they hear of it): it stays`, async (t) => {
  const { srv, ana, ben, press, texts } = await pressed(t, { heard: 300, benHears: 2500 })
  press(then)
  await pass(100)
  // (she has not heard of it yet: her page takes this back, and tells the room so with the version on it)
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, hers' })
  await pass(2440)
  setTimeout(() => { say(ben, 'onNodeTextChanged', { id: 'c', text: 'c, his' }); ben.save() }, at)
  await pass(4000)
  for (const one of [ben, ana]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  const all = ['a then', 'b now', 'c, his']
  assert.deepEqual([ana, ben].map((one) => ['a', 'b', 'c'].map((id) => one.text(id))).concat([texts(srv.board.nodes)]), thrice(all))
})
// The second version comes with a teammate's slate, which waits until the first is drawn, and the first waits for all the room has
// said: but for that one, or both would wait without end (drawRestored.mjs roomLaid).
run('a teammate\'s page brings the second version while this one still reads the first: both are drawn, and her words are offered', { timeout: 60_000 }, async (t) => {
  const { srv, ana, ben, press, texts } = await pressed(t, { heard: 200, benHears: 60 })
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, hers' })
  ana.slow = 1500
  press(then)
  await pass(400)
  // (he takes back what crossed the version: his whole slate has it on it, and her page is on the first by that)
  say(ana, 'onNodeTextChanged', { id: 'c', text: 'c, hers' })
  tellRoom(ben)
  await pass(300)
  srv.restore([note('a', 'a, second version'), note('b', 'b, second version', 100), note('c', 'c now', 200)])
  await pass(20)
  ben.tell(srv.runs.at(-1))
  await pass(300)
  tellRoom(ben)
  await pass(20_000)
  setTimeout(() => ana.tell(srv.runs.at(-1)), 20)
  await pass(5000)
  for (const one of [ben, ana]) { const saving = one.save(); await pass(6000); await saving } // eslint-disable-line no-await-in-loop
  const all = ['a, second version', 'b, second version', 'c, hers']
  assert.deepEqual([ana, ben].map((one) => ['a', 'b', 'c'].map((id) => one.text(id))).concat([texts(srv.board.nodes)]), thrice(all))
  assert.deepEqual([ana.kept, standsOn(ana)], [['a: a, hers'], restoreOf(srv.board.options.collabBaseline)])
})
for (const [name, lays] of Object.entries({
  'something in the room is never done being drawn': (one) => one.collab.run(() => new Promise(() => {})),
  'the room never falls silent': (one) => { for (let ms = 0; ms < 12_000; ms += 100) setTimeout(() => one.collab.run(() => new Promise((done) => { setTimeout(done, 150) })), ms) },
})) run(`${name}: the version is there after five seconds, whole, and until then the slate as it was`, { timeout: 60_000 }, async (t) => {
  const { srv, ana, ben, press, texts } = await pressed(t)
  lays(ana)
  await pass(100)
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, hers' })
  press([note('a', 'a then'), note('b', 'b then', 100), note('c', 'c now', 200)])
  const seen = []
  for (let ms = 0; ms < 8000; ms += 20) { await pass(20); const now = ['a', 'b', 'c'].map((id) => ana.text(id)).join(' | '); if (seen.at(-1)?.[1] !== now) seen.push([ms, now]) } // eslint-disable-line no-await-in-loop
  t.diagnostic(JSON.stringify(seen))
  assert.deepEqual(seen.map(([, now]) => now), ['a, hers | b now | c now', 'a then | b then | c now'], 'never half of it')
  assert.ok(seen[1][0] > 4900 && seen[1][0] < 6000, `there after ${seen[1][0]} ms`)
  assert.deepEqual(ana.kept, ['a: a, hers'], 'and what it replaced of hers is offered to her')
  say(ana, 'onNodeTextChanged', { id: 'c', text: 'c, hers after it' })
  const saving = ana.save(); await pass(8000); await saving
  assert.deepEqual([texts(srv.board.nodes), ['a', 'b', 'c'].map((id) => ben.text(id))], [['a then', 'b then', 'c, hers after it'], ['a then', 'b then', 'c, hers after it']])
})
// Something in the room is never done being laid on her page. The version is drawn there after five seconds, but her page can't tell
// the room its slate: that would take out of the room what it has not seen. His page has drawn what she did before she knew of the
// version over it, and nobody would tell him that it no longer holds.
for (const [what, type, data, over] of [['words on a note the version changes', 'onNodeTextChanged', { id: 'a', text: 'HERS' }, true], ['a move of a note the version changes', 'onNodesMove', { nodes: [{ id: 'a', x: 777, y: 0 }] }, true],
  ['words on another note', 'onNodeTextChanged', { id: 'c', text: 'HERS' }, false], ['a new note', 'onNodeAdded', { nodeOptions: note('n', 'HERS', 400).options }, false]]) for (const at of [200, 3000]) for (const saves of [0, 1000, 7000]) {
  run(`a room that is never done being laid on her page: ${what}, ${at} ms after${saves ? `, he saves ${saves} ms after that` : ''}: all show the same`, { timeout: 60_000 }, async (t) => {
    const { srv, ana, ben, press } = await pressed(t)
    ana.collab.run(() => new Promise(() => {}))
    await pass(100)
    press([note('a', 'a then', 50), note('b', 'b now', 100), note('c', 'c now', 200)])
    await pass(150 + at)
    say(ana, type, data)
    if (saves) setTimeout(() => ben.save(), saves)
    await pass(500)
    for (let n = 0; n < 2; n += 1) { const saving = ana.save(); await pass(10_000); await saving } // eslint-disable-line no-await-in-loop
    await pass(20_000)
    // (as any later change of his saves too)
    if (saves) { const saving = ben.save(); await pass(8000); await saving }
    const seen = (nodes) => nodes.map(({ options: { id, text, xPos } }) => `${id} ${text} ${xPos}`).sort()
    const stored = seen(srv.board.nodes)
    assert.deepEqual([ana, ben].map((one) => seen(JSON.parse(one.exportJSON()).nodes)), [stored, stored])
    // hers is stored, or offered to her
    assert.equal(stored.some((one) => /HERS|777/.test(one)), !over)
    assert.equal(ana.kept.length, over ? 1 : 0)
  })
}
// Who opens the slate after that has the stored one, and what the room holds on it: her change from before, and that it no longer holds.
for (const again of [false, true]) for (const listens of ['before', 'after']) run(`opened after a room was never done being laid on a teammate's page${again ? ', and after one more version' : ''}, listening ${listens} it has the room: the stored slate`, { timeout: 60_000 }, async (t) => {
  const { srv, hub, ana, ben, press } = await pressed(t)
  ana.collab.run(() => new Promise(() => {}))
  await pass(100)
  press([note('a', 'a then', 50), note('b', 'b now', 100), note('c', 'c now', 200)])
  await pass(350)
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'HERS' })
  await pass(500)
  const saving = ana.save(); await pass(20_000); await saving
  assert.ok([...hub.doc.getMap('collabPackages').values()].some((one) => one?.type === 'onTakenBack'))
  if (again) { await srv.restore([note('a', 'a, second version', 60), note('b', 'b now', 100), note('c', 'c now', 200)]); for (const one of [ana, ben]) one.tell(srv.runs.at(-1)); await pass(4000) }
  const late = canvas(structuredClone({ options: srv.board.options, shareId: 'press', nodes: srv.board.nodes }))
  late.saveBase = Object.assign(saveBaseOf(srv.board), { revision: srv.board.revision })
  const listen = () => { t.after(whenBehind(late, () => {})); t.after(setAsideWhenOvertaken(late)) }
  if (listens === 'before') listen()
  await late.join(hub)
  t.after(() => late.collab.destroy())
  // (the engine doesn't know the word before that, and says so)
  if (listens === 'after') { assert.deepEqual(notDrawn.splice(0).map(([, type]) => type), ['onTakenBack']); listen() }
  await pass(3000)
  const seen = (nodes) => nodes.map(({ options: { id, text, xPos } }) => `${id} ${text} ${xPos}`).sort()
  assert.deepEqual([late, ben].map((one) => seen(JSON.parse(one.exportJSON()).nodes)), [seen(srv.board.nodes), seen(srv.board.nodes)])
  assert.equal(late.text('a'), again ? 'a, second version' : 'a then')
})
// Her page said by name what no longer holds, and somebody changed that very note since: a page that opens then shows the newer.
for (const who of ['ana', 'ben']) for (const [how, type, data, has] of [['words', 'onNodeTextChanged', { id: 'a', text: 'NEW' }, (o) => o.text === 'NEW'], ['place', 'onNodesMove', { nodes: [{ id: 'a', x: 901, y: 0 }] }, (o) => o.xPos === 901]]) for (const listens of ['before', 'after']) for (const saved of [true, false]) {
  run(`opened after a room was never done, and ${who} changed the ${how} since${saved ? ', saved' : ''} (listening ${listens} it has the room): the newer stays, also once that page saves`, { timeout: 90_000 }, async (t) => {
    const { srv, hub, ana, ben, press } = await pressed(t)
    ana.collab.run(() => new Promise(() => {}))
    await pass(100)
    press([note('a', 'a then', 50), note('b', 'b now', 100), note('c', 'c now', 200)])
    await pass(350)
    if (how === 'words') say(ana, 'onNodeTextChanged', { id: 'a', text: 'HERS' }); else say(ana, 'onNodesMove', { nodes: [{ id: 'a', x: 777, y: 0 }] })
    await pass(500)
    const saving = ana.save(); await pass(20_000); await saving
    assert.ok([...hub.doc.getMap('collabPackages').values()].some((one) => one?.type === 'onTakenBack'))
    const one = { ana, ben }[who]
    say(one, type, structuredClone(data))
    if (saved) { const again = one.save(); await pass(8000); await again } else await pass(500)
    const late = canvas(structuredClone({ options: srv.board.options, shareId: 'press', nodes: srv.board.nodes }))
    late.saveBase = Object.assign(saveBaseOf(srv.board), { revision: srv.board.revision })
    const listen = () => { t.after(whenBehind(late, () => {})); t.after(setAsideWhenOvertaken(late)) }
    if (listens === 'before') listen()
    await late.join(hub)
    t.after(() => late.collab.destroy())
    if (listens === 'after') { assert.deepEqual(notDrawn.splice(0).filter(([, said]) => said !== 'onTakenBack'), []); listen() }
    await pass(4000)
    say(late, 'onNodeTextChanged', { id: 'b', text: 'b, late' })
    const last = saveSlateLite({ slate: late, hasLocalEdit: true, routeKey: 'press' }); await pass(6000); await last
    const shown = (nodes) => has(nodes.find((each) => each.options.id === 'a').options)
    assert.deepEqual([shown(late.nodes.allNodes), shown(ben.nodes.allNodes), saved ? shown(srv.board.nodes) : true], [true, true, true])
  })
}
// A room that is only slow is not told anything too early: what he does meanwhile is hers too in the end.
run('a room that takes 40 s to be laid on her page: nobody loses anything done meanwhile', { timeout: 60_000 }, async (t) => {
  const { srv, ana, ben, press } = await pressed(t)
  press([note('a', 'a then', 50), note('b', 'b now', 100), note('c', 'c now', 200)])
  for (let ms = 0; ms < 40_000; ms += 100) setTimeout(() => ana.collab.run(() => new Promise((done) => { setTimeout(done, 100) })), ms)
  await pass(300)
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'HERS' })
  await pass(7000)
  say(ben, 'onNodeTextChanged', { id: 'b', text: 'b, his' })
  await pass(3000)
  say(ben, 'onNodeAdded', { nodeOptions: note('n', 'his note', 400).options })
  await pass(4000)
  say(ben, 'onNodesMove', { nodes: [{ id: 'c', x: 555, y: 0 }] })
  await pass(60_000)
  for (const one of [ana, ben, ana]) { const saving = one.save(); await pass(8000); await saving } // eslint-disable-line no-await-in-loop
  const seen = (nodes) => nodes.map(({ options: { id, text, xPos } }) => `${id} ${text} ${xPos}`).sort()
  assert.deepEqual([JSON.parse(ana.exportJSON()).nodes, JSON.parse(ben.exportJSON()).nodes, srv.board.nodes].map(seen), thrice(['a a then 50', 'b b, his 100', 'c c now 555', 'n his note 400']))
  assert.deepEqual([ana.kept, ben.kept], [['a: HERS'], []])
})

// What a version replaces of hers is offered to her, and it is nowhere else: the page asks before it closes, and once it is gone
// the offer (or, before there is one, the change itself) is still on this device, for her alone, until she has it back or closes it.
/** Her page goes without a word, and she opens the slate again: what it is offered then, on the slate as it is by now. */
async function reloaded(t, srv, hub, { as = 'ana', sends = false } = {}) {
  here = as
  t.after(() => { here = 'ana' })
  const again = canvas(structuredClone({ options: srv.board.options, shareId: 'press', nodes: srv.board.nodes }))
  again.saveBase = Object.assign(saveBaseOf(srv.board), { revision: srv.board.revision })
  await again.join(hub)
  t.after(() => again.collab.destroy())
  const opened = { ...await srv.open(0, true), accessLevel: CONSTANTS.slateAccessPermissions.edit.id }
  // (nothing of it is sent by itself)
  const answers = answer
  if (!sends) answer = async (method) => { throw new Error(`${method} as the slate opens`) }
  const kept = await page.sendKept('press', 0, { opened, open: async () => opened }).finally(() => { answer = answers })
  const shown = []
  const notices = page.keptOffers('press', kept.restored ?? [], { slate: again, show: (one) => shown.push(one) })
  return { again, kept, notices, shown }
}
/** One presses a button of a notice, as client/main.jsx does it: it closes first. */
const presses = async (notice, way) => { notice.onClose(); await notice[way]?.run(); await settle() }
const asksFirst = (t) => {
  const listening = new Set()
  const { addEventListener, removeEventListener } = window
  Object.assign(window, { addEventListener: (type) => { listening.add(type) }, removeEventListener: (type) => { listening.delete(type) } })
  t.after(() => Object.assign(window, { addEventListener, removeEventListener }))
  return () => listening.has('beforeunload')
}
async function replaced(t, { what, busy, gone }) {
  member = true
  t.after(async () => { member = false; await deviceSlates.forgetAll() })
  const rig = await pressed(t)
  const { srv, ana, press } = rig
  const asks = asksFirst(t)
  await page.rememberLoaded({ key: 'press', slateBase: { ...clone(srv.board), userId: 'ana' }, accessLevel: { isEditable: true } })
  t.after(page.keepWhileOffline('press', () => ana))
  if (busy) ana.collab.run(() => new Promise((done) => { setTimeout(done, 7000) }))
  await pass(100)
  // (with the room quiet: the version is stored, and her page has not heard of it yet)
  press([note('a', 'a then', 50), note('b', 'b now', 100), note('c', 'c now', 200)])
  await pass(busy ? 650 : 100)
  if (what === 'words') say(ana, 'onNodeTextChanged', { id: 'a', text: 'HERS' }); else say(ana, 'onNodesMove', { nodes: [{ id: 'a', x: 777, y: 0 }] })
  // (as Canvas.jsx does it)
  const show = []
  const { tell } = ana
  ana.tell = async (run) => { const was = ana.patches.length; const drawn = await tell(run); if (!drawn) return drawn; const [patch] = ana.patches.slice(was); if (patch) show.push(page.backOffer('press', patch, { slate: ana, show: (one) => show.push(one) })); else page.nothingToOffer('press'); return drawn }
  await pass(60)
  ana.save()
  await pass(gone)
  return { ...rig, asks, show }
}
for (const what of ['words', 'a move']) for (const [busy, gone] of [[false, 1000], [true, 1000], [true, 3000], [true, 7000]]) run(`RELOAD: ${what} a version replaced are offered again (${busy ? 'the room is busy for 7 s' : 'the room is quiet'}, gone ${gone} ms after her save), and put on the slate as it is then`, { timeout: 60_000 }, async (t) => {
  const { srv, hub, ben, asks, show } = await replaced(t, { what, busy, gone })
  const mine = (one) => /HERS|777/.test(JSON.stringify(one) ?? '')
  assert.equal(mine(srv.board.nodes), false)
  if (show.length) assert.ok(asks(), 'the page asks before it closes')
  assert.equal(mine(await deviceSlates.waits('press', 'ana')), true)
  // meanwhile he moves the note, or rewords it
  if (what === 'words') say(ben, 'onNodesMove', { nodes: [{ id: 'a', x: 333, y: 0 }] }); else say(ben, 'onNodeTextChanged', { id: 'a', text: 'a, his' })
  await pass(100)
  const saving = ben.save(); await pass(12_000); await saving
  // someone else on this computer is offered nothing
  assert.equal((await reloaded(t, srv, hub, { as: 'ben' })).notices.length, 0)
  const { again, kept, notices } = await reloaded(t, srv, hub)
  await pass(500)
  assert.deepEqual([notices.length, kept.refused, kept.waiting], [1, undefined, undefined])
  const [notice] = notices
  assert.deepEqual([notice.text, notice.line2, notice.action.label, notice.holds, notice.of], ['An earlier version of this slate was restored.', 'What you changed to a note isn\'t in it.', 'Put mine back', true, 'ana'])
  // (gone before her page could tell the room, his page still shows hers, and his save has stored it: then it is no news)
  if (!busy || gone === 7000) assert.equal(mine(srv.board.nodes) || mine(JSON.parse(again.exportJSON()).nodes), false)
  const pressing = presses(notice, 'action'); await pass(2000); await pressing
  const { options: { text, xPos } } = JSON.parse(again.exportJSON()).nodes.find((one) => one.options.id === 'a')
  assert.deepEqual([text, xPos], what === 'words' ? ['HERS', 333] : ['a, his', 777])
  assert.deepEqual(await deviceSlates.waits('press', 'ana'), [])
})
run('RELOAD: an offer closed is not made again, and one that could not be put back is', { timeout: 60_000 }, async (t) => {
  const { srv, hub, asks, show } = await replaced(t, { what: 'words', busy: false, gone: 3000 })
  assert.deepEqual([show.length, asks()], [1, true])
  // (its slate can't be drawn just now)
  const first = await reloaded(t, srv, hub)
  first.again.exportJSON = () => { throw new Error('not drawn') }
  await presses(first.notices[0], 'action')
  assert.deepEqual([first.shown.map((one) => one.line2), asks()], [['What you changed could not be put back. Try again.'], true])
  const second = await reloaded(t, srv, hub)
  assert.equal(second.notices.length, 1)
  await presses(second.notices[0], 'none')
  await pass(100)
  assert.deepEqual([(await reloaded(t, srv, hub)).notices.length, await deviceSlates.waits('press', 'ana')], [0, []])
})
run('RELOAD: what was kept as the page went and what the server had left out before are one offer', { timeout: 60_000 }, async (t) => {
  const { srv, hub, ana } = await replaced(t, { what: 'words', busy: true, gone: 1000 })
  // (as `pagehide` does it: all the page holds that is not saved)
  await deviceSlates.keepPending({ key: 'press', userId: 'ana', slate: exportForSave(ana), saveBase: ana.saveBase, page: (await deviceSlates.waits('press', 'ana'))[0].page, access: 'edit', edits: page.editsOf('press').stateFor(ana.saveBase) })
  assert.equal((await deviceSlates.waits('press', 'ana')).length, 2)
  const { notices } = await reloaded(t, srv, hub, { sends: true })
  assert.deepEqual([notices.length, (await deviceSlates.waits('press', 'ana')).length], [1, 1])
  await pass(9000)
})

run('RELOAD: once she has signed out, nobody is offered them on this device, she herself included', { timeout: 60_000 }, async (t) => {
  const { srv, hub } = await replaced(t, { what: 'words', busy: false, gone: 3000 })
  assert.equal((await deviceSlates.waits('press', 'ana')).length, 1)
  // (what signing out does: offlineDevice.js forgetDevice)
  await deviceSlates.forgetAll()
  await settle()
  assert.deepEqual([await deviceSlates.waits('press', 'ana'), (await reloaded(t, srv, hub)).notices.length, (await reloaded(t, srv, hub, { as: 'ben' })).notices.length], [[], 0, 0])
})

// THE LIMIT of the five seconds, written down so that it isn't forgotten. The version is on the page then although a teammate's older
// change still waits to be laid: laid at last, it goes over what this page's person did on the version, and nobody is told. In
// 240 rounds the wait never came near it (0.8 s at most).
run('LIMIT: a room that takes longer than five seconds still lays a teammate\'s older change over what was done on the version', { timeout: 60_000, skip: !process.env.LIMITS && 'known: only if the room is not laid within five seconds' }, async (t) => {
  const { srv, ana, ben, press, texts } = await pressed(t)
  ana.collab.run(() => new Promise((done) => { setTimeout(done, 6500) }))
  say(ben, 'onNodesMove', { nodes: [{ id: 'c', x: 900, y: 0 }] })
  await pass(600)
  press([note('a', 'a then'), note('b', 'b then', 100), note('c', 'c now', 200)])
  await pass(5700)
  assert.equal(ana.text('a'), 'a then', 'the version is there')
  say(ana, 'onNodesMove', { nodes: [{ id: 'c', x: 700, y: 0 }] })
  await pass(3000)
  const saving = ana.save(); await pass(8000); await saving
  const place = (nodes) => nodes.find((each) => each.options.id === 'c').options.xPos
  t.diagnostic(JSON.stringify({ ana: place(ana.nodes.allNodes), ben: place(ben.nodes.allNodes), stored: place(srv.board.nodes), kept: ana.kept, texts: texts(srv.board.nodes) }))
  assert.ok(place(srv.board.nodes) === 700 || ana.kept.some((one) => one.startsWith('c')), 'hers is stored, or offered to her')
})
run('an undo that changed which note lies on top changes it for everyone', async (t) => {
  const { ana, ben, press } = await pressed(t)
  press(then); await pass(3000)
  await undoes(ben, (nodes) => nodes.reverse()); await pass(1000)
  assert.deepEqual([ana, ben].map((one) => one.nodes.allNodes.map((each) => each.options.id)), [['c', 'b', 'a'], ['c', 'b', 'a']])
})

run('the person takes the version back: the slate is as it was, for everyone, and stays on the version\'s number', async (t) => {
  const { srv, ana, ben, press, texts, shown, before } = await pressed(t)
  const done = press(then)
  await pass(1000)
  const { all } = await done
  // (Undo draws their step's slate from before it, and says it to the room: slateboxjs UndoRedo.ts)
  const was = clone(JSON.parse(ben.exportJSON()))
  const back = { ...clone(was), nodes: before().nodes }
  const did = ben.undoRedo.changesSince(was, back)
  ben.mine(() => ben.invoker.onSlateReplaced({ data: { snapshot: JSON.stringify(back) } }))
  ben.broadcast('onSlateReplaced', { action: 'undo', snapshot: JSON.stringify(back), removed: [], ...(did && { did }) })
  await pass(500)
  await ben.save(); await ana.save(); await pass(3000)
  assert.deepEqual([...shown(), texts(srv.board.nodes)], thrice(['a now', 'b now', 'c now']))
  assert.equal(restoreOf(srv.board.options.collabBaseline), all)
})

run('a teammate\'s page is quicker with the version: it is still one step of the person who put it back, from the slate as it was', async (t) => {
  const { srv, ana, ben, press, texts, shown } = await pressed(t, { heard: 300, benHears: 2500 })
  const drawn = []
  const { onSlateReplaced } = ben.invoker
  const done = press(then)
  await pass(100)
  // (she has not heard of it yet: her page takes this back, and tells the room so with the version on it)
  say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, hers' })
  ben.invoker.onSlateReplaced = (pkg) => { drawn.push(JSON.parse(pkg.data.snapshot).nodes[0].options.text); return onSlateReplaced(pkg) }
  await pass(6000)
  await done
  await ana.save(); await ben.save(); await pass(3000)
  assert.deepEqual([...shown(), texts(srv.board.nodes)], thrice(['a then', 'b now', 'c now']))
  // the room's, then the slate as his page had it right before, then his step
  assert.deepEqual([ben.steps, drawn], [1, ['a then', 'a, hers', 'a then']])
  assert.deepEqual([ana.kept, ben.kept], [['a: a, hers'], []])
})
// She deletes a note before she has heard of the version, and his page has drawn it by then. She takes that back once she hears:
// it was never his to save (offline-reviewer's rows with a slow undo).
for (const at of [200, 400, 700]) run(`what a teammate did not knowing of the version, and takes back, is not stored by the page of the person who restored (saved ${at} ms after the press)`, async (t) => {
  const { srv, ana, ben, press, shown, texts } = await pressed(t, { heard: 900, benHears: 150 })
  press(then)
  await pass(100)
  say(ana, 'onNodeDeleted', { id: 'a' })
  await pass(at - 100)
  say(ben, 'onNodeTextChanged', { id: 'c', text: 'c, his' })
  ben.save()
  await pass(4000)
  for (const one of [ben, ana]) { const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  assert.deepEqual([...shown(), [...texts(srv.board.nodes)].sort()], thrice(['a then', 'b now', 'c, his']))
})
// The version brings a note his page doesn't have, and she has written on it: the room's word of that found nothing on his page, and
// her save comes after his page read the slate. The version is drawn at once, and her words follow.
run('a note the version brings is drawn at once, and what a teammate has just written on it follows', async (t) => {
  const { srv, ana, ben, press, shown } = await pressed(t, { heard: 100, benHears: 400 })
  say(ana, 'onNodeDeleted', { id: 'b' })
  ana.save(); await pass(1000); ben.save(); await pass(1000)
  press([note('a', 'a now'), note('b', 'b then', 100), note('c', 'c now', 200)])
  await pass(300)
  say(ana, 'onNodeTextChanged', { id: 'b', text: 'b, hers' })
  await pass(350)
  setTimeout(() => ana.save(), 100)
  assert.equal(ben.text('b'), 'b then', 'drawn, not waited for')
  await pass(2500)
  assert.deepEqual([...shown().map((one) => one[1]), srv.board.nodes.find((one) => one.options.id === 'b').options.text], thrice('b, hers'))
  await ben.save()
  assert.equal(srv.board.nodes.find((one) => one.options.id === 'b').options.text, 'b, hers')
})
// A version brings a note back, and a teammate writes on it before the page of the person who restored has drawn it. That note comes with
// their step and is changed by someone else at once, so the engine takes it for that teammate's as well and an undo leaves it
// (room-check.test.mjs has that part on the engine itself).
for (const benHears of [400, 1500, 2500]) for (const writes of [0, 300]) run(`a note the version brings, that a teammate wrote on before his page had it, is hers too (his page hears after ${benHears} ms, she writes ${writes} ms after hers did)`, async (t) => {
  const { srv, ana, ben, press } = await pressed(t, { heard: 60, benHears })
  const seen = []
  const d = () => { const one = JSON.parse(ben.exportJSON()).nodes.find((each) => each.options.id === 'd')?.options; return one ? [one.text, Object.keys(one).includes('changedSince')] : null }
  for (const name of ['ownStep', 'othersChange']) { const does = ben[name]; ben[name] = async (change) => { const was = d(); const done = await does(change); await ben.whenBuilt(); if (JSON.stringify(was) !== JSON.stringify(d())) seen.push([name, was, d()]); return done } }
  const done = press([...then, note('d', 'd then', 300)])
  const waits = setInterval(() => { if (ana.text('d') === undefined) return; clearInterval(waits); setTimeout(() => { say(ana, 'onNodeTextChanged', { id: 'd', text: 'd, hers' }); ana.save() }, writes) }, 20)
  await pass(8000)
  await done
  await ben.save(); await pass(1000)
  assert.deepEqual([ana.text('d'), ben.text('d'), srv.board.nodes.find((one) => one.options.id === 'd').options], ['d, hers', 'd, hers', { id: 'd', text: 'd, hers', xPos: 300, yPos: 0 }])
  assert.equal(d()[1], false, 'the mark is gone')
  assert.ok(seen.findIndex(([name, was]) => name === 'ownStep' && was === null) >= 0, 'his step brings it')
  assert.equal(seen.at(-1)[0], 'othersChange', 'and someone else changes it after that')
})
// She writes on it again while his page is drawing it, or right after: her last words are what everyone ends with. And nobody takes
// her words for a change of his: no message of his page names them as his step, and no save of hers passes them on as somebody else's.
for (const benHears of [400, 1500]) for (const again of [0, 60, 120, 180, 240, 320, 600, 1000, 1200, 1400]) run(`a note the version brings, written on twice by a teammate as his page draws it: her last words stay, and are hers (his page hears after ${benHears} ms, her second words ${again} ms after that)`, async (t) => {
  const { srv, ana, ben, press } = await pressed(t, { heard: 60, benHears })
  const names = []
  const heard = new Set()
  const looks = (one, who) => { const says = one.collab.writeToRoom; one.collab.writeToRoom = function writeToRoom(pkg, ...rest) { heard.add(who); if (pkg?.data?.did && JSON.stringify(pkg.data.did).includes('d, hers')) names.push([who, pkg.type]); return says.call(this, pkg, ...rest) } }
  looks(ben, 'ben'); looks(ana, 'ana')
  const patches = []
  const asks = answer
  answer = (method, request) => { if (request?.patch) patches.push([here, clone(request.patch)]); return asks(method, request) }
  t.after(() => { answer = asks })
  const done = press([...then, note('d', 'd then', 300)])
  const waits = setInterval(() => { if (ana.text('d') === undefined) return; clearInterval(waits); say(ana, 'onNodeTextChanged', { id: 'd', text: 'd, hers' }); ana.save() }, 20)
  setTimeout(() => { say(ana, 'onNodeTextChanged', { id: 'd', text: 'd, hers again' }); ana.save() }, benHears + again + 100)
  await pass(8000)
  await done
  for (const one of [ben, ana, ben, ana]) { say(one, 'onNodeTextChanged', { id: 'c', text: `c ${patches.length}` }); const saving = one.save(); await pass(1000); await saving } // eslint-disable-line no-await-in-loop
  assert.deepEqual([ana.text('d'), ben.text('d'), srv.board.nodes.find((one) => one.options.id === 'd')?.options.text], thrice('d, hers again'))
  assert.deepEqual([[...heard].sort(), new Set(patches.map(([who]) => who)).size], [['ana', 'ben'], 2], 'both are listened to')
  assert.deepEqual(names, [])
  assert.deepEqual(patches.flatMap(([who, { where = [] }]) => where.filter((one) => who === 'ana' && one.id === 'd').map((one) => one.path)), [])
})
// (their step is what an undo of the version takes back: from the slate right before it to the one with the version)
for (const [what, type, data, id, value] of [
  ['a new note', 'onNodeAdded', { id: 'n', nodeOptions: note('n', 'hers', 400).options }, 'n', 'hers'],
  ['words on another note', 'onNodeTextChanged', { id: 'c', text: 'hers' }, 'c', 'hers'],
  ['words on the version itself', 'onNodeTextChanged', { id: 'a', text: 'hers' }, 'a', 'hers'],
  ['a note deleted', 'onNodeDeleted', { id: 'c' }, 'c', undefined],
]) for (const quicker of [true, false]) run(`what a teammate did on the version is no part of the step of the person who put it back, so an undo leaves it (${what}, ${quicker ? 'the room had the version first' : 'their page read it first'})`, async (t) => {
  const { srv, ana, ben, press } = await pressed(t, { heard: 300, benHears: 2500 })
  const words = () => new Map(JSON.parse(ben.exportJSON()).nodes.map((one) => [one.options.id, one.options.text]))
  const steps = []
  const { ownStep } = ben
  ben.ownStep = async (draws) => { const was = words(); const done = await ownStep(draws); steps.push([was, words()]); return done }
  const done = press(then)
  await pass(100)
  // (she has not heard of it: her page takes this back, and tells the room the slate with the version on it)
  if (quicker) say(ana, 'onNodeTextChanged', { id: 'a', text: 'a, before' })
  await pass(1400)
  say(ana, type, data)
  await pass(6000)
  await done
  await ana.save(); await ben.save(); await pass(3000)
  assert.equal(srv.board.nodes.find((one) => one.options.id === id)?.options.text, value)
  assert.equal(steps.length, 1)
  const [[was, is]] = steps
  assert.deepEqual([was.get(id), is.get(id)], [value, value])
  if (id !== 'a') assert.deepEqual([was.get('a'), is.get('a')], [quicker ? 'a, before' : 'a now', 'a then'])
})
// Ben takes a step back on the slate from before the version, and says it after Ana has the version. Her page is still drawing as it comes, and
// a teammate's whole slate has taken his message out of the room by the time she gets to it: she goes by when he did it all the same, so
// that it is over as his page hears of the version and takes it back.
for (const cleared of [false, true]) run(`an undo from before a version, drawn late${cleared ? ', when the room no longer holds its message' : ''}`, async (t) => {
  const { srv, ana, ben } = await pressed(t)
  const was = JSON.parse(ben.exportJSON())
  await srv.restore([note('a', 'a then'), note('b', 'b now', 100), note('c', 'c now', 200)])
  const told = ana.tell(srv.runs.at(-1))
  await pass(300)
  await told
  assert.deepEqual([ana.text('a'), ben.text('a')], ['a then', 'a now'])
  const { whenBuilt } = ana
  let built
  const building = new Promise((done) => { built = done })
  ana.whenBuilt = () => building
  const now = structuredClone(was)
  now.nodes[0].options.text = 'a first'
  ben.mine(() => ben.invoker.onSlateReplaced({ data: { snapshot: JSON.stringify(now) } }))
  ben.broadcast('onSlateReplaced', { action: 'undo', snapshot: JSON.stringify(now), removed: [], did: ben.undoRedo.changesSince(was, now) })
  await pass(200)
  if (cleared) for (const [key, said] of [...ana.collab.collabMap]) if (said.data?.did) ana.collab.collabMap.delete(key)
  ana.whenBuilt = whenBuilt
  built()
  await pass(300)
  const hears = ben.tell(srv.runs.at(-1))
  await pass(3000)
  await hears
  const saved = [ana.save(), ben.save()]
  await pass(3000)
  await Promise.all(saved)
  assert.deepEqual([ana.text('a'), ben.text('a'), srv.board.nodes[0].options.text], ['a then', 'a then', 'a then'])
})
// Ben's page has not heard of the version, and his undo changes the words of a note that she deletes on it before the undo reaches her.
run('an undo from before a version changes a note that a teammate has deleted since: it stays deleted', async (t) => {
  const { srv, hub, ana, ben } = await pressed(t)
  const was = JSON.parse(ben.exportJSON())
  await srv.restore([note('a', 'a then'), note('b', 'b then', 100), note('c', 'c now', 200)])
  const told = ana.tell(srv.runs.at(-1))
  await pass(300)
  await told
  hub.lag = 250
  const now = structuredClone(was)
  now.nodes[0].options.text = 'a first'
  now.nodes[1].options.text = 'b first'
  ben.mine(() => ben.invoker.onSlateReplaced({ data: { snapshot: JSON.stringify(now) } }))
  ben.broadcast('onSlateReplaced', { action: 'undo', snapshot: JSON.stringify(now), removed: [], did: ben.undoRedo.changesSince(was, now) })
  await pass(100)
  say(ana, 'onNodeDeleted', { id: 'b' })
  await pass(600)
  assert.equal(ana.text('b'), undefined, 'her page does not draw it back')
  hub.lag = 0
  const hears = ben.tell(srv.runs.at(-1))
  await pass(3000)
  await hears
  for (const one of [ana, ben]) { const saving = one.save(); await pass(1500); await saving } // eslint-disable-line no-await-in-loop
  assert.deepEqual([ana.text('b'), ben.text('b'), srv.board.nodes.find(({ options }) => options.id === 'b')], thrice(undefined))
})
// (a note comes back with what the version has on it: how its words are broken into lines is worked out from them)
for (const [what, then, says] of [
  ['the version has other words on it', note('b', 'b then', 100), 1],
  ['the version has it in another place', note('b', 'b now', 700), 1],
  ['the version has it as it was, its lines worked out anew', { ...note('b', 'b now', 100), options: { ...note('b', 'b now', 100).options, textLines: ['b', 'now'], height: 44 } }, 0],
]) run(`an undo made while a version is being drawn brings a note back, and ${what}: ${says ? 'one quiet line says that it did not last' : 'nothing is said'}`, async (t) => {
  const { srv, ben } = await pressed(t)
  saidLater.length = 0
  const was = JSON.parse(ben.exportJSON())
  await srv.restore([note('a', 'a then'), then, note('c', 'c now', 200)])
  ben.slow = 600
  const drawn = ben.tell(srv.runs.at(-1))
  await pass(50)
  const end = whileDrawn(ben, exportForSave(ben), srv.runs.at(-1).restored.all, ownOn(ben, exportForSave(ben)).later)
  ben.broadcast('onSlateReplaced', { action: 'undo', snapshot: JSON.stringify(was), removed: [], did: { added: ['b'], removed: [], changed: [], options: [] } })
  await pass(2500)
  await drawn
  end()
  await pass(500)
  assert.deepEqual([ben.text('a'), ben.text('b')], ['a then', then.options.text])
  assert.deepEqual(saidLater.filter((one) => one.slate === ben).map((one) => one.text), says ? [VERSION_SENTENCE] : [])
})
// (drawn in the middle of it, the engine would name the version's changes as what the undo did, with a later time than a teammate's on the version)
for (const [what, ends, from, to] of [['is let finish first', 2500, 2500, 3200], ['that never ends keeps nobody from the version', Infinity, 5000, 6000]]) run(`an undo still being drawn as one's own version arrives ${what}`, async (t) => {
  const { srv, ben, press, texts } = await pressed(t)
  const began = Date.now()
  ben.undoRedo.whenRestored = () => new Promise((done) => { if (ends < Infinity) setTimeout(done, Math.max(0, began + ends - Date.now())) })
  const steps = []
  const { ownStep } = ben
  ben.ownStep = (draws) => { steps.push(Date.now() - began); return ownStep(draws) }
  const done = press(then)
  await pass(9000)
  await done
  assert.equal(steps.length, 1)
  assert.ok(steps[0] >= from && steps[0] <= to, `drawn after ${steps[0]} ms`)
  assert.deepEqual([ben.text('a'), texts(srv.board.nodes)[0]], ['a then', 'a then'])
})
// Ben asks for an undo, and for the version while his page still draws it (a big slate, a slow phone): the undo belongs to the slate before the
// version, so it is over with that, on both pages and in the store.
for (const what of ['undo', 'typed', 'moved', 'deleted']) run(`what the person who restores did right before the press is from before the version, however slow their page: ${what}`, async (t) => {
  const { srv, ana, ben, press, texts, shown } = await pressed(t)
  if (what === 'typed') say(ben, 'onNodeTextChanged', { id: 'a', text: 'a, his' })
  if (what === 'moved') say(ben, 'onNodesMove', { nodes: [{ id: 'a', x: 700, y: 0 }] })
  if (what === 'deleted') say(ben, 'onNodeDeleted', { id: 'a' })
  if (what === 'undo') {
    const was = JSON.parse(ben.exportJSON())
    const now = structuredClone(was)
    now.nodes[0].options.text = 'a first'
    ben.undoRedo.isRestoring = true
    ben.mine(() => ben.invoker.onSlateReplaced({ data: { snapshot: JSON.stringify(now) } }))
    setTimeout(() => { ben.broadcast('onSlateReplaced', { action: 'undo', snapshot: JSON.stringify(now), removed: [], did: ben.undoRedo.changesSince(was, now) }); ben.undoRedo.isRestoring = false }, 1200)
  }
  const done = press(then)
  await pass(6000)
  await done
  const saved = [ben.save(), ana.save()]
  await pass(6000)
  await Promise.all(saved)
  assert.deepEqual([...shown(), texts(srv.board.nodes)], thrice(['a then', 'b now', 'c now']))
  assert.deepEqual([ana, ben].map((one) => JSON.parse(one.exportJSON()).nodes[0].options.xPos), [0, 0])
})
// Closer together, three in a row, versions that differ, someone who may only read, a server that doesn't know how far the room was.
for (const [name, plan] of Object.entries({
  'two versions 250 ms apart': { people: 2, twice: 250, seeds: [6, 7, 18] },
  'two versions 250 ms apart, five people': { people: 5, twice: 250, seeds: [6, 7, 18] },
  'two versions 400 ms apart': { people: 3, lag: 80, twice: 400, seeds: [2, 8, 56] },
  'two versions 400 ms apart, five people': { people: 5, twice: 400, seeds: [6, 8, 13] },
  'two versions that differ': { people: 5, twice: 400, vary: true, seeds: [57, 63] },
  'two versions that differ, 250 ms apart': { people: 2, twice: 250, vary: true, seeds: [60, 66] },
  'three versions that differ': { people: 3, twice: 250, thrice: true, vary: true, seeds: [43, 54] },
  'three versions that differ, five people': { people: 5, twice: 400, thrice: true, vary: true, seeds: [54, 57, 70] },
  'three versions': { people: 5, twice: 400, thrice: true, seeds: [54] },
  'someone who may only read': { people: 3, twice: 250, reader: true, seeds: [8, 25] },
  'someone who may only read, one version': { people: 3, twice: 0, reader: true, seeds: [1, 2, 3, 4] },
  'someone who may only read, two versions': { people: 2, twice: 700, reader: true, seeds: [12, 15, 17, 20] },
  // (found by playing thousands of these, each red once: an undo and a telling that cross, a connection down for a while, a late answer)
  'someone takes steps back': { people: 3, twice: 0, undo: true, seeds: [6, 8, 104] },
  'someone takes steps back, five people': { people: 5, twice: 0, undo: true, seeds: [106, 201] },
  'someone takes steps back, another\'s connection is down': { people: 3, twice: 0, undo: true, away: true, seeds: [104, 105] },
  'someone takes steps back, another\'s connection is down, two versions': { people: 3, twice: 400, undo: true, away: true, seeds: [104, 105] },
  'a late answer, three versions': { people: 3, twice: 400, thrice: true, slow: 900, seeds: [2, 3, 6] },
  'a late answer, two versions, someone takes steps back': { people: 3, twice: 400, undo: true, slow: 900, seeds: [2, 4] },
  // (the version is there while the room's messages are still being laid: what its person does as it is drawn went under them)
  'a slow room, three versions 700 ms apart, five people': { people: 5, twice: 700, thrice: true, mode: 'own', lag: 250, seeds: [3, 11] },
  'a server that does not know how far the room was': { people: 5, twice: 250, seen: false, seeds: [6, 7, 18] },
})) run(`many at once: ${name}`, async () => {
  for (const seed of plan.seeds) for (const lag of plan.lag ? [plan.lag] : [0, 80]) {
    const { bad, tells } = await round({ mode: 'mix', restore: true, ...plan, lag, seed }) // eslint-disable-line no-await-in-loop
    assert.deepEqual(bad, [], `round ${seed}, ${lag} ms`)
    assert.ok(tells <= 4 * plan.people, `round ${seed}: ${tells} whole slates told`)
  }
})
// a whole slate from the room may be on its way onto the page
for (let heard = 200; heard <= 700; heard += 50) run(`the pages hear of it after ${heard} ms`, (t) => moment(t, { words: 'Older words', at: 100, heard, reads: 100 }))

// "Put mine back" pressed while one more version is on its way, or being drawn on her page (offline-reviewer's).
const { putMineBack } = await import('../web/app/imports/api/client/replaceSlate.mjs')
const held = (nodes) => Object.fromEntries(nodes.map(({ options: { id, text, xPos } }) => [id, `${text} ${xPos}`]))
for (const [kind, type, data] of [
  ['words', 'onNodeTextChanged', { id: 'a', text: 'HERS' }], ['a move', 'onNodesMove', { nodes: [{ id: 'a', x: 777, y: 0 }] }], ['words on another note', 'onNodeTextChanged', { id: 'b', text: 'HERS' }],
]) for (const second of ['also changes it', 'leaves it']) for (const at of [0, 240, 900]) {
  run(`hers (${kind}) put back ${at} ms after one more version that ${second}: it holds, or is offered again`, { timeout: 60_000 }, async (t) => {
    const { srv, ana, ben, press } = await pressed(t)
    const first = [note('a', 'a then', 50), note('b', 'b then', 110), note('c', 'c now', 200)]
    press(first)
    await pass(100)
    say(ana, type, data)
    await pass(60)
    const saved = async (page, ms) => { const saving = page.save(); await pass(ms); await saving }
    await saved(ana, 8000)
    const mine = (one) => /HERS|777/.test(JSON.stringify(one))
    const [patch] = ana.patches
    assert.ok(mine(patch))
    press(second === 'leaves it' ? first.map((one) => (one.options.id === 'c' ? note('c', 'c second', 210) : one)) : [note('a', 'a second', 60), note('b', 'b second', 120), note('c', 'c now', 200)])
    if (at) await pass(at)
    const putting = putMineBack(ana, [patch])
    await pass(3000)
    await putting
    await saved(ana, 12_000)
    await saved(ben, 8000)
    assert.ok(mine(srv.board.nodes) || ana.patches.slice(1).some(mine), 'hers is gone without a word')
    assert.deepEqual([ana, ben].map((one) => held(JSON.parse(one.exportJSON()).nodes)), [held(srv.board.nodes), held(srv.board.nodes)])
  })
}
