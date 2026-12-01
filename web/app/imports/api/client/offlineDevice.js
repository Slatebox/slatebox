// Slatebox on this device (docs/offline.md): the service worker (public/sw.js) that opens the app with
// no connection, the slates kept in this browser's IndexedDB (offline-slates.mjs says what and when),
// and the browser's offer to install Slatebox as an app.
import { Meteor } from 'meteor/meteor'
import { memoryBackend, offlineSlates } from '../common/offline-slates.mjs'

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

export const deviceSlates = offlineSlates({ backend: hasIndexedDB() ? idbBackend() : memoryBackend() })

/** Who is signed in here, also before the session has resumed (offline it never does). */
export function deviceUserId() {
  const id = Meteor.userId()
  if (id) return id
  try { return window.localStorage.getItem('Meteor.userId') || null } catch { return null }
}

/** Signing out forgets every slate kept here and the worker's copies. */
export async function forgetDevice() {
  try { await deviceSlates.forgetAll() } catch { /* Nothing was kept. */ }
  try { navigator.serviceWorker?.controller?.postMessage({ type: 'slatebox:forget' }) } catch { /* No worker. */ }
}

// The files this page loaded before the worker ran: the worker keeps them, so the first visit is
// enough for the next one to open offline.
function loadedFiles() {
  const urls = new Set(['/manifest.webmanifest', '/fonts/fonts.css'])
  try { performance.getEntriesByType('resource').forEach(entry => urls.add(entry.name)) } catch { /* Older browsers. */ }
  document.querySelectorAll('script[src]').forEach(script => urls.add(script.src))
  document.querySelectorAll('link[rel="stylesheet"][href]').forEach(link => urls.add(link.href))
  return [...urls]
}

export function registerOffline() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  // Inside another site's page (an embed) nothing is installed.
  try { if (window.top !== window.self) return } catch { return }
  // A server can turn it off (settings.public.offline: false): any worker installed earlier is removed.
  if (Meteor.settings?.public?.offline === false) {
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

// The browser's own install offer (Chrome and Edge on a computer). It is kept until the app shows
// its own small offer (InstallAppPrompt.jsx), not shown the moment the page loads.
let installEvent = null
const listeners = new Set()
const notify = () => listeners.forEach(listener => listener(installEvent))
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installEvent = event
    notify()
  })
  window.addEventListener('appinstalled', () => { installEvent = null; notify() })
}

export function onInstallOffer(listener) {
  listeners.add(listener)
  listener(installEvent)
  return () => listeners.delete(listener)
}

/** Shows the browser's install dialog. Resolves 'accepted' or 'dismissed' (or null with no offer). */
export async function installApp() {
  const event = installEvent
  if (!event) return null
  installEvent = null
  notify()
  await event.prompt()
  const choice = await event.userChoice.catch(() => null)
  return choice?.outcome ?? null
}

export function runningAsApp() {
  try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true } catch { return false }
}
