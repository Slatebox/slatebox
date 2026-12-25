// The page names its build on every later import() (imports/api/common/client-arch.mjs), so the
// server answers them from the build this page runs. First import of client/main.jsx, so it is in place
// before any import() is made.
/* global Package */
import { Meteor } from 'meteor/meteor'
import { archCookie, archOf, installArchHook, purgeModuleCacheOnce } from '../imports/api/common/client-arch.mjs'

if (typeof window !== 'undefined') {
  const arch = archOf(Meteor.isModern)
  // Each import() request: meteor/fetch asks this hook on every call.
  installArchHook(Package, arch, window.location.origin)
  // And the cookie every such request carries, set again when this tab comes back to the front (another
  // tab of the other build may have set it meanwhile).
  const prefix = window.__meteor_runtime_config__?.ROOT_URL_PATH_PREFIX || '' // eslint-disable-line no-underscore-dangle
  const setCookie = () => {
    try { document.cookie = archCookie(arch, { prefix, secure: window.location.protocol === 'https:' }) } catch { /* cookies off: the header still says it */ }
  }
  setCookie()
  window.addEventListener('focus', setCookie)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setCookie() })

  // Modules kept by a page that met the mix-up are emptied once, before the first import() reads that
  // cache (this open and its clear are queued ahead of Meteor's first open of the same database).
  let storage = null
  try { storage = window.localStorage } catch { /* private mode: nothing kept either */ }
  try {
    purgeModuleCacheOnce({ indexedDB: window.indexedDB, storage, online: window.navigator?.onLine !== false })
  } catch { /* the browser refuses its database too: no modules were kept */ }
}
