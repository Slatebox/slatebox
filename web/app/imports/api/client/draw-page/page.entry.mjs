// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What /draw runs before the app (public/draw-link/page.js, made by scripts/draw-page.mjs; served by
// server/first-load/draw-shell.mjs, whose words are already on the screen). A worker lays the link's diagram out
// (layout.entry.mjs) and this paints it (paint.mjs), so the page's own thread is free to answer a finger. The app, 1.5 MB
// of script, starts only when the person asks for what needs it (common/draw-hand-off.mjs): the link's reader wants a picture first.
//
// Nothing of the diagram leaves the page here, and nothing is stored: the worker is a file of ours that never asks for
// anything, the tab's title never names the diagram, and the two counts (count.mjs) never mention it.
import { CANVAS, inkCanvas } from '../../../ui/common/canvasTheme.mjs'
import { pageDark } from '../../common/page-mode.mjs'
import { camera } from './camera.mjs'
import { countOpen } from './count.mjs'
import { DRAW_PAGE_ID, startApp } from '../../common/draw-hand-off.mjs'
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

const state = { draw: null, want: null, keep: null, counted: false, problem: null, leave: null }
window.sbDraw = state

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

/** The bundle and the chunks are asked for, not run, once the picture is there: Edit then waits for no download. */
function warm() {
  if (warmed || navigator.connection?.saveData) return
  warmed = true
  const ask = () => {
    for (const tag of doc.querySelectorAll('script[data-sb-bundle]')) {
      const hint = doc.createElement('link')
      hint.rel = 'prefetch'
      hint.as = 'script'
      hint.href = tag.getAttribute('src')
      doc.head.appendChild(hint)
    }
  }
  if (window.requestIdleCallback) window.requestIdleCallback(ask, { timeout: 4000 }); else setTimeout(ask, 1000)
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
  if (state.keep) state.keep(what); else startApp(doc)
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
state.leave = () => {
  turn += 1
  look.stop()
  worker?.terminate()
  window.removeEventListener('hashchange', read)
  page.remove()
}

// The app draws the link itself: this page's words stay until it has.
function handOver(reason) {
  if (reason) console.error('Diagram link', reason)
  turn += 1
  state.draw = null
  startApp(doc)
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
  warm()
}

let grown = null
function heard({ data }) {
  if (data.turn !== turn) return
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
}

share.addEventListener('click', () => keep('share'))
edit.addEventListener('click', () => keep('edit'))
window.addEventListener('hashchange', read)
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', ink)
window.addEventListener('storage', ({ key }) => { if (key === 'mui-mode') ink() })
// (the page's own script started it, so the two files come together)
worker = window.sbDrawWorker
worker.onmessage = heard
worker.onerror = (event) => handOver(event.message || 'the layout did not load')
ink()
read()
