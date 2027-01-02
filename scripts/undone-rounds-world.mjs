// A slate, its server, its live room and the pages of a few people on it, played by a list of steps (undone-rounds.test.mjs).
// The page is the app's own code (offlineCanvas.js, saveSlateLite.js, roomCheck.mjs, replaceSlate.mjs), one copy of it per
// tab; the server is the app's save core, save method, versions and replaced values; the room is the engine's Collab and its
// undo history. Stood in for: the drawing (notes as data), Canvas.jsx (openPage below repeats what it wires), Meteor's
// connection, the relay, the database and the clock, which jumps from one event to the next.
import { existsSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const API = new URL('../web/app/imports/api/', import.meta.url)
const real = { setTimeout, setImmediate, Date, random: Math.random }

// ---- chance, by the seed
let state = 1
const chance = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
Math.random = () => chance()
webcrypto.getRandomValues = (array) => { for (let i = 0; i < array.length; i += 1) array[i] = Math.floor(chance() * 4294967296); return array }

// ---- the clock: a list of what is to happen, each for the tab that asked for it (a tab that sleeps does none of its own)
let clock = 1.8e12
let events = []
let count = 0
let tab = null
const at = (ms, run, whose = tab, every = 0) => { const one = { when: clock + Math.max(0, Number(ms) || 0), n: count += 1, run, whose, every }; events.push(one); return one }
globalThis.setTimeout = (run, ms, ...args) => at(ms, () => run(...args))
globalThis.setInterval = (run, ms, ...args) => at(ms, () => run(...args), tab, Math.max(1, ms))
globalThis.clearTimeout = (one) => { if (one) { one.off = true; events = events.filter(each => each !== one) } }
globalThis.clearInterval = globalThis.clearTimeout
globalThis.Date = class extends real.Date { constructor(...args) { if (args.length) super(...args); else super(clock) } static now() { return clock } }
// (the first pages load parts of the engine from the disk)
let patient = true
const drain = async () => { for (let i = 0; i < (patient ? 6 : 1); i += 1) await new Promise((done) => { if (patient) real.setTimeout(done, 3); else real.setImmediate(done) }) } // eslint-disable-line no-await-in-loop
const as = (whose, run) => { const was = tab; tab = whose; try { return run() } finally { tab = was } }
async function advance(ms) {
  const end = clock + ms
  for (;;) {
    let next = null
    for (const one of events) if (!one.whose?.asleep && one.when <= end && (!next || one.when < next.when || (one.when === next.when && one.n < next.n))) next = one
    if (!next) break
    clock = Math.max(clock, next.when)
    if (next.every) { next.when = clock + next.every; next.n = count += 1 } else events = events.filter(one => one !== next)
    if (next.whose?.dead) { events = events.filter(one => one !== next); continue }
    tab = next.whose
    try { next.run() } catch (error) { world?.broke.push(String(error?.stack ?? error).slice(0, 400)) }
    await drain() // eslint-disable-line no-await-in-loop
  }
  clock = end
  tab = null
}

// ---- the app's page code, once per tab
globalThis.__tabs = {}
const stub = (name) => {
  const of = `globalThis.__tabs[${JSON.stringify(name)}]`
  return {
    'meteor/meteor': `export const Meteor = ${of}.meteor`, 'meteor/random': 'export const Random = { id: () => Math.random().toString(36).slice(2) }',
    'meteor/tracker': `export const Tracker = ${of}.tracker`, 'meteor/ddp-client': 'export const DDP = { onReconnect() {} }',
    './connectionWatch': `export const { savesWaiting, trackSave } = ${of}.watch`, './letInAgain': 'export const letInAgain = async () => false',
    './offlineDevice': `export const { deviceSlates, deviceUserId, forgetOwnName, getOpenPage, hasIndexedDB, setOpenPage, signingOut } = ${of}.device; export const setLeavingAsks = () => {}`,
    './engineMarks': 'export const engineLoadGuard = () => 1',
  }
}
registerHooks({
  resolve(specifier, context, next) {
    const whose = context.parentURL?.startsWith(API.href) ? /\?tab=([\w-]+)/.exec(context.parentURL)?.[1] : null
    if (!whose) return next(specifier, context)
    const instead = stub(whose)[specifier]
    if (instead) return { url: `data:text/javascript,${encodeURIComponent(instead)}`, shortCircuit: true }
    if (!specifier.startsWith('.')) return next(specifier, context)
    let url = new URL(specifier, context.parentURL)
    if (!/\.\w+$/.test(url.pathname)) url = new URL(`${specifier}.js`, context.parentURL)
    if (!url.href.startsWith(API.href) || !existsSync(fileURLToPath(url))) return next(specifier, context)
    return { url: `${url.href}?tab=${whose}`, format: 'module', shortCircuit: true }
  },
})
// (what a save's own answer offers, saveSlateLite.js settleApart: the words its button copies)
const tellsApart = ({ action, about, text }) => {
  const words = []
  copiesTo = words
  try { action.run() } finally { copiesTo = null }
  world?.told.push({ when: clock, user: tab?.user, what: 'apart', words: words.flatMap(all => all.split('\n\n')), more: { about, text } })
}
let copiesTo = null
const windowOf = () => ({ addEventListener: (type, run) => tab?.heard.push({ type, run }), removeEventListener: (type, run) => { if (tab) tab.heard = tab.heard.filter(one => one.run !== run) }, dispatchEvent(event) { if (event?.type === 'slatebox:undo-left') world?.left.push({ when: clock, page: Object.values(world.pages).find(one => one.slate === event.detail.slate)?.name, text: event.detail.text }); if (event?.type === 'slatebox:words-apart') tellsApart(event.detail) }, location: { reload() { world?.notes.push('reload') } } })
globalThis.window = windowOf()
globalThis.document = windowOf()
Object.defineProperty(globalThis, 'navigator', { value: { get onLine() { return !tab || tab.net !== 'off' }, clipboard: { writeText: async (all) => { copiesTo?.push(all) } } }, configurable: true })

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const Y = appRequire('yjs')
const { Awareness } = appRequire('y-protocols/awareness')
const engine = await import(appRequire.resolve('slateboxjs'))
// (both versions are played with the engine live has: 4.3.1 is the first whose undo names what it changed)
if (typeof (engine.UndoRedo ?? engine.default?.UndoRedo)?.prototype?.changesSince !== 'function') throw new Error(`the wrong engine: ${appRequire.resolve('slateboxjs')}`)
const pick = name => engine[name] ?? engine.default?.[name]
const [Collab, UndoRedo] = [pick('Collab'), pick('UndoRedo')]
const { memoryBackend, offlineSlates, handedOver } = await import('../web/app/imports/api/common/offline-slates.mjs')
const { propertiesOf, removedByRun } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { followNotes, hearing } = await import('../web/app/imports/api/common/came-back.mjs')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { saveNativeSlate } = await import('../web/app/server/methods/native-slate-save.mjs')
const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
const { createReplacedValues } = await import('../web/app/server/replaced-values.mjs')
const { createSlateVersions } = await import('../web/app/server/slate-versions/core.mjs')
UndoRedo.capture = slate => JSON.parse(slate.exportJSON())
const VIEW = new Set(['onCanvasMove', 'onMouseMoved', 'onZoom', 'onFollowMeChanged'])
const clone = value => structuredClone(value)
const sent = value => JSON.parse(JSON.stringify(value))
const EDIT = CONSTANTS.slateAccessPermissions.edit.id
const READ = CONSTANTS.slateAccessPermissions.read.id

let world = null
const free = [] // the copies of the page's code nobody has open
let copies = 0
const connection = (name) => {
  const now = () => globalThis.__tabs[name].page
  globalThis.__tabs[name] = {
    page: null,
    meteor: {
      status: () => ({ connected: Boolean(now()?.connected), status: now()?.connected ? 'connected' : 'waiting', retryCount: 0 }),
      userId: () => now()?.user, user: () => ({ _id: now()?.user, isAnonymous: false, orgId: 'team' }), loggingIn: () => false,
      callAsync: (method, ...args) => call(now(), method, args),
    },
    tracker: { autorun(run) { const page = now(); const one = { run, stop() { page.watches = page.watches.filter(each => each !== one) } }; page.watches.push(one); run(one); return one }, nonreactive: run => run() },
    watch: { savesWaiting: () => now().saving > 0, trackSave: (promise) => { const page = now(); page.saving += 1; return promise.finally(() => { page.saving -= 1 }) } },
    device: {
      deviceSlates: new Proxy({}, { get: (_t, key) => (...args) => world.devices[now().user][key](...args) }), deviceUserId: () => now()?.user, forgetOwnName() {},
      getOpenPage: () => now()?.open ?? null, setOpenPage(open) { if (now()) now().open = open }, hasIndexedDB: () => true, signingOut: () => false,
    },
  }
}
async function pageCode() {
  if (free.length) return free.pop()
  const name = `tab-${copies += 1}`
  connection(name)
  const of = path => import(`${API.href}client/${path}?tab=${name}`)
  // (the page's own copy of the save base's code: what it notes beside a base, only that copy knows)
  const [offline, lite, replace, slices, patches] = await Promise.all([of('offlineCanvas.js'), of('saveSlateLite.js'), of('replaceSlate.mjs'), of('slate-load-slices.mjs'), of('../common/slate-save-patch.mjs')])
  const kept = await of('keptElsewhere.mjs')
  const keep = await of('keepNewer.mjs').catch((error) => { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(error?.message) + error?.code)) throw error; return null })
  return { name, offline, lite, replace, slices, patches, keep, kept }
}
export const warm = async (n) => { const all = []; for (let i = 0; i < n; i += 1) all.push(await pageCode()); free.push(...all) } // eslint-disable-line no-await-in-loop

