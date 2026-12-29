// What a first visit to a slate waits for, and what it need not (2026-12-06 first-load fix for the launch).
// /new, its aliases and /canvas/<id> end on a slate: there the chunks the slate asks for one after another are
// fetched together at start (client/canvas-prefetch.js), and code no first slate needs (the enterprise chunk,
// client/enterprise.js) waits until the slate has drawn, so it never shares a slow link with the canvas. The library,
// an item's page and /courses wait for their own page the same way (page-drawn.mjs).
import { firstPage } from '../common/draw-hand-off.mjs'
import { SLATE_CHUNKS } from '../common/slate-chunks.mjs'
import { authShell } from '../common/auth-shell-here.mjs'
import { hasCourseShell, hasServerPage, pageDrawn } from './page-drawn.mjs'

/** How long the enterprise chunk waits after a course's first stop is drawn, unless the learner acts first (ms). */
export const COURSE_QUIET_MS = 20000
/** And on /login and /signup once the app's form is the one on the screen (ms). */
export const AUTH_QUIET_MS = 3000
import { homeStart } from '../common/home-start.mjs'

// Pages that open a slate: /new (and /start, /canvas/new, which lead there) and /canvas/<id>.
export const SLATE_PATH = /^\/(new|start|canvas)(\/|$)/
export const opensSlate = (pathname = '') => SLATE_PATH.test(pathname)

// (what they are, and why each: common/slate-chunks.mjs, read by the server too)
export { SLATE_CHUNKS }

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
// Sign in, and Create an account with the form it opens: fetched as the app starts, so the form the server painted
// (server/first-load/auth-shell.mjs) is taken over as soon as it can be.
export const AUTH_CHUNKS = Object.freeze({
  '/login': Object.freeze(['../imports/ui/pages/Login']),
  '/signup': Object.freeze(['../imports/ui/pages/SignUp', '../imports/ui/common/Register']),
})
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
 * Whose turn it is on the start page's line. Meteor answers imports in the order they were asked for, so whatever the page
 * still asks for after the canvas waits for all of the canvas (6.5 s on a slow phone, 2026-12-28). `stands()`: the page is
 * drawn and has asked for its own parts, or a slate is wanted now, or another page is coming. `slate`: the canvas's files (true),
 * or false where no start page asked for them.
 */
export function startLine({ limit = 6000, wait = (go, ms) => setTimeout(go, ms) } = {}) {
  let stands, slate = Promise.resolve(false)
  const stood = new Promise((resolve) => { stands = () => resolve() })
  return { stands, stood: () => Promise.race([stood, new Promise((resolve) => { wait(resolve, limit) })]), keep: (files) => { slate = Promise.resolve(files).then(() => true, () => true); return slate }, slate: () => slate }
}
export const startPage = startLine()

/** The start page's own parts (designs off, it has no DoorPage), then, once it stands, what the slate it leads to needs; however the first ones end. */
export const START_CHUNKS = Object.freeze(['../imports/ui/pages/FirstSlate', '../imports/ui/components/make/DoorPage'])
export const startPageFirst = (ask, canvas, line = startPage, { designs = true } = {}) => line.keep(ask(START_CHUNKS.slice(0, designs ? 2 : 1)).then(line.stood, line.stood).then(canvas))

/** Whether the start page's question the server painted still stands (server/first-load/new-shell-early.mjs). */
const servedQuestion = (doc) => { const el = doc?.getElementById?.('sb-new'); return Boolean(el && !el.hidden && el.hasAttribute?.('data-sb-hold')) }

/**
 * Runs `run` once: at once on a page that opens no slate and came with no page of the server's; on one that opens a
 * slate, when the browser is next idle after the slate has drawn its notes or the start page's job picker shows; on
 * /login and /signup, a moment after the app's form has taken over from the server's, or once the person has moved on (a
 * press in that form is not for the chunk); on
 * the library, an item's page or /courses (served with their words in the HTML, page-drawn.mjs), when the browser is
 * next idle after the app has drawn that page itself; or after `wait` ms without either, or at the person's first key
 * or pointer press, whichever comes first (`press: false`: no press counts, since the one that opens a slate would put the
 * chunk before that slate's own later files).
 * @param {Window} win
 * @param {() => void} run
 */
export function afterFirstSlate(win, run, { wait = 15000, every = 250, idleTimeout = 3000, notes = 50, settle = 6000, courseQuiet = COURSE_QUIET_MS, authQuiet = AUTH_QUIET_MS, press = true } = {}) {
  let done = false
  let timer = null
  const presses = ['keydown', 'pointerdown']
  // (typing or pressing on the page the server painted is no reason to fetch it: it would keep the app from coming)
  const early = () => { if (press && !servedQuestion(win.document)) go() }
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
  // the sign-in and sign-up forms need nothing of it either: it waits until the app has taken the form over and a moment
  // more (the person is typing), or until they have moved on
  const auth = !slate && Boolean(authShell(win.document))
  const formAt = win.location?.pathname
  const serverPage = !slate && hasServerPage(win.document) && !pageDrawn(win.document)
  if (!slate && !serverPage && !auth) { go(); return }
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
  let taken = null
  const poll = () => {
    timer = null
    if (done) return
    if (auth) {
      if (!authShell(win.document)) taken ??= Date.now()
      if (win.location?.pathname !== formAt) go()
      else if ((taken !== null && Date.now() - taken >= authQuiet) || Date.now() - started >= wait) idle()
      else timer = win.setTimeout(poll, every)
      return
    }
    if (course && pageDrawn(win.document)) timer = win.setTimeout(idle, courseQuiet)
    else if ((serverPage ? pageDrawn(win.document) : drawn() || picking()) || Date.now() - started >= wait) idle()
    else timer = win.setTimeout(poll, every)
  }
  if (!auth) for (const type of presses) win.addEventListener?.(type, early, true)
  poll()
}
