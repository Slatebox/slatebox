// The veil over the canvas between two slates of a drill (api/common/drill-zoom.mjs): one element on the page's
// body, so it outlives the canvas that raised it (the router mounts a new canvas for every slate) and stands in for
// the loading screen until the next slate is drawn and its zoom starts. It never stays: it lowers itself after
// VEIL_MAX_MS whatever happens to the next slate. Plus what a step in remembers for the step out (sessionStorage).
import { backVeilFor, drillFor } from '/imports/api/common/drill-zoom.mjs'

export const VEIL_MAX_MS = 4000
const DRILL_KEY = 'sb-drill'
const CAMERAS_KEY = 'sb-drill-cameras'

let veil = null
let veilTimer = 0

/** Cover `canvas` (its box on screen) with `color` at once. */
export function raiseVeil(canvas, color) {
  if (typeof document === 'undefined' || !canvas?.getBoundingClientRect) return
  const r = canvas.getBoundingClientRect()
  const el = veil || document.createElement('div')
  el.setAttribute('data-drill-veil', '')
  el.setAttribute('aria-hidden', 'true')
  Object.assign(el.style, {
    position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    background: color || '#ffffff', zIndex: '1250', opacity: '1', transition: 'none', pointerEvents: 'auto',
  })
  if (!veil) document.body.appendChild(el)
  veil = el
  clearTimeout(veilTimer)
  veilTimer = setTimeout(() => lowerVeil(0), VEIL_MAX_MS)
}

// The browser's Back and Forward between slates of a trail. The canvas open now says where a pop would leave from
// (noteBackFrom); one popstate listener for the page's life raises the veil. It cannot be the canvas's own: React
// Router's listener runs first and unmounts that canvas at once (a new Canvas per slate), which removed its listener
// before the browser called it. Its box is kept too, for when the canvas has already left the page.
let backFrom = null

/**
 * The canvas open now: { here, trail, links, canvas, color }. Returns the undo for the canvas's effect cleanup. That
 * clears it a task later, so the popstate whose router update unmounted the canvas still reads it.
 */
export function noteBackFrom(from) {
  const mine = { ...from, rect: from?.canvas?.getBoundingClientRect?.() || null }
  backFrom = mine
  return () => {
    setTimeout(() => {
      if (backFrom === mine) backFrom = null
    }, 0)
  }
}

/** On popstate: the veil, when the pop is a step of the trail the last canvas showed (backVeilFor). */
export function veilForPop(path = typeof window === 'undefined' ? '' : window.location.pathname) {
  const from = backFrom
  const to = String(path || '').match(/^\/canvas\/([A-Za-z0-9_-]+)\/?$/)?.[1]
  if (!from || !backVeilFor(from, to)) return false
  const canvas = from.canvas?.isConnected ? from.canvas : null
  const r = canvas ? canvas.getBoundingClientRect() : from.rect
  if (!r) return false
  raiseVeil({ getBoundingClientRect: () => r }, from.color)
  return true
}

if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('popstate', () => veilForPop(), true)

/** Whether a veil is up now. */
export const veilUp = () => Boolean(veil)

/** Fade the veil out over `ms` (0: at once) and remove it. */
export function lowerVeil(ms = 150) {
  const el = veil
  if (!el) return
  veil = null
  clearTimeout(veilTimer)
  if (!ms || typeof requestAnimationFrame === 'undefined') {
    el.remove()
    return
  }
  el.style.pointerEvents = 'none'
  el.style.transition = `opacity ${ms}ms ease-out`
  requestAnimationFrame(() => { el.style.opacity = '0' })
  setTimeout(() => el.remove(), ms + 60)
}

const read = (key) => {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}
const write = (key, value) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode: the drill zooms without the note's place */
  }
}

// A few slates deep is all a trail holds.
const keepLast = (all, n = 8) => {
  const keys = Object.keys(all)
  for (const k of keys.slice(0, Math.max(0, keys.length - n))) delete all[k]
  return all
}

/** Remember a step in: { from, to, noteId, screen, color }, one per slate stepped into. */
export function rememberDrill(step) {
  if (!step?.to) return
  const all = read(DRILL_KEY) || {}
  delete all[step.to]
  all[step.to] = { ...step, at: Date.now() }
  write(DRILL_KEY, keepLast(all))
}

/**
 * The step in remembered for the slate open now (drillFor): arriving, only a fresh one (`maxAge`); leaving
 * back up to `from`, however long ago (the slate above opens at the camera it was left at, so the note is
 * where it was).
 */
export function drillMemory(here, from = null, { maxAge } = {}) {
  return drillFor((read(DRILL_KEY) || {})[here], { here, from, maxAge })
}

/** Keep the camera a slate was at when it was left by a step in (for the step back out). */
export function saveCamera(shareId, camera) {
  if (!shareId || !camera) return
  const all = read(CAMERAS_KEY) || {}
  delete all[shareId]
  all[shareId] = camera
  write(CAMERAS_KEY, keepLast(all))
}

/** The camera `shareId` was left at, or null. */
export function cameraOf(shareId) {
  const cam = (read(CAMERAS_KEY) || {})[shareId]
  return cam && ['cx', 'cy', 'scale'].every((k) => Number.isFinite(cam[k])) && cam.scale > 0 ? { roll: 0, dy: 0, ...cam } : null
}

/** The canvas's own background (the veil's color when no note gives one). */
export function backgroundOf(canvas) {
  try {
    let el = canvas
    while (el && el !== document.body) {
      const bg = getComputedStyle(el).backgroundColor
      if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg
      el = el.parentElement
    }
  } catch {
    /* no layout: white */
  }
  return '#ffffff'
}
