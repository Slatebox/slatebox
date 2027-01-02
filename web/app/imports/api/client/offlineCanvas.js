// The canvas page and slates kept on this device (docs/offline.md, offline-slates.mjs):
// - a slate that loads is kept (a person's own or their team's slate), and so is each save of it;
// - while the server cannot be reached, what the page holds is kept every few seconds and as the page
//   closes, so a reload or a closed laptop loses nothing;
// - opened with no connection, the slate is drawn from what was kept;
// - the next time it loads online, what waited is saved first, as this person's changes only;
// - a save that fails (a fault, a limit, no answer) is tried again while the page is open (saveUnsaved), with what waits
//   drawn on the page meanwhile and kept here; only a clear no ends that, and the changes still stay here, to download;
// - once the slate's live room is joined, what its replay put back over those changes is put right (settle).
// While the page stays open, the edits also wait in the slate's live document (Yjs) and in the
// app's own connection, and both send them when it is back.
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { Tracker } from 'meteor/tracker'
import CONSTANTS from '../common/constants'
import {
  RESTORED,
  baseBefore, changedSince, changesContent, goneFrom, hadWords, keepsOffline, teamlessGuest, putBackOf, refusalOf, retryWait, stillMine, stillOld, takenBy, waitingAsText, withWaiting,
  linesKeptBy,
} from '../common/offline-slates.mjs'
import { keepLines } from '../common/keep-lines.mjs'
import { leftHere } from '../common/left-here.mjs'
import { forgetAsked, notAskedYet } from '../common/asked-once.mjs'
import { heldHere, holdHere, letGoHere } from './offered-here.mjs'
import { SLATE_CLOSED, stillOpen, takenDown } from '../common/slate-closed.mjs'
import { PAGE_FIELDS, baseCopy, newSaveName, propertiesOf, goesOver, saveBaseOf, savePatch, shortOf, standsOn } from '../common/slate-save-patch.mjs'
import { besidesUndone, changeWent, copyOfWords, followEdits, heardSince, leftToThem, notesNamed, notesWritten, onlyWhere, othersStood, passedOn, passedOver, ownAt, ownOf, ownOnly, saidInFull, screened, undoStood, withUndone, wordsLeft } from '../common/own-words.mjs'
import { settlePaintedName } from '../common/own-slate-names.mjs'
import { checkedName, checkedOf, differing, withValues, liveName } from '../common/room-check.mjs'
import { withoutLinesTo } from '../common/undone-notes.mjs'
import { bubblesGone, dropStrayBubbles } from './drawBubble.mjs'
import { checkRoom, inHand, roomJoined } from './roomCheck.mjs'
import { slateAgain } from '../common/role-change.mjs'
import { onlyNotTaken, replacedOf, settledBase, withMine, notRestored } from '../common/restored-notes.mjs'
import { savesWaiting } from './connectionWatch'
import { deviceSlates, deviceUserId, forgetOwnName, getOpenPage, hasIndexedDB, setLeavingAsks, setOpenPage, signingOut } from './offlineDevice'
import { picturesGone } from './picturesGone.mjs'
import { inTurn, putMineBack, replaceInOwnStep, restoredNotice } from './replaceSlate.mjs'
import { takePhoneText } from './phone-text.mjs'
import { readUpTo, roomTimeOf, roomWriting, drawnOn, drewRestored, drewSaves, exportForSave, gaveWords, lastWords, nameSave, overtakenDone, overtakenOn, ownOn, savedJson, sayOffered, sayUnder, unansweredFor, undoLeft, undoStays, whenLeftOut } from './saveSlateLite'
import { dialogOpen } from '../common/dialog-open.mjs'
import { namesOf } from '../common/heard-changes.mjs'
import { stampsOf } from '../common/last-said.mjs'
import { STAYED_SENTENCE, THEIRS_SENTENCE } from '../common/undone-notes.mjs'
import { printOf } from '../common/word-times.mjs'
import { engineLoadGuard } from './engineMarks'

// Before anything kept on this device is opened or sent, all of which this file does.
linesKeptBy(keepLines)

const KEEP_EVERY_MS = 2000
// A save not answered by then: the connection may be gone though it still looks open (Meteor can take half a minute to see it).
const ANSWER_LATE_MS = 4000
// How long a slate's opening waits for its kept changes to be saved before it is drawn with them on it.
const SEND_LIMIT_MS = 15000
// This page among the tabs that may keep changes to one slate.
const PAGE = Math.random().toString(36).slice(2, 10)
const ofThisPage = entry => entry.page === PAGE || Boolean(entry.page?.startsWith(`${PAGE}-`))

// What this page knows of each slate's kept changes:
//   access   what its person may do there, when the slate is one that is kept on the device (keepsOffline)
//   entries  the changes it opened with (offline-slates.mjs waits), until the server has them and the room was settled
//   drawn    the slate as it was drawn then, with those changes, before the room was joined (stillMine)
//   notKept  what this page's person had changed in notes a restored version changed, while they could not edit: offered once they can
//   owes     something is not on the server yet
//   owner    who the slate was opened for on this page      member   whether that is a member (not a guest)
//   took     the notes those changes took away, and those a run did (tookAway), for as long as the page is open (takenAway)
const places = new Map()
const placeOf = (key) => {
  if (!places.has(key)) places.set(key, { access: null, entries: [], notKept: [], took: new Set(), drawn: null, settled: true, heard: false, owes: false, turn: 0, unkept: false, mayWrite: null, keep: null, failed: null, refused: null, accessEnded: null, accessBack: null, edits: null, checked: null })
  return places.get(key)
}
// The person whose slate page this is signed out here themselves (left-here.mjs), also when someone else signed in since.
const ownerLeft = place => leftHere(place.owner)
// Whose this page's changes are: the member it was opened for, also when someone else signed in since (a tab that slept). Never
// kept, nor saved, as that person's. (A guest who signed in went on as that member: guest-handover.js.)
const opensFor = (place) => { place.owner = deviceUserId(); place.member = Meteor.user()?.isAnonymous === false } // eslint-disable-line no-param-reassign
const whose = (place) => { const here = deviceUserId(); return here && place.member && place.owner && here !== place.owner ? place.owner : here }
const within1s = work => Promise.race([Promise.resolve(work).catch(() => {}), new Promise((resolve) => { setTimeout(resolve, 1000) })])
const notTheirs = (place) => { const here = deviceUserId(); return Boolean(here) && whose(place) !== here }
/** Whether this slate's page was opened for a member and somebody else is signed in now: nothing of it is sent as theirs. */
export const someoneElses = key => notTheirs(placeOf(key))
/** Words of theirs from the Versions panel, into their notes again: a step of this person's own. done(): they are there; cannot(): the page was left first. → whether this page can do it now. */
export function putWordsBack(key, notes, done, cannot) {
  const { asTheyWere, mayWrite } = placeOf(key)
  if (!asTheyWere || !mayWrite?.()) return false
  asTheyWere(notes, done, cannot)
  return true
}
/** Whose words of this slate a notice would hold: the member's it was opened for, also once they are signed out; null for a guest's. */
export const whoseWords = (key) => { const { member, owner } = placeOf(key); return (member && owner) || (Meteor.user?.()?.isAnonymous ? null : deviceUserId()) }
const takesOf = place => place.entries.map(entry => entry.saveId)
// Changes neither saved nor kept (a slate that is not kept here, or a browser with no room): the browser asks before it closes the page.
// `offered`: words notices offer to keep, held nowhere else until each is answered: what each is about, or the words themselves.
const offered = new Set()
// (who signs out here has been asked)
const askFirst = (event) => { if (signingOut()) return; event.preventDefault(); event.returnValue = '' } // eslint-disable-line no-param-reassign
function unkept(place, on) {
  if (place.unkept === on) return
  place.unkept = on // eslint-disable-line no-param-reassign
  askBeforeLeaving()
}
// The slates whose person has a notice about their own words open, and since when: another question waits for that, a while.
const askedFor = new Map()
const hasOwnQuestion = key => Date.now() - (askedFor.get(key) ?? -Infinity) < 120000
function askBeforeLeaving() {
  const asks = offered.size > 0 || [...places.values()].some(one => one.unkept)
  setLeavingAsks(asks)
  if (asks) window.addEventListener('beforeunload', askFirst)
  else window.removeEventListener('beforeunload', askFirst)
}

const EDIT = CONSTANTS.slateAccessPermissions.edit.id
// Whether the slate, as the server answered it, has taken this entry's save (server/slate-save-core.mjs).
const tookIt = (answer, entry) => Boolean(answer?.slateBase?.recentTouches?.some(touch => touch.saves?.includes(entry.saveId)))
// (one from before a version put back is asked about again: the server says what of it that version replaced, and takes nothing twice)
const beforeRestore = (answer, entry) => standsOn(answer?.slateBase) > standsOn(entry.slate)
async function letTakenGo(key, answer, entries = null) {
  for (const entry of entries ?? await deviceSlates.waits(key, deviceUserId())) if (!entry.sent && tookIt(answer, entry) && !beforeRestore(answer, entry)) {
    // (that page closed before it heard: what a teammate wrote over it since is told on this one)
    const over = places.has(key) ? editsOf(key).had(entry) : []
    if (over.length) placeOf(key).left?.(over)
    await quietly(deviceSlates.taken(entry)) // eslint-disable-line no-await-in-loop
  }
}
const mayEdit = answer => Boolean(answer?.slateBase && answer.accessLevel === EDIT)

export function accessFrom(level) {
  if (level?.isEditable) return 'edit'
  if (level?.isCommentOnly) return 'comment'
  if (level?.isReadOnly) return 'read'
  return null
}

const quietly = promise => Promise.resolve(promise).catch((error) => {
  console.warn('Slates on this device:', error?.message ?? error) // eslint-disable-line no-console
  return null
})

/**
 * The server's answer to opening this slate, before anything is done with it: a name painted from this device
 * (own-slate-names.mjs) is put right, or, refused or gone, taken away and forgotten.
 */
export function settleName(key, answer) {
  if (answer?.accessLevel && answer.slateBase) settlePaintedName(key, answer.slateBase.options)
  else forgetOwnName(key)
}

/**
 * After a slate loads from the server. One that is not there yet (`isNew`) is its maker's: no copy of it is kept, but once its
 * first save made it, changes that do not get through are (keep below, which needs a save base).
 */
export function rememberLoaded({ key, slateBase, accessLevel, requiresTracking, asEmbed, isNew = false }) {
  const userId = deviceUserId()
  opensFor(placeOf(key))
  const access = isNew ? 'edit' : accessFrom(accessLevel)
  const teamless = !isNew && teamlessGuest({ user: Meteor.user(), slateBase, access })
  const loaded = { userId, slateBase, requiresTracking, asEmbed, access, teamless }
  if (keepsOffline(loaded)) placeOf(key).access = access
  if (isNew) return Promise.resolve(false)
  // (a copy of such a slate goes as it opens connected; changes waiting stay: forget)
  if (teamless && userId) return quietly(deviceSlates.forget(key, userId)).then(() => false)
  if (!keepsOffline(loaded)) return Promise.resolve(false)
  return quietly(deviceSlates.remember({ key, userId, slate: slateBase, access, named: Meteor.user()?.isAnonymous === false }))
}

// A page saves often while someone edits: the kept copy follows at most every few seconds, with the
// time of the save it records.
const SAVED_EVERY_MS = 4000
const savedLater = new Set()

/** After a save of this slate reached the server. */
export function rememberSaved(key, slate) {
  const userId = deviceUserId()
  if (slate) places.get(key)?.saved?.(slate)
  if (!userId || !slate || savedLater.has(key)) return
  savedLater.add(key)
  setTimeout(() => {
    savedLater.delete(key)
    // The slate as the server stored it, and when that save was made (saveSlateLite.js), not what the page holds by now.
    const { savedExport, savedExportAt } = slate
    const place = placeOf(key)
    if (savedExport) quietly(deviceSlates.saved({ key, userId, slate: savedExport, at: savedExportAt ?? Date.now(), page: PAGE, takes: place.settled ? takesOf(place) : [] }))
  }, SAVED_EVERY_MS)
}

const limited = promise => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('no answer in time')), SEND_LIMIT_MS)
  promise.then(resolve, reject).finally(() => clearTimeout(timer))
})

/**
 * Before the page draws the slate from the server: what was kept offline is saved first, against the slate as the server
 * holds it now (`revision`). `open()` reads the slate again. A no is believed only when the slate, read again, may not be
 * edited: the same error comes back when a teammate's drawing was kept meanwhile, and the save is then made on that one.
 * Resolves { sent, refused?, entries?, waiting?, answer? }: refused, what could not be saved and why (kept here, marked);
 * waiting, what is still to be saved, for the page to draw and save itself (drawWaiting, saveUnsaved) on `answer`.
 */
