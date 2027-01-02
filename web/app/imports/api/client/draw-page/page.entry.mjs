// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What /draw runs before the app (public/draw-link/page.js, made by scripts/draw-page.mjs; served by
// server/first-load/draw-shell.mjs, whose words are already on the screen). A worker lays the link's diagram out
// (layout.entry.mjs) and this paints it (paint.mjs), so the page's own thread is free to answer a finger. The app, 1.5 MB
// of script, starts only when the person asks for what needs it (common/draw-hand-off.mjs): the link's reader wants a picture
// first. Its code is fetched ahead, not run, once the picture is there (code.entry.mjs), so Edit does not wait for it.
//
// Nothing of the diagram leaves the page here, and nothing of it is stored: the layout's worker is a file of ours that never
// asks for anything, the one that fetches code is told nothing of the diagram, the tab's title never names it, and the two
// counts (count.mjs) never mention it.
import { CANVAS, inkCanvas } from '../../../ui/common/canvasTheme.mjs'
import { purgeModuleCacheOnce } from '../../common/client-arch.mjs'
import { pageDark } from '../../common/page-mode.mjs'
import { askScript } from './ask-script.mjs'
import { camera } from './camera.mjs'
import { countOpen } from './count.mjs'
import { DRAW_PAGE_ID, WAITS, startApp } from '../../common/draw-hand-off.mjs'
import { paintPicture } from './paint.mjs'

const doc = document
const page = doc.getElementById(DRAW_PAGE_ID)
const part = (name) => page.querySelector(`[data-draw="${name}"]`)
const [title, line, view, share, edit] = ['name', 'line', 'view', 'share', 'edit'].map(part)
const words = { title: title.textContent, line: line.textContent, share: share.textContent, edit: edit.textContent }
const slice = 12 // ms of painting before the thread is given back

let turn = 0 // the link being read: a late answer for an earlier one is dropped
let worker = null
let svg = null
let told = false
let warmed = false
let ahead = null // the worker that fetches the app's code
let started = false // the app's script was asked to run
let gone = false // and did not arrive
let handed = false // the app is to draw the link itself (handOver)
// what was pressed before the page was loaded again (lost)
const AGAIN = 'sb-draw-again'
let repeat = null
try { repeat = window.sessionStorage.getItem(AGAIN); window.sessionStorage.removeItem(AGAIN) } catch { /* no storage */ }
let retried = Boolean(repeat)
const bundle = () => [...doc.querySelectorAll('script[data-sb-bundle]')]

const state = { draw: null, want: null, keep: null, counted: false, problem: null, leave: null }
window.sbDraw = state
// The app starts from here, so its loss is said here (lost) and client/main.html leaves it to us. Not when draw-shell.mjs let
// it go before this script came: its tag is gone then, and main.html asks again and says it.
window.sbDrawStarts = doc.documentElement.hasAttribute(WAITS)

const pause = () => (window.scheduler?.yield ? window.scheduler.yield() : new Promise((resolve) => { setTimeout(resolve, 0) }))
/** Painting in pieces of `slice` ms (paint.mjs). */
function pieces() {
  let since = performance.now()
  return { late: () => performance.now() - since >= slice, turn: () => pause().then(() => { since = performance.now() }) }
}
const ready = (on) => { for (const button of [share, edit]) button.disabled = !on }
function say(text, bad = false) {
  line.textContent = text
  line.classList.toggle('sb-draw-bad', bad)
  if (bad) line.setAttribute('role', 'alert'); else line.removeAttribute('role')
}

// Someone who pays for every megabyte, or waits long for each, gets the app's code when they ask for it.
const thrifty = () => {
  const link = navigator.connection
  return Boolean(link?.saveData) || /2g$/.test(link?.effectiveType ?? '') || Boolean(window.matchMedia?.('(prefers-reduced-data: reduce)').matches)
}

