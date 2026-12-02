// The page names its build on every later import() (imports/api/common/client-arch.mjs), so the
// server answers them from the build this page runs. First import of client/main.jsx.
import { Meteor } from 'meteor/meteor'
import { archOf, purgeModuleCacheOnce, withArchHeader } from '../imports/api/common/client-arch.mjs'

if (typeof window !== 'undefined' && typeof window.fetch === 'function' && !window.fetch.slateboxArch) {
  window.fetch = withArchHeader(window.fetch.bind(window), archOf(Meteor.isModern), window.location.origin)
}

// Modules kept by a page that met the mix-up are emptied once, before the first import() reads that
// cache (this open and its clear are queued ahead of Meteor's first open of the same database).
if (typeof window !== 'undefined') {
  let storage = null
  try { storage = window.localStorage } catch { /* private mode: nothing kept either */ }
  purgeModuleCacheOnce({ indexedDB: window.indexedDB, storage, online: window.navigator?.onLine !== false })
}
