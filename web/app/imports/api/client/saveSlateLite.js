/* eslint-disable no-inner-declarations */
/* eslint-disable no-undef */
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import promisify from './promisify'
import { followHeard, heardOn, ownPatch, saidBy as namedBy, toldBy } from '../common/heard-changes.mjs'
import { EVERYTHING, changedSince, saidSince, stampsOf, takenBack, takenBackBy } from '../common/last-said.mjs'
import { heldTrades } from '../common/held-trades.mjs'
import { stillOpen, takenDown } from '../common/slate-closed.mjs'
import { HAD_MOST, PAGE_FIELDS, linesOneByOne, newSaveName, overOwn, overSent, ownWhere, propertiesOf, saveBaseOf, savePatch, withoutLost, withoutNotes, baseAfter, baseStandsOn } from '../common/slate-save-patch.mjs'
import { baseWith } from '../common/room-check.mjs'
import { crossedBy, newerOnto } from '../common/restored-notes.mjs'
import { followNotes } from '../common/came-back.mjs'
import { notesNamed } from '../common/own-words.mjs'
import { LEFT_OUT } from '../common/left-out.mjs'
import { followWords, hadRead, isStamp, printOf } from '../common/word-times.mjs'
import { ownRunsDrawn, runsDrawn } from './keptElsewhere.mjs'
import { asSaid, besidesNewer, changedFrom, didLess, isAbout, saidValues, sawOf, stepsOf, stillUndone, THEIRS_SENTENCE, STAYED_SENTENCE, UNDO_LEFT, undoneWhere, VERSION_SENTENCE, withoutLinesTo, withThese } from '../common/undone-notes.mjs'
import { trackSave } from './connectionWatch'
import { letInAgain } from './letInAgain'
import { roomDrawn } from './roomCheck.mjs'
import { engineLoadGuard } from './engineMarks'
import { hasLoadGuard } from '../common/keep-lines.mjs'
import { undrawable } from '../common/readable-slate.mjs'

// The slate as the engine exports it, without a color that is only tried on (tryOn.mjs). What a save is named by, and what tells
// whether the page changed, is read here too: a color that is kept is a change, though the canvas showed it before.
export function savedJson(slate) {
  const json = slate.exportJSON(), tried = (slate.v2 ?? slate).triedOn
  if (!tried?.size) return json
  const held = JSON.parse(json)
  for (const without of tried) without(held)
  return JSON.stringify(held)
}

// The slate as a save sends it: what the engine exports, with where its workshop sits.
export function exportForSave(slate, json = savedJson(slate)) {
  const exportedSlate = JSON.parse(json)
  exportedSlate.shareId ||= slate.shareId
  if (slate.workshopOrigin) exportedSlate.options.workshopOrigin = slate.workshopOrigin
  return exportedSlate
}

// What this page knows the server holds (slate-save-patch.mjs): set when the slate is drawn from the
// server, and after each save this page makes. Its saves send what changed since.
// `revision`: the slate's, when the page has just read all of it.
export function rememberSaveBase(slate, exportedSlate = exportForSave(slate), revision = undefined) {
  slate.saveBase = saveBaseOf(exportedSlate)
  if (Number.isInteger(revision)) slate.readRevision = revision
}
// A save of this page's own is one revision more, and the page still knows all up to there. Where another came between, it does not:
// that may be a teammate's undo the page has not heard of. Then it stays at what it read. `own`: what the save was stored as, null where
// nothing was (the answer says how far the slate is by then all the same). The first save of a slate made here is its first revision.
const savedAs = new WeakMap()
/** Which saves this page knows (own-words.mjs heardSince). */
export const readUpTo = (slate) => ({ since: slate.readRevision, saves: new Set([...savedAs.get(slate) ?? [], ...runsDrawn(slate)]), drawnAt: slate.drawnAt })
const ownRevision = (slate, revision, own = revision) => { if (Number.isInteger(own)) savedAs.set(slate, (savedAs.get(slate) ?? new Set()).add(own)); if (own === (slate.readRevision ?? 0) + 1) slate.readRevision = own; if (Number.isInteger(revision)) answers.set(slate, [...heardBy(slate).slice(-1), ...(answers.get(slate) ?? []).filter((one) => !isHeard(one)), { at: Date.now(), revision }]) }
// What a teammate had saved before an answer to this page came, it has heard in the room by HEARD_MS after that answer.
const HEARD_MS = 10 * 1000
const answers = new WeakMap()
const isHeard = ({ at }) => Date.now() - at > HEARD_MS
const heardBy = (slate) => (answers.get(slate) ?? []).filter(isHeard)
/** The revision up to which this page knows what others have saved: what it read, or its room has told it since. */
const knownRevision = (slate) => {
  const heard = (slate.collab ?? slate.v2?.collab)?.synced === false ? [] : heardBy(slate)
  return heard.length ? Math.max(slate.readRevision ?? 0, heard.at(-1).revision) : slate.readRevision
}
/**
 * The same, for what a step takes back: with the saves after that whose change this page has all the same (`had`): its own, and what its
 * person kept in Ask Slatebox, which comes as an edit drawn here. The save that made that is nobody else's. An agent's own edit is somebody else's.
 */
const knownNow = (slate) => {
  const saves = new Set([...savedAs.get(slate) ?? [], ...ownRunsDrawn(slate)])
  let since = knownRevision(slate)
  if (!Number.isInteger(since)) return { since, had: [] }
  while (saves.has(since + 1)) since += 1
  return { since, had: [...saves].filter((one) => one > since).sort((one, other) => one - other).slice(-HAD_MOST) }
}

// What follows which notes go and come back on this page (came-back.mjs), by slate.
const followed = new WeakMap()
const followOf = slate => followed.get(slate.v2 ?? slate)
/** The slate the canvas made, with what has followed its changes since before it was drawn (Canvas.jsx). */
export const followSlate = (slate, follower) => { followed.set(slate.v2 ?? slate, follower) }
/** The notes somebody works on that this page does not show, though nobody said they took them away. */
export const lacking = slate => followOf(slate)?.worked().filter(id => !(slate.v2 ?? slate).nodes.one(id)) ?? []
// Whose the changes are that the next save holds (heard-changes.mjs), by slate.
const drawn = new WeakMap()
export const drawnOn = slate => drawn.get(slate.v2 ?? slate)
// Whose words this page had on its notes, and from when (word-times.mjs), by slate.
const wordsOn = new WeakMap()
const wordsOf = (engine) => { if (!wordsOn.has(engine)) wordsOn.set(engine, followWords()); return wordsOn.get(engine) }
// Who listens for this person's own changes while a run is drawn (ownMeanwhile), by slate.
const listening = new WeakMap()
/** This person's own changes from now until the answer is called, which gives them: what they did while something else was drawn. */
export function ownMeanwhile(slate) {
  const engine = slate.v2 ?? slate
  if (!listening.has(engine)) listening.set(engine, new Set())
  const heard = []
  listening.get(engine).add(heard)
  return () => { listening.get(engine).delete(heard); return heard }
}
/** A change this page drew (Canvas.jsx): its person's own, or someone else's. */
// The whole slate this page sent last. A page that has a version takes none that was sent without it, and it has taken the place
// of all that was in the room: what else was in it would never reach them, so it is sent again on the version.
const sentWhole = new WeakMap()
// A teammate's whole slate that has come and is not drawn yet (setAsideWhenOvertaken).
const waiting = new WeakSet()
// What the room is told of its own changes a version replaced on a page, by name, where the room can't be told the slate (sayTakenBack).
const TAKEN_BACK = 'onTakenBack'
// ... and of what the slate holds in place of what this page's person took back (undoStays).
const STANDS = 'onUndoneStays'
// What a teammate's step changed on this page, by what it says it changed: it is less where something newer stayed (leaves).
const drewAs = new WeakMap()
// What this page's person changed while an undo of theirs was on its way, by engine: it is on the slate the undo tells, and is no undo.
const during = new WeakMap()
function noteDuring(engine, pkg) {
  if (!engine.undoRedo?.pendingRestores) return
  const names = [pkg].flat().filter(({ type }) => typeof type === 'string' && type !== 'onSlateReplaced').flatMap((one) => {
    const { notes, settings } = namedBy(one)
    return [...[...notes].flatMap(([id, paths]) => paths.map((path) => `${id} ${path}`)), ...settings.map((key) => `null ${key}`)]
  })
  during.set(engine, new Set([...during.get(engine) ?? [], ...names]))
}
// What each thing was said to be as it was last changed by name, by engine. A page also gets values nobody named: an agent's edit, what a
// teammate's whole slate holds besides its step, what the server has. Who changed it last says nothing of those.
const saidLast = new WeakMap()
const GLIDES_MS = 1000
function noteSaid(engine, pkg) {
  if (!saidLast.has(engine)) saidLast.set(engine, new Map())
  const all = saidLast.get(engine)
  for (const one of [pkg].flat()) {
    if (typeof one?.type !== 'string') continue
    const { notes = new Map(), settings = [] } = namedBy(one) ?? {}
    for (const [id, paths] of notes) all.set(id, new Map([...paths.includes(EVERYTHING) ? [] : all.get(id) ?? []].filter(([path]) => !paths.includes(path))))
    for (const key of settings) all.get(null)?.delete(key)
    for (const [id, path, value] of saidValues(one)) { if (!all.has(id)) all.set(id, new Map()); all.get(id).set(path, { value, at: Date.now() }) }
  }
}
/** Whether the page shows something else than what was last said of it. (a move glides there: it may be on its way) */
function unsaid(engine, id, path, is) {
  const said = saidLast.get(engine)?.get(id)?.get(path)
  return Boolean(said) && Date.now() - said.at > GLIDES_MS && !asSaid(is, said.value)
}
// The message in the room a step came with: the engine hands on what it changed, and not when that was (slateboxjs ownSteps.ts
// drawStep). Kept by what it says it changed as the engine takes it up: the room lets go of it with the next whole slate, and a page
// that is still drawing something else comes to it later than that (setAsideWhenOvertaken).
const cameWith = new WeakMap()
const stampOf = (pkg) => (pkg?.timestamp === undefined ? null : { timestamp: pkg.timestamp, clientID: pkg.clientID })
function madeAs(slate, did) {
  if (!cameWith.has(did)) {
    const pkg = [...(slate.collab ?? (slate.v2 ?? slate).collab)?.collabMap?.values?.() ?? []].find((one) => one?.data?.did === did)
    if (pkg) cameWith.set(did, pkg)
  }
  return cameWith.get(did)
}
/**
 * A change this page drew (Canvas.jsx): its person's own, or someone else's. After a whole slate the room gives a page its
 * own changes again, by its number there (slateboxjs src/core/collabRoom.ts rebuildFrom).
 */
