// Parts of the canvas page that load after the canvas (canvas lazy panels, 2026-12-15): the comments drawer and the
// presence corner (who's here, agents on the slate). Before, both were in the canvas page's own chunk, so a slate's
// first load downloaded and ran them (react-mentions with the drawer, about 90 KB of source) before a note was drawn.
// Now each is its own chunk:
// - presence is fetched with the canvas (first-load.mjs SLATE_CHUNKS) and run as soon as the page asks, so who's here
//   shows when the slate does;
// - the comments drawer is fetched when the browser is next idle after the slate is drawn, or at once when a thread
//   is opened (a comment note's edit, a phone's tap, a ?note= link to a comment note), whichever comes first.
//
// MIT, no Meteor, no React (scripts/canvas-lazy-panels.test.mjs).

/**
 * One load, shared: `load` runs once; a failure lets the next call try again. `.loaded()` is the module once it has
 * arrived (null before), so a page that mounts again draws the part in its first render.
 * @template T
 * @param {() => Promise<T>} load
 * @returns {(() => Promise<T>) & { loaded: () => T | null }}
 */
export function loadOnce(load) {
  let pending = null
  let done = null
  const go = () => {
    if (done) return Promise.resolve(done)
    if (!pending) {
      pending = Promise.resolve().then(load).then((mod) => {
        done = mod
        return mod
      }, (error) => {
        pending = null
        throw error
      })
    }
    return pending
  }
  go.loaded = () => done
  return go
}

/** How long a part waits for an idle browser at most (ms) before it loads anyway. */
export const IDLE_TIMEOUT_MS = 3000

/**
 * Runs `run` when the browser is next idle (requestIdleCallback, at most `timeout` ms later), or after `fallback` ms
 * where there is no requestIdleCallback (Safari). Returns a cancel.
 * @param {{ requestIdleCallback?: Function, cancelIdleCallback?: Function, setTimeout: Function, clearTimeout: Function }} win
 */
export function whenIdle(win, run, { timeout = IDLE_TIMEOUT_MS, fallback = 1500 } = {}) {
  if (typeof win?.requestIdleCallback === 'function') {
    const handle = win.requestIdleCallback(() => run(), { timeout })
    return () => win.cancelIdleCallback?.(handle)
  }
  const timer = win.setTimeout(() => run(), fallback)
  return () => win.clearTimeout(timer)
}

/** How long a part that failed to load waits before it asks again (ms). */
export const RETRY_MS = 5000

/**
 * Loads a part's chunk for as long as the part is on the page: `arrived(mod)` once it is here; a failure (offline, a
 * deploy that replaced the chunk) asks again `retryMs` later, so a part already mounted (the presence corner, a drawer
 * a thread asked for) still shows once the network is back, never only after a reload (review of canvas lazy panels,
 * 2026-12-15). Returns a stop for the part's unmount.
 * @param {() => Promise<any>} load a loadOnce load
 * @param {(mod: any) => void} arrived
 */
export function keepLoading(load, arrived, { setTimeout: later = setTimeout, clearTimeout: cancel = clearTimeout, retryMs = RETRY_MS } = {}) {
  let live = true
  let timer = null
  const go = () => {
    timer = null
    Promise.resolve().then(load).then((mod) => { if (live) arrived(mod) }, () => { if (live) timer = later(go, retryMs) })
  }
  go()
  return () => {
    live = false
    if (timer !== null) cancel(timer)
  }
}