export async function sendKept(key, revision, { opened = null, open = null } = {}) {
  const userId = deviceUserId()
  const place = placeOf(key)
  if (!userId) return { sent: false }
  const all = await quietly(deviceSlates.waits(key, userId))
  const entries = (all ?? []).filter(entry => (entry.access ?? 'edit') === 'edit')
  if (!entries.length) return { sent: false }
  // (what a page only notes about itself, its view, is nothing to tell anyone about)
  // (nor is what others wrote)
  const told = list => list.filter(entry => !entry.refused?.downloaded).map(screened).filter(changesContent)
  // (another slate at this address: the one these changes were made to was deleted for good, and the address used again)
  const gone = opened?.slateBase?.options?.id && entries.some(entry => entry.slate.options?.id && entry.slate.options.id !== opened.slateBase.options.id)
  if (opened && (gone || !mayEdit(opened))) {
    const why = gone ? 'gone' : 'no right to edit'
    const unsent = entries.filter(entry => !entry.sent && !tookIt(opened, entry))
    await quietly(deviceSlates.refuse(key, userId, why))
    return { sent: false, ...(told(unsent).length && { refused: why, entries: told(unsent) }) }
  }
  let answer = null
  const refused = []
  // One that got there after all (the save a page sends as it closes, an answer that was lost) is not sent again.
  await letTakenGo(key, opened, entries)
  const send = async (args) => {
    const orgId = Meteor.user()?.orgId
    try {
      return await Meteor.callAsync(CONSTANTS.methods.slates.update, { ...args, slate: { ...args.slate, ...(orgId && { orgId }) } })
    } catch (error) {
      if (!refusalOf(error)) throw error
      const now = open ? await open() : null
      // the session ended meanwhile: that is no answer about the slate
      if (Meteor.userId() !== userId) throw new Error('signed out')
      if (!open || !mayEdit(now)) throw error
      answer = now
      throw Object.assign(new Error('the slate moved on'), { moved: now.slateBase.nativeConversationRevision ?? 0 })
    }
  }
  let at = revision ?? 0
  let result = null
  for (let tries = 0; tries < 4 && !result; tries += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      result = await limited(deviceSlates.flush(key, userId, send, { nativeConversationRevision: at }, { stored: (answer ?? opened)?.slateBase ?? null, onPassedOver: (values) => { place.over = [...place.over ?? [], ...values] }, onWentOver: (notes, kept) => { place.went = [...place.went ?? [], [notes, kept]]; place.wentOver?.() }, onUndoLeft: () => { place.undoLeft = true; place.undoSaid?.() }, onStayed: () => { place.stayed = true; place.undoSaid?.() }, onRefused: (entry) => { if (!refused.some(one => one.saveId === entry.saveId && one.at === entry.at)) refused.push(entry) } }))
    } catch (error) {
      console.warn('Changes made offline are not saved yet:', error?.message ?? error) // eslint-disable-line no-console
      if (!Number.isInteger(error?.moved) || error.moved === at) break
      at = error.moved
    }
  }
  if (Meteor.userId() !== userId) return { sent: false }
  // Not answered: the slate as it is now says whether a save landed after all.
  if (!result && open) answer = await limited(open()).catch(() => null) ?? answer
  const toSettle = ((await quietly(deviceSlates.waits(key, userId))) ?? []).filter(entry => !entry.refused && (entry.access ?? 'edit') === 'edit')
    .map(entry => ownOf(entry, (answer ?? opened)?.slateBase))
  const waiting = []
  for (const entry of toSettle) {
    if (!entry.sent && tookIt(answer, entry)) await quietly(deviceSlates.taken(entry)) // eslint-disable-line no-await-in-loop
    else if (!entry.sent) waiting.push(entry)
  }
  // (words of theirs that got there only now are theirs on this page too: the room may still show what a teammate wrote before)
  const over = toSettle.filter(entry => entry.sent).flatMap(entry => editsOf(key).had(entry))
  if (over.length) placeOf(key).left?.(over)
  takenBy(toSettle).forEach(id => place.took.add(id))
  Object.assign(place, { entries: toSettle, drawn: null, heard: false, settled: !toSettle.length, owes: Boolean(toSettle.length) })
  // What a version put back replaced of theirs, theirs to put back. (One that a page kept before it had drawn that version, and
  // then all it held as it went: that has it too.)
  const twice = refused.filter(entry => entry.early && refused.some(one => !one.early && one.page === entry.page && one.refused?.reason === RESTORED))
  for (const entry of twice) await quietly(deviceSlates.letGo(key, userId, entry.saveId)) // eslint-disable-line no-await-in-loop
  const mayPutBack = entry => entry.refused?.reason === RESTORED && savePatch(entry.saveBase, entry.slate)
  const theirs = told(refused.filter(entry => !twice.includes(entry)))
  const restored = theirs.filter(mayPutBack)
  const offers = theirs.filter(entry => !restored.includes(entry))
  // (what an older page kept of a slate may hold nothing of the person's any more: that is said too, once)
  const parts = refused.some(entry => entry.partial && !entry.refused?.downloaded) && offers.every(entry => entry.partial)
  return {
    sent: Boolean(result?.sent) || toSettle.length > waiting.length,
    ...((offers.length || parts) && { refused: parts ? 'part' : offers.every(entry => entry.refused?.reason === RESTORED) ? 'restored' : 'refused', entries: offers }), // eslint-disable-line no-nested-ternary
    ...(restored.length && { restored }),
    ...(waiting.length && { waiting, answer: answer ?? opened }),
  }
}

/** A slate that is gone, or no longer this person's to open: the changes of theirs that wait for it, or none. */
export async function keptForGone(key) {
  const userId = deviceUserId()
  if (!userId) return []
  const entries = ((await quietly(deviceSlates.waits(key, userId))) ?? []).filter(entry => !entry.sent).map(screened).filter(changesContent)
  await quietly(deviceSlates.refuse(key, userId, 'gone'))
  return entries.filter(entry => !entry.refused?.downloaded)
}

/** Whether changes of this person's wait for a slate. */
export async function waitsHere(key) {
  const userId = deviceUserId()
  return Boolean(userId && await quietly(deviceSlates.pending(key, userId)))
}

/**
 * The slate to draw when its kept changes could not be saved yet: as the server holds it, with them on it. `base(drawn)`
 * is what the page's saves are then measured from (slate-save-patch.mjs), so its next save sends them, and `names` what those
 * changes were kept under (nameSave).
 */
export function drawWaiting(key, slateBase, entries) {
  entries.forEach(entry => editsOf(key).drew(entry)) // eslint-disable-line no-use-before-define
  let drawn = slateBase
  const on = []
  for (const entry of entries) {
    const next = withWaiting(drawn, entry)
    // (notes that cannot be named one by one: the slate as it was kept, sent whole; the others wait for the next opening)
    if (!next) {
      const place = placeOf(key)
      place.entries = place.entries.filter(one => one.sent || one.saveId === entry.saveId)
      return { slateBase: { ...slateBase, ...entry.slate, options: { ...slateBase.options, ...entry.slate.options } }, base: () => entry.saveBase, names: [entry.saveId] }
    }
    drawn = next
    on.push(entry)
  }
  return { slateBase: drawn, base: page => baseBefore(page, slateBase, on), names: on.map(entry => entry.saveId) }
}

/** What opens this slate with no connection, or null when nothing of it is kept for this person. */
export async function openKept(key) {
  const userId = deviceUserId()
  if (!userId) return null
  const kept = await quietly(deviceSlates.open(key, userId))
  if (!kept) return null
  const place = placeOf(key)
  place.access = kept.access
  const entries = kept.unsent ? ((await quietly(deviceSlates.waits(key, userId))) ?? []).filter(entry => kept.takes.includes(entry.saveId)).map(entry => ownOf(entry)) : []
  // (the room is joined once there is a connection: whatever is changed here until then is settled with it, keep below)
  entries.forEach(entry => editsOf(key).drew(entry)) // eslint-disable-line no-use-before-define
  takenBy(entries).forEach(id => place.took.add(id))
  Object.assign(place, { entries, drawn: null, heard: false, settled: false, owes: kept.unsent })
  return kept
}

const liveOf = slate => slate?.collab ?? slate?.v2?.collab
// The page's slate, or none while it is taken down (closed, or being drawn again): nothing of it is kept or saved then.
const openOne = getSlate => () => { const slate = getSlate(); return takenDown(slate) ? null : slate }
// (a patch of nothing: notes that cannot be named one by one)
const NONE = { changed: [], added: [], removed: [], options: {} }
/** What a save says of this page's own fields (saveSlateLite.js saveRequest), kept with what waits. */
const fieldsOf = slate => ({ fields: PAGE_FIELDS, roomTime: roomTimeOf(slate) })
/** Follows this page's own changes and everyone else's (own-words.mjs). */
export const editsOf = (key) => { const place = placeOf(key); place.edits ??= followEdits(); return place.edits }
const stateNow = (key, slate) => editsOf(key).stateFor(slate.saveBase, slate.savedExportAt, slate.savedAnswerAt)
/** The server says these words of this person's ([{ id, text }]) went under somebody else's save: they are asked about once in this browser. */
export function wordsWent(key, words) {
  const place = placeOf(key)
  place.gone = Array.isArray(words) ? words : []
  place.wordsGone?.()
}
/** What the page holds, against a base with what others left on it (own-words.mjs leftToThem). */
const ownBaseOf = (key, slate, exported, what) => leftToThem({ slate: exported, saveBase: slate.saveBase, edits: stateNow(key, slate) }, what).saveBase

/**
 * This page shows these ([{ id, path, value }]) and the slate may hold something newer: it looks once more (looksOnce.mjs). `said(one)`: what it
 * heard of it from somebody else, as text, where it shows what was stored instead. One look at a time, for all of them together.
 */
function behind(key, slate, values, said = ({ value }) => value) {
  const place = placeOf(key)
  // (only what a teammate said, and when, as the room has it now: a word may have been said again since)
  const heard = (all) => {
    const [drawn, stamps] = [drawnOn(slate), stampsOf(drawnOn(slate)?.stamps() ?? {})]
    return all.flatMap((one) => {
      // (two crossed on their way, and the older was drawn last: the newer is the word that counts, their own as well)
      // (the room says it by the canvas's own name, and the stored one has nothing then)
      const top = [liveName(one.path), one.path].map((path) => path && drawn?.newest?.(one.id, path)).find((word) => word && word.value !== undefined && word.value !== 'null') ?? drawn?.newest?.(one.id, one.path)
      if (top?.value !== undefined) return [{ ...one, said: top.value, heard: top.stamp[0], by: top.stamp[1] }]
      const at = stamps.note(one.id, one.path)
      return at && at[1] !== liveOf(slate)?.clientID ? [{ ...one, heard: at[0], by: at[1] }] : []
    })
  }
  const found = heard(values.map((one) => ({ ...one, said: said(one) })).filter((one) => one.said !== undefined))
  if (!found.length || !place.asks) return
  place.looks = [...place.looks ?? [], ...found]
  if (place.looking) return
  place.looking = true
  const stopped = () => places.get(key) !== place || !slate.saveBase || takenDown(slate)
  import('./looksOnce.mjs').then(({ looksOnce }) => looksOnce(slate, {
    more: () => (place.looks ?? []).splice(0), heard, ask: place.asks, stopped, people: () => liveOf(slate)?.getCollabUsers?.()?.length ?? 0,
    there: ({ by }) => by === liveOf(slate)?.clientID || Boolean(liveOf(slate)?.getCollabUsers?.()?.some(({ clientID }) => clientID === by)),
    takes: (stored) => editsOf(key).notTaken(slate.saveBase, slate.savedExportAt, slate.savedAnswerAt, stored),
    drew: (stored) => { if (!stopped()) editsOf(key).drewStood(stored) },
  })).catch((error) => console.warn('What others changed was not looked at again.', error?.message ?? error)) // eslint-disable-line no-console
    .finally(() => { place.looking = false })
}

// (nobody reads a text and answers it in less, ms)
const READ_MS = 2000
// (one note's words, short enough to be told to a teammate's page)
const keptAll = (notes, kept) => Array.isArray(kept) && notes.every(({ options }) => kept.includes(options.id))
// (a note of the save base: its words as they were stored)
const storedText = (note) => { try { return String(JSON.parse(note?.['options.text'] ?? '""') ?? '') } catch { return '' } }
// How long words that were replaced stand on their note again before the question about them goes, twice this at most.
const STANDS_MS = 2000
const askedOf = (key) => ({ options }) => JSON.stringify([key, options.id, options.text])
const saidOf = ({ options: { id, text } }) => `${id} ${shortOf(JSON.stringify(text))}`
// (what crossed on its way has settled by then: where the slate holds their words after all, nothing is asked)
const HEARD_MS = 2000
// Words written this shortly before a teammate's came over them may not have been read, nor any where theirs come so long after they were
// written; and the server is asked that much later (ms), again where it knew of none: a teammate's page may save late.
const JUST_MS = 10000
const LATE_MS = 2000
const ASK_GONE_MS = [5000, 15000]
// (longer than a save usually takes to arrive, ms)
const SAID_AGAIN_AFTER = 4000
// How long a note that a teammate's late deletion took may be on its way back (their save is answered first).
const BACK_MS = 2000
// How soon a note that came back to its writer is saved again (and how often that is tried while another save is on its way).
const SOON_MS = 500
// What a teammate changed that this page may save for them (own-words.mjs passedOn): none of them is still in the slate's room.
const leftBehind = (key, slate, exported) => {
  const left = passedOn({ slate: exported, saveBase: slate.saveBase, edits: stateNow(key, slate) })
  const here = new Set((liveOf(slate)?.getCollabUsers?.() ?? []).map(one => one.clientID))
  return left && !left.by.some(one => here.has(one)) ? left : null
}
// Their own page saves it, or another does: only what has not arrived after this long is passed on (ms).
const PASS_AFTER = 4000
const LINE_ENDS = ['parentId', 'childId']
// The notes with a line to or from one of these: the lines go with a note that goes.
const linkedTo = (notes, ids) => notes.filter(({ relationships }) => (relationships?.associations ?? []).some(line => LINE_ENDS.some(end => ids.has(line?.[end] ?? line?.[end.slice(0, -2)]?.options?.id)))).map(({ options }) => options.id)
/**
 * Follows what the slate's room draws on this page from others, by the page just before and just after each change
 * (own-words.mjs drewTheirs), and tells the page's saves when to say only what is this person's (`ownBase`).
 * `ignore(type)`: packages that change nothing on the slate (where people look).
 */