export function drewChange(slate, given, own) {
  if (!slate || waiting.has(given) || [TAKEN_BACK, STANDS].includes(given.type)) return
  const engine = slate.v2 ?? slate
  // (also what the live room said before the slate was all there)
  wordsOf(engine).drew(given, own)
  if (own) isHere(slate)
  if (own) for (const { type, data } of [given].flat()) if (type === 'onNodeTextChanged' && data?.text) slate.saidAgain?.(data.id, data.text)
  if (!slate.saveBase) return
  const less = !own && given.data?.did && drewAs.get(given.data.did)
  const pkg = less ? { ...given, data: { ...given.data, did: less } } : given
  if (own) noteDuring(engine, given)
  noteSaid(engine, pkg)
  // (as it is said now: the engine may go on with the same object)
  if (own) listening.get(engine)?.forEach(heard => heard.push(...JSON.parse(JSON.stringify([pkg].flat()))))
  if (!drawn.has(engine)) {
    drawn.set(engine, followHeard((id) => engine.nodes?.one?.(id)?.options))
    engine.changesSoFar = drawn.get(engine).now // (a Keep says what its person had changed before it, ownRuns.mjs)
    // (what others did while its line to the room was down may reach a page only inside a whole slate, which comes as it is back)
    engine.collab?.provider?.on?.('status', () => { const all = drawn.get(engine); Object.assign(all, { away: Date.now(), back: all.now() }) })
  }
  // (`clientID`, `clock`: private in slateboxjs src/core/Collab.ts. A change of one's own is stamped as it goes to the room, just before this)
  const { clientID, clock } = slate.collab ?? engine.collab ?? {}
  const timestamp = Math.max(clock ?? 0, Date.now())
  const away = (slate.collab ?? engine.collab)?.synced === false
  if (own && pkg.type === 'onSlateReplaced') sentWhole.set(engine, { timestamp, away })
  if (own && pkg.type === 'onNodeDeleted') slate.deletedHere?.(pkg.data, timestamp)
  if (own) drawn.get(engine).mine({ ...pkg, timestamp, clientID, away })
  // (a step the engine laid on this slate itself: as its person made it, so what they did since is newer. The last the room said, where nobody knows)
  // (a save of this page's said something older of what it is told now: it says so in one more, asked for as the engine asks)
  else if (drawn.get(engine)[clientID !== undefined && pkg.clientID === clientID ? 'again' : 'theirs'](pkg.data?.did && pkg.timestamp === undefined ? { ...pkg, timestamp, ...stampOf(madeAs(slate, given.data.did)) } : pkg)) engine.emitSlateChange?.('onSlateReplaced', { action: 'superseded' })
  // (a teammate's whole slate is told as its drawing begins. A save made meanwhile does not have it, and must not tick it off)
  const all = drawn.get(engine)
  const drew = () => { all.drew(pkg); all.whole = all.now(); if (Date.now() - all.away < 30000) Object.assign(all, { away: 0, unsure: all.whole, sentAt: pkg.timestamp }); engine.onDrew?.() }
  if (!own && pkg.type === 'onSlateReplaced') engine.whenBuilt?.()?.then(drew, drew) ?? drew()
  else engine.onDrew?.()
}

// A teammate's page that has a restored version says so to the room with its whole slate (drawRestored.mjs), and that may come
// before this page has heard of the version itself: what its person had changed and not saved would go with the notes it
// replaces, and nobody could say so. It is set aside here first: { from, before, ...ownOn }, `from` the version the page stood on.
const overtaken = new WeakMap()
// Until a version is drawn and the save base has it, the page's mark says already that it has it: a save waits for that. If it
// takes too long, or the page closes, the save says that the page stands on what its base is, so that the server leaves out
// what the version replaced; and while the notes are being drawn, what the page held before (`before`). Answers what ends it.
const drawing = new WeakMap()
const DRAWN_MS = 5000
// `number`: which version it is, `later`: what its person changed since it began (ownOn).
export function whileDrawn(slate, before, number = 0, later = null) {
  const engine = slate.v2 ?? slate
  const is = drawing.get(engine)
  if (is) { if (number > is.number) Object.assign(is, { number, later }); return is.end }
  const one = { before, number, later }
  one.done = new Promise((resolve) => { one.end = () => { if (drawing.get(engine) === one) drawing.delete(engine); resolve() } })
  drawing.set(engine, one)
  return one.end
}
export const overtakenOn = (slate) => overtaken.get(slate.v2 ?? slate) ?? null
export const overtakenDone = (slate) => { overtaken.delete(slate.v2 ?? slate); drawing.get(slate.v2 ?? slate)?.end() }
/**
 * Tells the room this page's whole slate, once all the room has sent is drawn: it takes the place of all that, and says when
 * each thing in it was last changed.
 */
const telling = new WeakSet()
const told = new WeakMap() // how many whole slates of teammates with the version the page had, by engine
const [THEIRS_MS, TOLD_ONCE_MS] = [500, 150]
// (how long a whole slate may be on its way: what is older than that has been heard)
const CROSSES_MS = 10 * 1000
const crossedAt = new WeakMap()
// (and how long it may take until all the room has sent is laid here, before the others are told by name what no longer holds)
const ROOM_MS = 10 * 1000
/**
 * Something in the room may never be done being laid here. The whole slate can't be told then: it would take out of the room
 * what this page has not seen. What the others still show of this page's person, though a version replaced it, they are told by
 * name only, with what stands there now. It goes beside what is in the room and takes nothing out of it.
 */
function sayTakenBack(slate) {
  const live = slate.collab ?? (slate.v2 ?? slate).collab
  const at = live?.collabMap ? takenBackBy(drawnOn(slate)?.stamps(), live.clientID) : null
  if (!at) return
  const { nodes, options } = exportForSave(slate)
  live.writeToRoom({ type: TAKEN_BACK, data: {
    at, all: baseStandsOn(slate.saveBase), notes: nodes.filter((note) => Object.hasOwn(at.notes, note.options.id)),
    settings: Object.fromEntries(Object.keys(at.settings).filter((key) => key !== EVERYTHING).map((key) => [key, options[key] ?? null])),
  } }, `taken-back:${live.clientID}`)
}
export async function tellRoom(slate, stopped = () => false) {
  const engine = slate.v2 ?? slate
  setTimeout(async () => {
    while (telling.has(engine) && drawing.has(engine)) await drawing.get(engine).done // eslint-disable-line no-await-in-loop
    if (telling.has(engine) && !stopped() && !takenDown(slate)) sayTakenBack(slate)
  }, ROOM_MS)
  if (telling.has(engine)) return
  telling.add(engine)
  // (what several give reason for within a moment is told once)
  try {
    await new Promise((done) => { setTimeout(done, TOLD_ONCE_MS) })
    // (while a version is being drawn, the notes are that one's already, and what is known of them is not. What the room says
    // meanwhile waits, and is not on this slate until it is laid: sent before that, it would be taken out of the room unseen)
    for (;;) {
      await roomDrawn(slate.collab ?? engine.collab, stopped) // eslint-disable-line no-await-in-loop
      if (!drawing.has(engine) || stopped()) break
      await drawing.get(engine).done // eslint-disable-line no-await-in-loop
    }
  } finally { telling.delete(engine) }
  if (stopped() || takenDown(slate)) return
  const now = exportForSave(slate)
  const at = drawnOn(slate)?.stamps() ?? {}
  const here = new Set(now.nodes.map((note) => note.options.id))
  const removed = Object.keys(at.notes ?? {}).filter((id) => !here.has(id))
  // (no `did`: that is for a step of a person's own, which the engine draws again on a version it does not know of: ownSteps.ts)
  engine.broadcast?.('onSlateReplaced', { action: 'superseded', snapshot: engine.exportJSON(), removed, at })
}
/**
 * A teammate's page says by name what a version replaced of its person's (sayTakenBack). It is taken as if that page had told its
 * whole slate, with the rest as this page has it: what is newer here stays.
 */
