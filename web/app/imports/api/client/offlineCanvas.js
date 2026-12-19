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
import { Tracker } from 'meteor/tracker'
import CONSTANTS from '../common/constants'
import {
  baseBefore, changedSince, changesContent, keepsOffline, refusalOf, retryWait, stillMine, waitingAsText, withWaiting,
} from '../common/offline-slates.mjs'
import { settlePaintedName } from '../common/own-slate-names.mjs'
import { savesWaiting } from './connectionWatch'
import { deviceSlates, deviceUserId, forgetOwnName, hasIndexedDB } from './offlineDevice'
import { exportForSave } from './saveSlateLite'

const KEEP_EVERY_MS = 2000
// How long a slate's opening waits for its kept changes to be saved before it is drawn with them on it.
const SEND_LIMIT_MS = 15000
// This page among the tabs that may keep changes to one slate.
const PAGE = Math.random().toString(36).slice(2, 10)

// What this page knows of each slate's kept changes:
//   access   what its person may do there, when the slate is one that is kept on the device (keepsOffline)
//   entries  the changes it opened with (offline-slates.mjs waits), until the server has them and the room was settled
//   owes     something is not on the server yet
const places = new Map()
const placeOf = (key) => {
  if (!places.has(key)) places.set(key, { access: null, entries: [], settled: true, owes: false, turn: 0, unkept: false, mayWrite: null, keep: null, failed: null })
  return places.get(key)
}
const takesOf = place => place.entries.map(entry => entry.saveId)
// Changes neither saved nor kept (a slate that is not kept here, or a browser with no room): the browser asks before it closes the page.
const askFirst = (event) => { event.preventDefault(); event.returnValue = '' } // eslint-disable-line no-param-reassign
function unkept(place, on) {
  if (place.unkept === on) return
  place.unkept = on // eslint-disable-line no-param-reassign
  if ([...places.values()].some(one => one.unkept)) window.addEventListener('beforeunload', askFirst)
  else window.removeEventListener('beforeunload', askFirst)
}

const EDIT = CONSTANTS.slateAccessPermissions.edit.id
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

/** After a slate loads from the server. */
export function rememberLoaded({ key, slateBase, accessLevel, requiresTracking, asEmbed }) {
  const userId = deviceUserId()
  const access = accessFrom(accessLevel)
  const loaded = { userId, slateBase, requiresTracking, asEmbed, access }
  if (keepsOffline(loaded)) placeOf(key).access = access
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
  const told = list => list.filter(entry => !entry.refused?.downloaded && changesContent(entry))
  // (another slate at this address: the one these changes were made to was deleted for good, and the address used again)
  const gone = opened?.slateBase?.options?.id && entries.some(entry => entry.slate.options?.id && entry.slate.options.id !== opened.slateBase.options.id)
  if (opened && (gone || !mayEdit(opened))) {
    const why = gone ? 'gone' : 'no right to edit'
    const unsent = entries.filter(entry => !entry.sent)
    await quietly(deviceSlates.refuse(key, userId, why))
    return { sent: false, ...(told(unsent).length && { refused: why, entries: told(unsent) }) }
  }
  let answer = null
  const refused = []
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
      result = await limited(deviceSlates.flush(key, userId, send, { nativeConversationRevision: at }, { onRefused: entry => refused.push(entry) }))
    } catch (error) {
      console.warn('Changes made offline are not saved yet:', error?.message ?? error) // eslint-disable-line no-console
      if (!Number.isInteger(error?.moved) || error.moved === at) break
      at = error.moved
    }
  }
  if (Meteor.userId() !== userId) return { sent: false }
  // Not answered: the slate as it is now says whether a save landed after all.
  if (!result && open) answer = await limited(open()).catch(() => null) ?? answer
  const waits = (await quietly(deviceSlates.waits(key, userId))) ?? []
  const touches = answer?.slateBase?.recentTouches ?? []
  const waiting = []
  for (const entry of waits) {
    if (entry.refused) continue
    if (!entry.sent && touches.some(touch => touch.saveId === entry.saveId)) await quietly(deviceSlates.taken(entry)) // eslint-disable-line no-await-in-loop
    else if (!entry.sent) waiting.push(entry)
  }
  const toSettle = entries.filter(entry => !refused.some(one => one.key === entry.key) && !entry.refused)
  Object.assign(place, { entries: toSettle, settled: !toSettle.length, owes: Boolean(toSettle.length) })
  return {
    sent: Boolean(result?.sent) || toSettle.length > waiting.length,
    ...(told(refused).length && { refused: 'refused', entries: told(refused) }),
    ...(waiting.length && { waiting, answer: answer ?? opened }),
  }
}

