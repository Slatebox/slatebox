// Slatebox on this device (docs/offline.md): the service worker (public/sw.js) that opens the app with
// no connection, the slates kept in this browser's IndexedDB (offline-slates.mjs says what and when),
// and the browser's install offer, kept for the Help menu's "Install app" item (install-app.mjs).
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import { idIsOf, memoryBackend, offlineSlates, slateOfId } from '../common/offline-slates.mjs'
import { dropPaintedName, ownSlateNames } from '../common/own-slate-names.mjs'
import { holdInstallOffer } from '../common/install-app.mjs'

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

export const deviceSlates = offlineSlates({ backend: hasIndexedDB() ? idbBackend() : memoryBackend(), names: ownNames, enabled: offlineOn })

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

// The accounts whose sessions the server ended here, until the server has said whether each is gone (askIfGone).
const ASK_GONE_KEY = 'slatebox:ask-gone'
const ASK_GONE_MOST = 5
const askList = () => { try { const ids = JSON.parse(window.localStorage.getItem(ASK_GONE_KEY) || '[]'); return Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [] } catch { return [] } }
const setAskList = (ids) => { try { if (ids.length) window.localStorage.setItem(ASK_GONE_KEY, JSON.stringify(ids)); else window.localStorage.removeItem(ASK_GONE_KEY) } catch { /* Storage is blocked. */ } }
const unask = (userId) => setAskList(askList().filter(id => id !== userId))

/** The account is gone (deleted, or its school is deleting it): everything this device keeps of it goes, waiting changes too. */
async function forgetGoneAccount(userId) {
  await deviceSlates.forgetPerson(userId)
  forgetWorker()
}

let askingGone = false
/** Asks the server about each account in the list, once something of it is kept here; one that is gone is forgotten. */
export async function settleGoneAsks() {
  if (askingGone || !hasIndexedDB()) return
  askingGone = true
  try {
    for (const userId of askList()) { // eslint-disable-line no-restricted-syntax
      // nothing of it kept here: no question
      const held = await deviceSlates.holds(userId).catch(() => true) // eslint-disable-line no-await-in-loop
      let answer = { gone: false }
      // (with no connection the call waits for one; a page that closes meanwhile leaves it to the next)
      if (held) {
        try { answer = await Meteor.callAsync(CONSTANTS.methods.offlineDevice.accountGone, { userId }) } catch { break } // eslint-disable-line no-await-in-loop
      }
      if (answer?.gone) await forgetGoneAccount(userId).catch(() => {}) // eslint-disable-line no-await-in-loop
      unask(userId)
    }
  } finally { askingGone = false }
}

/**
 * The server ended this account's session here (it did not sign out): if the account is gone, this device forgets it all.
 * Noted at once, before the page may leave; asked when there is a connection, here or on the next page.
 */
export function askIfGone(userId) {
  if (!userId || !hasIndexedDB()) return
  setAskList([userId, ...askList().filter(id => id !== userId)].slice(0, ASK_GONE_MOST))
  settleGoneAsks()
}

/** This person is about to have their account deleted (true), or it was not (false): the next page forgets this device. */
export function forgetDeviceNext(on) {
  try { if (on) window.localStorage.setItem(FORGET_KEY, '1'); else window.localStorage.removeItem(FORGET_KEY) } catch { /* Storage is blocked. */ }
}

/** Signing out forgets every slate kept here and the worker's copies. */
export async function forgetDevice() {
  forgetNames()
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

let sweeping = false
/**
 * Takes away the copies that are not for whoever is signed in here now (offline-slates.mjs keepOnlyFor), once the page
 * has time for it: someone else signed in, a session that ended with no sign-out, a server that keeps none any more.
 */
export function sweepCopies() {
  if (sweeping || !hasIndexedDB()) return
  sweeping = true
  // a guest, or an account not loaded yet, is no sign that someone else uses this computer: nothing waits 30 days for them
  const sweep = () => {
    sweeping = false
    const user = Meteor.user()
    deviceSlates.keepOnlyFor(deviceUserId(), { member: Boolean(user && !user.isAnonymous && Meteor.userId() === deviceUserId()) }).catch(() => {})
  }
  if (window.requestIdleCallback) window.requestIdleCallback(sweep, { timeout: 5000 })
  else setTimeout(sweep, 2000)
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
  // a session the server ended on an earlier page, not yet asked about
  if (askList().length) settleGoneAsks()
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
