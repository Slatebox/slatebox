// Where 2D opens for a note opened from 3D: the note in the middle of the room that is free on the canvas, close enough
// to read its words. noteView is plain numbers; freeRoom measures the page.
import { canvasReserve } from '../../../api/client/canvas-reserve.mjs'
import { freeRegions, panelsOn } from '../../../api/common/fit-clear.mjs'

/** 2D opens no further out than this for a note to write in, and comes closer by itself no nearer than that. */
export const NEAR = { least: 0.6, most: 1.5 }
/** Words this many pixels high can be read. */
const READABLE = 14
/** The furthest out 2D goes. */
const FURTHEST = 0.1
const num = (value, other) => (Number.isFinite(Number(value ?? NaN)) ? Number(value) : other)

/** The box around a note as 2D draws it, turned if it is turned. Its height in 3D is not in it: flat is flat. */
export function noteBox(options) {
  const width = num(options.width, 100), height = num(options.height, 60), angle = (num(options.rotate?.rotationAngle, 0) * Math.PI) / 180
  const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle)), wide = width * cos + height * sin, tall = width * sin + height * cos
  return { x: num(options.x ?? options.xPos, 0) + (width - wide) / 2, y: num(options.y ?? options.yPos, 0) + (height - tall) / 2, width: wide, height: tall }
}

/**
 * The 2D view box with the note in the middle of the free room.
 * note: its options. seen: how near 3D shows it now, left: how near 2D was (1 = 100%). size: the canvas { w, h } in pixels.
 * free: what of it no panel at its side and no keyboard takes, from its top left; the note goes to the middle of that,
 * and beside it only as far as something small over the canvas asks. covered: those boxes, in the canvas's pixels.
 * margin: { x, y } pixels kept free beside a note that fills the room.
 */
export function noteView({ note, seen, left = seen, size, free = size, covered = [], margin = { x: 24, y: 24 } }) {
  const box = noteBox(note), words = READABLE / Math.max(1, num(note.fontSize, 14))
  const near = Math.max(seen, Math.min(left, NEAR.most), NEAR.least, Math.min(words, NEAR.most))
  const whole = { x: 0, y: 0, width: free.w, height: free.h }
  // One side of the room: the middle of all that is free, moved in where the note would lie over the room's edge.
  const along = (middle, start, long, need) => (long <= need ? start + long / 2 : Math.min(start + long - need / 2, Math.max(start + need / 2, middle)))
  let best = null
  for (const room of [...freeRegions(panelsOn(covered, free), free), ...(covered.length ? [] : [whole])]) {
    const zoom = Math.min(near, Math.max(1, room.width - 2 * margin.x) / box.width, Math.max(1, room.height - 2 * margin.y) / box.height)
    const x = along(free.w / 2, room.x, room.width, box.width * zoom + 2 * margin.x), y = along(free.h / 2, room.y, room.height, box.height * zoom + 2 * margin.y), off = Math.hypot(x - free.w / 2, y - free.h / 2)
    if (!best || zoom > best.zoom + 1e-9 || (zoom > best.zoom - 1e-9 && off < best.off)) best = { zoom, off, x, y }
  }
  const { x, y } = best ?? { x: free.w / 2, y: free.h / 2 }, zoom = Math.max(best?.zoom ?? near, FURTHEST)
  return {
    x: box.x + box.width / 2 - x / zoom,
    y: box.y + box.height / 2 - y / zoom,
    width: size.w / zoom,
    height: size.h / zoom,
  }
}

/** What stands over the canvas in 2D. (In 3D some of it is out of sight, and still where it will be.) */
const OVER = '[data-corner-dock-item], [data-corner-presence], [aria-label="Huddle"][data-canvas-chrome], .sb-undo-redo, .slatebox-zoom-slider, .sb-add-dock .MuiSpeedDial-fab, .sb-ink, .slateboxjs-birdseye, [data-slate-trail], [data-learn-bar], [data-check-bar], [data-question-strip], [data-facilitation-bars] > *'
/** The most a phone's keyboard takes of the screen: it is not there yet when the note is given its place. */
const KEYBOARD = { share: 0.55, most: 400 }

/** What is free of the canvas, in its pixels, and what small things cover it. writes: a touch keyboard is about to come up. */
export function freeRoom(element, { writes = false } = {}) {
  const at = element.getBoundingClientRect(), css = window.getComputedStyle(document.documentElement), edge = (name) => parseFloat(css.getPropertyValue(name)) || 0
  const right = window.innerWidth - edge('--sb-canvas-right'), touch = writes && Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  const bottom = Math.min(window.innerHeight - edge('--sb-canvas-bottom'), touch ? window.innerHeight - Math.min(KEYBOARD.share * window.innerHeight, KEYBOARD.most) : Infinity)
  // The small map is away while the whole slate is in view, and back beside a note that fills the room: measured as if it were there.
  const all = document.querySelector('[data-whole-in-view]'), said = all?.getAttribute('data-whole-in-view')
  all?.removeAttribute('data-whole-in-view')
  const covered = [...[...document.querySelectorAll(OVER)].map((one) => one.getBoundingClientRect()), ...canvasReserve.boxes()]
    .filter(({ width, height }) => width > 0 && height > 0).map((one) => ({ x: one.left - at.left, y: one.top - at.top, width: one.width, height: one.height }))
  all?.setAttribute('data-whole-in-view', said)
  return {
    free: { w: Math.max(1, Math.min(right, at.right) - at.left), h: Math.max(1, Math.min(bottom, at.bottom) - at.top) },
    covered,
    // On a computer the note that is written in keeps room for its bar, over it or under it.
    margin: writes && !touch && at.width >= 600 ? { x: 32, y: Math.min(112, at.height / 6) } : { x: 16, y: 16 },
  }
}