export function followDrawing(key, slate, ignore = () => false) {
  const room = liveOf(slate)
  if (typeof room?.handleRemotePackage !== 'function' || slate.ownBase) return
  const away = () => placeOf(key).owes || !Meteor.status().connected || (room.isCollabConnected && !room.isCollabConnected())
  slate.ownBase = (exported) => { // eslint-disable-line no-param-reassign
    if (!slate.saveBase || !places.has(key)) return null
    if (!away()) return ownBaseOf(key, slate, exported, { all: false })
    // (with nothing of this person's own, nothing of others goes either)
    const own = ownBaseOf(key, slate, exported)
    return changedSince(own, exported) ? ownBaseOf(key, slate, exported, { along: true }) : own
  }
  // (a teammate's change this page saw and the server never got, their page gone since: attempt, below)
  // (what is known of a note they added is read now: once the server has answered, the page takes the note for saved)
  let passed = null
  slate.passOn = (exported) => { // eslint-disable-line no-param-reassign
    const patch = placeOf(key).passing && slate.saveBase && places.has(key) ? leftBehind(key, slate, exported)?.patch : null
    if (patch) passed = { patch, drawn: new Map(patch.added.map(({ options: { id } }) => [id, new Map(stateNow(key, slate).drawn.get(id))])) }
    return patch
  }
  slate.theirsIn = (patch) => (slate.saveBase && places.has(key) ? onlyWhere(patch, stateNow(key, slate), { unnamed: away() }) : []) // eslint-disable-line no-param-reassign
  // (what this person's undos took back, for the room and for the next save: own-words.mjs tookBack)
  const known = () => slate.saveBase && places.has(key)
  // (what of it stays as somebody else has it: each told once, whether the room or the server says so first)
  const saidLeft = new Set()
  const sayLeft = (values) => {
    const fresh = values.map(({ id, path }) => `${id} ${checkedName(path).replace(/^options\.[xy]Pos$/, 'place')}`).filter((one) => !saidLeft.has(one))
    fresh.forEach((one) => saidLeft.add(one))
    if (fresh.length) undoLeft(slate)
  }
  // A teammate's undo took the note this person was writing in, and the room, or this page, gives it back with their words in it (saveSlateLite.js leaves).
  // A save of theirs may have come between, and the server had the note no more: then it is theirs to save, as a new one. Either may be first.
  const wentThen = new Map() // note id -> the words of that save
  const gaveBack = new Map() // note id -> when the room gave it back
  const isBack = (id) => {
    if (!wentThen.has(id) || !gaveBack.has(id) || slate.nodes.allNodes.find((note) => note.options.id === id)?.options.text !== wentThen.get(id)) return
    wentThen.delete(id)
    editsOf(key).cameBack(id)
    placeOf(key).later?.(slate, SOON_MS)
  }
  Object.assign(slate, {
    saysNow: (patch) => { if (known()) editsOf(key).sent(patch, slate.saveBase) },
    saidNow: (patch) => { if (known()) editsOf(key).stored(patch) },
    tookBack: (steps, since, away, had) => {
      if (!known()) return null
      saidLeft.clear()
      const says = editsOf(key).tookBack(steps, slate.saveBase, since, away, had)
      // (a teammate's change that was drawn while the step was)
      sayLeft(editsOf(key).overMeanwhile(steps, look()))
      return says
    },
    deletedHere: (what, at) => {
      if (!known()) return
      editsOf(key).deleted(notesNamed(what), slate.saveBase, slate.readRevision, at)
      if (!Meteor.status().connected) editsOf(key).waits()
    },
    stayedHere: (id) => { const one = known() ? editsOf(key).state.deleted.get(id) : null; if (one) editsOf(key).stayed(id); return one ?? null },
    gaveBack: (id) => { gaveBack.set(id, Date.now()); if (known()) isBack(id) },
    drewVersion: () => { if (known()) editsOf(key).drewVersion(look) },
    withUndone: (patch, where) => (known() ? withUndone(patch, stateNow(key, slate), where) : null),
  })
  // (words of this person's that could not stay are offered to them, each once)
  const offeredWords = new Set()
  const offerWords = (notes, went = [], crossed = false, late = false) => {
    const words = notes.filter((note) => { const said = JSON.stringify([note.options.id, note.options.text, note.options.link, note.options.image]); return !offeredWords.has(said) && Boolean(offeredWords.add(said)) })
    const moved = went.filter((id) => !offeredWords.has(id) && Boolean(offeredWords.add(id)))
    // (someone changed the same just as this person did: one step puts theirs back, unless there is nothing to put them into)
    if (crossed && words.length && words.every(({ options }) => options.xPos !== undefined || slate.nodes.allNodes.some((note) => note.options.id === options.id))) placeOf(key).replaced?.(words, true, false, null, late)
    else if (words.length || moved.length) placeOf(key).left?.(words)
  }
  // (these words are given to the note once more: where they are lost again, it is said again)
  slate.saidAgain = (id, text) => { // eslint-disable-line no-param-reassign
    const said = `${JSON.stringify([id, text]).slice(0, -1)},`
    for (const one of offeredWords) if (one.startsWith(said)) offeredWords.delete(one)
    forgetAsked([askedOf(key)({ options: { id, text } })])
  }
  // A teammate's save went over words it had not read (`under`), and they are the last this person gave the note: they were saved long
  // ago, so here it looks like any edit of a teammate who had read them. Only that page knows better, and says so in the room, where a
  // page that was away hears it as it comes back.
  slate.saysUnder = (notes) => { if (notes.length) sayUnder(slate, notes.map((note) => [note.options.id, saidOf(note)])) } // eslint-disable-line no-param-reassign
  slate.heardUnder = (all) => { // eslint-disable-line no-param-reassign
    if (!places.has(key) || takenDown(slate)) return
    for (const [id, said] of all) {
      const [text, here] = [lastWords(slate, id), slate.nodes.allNodes.find((note) => note.options.id === id)]
      if (!here || !text?.trim() || saidOf({ options: { id, text } }) !== said) continue
      // (it may be heard before the words that replaced them are drawn)
      offerWords([{ options: { id, text } }], [], true, String(here.options.text ?? '').includes(text))
    }
  }
  // (what the page of whoever wrote it says it has offered them)
  const toldOf = new Set()
  slate.heardOffered = (all) => all.forEach((one) => toldOf.add(String(one))) // eslint-disable-line no-param-reassign
  // Words of others this person's save went over and this page did not know of: they are offered to this person. `kept`: the notes
  // whose words the server says it keeps for whoever wrote them.
  slate.wentOver = (notes, kept) => { // eslint-disable-line no-param-reassign
    slate.saysUnder(notes)
    setTimeout(() => {
      if (!places.has(key) || takenDown(slate)) return
      const asks = notes.filter((note) => !toldOf.has(saidOf(note)))
      placeOf(key).replaced?.(asks, false, keptAll(asks, kept))
    }, HEARD_MS)
  }
  // Words that this page only passed others over may be this person's own, written where the live room never heard of them.
  slate.asksGone = () => placeOf(key).askGone?.() // eslint-disable-line no-param-reassign
  // Notes this person deleted that the server did not have yet (a teammate had just added them): that save took nothing off, and the
  // teammate's, stored after it, brings the note. It is said once more a little later, if the note is still gone here then.
  const early = new Map() // note id -> when it is said again
  const due = (id) => early.has(id) && early.get(id) <= Date.now() + 100
  slate.deletedEarly = (ids) => { // eslint-disable-line no-param-reassign
    const [said, fresh] = [ids.filter(due), ids.filter(id => !due(id))]
    said.forEach(id => early.delete(id))
    fresh.forEach(id => early.set(id, Date.now() + SAID_AGAIN_AFTER))
    if (fresh.length) placeOf(key).later?.(slate, SAID_AGAIN_AFTER)
  }
  slate.goneAgain = (exported) => { // eslint-disable-line no-param-reassign
    const here = new Set(exported.nodes.map(note => note?.options?.id))
    const now = [...early.keys()].filter(due)
    now.filter(id => here.has(id)).forEach(id => early.delete(id))
    return now.filter(id => !here.has(id))
  }
  // (what this page knows, as a save is made, of the words it replaces or takes away)
  slate.knewWords = (patch) => (slate.saveBase && places.has(key) ? goesOver(patch, (id) => editsOf(key).knew(id, slate.saveBase)) : []) // eslint-disable-line no-param-reassign
  // (words of this person's the others hear of only now)
  slate.stoodLate = (values) => { // eslint-disable-line no-param-reassign
    if (places.has(key)) for (const { id, path, value } of values) if (id !== null && path === 'options.text' && value !== 'null') editsOf(key).stoodLate(id, JSON.parse(value), Date.now() + READ_MS)
  }
  slate.notTaken = (stood, patch) => { // eslint-disable-line no-param-reassign
    if (!slate.saveBase || !places.has(key)) return
    const over = patch?.theirs ? passedOver(patch, stood, passed?.patch === patch ? passed : null) : []
    const take = (all) => { if (slate.saveBase && places.has(key)) editsOf(key).notTaken(slate.saveBase, slate.savedExportAt, slate.savedAnswerAt, all) }
    take(stood)
    // (a note they wrote in, gone by the time that came)
    const wrote = new Map((patch?.changed ?? []).filter(({ paths }) => paths.includes('options.text')).map(({ id, note }) => [id, note.options.text]))
    for (const { id, path, value } of stood) if (path === '*' && value === 'null' && wrote.has(id)) {
      wentThen.set(id, wrote.get(id))
      if (!(gaveBack.get(id) > slate.savedExportAt)) gaveBack.delete(id)
      isBack(id)
    }
    // (what an undo of theirs took back is no word of theirs to offer: what stands there is drawn, and they are told so)
    const stands = (all) => { const values = undoStood(patch, all); if (!values.length) return; sayLeft(values); undoStays(slate, values).then(() => { if (places.has(key)) editsOf(key).drewStood(values) }).catch((error) => console.warn('What stands in place of an undo was not drawn.', error?.message ?? error)) } // eslint-disable-line no-console
    stands(stood)
    // (one of those that went may be back at once, with their words: isBack)
    const [words, went] = [wordsLeft(besidesUndone(patch), stood), changeWent(besidesUndone(patch), stood)]
    const waits = words.filter(({ options: { id } }) => wentThen.has(id))
    offerWords(words.filter((note) => !waits.includes(note)), went.filter((id) => !waits.some(({ options }) => options.id === id)))
    if (waits.length) {
      offered.add(waits)
      askBeforeLeaving()
      setTimeout(() => { offered.delete(waits); askBeforeLeaving(); if (places.has(key)) offerWords(waits.filter(({ options: { id } }) => wentThen.has(id))) }, BACK_MS)
    }
    behind(key, slate, othersStood(patch, stood))
    if (over.length) placeOf(key).offer?.(over)
    const cut = stood.filter(one => one.cut)
    if (cut.length) placeOf(key).inFull?.(slate, (stored) => { const full = saidInFull(cut, stored); take(full); stands(full) })
  }
  const look = (ids) => {
    const all = slate.nodes.allNodes
    const { nodes } = JSON.parse(slate.exportJSON(ids ? all.filter(note => ids.has(note.options.id)) : undefined))
    return { whole: new Map(nodes.map(note => [note.options.id, note])), notes: new Map(nodes.map(note => [note.options.id, propertiesOf(note)])), order: ids ? all.map(note => note.options.id) : nodes.map(note => note.options.id), options: ids?.size ? null : propertiesOf(exportForSave(slate, slate.exportJSON([])).options) }
  }
  // (a note that went with words of theirs: as it was, to be put back)
  const asItWas = (before, after, notes) => notes.map((note) => { const was = !after.notes.has(note.options.id) && before.whole.get(note.options.id); return was ? { ...was, options: { ...was.options, text: note.options.text } } : note })
  const draw = room.handleRemotePackage
  room.handleRemotePackage = function followed(pkg) {
    // (what the page itself wrote in the room, and what the engine puts right by itself, is nobody else's)
    if (!slate.saveBase || !places.has(key) || ignore(pkg?.type) || !pkg?.clientID || pkg.clientID === this.clientID) return draw.call(this, pkg)
    let before = null
    let ids = null
    try {
      ids = notesNamed(pkg.data)
      for (const end of LINE_ENDS) if (typeof pkg.data?.[end] === 'string') ids.add(pkg.data[end])
      if (pkg.type === 'onNodeDeleted' && ids.size) linkedTo(slate.nodes.allNodes, ids).forEach(one => ids.add(one))
      if (pkg.type === 'onSlateReplaced' || (!ids.size && pkg.type.startsWith('onNode'))) ids = null
      before = look(ids)
    } catch { /* it goes undrawn in the record: sent as the page holds it */ }
    const drawn = () => {
      if (!before || takenDown(slate) || !slate.saveBase || !places.has(key)) return
      try {
        const [after, names] = [look(ids), namesOf(pkg)]
        const went = asItWas(before, after, editsOf(key).drewTheirs({ base: slate.saveBase, at: slate.savedExportAt, answered: slate.savedAnswerAt, made: pkg.timestamp > 0 ? pkg.timestamp : undefined, by: pkg.clientID, since: slate.readRevision, names, before, after }))
        // (an undo elsewhere brings a teammate's whole slate, from before it had these words: nobody wrote over them, and this page says them again)
        const beside = went.filter(({ options: { id } }) => names && after.notes.has(id) && !['*', 'options.text'].some((path) => names.get(id)?.has(path)))
        offerWords(went.filter((note) => !beside.includes(note)), [], true)
        offerWords(beside, [], true, true)
        // (theirs right over what this person wrote last)
        const over = (id, note) => { const was = before.notes.get(id)?.['options.text'], mine = lastWords(slate, id, Date.now() - pkg.timestamp > LATE_MS ? Infinity : JUST_MS); return mine !== undefined && was === JSON.stringify(mine) && note['options.text'] !== was }
        if ([...after.notes].some(([id, note]) => over(id, note) && !went.some(({ options }) => options.id === id))) placeOf(key).askGone?.()
        sayLeft(editsOf(key).undoneOver({ made: pkg.timestamp, before, after }))
        if (pkg.type === 'onNodeAdded') ids?.forEach((id) => slate.gaveBack(id))
        placeOf(key).saved?.(slate)
      } catch { /* the same */ }
    }
    const pending = draw.call(this, pkg)
    if (typeof pending?.then === 'function') return pending.then((answer) => { drawn(); return answer })
    drawn()
    return pending
  }
}
// The slate as it was before its room was joined, from what the server held when the page opened (settled in saveUnsaved).
// Once the page was in the room, what it holds may be the room's words, not its person's.
function beforeRoom(key, place, slate, exported) {
  if (place.heard || liveOf(slate)?.isCollabConnected?.()) { place.heard = true; return } // eslint-disable-line no-param-reassign
  place.base ??= slate.saveBase // eslint-disable-line no-param-reassign
  // (the base as it is now: the page goes on writing in its own what the server holds, an agent's new note for one, and beside
  // a slate from before it the note would look taken away by this person)
  place.now = { saveBase: baseCopy(place.base), slate: exported, drawn: exported, edits: stateNow(key, slate) } // eslint-disable-line no-param-reassign
}

/** Whether this person had these words of a note before the changes this page opened with, for the engine as it joins the room. */
export const wordsSeen = (key, id, words) => hadWords(placeOf(key).entries, deviceUserId(), id, words)

/**
 * While the server cannot be reached, keep what the page holds (`getSlate()` is the page's slate).
 * Returns a function that stops.
 */