async function takeBack(slate, { at, all, notes, settings }) {
  const engine = slate.v2 ?? slate
  // (opened on a later version: that has it as it is now)
  if (!lastBy.has(engine) && baseStandsOn(slate.saveBase) > all) return
  // (a version this page does not have yet is drawn first)
  if (baseStandsOn(slate.saveBase) < all) readVersion(slate, all)
  while (baseStandsOn(slate.saveBase) < all || drawing.has(engine)) {
    if (takenDown(slate)) return
    await new Promise((done) => { setTimeout(done, THEIRS_MS) }) // eslint-disable-line no-await-in-loop
  }
  let pkg = null
  await engine.othersChange(() => {
    const now = exportForSave(slate)
    const theirs = new Map(notes.map((note) => [note.options.id, note]))
    const nodes = now.nodes.filter(({ options: { id } }) => theirs.has(id) || !Object.hasOwn(at.notes, id)).map((note) => theirs.get(note.options.id) ?? note)
    const more = notes.filter(({ options: { id } }) => !nodes.some((note) => note.options.id === id))
    const snapshot = JSON.stringify({ ...now, options: { ...now.options, ...settings }, nodes: [...nodes, ...more] })
    pkg = { type: 'onSlateReplaced', timestamp: Infinity, data: { action: 'superseded', snapshot, at, restored: { all } } }
    return engine.invoker.onSlateReplaced(pkg)
  })
  drewChange(slate, pkg, false)
}
/** Draws these values ([{ id, path, value }]) as somebody else's, said at `time`. */
async function lay(slate, values, time) {
  const engine = slate.v2 ?? slate
  const stamps = { notes: {}, settings: {} }
  for (const { id, path } of values) (id === null ? stamps.settings : (stamps.notes[id] ??= {}))[path] = [time, 0]
  let pkg = null
  await engine.othersChange(() => {
    pkg = { type: 'onSlateReplaced', timestamp: Infinity, data: { action: 'superseded', snapshot: JSON.stringify(withThese(exportForSave(slate), values)), at: stamps, restored: { all: baseStandsOn(slate.saveBase) } } }
    return engine.invoker.onSlateReplaced(pkg)
  })
  drewChange(slate, pkg, false)
}
/** Tells this page's person that something they took back stays, for somebody else has changed it since. */
export const undoLeft = (slate, text = THEIRS_SENTENCE) => window.dispatchEvent(new CustomEvent(UNDO_LEFT, { detail: { slate, text } }))
const clockOf = (slate) => (slate.collab ?? slate.v2?.collab)?.clock ?? Date.now()
// One line to every page in the room, kept there for those that come later. A page without a room (its line never came) has nobody to tell.
const lineToRoom = (slate, key, data) => {
  const live = slate.collab ?? (slate.v2 ?? slate).collab
  if (live?.collabMap) live.writeToRoom?.({ type: STANDS, data: { values: [], ...data } }, `${key[0]}:${live.clientID}:${key[1]}`)
}
/** Tells the room what stands in place of an undo ([{ id, path, value, over }], `over` what it had gone back to): a page draws it only where it still shows that. */
function sayStands(slate, values) {
  for (const id of new Set(values.map((one) => one.id))) lineToRoom(slate, ['undone-stays', id], { values: values.filter((one) => one.id === id) })
}
/** This page has offered its person words of theirs that a teammate's went over ([[note id, them, shortened]]): nobody else need be asked. */
export function sayOffered(slate, all) {
  for (const [id, said] of all) lineToRoom(slate, ['offered', id], { offered: [said] })
}
/** This page's save went over these words, which its person had not read ([[note id, them, shortened]]): the page of whoever wrote them offers them. */
export function sayUnder(slate, all) {
  for (const [id, said] of all) lineToRoom(slate, ['under', id], { under: [[id, said]] })
}
/** The last words this page's person gave a note, `within` so many ms; `gaveWords`: they gave it these again. */
export const lastWords = (slate, id, within) => wordsOf(slate.v2 ?? slate).wrote(id, within)
export const gaveWords = (slate, id, text) => wordsOf(slate.v2 ?? slate).gave(id, text)
/**
 * What this page's person took back was not taken by the server, for somebody else had changed it (`values`: own-words.mjs undoStood): what
 * stands there is drawn here, and the room is told, where a page may show the undone value still (stays).
 */
export async function undoStays(slate, values) {
  await (slate.v2 ?? slate).whenBuilt?.()
  if (takenDown(slate)) return
  sayStands(slate, values)
  await standsHere(slate, values)
}
/** What stands is drawn on this page alone, where it still shows the other (`over`). */
export async function standsHere(slate, values) {
  await (slate.v2 ?? slate).whenBuilt?.()
  if (takenDown(slate)) return
  const goes = stillUndone(exportForSave(slate), values)
  if (goes.length) await lay(slate, goes, clockOf(slate))
}
/** A teammate's page says so: it is drawn only where this page still shows what they had gone back to. */
async function stays(slate, { data, timestamp }) {
  if (data.offered) { slate.heardOffered?.(data.offered); return }
  if (data.under) { slate.heardUnder?.(data.under); return }
  await (slate.v2 ?? slate).whenBuilt?.()
  const goes = takenDown(slate) ? [] : stillUndone(exportForSave(slate), data.values)
  if (goes.length) await lay(slate, goes, timestamp)
}
const same = (one, other) => JSON.stringify(one ?? null) === JSON.stringify(other ?? null)
/** What a slate has of these things ([{ id, path }]), each as text. */
function valuesOf(slate, things) {
  const [notes, options] = [new Map(slate.nodes.map((note) => [note.options.id, note])), propertiesOf(slate.options)]
  return things.map(({ id, path }) => (id === null ? options : propertiesOf(notes.get(id) ?? {}))[path] ?? 'null')
}
/** Of what a step says it changed (`did`), what stands on that slate as the step left it. Null: nothing. */
function stillSo(did, then, now) {
  const [was, is] = [then, now].map(({ nodes }) => new Map(nodes.map((note) => [note.options.id, note])))
  const lineOf = (note, key) => note.relationships?.associations?.find((line) => String(line.id || `${line.parentId}->${line.childId}`) === key)
  const changed = (did.changed ?? []).filter(({ id }) => was.has(id) && is.has(id)).map(({ id, keys = [], lines = [] }) => ({
    id, keys: keys.filter((key) => same(was.get(id).options[key], is.get(id).options[key])), lines: lines.filter((key) => same(lineOf(was.get(id), key), lineOf(is.get(id), key))),
  })).filter(({ keys, lines }) => keys.length || lines.length)
  const [added, removed] = [(did.added ?? []).filter((id) => is.has(id)), (did.removed ?? []).filter((id) => !is.has(id))]
  const options = (did.options ?? []).filter((key) => same(then.options[key], now.options[key]))
  return changed.length || added.length || removed.length || options.length || did.order ? { ...did, changed, added, removed, options } : null
}
/** How many things a step changed. */
const thingsOf = (did) => [...(did?.changed ?? []).flatMap(({ keys = [], lines = [] }) => [...keys, ...lines]), ...did?.added ?? [], ...did?.removed ?? [], ...(did?.options ?? []).filter((key) => key !== 'collabBaseline')].length
// (what somebody gives a note: how its words are broken into lines and how large that makes it is worked out from these)
const GIVEN = ['text', 'xPos', 'yPos', 'shape', 'backgroundColor', 'foregroundColor', 'fontColor']
/** Whether less of a step stands on the slate (`did`: stillSo) than it did (`all`): a note that came back has something else on it, too. */
function lastedLess(all, did, then, now) {
  const [was, is] = [then, now].map(({ nodes }) => new Map(nodes.map((note) => [note.options.id, note.options])))
  return thingsOf(did) < thingsOf(all) || (did?.added ?? []).some((id) => was.has(id) && GIVEN.some((key) => !same(was.get(id)[key], is.get(id)[key])))
}
/** ... and of it what a version left alone that its page did not have when it was made (`mark`: versionsOn). */
const besides = (did, mark) => ({
  ...did, changed: (did.changed ?? []).filter(({ id }) => !mark.note(id)), added: (did.added ?? []).filter((id) => !mark.note(id)),
  removed: (did.removed ?? []).filter((id) => !mark.note(id)), options: (did.options ?? []).filter((key) => !mark.setting(key)),
})
// The notes an Undo or Redo of this page's person took away, each as this page knew it (undone-notes.mjs), by engine.
const undone = new WeakMap()
// ... and those a teammate's undo took away here, as their page knew each. This page's save may be the first to say that they are gone: it
// says so as that undo did, for somebody may have written in one since (undoneWhere).
const undoneByOthers = new WeakMap()
const passedOn = (engine) => { if (!undoneByOthers.has(engine)) undoneByOthers.set(engine, new Map()); return undoneByOthers.get(engine) }
const asAdded = (note) => [
  { type: 'onNodeAdded', data: { id: note.options.id, nodeOptions: note.options } },
  ...(note.relationships?.associations ?? []).map((line) => ({ type: 'addRelationship', data: { ...line } })),
]
const KEPT = 'kept:'
/**
 * The room is told of a note an undo took out of it that somebody had changed: a page that has it still draws nothing. It is said as
 * of that undo (`at`), not of now: what anybody said of the note since goes on top of it.
 */
function saysAgain(slate, note, at) {
  const live = slate.collab ?? (slate.v2 ?? slate).collab
  if (!live?.collabMap) return
  const { id } = note.options
  const as = { clientID: live.clientID, timestamp: Math.max(at ?? Date.now(), (live.restored?.seen ?? 0) + 1), ...(live.synced === false && { away: 1 }) }
  asAdded(note).forEach((pkg, i) => live.collabMap.set(`${KEPT}${id}:${i}:${live.clientID}`, { ...pkg, data: { ...pkg.data, ...(!i && { kept: true }) }, ...as }))
}
/**
 * A note told so (as of `at`) has come onto this page, which had not got it: what the room says of it besides was passed over
 * here, and is laid on it now, in its order. All of it: the page that told it may have had some on its way still.
 */
function layAbout(slate, id, at = 0) {
  const live = slate.collab ?? (slate.v2 ?? slate).collab
  const keys = []
  live?.collabMap?.forEach((pkg, key) => { if (pkg && pkg.type !== 'onSlateReplaced' && !String(key).startsWith(KEPT) && (pkg.type !== 'onNodeDeleted' || pkg.timestamp > at) && isAbout(pkg.data, id)) keys.push(key) })
  if (keys.length) live.applyRemoteChanges?.(keys)
}
/**
 * Notes this page's Undo took away and the server kept, for a teammate had changed them: they come back here as theirs, and for everyone.
 * `madeOf(id)`: when that Undo was. (A line is drawn once the notes at both its ends are: one that came later would be a step of this
 * person's own, and their next Undo would take it away.)
 */