/** The app's code is asked for, not run, once the picture is there and the page is idle (code.entry.mjs). */
function warm() {
  if (warmed || started || thrifty()) return
  warmed = true
  const config = window.__meteor_runtime_config__ || {}
  // (a development server keeps no copies)
  if (config.meteorEnv?.NODE_ENV !== 'production') return
  const ask = async () => {
    if (started) return
    // The app empties its store of modules once in each browser, at its first start: a stranger's, so all that comes here
    // would be thrown away at Edit. That is done now instead, and the app then finds it done.
    let storage = null
    try { storage = window.localStorage } catch { /* none is kept */ }
    try { await purgeModuleCacheOnce({ indexedDB: window.indexedDB, storage, online: navigator.onLine !== false }) } catch { return }
    if (started) return
    try {
      ahead = new Worker(page.dataset.code)
      ahead.onerror = (event) => event.preventDefault()
      ahead.postMessage({ scripts: bundle().map((tag) => tag.src), key: config.dynamicImportVersions })
    } catch { /* the app fetches it all when it starts */ }
  }
  if (window.requestIdleCallback) window.requestIdleCallback(ask, { timeout: 4000 }); else setTimeout(ask, 1000)
}

// The app's script can fail to arrive though it was asked for again (ask-script.mjs), most likely after a deploy while
// this page was open: its file then has a new name.
// The page is loaded again (the link is in its address) and what was pressed is pressed again, once; then, or with no
// connection, the person is told and can press again.
function lost() {
  if (state.keep) return
  gone = true
  if (handed) { failed('Slatebox did not load. Check your connection and reload the page.'); return }
  if (!state.want) return
  if (navigator.onLine === false || retried) {
    retried = false
    state.problem('Slatebox did not load. Check your connection, then try again.')
    return
  }
  try { window.sessionStorage.setItem(AGAIN, state.want) } catch { /* they press it again */ }
  window.location.reload()
}

/** Starts the app, once, under this page. */
function start() {
  if (started) return
  started = true
  ahead?.postMessage({ stop: true })
  const wanted = bundle().map((tag) => tag.src)
  startApp(doc)
  const scripts = [...doc.scripts].filter((script) => wanted.includes(script.src))
  // (a server with no such file can answer with a page, which runs nothing)
  const arrived = () => { if (!window.Meteor) lost() }
  scripts.forEach((script, at) => askScript(script, { lost, arrived: at === scripts.length - 1 ? arrived : null }))
}

// Told once, after the link's own work: the visit, and the link opened when it drew.
function tell(opened) {
  if (told) return
  told = true
  setTimeout(() => { state.counted = countOpen(window, { opened }) }, 0)
}

function keep(what) {
  if (state.want || !state.draw) return
  state.want = what
  ready(false)
  say(words.line)
  part(what).textContent = 'Opening'
  if (state.keep) { state.keep(what); return }
  if (gone) { lost(); return }
  // (the word first: the app's script, when it is here already, holds a phone for a second)
  if (window.requestAnimationFrame && !doc.hidden) window.requestAnimationFrame(() => setTimeout(start, 0)); else start()
  // the app came but never took over (its page's code did not arrive): not a button that says Opening for ever
  setTimeout(() => { if (state.want && !state.keep) { gone = true; retried = false; state.problem('Slatebox is taking long to load. Check your connection, then try again.') } }, 60000)
}
state.problem = (text) => {
  state.want = null
  share.textContent = words.share
  edit.textContent = words.edit
  ready(true)
  say(text, true)
}

const ink = () => {
  const mode = pageDark(window) ? 'dark' : 'light'
  page.classList.toggle('sb-dark', mode === 'dark')
  if (mode === 'dark') view.setAttribute('data-sb-canvas', 'dark'); else view.removeAttribute('data-sb-canvas')
  view.style.setProperty('--sb-canvas-bg', CANVAS.dark.background)
  if (svg) inkCanvas(view, mode)
}