// ---- Meteor's connection: calls one after the other, sent again after a drop, answers lost with it
const fault = (error, reason) => Object.assign(new Error(reason), { error, reason })
const roomOf = (page) => page.slowRoom ?? page.slow
function call(page, method, args) {
  return new Promise((resolve, reject) => { page.calls.push({ method, args: sent(args), resolve, reject, went: null }); send(page) })
}
function send(page) {
  if (page.net !== 'on' || page.serving || page.dead) return
  const next = page.calls.find(one => one.went !== page.epoch)
  if (!next) return
  const { epoch } = page
  next.went = epoch
  page.serving = true
  at(page.slow, async () => {
    if (page.epoch !== epoch) return
    let answer, error
    try { answer = await serve(page.user, next.method, next.args) } catch (failed) { error = failed }
    if (page.epoch !== epoch) return
    page.serving = false
    send(page)
    at(page.slow, () => {
      // (lost, with a line that was cut: the call goes again)
      if (page.epoch !== epoch || page.net !== 'on' || !page.calls.includes(next)) return
      page.calls = page.calls.filter(one => one !== next)
      if (error) next.reject(error); else next.resolve(answer === undefined ? undefined : sent({ answer }).answer)
    }, page)
  }, null)
}

// ---- the server
function store(doc) {
  const board = clone(doc)
  const get = (from, path) => path.split('.').reduce((v, k) => v?.[k], from)
  const set = (from, path, value) => { const keys = path.split('.'); const last = keys.pop(); keys.reduce((v, k) => (v[k] ??= {}), from)[last] = value }
  const match = selector => Object.entries(selector).every(([key, value]) => (get(board, key) ?? null) === (value ?? null))
  return { board, isMade: true, // (false: a slate somebody is making on their page, which the server has not been told of)
    async findOne(selector) { return this.isMade && match(selector) ? clone(board) : null },
    async updateOne(selector, update) {
      if (!this.isMade || !match(selector)) return { matchedCount: 0 }
      for (const [path, value] of Object.entries(update.$set || {})) set(board, path, clone(value))
      for (const [path, value] of Object.entries(update.$inc || {})) set(board, path, (get(board, path) ?? 0) + value)
      for (const [path, { $each, $slice }] of Object.entries(update.$push || {})) set(board, path, [...(get(board, path) || []), ...clone($each)].slice($slice))
      return { matchedCount: 1 }
    },
    async insertOne(made) {
      if (this.isMade) throw Object.assign(new Error('unexpected insert'), { code: 11000 })
      this.isMade = true
      for (const key of Object.keys(board)) delete board[key]
      Object.assign(board, clone(made))
    } }
}
// (TRACE=1: how a page came to what it holds, among the diary's lines)
const ids = nodes => nodes.map(({ options: { id, text, xPos, shape, ...more } }) => `${id}=${text}@${xPos}/${shape}${Object.keys(more).filter(key => key !== 'yPos').map(key => ` ${key}:${JSON.stringify(more[key])}`).join('')}`).join(', ')
const person = user => ({ _id: user, orgId: 'team', isAnonymous: false, teams: [{ orgId: 'team' }] })
async function serve(user, method, [first]) {
  const { slates, saveCore, replaced, rights } = world
  const { board } = slates
  if (method === CONSTANTS.methods.slates.open) {
    if (first?.roomSays !== undefined && first.since) { const said = await replaced.answer(board, first.roomSays, true, { mayEdit: rights[user] === true }); return said }
    if (first?.roomSays !== undefined) return { stored: await replaced.storedInstead(board, first.roomSays) }
    if (first?.wordsGone && world.older === user) return { wordsGone: [] } // (it never asks)
    if (first?.wordsGone?.said) { if (rights[user]) await world.keeper?.wordsSaid({ kind: 'person', userId: user }, clone(board), clone(first.wordsGone.said)); return { wordsGone: [] } }
    const gone = rights[user] && world.keeper ? await world.keeper.wordsGone({ kind: 'person', userId: user }, clone(board)) : []
    if (first?.wordsGone) return { wordsGone: gone }
    return { slateBase: clone(board), accessLevel: rights[user] ? EDIT : READ, ...(gone.length && { wordsGone: gone }) }
  }
  if (method !== CONSTANTS.methods.slates.update) return null
  if (!rights[user]) throw fault('save-denied', 'You can no longer edit this slate.')
  const before = view(board)
  if (world.older === user) { delete first.knew; delete first.wordsAt } // eslint-disable-line no-param-reassign
  const answer = await saveNativeSlate({ slates, saveCore, replaced, keepFor: (...all) => world.keeper.keepFor(...all), denied: () => fault('save-denied', 'denied'), access: { findOne: async () => null, find: () => ({ toArray: async () => [{ slateId: board._id, type: 'unlisted', userId: null, accessKey: 'editkey', slateAccessPermissionId: 'EDIT' }] }) },
    guestViews: { findOne: async () => null }, slateAdmin: async () => true, rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, now: clock }, person(user), first)
  world.diary.push([clock, `saved for ${user}`, changed(before, view(board))])
  return answer
}

// ---- the relay: what is written on the way when the line is cut comes with the next exchange
class Line {
  constructor(url, room, doc) {
    Object.assign(this, { doc, page: tab, listeners: {}, synced: false, awareness: new Awareness(doc), epoch: 0, up: false })
    this.page.line = this
    doc.on('update', (update, origin) => { if (origin !== this && this.up) { const { epoch } = this; at(roomOf(this.page), () => { if (epoch === this.epoch && this.mayWrite) Y.applyUpdate(world.room, update, this) }, null) } })
    this.join()
  }

  on(name, run) { (this.listeners[name] ??= []).push(run) }

  tell(name, value) { as(this.page, () => (this.listeners[name] ?? []).forEach(run => run(value))) }

  // (a tab that sleeps hears it all as it wakes)
  hear(update) { if (!this.up) return; const { epoch } = this; at(roomOf(this.page), () => { if (epoch === this.epoch && !this.gone) Y.applyUpdate(this.doc, update, this) }, this.page) }

  join() {
    if (this.gone || this.up || this.page.net !== 'on' || this.page.roomAway) return
    this.epoch += 1
    this.up = true
    const { epoch, page } = this
    this.mayWrite = world.rights[page.user]
    const role = this.mayWrite ? 'write' : 'read'
    at(roomOf(page), () => {
      if (epoch !== this.epoch || this.gone) return
      if (page.slate?.collab) page.slate.collab.role = role
      this.tell('status', { status: 'connected' })
      at(roomOf(page), () => {
        if (epoch !== this.epoch || this.gone) return
        if (this.mayWrite) Y.applyUpdate(world.room, Y.encodeStateAsUpdate(this.doc), this)
        Y.applyUpdate(this.doc, Y.encodeStateAsUpdate(world.room), this)
        this.synced = true
        this.tell('sync', true)
        if (role === 'write') page.slate?.collab?.settleHeld?.()
      }, page)
    }, page)
  }

