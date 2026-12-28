// Slatebox on this device (docs/offline.md): the service worker (public/sw.js) that opens the app with
// no connection, the slates kept in this browser's IndexedDB (offline-slates.mjs says what and when),
// and the browser's install offer, kept for the Help menu's "Install app" item (install-app.mjs).
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import { allWhoLeft, cameBack, leavesHere, leftHere } from '../common/left-here.mjs'
import { forgetGuestsHere, forgetOwedTo } from '../common/guest-owed.mjs'
import { idIsOf, memoryBackend, offlineSlates, slateOfId } from '../common/offline-slates.mjs'
import { dropPaintedName, ownSlateNames } from '../common/own-slate-names.mjs'
import { holdInstallOffer } from '../common/install-app.mjs'
import { forgetWordsHere } from '../common/clear-browser-storage.mjs'

// A browser that blocks storage throws on the read itself.
const browserStorage = (name) => { try { return window[name] } catch { return null } }

const DB_NAME = 'slatebox-offline'
const STORES = ['slates', 'pending']

function idbBackend() {
  let opened = null
  const db = () => {
    opened ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => {
        STORES.filter(name => !request.result.objectStoreNames.contains(name)).forEach(name => request.result.createObjectStore(name, { keyPath: 'key' }))
      }
      request.onsuccess = () => {
        // the browser may close it by itself (a phone, while the tab sleeps): the next use opens it again
        request.result.onclose = () => { opened = null }
        resolve(request.result)
      }
      request.onerror = () => { opened = null; reject(request.error) }
    })
    return opened
  }
  // A transaction, for `use(tx)` to fill at once. On a connection that was closed it cannot start: opened again, once.
  const begin = async (stores, mode, use) => {
    const before = db()
    const database = await before
    let tx
    try { tx = database.transaction(stores, mode) } catch {
      if (opened === before) opened = null
      tx = (await db()).transaction(stores, mode)
    }
    return use(tx)
  }
  const run = (store, mode, work) => begin(store, mode, tx => new Promise((resolve, reject) => {
    const request = work(tx.objectStore(store))
    tx.oncomplete = () => resolve(request?.result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  }))
  const both = work => begin(STORES, 'readwrite', tx => new Promise((resolve, reject) => {
    work(tx.objectStore('slates'), tx.objectStore('pending'))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  }))
  return {
    get: (store, key) => run(store, 'readonly', objects => objects.get(key)),
    put: async (store, value) => { await run(store, 'readwrite', objects => objects.put(value)) },
    delete: async (store, key) => { await run(store, 'readwrite', objects => objects.delete(key)) },
    all: async store => (await run(store, 'readonly', objects => objects.getAll())) ?? [],
    // both lists in one transaction: no change can start to wait between the look and the delete
    dropCopies: test => both((slates, pending) => {
      const waiting = pending.getAllKeys()
      waiting.onsuccess = () => {
        const keep = new Set(waiting.result.map(slateOfId))
        // one at a time: a kept slate can be large
        slates.openCursor().onsuccess = ({ target: { result: at } }) => {
          if (!at) return
          if (!keep.has(at.primaryKey) && test(at.value)) at.delete()
          at.continue()
        }
      }
    }),
    // the look and the write in one transaction: two tabs never overwrite each other's
    changePending: (key, change) => begin('pending', 'readwrite', tx => new Promise((resolve, reject) => {
      const pending = tx.objectStore('pending')
      let failed = null
      const write = (entries) => {
        try {
          const { put = null, drop = [] } = change(entries) ?? {}
          drop.forEach(id => pending.delete(id))
          if (put) pending.put(put)
        } catch (error) { failed = error; tx.abort() }
      }
      pending.getAllKeys().onsuccess = ({ target: { result } }) => {
        const ids = result.filter(id => idIsOf(id, key))
        const entries = []
        if (!ids.length) { write(entries); return }
        ids.forEach((id) => { pending.get(id).onsuccess = ({ target: { result: entry } }) => { entries.push(entry); if (entries.length === ids.length) write(entries) } })
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(failed ?? tx.error)
      tx.onabort = () => reject(failed ?? tx.error)
    })),
    dropPending: test => both((slates, pending) => {
      pending.openCursor().onsuccess = ({ target: { result: at } }) => {
        if (!at) return
        if (test(at.value)) at.delete()
        at.continue()
      }
    }),
    clearAll: () => both((slates, pending) => { pending.clear(); slates.clear() }),
  }
}

/** Whether this browser can keep anything past the page. */
export const hasIndexedDB = () => { try { return typeof indexedDB !== 'undefined' && indexedDB !== null } catch { return false } }

// A server can turn offline use off (settings.public.offline: false).
export const offlineOn = () => !(Meteor.settings?.public?.offline === false)

// The names of those same slates, for the next page's first paint (own-slate-names.mjs). With no IndexedDB nothing is
// kept here beyond the page, so no name is either.
export const ownNames = ownSlateNames({ storage: () => window.localStorage, enabled: () => offlineOn() && hasIndexedDB() })

export const deviceSlates = offlineSlates({ backend: hasIndexedDB() ? idbBackend() : memoryBackend(), names: ownNames, enabled: offlineOn, left: leftHere })

/**
 * The server refused this slate, or it was deleted: its name goes from this device, and from the page if painted, and so
 * does its copy (unless changes to it wait to be saved).
 */
export function forgetOwnName(key) {
  ownNames.drop(key)
  dropPaintedName()
  deviceSlates.forget(key, deviceUserId()).catch(() => {})
}

// The open canvas's own say about its changes (offlineCanvas.js saveUnsaved), for Sign out (signOut.js): { changed(), save(),
// letGo(), sessionEnded() }, or null.
let openPage = null
export const setOpenPage = (page) => { openPage = page }
export const getOpenPage = () => openPage
// Whether the browser asks before this page closes: it holds changes that are neither saved nor kept (offlineCanvas.js).
let asks = false
export const setLeavingAsks = (on) => { asks = on }
export const leavingAsks = () => asks

// Sign out was chosen: nothing is kept here any more while the page goes.
let left = false
export function stopKeeping() {
  left = true
  openPage?.letGo()
}

/** Whether Sign out was chosen on this page. */
export const signingOut = () => left

/** Who is signed in here, also before the session has resumed (offline it never does). */
export function deviceUserId() {
  if (left) return null
  const id = Meteor.userId()
  if (id) return id
  try { return window.localStorage.getItem('Meteor.userId') || null } catch { return null }
}

/** No session here any more: the names of its slates go, and one painted from them. */
export function forgetNames() {
  ownNames.clear()
  dropPaintedName()
}

// Set while a sign-out's copies are being forgotten: a page closed before that ends leaves it to the next one.
const FORGET_KEY = 'slatebox:forget-device'
const CLEAR_LIMIT_MS = 4000

const forgetWorker = () => { try { navigator.serviceWorker?.controller?.postMessage({ type: 'slatebox:forget' }) } catch { /* No worker. */ } }

/**
 * The session ended, and its person did not sign out (it expired, the password was reset, another device or tab signed
 * out): the names and the copies go, as at a sign-out, but changes that wait to be saved stay for that same person.
 */
export function endSession() {
  forgetNames()
  deviceSlates.keepOnlyFor(null).catch(() => { /* The next page does it (sweepCopies). */ })
  forgetWorker()
}

// Whose account this browser asks about: everyone something is kept here for, but the person signed in now (their
// session ended here, or they left the roster first and are deleted later). Asked when a session ends here, and again
// when a page opens, at most once a day each, while anything of theirs is kept and the server says the account is
// there. The note below holds when each was last asked (0: ask now); a person with nothing kept here is dropped from it.
const ASK_GONE_KEY = 'slatebox:ask-gone'
export const ASK_GONE_EVERY_MS = 24 * 60 * 60 * 1000
// (a page that leaves at once is waited for this long while it keeps its last words)
const LAST_WORDS_MS = 3000
const askNote = () => {
  try {
    const note = JSON.parse(window.localStorage.getItem(ASK_GONE_KEY) || '{}')
    return note && typeof note === 'object' && !Array.isArray(note) ? Object.fromEntries(Object.entries(note).filter(([, at]) => typeof at === 'number')) : {}
  } catch { return {} }
}
const setAskNote = (note) => { try { if (Object.keys(note).length) window.localStorage.setItem(ASK_GONE_KEY, JSON.stringify(note)); else window.localStorage.removeItem(ASK_GONE_KEY) } catch { /* Storage is blocked. */ } }
const noteAsk = (userId, at) => setAskNote({ ...askNote(), [userId]: at })
const unask = (userId) => { const { [userId]: _gone, ...rest } = askNote(); setAskNote(rest) }

/** The account is gone (deleted, or its school is deleting it): everything this device keeps of it goes, waiting changes too. */
async function forgetGoneAccount(userId) {
  try { forgetOwedTo(window.localStorage, userId) } catch { /* Storage is blocked. */ }
  await deviceSlates.forgetPerson(userId)
  // and that person's conversations with Slatebox and drafts (only theirs: whoever is here now keeps their own)
  forgetWordsHere({ local: browserStorage('localStorage'), session: browserStorage('sessionStorage'), userId })
  forgetWorker()
}

// the ids the server answers for (server/offline-device/account-gone.mjs ACCOUNT_ID): one that does not fit is never
// asked about, so it can never stop the questions for the people after it
const ASKABLE_ID = /^[A-Za-z0-9_-]{1,64}$/

let askingGone = false
let againAfter = false
/** Asks the server about each account something is kept here for (not the one signed in now), when it is due; one that is gone is forgotten. */
export async function settleGoneAsks() {
  if (!hasIndexedDB()) return
  // (a session that ends while this runs is asked about right after)
  if (askingGone) { againAfter = true; return }
  askingGone = true
  try {
    const kept = new Set(await deviceSlates.people().catch(() => []))
    const note = askNote()
    const here = Meteor.userId()
    const ids = [...new Set([...Object.keys(note), ...kept])].filter(id => id !== here)
    // nothing of it kept here, or not an id the server answers for: no question, and no note
    ids.filter(id => !kept.has(id) || !ASKABLE_ID.test(id)).forEach(unask)
    const due = ids.filter(id => kept.has(id) && ASKABLE_ID.test(id) && Date.now() - (note[id] ?? 0) >= ASK_GONE_EVERY_MS)
    for (const userId of due) { // eslint-disable-line no-restricted-syntax
      let answer
      // (with no connection the call waits for one; a page that closes meanwhile leaves it to the next)
      try { answer = await Meteor.callAsync(CONSTANTS.methods.offlineDevice.accountGone, { userId }) } catch { break } // eslint-disable-line no-await-in-loop
      if (answer?.gone) {
        await forgetGoneAccount(userId).catch(() => {}) // eslint-disable-line no-await-in-loop
        unask(userId)
      } else noteAsk(userId, Date.now())
    }
  } finally {
    askingGone = false
    if (againAfter) { againAfter = false; settleGoneAsks() }
  }
}

/**
 * The server ended this account's session here (it did not sign out): if the account is gone, this device forgets it all.
 * Noted at once, before the page may leave; asked when there is a connection, here or on the next page.
 */
export async function askIfGone(userId) {
  if (!userId || !hasIndexedDB()) return
  noteAsk(userId, 0)
  // the open page keeps its last words for this person first (offlineCanvas.js sessionEnded: one write, shared)
  let timer
  await Promise.race([Promise.resolve(openPage?.sessionEnded?.()).catch(() => {}), new Promise((resolve) => { timer = setTimeout(resolve, LAST_WORDS_MS) })])
  clearTimeout(timer)
  await settleGoneAsks()
}

/** This person is about to have their account deleted (true), or it was not (false): the next page forgets this device, and no tab keeps more. */
export function forgetDeviceNext(on) {
  if (on) leavesHere(Meteor.userId()); else cameBack(Meteor.userId())
  try { if (on) window.localStorage.setItem(FORGET_KEY, '1'); else window.localStorage.removeItem(FORGET_KEY) } catch { /* Storage is blocked. */ }
}

/** Signing out forgets every slate kept here and the worker's copies. */
export async function forgetDevice() {
  forgetNames()
  // (also the page after an account was deleted by its person)
  try { forgetGuestsHere(window.localStorage, deviceUserId()) } catch { /* Storage is blocked. */ }
  try { window.localStorage.setItem(FORGET_KEY, '1') } catch { /* Storage is blocked. */ }
  let timer
  const late = new Promise(resolve => { timer = setTimeout(resolve, CLEAR_LIMIT_MS) })
  const all = deviceSlates.forgetAll().then(() => { window.localStorage.removeItem(FORGET_KEY) }).catch(() => { /* Nothing was kept. */ })
  await Promise.race([all, late])
  clearTimeout(timer)
  forgetWorker()
}

// The files this page loaded before the worker ran: the worker keeps them, so the first visit is
// enough for the next one to open offline.
function loadedFiles() {
  // the fonts stylesheet comes with the page's own stylesheet links below (its name changes with its content)
  const urls = new Set(['/manifest.webmanifest'])
  try { performance.getEntriesByType('resource').forEach(entry => urls.add(entry.name)) } catch { /* Older browsers. */ }
  document.querySelectorAll('script[src]').forEach(script => urls.add(script.src))
  document.querySelectorAll('link[rel="stylesheet"][href]').forEach(link => urls.add(link.href))
  return [...urls]
}

async function forgetWorkerCopies() {
  const names = (await window.caches?.keys()) ?? []
  await Promise.all(names.filter(name => name.startsWith('slatebox-')).map(name => window.caches.delete(name)))
}

// once the page has time: reading what is kept can take a quarter of a second on a slow laptop with large slates
const atIdle = (run) => {
  if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 5000 })
  else setTimeout(run, 2000)
}