export function keepWhileOffline(key, pageSlate) {
  const getSlate = openOne(pageSlate)
  const place = placeOf(key)
  let last = null
  let timer = null
  place.base = null
  opensFor(place)
  // `always`: also with a connection, when a save did not go through
  const keep = async (always = false) => {
    const slate = getSlate()
    // (a browser that says it has no network: the connection only looks open until its heartbeat runs out)
    if (!slate?.saveBase || (!always && !place.owes && Meteor.status().connected && navigator.onLine !== false)) return
    if (place.mayWrite && !place.mayWrite()) return
    if (ownerLeft(place)) return
    let json
    try { json = savedJson(slate) } catch { return }
    if (json === last) return
    const exported = exportForSave(slate)
    const userId = whose(place)
    // Nothing changed since the server last held it: nothing waits.
    if (!userId || !changedSince(slate.saveBase, exported)) { last = json; return }
    last = json
    place.owes = true
    place.turn += 1
    // not joined the slate's room yet: what it puts back over these changes is put right as well
    if (!place.settled) beforeRoom(key, place, slate, exported)
    const kept = await deviceSlates.keepPending({ key, userId, slate: exported, saveBase: slate.saveBase, page: PAGE, takes: takesOf(place), access: place.access, loadGuard: engineLoadGuard(), ...fieldsOf(slate), edits: stateNow(key, slate), heard: drawnOn(slate)?.heard(savePatch(slate.saveBase, exported) ?? NONE) ?? null, unchecked: slate.uncheckedRoom?.(exported) ?? null, ...nameSave(slate, json) })
      .catch((error) => {
        console.warn('Slates on this device:', error?.message ?? error) // eslint-disable-line no-console
        last = null
        if (!place.unkept) place.tell?.('noroom')
        return false
      })
    unkept(place, (!kept || !hasIndexedDB()) && !ownerLeft(place))
  }
  place.keep = keep
  // With a connection that looks open: what the server has not answered for is kept too, and let go once it has (attempt).
  const keepUnanswered = async () => {
    const { owes } = place
    await keep(true)
    if (!owes && place.owes) place.connected?.()
  }
  const isLate = () => unansweredFor(getSlate()) >= ANSWER_LATE_MS
  // the page may not come back (a phone ends a tab without a word): what is not on the server yet is kept here as it goes
  // (not a note and a card halfway through trading places, which the server may still refuse: saveSlateLite.js leaveSaveOf)
  const onHide = () => {
    const slate = getSlate()
    const held = !isLate() && navigator.onLine !== false && (slate?.v2 ?? slate)?.hasHeldChanges?.()
    if (place.access && Meteor.status().connected && !held) keepUnanswered(); else keep()
  }
  // (a save the server answers in time costs nothing here)
  const late = setInterval(() => { if (Meteor.status().connected && (navigator.onLine === false || isLate())) keepUnanswered() }, KEEP_EVERY_MS)
  const watch = Tracker.autorun(() => {
    const { connected } = Meteor.status()
    // (each try to connect again comes here too, at first more often than the page keeps: the timer goes on)
    if (connected) { clearInterval(timer); timer = null } else timer ??= setInterval(keep, KEEP_EVERY_MS)
    // (the seconds since the last time too, while the page still knows whose they are: the session may have ended meanwhile)
    if (connected) { keep(true); place.connected?.() } else editsOf(key).waits()
  })
  window.addEventListener('pagehide', onHide)
  document.addEventListener('visibilitychange', onHide)
  return () => {
    // the canvas closes inside the app: the last seconds too
    keep(isLate())
    watch.stop()
    clearInterval(timer)
    clearInterval(late)
    unkept(place, false)
    places.delete(key)
    window.removeEventListener('pagehide', onHide)
    document.removeEventListener('visibilitychange', onHide)
  }
}

/**
 * The notes this person took away before the page was drawn: the page never had them, so its undo history can't say so.
 * And those a saved run took away here (tookAway): the history lets go of what someone else removed.
 * The engine names them with every whole slate it sends (onTakenAway), or a page that joins would put them back.
 */
/** Whether this page keeps what a restored version did not take (`patch`) until its person may edit again: then it is offered to them (`back`). */
export const heldForThem = (key, patch, slate = null) => {
  const place = placeOf(key)
  if (!patch || !place.mayWrite || place.mayWrite()) return false
  keepOffer(key, [...place.notKept, patch], slate)
  place.notKept.push(patch)
  return true
}
export const takenAway = key => [...placeOf(key).took]
export const tookAway = (key, ids, slate) => {
  ids.forEach(id => placeOf(key).took.add(id))
  // Where this page joined the room before it heard of the run, it may have put the note back there: it leaves the room, for
  // everyone. (To the room alone: the server has it gone already. Who may only read writes nothing there.)
  const live = liveOf(slate)
  putBackOf(live?.collabMap?.entries?.() ?? [], ids, live?.getClientID?.()).forEach(id => live.writeToRoom({ type: 'onNodeDeleted', data: { id } }, `gone:${id}`))
  bubblesGone(slate, ids)
}
/**
 * The words a Keep of this page's person put on notes, for the room too, where it still says what they replaced (stillOld).
 * To the room alone: the server has them, and every open page draws the run itself. Looked at and written in one step, and only
 * while the room is in hand: without it, a teammate's newer words may be on their way.
 */
export const keptWords = (reworded, slate) => {
  const live = liveOf(slate)
  if (!reworded.length || !live?.synced || !live.collabMap) return
  stillOld(live.collabMap, reworded, live.newestReplacement?.()?.pkg.data?.snapshot)
    .forEach(({ id, now }) => live.writeToRoom({ type: 'onNodeTextChanged', data: { id, text: now } }, `node-text:${id}`))
}

/**
 * A run moved notes this page's person had just moved, before that was saved (`placed`, slate-save-patch.mjs foldRun): the run's
 * place stands, here and on the server, but the live room has theirs, and lays it over the slate for whoever opens it next.
 * The room is told, by the page of the person who made that move, unless a teammate has moved the note since: theirs is newer.
 */
export const placedAgain = (key, placed, slate) => {
  const live = liveOf(slate)
  const nodes = placed.filter(({ id }) => editsOf(key).movedLast(id))
  if (nodes.length && live?.synced && live.collabMap) nodes.forEach((one) => live.writeToRoom({ type: 'onNodesMove', data: { dur: 0, nodes: [one] } }, `placed:${one.id}`))
}

/**
 * Once this slate's live room is drawn, the page asks which of it is older than an agent's edit, and shows what is stored
 * instead (roomCheck.mjs). `ask(values, now)` asks the server, `now`: what is stored of each. What waited here and holds such a value gives it up too, or it would
 * be taken for this person's own and put back (stillMine). `reopen()` asks for the slate as stored. Returns a function that stops.
 */
export function watchRoom(key, slate, ask, reopen) {
  const place = placeOf(key)
  place.asks = (values) => ask(values, true)
  const { done, stop } = checkRoom(slate, {
    exported: () => exportForSave(slate),
    ask,
    drawn: () => dropStrayBubbles(slate, reopen, page => exportForSave(page).nodes ?? []),
    typed: () => editsOf(key).state.own,
    writing: (id, words) => roomWriting(slate, id, words),
    onStored: (values) => { place.entries = place.entries.map(entry => (entry.unchecked ? { ...entry, slate: withValues(entry.slate, values) } : entry)) },
  })
  place.checked = done
  return stop
}

/**
 * Closes a note open for writing (on the canvas, or in a phone's Edit text sheet). Its words are put on the note on this page only: not in the room, nor in a save.
 * A note whose words belong to a board keeps them in `extra`, as notes of their own, each time under a new id.
 */
function closeNote(slate) {
  const extra = []
  const engine = slate?.v2 ?? slate
  const sheet = takePhoneText()
  for (const node of engine?.nodes?.allNodes ?? []) {
    const inline = node?.editor?.isInlineEditing?.()
    if (!inline && (!sheet || node?.options?.id !== sheet.id)) continue
    const text = inline ? node.editor.draft?.()?.text ?? null : sheet.text
    if (inline) node.editor.cancelInline()
    if (text === null || text === (node.options.text || '')) continue
    if (engine.governanceOf?.(node)) extra.push({ options: { id: `${node.options.id}-words-${Math.random().toString(36).slice(2, 10)}`, text, xPos: node.options.xPos, yPos: node.options.yPos, width: node.options.width, height: node.options.height } })
    else {
      liveOf(slate).invoke([{ type: 'onNodeTextChanged', data: { id: node.options.id, text } }])
      extra.touched = { id: node.options.id, text }
    }
  }
  return extra
}
const waitFor = async (test, ms, every = 100) => {
  const end = Date.now() + ms
  while (!test()) { if (Date.now() > end) return false; await new Promise((resolve) => { setTimeout(resolve, every) }) } // eslint-disable-line no-await-in-loop
  return true
}

// A question the server has not answered by then counts as not answered (undefined).
const ANSWER_MS = 5000
const ASK_AGAIN_MS = 15000
// A page waiting to edit asks less and less often, and draws the slate at most twice.
const ASK_AGAIN_MOST_MS = 60000
const DRAW_TRIES = 2
const inTime = (question) => Promise.race([question.catch(() => undefined), new Promise((resolve) => { setTimeout(resolve, ANSWER_MS) })])

/**
 * Gets what this page could not save onto the server while it stays open: after a disconnect, and after a save that
 * failed (`unsavedFailed`), again and again with longer waits (retryWait), until it is taken or clearly refused.
 * It also follows the person's access (accessEnded, accessBack below).
 *   getSlate() the page's slate; save() the page's own save; look() reads the slate from the server
 *   mayWrite() whether this page may change it; tell(what, entries, { kept, access }) says it to the person: 'waiting',
 *   'saved', 'ended' (access: what is left to them, 'comment', 'read' or null; kept: false when this browser keeps nothing),
 *   'unread' (they may edit it, and it could not be read again yet; broken: nor drawn, and the page has stopped trying),
 *   'back' (first: they could not edit it on this page before), 'noroom', 'unmade' (a new slate the server did not make: reason, again())
 *   onLost(answer) they may not edit this slate any more: the page stops editing. Called at once with no answer, then with
 *   what the server opens for them now (null: nothing)
 *   onBack(answer, { first }) they may edit it, again or (first) from now on: called once the slate has been read again and drawn
 *   mayReturn() this page was opened to look at or comment on: when they are made an editor, it becomes one
 *   redraw(slate, { back }) draws this slate in place of what the page holds: the view stays, and undo starts from it
 *   (back: it is what the page showed before a drawing that failed)
 *   onGone(answer) someone who only viewed or commented has no access any more, by the server's answer to look()
 * Returns a function that stops.
 */
