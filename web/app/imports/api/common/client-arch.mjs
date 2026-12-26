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
// server answers its imports from that build, whatever the User-Agent says. Two ways, the first wins:
//  - a header on each of the page's own import() requests. Meteor's dynamic-import calls meteor/fetch,
//    whose fetch was bound at package load (replacing window.fetch later never reaches it); it asks
//    Package['accounts-express'].handleFetch on every call, so the header goes in there;
//  - a cookie scoped to the dynamic-import path, set at start and whenever the tab comes back to the
//    front, which every such POST carries by itself.

export const DYNAMIC_IMPORT_PATH = '/__meteor__/dynamic-import/fetch'
export const ARCH_HEADER = 'x-slatebox-arch'
export const ARCH_COOKIE = 'sb_arch'
export const ARCHS = Object.freeze(['web.browser', 'web.browser.legacy'])

/** The build a page runs, from Meteor.isModern. */
export const archOf = isModern => (isModern ? 'web.browser' : 'web.browser.legacy')

/** The build a request names, when it is one this server has; else null (the User-Agent decides). */
export function pinnedArch(value, clientPrograms) {
  if (typeof value !== 'string' || !ARCHS.includes(value)) return null
  if (!clientPrograms || !Object.prototype.hasOwnProperty.call(clientPrograms, value)) return null
  return value
}

/** The build named by the page's cookie in a Cookie header (raw handlers run before cookie parsing). */
export function cookieArch(cookieHeader) {
  if (typeof cookieHeader !== 'string') return null
  const found = cookieHeader.split(';').map(part => part.split('=')).find(([name]) => name.trim() === ARCH_COOKIE)
  return found && found.length === 2 ? decodeURIComponent(found[1].trim()) : null
}

/**
 * Pins a dynamic-import request to the build its page named, by filling in what
 * WebApp.categorizeRequest returns as is (req.browser, req.arch, req.modern). True when pinned.
 */
export function pinRequestArch(req, { clientPrograms, identifyBrowser }) {
  const arch = pinnedArch(req?.headers?.[ARCH_HEADER], clientPrograms) ||
    pinnedArch(cookieArch(req?.headers?.cookie), clientPrograms)
  if (!arch) return false
  req.browser = identifyBrowser(req.headers['user-agent'])
  req.arch = arch
  req.modern = arch === 'web.browser'
  return true
}

/** The cookie a page sets: only sent to the dynamic-import path (under ROOT_URL_PATH_PREFIX), same site. */
export function archCookie(arch, { prefix = '', secure = false } = {}) {
  return `${ARCH_COOKIE}=${encodeURIComponent(arch)}; Path=${prefix}/__meteor__/dynamic-import; SameSite=Lax${secure ? '; Secure' : ''}`
}

const isDynamicImport = (url, origin) => {
  try {
    const parsed = new URL(url, origin)
    return parsed.origin === origin && parsed.pathname.endsWith(DYNAMIC_IMPORT_PATH)
  } catch { return false }
}
const canAddHeaders = () => typeof Headers === 'function'

/** The options a dynamic-import request goes out with: the caller's, plus the page's build. */
export function withArch(url, options, arch, origin) {
  if (typeof url !== 'string' || !canAddHeaders() || !isDynamicImport(url, origin)) return options
  const headers = new Headers((options && options.headers) || {})
  headers.set(ARCH_HEADER, arch)
  return { ...(options || {}), headers }
}

/**
 * The hook meteor/fetch calls for every request (Package['accounts-express'].handleFetch(url, options,
 * rawFetch)): adds the page's build to its own dynamic imports, then hands over to the hook that was
 * there before (accounts-express, when an app has it) or to the plain fetch.
 */
export function archFetchHook(arch, origin, previous) {
  const hook = function slateboxArchFetch(url, options, rawFetch) {
    const sent = withArch(url, options, arch, origin)
    return typeof previous === 'function' ? previous(url, sent, rawFetch) : rawFetch(url, sent)
  }
  hook.slateboxArch = arch
  return hook
}

/** Installs the hook on Package (keeping any accounts-express already there). */
export function installArchHook(Package, arch, origin) {
  const current = Package['accounts-express']
  if (current && current.handleFetch && current.handleFetch.slateboxArch) return current.handleFetch
  const hook = archFetchHook(arch, origin, current && current.handleFetch && current.handleFetch.bind(current))
  if (current) Object.assign(current, { handleFetch: hook })
  else Object.assign(Package, { 'accounts-express': { handleFetch: hook } })
  return hook
}

// Meteor keeps each fetched module in IndexedDB under the version the PAGE expects. A page that met the
// mix-up above kept legacy modules under its modern versions, and would read them back after the fix
// (unchanged modules keep their version across releases). So each browser empties that cache once, while
// online (offline it is what opens lazy pages); the next import() fetches the right build again. Emptied,
// not deleted: a delete waits for every other open tab to let go, and Meteor's next open would wait too.
// '2': once more, for the files of another release kept under this one's names (packages/dynamic-import/client.js ask).
export const MODULE_CACHE_DB = 'MeteorDynamicImportCache'
export const MODULE_CACHE_DB_VERSION = 2 // dynamic-import/cache.js
export const MODULE_CACHE_STORE = 'sourcesByVersion'
export const MODULE_CACHE_PURGED_KEY = 'sb-module-cache-purged'
export const MODULE_CACHE_PURGE_VERSION = '2'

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