let sweeping = false
/**
 * Takes away the copies that are not for whoever is signed in here now (offline-slates.mjs keepOnlyFor), once the page
 * has time for it: someone else signed in, a session that ended with no sign-out, a server that keeps none any more.
 */
export function sweepCopies() {
  if (sweeping || !hasIndexedDB()) return
  sweeping = true
  // a guest, or an account not loaded yet (no isAnonymous field), is no sign that someone else uses this computer
  const sweep = async () => {
    sweeping = false
    const user = Meteor.user()
    // a student whose two accounts became one (together.mjs): what waits here from the other is theirs, and comes along first
    const had = user?._id === deviceUserId() && user?.classroom?.had
    if (had) {
      // (when its code can't be loaded now nothing is swept either: the next page does both)
      try { await (await import('./bring-along.mjs')).bringAlong(had, user._id, deviceSlates) } catch { return }
    }
    // (written by a tab that was closed before it could look again)
    allWhoLeft().forEach(userId => { deviceSlates.forgetPerson(userId).catch(() => {}); forgetOwedTo(window.localStorage, userId) })
    deviceSlates.keepOnlyFor(deviceUserId(), { member: user?.isAnonymous === false && Meteor.userId() === deviceUserId() }).catch(() => {})
  }
  atIdle(sweep)
}