export function saveUnsaved(key, { getSlate: pageSlate, save, look, askGone = null, mayWrite, tell, onLost = () => {}, onBack = () => {}, onGone = () => {}, mayReturn = () => false, redraw = null }) {
  const place = placeOf(key)
  const getSlate = openOne(pageSlate)
  let timer = null
  let tries = 0
  let polls = 0
  let told = false
  let stopped = false
  let busy = false
  let asking = false
  let ended = false
  // whether they were told that it ended
  let toldEnded = false
  let mine = []
  // the way back to editing (accessBack): one at a time, however often the role changes meanwhile
  let returning = false
  let askedAgain = false
  let askTimer = null
  let asks = 0
  let draws = 0
  let toldUnread = false
  let toldBroken = false
  // what is this person's own of what the page held before a drawing that failed (not the rest: it gets old meanwhile)
  let heldBefore = null
  // the page as it was put back after such a drawing: what differs from it since was heard from the room
  let putBack = null
  // what the page showed, while it could not be put back
  let notShown = null
  // what the server last said they may do here, unasked (seatSays): 'write', 'read', 'none', or null
  let seat = null
  // what they were writing on a board's card: a card's words go through the board, so these are only offered to keep
  let cards = []
  // whether this browser held what they wrote when they were told that it ended
  let keptThen = false
  // what they wrote (`entries`, off what the page held: `now`), told as one: a card's words with the rest
  const withCards = (now, entries) => (now && cards.length ? [{ ...now, slate: { ...now.slate, nodes: [...now.slate.nodes, ...cards] } }] : entries)
  // a card's words alone, as an entry of their own
  const cardsAlone = (nodes) => {
    const { name } = getSlate()?.options ?? {}
    return { slate: { options: name ? { name } : {}, nodes }, saveBase: saveBaseOf({ options: {}, nodes: [] }), at: Date.now() }
  }
  // the words of a note that was just closed are this person's own
  const theirOwn = ({ touched }) => { if (touched) editsOf(key).mine({ type: 'onNodeTextChanged', data: touched }) }
  // Keeps what they wrote on the slate (`own`), under the name the page's own save of it goes by, and the words of a card beside
  // it: an entry of its own that only adds them, with a name no save of the page goes by. Answers whether all of it is kept.
  const keepOwn = async (userId, slate, own, extra) => {
    const keeps = []
    const keep = (entry) => keeps.push(quietly(deviceSlates.keepPending({ key, userId, access: place.access, loadGuard: engineLoadGuard(), ...fieldsOf(slate), ...entry })))
    // (what others left on the page is in its base already, ownNow)
    if (own && changesContent(own)) keep({ edits: { ...editsOf(key).state, drawn: new Map(), drawnOptions: new Map(), drawnOrder: null }, slate: own.slate, saveBase: own.saveBase, page: PAGE, takes: takesOf(place), ...nameSave(slate, savedJson(slate)) })
    if (extra.length) {
      const exported = exportForSave(slate)
      const saveId = newSaveName()
      keep({ slate: { ...exported, nodes: [...exported.nodes, ...extra] }, saveBase: saveBaseOf(exported), page: `${PAGE}-${saveId}`, saveId })
    }
    return (await Promise.all(keeps)).every(Boolean)
  }
  // the one write of what they wrote until their right to edit ended (closeWriting), also when their session ends meanwhile
  let keeping = null
  const later = (ms) => { clearTimeout(timer); if (!stopped) timer = setTimeout(attempt, ms) } // eslint-disable-line no-use-before-define
  // look(), asked again when no answer comes; undefined when none came at all. `standsOn`: what was put back since that version is answered too
  const looked = async (over, from) => {
    let answer
    for (let asked = 0; asked < 5 && answer === undefined && !over(); asked += 1) {
      if (asked) await new Promise((resolve) => { setTimeout(resolve, 1000 * asked) }) // eslint-disable-line no-await-in-loop
      answer = await inTime(look(from)) // eslint-disable-line no-await-in-loop
    }
    return answer
  }
  const ownNow = (slate, exported) => (slate.saveBase ? ownOnly({ slate: exported, saveBase: ownBaseOf(key, slate, exported), at: Date.now() }, editsOf(key).state) : null)
  const theirsNow = (slate, exported) => ownAt(exported, ownBaseOf(key, slate, exported), editsOf(key).state)
  // What is left to them. With no answer to the question, it is what the server said of itself (`seat`).
  const access = (answer) => {
    if (answer === undefined && seat === 'read') return 'read'
    if (!answer?.slateBase) return null
    return answer.accessLevel === CONSTANTS.slateAccessPermissions.comment.id ? 'comment' : 'read'
  }
  /**
   * This person may not edit the slate any more: the server said so (liveSeat.js), or refused a save. The page stops
   * editing at once, and a note open for writing closes with its words kept. Then they are told, once, with what they
   * wrote that is not saved: theirs only (own-words.mjs). Asked first whether it is so: a slate they may still edit is
   * given back to them, and a server that does not answer is asked again. No answer at all is never taken for no access:
   * then it is what the server said unasked (`role`), and the page goes on asking.
   */
  function accessEnded({ role = null } = {}) {
    if (role) seat = role
    if (stopped || ended) return closing
    ended = true
    editsOf(key).waits()
    toldEnded = false
    closing = closeWriting(role).finally(() => { closing = null })
    return closing
  }
  // accessEnded at work: until it has kept what they wrote and told them, nothing else may lead the page away (noSeat)
  let closing = null
  // the page was led away from the slate (onLost, onGone): it may stay a moment longer, and is not led away again
  let away = false
  const lost = (now) => { away = away || now === null || Boolean(now?.inTrash || now?.checking); onLost(now) }
  async function closeWriting(role) {
    clearTimeout(timer)
    // (their session may end before all this is over)
    const userId = whose(place)
    keeping = null
    const slate = getSlate()
    const extra = closeNote(slate)
    theirOwn(extra)
    // (with those of a moment ago, where the page was still coming back: seatIs)
    cards = [...cards, ...extra]
    // (the words of the field that just closed, by themselves: to be copied in one press)
    const writing = extra.touched?.text ?? extra[0]?.options.text ?? null
    // (theirs as it is now: nothing that is drawn after this moment is in what they are offered, an agent's run neither)
    const theirs = slate?.saveBase && !takenDown(slate) ? theirsNow(slate, exportForSave(slate)) : null
    onLost()
    const answer = await looked(() => stopped || !ended)
    // (given back meanwhile)
    if (stopped || !ended) return
    if (mayEdit(answer) || (answer === undefined && seat !== 'read' && seat !== 'none')) {
      // no word that their role changed, and no answer: the page goes on as it was
      if (!role && answer === undefined) { ended = false; onBack(); return }
      // (not waited for: the page can take a while to come back, and a way off the slate waits for what is done here, wordsKept)
      accessBack() // eslint-disable-line no-use-before-define
      return
    }
    // a save already on its way may still be taken
    await waitFor(() => !savesWaiting(), 3000)
    if (stopped || !ended) return
    const open = slate && !takenDown(slate)
    const now = open && slate.saveBase ? theirs?.(slate.saveBase) ?? null : null
    mine = now && changesContent(now) ? [now] : []
    const wrote = withCards(now, mine)
    let kept = false
    if (userId && wrote.length && !ownerLeft(place)) {
      keeping ??= keepOwn(userId, slate, now, cards)
      kept = await keeping
    }
    // (with the session over, the server's answer was about nobody: what is kept is tried when they sign in again)
    if (userId && whose(place) === userId) await quietly(deviceSlates.refuse(key, userId, 'no right to edit'))
    Object.assign(place, { owes: false })
    unkept(place, false)
    if (stopped || !ended) return
    const left = answer?.inTrash ? 'trash' : access(answer)
    keptThen = kept && hasIndexedDB()
    toldEnded = true
    tell('ended', wrote, { kept: keptThen, access: left, writing })
    if (answer !== undefined || left === null) { lost(answer ?? null); return }
    // view only, by the server's own word: the page stays, and learns the rest (comments too, say) when it is answered
    onLost()
    while (!stopped && ended) {
      await new Promise((resolve) => { setTimeout(resolve, ASK_AGAIN_MS) }) // eslint-disable-line no-await-in-loop
      const heard = await inTime(look()) // eslint-disable-line no-await-in-loop
      if (heard === undefined) continue
      if (stopped || !ended || mayEdit(heard)) return
      if (!heard?.slateBase || heard.inTrash) tell('ended', wrote, { kept: keptThen, access: heard?.inTrash ? 'trash' : null, writing })
      lost(heard)
      return
    }
  }
  // Someone who may only view or comment is told they have no access (seatSays): the page asks what opens for them now, and
  // leaves only when the server answers with no slate. No answer never takes them off it: it is asked again. Someone who could
  // edit a moment ago has their words kept first (accessEnded, still at work then).
  let asksGone = false
  async function noSeat() {
    if (stopped || asksGone) return
    asksGone = true
    const over = () => stopped || away || seat !== 'none'
    try {
      while (closing) await closing.catch(() => {}) // eslint-disable-line no-await-in-loop
      while (!over()) {
        const answer = await looked(over) // eslint-disable-line no-await-in-loop
        if (over()) return
        if (answer !== undefined) {
          if (!answer?.slateBase || answer.inTrash) { away = true; onGone(answer ?? null) }
          return
        }
        await new Promise((resolve) => { setTimeout(resolve, ASK_AGAIN_MS) }) // eslint-disable-line no-await-in-loop
      }
    } finally { asksGone = false }
  }
  /** Whether the live room is joined; what of it is older than an agent's edit is put right first. */
  async function roomRight(slate) {
    const joined = await roomJoined(liveOf(slate))
    if (joined) await inTime(Promise.resolve(place.checked))
    return joined
  }
  /** The server says what they may do here now (seatSays), and the page does not edit. */
  function seatIs(role) {
    seat = role
    // It was coming back to editing, and that ends again before they were told of either: as when it first ended, with their words kept.
    if (role !== 'write' && ended && !toldEnded && !closing) { ended = false; accessEnded({ role }); return }
    if (role === 'none') noSeat()
  }
  // The slate as the server holds it for an editor, drawn with what this page has that the server has not (role-change.mjs).
  async function readAgain(slate, given, edited) {
    let answer = given
    // The room's own word is in what the page holds, once it is joined. Without it the page may be behind: then only
    // what this person wrote goes on.
    const joined = await roomRight(slate)
    stillOpen(slate)
    // (a version put back was drawn here meanwhile: the slate as it was read before that is not drawn over it)
    if (standsOn(answer.slateBase) < standsOn(slate.v2 ?? slate)) answer = await looked(() => stopped, overtakenOn(slate)?.from ?? standsOn(slate.v2 ?? slate))
    if (!answer?.slateBase) throw new Error('The slate could not be read again.')
    stillOpen(slate)
    const again = Boolean(heldBefore)
    const page = notShown ?? exportForSave(slate)
    // (notes that cannot be named one by one: whose they are cannot be told, so nothing is held, and the page counts as it is now)
    if (!again) heldBefore = savePatch(slate.saveBase, page) ? ownNow(slate, page) : null
    const alone = (joined && !again) || !heldBefore ? null : heldBefore
    const shown = alone?.slate ?? page
    // (what others changed in the room a moment ago may not be stored yet: it stays on the page, and stays theirs)
    const heard = joined && !again && slate.saveBase ? heardSince({ slate: page, saveBase: slate.saveBase, edits: stateNow(key, slate) }, answer.slateBase, readUpTo(slate)) : null
    // What a version put back meanwhile changed is as the version has it, also over what others had changed there. What this person had changed there is offered to them.
    const { restored } = answer
    // (what is this person's alone is measured from its own base: what others left on the page is in both, and is not sent as theirs)
    const before = heard?.saveBase ?? alone?.saveBase ?? slate.saveBase
    const base = restored && before ? settledBase(before, shown, restored) : before
    const had = restored && edited && slate.saveBase ? overtakenOn(slate) ?? { before: heldBefore?.slate ?? page, ...ownOn(slate, heldBefore?.slate ?? page) } : null
    const next = slateAgain({ server: answer.slateBase, page: shown, saveBase: base, edited, since: joined && again && putBack && !notShown ? { slate: page, saveBase: putBack } : null })
    try { await redraw(next.slate) } catch (error) {
      stillOpen(slate)
      notShown = page
      await redraw(page, { back: true })
      notShown = null
      stillOpen(slate)
      putBack ??= saveBaseOf(exportForSave(slate))
      throw error
    }
    stillOpen(slate)
    heldBefore = null
    notShown = null
    putBack = null
    Object.assign(slate, { saveBase: next.base(saveBaseOf(exportForSave(slate))), nativeConversationRevision: answer.slateBase.nativeConversationRevision ?? 0, ...(Number.isInteger(answer.slateBase.revision) && { readRevision: answer.slateBase.revision }) })
    if (heard) editsOf(key).drewAgain(slate.saveBase, slate.savedExportAt, slate.savedAnswerAt, restored ? notRestored(heard.kept, restored) : heard.kept)
    // (what a teammate changed here and this reading has otherwise: their save may have been on its way)
    const shownThen = saveBaseOf(page)
    if (heard) behind(key, slate, differing(shownThen, exportForSave(slate)).filter(({ id, path }) => { const theirs = drawnOn(slate)?.others.notes.get(id); return [path, '*', `~${path}`].some((name) => theirs?.[name]) }), ({ id, path }) => checkedOf(shownThen.notes.get(id))[path])
    overtakenDone(slate)
    if (restored) drewRestored(slate, new Set([...restored.notes, ...restored.removed]), restored.complete ? restored.settings : null, had?.at, undefined, restored.last)
    const notKept = had && replacedOf({ ...had, after: exportForSave(slate), what: restored })
    if (notKept) place.notKept.push(notKept)
    return answer
  }
  // They may edit it, and the page does not have it yet; broken: it has stopped trying, said again each time they are made an editor.
  const unread = (broken) => {
    if (stopped || (!broken && (toldUnread || toldEnded))) return
    toldUnread = true
    if (broken) { clearTimeout(askTimer); toldBroken = true }
    const wrote = !mine.length && cards.length ? [cardsAlone(cards)] : withCards(mine[0], mine)
    tell('unread', broken ? wrote : [], { broken, kept: toldEnded && keptThen && Boolean(deviceUserId()) })
  }
  /**
   * They may edit it, again or for the first time on this page. The slate is read again and drawn before the page edits,
   * undoes or saves anything: until then it stays as it was, and with no answer it goes on asking. What it still shows of
   * theirs is saved and shared, once.
   */
  async function accessBack() {
    const same = seat === 'write'
    seat = 'write'
    // (it could not be drawn, and they were told to reload the page: again when they are made an editor again, not when the same is said twice)
    if (draws >= DRAW_TRIES) { if (!same || !toldBroken) unread(true); return }
    if (returning) { askedAgain = true; return }
    returning = true
    clearTimeout(askTimer)
    try {
      do { askedAgain = false; await comeBack() } while (askedAgain && !stopped && seat === 'write' && !mayWrite()) // eslint-disable-line no-await-in-loop, no-use-before-define
    } finally { returning = false }
  }
  async function comeBack() {
    const first = !ended && Boolean(mayReturn())
    if (stopped || !(ended || first)) return
    // (somebody else signed in here since: the page opens again as them, and nothing on it is saved as theirs)
    const over = () => stopped || seat !== 'write' || notTheirs(place)
    const again = () => {
      clearTimeout(askTimer)
      askTimer = setTimeout(() => { if (!over()) accessBack() }, Math.min(ASK_AGAIN_MOST_MS, ASK_AGAIN_MS * 2 ** asks))
      asks += 1
    }
    const slate = getSlate()
    if (!slate) { again(); return }
    // (someone signing in: who they are is settled first)
    await waitFor(() => over() || !Meteor.loggingIn(), 10000)
    // (the room gives its new token a moment, and what was written meanwhile; without one there is only the save)
    await waitFor(() => over() || !liveOf(slate)?.isReadOnlyRole?.(), 10000)
    await waitFor(() => over() || !liveOf(slate)?.isCollabConnected || liveOf(slate).isCollabConnected(), 5000)
    // (a save of theirs on its way: its answer would say the server holds the page as it was then, over what is read here)
    let answer = over() || !await waitFor(() => over() || !savesWaiting(), 10000) ? undefined : await looked(over, overtakenOn(slate)?.from ?? standsOn(slate.v2 ?? slate))
    if (over()) return
    if (answer === undefined) { unread(false); again(); return }
    if (!mayEdit(answer)) return
    if (!ended && !mayReturn()) return
    // (taken down meanwhile: nothing is read off it, and the page asks again)
    if (takenDown(slate)) { again(); return }
    // (their unsaved words, before anything is drawn: offered to them if it cannot be)
    if (!first && !mine.length && !heldBefore) { const now = ownNow(slate, exportForSave(slate)); if (now && changesContent(now)) mine = [now] }
    try { if (redraw) answer = await inTurn(slate, () => readAgain(slate, answer, !first)) } catch (error) {
      if (error?.error === SLATE_CLOSED) { if (!over()) again(); return }
      console.warn('The slate could not be drawn again:', error?.message ?? error) // eslint-disable-line no-console
      draws += 1
      if (over()) return
      if (draws < DRAW_TRIES) again(); else unread(true)
      return
    }
    draws = 0
    asks = 0
    if (over()) return
    if (place.access) place.access = 'edit'
    onBack(answer, { first })
    ended = false
    const sayBack = toldEnded || toldUnread || first
    toldUnread = false
    const waiting = mine
    mine = []
    if (waiting.length) {
      takenBy(waiting).forEach(id => place.took.add(id))
      await roomJoined(liveOf(slate))
      if (stopped || !slate || takenDown(slate)) return
      await inTurn(slate, () => replaceInOwnStep(slate.v2 ?? slate, exportForSave(slate), 'offline-changes', takenAway(key)))
      try { stillOpen(slate); if (changedSince(slate.saveBase, exportForSave(slate))) await save() } catch (error) { place.owes = true; await failed(error); return } // eslint-disable-line no-use-before-define
    }
    const written = cards
    cards = []
    // (what this page kept of it, a card's words too, no longer waits. What a version replaced does, until its person has used or closed that notice)
    const userId = deviceUserId()
    if (userId && (waiting.length || written.length)) {
      for (const entry of (await quietly(deviceSlates.waits(key, userId))) ?? []) if (entry.refused && entry.refused.reason !== RESTORED && ofThisPage(entry)) await quietly(deviceSlates.taken(entry)) // eslint-disable-line no-await-in-loop
    }
    if (!sayBack && !written.length) return
    const notKept = place.notKept.splice(0)
    tell('back', written.length ? [cardsAlone(written)] : [], { saved: waiting.length > 0 && !written.length, ...(first && { first }), ...(notKept.length && { notKept, slate }) })
  }
  /** A new slate the server did not make: said with its reason, a way to try again, and what is on it to download. */
  function unmade(error) {
    const slate = getSlate()
    if (!slate || slate.saveBase || !refusalOf(error)) return false
    if (!stopped) tell('unmade', [{ slate: exportForSave(slate), saveBase: saveBaseOf({ options: {}, nodes: [] }), at: Date.now() }], { reason: refusalOf(error), again: () => { place.owes = true; later(0) } })
    return true
  }
  // A save was refused while nothing else waited. The server says whether they may still edit: if they may (a teammate's
  // drawing was kept meanwhile), the page's own notice takes it from there, or the save is tried again.
  async function refused(error) {
    if (unmade(error)) return
    const now = holds() // eslint-disable-line no-use-before-define
    if (stopped || asking || ended || !now || !changesContent(now)) return
    asking = true
    try {
      const slate = getSlate()
      const userId = deviceUserId()
      const answer = await look().catch(() => undefined)
      if (stopped || ended || deviceUserId() !== userId || Meteor.loggingIn()) return
      // no answer: the save is tried again, and the question with it
      if (answer === undefined) { place.owes = true; await failed(error); return } // eslint-disable-line no-use-before-define
      if (!mayEdit(answer)) { await accessEnded(); return }
      if ((answer.slateBase.nativeConversationRevision ?? 0) !== (slate.nativeConversationRevision ?? 0)) return
      place.owes = true
      await failed(error) // eslint-disable-line no-use-before-define
    } finally { asking = false }
  }
  async function failed(error) {
    if (error?.error === SLATE_CLOSED) { later(1000); return }
    tries += 1
    const userId = deviceUserId()
    const slate = getSlate()
    if (stopped || ended || !slate) return
    if (unmade(error)) { place.owes = false; return }
    if (userId) await place.keep?.(true)
    if (refusalOf(error)) {
      const now = await look().catch(() => undefined)
      // no answer, or the session ended: nothing is known about the slate
      if (now !== undefined && deviceUserId() === userId && !Meteor.loggingIn()) {
        if (!mayEdit(now)) {
          await accessEnded()
          return
        }
        // A teammate's drawing was kept meanwhile and the page says so: these changes are saved when it is loaded again.
        if ((now.slateBase.nativeConversationRevision ?? 0) !== (slate.nativeConversationRevision ?? 0)) return
      }
    }
    if (tries === 2 && !told) { told = true; tell('waiting', [], { kept: Boolean(userId) }) }
    later(retryWait(tries, error))
  }
  async function attempt() {
    const slate = getSlate()
    if (slate && !slate.saveBase) { await firstSave(); return } // eslint-disable-line no-use-before-define
    if (stopped || ended || busy || !place.owes || (!place.settled && !place.drawn) || !slate?.saveBase || !Meteor.status().connected || !mayWrite() || notTheirs(place)) return
    const userId = deviceUserId()
    if (Meteor.loggingIn() || savesWaiting()) { later(1000); return }
    busy = true
    const { turn } = place
    const at = Date.now()
    try {
      // (this sends the whole slate into the room)
      const joined = place.settled || await roomRight(slate)
      if (stopped) return
      stillOpen(slate)
      if (joined && !place.settled) {
        const entries = [...place.entries.map(entry => ({ ...entry, drawn: place.drawn ?? undefined })), ...(place.now ? [leftToThem(place.now)] : [])]
        await inTurn(slate, async () => {
          const doc = stillMine(exportForSave(slate), entries, { deleted: goneFrom([...(liveOf(slate)?.collabMap?.values?.() ?? [])]) })
          if (doc) await replaceInOwnStep(slate.v2 ?? slate, doc, 'offline-changes', takenAway(key))
        })
        place.settled = true
      }
      stillOpen(slate)
      const exported = exportForSave(slate)
      if (!joined) beforeRoom(key, place, slate, exported)
      // (what a teammate wrote before the connection went is theirs to change since: it is not sent as this person's)
      if (changedSince(ownBaseOf(key, slate, exported), exported)) await save()
      else if (joined && leftBehind(key, slate, exported)) {
        if (!place.passAt) { place.passAt = Date.now() + PASS_AFTER; later(PASS_AFTER); return }
        if (Date.now() < place.passAt) { later(place.passAt - Date.now()); return }
        place.passing = true
        try { await save() } finally { place.passing = false }
      }
      place.passAt = null
      tries = 0
      if (told) { told = false; tell('saved') }
      unkept(place, false)
      // (until the room is joined nothing is let go: it may still put back what was there before)
      if (place.settled && place.turn === turn) {
        if (userId) await quietly(deviceSlates.saved({ key, userId, slate: exported, at, page: PAGE, takes: takesOf(place) }))
        Object.assign(place, { entries: [], now: null, owes: false })
      } else {
        later(joined ? 1000 : Math.min(30000, 500 * 1.3 ** polls))
        polls += 1
      }
    } catch (error) {
      await failed(error)
    } finally { busy = false }
  }
  // A new slate the server has not made yet: its save is its first (nothing of it is held anywhere else).
  async function firstSave() {
    if (stopped || ended || busy || !place.owes || !Meteor.status().connected || !mayWrite() || notTheirs(place)) return
    if (Meteor.loggingIn() || savesWaiting()) { later(1000); return }
    busy = true
    try {
      await save()
      tries = 0
      place.owes = false
      unkept(place, false)
      if (told) { told = false; tell('saved') }
    } catch (error) { unkept(place, true); await failed(error) } finally { busy = false }
  }
  // The server ended this person's session (signed out everywhere): what they wrote here waits in this browser for them,
  // a note open for writing too, and is saved when they sign in again. Their own Sign out asks first instead.
  // The tab loads again right after (ui/sso/sso.jsx), and waits for this.
  let person = null
  // one write for the session that ended: a second call (Sign out's page, askIfGone) waits for the same one
  let ending = null
  async function keepLastWords() {
    const userId = person && place.member && place.owner && person !== place.owner ? place.owner : person
    person = null
    const slate = getSlate()
    // (their right to edit is just ending, and they were not told yet: the note is closed, and its words are still to be kept)
    const closes = ended && !toldEnded && Boolean(closing) && !takenDown(slate)
    if (!userId || stopped || signingOut() || leftHere(userId) || ownerLeft(place) || !slate?.saveBase || !(closes || (!ended && mayWrite()))) return
    if (closes && keeping) { await keeping; return }
    const extra = closes ? cards : closeNote(slate)
    theirOwn(extra)
    const own = ownNow(slate, exportForSave(slate))
    const write = keepOwn(userId, slate, own, extra)
    if (closes) keeping = write
    await write
  }
  function sessionEnded() {
    if (!ending) ending = keepLastWords()
    return ending
  }
  const session = Tracker.autorun(() => {
    const now = Meteor.userId()
    // (a member's page, and somebody else signed in since: what is on it waits for that member, and the page opens again as
    // the person who is here, so nothing either of them does goes under the other's name)
    if (now && notTheirs(place)) Tracker.nonreactive(() => { person ??= place.owner; within1s(sessionEnded()).finally(() => window.location.reload()) })
    else if (now) { person = now; ending = null }
    else if (person && !Meteor.loggingIn()) Tracker.nonreactive(() => { sessionEnded() })
  })
  // A save of this page was stored over what a teammate had changed while it was on its way: nobody else says theirs again.
  let overTimer
  let againTimer
  const saved = (slate) => {
    if (!slate.saveBase) return
    stateNow(key, slate)
    if (!editsOf(key).wentOver()) return
    clearTimeout(overTimer)
    overTimer = setTimeout(() => {
      if (stopped || ended || place.owes || takenDown(slate) || getSlate() !== slate || !mayWrite() || notTheirs(place) || !Meteor.status().connected) return
      save().catch(error => console.warn('This slate was not saved.', error?.error ?? error)) // eslint-disable-line no-console
    }, 500)
  }
  // After a disconnect, not all pages at once; a slate just drawn, as soon as its room is there (settle), unless the
  // server could not take its changes a moment ago.
  // Words of theirs the server could not take (own-words.mjs wordsLeft): told once, to copy or download.
  const left = (nodes) => {
    if (stopped) return
    const { name } = getSlate()?.options ?? {}
    tell('refused', !nodes.length ? [] : [{ slate: { options: name ? { name } : {}, nodes }, saveBase: saveBaseOf({ options: {}, nodes: [] }), at: Date.now() }], { why: nodes.length ? 'left' : 'went', kept: false, putBack: nodes.length && gone(nodes).length === nodes.length ? () => asTheyWere(nodes) : null })
  }
  // The server left something out of its answer for its size: the slate is read for it.
  // One more save in a while, for what the last one could not do yet. Without a connection, once there is one.
  const again = (slate, ms) => {
    clearTimeout(againTimer)
    againTimer = setTimeout(() => {
      if (stopped || ended || takenDown(slate) || getSlate() !== slate || !mayWrite() || notTheirs(place)) return
      if (place.owes || !Meteor.status().connected) { again(slate, ms); return }
      save().catch(error => console.warn('This slate was not saved.', error?.error ?? error)) // eslint-disable-line no-console
    }, ms)
  }
  // What a teammate changed that may not have been saved: this page shows what the slate has, and its person is asked once, on the
  // first page of this browser that knows of it. Used, it is this person's own change from there.
  const redrawn = (page, values) => withValues(page, values.map(({ id, path, was }) => ({ id, path, value: was })))
  const drawnAs = (slate, values, holds) => {
    const notes = new Map(exportForSave(slate).nodes.map(note => [note?.options?.id, propertiesOf(note)]))
    return values.filter(one => notes.has(one.id) && (notes.get(one.id)[one.path] ?? 'null') === one[holds])
  }
  const whenFree = (slate, run, gone = () => {}) => {
    if (stopped || ended || !slate || takenDown(slate) || getSlate() !== slate) { gone(); return }
    if (!mayWrite() || !slate.saveBase || !place.settled || hasOwnQuestion(key) || dialogOpen() || inHand(slate.v2 ?? slate)) { setTimeout(() => whenFree(getSlate(), run, gone), 1000); return }
    run(slate)
  }
  const use = (values) => whenFree(getSlate(), async (slate) => {
    const goes = drawnAs(slate, values, 'was')
    if (!goes.length) { tell('usedNone', []); return }
    editsOf(key).takesOver(goes, slate.saveBase)
    await replaceInOwnStep(slate.v2 ?? slate, withValues(exportForSave(slate), goes), 'offline-changes')
    if (!stopped && Meteor.status().connected) await save().catch(error => failed(error)) // eslint-disable-line no-use-before-define
  })
  const offer = (values) => {
    place.over = [...place.over ?? [], ...values]
    whenFree(getSlate(), async (slate) => {
      const all = place.over
      place.over = []
      const drawnHere = drawnAs(slate, all, 'value')
      const engine = slate.v2 ?? slate
      if (drawnHere.length) await engine.othersChange(() => engine.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(redrawn(exportForSave(slate), drawnHere)) } }))
      const asks = notAskedYet(drawnAs(slate, all, 'was'), one => JSON.stringify([key, one.id, one.path, one.value]))
      if (asks.length) tell('theirs', [], { values: asks, use: () => use(asks) })
    })
  }
  // Notes with words that went, as they were: written into the note again, or the whole note put back where it is gone. This person's own step.
  const notesHere = () => new Map((getSlate() ? exportForSave(getSlate()).nodes : []).map(note => [note?.options?.id, note]))
  const gone = (notes) => { const here = notesHere(); return notes.filter(({ options }) => options.xPos !== undefined && !here.has(options.id)) }
  const asTheyWere = (notes, done = () => {}, cannot = () => {}) => whenFree(getSlate(), async (slate) => {
    const [here, lost] = [notesHere(), gone(notes)]
    const values = notes.filter(({ options }) => here.has(options.id)).map(({ options }) => ({ id: options.id, path: 'options.text', value: JSON.stringify(options.text), was: propertiesOf(here.get(options.id))['options.text'] ?? 'null' }))
    editsOf(key).takesOver(values, slate.saveBase)
    const page = withValues(exportForSave(slate), values)
    const back = new Set(lost.map(({ options }) => options.id))
    await replaceInOwnStep(slate.v2 ?? slate, { ...page, nodes: [...page.nodes, ...lost.map(note => withoutLinesTo(note, id => !here.has(id) && !back.has(id)))] }, 'offline-changes')
    done()
    if (!stopped && Meteor.status().connected) await save().catch(error => failed(error)) // eslint-disable-line no-use-before-define
  }, cannot)
  // `mine`: they are this person's. Once they have written on in that note, or it holds the words again, there is nothing to ask.
  // Where nobody else has these words (`kept`: Versions has them for whoever wrote them), this tab holds them until they are answered, and
  // the browser asks before it closes the page.
  // `again`: the name this tab held them under, for those asked before a reload.
  // `late`: they may be back at once, so it waits a moment.
  const replaced = (notes, mine = false, kept = false, again = null, late = false) => {
    if (!notes.length) return
    const waits = again ?? `waits ${Random.id()}`
    const free = () => { if (offered.delete(notes)) askBeforeLeaving() }
    if (!kept) { if (!again) hold(key, waits, notes, mine); offered.add(notes); askBeforeLeaving() }
    const asks = () => whenFree(getSlate(), (slate) => { free(); if (!kept) letGoHere(key, waits); ask(slate, notes, mine, kept, again) }, free)
    // (a note that just went may be back at once: whoever deleted it had to wait, and it stays for these words)
    if (late || (mine && !again && getSlate() && gone(notes).length)) setTimeout(asks, BACK_MS); else asks()
  }
  // what the notes of these words say now
  const sayNow = (words) => { const here = notesHere(); return [...new Set(words.map(({ options }) => options.id))].filter((id) => here.has(id)).map((id) => here.get(id).options.text ?? '') }
  const ask = (slate, notes, mine, kept, again) => {
    const here = notesHere()
    const { own } = stateNow(key, slate)
    const shows = ({ options }) => String(here.get(options.id)?.options?.text ?? '').includes(options.text)
    // (on their note after all: where they are lost from now on, that is asked)
    if (mine) notes.filter(shows).forEach(({ options: { id, text } }) => slate.saidAgain?.(id, text))
    const lost = ({ options }) => !shows({ options }) && !(mine && own.has(options.id) && own.get(options.id) !== options.text)
    const fresh = notAskedYet(notes.filter(lost), askedOf(key))
    const asks = again ? notes.filter(lost) : fresh
    if (!asks.length) return
    if (mine) sayOffered(slate, asks.map(note => [note.options.id, saidOf(note)]))
    const question = questionOf(key, asks, mine, kept)
    if (mine && askGone && Meteor.userId()) question.done = (texts) => { if (texts.length) askGone({ said: texts.map(({ note: { options: { id, text } } }) => [id, printOf(text)]) })?.catch?.(() => {}) }
    const say = (words) => tell('replaced', [], { ...question.now(), question, now: sayNow(words), went: gone(words).length === words.length, use: (some = words, atOnce = false) => {
      if (atOnce && !mayWrite()) return false
      some.forEach(({ options: { id, text } }) => { slate.saidAgain?.(id, text); if (mine) gaveWords(slate, id, text) })
      asTheyWere(some, undefined, () => hold(key, `waits ${Random.id()}`, some, mine))
      return true
    } })
    say(asks)
    if (!question.watched) { question.watched = true; standsAgain(question, say) }
  }
  // Words it asks about are on their note again, here and as stored, and stay there (a live room that began anew brought them back): they
  // go from the question by themselves, and it with the last of them. Where they are replaced once more, it is asked once more.
  const standsAgain = (question, say, stood = new Set()) => setTimeout(() => {
    if (stopped || !question.texts.length) return
    const base = getSlate()?.saveBase?.notes
    const here = new Map((getSlate()?.nodes.allNodes ?? []).map((note) => [note.options.id, note]))
    const stands = question.texts.filter(({ note: { options: { id, text } } }) => String(here.get(id)?.options?.text ?? '').includes(text) && storedText(base?.get(id)).includes(text))
    const stay = stands.filter(({ id }) => stood.has(id))
    forgetAsked(stay.map(({ note }) => askedOf(key)(note)))
    stay.forEach(({ id }) => question.answered(id))
    if (!question.texts.length) { tell('stands', [], { about: question.about }); return }
    if (stay.length) say(question.now().notes)
    standsAgain(question, say, new Set(stands.map(({ id }) => id)))
  }, STANDS_MS)
  const inFull = async (slate, take) => {
    const answer = await looked(() => stopped || getSlate() !== slate)
    if (answer?.slateBase && !stopped && getSlate() === slate) take(answer.slateBase)
  }
  Object.assign(place, { left, replaced, asTheyWere, offer, later: again, inFull, saved, mayWrite, tell, failed, refused, accessEnded, accessBack, seatIs, closing: () => closing, connected: () => later(500 + 2500 * Math.random()), drew: () => later(place.entries.some(entry => !entry.sent) ? 1500 : 300), sendAgain: () => { place.owes = true; later(0) } })
  if (place.over?.length) offer([])
  // (words of others that a change kept here went over as it was sent later: this person's page never showed them)
  place.wentOver = () => { const [slate, notes] = [getSlate(), place.went ?? []]; if (stopped || !slate || !notes.length) return; place.went = []; for (const [words, kept] of notes) if (slate.wentOver) slate.wentOver(words, kept); else replaced(words, false, keptAll(words, kept)) }
  place.wentOver()
  // (words of this person's that went while no page of theirs heard of it: the server has them, in Versions)
  place.wordsGone = () => {
    if (stopped || !place.gone?.length) return
    if (!getSlate()) { setTimeout(() => place.wordsGone?.(), 1000); return }
    const notes = place.gone.map(({ id, text }) => ({ options: { id, text } }))
    place.gone = []
    replaced(notes, true, true)
  }
  place.wordsGone()
  // A teammate's words came over theirs at once: whether that was read first the page of that teammate says, unless its line went
  let asksSoon = null
  place.askGone = (turn = 0) => {
    if (!askGone || asksSoon || !Meteor.userId()) return
    asksSoon = setTimeout(async () => {
      asksSoon = null
      if (stopped || !mayWrite()) return
      let words = null
      try { words = (await askGone())?.wordsGone } catch { /* the next opening says it */ }
      if (words?.length) wordsWent(key, words)
      else if (!stopped && turn + 1 < ASK_GONE_MS.length) place.askGone?.(turn + 1)
    }, ASK_GONE_MS[turn])
  }
  // (an undo that waited, and that somebody else's change stands in place of now)
  place.undoSaid = () => {
    if (place.undoLeft && !stopped) { place.undoLeft = false; tell('undoLeft', []) }
    if (place.stayed && !stopped) { place.stayed = false; tell('stayed', []) }
  }
  place.undoSaid()
  // (asked before a reload of this tab, and not answered)
  const askAgain = () => {
    const held = stopped ? [] : heldHere(key)
    if (held.length && !getSlate()) setTimeout(askAgain, 1000)
    else held.filter(({ of }) => (of ?? null) === whoseWords(key)).forEach(({ about, notes, mine }) => replaced(notes, mine === true, false, about))
  }
  askAgain()
  if (place.owes) later(500)
  const holds = () => { const slate = getSlate(); return slate?.saveBase && mayWrite() ? { saveBase: slate.saveBase, slate: exportForSave(slate) } : null }
  const page = {
    key,
    slate: getSlate,
    /** Whether this page holds a change of its person's that the server has not. */
    changed() { const now = holds(); return Boolean(now && changesContent(now)) },
    /** Save it now, once. */
    async save() {
      const now = holds()
      if (!now) return
      const at = Date.now()
      if (changedSince(now.saveBase, now.slate)) await save()
      await deviceSlates.saved({ key, userId: deviceUserId(), slate: now.slate, at, page: PAGE, takes: place.settled ? takesOf(place) : [] })
    },
    sessionEnded,
    /** The person let the changes go: the browser asks nothing when the page closes. */
    letGo() { stopped = true; clearTimeout(timer); unkept(place, false) },
  }
  setOpenPage(page)
  return () => {
    if (getOpenPage() === page) setOpenPage(null)
    session.stop()
    stopped = true
    clearTimeout(timer)
    clearTimeout(askTimer)
    clearTimeout(overTimer)
    clearTimeout(againTimer)
    Object.assign(place, { gone: null, wordsGone: null, askGone: null, offer: null, replaced: null, later: null, saved: null, mayWrite: null, tell: null, failed: null, refused: null, accessEnded: null, accessBack: null, seatIs: null, closing: null, connected: null, drew: null, sendAgain: null })
  }
}

