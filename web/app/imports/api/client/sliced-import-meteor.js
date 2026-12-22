// The Meteor side of sliced-import.mjs: slicedImport(module, id, () => import(id)) is import(id), with the chunk's
// modules evaluated in slices first. Call it with the calling file's own `module` and keep the literal import() beside
// it: the bundler learns from that import() which chunk this file may load (client/canvas-prefetch.js says why).
//
// What was fetched is read from Meteor's fetch hook (meteorInstall.fetch, set by the dynamic-import package; install.js
// hands it { [id]: { module, deps } }). It is wrapped once, as this file loads: every call goes through unchanged, and is asked again if it is lost (chunk-retry.mjs).
import { askAgain } from './chunk-retry.mjs'
import { browserPause, runInSlices } from './boot-slices.mjs'
import { importInSlices } from './sliced-import.mjs'

const watchers = new Set()
// Everything fetched since rememberFetches() was first called, by absolute id: a chunk fetched at start is installed
// before its page asks for it, so its modules are read from here when it is imported (sliced-import.mjs `known`).
const remembered = {}
let remembering = false

/** From now on, every fetch's modules are remembered (client/canvas-prefetch.js calls it before the start's prefetch). */
export function rememberFetches() {
  if (remembering || !installer()) return remembering
  remembering = true
  watchers.add((ids) => { Object.assign(remembered, ids) })
  return true
}

function installer() {
  const install = globalThis.Package?.modules?.meteorInstall
  if (typeof install !== 'function' || typeof install.fetch !== 'function') return null
  if (!install.fetch.slateboxWatched) {
    const original = install.fetch
    const watched = function fetch(...args) {
      for (const watcher of watchers) {
        try { watcher(args[0]) } catch { /* a watcher never stops a fetch */ }
      }
      return askAgain(() => original.apply(this, args))
    }
    watched.slateboxWatched = true
    install.fetch = watched
  }
  return install
}

if (typeof window !== 'undefined') installer()

const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now())
const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

/**
 * @param {{ prefetch: Function, require: Function }} mod the calling file's Meteor `module`
 * @param {string} id the same id as the import() in `load`
 * @param {() => Promise<any>} load the plain import()
 */
export function slicedImport(mod, id, load) {
  const pause = typeof window !== 'undefined' ? browserPause(window) : null
  if (!pause || hidden() || !mod || typeof mod.prefetch !== 'function' || !installer()) return load()
  return importInSlices({
    load,
    prefetch: () => mod.prefetch(id),
    watch: (fn) => {
      watchers.add(fn)
      return () => watchers.delete(fn)
    },
    require: (absolute) => mod.require(absolute),
    // a fetched module's import, resolved from that module (Meteor installs its stub before it asks for the fetch)
    resolve: (from, spec, entry) => (typeof entry?.module?.resolve === 'function' ? entry.module.resolve(spec) : null),
    // (the first slice in a task of its own: the task the answer arrives in has read, installed and ordered the modules)
    slices: (steps, last, ids) => runInSlices(steps, last, { now, pause, hidden, ids, pauseFirst: true }),
    known: () => remembered,
  })
}
