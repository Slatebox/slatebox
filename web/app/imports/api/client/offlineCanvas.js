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
  baseBefore, changedSince, changesContent, goneFrom, hadWords, keepsOffline, teamlessGuest, putBackOf, refusalOf, retryWait, stillMine, stillOld, takenBy, waitingAsText, withWaiting,
  linesKeptBy,
} from '../common/offline-slates.mjs'
import { keepLines } from '../common/keep-lines.mjs'
import { leftHere } from '../common/left-here.mjs'
import { SLATE_CLOSED, stillOpen, takenDown } from '../common/slate-closed.mjs'
import { PAGE_FIELDS, newSaveName, saveBaseOf, savePatch } from '../common/slate-save-patch.mjs'
import { copyOfWords, followEdits, notesWritten, ownOnly, screened } from '../common/own-words.mjs'
import { settlePaintedName } from '../common/own-slate-names.mjs'
import { withValues } from '../common/room-check.mjs'
import { bubblesGone, dropStrayBubbles } from './drawBubble.mjs'
import { checkRoom, roomJoined } from './roomCheck.mjs'
import { slateAgain } from '../common/role-change.mjs'
import { savesWaiting } from './connectionWatch'
import { deviceSlates, deviceUserId, forgetOwnName, getOpenPage, hasIndexedDB, setLeavingAsks, setOpenPage, signingOut } from './offlineDevice'
import { picturesGone } from './picturesGone.mjs'
import { replaceInOwnStep } from './replaceSlate.mjs'
import { drewSaves, exportForSave, nameSave, unansweredFor, savedJson } from './saveSlateLite'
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
//   owes     something is not on the server yet
//   owner    who the slate was opened for on this page      member   whether that is a member (not a guest)
//   took     the notes those changes took away, and those a run did (tookAway), for as long as the page is open (takenAway)
const places = new Map()
const placeOf = (key) => {
  if (!places.has(key)) places.set(key, { access: null, entries: [], took: new Set(), drawn: null, settled: true, heard: false, owes: false, turn: 0, unkept: false, mayWrite: null, keep: null, failed: null, refused: null, accessEnded: null, accessBack: null, edits: null, checked: null })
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
const takesOf = place => place.entries.map(entry => entry.saveId)
// Changes neither saved nor kept (a slate that is not kept here, or a browser with no room): the browser asks before it closes the page.
// `offered`: words a notice offers to keep, held nowhere else until it is answered.
let offered = false
const askFirst = (event) => { event.preventDefault(); event.returnValue = '' } // eslint-disable-line no-param-reassign
function unkept(place, on) {
  if (place.unkept === on) return
  place.unkept = on // eslint-disable-line no-param-reassign
  askBeforeLeaving()
}
function askBeforeLeaving() {
  const asks = offered || [...places.values()].some(one => one.unkept)
  setLeavingAsks(asks)
  if (asks) window.addEventListener('beforeunload', askFirst)
  else window.removeEventListener('beforeunload', askFirst)
}

const EDIT = CONSTANTS.slateAccessPermissions.edit.id
// Whether the slate, as the server answered it, has taken this entry's save (server/slate-save-core.mjs).
const tookIt = (answer, entry) => Boolean(answer?.slateBase?.recentTouches?.some(touch => touch.saves?.includes(entry.saveId)))
async function letTakenGo(key, answer, entries = null) {
  for (const entry of entries ?? await deviceSlates.waits(key, deviceUserId())) if (!entry.sent && tookIt(answer, entry)) await quietly(deviceSlates.taken(entry)) // eslint-disable-line no-await-in-loop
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
      await Meteor.callAsync(CONSTANTS.methods.slates.update, { ...args, slate: { ...args.slate, ...(orgId && { orgId }) } })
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
      result = await limited(deviceSlates.flush(key, userId, send, { nativeConversationRevision: at }, { onRefused: (entry) => { if (!refused.some(one => one.saveId === entry.saveId && one.at === entry.at)) refused.push(entry) } }))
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
  const waiting = []
  for (const entry of toSettle) {
    if (!entry.sent && tookIt(answer, entry)) await quietly(deviceSlates.taken(entry)) // eslint-disable-line no-await-in-loop
    else if (!entry.sent) waiting.push(entry)
  }
  takenBy(toSettle).forEach(id => place.took.add(id))
  Object.assign(place, { entries: toSettle, drawn: null, heard: false, settled: !toSettle.length, owes: Boolean(toSettle.length) })
  const offers = told(refused)
  // (what an older page kept of a slate may hold nothing of the person's any more: that is said too, once)
  const parts = refused.some(entry => entry.partial && !entry.refused?.downloaded) && offers.every(entry => entry.partial)
  return {
    sent: Boolean(result?.sent) || toSettle.length > waiting.length,
    ...((offers.length || parts) && { refused: parts ? 'part' : 'refused', entries: offers }),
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
  const entries = kept.unsent ? ((await quietly(deviceSlates.waits(key, userId))) ?? []).filter(entry => kept.takes.includes(entry.saveId)) : []
  // (the room is joined once there is a connection: whatever is changed here until then is settled with it, keep below)
  entries.forEach(entry => editsOf(key).drew(entry)) // eslint-disable-line no-use-before-define
  takenBy(entries).forEach(id => place.took.add(id))
  Object.assign(place, { entries, drawn: null, heard: false, settled: false, owes: kept.unsent })
  return kept
}

const liveOf = slate => slate?.collab ?? slate?.v2?.collab
// The page's slate, or none while it is taken down (closed, or being drawn again): nothing of it is kept or saved then.
const openOne = getSlate => () => { const slate = getSlate(); return takenDown(slate) ? null : slate }
/** What a save says of this page's own fields (saveSlateLite.js saveRequest), kept with what waits. */
const fieldsOf = slate => ({ fields: PAGE_FIELDS, roomTime: liveOf(slate)?.roomTime?.() })
/** Follows this page's own changes and everyone else's (own-words.mjs). */
export const editsOf = (key) => { const place = placeOf(key); place.edits ??= followEdits(); return place.edits }
// The slate as it was before its room was joined, from what the server held when the page opened (settled in saveUnsaved).
// Once the page was in the room, what it holds may be the room's words, not its person's.
function beforeRoom(place, slate, exported) {
  if (place.heard || liveOf(slate)?.isCollabConnected?.()) { place.heard = true; return } // eslint-disable-line no-param-reassign
  place.base ??= slate.saveBase // eslint-disable-line no-param-reassign
  place.now = { saveBase: place.base, slate: exported, drawn: exported } // eslint-disable-line no-param-reassign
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
    if (!place.settled) beforeRoom(place, slate, exported)
    const kept = await deviceSlates.keepPending({ key, userId, slate: exported, saveBase: slate.saveBase, page: PAGE, takes: takesOf(place), access: place.access, loadGuard: engineLoadGuard(), ...fieldsOf(slate), edits: editsOf(key).state, unchecked: slate.uncheckedRoom?.(exported) ?? null, ...nameSave(slate, json) })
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
    if (connected) { keep(true); place.connected?.() }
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
 * Once this slate's live room is drawn, the page asks which of it is older than an agent's edit, and shows what is stored
 * instead (roomCheck.mjs). `ask(values)` asks the server. What waited here and holds such a value gives it up too, or it would
 * be taken for this person's own and put back (stillMine). `reopen()` asks for the slate as stored. Returns a function that stops.
 */
export function watchRoom(key, slate, ask, reopen) {
  const place = placeOf(key)
  const { done, stop } = checkRoom(slate, {
    exported: () => exportForSave(slate),
    ask,
    drawn: () => dropStrayBubbles(slate, reopen, page => exportForSave(page).nodes ?? []),
    typed: () => editsOf(key).state.own,
    onStored: (values) => { place.entries = place.entries.map(entry => (entry.unchecked ? { ...entry, slate: withValues(entry.slate, values) } : entry)) },
  })
  place.checked = done
  return stop
}

/**
 * Closes a note open for writing. Its words are put on the note on this page only: not in the room, nor in a save.
 * A note whose words belong to a board keeps them in `extra`, as notes of their own, each time under a new id.
 */
function closeNote(slate) {
  const extra = []
  const engine = slate?.v2 ?? slate
  for (const node of engine?.nodes?.allNodes ?? []) {
    if (!node?.editor?.isInlineEditing?.()) continue
    const text = node.editor.draft?.()?.text ?? null
    node.editor.cancelInline()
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
export function saveUnsaved(key, { getSlate: pageSlate, save, look, mayWrite, tell, onLost = () => {}, onBack = () => {}, onGone = () => {}, mayReturn = () => false, redraw = null }) {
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
    if (own && changesContent(own)) keep({ slate: own.slate, saveBase: own.saveBase, page: PAGE, takes: takesOf(place), ...nameSave(slate, savedJson(slate)) })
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
  // look(), asked again when no answer comes; undefined when none came at all
  const looked = async (over) => {
    let answer
    for (let asked = 0; asked < 5 && answer === undefined && !over(); asked += 1) {
      if (asked) await new Promise((resolve) => { setTimeout(resolve, 1000 * asked) }) // eslint-disable-line no-await-in-loop
      answer = await inTime(look()) // eslint-disable-line no-await-in-loop
    }
    return answer
  }
  const ownNow = (slate, exported) => (slate.saveBase ? ownOnly({ slate: exported, saveBase: slate.saveBase, at: Date.now() }, editsOf(key).state) : null)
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
    toldEnded = false
    closing = closeWriting(role).finally(() => { closing = null })
    return closing
  }
  // accessEnded at work: until it has kept what they wrote and told them, nothing else may lead the page away (noSeat)
  let closing = null
  // the page was led away from the slate (onLost, onGone): it may stay a moment longer, and is not led away again
  let away = false
  const lost = (now) => { away = away || now === null || Boolean(now?.inTrash); onLost(now) }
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
    const now = open ? ownNow(slate, exportForSave(slate)) : null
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
    tell('ended', wrote, { kept: keptThen, access: left })
    if (answer !== undefined || left === null) { lost(answer ?? null); return }
    // view only, by the server's own word: the page stays, and learns the rest (comments too, say) when it is answered
    onLost()
    while (!stopped && ended) {
      await new Promise((resolve) => { setTimeout(resolve, ASK_AGAIN_MS) }) // eslint-disable-line no-await-in-loop
      const heard = await inTime(look()) // eslint-disable-line no-await-in-loop
      if (heard === undefined) continue
      if (stopped || !ended || mayEdit(heard)) return
      if (!heard?.slateBase || heard.inTrash) tell('ended', wrote, { kept: keptThen, access: heard?.inTrash ? 'trash' : null })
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
  async function readAgain(slate, answer, edited) {
    // The room's own word is in what the page holds, once it is joined. Without it the page may be behind: then only
    // what this person wrote goes on.
    const joined = await roomRight(slate)
    stillOpen(slate)
    const again = Boolean(heldBefore)
    const page = notShown ?? exportForSave(slate)
    // (notes that cannot be named one by one: whose they are cannot be told, so nothing is held, and the page counts as it is now)
    if (!again) heldBefore = savePatch(slate.saveBase, page) ? ownNow(slate, page).slate : null
    const next = slateAgain({ server: answer.slateBase, page: (joined && !again) || !heldBefore ? page : heldBefore, saveBase: slate.saveBase, edited, since: joined && again && putBack && !notShown ? { slate: page, saveBase: putBack } : null })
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
    Object.assign(slate, { saveBase: next.base(saveBaseOf(exportForSave(slate))), nativeConversationRevision: answer.slateBase.nativeConversationRevision ?? 0 })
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
    const answer = over() || !await waitFor(() => over() || !savesWaiting(), 10000) ? undefined : await looked(over)
    if (over()) return
    if (answer === undefined) { unread(false); again(); return }
    if (!mayEdit(answer)) return
    if (!ended && !mayReturn()) return
    // (taken down meanwhile: nothing is read off it, and the page asks again)
    if (takenDown(slate)) { again(); return }
    // (their unsaved words, before anything is drawn: offered to them if it cannot be)
    if (!first && !mine.length && !heldBefore) { const now = ownNow(slate, exportForSave(slate)); if (now && changesContent(now)) mine = [now] }
    try { if (redraw) await readAgain(slate, answer, !first) } catch (error) {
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
      await replaceInOwnStep(slate.v2 ?? slate, exportForSave(slate), 'offline-changes', takenAway(key))
      try { stillOpen(slate); if (changedSince(slate.saveBase, exportForSave(slate))) await save() } catch (error) { place.owes = true; await failed(error); return } // eslint-disable-line no-use-before-define
    }
    const written = cards
    cards = []
    // (what this page kept of it, a card's words too, no longer waits)
    const userId = deviceUserId()
    if (userId && (waiting.length || written.length)) {
      for (const entry of (await quietly(deviceSlates.waits(key, userId))) ?? []) if (entry.refused && ofThisPage(entry)) await quietly(deviceSlates.taken(entry)) // eslint-disable-line no-await-in-loop
    }
    if (!sayBack && !written.length) return
    tell('back', written.length ? [cardsAlone(written)] : [], { saved: waiting.length > 0 && !written.length, ...(first && { first }) })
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
        const entries = [...place.entries.map(entry => ({ ...entry, drawn: place.drawn ?? undefined })), ...(place.now ? [place.now] : [])]
        const doc = stillMine(exportForSave(slate), entries, { deleted: goneFrom([...(liveOf(slate)?.collabMap?.values?.() ?? [])]) })
        if (doc) await replaceInOwnStep(slate.v2 ?? slate, doc, 'offline-changes', takenAway(key))
        place.settled = true
      }
      stillOpen(slate)
      const exported = exportForSave(slate)
      if (!joined) beforeRoom(place, slate, exported)
      if (changedSince(slate.saveBase, exported)) await save()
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
    const own = ownOnly({ slate: exportForSave(slate), saveBase: slate.saveBase, at: Date.now() }, editsOf(key).state)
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
  // After a disconnect, not all pages at once; a slate just drawn, as soon as its room is there (settle), unless the
  // server could not take its changes a moment ago.
  Object.assign(place, { mayWrite, tell, failed, refused, accessEnded, accessBack, seatIs, closing: () => closing, connected: () => later(500 + 2500 * Math.random()), drew: () => later(place.entries.some(entry => !entry.sent) ? 1500 : 300) })
  if (place.owes) later(500)
  const holds = () => { const slate = getSlate(); return slate?.saveBase && mayWrite() ? { saveBase: slate.saveBase, slate: exportForSave(slate) } : null }
  const page = {
    key,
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
    Object.assign(place, { mayWrite: null, tell: null, failed: null, refused: null, accessEnded: null, accessBack: null, seatIs: null, closing: null, connected: null, drew: null })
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

const NOTICE = Object.freeze({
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
const LATE = Object.freeze({
  gone: 'Your offline changes to this slate could not be saved: it was deleted, or is no longer shared with you.',
  kept: 'Your latest changes to this slate could not be saved: you can no longer edit it.',
  part: 'Some of your latest changes to this slate could not be saved.',
})

// (not all of what they wrote may be in it)
const PART_LEFT = Object.freeze({
  copy: 'Save the words this browser still has to a slate of your own, or download them.',
  download: 'Download the words this browser still has to keep them.',
})

/**
 * The toast for `what` (saveUnsaved). For words that could not be saved: a copy of them in My slates (with an account) and
 * a download, and it stays until it is answered. `access`: what the person may still do, for 'ended'. `why`: 'gone' when a
 * slate cannot be opened. `show`: shows another of these; `open(shareId)`: goes to a slate.
 */
export function unsavedNotice(what, { key, entries = [], why = null, kept = true, access = null, saved = false, first = false, broken = false, reason = '', again = () => {}, show = () => {}, open = () => {} } = {}) {
  if (what === 'back' && entries.length) {
    return {
      visible: true, severity: 'warning', stay: true, text: 'You can edit this slate again.', line2: 'What you were writing on a card was not added to it.',
      action: { label: 'Download it', run: () => downloadChanges(key, entries) }, // eslint-disable-line no-use-before-define
    }
  }
  if (what === 'back') return { visible: true, severity: 'success', autoHide: 12000, text: first ? 'You can now edit this slate.' : 'You can edit this slate again.', ...(saved && { line2: 'Your latest changes are saved to it.' }) }
  if (what === 'unmade') {
    return {
      visible: true, severity: 'error', stay: true, text: 'This slate is not saved.', line2: /[.!?]$/.test(reason) ? reason : `${reason}.`,
      action: { label: 'Try again', run: again }, also: { label: 'Download', run: () => downloadChanges(key, entries) }, // eslint-disable-line no-use-before-define
    }
  }
  if (what === 'waiting' && !kept) return { visible: true, autoHide: 60000, severity: 'warning', text: NOTICE.waiting.text, line2: 'Leave this page open: Slatebox keeps trying.' }
  if (what === 'unread' && !broken) return { visible: true, severity: 'info', autoHide: 60000, ...UNREAD.waiting }
  if (what !== 'refused' && what !== 'ended' && what !== 'unread') return { visible: true, autoHide: 12000, ...NOTICE[what] }
  const text = what === 'ended' ? ENDED[access ?? 'gone'] : what === 'unread' ? UNREAD.broken.text : LATE[why] ?? LATE.kept // eslint-disable-line no-nested-ternary
  const words = entries.some(entry => notesWritten(entry).length)
  const reload = { label: 'Reload the page', run: () => window.location.reload() }
  if (what === 'unread' && !words) return { visible: true, severity: 'warning', stay: true, ...UNREAD.broken, action: reload }
  if (!words && (what === 'ended' || !entries.length)) return { visible: true, severity: 'warning', stay: true, text }
  const canCopy = words && Boolean(Meteor.userId())
  const settled = () => { offered = false; askBeforeLeaving() }
  offered = !kept
  askBeforeLeaving()
  const showAgain = (line2) => show({ ...notice, line2 }) // eslint-disable-line no-use-before-define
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
  const download = { label: 'Download', run: () => { downloadChanges(key, entries); settled() } } // eslint-disable-line no-use-before-define
  if (what === 'unread') {
    // (any button closes the notice, which settles it: a reload with words held nowhere else is still asked about first)
    const leave = { ...reload, run: () => { offered = !kept; askBeforeLeaving(); reload.run() } }
    return {
      visible: true, severity: 'warning', stay: true, text, onClose: settled, also: leave,
      line2: `${UNREAD.broken.line2} Download what you wrote last first.${kept ? ' It is also kept in this browser until you sign out.' : ''}`,
      action: { ...download, run: () => { download.run(); show({ visible: true, severity: 'warning', stay: true, ...UNREAD.broken, action: reload }) } },
    }
  }
  const notice = {
    visible: true, severity: 'warning', stay: true, text,
    line2: `${what === 'ended' ? 'What you wrote last may not be saved there. ' : ''}${why === 'part' ? PART_LEFT[canCopy ? 'copy' : 'download'] : canCopy ? 'Save your words to a slate of your own, or download them.' : 'Download your words to keep them.'}${kept ? ' They are also kept in this browser until you sign out.' : ''}`,
    action: canCopy ? copy : download,
    ...(canCopy && { also: download }),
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
  if (deviceUserId()) quietly(deviceSlates.refuse(key, deviceUserId(), 'downloaded', { downloaded: true }))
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
  if (deviceUserId()) quietly(deviceSlates.refuse(key, deviceUserId(), 'downloaded', { downloaded: true }))
}