const look = camera(view, { onPress: () => keep('edit') })
function quit() {
  worker?.terminate()
  clearTimeout(waiting)
  window.removeEventListener('hashchange', read)
}
// The app has opened the slate's address: this page goes when the canvas shows its notes, so the drawing is not followed by
// an empty page and a splash. Not kept over a canvas that has something else to say, and not for long.
state.leave = () => {
  turn += 1
  look.stop()
  quit()
  state.draw = null // (Back from the canvas: the app draws the link itself)
  const since = performance.now()
  const path = window.location.pathname
  const go = () => {
    const over = window.location.pathname !== path || performance.now() - since > 4000
    if (over || doc.hidden || doc.querySelector('#slateCanvas [data-node-id]')) page.remove()
    else setTimeout(go, 50)
  }
  go()
}

// The app draws the link itself: this page's words stay until it has.
function handOver(reason) {
  if (reason) console.error('Diagram link', reason)
  turn += 1
  quit()
  handed = true
  state.draw = null
  start()
}

function failed(message) {
  state.draw = null
  page.classList.add('sb-draw-failed')
  part('problem').textContent = message
  tell(false)
}

async function drawn({ turn: mine, draw, name, count, picture: first }) {
  let picture = first
  state.draw = draw
  title.textContent = name
  view.setAttribute('aria-label', `Diagram: ${name}, ${count} notes`)
  // its words are measured in the face they are drawn in; a face that does not come holds nothing up
  await Promise.race([doc.fonts.load('20px Manrope').catch(() => {}), new Promise((resolve) => { setTimeout(resolve, 3000) })])
  if (mine !== turn) return
  let painted = await paintPicture(view, picture, { ...pieces(), viewBox: look.framed(picture.notes) })
  if (mine !== turn) { painted.svg.remove(); return }
  if (Object.keys(painted.grown).length) {
    const again = new Promise((resolve) => { grown = resolve })
    worker.postMessage({ turn: mine, grown: painted.grown })
    const taller = await again
    painted.svg.remove()
    if (mine !== turn) return
    picture = taller
    painted = await paintPicture(view, picture, { ...pieces(), viewBox: look.framed(picture.notes) })
    if (mine !== turn) { painted.svg.remove(); return }
  }
  svg = painted.svg
  look.show(svg, picture.notes)
  ink()
  svg.style.visibility = ''
  view.dataset.state = 'drawn'
  ready(!state.want)
  tell(true)
  if (repeat === 'edit' || repeat === 'share') keep(repeat)
  repeat = null
  warm()
}

let grown = null
let waiting = null
function heard({ data }) {
  if (data.turn !== turn) return
  clearTimeout(waiting)
  if (data.detail) { handOver(data.detail); return }
  if (data.error) { failed(data.error); return }
  if (!data.draw) { grown?.(data.picture); return }
  drawn(data).catch((error) => handOver(error))
}

function read() {
  if (state.want) return
  turn += 1
  svg?.remove()
  svg = null
  state.draw = null
  view.dataset.state = 'drawing'
  page.classList.remove('sb-draw-failed')
  title.textContent = words.title
  say(words.line)
  ready(false)
  worker.postMessage({ turn, hash: window.location.hash })
  // (a link is laid out in well under a second, at its largest: past this the worker's file is not coming)
  clearTimeout(waiting)
  waiting = setTimeout(() => handOver('the layout did not answer'), 30000)
}

share.addEventListener('click', () => keep('share'))
edit.addEventListener('click', () => keep('edit'))
// a mouse that rests on a button is a press about to come: the app starts then. (Not a finger going down: the app would hold
// the page when the press itself comes, 0.1 s later.)
for (const button of [share, edit]) {
  let resting = null
  button.addEventListener('pointerenter', ({ pointerType }) => { if (pointerType === 'mouse' && !button.disabled) resting = setTimeout(start, 60) })
  for (const type of ['pointerleave', 'pointerdown']) button.addEventListener(type, () => clearTimeout(resting))
}
window.addEventListener('hashchange', read)
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', ink)
window.addEventListener('storage', ({ key }) => { if (key === 'mui-mode') ink() })
// (the page's own script started it, so the two files come together)
worker = window.sbDrawWorker
worker.onmessage = heard
worker.onerror = (event) => handOver(event.message || 'the layout did not load')
ink()
read()