async function bringBack(slate, notes, madeOf) {
  const engine = slate.v2 ?? slate
  const back = takenDown(slate) ? [] : notes.filter(({ options: { id } }) => !engine.nodes.one(id))
  if (!back.length) return
  const lay = (all) => all.forEach((pkg) => engine.invoker[pkg.type]?.(pkg))
  const all = back.map(asAdded)
  await engine.othersChange(async () => {
    lay(all.map(([note]) => note))
    await Promise.allSettled(back.map(({ options: { id } }) => engine.nodes.one(id)?.ready))
    lay(all.flatMap(([, ...lines]) => lines))
  })
  for (const note of back) tellBack(slate, note, madeOf(note.options.id))
}
function tellBack(slate, note, made) {
  const { id } = note.options
  const live = slate.collab ?? (slate.v2 ?? slate).collab
  // (just after the deletion, as the room has it: for a page that opens later)
  let at = made
  live?.collabMap?.forEach((pkg) => { if (pkg?.type === 'onNodeDeleted' && isAbout(pkg.data, id) && pkg.timestamp >= (at ?? 0)) at = pkg.timestamp + 1 })
  saysAgain(slate, note, at)
  layAbout(slate, id, at)
}
export function setAsideWhenOvertaken(slate) {
  const engine = slate.v2 ?? slate
  const { invoker } = engine
  const draws = invoker.onSlateReplaced
  const takes = ({ data }) => { takeBack(slate, data).catch((error) => console.warn('What a version replaced was not taken back.', error?.message ?? error)) } // eslint-disable-line no-console
  invoker[TAKEN_BACK] = takes
  invoker[STANDS] = (pkg) => stays(slate, pkg).catch((error) => console.warn('What stands in place of an undo was not drawn.', error?.message ?? error)) // eslint-disable-line no-console
  // A person's own step (an undo, a style) sends the whole slate, and may cross what others did on its way. So it says when
  // each thing on it was last changed, as a telling does (tellRoom): whoever has something newer keeps it, and tells the
  // room again.
  const says = engine.broadcast
  if (says) engine.broadcast = function broadcast(type, given, ...rest) {
    let data = given
    // (what an undo takes away goes with how it was here, for whoever has changed it meanwhile. `live`: private in slateboxjs
    // src/core/UndoRedo.ts, the slate as it was before the step comes first)
    if (type === 'onSlateReplaced' && data?.did && !data.saw && ['undo', 'redo'].includes(data.action)) {
      const known = undone.get(engine) ?? new Map()
      undone.set(engine, known)
      const saw = sawOf(data.did.removed ?? [], { before: engine.undoRedo?.live?.[0]?.nodes, base: slate.saveBase, sent: unheard(slate) })
      for (const id of data.did.added ?? []) known.delete(id)
      const { since, had } = knownNow(slate)
      for (const [id, one] of Object.entries(saw)) known.set(id, { saw: one, since, had })
      if (Object.keys(saw).length) data = { ...data, saw, sawAt: { since, had } }
      // (and so does what it changes)
      const undoneOf = data.undone ? null : slate.tookBack?.(stepsOf(data.did, engine.undoRedo?.live?.[0], JSON.parse(data.snapshot)).filter(([id, path]) => !['*', path].some((one) => during.get(engine)?.has(`${id} ${one}`))), since, (slate.collab ?? engine.collab)?.synced === false, had)
      if (undoneOf?.length) data = { ...data, undone: undoneOf }
      if (!(engine.undoRedo?.pendingRestores > 1)) during.delete(engine)
    }
    // (a version is being drawn here, and this was done without it: the version replaces what it changed, and what then still
    // stands of the step is told)
    if (type === 'onSlateReplaced' && data?.did && drawing.has(engine)) {
      Promise.race([drawing.get(engine).done, new Promise((done) => { setTimeout(done, DRAWN_MS) })]).then(async () => {
        await engine.whenBuilt?.()
        if (takenDown(slate)) return
        const now = JSON.parse(engine.exportJSON())
        const then = JSON.parse(data.snapshot)
        const did = stillSo(data.did, then, now)
        const here = new Set(now.nodes.map((note) => note.options.id))
        if (['undo', 'redo'].includes(data.action) && lastedLess(data.did, did, then, now)) undoLeft(slate, VERSION_SENTENCE)
        if (did) engine.broadcast(type, { ...data, did, snapshot: JSON.stringify(now), removed: (data.removed ?? []).filter((id) => !here.has(id)) }, ...rest)
      })
      return undefined
    }
    const at = type === 'onSlateReplaced' && data?.did && baseStandsOn(slate.saveBase) > 0 && drawnOn(slate)?.stamps()
    const said = says.call(this, type, at ? { ...data, at, ...((slate.collab ?? engine.collab)?.synced === false && { step: data.did }) } : data, ...rest)
    // (`clock`: private in slateboxjs src/core/Collab.ts, the time of what was just said)
    if (data?.saw) for (const id of Object.keys(data.saw)) { const one = undone.get(engine)?.get(id); if (one) one.at = (slate.collab ?? engine.collab)?.clock }
    return said
  }
  const room = slate.collab ?? engine.collab
  const lays = room?.drawStep
  if (lays) room.drawStep = function drawStep(pkg) { if (pkg?.data?.did) cameWith.set(pkg.data.did, pkg); return lays.call(this, pkg) }
  // Somebody's undo takes notes away here: one that has been changed since its page saw it stays, and whoever changed it tells the room.
  // What it changes stays as well where somebody else has changed it since.
  const leaves = (given) => {
    const made = given?.data?.saw || given?.data?.undone ? given : given?.data?.did && madeAs(slate, given.data.did)
    const saw = made?.data?.saw
    if (!saw && !Array.isArray(made?.data?.undone)) return given
    let pkg = given
    if (Array.isArray(made.data.undone)) {
      const last = stampsOf(drawnOn(slate)?.stamps() ?? {})
      // (where a version's value stands, what someone had there was taken back: nobody has changed it since)
      const by = (id, path, is) => { const stamp = id === null ? last.setting(path) : last.note(id, path); return stamp && !takenBack(stamp) && !unsaid(engine, id, path, is) ? stamp[1] : undefined }
      const [whole, page] = [JSON.parse(pkg.data.snapshot), (slate.collab ?? engine.collab)?.clientID]
      const { slate: next, kept } = besidesNewer(whole, exportForSave(slate), made.data.undone, by, made.clientID)
      if (kept.length) {
        // (the page of that undo may never draw what stays here: it was changed before the undo, on a page whose line was away. So whoever
        // changed it says that it stands, or their next words there go over it unseen)
        const own = kept.filter((one) => by(one.id, one.path, one.value) === page)
        if (own.length) {
          const over = valuesOf(whole, own)
          setTimeout(async () => {
            await engine.whenBuilt?.()
            if (takenDown(slate)) return
            const is = valuesOf(exportForSave(slate), own)
            const stand = own.map((one, i) => ({ ...one, over: over[i] })).filter((one, i) => is[i] === one.value)
            sayStands(slate, stand)
            slate.stoodLate?.(stand)
          }, 0)
        }
        const did = pkg.data.did && didLess(pkg.data.did, kept)
        if (did) { drewAs.set(pkg.data.did, did); cameWith.set(did, made) }
        const data = { ...pkg.data, snapshot: JSON.stringify(next) }
        if (pkg.timestamp !== undefined) pkg = { ...pkg, data }; else pkg.data = data
      }
      if (!saw) return pkg
    }
    const whole = JSON.parse(pkg.data.snapshot)
    const there = new Set(whole.nodes.map((note) => note.options.id))
    const [has, page] = [stampsOf(drawnOn(slate)?.stamps() ?? {}), (slate.collab ?? engine.collab)?.clientID]
    const by = (id, path) => has.note(id, path)?.[1]
    const kept = exportForSave(slate).nodes.filter(({ options: { id } }) => !there.has(id) && Object.hasOwn(saw, id))
      .filter((note) => changedFrom(note, saw[note.options.id], (path) => ![undefined, made.clientID].includes(by(note.options.id, path))))
    const ids = new Set(kept.map((note) => note.options.id))
    for (const [id, one] of Object.entries(saw)) if (!there.has(id) && !ids.has(id) && made.data.sawAt) passedOn(engine).set(id, { saw: one, ...made.data.sawAt, at: made.timestamp })
    if (!kept.length) return pkg
    kept.forEach((note, i) => { kept[i] = withoutLinesTo(note, (id) => !there.has(id) && !ids.has(id)) })
    const own = kept.filter((note) => Object.keys(saw[note.options.id]).some((path) => by(note.options.id, path) === page && changedFrom(note, { [path]: saw[note.options.id][path] })))
    if (own.length) setTimeout(async () => { await engine.whenBuilt?.(); if (!takenDown(slate)) exportForSave(slate).nodes.filter((note) => own.some((one) => one.options.id === note.options.id)).forEach((note) => { saysAgain(slate, note, made.timestamp); slate.gaveBack?.(note.options.id) }) }, 0)
    const did = pkg.data.did && { ...pkg.data.did, removed: (pkg.data.did.removed ?? []).filter((id) => !ids.has(id)) }
    if (did) cameWith.set(did, made)
    const data = { ...pkg.data, ...(did && { did }), snapshot: JSON.stringify({ ...whole, nodes: [...whole.nodes, ...kept] }), ...(pkg.data.removed && { removed: pkg.data.removed.filter((id) => !ids.has(id)) }) }
    // (one with its time is the room's own, and stays as it was said. Another was made for this drawing, and the page's listeners are told of it next)
    if (pkg.timestamp !== undefined) return { ...pkg, data }
    pkg.data = data // eslint-disable-line no-param-reassign
    return pkg
  }
  // (it was back, and somebody deletes it: that goes as any deletion does)
  const deletes = invoker.onNodeDeleted
  if (deletes) invoker.onNodeDeleted = (pkg) => { notesNamed(pkg?.data).forEach((id) => { if (engine.nodes.one(id)) passedOn(engine).delete(id) }); return deletes.call(invoker, pkg) }
  const adds = invoker.onNodeAdded
  if (adds) invoker.onNodeAdded = (pkg) => {
    const known = undone.get(engine)
    const lacked = [pkg?.data?.nodeOptions].flat().filter((one) => one && !engine.nodes.one(one.id))
    const back = known && lacked.filter((one) => known.has(one.id))
    const drawnNow = adds.call(invoker, pkg)
    if (pkg?.data?.kept) lacked.forEach(({ id }) => layAbout(slate, id, pkg.timestamp))
    if (back?.length) { back.forEach(({ id }) => known.delete(id)); undoLeft(slate) }
    lacked.forEach(({ id }) => passedOn(engine).delete(id))
    return drawnNow
  }
  invoker.onSlateReplaced = (given) => {
    const pkg = leaves(given)
    // (the room has moved the page's own mark by now, so it is its save base that says where it stood)
    const from = baseStandsOn(slate.saveBase)
    // (one that is being drawn here is this page's already, though its base does not have it yet)
    const being = drawing.get(engine)
    const on = Math.max(from, being?.number ?? 0)
    // (a later version, come with a teammate's slate while the one before is still being drawn: that is finished first, so
    // that what its person had on it is known. The engine waits for it, and lays what the room said since on top)
    if (slate.saveBase && being && pkg?.data?.restored?.all > on) {
      waiting.add(pkg)
      if (overtaken.has(engine)) overtaken.get(engine).held = true
      return being.done.then(async () => {
        waiting.delete(pkg)
        if (takenDown(slate)) return
        await engine.othersChange(() => invoker.onSlateReplaced(pkg))
        drewChange(slate, pkg, false)
      })
    }
    if (slate.saveBase && !overtaken.has(engine) && pkg?.data?.restored?.all > on) {
      const before = exportForSave(slate)
      const { collabBaseline } = slate.saveBase.options
      before.options.collabBaseline = collabBaseline === undefined ? undefined : JSON.parse(collabBaseline)
      const aside = { from, before, ...ownOn(slate, before) }
      overtaken.set(engine, aside)
      whileDrawn(slate, before, pkg.data.restored.all, aside.later)
      // (what this page knows to be newer than the version, and that slate does not have, stays on it. Where that page still
      // goes by a change from before the version, the version changed nothing, so whatever is newer than that change stays. And
      // what this page's person did may never have reached that page: it stays until this page has read what the version changed)
      const [said, by] = [toldBy(pkg), aside.by() ?? {}]
      const has = stampsOf(said)
      const mine = stampsOf(by)
      const mark = (there, here) => (there || here?.[1] === aside.page ? null : pkg.data.restored)
      const stands = { note: (id, path) => mark(has.note(id, path), mine.note(id, path)), setting: (key) => mark(has.setting(key), mine.setting(key)) }
      const stays = said && newerOnto(JSON.parse(pkg.data.snapshot), before, changedSince(by, stands), said).slate
      return draws.call(invoker, stays ? { ...pkg, data: { ...pkg.data, snapshot: JSON.stringify(stays) } } : pkg)
    }
    const theirs = pkg?.data?.restored?.all
    // (nobody else tells the room again of what this page's person did, once a slate has taken it out)
    const again = (more, drawnNow) => {
      if (more === 'own') Promise.resolve(drawnNow).then(() => tellRoom(slate))
      else if (more) {
        const heard = told.get(engine)
        setTimeout(() => { if (told.get(engine) === heard) tellRoom(slate) }, THEIRS_MS)
      }
    }
    // (the engine has laid a step from before the version on this slate itself: ownSteps.ts drawStep)
    if (pkg?.data?.did && pkg.timestamp === undefined) {
      // (made on a page that did not have the version: what that changed stands. That page takes it back too, as it hears of it)
      const made = madeAs(slate, pkg.data.did)
      const restored = made?.data?.restored
      const by = lastBy.get(engine)
      const now = exportForSave(slate)
      const whole = JSON.parse(pkg.data.snapshot)
      const had = new Map(now.nodes.map((note) => [note.options.id, note]))
      // (a note that only changed in it, and that somebody deleted since the version, was not deleted yet where it was made: it
      // stays deleted. The engine brings it back for the one that a version lacks)
      const { notes: stamped } = drawnOn(slate)?.stamps() ?? {}
      const deleted = (id) => { const at = !had.has(id) && !pkg.data.did.added?.includes(id) && stamped?.[id]?.[EVERYTHING]; return Boolean(at) && !takenBack(at) && at[0] >= on }
      const late = by && !by.all && on > (restored?.all ?? Infinity)
      if (!late && !whole.nodes.some(({ options: { id } }) => deleted(id))) return draws.call(invoker, pkg)
      const changed = late ? versionsOn(engine, restored.all, 0) : { note: () => null, setting: () => null }
      const mark = { ...changed, note: (id) => deleted(id) || changed.note(id) }
      const did = besides(pkg.data.did, mark)
      if (made) cameWith.set(did, made)
      const nodes = whole.nodes.filter(({ options: { id } }) => had.has(id) || !mark.note(id)).map((note) => (mark.note(note.options.id) ? had.get(note.options.id) : note))
      const back = now.nodes.filter(({ options: { id } }) => mark.note(id) && !nodes.some((note) => note.options.id === id))
      const options = { ...whole.options }
      for (const key of (pkg.data.did.options ?? []).filter(mark.setting)) { if (Object.hasOwn(now.options, key)) options[key] = now.options[key]; else delete options[key] }
      // (the page's listeners are told of this very message next)
      pkg.data = { ...pkg.data, did, snapshot: JSON.stringify({ ...whole, options, nodes: [...nodes, ...back] }) } // eslint-disable-line no-param-reassign
      return draws.call(invoker, pkg)
    }
    const now = toldBy(pkg)
    if (!slate.saveBase || !(on > 0) || !now || theirs > on) return draws.call(invoker, pkg)
    // (theirs may be the version before: of what this page's changed, only what was done since is anything to it)
    const at = theirs === on ? now : changedSince(now, versionsOn(engine, theirs ?? 0, being ? on : 0))
    told.set(engine, (told.get(engine) ?? 0) + 1)
    const [mine, page] = [drawnOn(slate)?.stamps(), (slate.collab ?? engine.collab)?.clientID]
    const { slate: next, more } = newerOnto(exportForSave(slate), JSON.parse(pkg.data.snapshot), at, mine, page)
    // (once for each change: two pages would go on answering each other)
    const crossed = crossedBy(now, mine, page, Math.max(pkg.timestamp - CROSSES_MS, crossedAt.get(engine) ?? 0))
    if (crossed) crossedAt.set(engine, crossed)
    const drawnNow = next && draws.call(invoker, { ...pkg, data: { ...pkg.data, snapshot: JSON.stringify(next) } })
    // (that slate took what this page's person did last out of the room, unseen: the room is told again. What is a teammate's
    // they tell themselves, unless they are gone, or show something older of it. One made before this version took what was
    // said since out of the room as well, and nobody else may be there to say it)
    again(crossed ? 'own' : more ?? (theirs >= on ? null : 'others'), drawnNow)
    return drawnNow ?? undefined
  }
  // (said before this page listened: what the room had as it joined. Last: what is drawn of it goes by when each thing was last changed, as set up above)
  const inRoom = [...(slate.collab ?? engine.collab)?.collabMap?.values?.() ?? []]
  inRoom.forEach((pkg) => { if (pkg?.type === TAKEN_BACK) takes(pkg) })
  return () => { invoker.onSlateReplaced = draws; if (adds) invoker.onNodeAdded = adds; delete invoker[TAKEN_BACK]; if (says) engine.broadcast = says; if (lays) room.drawStep = lays }
}