/** A slate that is gone, or no longer this person's to open: the changes of theirs that wait for it, or none. */
export async function keptForGone(key) {
  const userId = deviceUserId()
  if (!userId) return []
  const entries = ((await quietly(deviceSlates.waits(key, userId))) ?? []).filter(entry => !entry.sent && changesContent(entry))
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
 * is what the page's saves are then measured from (slate-save-patch.mjs), so its next save sends them.
 */
export function drawWaiting(slateBase, entries) {
  let drawn = slateBase
  const on = []
  for (const entry of entries) {
    const next = withWaiting(drawn, entry)
    // (notes that cannot be named one by one: the slate as it was kept, sent whole)
    if (!next) return { slateBase: { ...slateBase, ...entry.slate, options: { ...slateBase.options, ...entry.slate.options } }, base: () => entry.saveBase }
    drawn = next
    on.push(entry)
  }
  return { slateBase: drawn, base: page => baseBefore(page, slateBase, on) }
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
  Object.assign(place, { entries, settled: false, owes: kept.unsent })
  return kept
}

// The slate as it was before its room was joined, from what the server held when the page opened (settled in saveUnsaved).
function beforeRoom(place, slate, exported) {
  place.base ??= slate.saveBase // eslint-disable-line no-param-reassign
  place.now = { saveBase: place.base, slate: exported } // eslint-disable-line no-param-reassign
}

/**
 * While the server cannot be reached, keep what the page holds (`getSlate()` is the page's slate).
 * Returns a function that stops.
 */
export function keepWhileOffline(key, getSlate) {
  const place = placeOf(key)
  let last = null
  let timer = null
  place.base = null
  // `always`: also with a connection, when a save did not go through
  const keep = async (always = false) => {
    const slate = getSlate()
    // (a browser that says it has no network: the connection only looks open until its heartbeat runs out)
    if (!slate?.saveBase || (!always && Meteor.status().connected && navigator.onLine !== false)) return
    if (place.mayWrite && !place.mayWrite()) return
    let json
    try { json = slate.exportJSON() } catch { return }
    if (json === last) return
    const exported = exportForSave(slate)
    const userId = deviceUserId()
    // Nothing changed since the server last held it: nothing waits.
    if (!userId || !changedSince(slate.saveBase, exported)) { last = json; return }
    last = json
    place.owes = true
    place.turn += 1
    // not joined the slate's room yet: what it puts back over these changes is put right as well
    if (!place.settled) beforeRoom(place, slate, exported)
    const kept = await deviceSlates.keepPending({ key, userId, slate: exported, saveBase: slate.saveBase, page: PAGE, takes: takesOf(place), access: place.access })
      .catch((error) => {
        console.warn('Slates on this device:', error?.message ?? error) // eslint-disable-line no-console
        last = null
        if (!place.unkept) place.tell?.('noroom')
        return false
      })
    unkept(place, !kept || !hasIndexedDB())
  }
  place.keep = keep
  const onHide = () => { keep() }
  const watch = Tracker.autorun(() => {
    const { connected } = Meteor.status()
    clearInterval(timer)
    timer = connected ? null : setInterval(keep, KEEP_EVERY_MS)
    // (the seconds since the last time too, while the page still knows whose they are: the session may have ended meanwhile)
    if (connected) { keep(true); place.connected?.() }
  })
  window.addEventListener('pagehide', onHide)
  document.addEventListener('visibilitychange', onHide)
  return () => {
    // the canvas closes inside the app: the last seconds too
    keep()
    watch.stop()
    clearInterval(timer)
    unkept(place, false)
    places.delete(key)
    window.removeEventListener('pagehide', onHide)
    document.removeEventListener('visibilitychange', onHide)
  }
}

// The room is joined, and everything it holds has been drawn.
async function roomJoined(slate) {
  const live = slate.collab ?? slate.v2?.collab
  if (!live?.isCollabConnected?.() || live.synced === false) return false
  await live.whenApplied?.()
  return true
}

// One step of this person's own: here, in the room and in the next save (the engine's whole-slate replacement, as undo makes it).
async function drawAgain(slate, doc) {
  const engine = slate.v2 ?? slate
  const snapshot = JSON.stringify(doc)
  await engine.ownStep(() => engine.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot } }))
  engine.broadcast?.('onSlateReplaced', { action: 'offline-changes', snapshot })
}

/**
 * Gets what this page could not save onto the server while it stays open: after a disconnect, and after a save that
 * failed (`unsavedFailed`), again and again with longer waits (retryWait), until it is taken or clearly refused.
 *   getSlate() the page's slate; save() the page's own save; look() reads the slate from the server
 *   mayWrite() whether this page may change it; tell(what, entries) says it to the person: 'waiting', 'saved', 'refused', 'noroom'
 * Returns a function that stops.
 */