/**
 * The slate has been drawn (`slateBase`), with the changes kept under `names` on it: what it opened with is seen to the end
 * (saved, settled with the room).
 */
export function unsavedDrawn(key, slate, slateBase, names = []) {
  const place = places.get(key)
  if (!place || place.settled) return
  place.drawn = JSON.parse(JSON.stringify({ nodes: slateBase.nodes ?? [], options: slateBase.options ?? {} }))
  if (slate) drewSaves(slate, names)
  place.drew?.()
}

/** Every change of this person's that waits in this browser is sent now, once each (Sign out). What cannot be sent stays. */
export async function sendAllKept() {
  await getOpenPage()?.save()
  for (const key of await deviceSlates.waitingFor(deviceUserId())) {
    const open = () => Meteor.callAsync(CONSTANTS.methods.slates.open, { shareId: key })
    const opened = await open() // eslint-disable-line no-await-in-loop
    // (the open page has just saved what waited for its slate: only what got there is let go)
    if (key === getOpenPage()?.key) await letTakenGo(key, opened) // eslint-disable-line no-await-in-loop
    else if (opened?.slateBase) await sendKept(key, opened.slateBase.nativeConversationRevision, { opened, open }) // eslint-disable-line no-await-in-loop
  }
}

/** A save of this page failed: it is kept and tried again. Refused while nothing here waited: the person is told if they may not edit any more. */
export function unsavedFailed(key, error) {
  const place = places.get(key)
  if (!place?.failed || error?.error === SLATE_CLOSED) return
  if (refusalOf(error) && !place.owes) { place.refused(error); return }
  place.owes = true
  place.failed(error)
}