// The notes a restored version was last drawn on, by slate (drawRestored.mjs), and what reads the slate again when a save
// says the page is behind one (SlateOperationListener.jsx).
const restoredOn = new WeakMap()
// Which version changed what last, by engine: { all: of what has no name here, notes, settings }, each { all, seen }.
const lastBy = new WeakMap()
/** For changedSince: the version drawn here that changed it, if it is later than `theirs`. While one is `drawn` (its number) nobody knows yet what it changed. */
function versionsOn(engine, theirs, drawn) {
  const { all = null, notes, settings } = lastBy.get(engine) ?? {}
  const later = (one) => (drawn ? { all: drawn } : one?.all > theirs ? one : null)
  return { note: (id) => later(notes?.get(id) ?? all), setting: (key) => later(settings?.get(key) ?? all) }
}
/**
 * How far a save's slate goes in the room's stamps (the engine's Collab.roomTime). That leaves out what this page could not send yet, for
 * the room does not have it. The save does: a version put back after it is later than those steps too, whenever the room gets them.
 */
export const roomTimeOf = (slate) => {
  const room = (slate?.v2 ?? slate)?.collab ?? slate?.collab
  let last = room?.roomTime?.()
  if (last !== undefined && room.synced === false) room.collabMap.forEach(({ away, clientID, timestamp }) => { if (away && clientID === room.clientID && timestamp > last) last = timestamp })
  return last
}
/**
 * `notes`, `settings`: what the version drawn just now changed (settings null: all there is). What anyone did to those before it
 * (up to `at`, ownOn) is over. `mark`: the version's; `last`: of several drawn as one, which changed what last (restoredTogether);
 * `begun`: where the page stood as the drawing began (ownOn now); `stays`: what is as it was before (heard-changes.mjs restored).
 */
export const drewRestored = (slate, notes, settings = null, at = drawnOn(slate)?.now(), mark = (slate.v2 ?? slate).options?.collabBaseline, last = null, begun = at, stays = undefined) => {
  restoredOn.set(slate, notes)
  slate.drewVersion?.()
  const engine = slate.v2 ?? slate
  const by = (settings && lastBy.get(engine)) || { all: settings ? null : mark, notes: new Map(), settings: new Map() }
  lastBy.set(engine, by)
  for (const id of notes) by.notes.set(id, last?.notes[id] ?? mark)
  for (const key of settings ?? []) by.settings.set(key, last?.settings[key] ?? mark)
  const of = (id, key) => (id === null ? by.settings.get(key) : by.notes.get(id)) ?? mark
  const whole = sentWhole.get(engine)
  sentWhole.delete(engine)
  // (what agents' edits and this page's saves from before it left here, for the edits to come, is over: keepNewer.mjs)
  const over = new Set(notes)
  const all = (id) => !settings || over.has(id)
  slate.folds?.fill(() => {})
  slate.savedHere = slate.savedHere?.filter(({ id }) => !all(id))
  slate.heardHere?.forEach((value, key) => { if (all(key.slice(0, key.lastIndexOf(' ')))) slate.heardHere.delete(key) })
  slate.editsOver?.(all, settings)
  // (a page nobody changed anything on yet starts to remember here: an old whole slate may bring the version's words again)
  const had = drawnOn(slate)
  if (!had) drewChange(slate, [], false)
  const follows = drawnOn(slate)
  if (follows) for (const note of exportForSave(slate).nodes) if (all(note.options.id)) for (const [path, value] of Object.entries(propertiesOf(note))) follows.had(note.options.id, path, value)
  const said = had?.restored(at, settings ? notes : null, settings, (slate.collab ?? engine.collab)?.clientID, of, begun, stays)
  return Boolean(said || (whole && (whole.away || !Number.isFinite(mark?.seen) || saidSince([whole.timestamp], mark))))
}
const reads = new WeakMap()
export const whenBehind = (slate, read) => { reads.set(slate, read); return () => { if (reads.get(slate) === read) reads.delete(slate) } }
/** The page is to read the version with that number, if it does not come by itself. */
export const readVersion = (slate, all) => reads.get(slate)?.(all)