export function registerOffline() {
  if (!offlineOn()) ownNames.clear()
  // Inside another site's page (an embed) nothing is installed or kept.
  try { if (window.top !== window.self) return } catch { return }
  // A sign-out whose page was closed before everything was forgotten: before anything new is kept.
  let unfinished = false
  try { unfinished = window.localStorage.getItem(FORGET_KEY) === '1' } catch { /* Storage is blocked. */ }
  if (unfinished) forgetDevice()
  sweepCopies()
  // a session the server ended on an earlier page, or one asked about more than a day ago with something still kept:
  // once the page has time (a session that ends on this page is asked about at once, askIfGone)
  atIdle(() => { settleGoneAsks() })
  // Where offline use is off the worker's copies go too (removing a worker leaves them).
  if (!offlineOn()) forgetWorkerCopies().catch(() => {})
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  // A server can turn it off (settings.public.offline: false): any worker installed earlier is removed.
  if (!offlineOn()) {
    navigator.serviceWorker.getRegistrations().then(all => all.forEach(registration => registration.unregister())).catch(() => {})
    return
  }
  if (Meteor.isDevelopment) return
  const start = () => navigator.serviceWorker.register('/sw.js', { scope: '/' })
    .then(() => navigator.serviceWorker.ready)
    .then(registration => registration.active?.postMessage({ type: 'slatebox:warm', urls: loadedFiles() }))
    .catch(error => console.warn('Slatebox will not open offline in this browser.', error?.message ?? error)) // eslint-disable-line no-console
  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { once: true })
}

// The browser's own install offer (Chrome and Edge), held quietly (install-app.mjs): the app never
// shows an install offer by itself. Only the Help menu's "Install app" item uses it.
const offer = holdInstallOffer(typeof window === 'undefined' ? null : window)
export const onInstallOffer = offer.onInstallOffer
export const installApp = offer.installApp

export function runningAsApp() {
  try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true } catch { return false }
}