  drop() { if (!this.up) return; this.epoch += 1; this.up = false; this.synced = false; this.tell('sync', false); this.tell('status', { status: 'disconnected' }) }

  // (what it said before it closed is on its way and arrives; a line that is cut loses it: drop)
  disconnect() { if (this.gone) return; this.gone = true; this.up = false; this.awareness.destroy() }

  destroy() { this.disconnect() }
}

// ---- the canvas: notes as data, changed as the engine's Invoker changes them
const note = (id, text, xPos = 0) => ({ options: { id, text, xPos, yPos: 0, shape: 'rect' }, relationships: { associations: [] } })
const linesOf = one => (one.relationships?.associations ?? []).map(line => line.id).sort().join()
/** What is on a slate, by note and kind of value. */
function view({ nodes }) {
  const all = new Map()
  for (const one of nodes) { const { id, text, xPos, shape } = one.options; all.set(`${id} text`, text ?? null); all.set(`${id} place`, one.options.yPos ? `${xPos},${one.options.yPos}` : xPos); all.set(`${id} looks`, shape ?? one.options.shapeHint); all.set(`${id} lines`, linesOf(one)) }
  return all
}
const changed = (was, now) => [...new Set([...was.keys(), ...now.keys()])].filter(key => (was.get(key) ?? null) !== (now.get(key) ?? null)).map(key => ({ key, from: was.get(key) ?? null, to: now.get(key) ?? null }))

// (a look is stored under one name and drawn under another; the canvas reads both, as slateboxjs compat.ts does)
const named = ({ shapeHint, ...options }) => (shapeHint === undefined || options.shape !== undefined ? options : { ...options, shape: shapeHint })
function canvas(page, slateBase, events_) {
  const drawing = { options: { ...clone(slateBase.options), shareId: slateBase.shareId }, shareId: slateBase.shareId, nodes: clone(slateBase.nodes) }
  const one = id => drawing.nodes.find(each => each.options.id === id)
  let loading = null
  let remote = 0
  let others = 0
  const take = ({ options, nodes }) => { Object.assign(drawing.options, options); drawing.nodes = nodes.map(each => ({ relationships: { associations: [] }, ...each, options: named(each.options) })) }
  const draw = (json) => {
    const mine = new Promise((done) => { setTimeout(() => { take(typeof json === 'string' ? JSON.parse(json) : clone(json)); if (loading === mine) loading = null; done() }, page.drawMs) })
    loading = mine
    return mine
  }
  const invoker = {
    onNodeTextChanged: ({ data }) => { if (one(data.id)) one(data.id).options.text = data.text },
    onNodesMove: ({ data }) => { for (const { id, x, y } of data.nodes) if (one(id)) Object.assign(one(id).options, { xPos: x, yPos: y }) },
    onNodeShapeChanged: ({ data }) => { if (one(data.id)) one(data.id).options.shape = data.shape },
    onNodeAdded: ({ data }) => { for (const options of [data.nodeOptions].flat().filter(Boolean)) if (!one(options.id)) drawing.nodes.push({ options: clone(options), relationships: { associations: [] } }) },
    onNodeDeleted: ({ data }) => {
      drawing.nodes = drawing.nodes.filter(each => each.options.id !== data.id)
      for (const each of drawing.nodes) each.relationships.associations = each.relationships.associations.filter(line => line.childId !== data.id)
    },
    addRelationship: ({ data }) => { const from = one(data.parentId); if (from && one(data.childId) && !from.relationships.associations.some(line => line.id === data.id)) from.relationships.associations.push({ id: data.id, parentId: data.parentId, childId: data.childId }) },
    removeRelationship: ({ data }) => { const from = one(data.parentId); if (from) from.relationships.associations = from.relationships.associations.filter(line => line.id !== data.id) },
    onSlateReplaced: ({ data }) => draw(data.snapshot),
  }
  if (world.older === page.user) Object.defineProperty(invoker, 'onUndoneStays', { get: () => undefined, set() {} })
  const slate = {
    nodes: { get allNodes() { return drawing.nodes }, one }, options: drawing.options, shareId: drawing.shareId, invoker, events: events_,
    exportJSON: only => JSON.stringify(only ? { ...drawing, nodes: only } : drawing), whenBuilt: () => loading, isLoading: () => Boolean(loading), getZoom: () => 1,
    beginRemoteApply() { remote += 1 }, endRemoteApply() { remote -= 1 },
    emitSlateChange(type, data = {}) {
      if (remote || slate._destroyed) return
      slate.collab?.noteHostChange?.(type)
      const answer = events_.onSlateChanged({ type, data })
      answer?.catch?.(error => world.notes.push(`save: ${error?.error ?? error}`))
    },
    broadcast(type, data) {
      if (remote || slate._destroyed) return
      if (slate.collab) slate.collab.send({ type, data }); else slate.emitSlateChange(type, data)
      slate.recordUndoFor(type)
    },
    recordUndoFor(type) { if (others || VIEW.has(type) || type === 'onSlateReplaced') return; if (type === 'onNodeDeleted') slate.undoRedo.snapAfterGesture(); else slate.undoRedo.snap() },
    async ownStep(change) { slate.undoRedo.beginOwnStep(); others += 1; try { return await change() } finally { others -= 1; slate.undoRedo.endOwnStep() } },
    async othersChange(change) { const before = slate.undoRedo.beforeRemote(); others += 1; try { return await change() } finally { others -= 1; slate.undoRedo.absorbRemote(before) } },
    async loadJSON(json) { await draw(json); slate.undoRedo.clear(); slate.undoRedo.snap(true) },
    seen: () => view(drawing),
  }
  slate.undoRedo = new UndoRedo(slate, { enabled: true, maxHistory: 50, debounceMs: 500 })
  // (the engine's own undo; only its drawing is stood in for)
  slate.undoRedo.draw = function draws(before) {
    const record = this.live[1]
    this.drawing = draw(clone(record)).then(() => { this.drawn = this.beforeRemote(); if (before && this.drawn) this.keepLater(record, this.drawn) }).finally(() => { this.drawing = null })
    return this.drawing
  }
  const tells = slate.broadcast
  slate.broadcast = (type, data) => { if (type === 'onSlateReplaced' && data.did && ['undo', 'redo'].includes(data.action) && slate.undoRedo.live?.[0]) did(page, data.action, view(slate.undoRedo.live[0]), view(JSON.parse(data.snapshot))); return tells(type, data) }
  return slate
}