// One save may reach the server more than once: the connection sends it again after a drop, the page sends one more as it
// closes (leave-save.mjs), and changes kept on this device are sent when the slate opens next (offlineCanvas.js). All of
// them go by one name while the page holds the same slate against the same save base, so the server takes the save once
// and never puts it over what others saved since (server/slate-save-core.mjs). `covers` names the page's saves before it
// that no answer came for: this one holds their changes, and they are not taken after it.
const COVERS = 20
const unanswered = new WeakMap()
const openSaves = (slate) => {
  if (!unanswered.has(slate)) unanswered.set(slate, new Set())
  return unanswered.get(slate)
}
const named = new WeakMap()
/** The name of a save of `json` (the slate's export) made now, and those it covers: { saveId, covers? }. It counts as sent. */
export function nameSave(slate, exported) {
  // (where the workshop sits is in the save too, exportForSave)
  const json = slate.workshopOrigin ? `${exported}${JSON.stringify(slate.workshopOrigin)}` : exported
  let name = named.get(slate)
  if (!name || name.base !== slate.saveBase || name.json !== json) {
    name = { base: slate.saveBase, json, saveId: newSaveName() }
    named.set(slate, name)
  }
  const open = openSaves(slate)
  const covers = [...open].filter(saveId => saveId !== name.saveId).slice(-COVERS)
  open.add(name.saveId)
  return { saveId: name.saveId, ...(covers.length && { covers }) }
}
/** Changes this page drew that were kept under these names: its saves hold them. */
export const drewSaves = (slate, saveIds) => saveIds.forEach(saveId => openSaves(slate).add(saveId))
// ...and what they said, by name, for the save after them (overSent).
const saidBy = new WeakMap()
const says = (slate, { saveId, patch }) => { if (patch) slate.saysNow?.(patch); if (saveId && patch) saidBy.set(slate, new Map([...saidBy.get(slate) ?? [], [saveId, patch]].slice(-COVERS))) }
const unheard = slate => [...saidBy.get(slate) ?? []].filter(([saveId]) => openSaves(slate).has(saveId)).map(([, patch]) => patch)
const answered = (slate, { saveId, covers = [] }) => [saveId, ...covers].forEach((name) => { openSaves(slate).delete(name); saidBy.get(slate)?.delete(name) })

// What this page changed since its save base (null: this page can't say what an undo brought back). Without the notes of a trade the
// server may still refuse (`trading`).
function pagePatch(slate, exportedSlate, trading = new Set()) {
  const cameBack = followOf(slate)?.back() ?? null
  // (with what others changed on the page since. Away from the server or the slate's room, or with changes from then still
  // waiting, it may show a teammate's older words: a save then says only what its own person changed, offlineCanvas.js followDrawing)
  // (and what this page's saves on their way say, where it has gone back on that since)
  const before = slate.ownBase?.(exportedSlate) ?? slate.saveBase
  const sent = unheard(slate)
  const base = overSent(before, exportedSlate, sent)
  const all = base ? savePatch(base, exportedSlate, cameBack?.said ? cameBack.ids.keys() : null) : null
  const own = linesOneByOne(withoutNotes(withoutLost(all, base, followOf(slate)?.lost(all?.removed ?? []) ?? []), base, trading), base)
  if (!own) return own
  // (what its person deleted before the server had it is said once more: offlineCanvas.js deletedEarly)
  own.removed.push(...(slate.goneAgain?.(exportedSlate) ?? []).filter((id) => !own.removed.includes(id)))
  // (what others changed goes along only over what they changed it from: own-words.mjs onlyWhere)
  // (or from what this page's own saves on their way put there: overOwn)
  const theirs = overOwn(slate.theirsIn?.(own) || [], sent)
  // (and this person's own undo only over what they had put there: ownWhere)
  // (and what their undo took back only where nobody else has saved the same since: own-words.mjs withUndone)
  const asks = slate.withUndone?.(own, theirs) ?? { ...own, where: theirs }
  const mine = [...asks.where ?? [], ...ownWhere(asks, before, sent, asks.where)]
  // (and a note their undo takes away only as they saw it: undone-notes.mjs. One a teammate's took, as they did; one that is back is no longer)
  const others = passedOn(slate.v2 ?? slate)
  exportedSlate.nodes.forEach(({ options: { id } }) => others.delete(id))
  const where = [...mine, ...undoneWhere(own, new Map([...others, ...undone.get(slate.v2 ?? slate) ?? []]), mine)]
  return where.length ? { ...asks, where } : own
}
/** What this page's own person changed and the server does not have, as a patch, or null. */
export function unsavedOf(slate, exportedSlate) {
  const patch = pagePatch(slate, exportedSlate)
  const heard = patch && drawnOn(slate)?.heard(patch)
  return heard ? ownPatch(patch, heard) : patch
}

/**
 * Whose what the page holds is, as an earlier version is about to replace it: `unsaved` and `own` (restored-notes.mjs
 * replacedOf), and `later(anyone)`, what its person (anyone) has changed since this was asked (heard-changes.mjs since).
 */
export const ownOn = (slate, exportedSlate) => {
  const follows = drawnOn(slate)
  const at = follows?.now() ?? 0
  return { unsaved: unsavedOf(slate, exportedSlate), own: follows?.theirOwn() ?? null, at, later: (anyone) => drawnOn(slate)?.since(at, anyone) ?? null, by: () => drawnOn(slate)?.stamps() ?? null, now: () => drawnOn(slate)?.now() ?? 0, page: (slate.collab ?? slate.v2?.collab)?.clientID }
}

// What a page says it holds while a version is being drawn on it (whileDrawn), or null.
function asDrawn(engine) {
  const before = drawing.get(engine)?.before
  if (!before) return null
  const now = engine.whenBuilt?.() ? before : JSON.parse(engine.exportJSON())
  return JSON.stringify({ ...now, options: { ...now.options, collabBaseline: before.options.collabBaseline } })
}

const roomOf = (slate) => (slate.v2 ?? slate).collab ?? slate.collab
// The names this page has had in its room: another one each time it joins anew.
const namesOn = new WeakMap()
const isHere = (slate, clientID) => {
  const engine = slate.v2 ?? slate
  if (!namesOn.has(engine)) namesOn.set(engine, new Set())
  return namesOn.get(engine).add(roomOf(slate)?.getClientID?.()).has(clientID)
}
// The words of the last whole slate somebody brought into the room, by an undo: { at, words: Map }, read once for all notes of a save.
function broughtBy(live) {
  const { pkg } = live.newestReplacement?.() ?? {}
  try { return pkg && { at: [pkg.timestamp, pkg.clientID], words: new Map(JSON.parse(pkg.data?.snapshot ?? '{}').nodes?.map(({ options }) => [options.id, options.text])) } } catch { return null /* (said with nothing) */ }
}
// The live room's last writing of a note's words, as this page has the room, where the page shows it: { at: [time, writer] }.
function writingOf(slate, id, words, brought) {
  const live = roomOf(slate)
  if (!live?.collabMap?.get) return null
  const one = live.collabMap.get(`node-text:${id}`)
  // (words written here that the room does not have yet are not the ones it names, though they may read the same)
  const theirs = one && !isHere(slate, one.clientID)
  let at = one?.data?.text === words && !(theirs && wordsOf(slate.v2 ?? slate).ownLast(id)) ? [one.timestamp, one.clientID] : null
  // (an undo sends the whole slate, and the room keeps no writing from before it)
  const whole = one ? null : brought()
  if (whole?.words.get(id) === words) at = whole.at
  // (a teammate's words, saved from here: what this page heard is not what their writer had read)
  return isStamp(at) ? { at, ...(!isHere(slate, at[1]) && { second: true }) } : null
}
/** The live room's writing of these words in a note, [time, writer], or null. */
export const roomWriting = (slate, id, words) => writingOf(slate, id, words, () => broughtBy(roomOf(slate)))?.at ?? null
// Words the server said it has instead of a page's (`stood`), that this page did not show: note -> those words, as text.
const unseen = new WeakMap()
const notShown = (slate, stood) => {
  const engine = slate.v2 ?? slate
  if (!unseen.has(engine)) unseen.set(engine, new Map())
  for (const { id, path, value } of stood) if (id !== null && path === 'options.text' && JSON.stringify(engine.nodes?.one?.(id)?.options.text ?? null) !== value) unseen.get(engine).set(id, value)
}
const isUnseen = (slate, id, was) => {
  const [engine, all] = [slate.v2 ?? slate, unseen.get(slate.v2 ?? slate)]
  if (all?.has(id) && JSON.stringify(engine.nodes?.one?.(id)?.options.text ?? null) === all.get(id)) all.delete(id)
  return was !== undefined && all?.get(id) === was
}
// Of each note whose words this save changes: when they were written, and what their writer had read by then (word-times.mjs). The
// server leaves out words that arrive after a teammate's who had read them and wrote over them (server/common/late-words.mjs).
function wordsAtOf(slate, patch, stays = []) {
  if (!patch) return null
  let whole
  const brought = () => { if (whole === undefined) whole = (Object.hasOwn(patch.options, 'collabBaseline') && broughtBy(roomOf(slate))) || null; return whole }
  const said = patch.changed.flatMap(({ id, paths, note }) => {
    if (!paths.includes('options.text')) return []
    const writing = writingOf(slate, id, note.options.text, brought)
    const was = slate.saveBase.notes.get(id)?.['options.text']
    if (!writing) return []
    const known = wordsOf(slate.v2 ?? slate), heard = known.heard(id)
    known.saved(id, writing.at)
    return [[id, { ...writing, ...(stays.includes(id) && { stays: true }), heard, over: printOf(was === undefined ? '' : JSON.parse(was)), ...(isUnseen(slate, id, was) && { unseen: true }) }]]
  })
  return said.length ? Object.fromEntries(said) : null
}