export function saveUnsaved(key, { getSlate, save, look, mayWrite, tell }) {
  const place = placeOf(key)
  let timer = null
  let tries = 0
  let polls = 0
  let told = false
  let stopped = false
  let busy = false
  const later = (ms) => { clearTimeout(timer); if (!stopped) timer = setTimeout(attempt, ms) } // eslint-disable-line no-use-before-define
  async function failed(error) {
    tries += 1
    const userId = deviceUserId()
    const slate = getSlate()
    if (stopped || !slate || !userId) return
    await place.keep?.(true)
    if (refusalOf(error)) {
      const now = await look().catch(() => undefined)
      // no answer, or the session ended: nothing is known about the slate
      if (now !== undefined && Meteor.userId() === userId && !Meteor.loggingIn()) {
        if (!mayEdit(now)) {
          const entries = (await quietly(deviceSlates.refuse(key, userId, 'no right to edit'))) ?? []
          place.owes = false
          const mine = entries.length ? entries : [{ slate: exportForSave(slate), saveBase: slate.saveBase, at: Date.now() }]
          if (mine.some(changesContent)) tell('refused', mine)
          return
        }
        // A teammate's drawing was kept meanwhile and the page says so: these changes are saved when it is loaded again.
        if ((now.slateBase.nativeConversationRevision ?? 0) !== (slate.nativeConversationRevision ?? 0)) return
      }
    }
    if (tries === 2 && !told) { told = true; tell('waiting') }
    later(retryWait(tries, error))
  }
  async function attempt() {
    const slate = getSlate()
    if (stopped || busy || !place.owes || !slate?.saveBase || !Meteor.status().connected || !mayWrite()) return
    const userId = deviceUserId()
    if (!userId || Meteor.loggingIn() || savesWaiting()) { later(1000); return }
    busy = true
    const { turn } = place
    const at = Date.now()
    try {
      const joined = place.settled || await roomJoined(slate)
      if (joined && !place.settled) {
        const entries = [...place.entries, ...(place.now ? [place.now] : [])]
        const doc = stillMine(exportForSave(slate), entries)
        if (doc) await drawAgain(slate, doc)
        place.settled = true
      }
      const exported = exportForSave(slate)
      if (!joined) beforeRoom(place, slate, exported)
      if (changedSince(slate.saveBase, exported)) await save()
      tries = 0
      if (told) { told = false; tell('saved') }
      unkept(place, false)
      // (until the room is joined nothing is let go: it may still put back what was there before)
      if (place.settled && place.turn === turn) {
        await quietly(deviceSlates.saved({ key, userId, slate: exported, at, page: PAGE, takes: takesOf(place) }))
        Object.assign(place, { entries: [], now: null, owes: false })
      } else {
        later(joined ? 1000 : Math.min(30000, 1000 * 1.3 ** polls))
        polls += 1
      }
    } catch (error) {
      await failed(error)
    } finally { busy = false }
  }
  Object.assign(place, { mayWrite, tell, failed, connected: () => later(1500) })
  if (place.owes) later(500)
  return () => {
    stopped = true
    clearTimeout(timer)
    Object.assign(place, { mayWrite: null, tell: null, failed: null, connected: null })
  }
}

/** The slate has been drawn: what it opened with is seen to the end (saved, settled with the room). */
export const unsavedDrawn = key => places.get(key)?.connected?.()

/** A save of this page failed: it is kept and tried again, unless it was refused and nothing here waited. */
export function unsavedFailed(key, error) {
  const place = places.get(key)
  if (!place?.failed || (refusalOf(error) && !place.owes)) return
  place.owes = true
  place.failed(error)
}

const NOTICE = Object.freeze({
  waiting: { severity: 'warning', text: 'Your latest changes are not saved yet.', line2: 'They are kept in this browser, and Slatebox keeps trying.' },
  saved: { severity: 'success', text: 'All changes saved.' },
  noroom: { severity: 'warning', autoHide: 60000, text: 'This browser has no room to keep your changes.', line2: 'Leave this page open until you are back online, so they can be saved.' },
})
const KEPT_LINE = 'They are kept in this browser until you sign out. Download them to keep a copy.'

/** The toast for `what` (saveUnsaved): for a refusal, with a download of the changes. `why`: 'gone' when the slate cannot be opened. */
export function unsavedNotice(what, { key, entries = [], why = null } = {}) {
  if (what !== 'refused') return { visible: true, autoHide: 12000, ...NOTICE[what] }
  return {
    visible: true, severity: 'warning', autoHide: 120000,
    text: why === 'gone' ? 'Your offline changes to this slate could not be saved: it was deleted, or is no longer shared with you.'
      : 'Your latest changes to this slate could not be saved: you can no longer edit it.',
    line2: KEPT_LINE,
    action: { label: 'Download', run: () => downloadChanges(key, entries) }, // eslint-disable-line no-use-before-define
  }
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
  quietly(deviceSlates.refuse(key, deviceUserId(), 'downloaded', { downloaded: true }))
}
