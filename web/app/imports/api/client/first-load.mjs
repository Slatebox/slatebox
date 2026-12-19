// What a first visit to a slate waits for, and what it need not (2026-12-06 first-load fix for the launch).
// /new, its aliases and /canvas/<id> end on a slate: there the chunks the slate asks for one after another are
// fetched together at start (client/canvas-prefetch.js), and code no first slate needs (the enterprise chunk,
// client/enterprise.js) waits until the slate has drawn, so it never shares a slow link with the canvas. The library,
// an item's page and /courses wait for their own page the same way (page-drawn.mjs).
import { firstPage } from '../common/draw-hand-off.mjs'
import { hasCourseShell, hasServerPage, pageDrawn } from './page-drawn.mjs'

/** How long the enterprise chunk waits after a course's first stop is drawn, unless the learner acts first (ms). */
export const COURSE_QUIET_MS = 20000
import { homeStart } from '../common/home-start.mjs'

// Pages that open a slate: /new (and /start, /canvas/new, which lead there) and /canvas/<id>.
export const SLATE_PATH = /^\/(new|start|canvas)(\/|$)/
export const opensSlate = (pathname = '') => SLATE_PATH.test(pathname)

// The chunks a first slate asks for: first the start page's question (/new), the canvas page itself, its toolbar and
// a slate made from a brief (all four load with import() since public routes stopped carrying the engine,
// 2026-12-11), the canvas's presence corner (its own chunk since 2026-12-15), then, in four rounds once it opens, Ask Slatebox, a board's conversation and its chat grammar, the
// live-editing link (yjs, y-websocket), the boards and their rules, Undo/Redo and the board controls, and the library. Paths are relative to
// client/canvas-prefetch.js.
export const SLATE_CHUNKS = Object.freeze([
  '../imports/ui/pages/FirstSlate',
  '../imports/ui/pages/Canvas',
  '../imports/ui/components/CanvasToolbar',
  '../imports/ui/pages/NewCreativeSlate',
  // who's here and the agents on the slate, out of the canvas page's chunk since 2026-12-15 (common/later-parts.mjs)
  '../imports/ui/components/presence/CanvasPresence',
  '../imports/ui/components/NativeCanvasConversation',
  '../imports/ui/components/workshop/WorkshopConversation',
  '../imports/api/common/board-chat.mjs',
  '../imports/ui/components/UndoRedoControls',
  '../imports/ui/components/library/LibraryView',
  'yjs',
  'y-websocket',
  'slateboxjs/boards',
  'slateboxjs/workshops/behaviour',
  'slateboxjs/workshops/controls',
])

// My Slates (/) for someone signed in: the list, and the canvas a slate opens on from it, and the header's account
// menu and the pay sheet's host (each its own chunk since 2026-12-13, loaded for a session: Main.jsx, App.jsx). Never for
// someone signed out (/ sends them to sign in), so a visitor's first page fetches no engine.
export const HOME_CHUNKS = Object.freeze([
  '../imports/ui/pages/MySlates',
  '../imports/ui/pages/Canvas',
  '../imports/ui/components/CanvasToolbar',
  '../imports/ui/components/AccountMenu',
  '../imports/ui/components/billing/pay/PaySheetHost',
])
/** Whether this page is My Slates for someone with a session (Meteor keeps its login token in localStorage). */
export function opensHome(pathname = '', storage = null) {
  if (pathname !== '/' && pathname !== '') return false
  // a getter: reading window.localStorage itself throws where storage is blocked
  try { return Boolean((typeof storage === 'function' ? storage() : storage)?.getItem('Meteor.loginToken')) } catch { return false }
}

// app.slatebox.com/ for a first visit: where the server says the app goes next (common/home-start.mjs).
export { HOME_START_ATTR, homeStart } from '../common/home-start.mjs'

/**
 * Downloads and installs the slate's chunks without running them (Meteor's module.prefetch): nothing changes for
 * the page until it imports one, and then it is already here. One request for all, made in the same tick.
 * @param {{ prefetch?: (id: string) => Promise<unknown> }} mod the calling file's Meteor `module`
 * @returns {Promise<number>} how many were fetched or already here
 */