/** Something on this page is not saved, and no change of its person's will send it: what differs from the stored slate is saved now. */
export const saveLeft = (key) => places.get(key)?.sendAgain?.()

/** When what the person wrote here is kept and they are told, if their right to edit is just ending: a way off the slate waits for it. */
export const wordsKept = async (key) => { await places.get(key)?.closing?.()?.catch(() => {}) }

/** The server says what this person may do in the open slate now (liveSeat.js): 'write', 'read' or 'none'. */
export function seatSays(key, role) {
  const place = places.get(key)
  // a session that ended, or is still being picked up after a disconnect, says nothing about the slate
  if (role !== 'write' && (Meteor.loggingIn() || deviceUserId() !== Meteor.userId())) return
  if (role === 'write') place?.accessBack?.()
  else if (role === 'read' || role === 'none') {
    if (place?.mayWrite?.()) place.accessEnded?.({ role })
    else place?.seatIs?.(role)
  }
}

// What a version put back replaced of this page's person is on no other page, and in no version: it is kept on this device too,
// with what waits, until they have put it back or closed the offer. `place.offer` names it from the save the server left it
// out of (the page may not have drawn that version yet) to the notice that offers it.
const keptOnDevice = (place, work) => { place.offers = (place.offers ?? Promise.resolve()).then(() => quietly(work())); return place.offers } // eslint-disable-line no-param-reassign
const mayKeep = place => Boolean(place?.access && whose(place) && !ownerLeft(place))
whenLeftOut((key, { slate, saveBase, notTaken }) => {
  const place = places.get(key)
  if (!mayKeep(place)) return
  place.offer ??= newSaveName()
  const entry = { key, userId: whose(place), id: place.offer, page: PAGE, access: place.access, edits: structuredClone(editsOf(key).state), early: true, ...onlyNotTaken({ slate, saveBase }, notTaken) }
  keptOnDevice(place, () => deviceSlates.offer(entry))
})
/** Keeps these patches of a slate, as one offer. Answers its name. */
function keepOffer(key, patches, slate) {
  const place = placeOf(key)
  place.offer ??= newSaveName()
  const id = place.offer
  if (slate && !takenDown(slate) && mayKeep(place)) {
    const now = exportForSave(slate)
    const entry = { key, userId: whose(place), id, page: PAGE, access: place.access, saveBase: saveBaseOf(now), slate: patches.reduce(withMine, now) }
    keptOnDevice(place, () => deviceSlates.offer(entry))
  }
  return id
}
/** A version is drawn, and there is nothing of theirs to offer: what was kept before that goes. */
export function nothingToOffer(key) {
  const place = placeOf(key)
  const id = place.offer
  // (something from an earlier one is held until they may edit again: heldForThem)
  if (place.notKept.length) return
  place.offer = null
  if (id) keptOnDevice(place, () => deviceSlates.letGo(key, whose(place), id))
}
/**
 * The notice that offers to put back what a version replaced of theirs (`notKept`: patches). The browser asks before it closes the page
 * while it is open. `slate`: the open one; `id`: what it is kept under already, for one from before a reload. It is put on the
 * slate as that is when they press. `also`: one more way on, which does not answer the offer.
 */
export function backOffer(key, notKept, { slate = null, id = null, show = () => {}, open = () => {}, also = null, notesBack = false } = {}) {
  const patches = [notKept].flat()
  const place = placeOf(key)
  const userId = whose(place)
  const name = id ?? keepOffer(key, patches, slate)
  if (!id) place.offer = null
  const about = `offer ${name}`
  let pressed = false
  const asks = () => { offered.add(about); askBeforeLeaving() }
  const settled = () => { offered.delete(about); askBeforeLeaving(); keptOnDevice(place, () => deviceSlates.letGo(key, userId, name)) }
  const again = (more = {}) => { asks(); show({ ...notice, ...more }) } // eslint-disable-line no-use-before-define
  // (the page may have drawn the slate anew since, or left it)
  const here = () => { const page = getOpenPage(); const one = page ? page.key === key && page.slate() : slate; return one && !takenDown(one) ? one : null }
  const notice = {
    ...restoredNotice(patches, slate, whoseWords(key), notesBack), about,
    // (a button closes the notice first, and does its work then)
    onClose: () => { pressed = false; Promise.resolve().then(() => { if (!pressed) settled() }) },
    action: { label: 'Put mine back', run: async () => {
      pressed = true
      const on = here()
      if (!on) { again(); open(key); return }
      if (places.get(key)?.mayWrite?.() === false) { again({ line2: 'You can only view this slate now, so what you changed can\'t be put back.' }); return }
      try { await putMineBack(on, patches) } catch (error) {
        console.warn('What a version replaced was not put back.', error?.message ?? error) // eslint-disable-line no-console
        again({ line2: 'What you changed could not be put back. Try again.' })
        return
      }
      settled()
    } },
    ...(also && { also: { label: also.label, run: () => { pressed = true; also.run(); again({ also: undefined }) } } }),
  }
  asks()
  return notice
}
/** What was offered before a reload, or replaced while they were away (sendKept `restored`): the same notices again. */
export const keptOffers = (key, entries, ways) => entries.map(entry => backOffer(key, savePatch(entry.saveBase, entry.slate), { ...ways, id: entry.saveId }))

const NOTICE = Object.freeze({
  undoLeft: { severity: 'info', text: THEIRS_SENTENCE },
  stayed: { severity: 'info', text: STAYED_SENTENCE },
  usedNone: { severity: 'info', text: 'Someone has changed that since, so it stays as it is.' },
  waiting: { severity: 'warning', text: 'Your latest changes are not saved yet.', line2: 'They are kept in this browser, and Slatebox keeps trying.' },
  saved: { severity: 'success', text: 'All changes saved.' },
  noroom: { severity: 'warning', autoHide: 60000, text: 'This browser has no room to keep your changes.', line2: 'Leave this page open until you are back online, so they can be saved.' },
})
/** A new slate its project did not take (only an editor may add slates there): where it is instead. */
export const placedHereNotice = () => ({ visible: true, severity: 'info', autoHide: 30000,
  text: 'This slate is in My slates.', line2: 'Only an editor of the project can add slates to it. Ask its owner to make you one, then move the slate there.' })