// The request a save sends for the slate as the page holds it now (synchronous: the page's leave save builds it too).
function saveRequest({
  userId,
  orgId,
  slate,
  guestCollaboratorId,
  guestSecret,
  routeKey,
  hasLocalEdit,
  keepProof,
  projectKey,
  trading = new Set(),
  stays,
  projectId,
}) {
  stillOpen(slate)
  const engine = slate.v2 ?? slate
  const json = asDrawn(engine) ?? savedJson(slate)
  const exportedSlate = exportForSave(slate, json)
  // The server builds the search fields when it saves (server/slate-search-fields.mjs).
  // Don't overwrite the exportedSlate userId created and those that modify it
  // the only time a userId is passed is when the slate is created
  if (userId) {
    exportedSlate.userId = userId
  }

  if (orgId) {
    exportedSlate.orgId = orgId
  } else if (Meteor.user()?.orgId) {
    exportedSlate.orgId = Meteor.user().orgId
  }

  // What this page changed since it last knew what the server held. A page that is behind (its relay
  // dropped) then changes only its own edits. The whole slate still goes too, for a server of the
  // previous release during a deploy.
  let own = pagePatch(slate, exportedSlate, trading)
  // (what the room only drew over an agent's edit is not this page's to save: keepNewer.mjs)
  if (own && slate.leavesOut?.(exportedSlate, own, drawnOn(slate)?.heard(own))) own = pagePatch(slate, exportedSlate, trading)
  const patch = (own && !patchChanges(own) && slate.passOn?.(exportedSlate)) || own
  const heard = patch && drawnOn(slate)?.heard(patch)
  // Until this page knows which of the values its live room drew are older than an agent's edit, the server leaves those out
  // (roomCheck.mjs): every save goes through here, the one of a page that closes too.
  const unchecked = patch && slate.uncheckedRoom?.(exportedSlate)
  const wordsAt = wordsAtOf(slate, patch, stays)
  const knew = patch && slate.knewWords?.(patch)
  // (what may be stored without an answer, for an agent's edit that comes later: keepNewer.mjs)
  if (patch?.changed.length) slate.sentHere = [...slate.sentHere ?? [], patch.changed].slice(-COVERS)
  const request = {
    slate: exportedSlate,
    ...(patch && { patch }),
    ...(unchecked && { unchecked }),
    ...(heard && { heard }),
    ...(wordsAt && { wordsAt }),
    fields: PAGE_FIELDS,
    asksRevision: true,
    // (what it knew of the words of others this save goes over: the server names those it did not know, and keeps them)
    ...(knew?.length && { knew }),
    ...(Number.isInteger(slate.readRevision) && { knows: slate.readRevision }),
    // This page draws a version put back on the server, and offers its person what the save then left out (drawRestored.mjs).
    knowsRestores: true,
    // How far the slate's room goes, as this page has it: a version put back later comes after that (older-page-saves.mjs).
    roomTime: roomTimeOf(slate),
    // (one that changes nothing, with no other on its way, has nothing to take twice)
    ...((!patch || patchChanges(patch) || openSaves(slate).size > 0) && nameSave(slate, trading.size ? `${json} without ${JSON.stringify([...trading])}` : json)),
    nativeConversationRevision: slate.nativeConversationRevision ?? 0,
    // The workshop revision this screen draws every note and card trade through (see native-slate-save).
    ...(typeof engine.tradesThrough === 'function' && { tradesThrough: engine.tradesThrough() }),
    // Whether the engine opens a slate it can't draw a note of with all its lines (engineMarks.js, keep-lines.mjs).
    ...(engineLoadGuard() !== undefined && { loadGuard: engineLoadGuard() }),
    guestCollaboratorId,
    ...(guestSecret && { guestSecret }),
    ...(routeKey && { routeKey }),
    ...(hasLocalEdit && { hasLocalEdit: true }),
    ...(keepProof && { keepProof }),
    // A drive link's key the canvas was opened with (?p=<key>): an editor by the project's link saves through it.
    ...(projectKey && { projectKey }),
    // "Add a slate" in a project: a new slate's first save files it there (createSlate.js; the
    // server places it only when it makes the slate, server/methods/native-slate-save.mjs)
    ...(projectId && { projectId }),
  }
  says(slate, request)
  return { exportedSlate, request }
}

// A guest's save goes by their admission. Refused, the page asks to be let in again (letInAgain.js) and sends the save
// once more; no longer let in, the refusal stands.
async function onceLetIn(error, request) {
  const { guestCollaboratorId, guestSecret, slate } = request
  if (error?.error !== 'save-denied' || !await letInAgain({ slateId: slate.options.id, guestCollaboratorId, guestSecret })) throw error
  return Meteor.callAsync(CONSTANTS.methods.slates.update, request)
}

// The key a slate's saves wait under in leave-save.mjs (one per slate the page holds).
export const leaveKeyOf = slate => `slate:${slate?.options?.id ?? ''}`

// Whether a patch changes anything (slate-save-patch.mjs savePatch).
const patchChanges = patch => Boolean(patch && (patch.changed.length || patch.added.length || patch.removed.length || patch.order || Object.keys(patch.options).length))

const LEAVE_BACK_MAX = 20000
/**
 * The save the page sends as it is hidden (leave-save.mjs): the same request as saveSlateLite, as a patch only (never a
 * first save: the server makes no slate from it) with the slate named by its id, so the body stays small. It is read
 * off the slate as it is now against what the server last answered (the save base), so a change the engine has drawn
 * but not yet reported (a drag that ended a moment ago) goes too. While a note and a card wait to have traded places
 * (whenHeldSettled) everything but that note goes, under a name of its own: the save after it holds the note too. Null when
 * nothing waits, when there is no save base, or when a host step waits that is no trade.
 */
export function leaveSaveOf(options) {
  const { slate } = options
  const engine = slate?.v2 ?? slate
  if (!slate?.saveBase || slate.lacksNotes || takenDown(slate)) return null
  const waits = Boolean(engine.hasHeldChanges?.())
  const trading = waits ? heldTrades(engine) : new Set()
  if (waits && !trading.size) return null
  const { exportedSlate, request } = saveRequest({ ...options, keepProof: null, trading })
  // Nobody reads this save's answer, so nothing may be left out of it without a word: over a version put back meanwhile it
  // stores what its person changed. (Where the version is on this screen already, it stays.)
  if (!drawing.has(engine)) delete request.knowsRestores
  if (!patchChanges(request.patch)) return null
  // (it has room for little, leave-save.mjs: without what came back it still says all the page changed)
  if (request.patch.back && JSON.stringify(request.patch.back).length > LEAVE_BACK_MAX) delete request.patch.back
  return {
    method: CONSTANTS.methods.slates.update,
    input: { ...request,
      slate: { options: { id: exportedSlate.options.id }, shareId: exportedSlate.shareId, nodes: [] },
      // Its notes aren't sent, so it says whether it holds one its engine can't draw: only then do deleted lines stay (keep-lines.mjs).
      ...(!hasLoadGuard(request.loadGuard) && { undrawn: undrawable(exportedSlate).length > 0 }) },
  }
}

/** A save left a drawing out: detail is the words for the person. */
export const DRAWING_LEFT = 'slatebox:drawing-left'
/** Two people wrote in a note without seeing each other's words: detail is the message that offers those that did not stay. */
export const WORDS_APART = 'slatebox:words-apart'
const APART = {
  theirs: ['Someone wrote in the same note at the same time as you, and their words are on it now.', 'Copy my words'],
  mine: ['Someone wrote in the same note at the same time as you. Your words are on it.', 'Copy their words'],
}
// (of several notes at once: how many, for the button copies the words of each)
const APART_ALL = {
  theirs: (n) => [`Someone wrote in the same ${n} notes at the same time as you, and their words are on them now.`, 'Copy my words'],
  mine: (n) => [`Someone wrote in the same ${n} notes at the same time as you. Your words are on them.`, 'Copy their words'],
  both: (n) => [`Someone wrote in the same ${n} notes at the same time as you. Not all of the words are on them.`, 'Copy the other words'],
}
let apartSaid = 0
const APART_MS = 1500 // (the room has shown every page the same words by then)
const ROOM_TRIES = 20 // (a page that was offline may save before it is in its room again)
/**
 * This save replaced words its person had not read (`apart`: [{ id, words, at, only? }]). The live room has one of the two on every page
 * by now. Where that is the other's, it is saved after all; and whichever did not stay is offered here, so nobody's words are lost.
 * Never the words that are on the note, and where somebody has written there since, only to whom nobody else will offer them.
 */