// ---- what Canvas.jsx does with a page
function openPage(name, user, code) {
  const page = { name, user, code, net: world.net[name] ?? 'on', connected: (world.net[name] ?? 'on') === 'on', roomAway: false, slow: 20 + Math.floor(chance() * 120), drawMs: 20 + Math.floor(chance() * 180), calls: [], watches: [], heard: [], saving: 0, epoch: 0, access: {}, runs: new Set(), queue: Promise.resolve(), revision: 0, opened: false, stops: [] }
  globalThis.__tabs[code.name].page = page
  world.pages[name] = page
  tab = page
  as(page, () => mount(page).catch(error => world.broke.push(`open: ${String(error?.stack ?? error).slice(0, 500)}`)))
  return page
}
async function mount(page) {
  const { offline, lite } = page.code
  const { key } = world
  const mayWrite = () => page.access.isEditable === true
  const tell = (what, entries = [], more = {}) => { world.told.push({ when: clock, user: page.user, what, words: [...entries.flatMap(entry => entry.slate.nodes.map(each => each.options.text)), ...(more.notes ?? []).map(each => each.options.text)], more: { ...more, again: undefined } }) }
  const level = answer => ({ isEditable: answer?.accessLevel === EDIT, isReadOnly: answer?.accessLevel === READ, isCommentOnly: false })
  const saveNow = async (edit, type) => { await lite.default({ hasLocalEdit: Boolean(edit), routeKey: key, type, slate: page.slate }); offline.rememberSaved(key, page.slate) }
  page.stops.push(offline.keepWhileOffline(key, () => page.slate))
  page.stops.push(offline.saveUnsaved(key, {
    getSlate: () => page.slate, save: () => saveNow(true, null), look: async () => { const answer = await call(page, CONSTANTS.methods.slates.open, [{ shareId: key }]); offline.wordsWent(key, answer?.wordsGone); return answer }, askGone: (answered = true) => call(page, CONSTANTS.methods.slates.open, [{ shareId: key, wordsGone: answered }]), mayWrite, tell,
    onGone() { world.notes.push('gone') }, onLost(now) { page.access = { isEditable: false, isReadOnly: true, isCommentOnly: false }; if (now === null) world.notes.push('lost') },
    mayReturn: () => Boolean(page.access.isReadOnly), redraw: stored => page.slate.loadJSON(JSON.stringify(stored)), onBack: () => { page.access = { isEditable: true, isReadOnly: false, isCommentOnly: false } },
  }))
  const load = async (slateBase, isNew = false) => {
    let edit = null
    let timer = null
    const save = async (type) => { const mine = edit; await saveNow(mine, type).catch((error) => { offline.unsavedFailed(key, error); throw error }); if (mine === edit) edit = null }
    const cameBack = followNotes((slateBase.nodes ?? []).map(each => each.options.id))
    const slate = canvas(page, slateBase, hearing({
      onSlateChanged: async (pkg) => {
        if (!page.slate) return
        if (!VIEW.has(pkg.type)) { if (offline.ownEdit) offline.ownEdit(key, pkg, slate); else { offline.editsOf(key).mine(pkg); offline.ownChange?.(key, slate) } lite.drewChange(slate, pkg, true); edit = pkg }
        clearTimeout(timer)
        if (pkg.type === 'onNodeTextChanged') await save(pkg.type).catch((error) => { if (error?.error !== 'slate-closed') throw error })
        else timer = setTimeout(() => save(pkg.type).catch(() => {}), page.saveAfter ?? 500)
      },
      onCollaboration: async (pkg) => {
        if (VIEW.has(pkg?.type)) return
        offline.editsOf(key).theirs(pkg, offline.lookOf?.(slate, pkg))
        lite.drewChange(slate, pkg, false)
      },
      onWordsSeen: (id, words) => offline.wordsSeen(key, id, words), onTakenAway: () => offline.takenAway(key), onStoredNotes: () => page.stored?.() ?? null,
      onInitCollaboration: async () => ({ websocketUrl: 'ws://relay', websocketParams: { token: 'x' }, websocketRole: world.rights[page.user] ? 'write' : 'read', userName: page.user }),
    }, cameBack.heard))
    slate.options.events = slate.events
    slate.shareId = key
    Object.defineProperty(slate.options, 'events', { enumerable: false })
    page.leave = () => lite.leaveSaveOf({ hasLocalEdit: Boolean(edit), routeKey: key, slate })
    page.revision = slateBase.revision ?? 0
    slate.collab = new Collab(slate, { Y, WebsocketProvider: Line, roomName: key })
    await new Promise((done) => { setTimeout(done, page.drawMs) })
    if (page.dead || page.closed) return
    page.slate = slate
    slate.undoRedo.snap(true)
    lite.followSlate(slate, cameBack)
    // (the join's takes the slate, the repair of 2 + 9 the key before it)
    if (/^function followDrawing\(key/.test(String(offline.followDrawing))) offline.followDrawing(world.key, slate, type => VIEW.has(type))
    else offline.followDrawing?.(slate, type => VIEW.has(type))
    if (lite.setAsideWhenOvertaken) page.stops.push(lite.setAsideWhenOvertaken(slate))
    slate.nativeConversationRevision = slateBase.nativeConversationRevision ?? 0
    Object.assign(slate, { userId: slateBase.userId, orgId: slateBase.orgId })
    // (Canvas.jsx: a slate made here saves itself, and that is what the page knows of it)
    if (isNew) await as(page, () => lite.default({ slate, routeKey: key, userId: page.user, orgId: 'team' }))
    else lite.rememberSaveBase(slate, undefined, slateBase.revision)
    await as(page, () => slate.collab.init())
    slate.collab.role = world.rights[page.user] ? 'write' : 'read'
  }
  // (the feed of a page just opened begins with what was saved since the revision it read: SlateOperationListener)
  const follow = () => { runsFor(page); if (page.slate) page.stops.push(offline.watchRoom(key, page.slate, roomSays => call(page, CONSTANTS.methods.slates.open, [{ shareId: key, roomSays }]), () => call(page, CONSTANTS.methods.slates.open, [{ shareId: key }]))) }
  const prep = async () => {
    if (!world.slates.isMade) {
      const slateBase = clone(world.slates.board)
      delete slateBase.revision
      page.access = level({ accessLevel: EDIT })
      offline.rememberLoaded({ key, slateBase, accessLevel: page.access, requiresTracking: false, asEmbed: false, isNew: true })
      await load(slateBase, true)
      follow()
      page.opened = true
      return
    }
    const open = async () => { const answer = await call(page, CONSTANTS.methods.slates.open, [{ shareId: key }]); offline.wordsWent(key, answer?.wordsGone); return answer }
    let answer = await open()
    let drawOn = null
    const kept = await offline.sendKept(key, answer.slateBase.nativeConversationRevision, { opened: answer, open })
    if (page.dead || page.closed) return
    if (kept.sent) answer = await open(); else if (kept.answer) answer = kept.answer
    drawOn = kept.waiting ?? null
    if (kept.refused) tell('refused', kept.entries, { why: kept.refused })
    page.access = level(answer)
    const { slateBase } = answer
    offline.rememberLoaded({ key, slateBase, accessLevel: page.access, requiresTracking: false, asEmbed: false, isNew: false })
    page.stored = handedOver(slateBase)
    if (drawOn) {
      const waiting = offline.drawWaiting(key, slateBase, drawOn)
      await load(waiting.slateBase)
      if (!page.slate) return
      page.slate.saveBase = waiting.base(page.slate.saveBase)
      offline.unsavedDrawn(key, page.slate, waiting.slateBase, waiting.names)
    } else { await load(slateBase); if (page.slate) offline.unsavedDrawn(key, page.slate, slateBase) }
    follow()
    page.opened = true
  }
  const prepKept = async () => {
    const kept = await offline.openKept(key)
    if (page.started || !kept || page.connected || page.dead || page.closed) return
    page.started = true
    page.access = { isEditable: kept.access === 'edit', isReadOnly: kept.access === 'read', isCommentOnly: false }
    page.stored = null
    await load(kept.slateBase)
    if (!page.slate) return
    page.slate.saveBase = kept.base ? kept.base(page.slate.saveBase) : kept.saveBase
    follow()
    offline.unsavedDrawn(key, page.slate, kept.slateBase, kept.takes)
    page.opened = true
  }
  page.watches.push({ run() { if (page.started || !page.connected) return; page.started = true; prep().catch(error => world.broke.push(`prep: ${String(error?.stack ?? error).slice(0, 500)}`)) } })
  page.watches.at(-1).run()
  if (!page.connected) await prepKept()
}
const heardAll = (page, type) => as(page, () => page.heard.filter(one => one.type === type).forEach(one => one.run()))
// The save a page sends as it is hidden or closed (leave-save.mjs): over HTTP, never answered to it.
function leaveSend(page) {
  if (!page.slate || !page.access.isEditable || page.net !== 'on') return
  const body = as(page, () => { try { return page.leave?.() } catch { return null } })
  if (!body || JSON.stringify(body) === page.left) return
  page.left = JSON.stringify(body)
  const input = sent(body.input)
  at(30, () => serve(page.user, body.method, [input]).catch(error => world.notes.push(`leave: ${error?.error ?? error}`)), null)
}
/** The tab is closed (`tabGone`: nothing of it runs any more), or its person goes to another page of the app. */
function closePage(page, tabGone) {
  page.pressed?.() // (what they took back a moment ago is theirs, also where they close the page at once)
  page.closed = true
  if (tabGone) { heardAll(page, 'pagehide'); leaveSend(page); page.dead = true } else { as(page, () => page.stops.forEach(stop => stop())); leaveSend(page) }
  page.line?.disconnect()
  if (page.slate) { page.slate._destroyed = true; if (!tabGone) as(page, () => { page.slate.collab.destroy(); page.slate.undoRedo.destroy() }) }
  delete world.pages[page.name]
  world.done.push(page)
}

function setNet(page, net) {
  if (page.net === net) return
  page.net = net
  world.net[page.name] = net
  page.epoch += 1
  page.serving = false
  if (net === 'on') {
    at(50, () => { if (page.net !== 'on') return; page.connected = true; as(page, () => [...page.watches].forEach(one => one.run(one))); send(page); page.line?.join(); seat(page); runsFor(page) }, page)
  } else {
    page.line?.drop()
    // (a line that is cut without a word looks open for a while: 'quiet')
    const epoch = page.epoch
    at(net === 'quiet' ? 20000 : 0, () => { if (page.epoch !== epoch) return; page.connected = false; as(page, () => [...page.watches].forEach(one => one.run(one))) }, page)
  }
}
/** The server says what this person may do here (liveSeat.js): the room gives a token for it, and the page is told. */
function seat(page) {
  const role = world.rights[page.user] ? 'write' : 'read'
  if (page.net !== 'on' || page.seat === role || !page.slate) return
  page.seat = role
  at(page.slow, () => {
    const live = page.slate?.collab
    if (!live || page.closed) return
    if (live.getRole() !== role) { page.line.drop(); at(200, () => page.line.join(), page) }
    as(page, () => page.code.offline.seatSays(world.key, role))
  }, page)
}

// ---- an agent's change: on the server at once, on every open page as its run arrives (SlateOperationListener.jsx)
function runsFor(page) {
  if (page.net !== 'on' || !page.slate) return
  for (const run of world.runs) {
    if (page.runs.has(run) || run.revision <= page.revision) continue
    page.runs.add(run)
    const { slate } = page
    at(page.slow + (page.runsLate ?? 0), () => { page.queue = page.queue.then(() => as(page, () => drawRun(page, slate, run))).catch(error => world.broke.push(`run: ${String(error?.stack ?? error).slice(0, 300)}`)) }, page)
  }
}
async function drawRun(page, slate, run) {
  const { offline, lite } = page.code
  const savedBefore = slate.savedExportAt
  await slate.whenBuilt()
  if (slate._destroyed) return
  let shown = null
  if (page.code.keep) {
    const plan = run.plan
    const edits = page.edits ??= { added: (part) => { page.queue = page.queue.then(() => as(page, () => drawRun(page, slate, part))).catch(error => world.broke.push(`part: ${String(error?.stack ?? error).slice(0, 300)}`)) } }
    shown = run.later ? run.later() : !page.access.isReadOnly ? await as(page, () => page.code.keep.holdBack({ slate, plan, own: run.own === page.name, run, edits, queue: { get current() { return page.queue } }, ask: roomSays => { world.asked = (world.asked ?? 0) + 1; return call(page, CONSTANTS.methods.slates.open, [{ shareId: world.key, roomSays, since: true }]) } })).catch(error => { world.broke.push(`hold: ${String(error?.stack ?? error).slice(0, 300)}`); return plan }) : plan // eslint-disable-line no-nested-ternary
    if (!shown || slate._destroyed) return
  }
  const from = lite.drawnOn?.(slate)?.now() ?? 0
  const keeping = page.code.keep && !page.access.isReadOnly && slate.saveBase ? page.code.keep.folding(slate, run.plan) : null
  const notes = () => new Map(lite.exportForSave(slate).nodes.map(each => [each.options.id, JSON.stringify(each)]))
  const before = slate.saveBase ? notes() : null
  // (what the person does while it is drawn stays theirs, where the code can say so: foldRun, from 2.72 on)
  const meanwhile = lite.ownMeanwhile?.(slate)
  // (the small repair of number 1 on 2.74.1: ownStays)
  const [baseThen, unsaved] = [slate.saveBase, before && lite.ownUnsaved ? lite.ownUnsaved(slate) : []]
  await slate[run.own === page.name ? 'ownStep' : 'othersChange'](() => { slate.beginRemoteApply(); try { (shown && shown !== run.plan ? packagesOf(slate, shown) : run.packages).forEach(pkg => slate.invoker[pkg.type](pkg)) } finally { slate.endRemoteApply() } })
  const mine = meanwhile?.()
  if (!shown || shown === run.plan) page.code.kept.runDrawn(slate, run.revision, run.own === page.name)
  if (!before || !slate.saveBase || slate._destroyed) return
  const after = lite.exportForSave(slate).nodes
  if (page.code.patches.foldRun) {
    const { added, removed, placed } = page.code.patches.foldRun(slate.saveBase, { plan: run.plan, before, after, mine, fold: keeping, lines: slate.savedExportAt === savedBefore })
    page.stored?.ran(added.filter(id => slate.saveBase.notes.has(id)), removed)
    offline.tookAway(world.key, removed, slate)
    if (placed.length) offline.placedAgain?.(world.key, placed, slate)
    return
  }
  if (page.code.keep) {
    const all = new Map([...before].map(([id, each]) => [id, JSON.parse(each)]))
    const gone = removedByRun(run.plan, [...all.values()], after)
    const fresh = after.filter(each => before.get(each.options.id) !== JSON.stringify(each))
    const { notes: held } = slate.saveBase
    const came = fresh.map(each => each.options.id).filter(id => !held.has(id))
    if (keeping) keeping(fresh, gone)
    else page.code.patches.foldIntoBase(slate.saveBase, fresh, gone)
    page.stored?.ran(came.filter(id => held.has(id)), gone)
    offline.tookAway(world.key, gone, slate)
    return
  }
  const were = new Map([...before].map(([id, each]) => [id, JSON.parse(each)]))
  const removed = removedByRun(run.plan, [...were.values()], after)
  const drawn = after.filter(each => before.get(each.options.id) !== JSON.stringify(each))
  const plan = JSON.stringify(run.plan)
  const theirs = new Map([...were].filter(([id]) => slate.saveBase.notes.has(id) || !plan.includes(JSON.stringify(id))))
  const added = drawn.map(each => each.options.id).filter(id => !slate.saveBase.notes.has(id) && !theirs.has(id))
  page.code.patches.foldIntoBase(slate.saveBase, drawn, removed, theirs, { lines: slate.savedExportAt === savedBefore && !(slate.saveBase.revision >= run.revision) })
  if (page.code.patches.ownStays && slate.saveBase === baseThen) page.code.patches.ownStays(baseThen, unsaved, before, after)
  page.stored?.ran(added, removed)
  offline.tookAway(world.key, removed, slate)
}
// what the engine sends for a plan that sets words or a place
const packagesOf = (slate, plan) => plan.operations.flatMap(({ kind, target, changes }) => (kind !== 'update_nodes' ? [] : target.ids.flatMap((id) => {
  const now = slate.nodes.one(id)?.options
  return [...(changes.text !== undefined ? [{ type: 'onNodeTextChanged', data: { id, text: changes.text } }] : []), ...(now && (changes.x !== undefined || changes.y !== undefined) ? [{ type: 'onNodesMove', data: { nodes: [{ id, x: changes.x ?? now.xPos, y: changes.y ?? now.yPos }] } }] : [])]
})))
// (`own`: the page whose person kept it in Ask Slatebox, a step of theirs there)
async function agent(packages, plan, own = null) {
  const { slates, saveCore, replaced } = world
  const before = clone(slates.board.nodes)
  const probe = canvas({ drawMs: 0 }, slates.board, {})
  packages.forEach(pkg => probe.invoker[pkg.type](pkg))
  const nodes = JSON.parse(probe.exportJSON()).nodes
  // (the store has a drawing as its plan says it. A page says more of each note once it has drawn it, how it broke the words for one)
  for (const { options } of nodes) delete options.drawnAs
  const saved = await saveCore.save({ slateId: slates.board._id, actor: { kind: 'agent', userId: 'ben' }, source: 'agent', build: async () => ({ set: { nodes } }) })
  const run = { slateId: slates.board._id, slateShareId: world.key, createdAt: clock, revision: saved.revision, plan, packages, own, ...replaced.of(slates.board._id, before, nodes) }
  world.runs.push(run)
  did({ user: 'agent', name: 'agent' }, 'agent', view({ nodes: before }), view({ nodes }))
  Object.values(world.pages).forEach(runsFor)
}

// ---- what people did, and what each saw as they did it
function did(page, kind, was, now) {
  const all = changed(was, now)
  if (all.length) { world.steps.push(...all.map(one => ({ ...one, when: clock, user: page.user, tab: page.name, kind }))); world.diary.push([clock, `${page.name} ${kind}`, all]) }
}
const UNDO_MS = 500 // (the undo history's own debounceMs, canvas above)
const acts = (page, kind, change) => { const was = page.slate.seen(); as(page, change); did(page, kind, was, page.slate.seen()) }
const says = (page, type, data) => { page.slate.invoker[type]({ type, data }); page.slate.broadcast(type, data) }
const USERS = { ben: 'ben', ana: 'ana', cy: 'cy', ana2: 'ana', dee: 'dee', dee2: 'dee' }

/** One step of a plan. A step its person could not make just then (a closed page, a slate being drawn) is passed over. */
async function step(one) {
  const { who, do: what, n = 0 } = one
  const page = world.pages[who]
  // (what it sets off is this tab's, until the next event)
  tab = page ?? null
  if (what === 'open') { if (!page) { const code = await pageCode(); openPage(who, USERS[who], code) } return }
  if (!world.slates.isMade && what.startsWith('agent')) return
  if (what === 'agent' || what === 'server restores') {
    const { nodes } = world.slates.board
    const at_ = nodes[n % Math.max(1, nodes.length)]?.options.id
    const id = `n${world.made += 1}`
    if (what === 'server restores') {
      const row = world.versions[n % world.versions.length]
      const was = view(world.slates.board)
      await world.keeper.restore({ userId: 'ben' }, clone(world.slates.board), { versionId: row._id })
      did({ user: 'agent', name: 'server' }, 'restored', was, view(world.slates.board))
    } else if (one.change === 'add' || !at_) await agent([{ type: 'onNodeAdded', data: { id, nodeOptions: note(id, `agent ${id}`, 7000 + world.made).options } }], { message: 'x', operations: [{ kind: 'add_node', id }] })
    else if (one.change === 'delete') await agent([{ type: 'onNodeDeleted', data: { id: at_ } }], { message: 'x', operations: [{ kind: 'delete_nodes', target: { ids: [at_] } }] })
    else if (one.change === 'move') await agent([{ type: 'onNodesMove', data: { nodes: [{ id: at_, x: 8000 + (world.made += 1), y: 0 }] } }], { message: 'x', operations: [{ kind: 'update_nodes', target: { ids: [at_] }, changes: { x: 8000 + world.made, y: 0 } }] })
    else await agent([{ type: 'onNodeTextChanged', data: { id: at_, text: `agent ${world.made += 1}` } }], { message: 'x', operations: [{ kind: 'update_nodes', target: { ids: [at_] }, changes: { text: `agent ${world.made}` } }] }, one.own ? page?.name : null)
    return
  }
  if (what === 'keeps' || what === 'agent draws') { // two notes and the line between them: kept in Ask Slatebox on this page, or an agent's from elsewhere
    const ids = [1, 2].map(() => `n${world.made += 1}`)
    const [from, to] = ids
    await agent([
      ...ids.map((id, i) => ({ type: 'onNodeAdded', data: { id, nodeOptions: { ...note(id, `drawn ${i}`, 9000 + i * 300).options, drawnAs: `"${i}"` } } })),
      { type: 'addRelationship', data: { id: `${from}-${to}`, parentId: from, childId: to } },
    ], { message: 'x', operations: [{ kind: 'add_nodes', ids }, { kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] } }] }, what === 'keeps' ? page?.name : null)
    return
  }
  if (what === 'version') { const { options, nodes } = clone(world.slates.board); world.versions.push({ _id: `v${world.versions.length}`, slateId: world.slates.board._id, userId: 'ben', created: clock, snapshot: JSON.stringify({ options, nodes }) }); return }
  if (what === 'relay restarts') {
    const lines = Object.values(world.pages).map(each => each.line).filter(line => line?.up)
    lines.forEach(line => line.drop())
    openRoom()
    lines.forEach(line => at(1000, () => line.join(), line.page))
    return
  }
  if (what === 'loses' || what === 'regains') { world.rights.ana = what === 'regains'; Object.values(world.pages).filter(each => each.user === 'ana').forEach(seat); return }
  if (!page) return
  if (what === 'offline' || what === 'quiet' || what === 'online') { setNet(page, { offline: 'off', quiet: 'quiet', online: 'on' }[what]); return }
  if (what === 'room away') { page.roomAway = true; page.line?.drop(); return }
  if (what === 'room back') { page.roomAway = false; page.line?.join(); return }
  if (what === 'slow line') { page.slow = n; return }
  // (only its line to the live room: what it saves is at the server at once)
  if (what === 'slow room') { page.slowRoom = n; return }
  if (what === 'saves after') { page.saveAfter = n; return }
  // (an agent's change reaches a page by another road than the room's, and waits there for the one before it to be drawn)
  if (what === 'late runs') { page.runsLate = n; return }
  if (what === 'sleeps') { if (!page.asleep) { heardAll(page, 'visibilitychange'); leaveSend(page); await drain(); page.asleep = true } return }
  if (what === 'wakes') { page.asleep = false; return }
  if (what === 'dies') {
    Object.assign(page, { closed: true, dead: true, deadForGood: true })
    page.line?.disconnect()
    if (page.slate) page.slate._destroyed = true
    world.devices[page.user] = offlineSlates({ backend: memoryBackend() })
    delete world.pages[page.name]
    world.done.push(page)
    return
  }
  // (this person presses the button of the last notice that offers words)
  if (what === 'takes it') {
    const last = world.told.filter(each => each.user === page.user && (each.more.use || each.more.putBack)).at(-1)
    const was = page.slate?.seen()
    as(page, () => (last?.more.use ?? last?.more.putBack)?.())
    // (this person's own change, of the notes that say these words from here)
    if (!was) return
    page.pressed?.() // (pressed twice: the first is noted before the second)
    page.pressed = () => {
      page.pressed = null
      const now = page.slate?.seen() ?? was
      did(page, 'takes', was, new Map([...now].map(([key, value]) => [key, key.endsWith(' text') && last?.words.includes(value) ? value : was.get(key)])))
    }
    at(500, () => page.pressed?.(), page)
    return
  }
  if (what === 'leaves' || what === 'closes') { closePage(page, what === 'closes'); return }
  if (page.asleep || !page.opened || !page.slate || !page.access.isEditable || page.slate.isLoading() || page.slate.undoRedo.pendingRestores) return
  const { slate } = page
  const notes = slate.nodes.allNodes
  // (a step may name its note: `id`, when it is on that page)
  const id = one.id !== undefined ? notes.find(each => each.options.id === one.id)?.options.id : (n < 0 ? notes.at(n) : notes[n % Math.max(1, notes.length)])?.options.id
  const fresh = `${who} ${world.made += 1}`
  if (what === 'adds') { const made = `n${world.made}`; acts(page, 'adds', () => says(page, 'onNodeAdded', { id: made, nodeOptions: note(made, fresh, 1000 + world.made).options })); return }
  if (what === 'undo') world.undos.push({ when: clock, user: page.user })
  if (what === 'undo' || what === 'redo') { as(page, () => slate.undoRedo[what]()); return }
  if (what === 'restores') {
    if (!page.connected) return
    const row = world.versions[n % world.versions.length]
    as(page, async () => {
      const may = await call(page, CONSTANTS.methods.slates.open, [{ shareId: world.key }])
      if (may?.accessLevel !== EDIT || slate._destroyed || !page.access.isEditable) return
      // (the server puts it back, as the app's own Restore asks it to: the pages hear of it as of anybody's)
      const was = view(world.slates.board)
      await world.keeper.restore({ userId: page.user }, clone(world.slates.board), { versionId: row._id })
      did(page, 'restored', was, view(world.slates.board))
    })
    return
  }
  if (!id) return
  if (what === 'writes') acts(page, what, () => says(page, 'onNodeTextChanged', { id, text: one.to ?? fresh }))
  if (what === 'moves') acts(page, what, () => says(page, 'onNodesMove', { nodes: [{ id, x: one.to ?? 1000 + world.made, y: one.y ?? notes.find(each => each.options.id === id).options.yPos ?? 0 }] }))
  if (what === 'looks') acts(page, what, () => says(page, 'onNodeShapeChanged', { id, shape: one.to ?? `shape${world.made}` }))
  if (what === 'deletes') acts(page, what, () => says(page, 'onNodeDeleted', { id }))
  if (what === 'line') { const to = notes[((one.id !== undefined ? notes.findIndex(each => each.options.id === id) : n) + 1) % notes.length].options.id; if (to !== id) acts(page, what, () => says(page, 'addRelationship', { id: `l${world.made}`, parentId: id, childId: to })) }
}