const ENDED = Object.freeze({
  read: 'You can now only view this slate.',
  comment: 'You can now only view this slate and comment on it.',
  gone: 'You no longer have access to this slate.',
  trash: 'This slate is in the trash.',
})
const UNREAD = Object.freeze({
  waiting: { text: 'You were given edit access to this slate.', line2: 'It is view only until the server answers. Slatebox keeps trying.' },
  broken: { text: 'This slate could not be opened for editing.', line2: 'It stays view only here until you reload the page.' },
})
const THEIRS = Object.freeze({ text: 'A teammate changed this before you went offline, and it may not have been saved. Use it or leave it.' })
const theirsIn = (values) => {
  const words = values.find(({ path, value }) => path === 'options.text' && value !== 'null')
  if (!words) return new Set(values.map(({ id }) => id)).size > 1 ? 'They moved or restyled some notes.' : 'They moved or restyled a note.'
  const said = String(JSON.parse(words.value)).replace(/\s+/g, ' ').trim()
  return said ? `They wrote: “${said.length > 80 ? `${said.slice(0, 79)}…` : said}”` : 'They emptied a note.'
}
const saidIn = (text) => { const said = String(text).replace(/\s+/g, ' ').trim(); return `“${said.length > 80 ? `${said.slice(0, 79)}…` : said}”` }
// Someone else's words may be in Versions too, for them: only then the question leaves by itself. Words held nowhere else stay until
// they are answered, and this tab has them again after a reload (offered-here.mjs; not a guest's: the next one here may be somebody else).
const LEAVES_MS = 20000
const LISTED = 5
const hold = (key, about, notes, mine) => { const place = placeOf(key); const of = whoseWords(key); if (of && !ownerLeft(place) && !notTheirs(place)) holdHere({ key, of, about, notes, mine }) }
// The questions about replaced words that wait for an answer, by slate. A note written over again before that: one question, with every text of
// it, oldest first (what a later one holds already is said once).
const questions = new Map()
let asked = 0
function questionOf(key, notes, mine, kept) {
  const open = questions.get(key) ?? []
  const of = whoseWords(key)
  const same = open.find((one) => one.mine === mine && one.of === of && one.texts.some(({ note }) => notes.some(({ options }) => options.id === note.options.id)))
  const question = same ?? { mine, of, texts: [], about: `words ${mine ? 'mine' : 'theirs'} ${Random.id()}` }
  const all = [...question.texts, ...notes.map((note) => ({ note, kept, id: asked += 1 }))]
  question.texts = all.filter(({ note }, i) => !all.slice(i + 1).some((later) => later.note.options.id === note.options.id && String(later.note.options.text).includes(note.options.text)))
  if (same) return same
  question.opens = (texts) => { question.texts = texts; questions.set(key, [...(questions.get(key) ?? []).filter((one) => one !== question), question]) }
  question.opens(question.texts)
  question.now = () => ({ notes: question.texts.map(({ note }) => note), mine, inVersions: question.texts.every((one) => one.kept) })
  question.holds = () => hold(key, question.about, question.now().notes, mine)
  // `done`: what this person has answered about their own words, so that no other browser asks (ask)
  question.over = () => {
    question.done?.(question.texts)
    question.texts = []
    questions.set(key, (questions.get(key) ?? []).filter((one) => one !== question))
    offered.delete(question.about)
    letGoHere(key, question.about)
    askBeforeLeaving()
  }
  // → whether nothing is left to answer
  question.answered = (id) => {
    question.done?.(question.texts.filter((one) => one.id === id))
    question.texts = question.texts.filter((one) => one.id !== id)
    if (!question.texts.length) question.over()
    else if (offered.has(question.about)) question.holds()
    return !question.texts.length
  }
  return question
}
const copied = async (text) => { try { await navigator.clipboard.writeText(text); return true } catch { return false } }
// `ids`: the notice stands clear of these notes. `under`: what this person is asked to keep, for where it cannot (common/clearOfNotes.mjs).
const underIt = ([first, ...more]) => (String(first).trim() ? `They wrote: ${saidIn(first)}${more.length ? ` and ${more.length} more` : ''}` : 'They emptied the note.')
const replacedNotice = ({ notes, mine, inVersions, went, use, question, list, show }) => {
  const text = mine ? `Someone ${went ? 'just deleted a note you were writing in' : 'was writing in the same note, and their words replaced yours'}.` : `Someone had just written in ${went ? 'a note you deleted' : 'the same note, and your words replaced theirs'}.`
  const wrote = `${mine ? 'You' : 'They'} wrote:`
  const twice = list && new Set(notes.map(({ options }) => options.id)).size < notes.length
  if (!twice) return {
    ...(inVersions && { leaves: LEAVES_MS }), text, line2: `${wrote} ${saidIn(notes[0].options.text)}${notes.length > 1 ? ` and ${notes.length - 1} more` : ''}`,
    action: { label: went ? 'Put it back' : mine ? 'Use mine' : 'Use theirs', run: () => use(notes) }, also: { label: went ? 'Leave it deleted' : mine ? 'Keep theirs' : 'Keep mine', run: () => {} }, // eslint-disable-line no-nested-ternary
  }
  const more = Math.max(0, question.texts.length - LISTED)
  const every = question.texts
  const notice = {
    ...(inVersions && !more && { leaves: LEAVES_MS }), text, line2: wrote, Body: list, more,
    texts: every.slice(0, LISTED).map(({ id, note }) => {
      let gone = false
      const answers = async (work) => { const ok = await work(); if (ok) gone = question.answered(id); return ok }
      return { id, text: saidIn(note.options.text), put: () => answers(() => use([note], true)), copy: () => answers(() => copied(note.options.text)), last: () => gone }
    }),
    // (a button closes the notice first: words that could not be copied are shown again)
    ...(more && { action: { label: 'Copy all', run: async () => { if (!await copied(every.map(({ note }) => note.options.text).join('\n\n'))) { question.opens(every); show(notice.again()) } } } }),
  }
  return notice
}
const LATE = Object.freeze({
  gone: 'Your offline changes to this slate could not be saved: it was deleted, or is no longer shared with you.',
  kept: 'Your latest changes to this slate could not be saved: you can no longer edit it.',
  part: 'Some of your latest changes to this slate could not be saved.',
  left: 'A note you were writing in was deleted or changed by someone else, so your words are not in it.',
  went: 'A note you changed had been deleted by someone else, so your change was not saved.',
  restored: 'An earlier version of this slate was restored after you made your latest changes. They aren\'t in it.',
})

// (not all of what they wrote may be in it)
const PART_LEFT = Object.freeze({
  copy: 'Save the words this browser still has to a slate of your own, or download them.',
  download: 'Download the words this browser still has to keep them.',
})

/**
 * The toast for `what` (saveUnsaved). For words that could not be saved: a copy of them in My slates (with an account) and
 * a download, and it stays until it is answered. `access`: what the person may still do, for 'ended'. `why`: 'gone' when a
 * slate cannot be opened. `on`: the open page it is about: one page's words are not settled by another's. `show`: shows another of these; `open(shareId)`: goes to a slate.
 */
export function unsavedNotice(what, { key, on = key, entries = [], why = null, kept = true, access = null, saved = false, first = false, broken = false, reason = '', writing = null, notKept = null, slate = null, about: whose = null, again = () => {}, show = () => {}, open = () => {}, values = [], notes = [], mine = false, inVersions = false, went = false, use = () => {}, now = [], question: given = null, list = null, putBack = null } = {}) {
  // (words in a notice: ui/jotai/notices.mjs. To be able to edit again settles what was said when that ended: their notes are saved)
  const left = ownerLeft(placeOf(key))
  const holds = { holds: true, of: whoseWords(key), ...(left && { left }) }
  const right = `right ${on}`
  if (what === 'theirs') return { visible: true, severity: 'info', stay: true, ...holds, ...THEIRS, line2: theirsIn(values), action: { label: 'Use it', run: use }, also: { label: 'Leave it', run: () => {} } } // eslint-disable-line no-use-before-define
  if (what === 'stands') return { visible: false, takesBack: whose }
  if (what === 'replaced') {
    const question = given ?? questionOf(key, notes, mine, inVersions)
    const said = replacedNotice({ ...question.now(), went, use, question, list, show })
    if (!said.leaves && !left && !notTheirs(placeOf(key))) { offered.add(question.about); question.holds() } else offered.delete(question.about)
    askBeforeLeaving()
    const notice = { visible: true, severity: 'info', stay: true, ...holds, ...said, ids: [...new Set(question.now().notes.map(({ options }) => options.id))], ...(mine && now.length && { under: underIt(now) }), about: question.about, onClose: question.over }
    said.again = () => { offered.add(question.about); question.holds(); askBeforeLeaving(); return { ...notice, line2: 'Your browser did not let Slatebox copy. Copy them one by one.' } }
    return notice
  }
  if (what === 'back') { offered.delete(right); askBeforeLeaving() }
  if (what === 'back' && notKept) return { ...backOffer(key, notKept, { slate, show, open, also: entries.length ? { label: 'Download your card', run: () => downloadChanges(key, entries) } : null }), settles: right } // eslint-disable-line no-use-before-define
  if (what === 'back' && entries.length) {
    return {
      visible: true, severity: 'warning', stay: true, ...holds, settles: right, text: 'You can edit this slate again.', line2: 'What you were writing on a card was not added to it.',
      action: { label: 'Download it', run: () => downloadChanges(key, entries) }, // eslint-disable-line no-use-before-define
    }
  }
  if (what === 'back') return { visible: true, severity: 'success', autoHide: 12000, about: right, text: first ? 'You can now edit this slate.' : 'You can edit this slate again.', ...(saved && { line2: 'Your latest changes are saved to it.' }) }
  if (what === 'unmade') {
    return {
      visible: true, severity: 'error', stay: true, ...holds, about: `unmade ${on}`, text: 'This slate is not saved.', line2: /[.!?]$/.test(reason) ? reason : `${reason}.`,
      action: { label: 'Try again', run: again }, also: { label: 'Download', run: () => downloadChanges(key, entries) }, // eslint-disable-line no-use-before-define
    }
  }
  if (what === 'waiting' && !kept) return { visible: true, autoHide: 60000, severity: 'warning', about: `save ${key}`, text: NOTICE.waiting.text, line2: 'Leave this page open: Slatebox keeps trying.' }
  if (what === 'unread' && !broken) return { visible: true, severity: 'info', autoHide: 60000, about: right, ...UNREAD.waiting }
  if (what !== 'refused' && what !== 'ended' && what !== 'unread') return { visible: true, autoHide: 12000, ...((what === 'waiting' || what === 'saved') && { about: `save ${key}` }), ...NOTICE[what] }
  const text = what === 'ended' ? ENDED[access ?? 'gone'] : what === 'unread' ? UNREAD.broken.text : LATE[why] ?? LATE.kept // eslint-disable-line no-nested-ternary
  const words = entries.some(entry => notesWritten(entry).length)
  const reload = { label: 'Reload the page', run: () => window.location.reload() }
  if (what === 'unread' && !words) return { visible: true, severity: 'warning', stay: true, about: right, ...UNREAD.broken, action: reload }
  const about = what === 'refused' ? undefined : right
  if (!words && (what === 'ended' || !entries.length)) return { visible: true, severity: 'warning', stay: true, about, text }
  const canCopy = words && Boolean(Meteor.userId())
  const only = about ?? entries
  const settled = () => { offered.delete(only); askedFor.delete(key); askBeforeLeaving() }
  const asks = () => { if (kept || left || notTheirs(placeOf(key))) offered.delete(only); else offered.add(only); askBeforeLeaving() }
  asks()
  askedFor.set(key, Date.now())
  const showAgain = (line2) => { asks(); show({ ...notice, line2 }) } // eslint-disable-line no-use-before-define
  const copy = { label: 'Save a copy to My slates', run: async () => {
    try {
      const { shareId, nodes } = await saveCopy(key, entries) // eslint-disable-line no-use-before-define
      settled()
      const missing = await picturesGone(nodes)
      show({ visible: true, severity: 'success', autoHide: 30000, text: 'Your words are in a new slate in My slates.', ...(missing && { line2: 'Some pictures may be missing from the copy.' }), action: { label: 'Open it', run: () => open(shareId) } })
    } catch (error) {
      console.warn('The copy was not saved.', error?.reason ?? error) // eslint-disable-line no-console
      showAgain('The copy could not be saved. Try again, or download your words.')
    }
  } }
  const copyWriting = { label: 'Copy my words', run: async () => {
    asks()
    try {
      await navigator.clipboard.writeText(writing)
      // (the other ways stay: they may have written more than that one note)
      show({ ...notice, main: false, more: undefined, line2: 'Your words are copied.', action: canCopy ? copy : download, also: canCopy ? download : undefined }) // eslint-disable-line no-use-before-define
    } catch { showAgain(`Your browser did not copy them. Your words: ${writing}`) }
  } }
  const download = { label: 'Download', run: () => { downloadChanges(key, entries); settled() } } // eslint-disable-line no-use-before-define
  if (what === 'unread') {
    // (any button closes the notice, which settles it: a reload with words held nowhere else is still asked about first)
    const leave = { ...reload, run: () => { asks(); reload.run() } }
    return {
      visible: true, severity: 'warning', stay: true, ...holds, about, text, onClose: settled, also: leave,
      line2: `${UNREAD.broken.line2} Download what you wrote last first.${kept ? ' It is also kept in this browser until you sign out.' : ''}`,
      action: { ...download, run: () => { download.run(); show({ visible: true, severity: 'warning', stay: true, ...UNREAD.broken, action: reload }) } },
    }
  }
  const notice = {
    visible: true, severity: 'warning', stay: true, ...holds, about, text,
    line2: `${what === 'ended' ? 'What you wrote last may not be saved there. ' : ''}${why === 'part' ? PART_LEFT[canCopy ? 'copy' : 'download'] : canCopy ? 'Save your words to a slate of your own, or download them.' : 'Download your words to keep them.'}${kept ? ' They are also kept in this browser until you sign out.' : ''}`,
    ...(putBack && { line2: canCopy ? 'Put the note back, or save your words to a slate of your own.' : 'Put the note back, or download your words.' }),
    // (a card that was taken away can go back, which comes before all else; else the words of the field that closed, in one press)
    ...(putBack ? { action: { label: 'Put it back', run: () => { settled(); putBack() } }, also: canCopy ? copy : download }
      : writing ? { main: true, action: copyWriting, ...(canCopy ? { also: copy, more: download } : { also: download }) } // eslint-disable-line no-nested-ternary
        : { action: canCopy ? copy : download, ...(canCopy && { also: download }) }),
    onClose: settled,
  }
  return notice
}

// Their words as a new private slate of theirs. It is made once: a second press finds it.
const copies = new WeakMap()
async function saveCopy(key, entries) {
  let made = copies.get(entries)
  if (!made) {
    made = { id: Random.id(), shareId: await Meteor.callAsync(CONSTANTS.methods.slates.generateShareId) }
    copies.set(entries, made)
  }
  const slate = copyOfWords(entries, made)
  await Meteor.callAsync(CONSTANTS.methods.slates.update, { slate })
  if (deviceUserId()) quietly(deviceSlates.refuse(key, deviceUserId(), 'downloaded', { downloaded: true, ids: entries.map(entry => entry.saveId) }))
  return { shareId: made.shareId, nodes: slate.nodes }
}

function downloadChanges(key, entries) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([waitingAsText(entries)], { type: 'text/plain;charset=utf-8' }))
  link.download = 'slatebox-unsaved-changes.txt'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  // they have them: the page does not say it again
  if (deviceUserId()) quietly(deviceSlates.refuse(key, deviceUserId(), 'downloaded', { downloaded: true, ids: entries.map(entry => entry.saveId) }))
}
