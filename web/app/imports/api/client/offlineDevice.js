// Slatebox on this device (docs/offline.md): the service worker (public/sw.js) that opens the app with
// no connection, the slates kept in this browser's IndexedDB (offline-slates.mjs says what and when),
// and the browser's install offer, kept for the Help menu's "Install app" item (install-app.mjs).
import { Meteor } from 'meteor/meteor'
import { memoryBackend, offlineSlates } from '../common/offline-slates.mjs'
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
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => { opened = null; reject(request.error) }
    })
    return opened
  }
  const run = async (store, mode, work) => {
    const database = await db()
    return new Promise((resolve, reject) => {
      const tx = database.transaction(store, mode)
      const request = work(tx.objectStore(store))
      tx.oncomplete = () => resolve(request?.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  }
  return {
    get: (store, key) => run(store, 'readonly', objects => objects.get(key)),
    put: async (store, value) => { await run(store, 'readwrite', objects => objects.put(value)) },
    delete: async (store, key) => { await run(store, 'readwrite', objects => objects.delete(key)) },
    all: async store => (await run(store, 'readonly', objects => objects.getAll())) ?? [],
    clear: async (store) => { await run(store, 'readwrite', objects => objects.clear()) },
  }
}

const hasIndexedDB = () => { try { return typeof indexedDB !== 'undefined' && indexedDB !== null } catch { return false } }

// A server can turn offline use off (settings.public.offline: false).
const offlineOn = () => !(Meteor.settings?.public?.offline === false)

// The names of those same slates, for the next page's first paint (own-slate-names.mjs). With no IndexedDB nothing is
// kept here beyond the page, so no name is either.
export const ownNames = ownSlateNames({ storage: () => window.localStorage, enabled: () => offlineOn() && hasIndexedDB() })

export const deviceSlates = offlineSlates({ backend: hasIndexedDB() ? idbBackend() : memoryBackend(), names: ownNames })

/** The server refused this slate, or it was deleted: its name goes from this device, and from the page if painted. */
export function forgetOwnName(key) {
  ownNames.drop(key)
  dropPaintedName()
}

/** Who is signed in here, also before the session has resumed (offline it never does). */
export function deviceUserId() {
  const id = Meteor.userId()
  if (id) return id
  try { return window.localStorage.getItem('Meteor.userId') || null } catch { return null }
}

/** No session here any more: the names of its slates go, and one painted from them. */
export function forgetNames() {
  ownNames.clear()
  dropPaintedName()
}

/** Signing out forgets every slate kept here and the worker's copies. */
export async function forgetDevice() {
  forgetNames()
  try { await deviceSlates.forgetAll() } catch { /* Nothing was kept. */ }
  try { navigator.serviceWorker?.controller?.postMessage({ type: 'slatebox:forget' }) } catch { /* No worker. */ }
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

export function registerOffline() {
  if (!offlineOn()) ownNames.clear()
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  // Inside another site's page (an embed) nothing is installed.
  try { if (window.top !== window.self) return } catch { return }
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