/** The slate's room on the relay, empty. */
function openRoom() {
  const room = new Y.Doc()
  world.room = room
  room.on('update', (update, from) => { if (world.room === room) for (const page of Object.values(world.pages)) if (page.line && page.line !== from) page.line.hear(update) })
}

/** Plays a plan: { seed, start: [who has the slate open], steps: [{ wait, who, do, … }] }. Answers what is wrong at the end. */
/** `made`: the first to have it open makes the slate there. */
/** `older`: whose page is from before this release: it reads no message of what stands, and says nothing of what it knew, nor when its words were written, and never asks which went. */
export async function play({ seed, start, steps }, { diary = false, older = null, made = false } = {}) {
  state = seed | 0
  events = []
  count = 0
  tab = null
  const key = `slate-${seed}-${copies}-${real.Date.now()}-${real.random()}`
  const doc = { _id: key, userId: 'ben', orgId: 'team', shareId: key, revision: 1, recentTouches: [], lastSaved: 0, options: { id: key, name: 'Plan', shareId: key, isUnlisted: true, isPrivate: false, isPublic: false }, nodes: [note('a', 'one', 0), note('b', 'two', 100), note('c', 'three', 200)] }
  const slates = store(doc)
  slates.isMade = !made
  const runs = []
  world = { key, slates, runs, rights: { ana: true, ben: true, cy: true, dee: true }, pages: {}, done: [], net: {}, told: [], undos: [], left: [], steps: [], diary: [], notes: [], broke: [], made: 0, room: new Y.Doc(),
    devices: Object.fromEntries(['ana', 'ben', 'cy', 'dee'].map(user => [user, offlineSlates({ backend: memoryBackend() })])) }
  world.older = older
  world.versions = [{ _id: 'v0', slateId: key, userId: 'ben', created: clock, snapshot: JSON.stringify({ options: doc.options, nodes: doc.nodes }) }]
  openRoom()
  world.saveCore = createSlateSaveCore({ slates, events: { insertOne: async () => {} } })
  const saved = []
  world.replaced = createReplacedValues({ masterKey: Buffer.alloc(32, 7), savesAfter: async (_id, after) => saved.filter(row => row.revision > after), runs: { aggregate: ([{ $match }]) => ({ toArray: async () => runs.map(run => ({ revision: run.revision, replaced: (run.replaced ?? []).filter(one => $match['replaced.id'].$in.includes(one.id)) })).filter(run => run.replaced.length) }) } })
  // (what the server keeps of a slate for whoever wrote on it: the real rule, slate-versions/core.mjs keepFor)
  const [actors, forWriters] = [new Map(), []]
  world.forWriters = forWriters
  world.saveCore = createSlateSaveCore({ slates, events: { insertOne: async (row) => { actors.set(row.revision, row.actor); saved.push(row) } } })
  world.keeper = createSlateVersions({ snapshots: { findOne: async ({ _id }) => world.versions.find(row => row._id === _id) ?? null, count: async ({ userId }) => forWriters.filter(row => row.userId === userId).length, keep: async (row) => { forWriters.push(row) }, words: async ({ userId, created }, limit) => forWriters.filter(row => row.userId === userId && !(row.created < created?.$gte)).reverse().slice(0, limit), setWords: async ({ _id, turn = null }, words) => { const row = forWriters.find(one => one._id === _id); if ((row?.turn ?? null) !== turn) return false; Object.assign(row, { words, turn: (turn ?? 0) + 1 }); return true }, drop: async (id) => { world.versions = world.versions.filter(row => row._id !== id) } }, projectRoleOf: async () => 'manager', projectCan: () => true, saveCore: world.saveCore, now: () => clock, mayHaveWords: async () => true, savedBy: async (_id, revisions) => revisions.map(revision => ({ revision, actor: actors.get(revision) })), onError: (error) => world.broke.push(`kept: ${error?.message}`) })
  const first = view(doc)
  const began = clock
  const { warn, error: err } = console
  const undrawn = []
  console.warn = (...said) => { if (/^COLLAB(?:_DEBUG)?: (not applied|not drawn|could not apply|unknown type|failed|no invoker)/i.test(said[0])) undrawn.push(said.map(String).join(' ').slice(0, 300)) }
  console.error = (...said) => { world.broke.push(said.map(one => String(one?.stack ?? one)).join(' ').slice(0, 400)) }
  try {
    for (const who of start) await step({ who, do: 'open' }) // eslint-disable-line no-await-in-loop
    await drain()
    await advance(3000)
    for (const one of steps) { await advance(one.wait); await step(one); await drain() } // eslint-disable-line no-await-in-loop
    // Quiet: everyone back, awake, with their rights and their room, and nobody does anything for a while.
    world.rights.ana = true
    for (const page of Object.values(world.pages)) { page.asleep = false; page.roomAway = false; if (page.net !== 'on') setNet(page, 'on'); page.line?.join(); seat(page) }
    await advance(3000)
    for (const who of [...new Set(world.done.filter(page => !page.deadForGood).map(page => page.name))]) if (!world.pages[who]) { world.net[who] = 'on'; await step({ who, do: 'open' }) } // eslint-disable-line no-await-in-loop
    await advance(200000)
    // (a fresh page, also when dee came earlier)
    await step({ who: world.pages.dee ? 'dee2' : 'dee', do: 'open' })
    await advance(10000)
    const ends = { store: view(world.slates.board), ...Object.fromEntries(Object.values(world.pages).map(page => [page.name, page.slate?.seen() ?? new Map()])) }
    return { ends: Object.fromEntries(Object.entries(ends).map(([name, all]) => [name, Object.fromEntries(all)])), left: world.left.map(one => ({ ...one, when: one.when - began })), said: world.told.map(({ user, what, words }) => ({ user, what, words })), kept: forWriters.map(({ userId, words }) => ({ user: userId, texts: words.map(each => each.text) })), ...verdict(first), tally: tallyOf(first), ...(undrawn.length && { undrawn }), ...(world.broke.length && { broke: world.broke }), ...(diary && { diary: world.diary.map(([when, ...rest]) => [when - began, ...rest]), told: world.told.map(one => ({ ...one, when: one.when - began })), notes: world.notes }) }
  } finally {
    console.warn = warn
    console.error = err
    for (const page of [...Object.values(world.pages), ...world.done]) {
      try { as(page, () => { page.stops.forEach(stop => stop()); page.slate?.collab?.destroy?.() }) } catch { /* it was closed */ }
      free.push(page.code)
    }
    await drain()
    patient = false
    events = []
    clock += 1000
  }
}

