// THE ONE PLACE that says how much of the canvas is taken right now, at its foot, its top and its sides: by the canvas's own
// tools (OVER), by what is docked over it for a while (canvasReserve: a slate's recipe chips, Listen to a call), by a panel
// beside or under it, and by a phone's keyboard (canvasSeen). Every fit of the view, every line and every small window at
// the edge asks here. Nothing else keeps a list or a number of its own (scripts/screen-room.test.mjs finds one that does):
// seven files kept a list of their own, no two alike, and on a phone things ended under the zoom bar (2026-12-28).
import { seenCanvas } from '../common/seen-canvas.mjs'
import { shownBox } from './shown-box.mjs'

/** What stands over the canvas, each part by its name. A new part that stays at an edge gets a name here. */
export const OVER = Object.freeze({
  undo: '.sb-undo-redo',
  zoom: '.slatebox-zoom-slider',
  people: '[data-corner-presence]', // who's here, the whole pill
  who: '[data-people-open]', // the button in it
  dock: '[data-corner-dock-item]',
  chrome: '[data-canvas-chrome]', // whatever calls itself the canvas's (the corner's rows, who's here, the call)
  add: '.sb-add-dock',
  addButton: '.sb-add-dock .MuiSpeedDial-fab',
  map: '.slateboxjs-birdseye',
  call: '[data-call-controls]',
  callPeople: '[data-call-people]',
  callHint: '[data-call-hint]',
  callAll: '[aria-label="Huddle"][data-canvas-chrome]',
  preview: '[data-preview-bar]',
  ink: '.sb-ink',
  trail: '[data-slate-trail]',
  learn: '[data-learn-bar]',
  check: '[data-check-bar]',
  question: '[data-question-strip]',
  bars: '[data-facilitation-bars] > *',
  madeWith: '[data-made-with-chip]',
})
/** The selector of these parts. */
export const over = (...names) => names.map((name) => OVER[name]).join(', ')
/** The parts that stay while a person works: what a view that is asked for, and a line that is written, keep clear of. */
const TOOLS = ['undo', 'zoom', 'people', 'dock', 'addButton', 'map', 'call', 'callPeople', 'preview', 'trail', 'learn', 'check', 'question', 'bars']

/** What of the canvas a person sees: less what lies beside and under it (Canvas.jsx writes both) and what the keyboard covers. */
export function canvasSeen(element, win = globalThis.window) {
  const at = element?.getBoundingClientRect?.()
  if (!at || !win) return null
  const css = win.getComputedStyle?.(win.document.documentElement)
  const edge = (name) => parseFloat(css?.getPropertyValue(name)) || 0
  const least = (now, size, name) => (Number.isFinite(size) ? Math.min(now, size - edge(name)) : now)
  return seenCanvas({ left: at.left, top: at.top, right: least(at.right, win.innerWidth, '--sb-canvas-right'), bottom: least(at.bottom, win.innerHeight, '--sb-canvas-bottom') }, win.visualViewport)
}

/**
 * The strip a phone has left over Ask Slatebox can be lower than the zoom bar is tall: its + was cut off by the header. A tool that
 * does not stand whole in the canvas steps aside (canvas-foot.css data-no-room) until there is room again; two fingers zoom meanwhile.
 */
export function onlyWhole(canvas) {
  const at = canvas?.getBoundingClientRect?.()
  for (const el of at?.height > 0 ? canvas.querySelectorAll(over('zoom', 'undo')) : []) {
    const box = el.getBoundingClientRect()
    el.toggleAttribute('data-no-room', box.height > 0 && box.top < at.top + 2)
  }
}

const docked = new Map() // element → whether it is quiet
const listeners = new Set()
const tell = () => { for (const listener of [...listeners]) listener() }

export const canvasReserve = {
  /**
   * Register an element docked over the canvas; returns its release. quiet: it comes and goes by itself, so the next fit
   * keeps clear of it and nothing is fitted again because of it.
   */
  add(element, { quiet = false } = {}) {
    if (!element) return () => {}
    docked.set(element, quiet)
    if (!quiet) tell()
    return () => { if (docked.delete(element) && !quiet) tell() }
  },
  /** The docked elements' boxes on screen (those shown). quiet: false leaves out the quiet ones: for a fit nobody asked for. */
  boxes({ quiet = true } = {}) {
    return [...docked.keys()].filter((el) => el.isConnected && (quiet || !docked.get(el))).map((el) => shownBox(el)).filter(Boolean)
  },
  /** Everything that lies over the canvas and can be seen: its tools and what is docked. In viewport px, as boxes(). */
  taken(which) {
    return [...[...document.querySelectorAll(over(...TOOLS))].map((el) => shownBox(el)).filter(Boolean), ...this.boxes(which)]
  },
  /**
   * How many px of `element`'s lower edge are taken across its middle: by what lies under or over it as wide as half the
   * canvas (a panel, the keyboard, a bar at the foot). The columns in the corners are not in it: something narrow has room
   * between them. For whoever can take one number (the engine's rows of Keep and Discard).
   */
  foot(element) {
    const at = element?.getBoundingClientRect?.(), seen = canvasSeen(element)
    if (!seen) return 0
    const half = (seen.right - seen.left) / 2, middle = (seen.top + seen.bottom) / 2
    const tops = this.taken().filter((box) => box.width >= half && box.top > middle).map((box) => box.top)
    return Math.max(0, Math.ceil(at.bottom - Math.min(seen.bottom, ...tops)))
  },
  /** A docked element changed size. */
  changed: tell,
  subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}
