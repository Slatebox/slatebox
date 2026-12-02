// A page and the code it loads later come from the same build (modern or legacy).
//
// Meteor picks the build per request from the User-Agent header: the page's HTML names one build's
// files, and each later import() (POST /__meteor__/dynamic-import/fetch) is answered from whichever
// build that request's User-Agent picks. When the two requests carry different User-Agents, a modern
// page gets legacy modules ("Cannot find module '@babel/runtime/helpers/slicedToArray'", React #306).
// That happens for real people since the service worker (public/sw.js): it fetches the page with its
// own User-Agent, which can differ from the page's. Android in-app browsers (Facebook, Instagram) set
// their own User-Agent on the page (legacy by Meteor's list) while the worker keeps the WebView's
// default (modern); a page with a changed User-Agent (DevTools, a switcher extension) does the same.
//
// So the page says which build it runs (Meteor.isModern, set in the HTML it was served), and the
// server answers its imports from that build, whatever the User-Agent says.

export const DYNAMIC_IMPORT_PATH = '/__meteor__/dynamic-import/fetch'
export const ARCH_HEADER = 'x-slatebox-arch'
export const ARCHS = Object.freeze(['web.browser', 'web.browser.legacy'])

/** The build a page runs, from Meteor.isModern. */
export const archOf = isModern => (isModern ? 'web.browser' : 'web.browser.legacy')

/** The build a request names, when it is one this server has; else null (the User-Agent decides). */
export function pinnedArch(value, clientPrograms) {
  if (typeof value !== 'string' || !ARCHS.includes(value)) return null
  if (!clientPrograms || !Object.prototype.hasOwnProperty.call(clientPrograms, value)) return null
  return value
}

/**
 * Pins a dynamic-import request to the build its page named, by filling in what
 * WebApp.categorizeRequest returns as is (req.browser, req.arch, req.modern). True when pinned.
 */
export function pinRequestArch(req, { clientPrograms, identifyBrowser }) {
  const arch = pinnedArch(req?.headers?.[ARCH_HEADER], clientPrograms)
  if (!arch) return false
  req.browser = identifyBrowser(req.headers['user-agent'])
  req.arch = arch
  req.modern = arch === 'web.browser'
  return true
}

const isDynamicImport = (url, origin) => {
  try {
    const parsed = new URL(url, origin)
    return parsed.origin === origin && parsed.pathname.endsWith(DYNAMIC_IMPORT_PATH)
  } catch { return false }
}
const canAddHeaders = () => typeof Headers === 'function'

/**
 * A fetch that adds the page's build to its own dynamic-import requests (same site only) and passes
 * everything else through untouched. Meteor's dynamic-import client calls the global fetch(url, init)
 * with a string URL and a POST.
 */
export function withArchHeader(fetchImpl, arch, origin) {
  const wrapped = function slateboxFetch(input, init) {
    let url = null
    if (typeof input === 'string') url = input
    else if (typeof URL === 'function' && input instanceof URL) url = input.href
    if (url === null || !canAddHeaders() || !isDynamicImport(url, origin)) return fetchImpl(input, init)
    const headers = new Headers(init?.headers || {})
    headers.set(ARCH_HEADER, arch)
    return fetchImpl(input, { ...(init || {}), headers })
  }
  wrapped.slateboxArch = arch
  return wrapped
}

// Meteor keeps each fetched module in IndexedDB under the version the PAGE expects. A page that met the
// mix-up above kept legacy modules under its modern versions, and would read them back after the fix
// (unchanged modules keep their version across releases). So each browser empties that cache once, while
// online (offline it is what opens lazy pages); the next import() fetches the right build again. Emptied,
// not deleted: a delete waits for every other open tab to let go, and Meteor's next open would wait too.
export const MODULE_CACHE_DB = 'MeteorDynamicImportCache'
export const MODULE_CACHE_DB_VERSION = 2 // dynamic-import/cache.js
export const MODULE_CACHE_STORE = 'sourcesByVersion'
export const MODULE_CACHE_PURGED_KEY = 'sb-module-cache-purged'
export const MODULE_CACHE_PURGE_VERSION = '1'

/** Empties Meteor's dynamic-module cache once per browser. Resolves true once it is empty (or never existed). */
export function purgeModuleCacheOnce({ indexedDB, storage, online }) {
  try {
    if (!indexedDB || !storage || !online) return Promise.resolve(false)
    if (storage.getItem(MODULE_CACHE_PURGED_KEY) === MODULE_CACHE_PURGE_VERSION) return Promise.resolve(false)
    const done = () => {
      try { storage.setItem(MODULE_CACHE_PURGED_KEY, MODULE_CACHE_PURGE_VERSION) } catch { /* tried again next load */ }
      return true
    }
    return new Promise((resolve) => {
      let fresh = false
      const request = indexedDB.open(MODULE_CACHE_DB, MODULE_CACHE_DB_VERSION)
      // No cache yet: nothing to empty, and Meteor makes its own when it first needs one.
      request.onupgradeneeded = (event) => { fresh = true; event.target.transaction.abort() }
      request.onerror = () => resolve(fresh ? done() : false)
      request.onsuccess = (event) => {
        const db = event.target.result
        if (!db.objectStoreNames.contains(MODULE_CACHE_STORE)) { db.close(); resolve(done()); return }
        const txn = db.transaction([MODULE_CACHE_STORE], 'readwrite')
        txn.objectStore(MODULE_CACHE_STORE).clear()
        txn.oncomplete = () => { db.close(); resolve(done()) }
        txn.onerror = () => { db.close(); resolve(false) }
        txn.onabort = () => { db.close(); resolve(false) }
      }
    })
  } catch { return Promise.resolve(false) }
}