/**
 * What is wrong once all is quiet:
 *   STORE BEHIND  pages and server differ, and the SERVER holds what nobody left there: lost or old work is stored
 *   PAGE BEHIND   they differ, the server is right and a page is out of date (`behind` says which)
 *   APART         they differ, and both could be right (two people changed it at once)
 *   OLD      a value that somebody had knowingly replaced is back (or a new note is gone), and nobody did that
 *   LOST     somebody's value is not there, though nobody who saw it replaced it: an earlier one stands in its place
 *   OVER     the same, and a later one of somebody who had not seen it stands there (two people at once)
 *   PUT BACK a version someone put back took somebody's words, and that person was not told
 * Words count as told when a notice offered them to their author. (A place or looks are never offered.) So a round where somebody's
 * place or look gives way counts as wrong even if they were told of it: judge such a rule with words (crash-guard, 2026-12-25).
 */
function verdict(first) {
  const { wrong } = verdictOf(first)
  return { wrong: wrong.map((one, i) => [WORST.indexOf(one.kind), i, one]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , one]) => one) }
}
// (lost work first, then what is only out of date on a screen)
const WORST = ['NOT OPEN', 'STORE BEHIND', 'LOST', 'OLD', 'OVER', 'PUT BACK', 'APART', 'PAGE BEHIND']
/** What people did under one `key`, and which of their values nobody knowingly replaced; `due`: what may stand there once all is quiet.
 * Lines are judged one by one. */