function settleApart(options, request, apart, tries = ROOM_TRIES) {
  const { slate } = options
  setTimeout(() => {
    const engine = slate.v2 ?? slate, live = roomOf(slate)
    if (engine.element && !engine.element.isConnected) return
    if (tries > 1 && (live?.synced === false || !live?.isCollabConnected?.())) { settleApart(options, request, apart, tries - 1); return }
    const again = []
    const offer = []
    for (const { id, words, at, only, told } of apart) {
      const sent = request.patch.changed.find((one) => one.id === id)?.note.options.text ?? ''
      const note = engine.nodes?.one?.(id)
      const shown = note?.options.text, { ownLast, heard } = wordsOf(engine), mine = !request.wordsAt?.[id]?.second // (only a writer's own page is told: no other knows what they had read)
      const theirsStay = Boolean(note) && !ownLast(id) && shown !== sent
      if (only === 'shown' && !(theirsStay && shown === words)) continue
      if (theirsStay) again.push(id)
      // (told: what this save went over is offered by its own answer, wentOver)
      if (only === 'save' || !mine || told) continue
      // (theirs: a third one's words are weighed as those come to be saved. Mine, and written on here since: were these read by then?)
      const lost = theirsStay ? (shown === words ? sent : '') : shown !== sent && isStamp(at) && hadRead({ at: [], heard: heard(id) }, at) ? '' : words
      if (String(lost ?? '').trim() && lost !== shown) offer.push({ id, lost, say: theirsStay ? 'theirs' : 'mine' })
    }
    // (saved as the page has it: a save of the usual kind)
    if (again.length) saveSlateLite({ ...options, keepProof: null, stays: again }).catch(() => {}) // eslint-disable-line no-use-before-define
    if (!offer.length) return
    // (whoever wrote them is told on their own page, where it is open)
    slate.saysUnder?.(offer.filter(({ say }) => say === 'mine').map(({ id, lost }) => ({ options: { id, text: lost } })))
    const say = offer.every((one) => one.say === offer[0].say) ? offer[0].say : 'both'
    const [text, label] = offer.length > 1 ? APART_ALL[say](offer.length) : APART[say]
    window.dispatchEvent(new CustomEvent(WORDS_APART, { detail: { visible: true, severity: 'warning', stay: true, holds: true, about: `apart ${++apartSaid}`, text, ids: offer.map((one) => one.id),
      action: { label, run: () => { navigator.clipboard?.writeText(offer.map((one) => one.lost).join('\n\n')) } } } }))
  }, APART_MS)
}

// The saves of a slate that no answer has come for, by when they were sent.
const onTheirWay = new WeakMap()
/** How long the oldest save of this slate has waited for its answer (ms), 0 with none on its way. */
export const unansweredFor = (slate) => { const sent = slate && onTheirWay.get(slate); return sent?.size ? Math.max(1, Date.now() - Math.min(...[...sent].map(one => one.at))) : 0 }
const onItsWay = (slate) => {
  const one = { at: Date.now() }
  if (!onTheirWay.has(slate)) onTheirWay.set(slate, new Set())
  onTheirWay.get(slate).add(one)
  return () => { onTheirWay.get(slate).delete(one) }
}

// What a version put back left out of a page's save, before the page has drawn that version: (the slate's address, { slate, saveBase, notTaken })
let leftOutBy = () => {}
export const whenLeftOut = (keep) => { leftOutBy = keep }

const send = async (options) => {
  const { slate, keepProof } = options
  // A note and a card trading places is shown at once but is real only once the server has
  // taken it (creativeSlates.play saves its board and drawing together). Until then the drawing
  // is not stored with it: closed first or refused, the stored slate never had a half trade.
  const engine = slate.v2 ?? slate
  await engine.whenHeldSettled?.()
  const isDrawn = drawing.get(engine)
  if (isDrawn && !isDrawn.late) isDrawn.late = await Promise.race([isDrawn.done, new Promise((resolve) => { setTimeout(resolve, DRAWN_MS, true) })])
  // (a version was put back here: what the room has sent since is drawn right behind it, and may take off what the version left standing)
  const live = slate.collab ?? engine.collab
  if (live?.applying && baseStandsOn(slate.saveBase) > 0) await Promise.race([roomDrawn(live, () => takenDown(slate)), new Promise((resolve) => { setTimeout(resolve, DRAWN_MS) })])
  const madeAt = Date.now()
  // (as saveRequest reads it: nothing comes in between)
  const cameBack = followOf(slate)?.back() ?? null
  const upTo = drawnOn(slate)?.now(true)
  const was = slate.saveBase
  const folds = slate.folds?.length ?? 0
  const { exportedSlate, request } = saveRequest(options)
  const stoodOn = baseStandsOn(was)
  const result = await Meteor.callAsync(CONSTANTS.methods.slates.update, request)
    .catch((error) => onceLetIn(error, request))
  // (what it replaced there, this page has had)
  request.patch?.changed.forEach(({ id, paths }) => paths.forEach((path) => drawnOn(slate)?.had(id, path, slate.saveBase.notes.get(id)?.[path] ?? 'null', true)))
  // (deleted before the server had it: deletedEarly, offlineCanvas.js)
  const early = request.patch?.removed.filter((id) => !slate.saveBase?.notes.has(id)) ?? []
  // (a version drawn while this save was on its way: what the page holds now is later than what it sent)
  const since = request.patch && baseStandsOn(slate.saveBase) > stoodOn ? restoredOn.get(slate) : null
  const notTaken = result?.notTaken
  // (stored on a version this page did not have: what it said it had only heard was left out)
  const leftOut = result?.behind && request.heard ? heardOn(request.heard, result.behind) : null
  slate.saveBase = baseAfter({ was, now: slate.saveBase, exported: exportedSlate, patch: request.patch, notTaken, heard: leftOut, drawn: since })
  ownRevision(slate, result?.revision, result?.own)
  // (an agent's edit drawn since this save was made is stored too, and not in it: keepNewer.mjs)
  slate.folds?.slice(folds).forEach((fold) => fold(request.patch))
  if (onTheirWay.get(slate)?.size < 2) slate.folds = null
  // (what is stored now, for an edit from before it that comes later. A version drawn meanwhile came after this save)
  slate.sentHere?.splice(0, slate.sentHere.indexOf(request.patch?.changed) + 1)
  if (!since) request.patch?.changed.forEach(({ id, paths }) => (slate.savedHere ??= []).push({ id, paths }))
  if (!since) request.patch?.added.forEach(({ options: { id } }) => (slate.savedHere ??= []).push({ id, all: true }))
  // (what the server left out it still holds as it was: the page takes that over once its question is answered)
  if (Array.isArray(result?.left)) baseWith(slate.saveBase, result.left)
  if (Array.isArray(result?.apart) && request.patch) settleApart(options, request, result.apart)
  // (one still being drawn as this save was made is not named in it)
  const held = request.patch?.back ? new Set(request.patch.back.map(one => one.note.options.id)) : null
  followOf(slate)?.saved(cameBack, held)
  // (own-words.mjs forget: one a teammate deleted while this save was on its way has to go once more)
  slate.saveBase.back = held
  // (what was not taken is still this person's own: it is offered to them once the version is drawn)
  if (!notTaken) drawnOn(slate)?.saved(upTo ?? 0, result?.behind, leftOut)
  if (notTaken && !since) leftOutBy(options.routeKey, { slate: exportedSlate, saveBase: was, notTaken })
  if (notTaken || (result?.behind && !since)) reads.get(slate)?.(result.behind)
  answered(slate, request)
  // A drawing the server can't read was left out: the page says so (Canvas.jsx).
  if (result?.refused) window.dispatchEvent(new CustomEvent(DRAWING_LEFT, { detail: result.refused }))
  // The slate as this save stored it, if it did: the copy kept on this device follows it (offlineCanvas.js), as it was then: a
  // save can wait through a whole disconnect, and changes made meanwhile are not in it.
  if (!notTaken) slate.saidNow?.(request.patch) // (what it wrote, also where the base had the same before)
  if (!notTaken) Object.assign(slate, { savedExport: exportedSlate, savedExportAt: madeAt })
  slate.savedAnswerAt = Date.now()
  // (what others changed that the server holds something newer for: server/replaced-values.mjs whereStands)
  if (Array.isArray(result?.stood)) {
    notShown(slate, result.stood)
    // (a note this person's undo took away, that a teammate had changed: it is the slate's still, and comes back)
    const kept = result.stood.filter((one) => one.path === '*' && !one.cut && request.patch?.removed.includes(one.id)).map((one) => JSON.parse(one.value))
    const known = undone.get(slate.v2 ?? slate)
    const times = new Map()
    let deletedOne = false
    for (const note of kept) {
      const { id } = note.options
      if (slate.saveBase && !slate.saveBase.notes.has(id)) { slate.saveBase.notes.set(id, propertiesOf(note)); slate.saveBase.order.push(id) }
      const deleted = known?.has(id) ? null : slate.stayedHere?.(id)
      if (deleted) deletedOne = true
      times.set(id, deleted?.at ?? (known?.get(id) ?? passedOn(slate.v2 ?? slate).get(id))?.at)
    }
    if (kept.length) {
      bringBack(slate, kept, (id) => times.get(id)).then(() => { if (deletedOne) undoLeft(slate, STAYED_SENTENCE) }).catch((error) => console.warn('A note a teammate had changed was not drawn again.', error?.message ?? error)) // eslint-disable-line no-console
    }
    const rest = result.stood.filter((one) => !kept.some((note) => one.path === '*' && note.options.id === one.id))
    if (rest.length || !kept.length) slate.notTaken?.(rest, request.patch)
  }
  if (early.length) slate.deletedEarly?.(early)
  if (Array.isArray(result?.over)) slate.wentOver?.(result.over, result.overKept)
  if (result?.asksGone === true) slate.asksGone?.()

  return keepProof ? result : true
}

const saveSlateLiteOnce = (options) => {
  // A page of a course's knowledge check lacks the notes its board keeps back (Canvas.jsx checkCopy): it is only looked at.
  if (options.slate?.lacksNotes) return Promise.reject(new Meteor.Error('looked-at-only', 'This slate is open as a knowledge check. Open it to edit to change it.'))
  const answeredNow = onItsWay(options.slate)
  return send(options).finally(answeredNow)
}

// Each save is counted by the connection notice (connectionWatch.js): after a disconnect it says "All
// changes saved" once every save that waited is answered, or that one was not, with a Retry that saves the
// slate as the page holds it then.
const saveSlateLite = (options) => trackSave(saveSlateLiteOnce(options), () => saveSlateLite(options))

export default saveSlateLite
