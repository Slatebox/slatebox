// The app's start in slices (public pages TBT, 2026-12-11). The browser runs the whole eager bundle as one script, and
// Meteor used to evaluate the app's every module (React, Material UI, the shell's components: about 130 ms on a laptop,
// 0.5 s on a phone) inside that one task, so a phone could not answer a tap for that long while the server's page was
// already on screen. client/boot.js now evaluates the same modules first, in the order client/main.jsx would reach them
// (client/boot-warm.js), a few at a time, giving the browser the thread back between slices; then client/main.jsx, whose
// imports are by then already evaluated.
//
// Meteor's start waits for it: the main module's exports are a promise that Meteor's loader (core-runtime) waits on, as it
// does for a module with a top-level await. Meteor.startup callbacks, the login resume among them, run after the last
// slice, in the order they always did. A Meteor that no longer waits still starts the app; only its start runs earlier.
//
// MIT, no Meteor, no React (scripts/boot-slices.test.mjs).

/** One slice's budget: a phone is about 4x slower, so 8 ms here stays under the 50 ms a long task starts at. */
export const SLICE_MS = 8

/** Whether `error` says that `id` is not in this build (a warm list a little behind the code): that step is skipped. */
export const missingModule = (error, id) => Boolean(error) && (error.code === 'MODULE_NOT_FOUND' || String(error.message || '').startsWith('Cannot find module')) &&
  String(error.message || '').includes(String(id))

/**
 * Gives the thread back to the browser: a task of its own (scheduler.yield where there is one, else a MessageChannel
 * message). Never a timer: a tab opened in the background clamps timers to one a second.
 */
export function browserPause(win = globalThis) {
  if (typeof win?.scheduler?.yield === 'function') return () => win.scheduler.yield()
  if (typeof win?.MessageChannel === 'function') {
    return () => new Promise((resolve) => {
      const channel = new win.MessageChannel()
      channel.port1.onmessage = () => { channel.port1.close(); resolve() }
      channel.port2.postMessage(null)
    })
  }
  return null
}

/**
 * Runs `steps` (functions) in order, pausing whenever one slice has run `budget` ms, then `last()` in a slice of its own.
 * The first slice runs at once, in the caller's task, unless `pauseFirst`: then it waits for the next task too. The app's
 * start (client/boot.js) pauses first: its caller's task is the bundle's own script, Meteor's packages and the module
 * table already the page's longest task, and the first slice (its budget and one module more) was added to it (r9 /new
 * TBT, 2026-12-14). A step whose module is not in this build is skipped; any other error stops the start, as it would
 * have. With no way to pause (`pause` null), or a page nobody sees yet (`hidden`), everything runs at once.
 * @returns {Promise<any>} what `last()` returns
 */
export function runInSlices(steps, last, { now = () => Date.now(), pause = null, budget = SLICE_MS, hidden = () => false, ids = [], pauseFirst = false } = {}) {
  return new Promise((resolve, reject) => {
    let next = 0
    const finish = () => {
      try { resolve(last()) } catch (error) { reject(error) }
    }
    const slice = () => {
      const start = now()
      try {
        while (next < steps.length) {
          const at = next
          next += 1
          try {
            steps[at]()
          } catch (error) {
            if (!missingModule(error, ids[at] ?? '')) throw error
          }
          if (pause && !hidden() && now() - start >= budget) {
            pause().then(slice, reject)
            return
          }
        }
      } catch (error) {
        reject(error)
        return
      }
      if (pause && !hidden()) pause().then(finish, reject)
      else finish()
    }
    if (pauseFirst && pause && !hidden()) pause().then(slice, reject)
    else slice()
  })
}

/**
 * The main module's exports for a start that is still running: a promise Meteor's loader waits on before it runs
 * Meteor.startup (core-runtime checkAsyncModule: an own `__reifyAsyncModule`, and `then`).
 */
export function asMainModule(promise, exports = {}) {
  Object.defineProperty(promise, '__reifyAsyncModule', { value: exports, enumerable: false, configurable: true })
  return promise
}

/**
 * One at a time, each in a task of its own: `run(job)` waits for the jobs before it, gives the thread back (`pause`),
 * then runs `job` and answers what it answers. Library cards' pictures used to be drawn back to back as their contents
 * came in, one long task of every picture on screen (90 ms on a laptop at /library, 2026-12-11).
 * @returns {(job: () => any) => Promise<any>}
 */
export function oneTaskEach(pause = browserPause()) {
  let last = Promise.resolve()
  return (job) => {
    const turn = last.then(() => (pause ? pause() : undefined)).then(job)
    last = turn.then(() => {}, () => {})
    return turn
  }
}