function standing(key, first) {
  const said = [{ from: null, to: first.get(key) ?? null }, ...world.steps.filter(one => one.key === key)]
  return { said, stands: said.filter((one, i) => !said.some((later, j) => j > i && later.from === one.to && later.to !== one.to)).map(one => one.to) }
}
function due(key, first) {
  const { said, stands } = standing(key, first)
  if (!key.endsWith(' lines')) return value => stands.includes(value)
  const list = value => (value ? value.split(',') : [])
  const lines = new Map()
  for (const { from, to } of said) {
    if (to === null) continue
    for (const id of list(from)) if (!list(to).includes(id)) lines.set(id, false)
    for (const id of list(to)) if (!list(from).includes(id)) lines.set(id, true)
  }
  const drawn = [...lines].filter(([, there]) => there).map(([id]) => id).sort().join()
  // (the note itself is gone: judged by its words)
  const words = standing(key.replace(/ lines$/, ' text'), first).stands
  return value => (value === null ? words.includes(null) : value === drawn && words.some(one => one !== null))
}
/**
 * How much a round cost, whatever the verdict calls it (one fault can hide another there). Against the STORED slate:
 *   lost    changes nobody knowingly replaced that the store does not hold (a step counts once, however many properties), and
 *           words that somebody's version put back over
 *   untold  the people whose change that was and who were not offered their words (a move or a look is never offered). A notice
 *           from before a version took the words does not count: it can't have told of that
 *   words   what somebody typed, that nobody who saw it replaced and that is not stored: [who, the words, who heard of it: 'own' (its writer),
 *           'other' (whoever went over it), 'back' (its writer took them back), 'seen' (its writer has typed in the note since, over what somebody else had put there), 'kept' (nobody, but it is kept for its writer in the versions) or null (nobody)]
 *   stale   the open pages, a fresh one too, that show something else than the store
 */