export function prefetchSlateChunks(mod, chunks = SLATE_CHUNKS) {
  if (typeof mod?.prefetch !== 'function') return Promise.resolve(0)
  return Promise.all(chunks.map((id) => {
    try { return mod.prefetch(id).then(() => 1, () => 0) } catch { return 0 }
  })).then((done) => done.reduce((a, b) => a + b, 0))
}

/**
 * Runs `run` once: at once on a page that opens no slate and came with no page of the server's; on one that opens a
 * slate, when the browser is next idle after the slate has drawn its notes or the start page's job picker shows; on
 * the library, an item's page or /courses (served with their words in the HTML, page-drawn.mjs), when the browser is
 * next idle after the app has drawn that page itself; or after `wait` ms without either, or at the person's first key
 * or pointer press, whichever comes first.
 * @param {Window} win
 * @param {() => void} run
 */
export function afterFirstSlate(win, run, { wait = 15000, every = 250, idleTimeout = 3000, notes = 50, settle = 6000, courseQuiet = COURSE_QUIET_MS } = {}) {
  let done = false
  let timer = null
  const presses = ['keydown', 'pointerdown']
  const early = () => go()
  const cleanup = () => {
    if (timer !== null) win.clearTimeout(timer)
    for (const type of presses) win.removeEventListener?.(type, early, true)
  }
  function go() {
    if (done) return
    done = true
    cleanup()
    run()
  }
  // a public page served with its words: its own chunk first (the enterprise chunk is 450 KB and 0.6 s of a phone's
  // main thread, and nothing on these pages needs it before they draw)
  // a first visit on / goes straight to /new (homeStart): a slate page too, so the chunk waits for its job picker
  // and so is a diagram link's: the app is started there by Edit or Share, which open its slate
  const slate = opensSlate(win.location?.pathname) || Boolean(homeStart(win.document, win.location?.pathname)) || Boolean(firstPage(win))
  const serverPage = !slate && hasServerPage(win.document) && !pageDrawn(win.document)
  if (!slate && !serverPage) { go(); return }
  const idle = () => (typeof win.requestIdleCallback === 'function' ? win.requestIdleCallback(go, { timeout: idleTimeout }) : win.setTimeout(go, 200))
  // Drawn: the slate's SVG holds its notes (an empty <svg> comes first, before the board's chunks have arrived), or
  // the SVG has stood for `settle` ms (a slate with few notes).
  const svg = () => win.document?.querySelector?.('#slateCanvas svg')
  let svgSince = null
  const drawn = () => {
    const el = svg()
    if (!el) { svgSince = null; return false }
    svgSince ??= Date.now()
    return (el.querySelectorAll?.('*').length ?? 0) > notes || Date.now() - svgSince >= settle
  }
  // The start page's job picker (/new for a first-time guest: pages/FirstSlate.jsx) holds no slate but carries an
  // enterprise slot ("Turn a call into a slate"): waiting there would pop that card in later and push the jobs down.
  const picking = () => Boolean(win.document?.querySelector?.('[data-start-talk]'))
  const started = Date.now()
  // A course's player (its first stop served in the HTML: page-drawn.mjs hasCourseShell) needs nothing of the chunk: once
  // the stop is drawn the chunk waits on for the learner's first key or press, or `courseQuiet` ms, so its evaluation
  // never lands among the course's own first tasks.
  const course = serverPage && hasCourseShell(win.document)
  const poll = () => {
    timer = null
    if (done) return
    if (course && pageDrawn(win.document)) timer = win.setTimeout(idle, courseQuiet)
    else if ((serverPage ? pageDrawn(win.document) : drawn() || picking()) || Date.now() - started >= wait) idle()
    else timer = win.setTimeout(poll, every)
  }
  for (const type of presses) win.addEventListener?.(type, early, true)
  poll()
}