function tallyOf(first) {
  const server = view(world.slates.board)
  const lost = new Map(), untold = new Set(), words = []
  const heard = (one) => {
    const since = world.told.filter(each => each.when >= one.when && each.what !== 'stands' && each.words.includes(one.to))
    if (since.some(each => each.user === one.user)) return 'own'
    // (their own undo, taken before what it changed could be seen: all they did with less than UNDO_MS between goes as one)
    const did = world.steps.filter(each => each.user === one.user && ['writes', 'moves'].includes(each.kind) && each.when >= one.when)
    if (world.undos.some(undo => undo.user === one.user && undo.when >= one.when && did.filter(each => each.when <= undo.when).every((each, i, all) => !i || each.when - all[i - 1].when < UNDO_MS))) return 'back'
    if (world.steps.some(each => each.key === one.key && each.user === one.user && each.when > one.when && each.kind === 'writes' && each.from !== one.to && !world.steps.some(own => own.key === one.key && own.user === one.user && own.to === each.from))) return 'seen'
    if (since.length) return 'other'
    return world.forWriters.some(row => row.userId === one.user && row.words?.some(each => each.text === one.to)) ? 'kept' : null
  }
  const told = (user, words, since) => world.told.some(one => one.user === user && one.when >= since && one.words.includes(words))
  const lose = (one, key, how = '', since = one.when) => {
    if (key.endsWith(' text') && one.kind === 'writes' && one.to !== null) words.push([one.user, one.to, heard(one)])
    lost.set(`${one.when} ${one.user} ${one.kind} ${key.split(' ')[0]}`, `${one.user} ${one.kind} ${key.split(' ')[1]}${how}`)
    if (world.rights[one.user] !== undefined && !(key.endsWith(' text') && one.to !== null && told(one.user, one.to, since))) untold.add(one.user)
  }
  const list = value => (value ? value.split(',') : [])
  for (const key of new Set(world.steps.map(one => one.key))) {
    const end = server.get(key) ?? null
    const said = [{ from: null, to: first.get(key) ?? null, user: null }, ...world.steps.filter(one => one.key === key)]
    if (key.endsWith(' lines')) {
      if ((server.get(key.replace(/ lines$/, ' text')) ?? null) === null) continue // (the note is gone: its words say so)
      const last = new Map()
      for (const one of said) if (one.user !== null && one.to !== null && one.from !== null) for (const id of new Set([...list(one.from), ...list(one.to)])) if (list(one.from).includes(id) !== list(one.to).includes(id)) last.set(id, [one, list(one.to).includes(id)])
      for (const [id, [one, there]] of last) if (list(end).includes(id) !== there) lose(one, key)
      continue
    }
    for (const [i, one] of said.entries()) {
      if (one.user === null || one.to === end) continue
      const later = said.slice(i + 1).filter(each => each.from === one.to && each.to !== one.to)
      if (!later.length) lose(one, key)
      else if (key.endsWith(' text') && one.to !== null && one.kind !== 'restored' && one.user !== 'agent' && later.some(each => each.kind === 'restored' && each.user !== one.user) && !later.some(each => each.kind !== 'restored')) lose(one, key, ' (a version put back)', later[0].when)
    }
  }
  const stale = Object.values(world.pages).filter(page => page.slate && [...new Set([...server.keys(), ...page.slate.seen().keys()])].some(key => (server.get(key) ?? null) !== (page.slate.seen().get(key) ?? null))).map(page => page.name)
  return { words, lost: [...lost.values()], untold: [...untold], stale }
}
function verdictOf(first) {
  const open = Object.values(world.pages).filter(page => page.slate)
  const all = [['server', view(world.slates.board)], ...open.map(page => [page.name, page.slate.seen()])]
  const keys = [...new Set([...first.keys(), ...world.steps.map(one => one.key), ...all.flatMap(([, seen]) => [...seen.keys()])])].sort()
  const wrong = []
  const missing = Object.values(world.pages).filter(page => !page.slate).map(page => page.name)
  if (missing.length) wrong.push({ kind: 'NOT OPEN', key: missing.join() })
  const told = (user, words) => world.told.some(one => one.user === user && one.words.includes(words))
  for (const key of keys) {
    const says_ = all.map(([name, seen]) => [name, seen.get(key) ?? null])
    if (new Set(says_.map(([, value]) => value)).size > 1) {
      const right = due(key, first)
      const behind = says_.filter(([, value]) => !right(value)).map(([name]) => name)
      wrong.push({ kind: behind[0] === 'server' ? 'STORE BEHIND' : behind.length ? 'PAGE BEHIND' : 'APART', key, behind, says: Object.fromEntries(says_) })
      continue
    }
    if (key.endsWith(' lines')) continue
    const [[, end]] = says_
    const words = key.endsWith(' text')
    if (!words && end === null) continue
    const said = [{ key, from: null, to: first.get(key) ?? null, when: 0, user: null, kind: 'first' }, ...world.steps.filter(one => one.key === key)]
    const stands = said.filter((one, i) => !said.some((later, j) => j > i && later.from === one.to && later.to !== one.to))
    const winners = stands.filter(one => one.to === end)
    if (!winners.length) { wrong.push({ kind: 'OLD', key, end, instead: stands.map(one => `${one.to} (${one.kind} ${one.user})`), known: said.some(one => one.to === end) }); continue }
    const latest = Math.max(...winners.map(one => one.when))
    for (const one of stands) {
      if (one.to === end || one.user === null) continue
      if (words && one.to !== null && told(one.user, one.to)) continue
      wrong.push({ kind: one.when > latest ? 'LOST' : 'OVER', key, end, value: one.to, by: `${one.user} ${one.kind}`, over: winners.at(-1).user })
    }
    if (words) {
      for (const [i, one] of said.entries()) {
        if (!one.user || one.user === 'agent' || one.to === null || one.to === end || one.kind === 'restored') continue
        const by = said.find((later, j) => j > i && later.from === one.to && later.kind === 'restored' && later.user !== one.user)
        if (by && !told(one.user, one.to)) wrong.push({ kind: 'PUT BACK', key, end, value: one.to, by: by.user })
      }
    }
  }
  return { wrong }
}
