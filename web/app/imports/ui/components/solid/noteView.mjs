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
 * covered: boxes over it, in its own pixels. margin: { x, y } pixels kept free beside a note that fills the room.
 */
export function noteView({ note, seen, left = seen, size, covered = [], margin = { x: 24, y: 24 } }) {
  const box = noteBox(note), words = READABLE / Math.max(1, num(note.fontSize, 14))
  const near = Math.max(seen, Math.min(left, NEAR.most), NEAR.least, Math.min(words, NEAR.most))
  const whole = { x: 0, y: 0, width: size.w, height: size.h }
  let best = null
  for (const room of [...freeRegions(panelsOn(covered, size), size), ...(covered.length ? [] : [whole])]) {
    const zoom = Math.min(near, Math.max(1, room.width - 2 * margin.x) / box.width, Math.max(1, room.height - 2 * margin.y) / box.height), area = room.width * room.height
    if (!best || zoom > best.zoom + 1e-9 || (zoom > best.zoom - 1e-9 && area > best.area)) best = { zoom, area, room }
  }
  const { room } = best ?? { room: whole }, zoom = Math.max(best?.zoom ?? near, FURTHEST)
  return {
    x: box.x + box.width / 2 - (room.x + room.width / 2) / zoom,
    y: box.y + box.height / 2 - (room.y + room.height / 2) / zoom,
    width: size.w / zoom,
    height: size.h / zoom,
  }
}

/** What stands over the canvas in 2D. (In 3D some of it is out of sight, and still where it will be.) */
const OVER = '[data-corner-dock-item], [data-corner-presence], [aria-label="Huddle"][data-canvas-chrome], .sb-undo-redo, .slatebox-zoom-slider, .sb-add-dock .MuiSpeedDial-fab, .sb-ink, .slateboxjs-birdseye, [data-slate-trail], [data-learn-bar], [data-check-bar], [data-facilitation-bars] > *'
/** The most a phone's keyboard takes of the screen: it is not there yet when the note is given its place. */
const KEYBOARD = { share: 0.55, most: 400 }

/** The canvas's size in pixels and what covers it. writes: a touch keyboard is about to come up. */
export function freeRoom(element, { writes = false } = {}) {
  const at = element.getBoundingClientRect(), css = window.getComputedStyle(document.documentElement), edge = (name) => parseFloat(css.getPropertyValue(name)) || 0
  const right = window.innerWidth - edge('--sb-canvas-right'), touch = writes && Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  const bottom = Math.min(window.innerHeight - edge('--sb-canvas-bottom'), touch ? window.innerHeight - Math.min(KEYBOARD.share * window.innerHeight, KEYBOARD.most) : Infinity)
  const boxes = [...[...document.querySelectorAll(OVER)].map((one) => one.getBoundingClientRect()), ...canvasReserve.boxes()]
    .filter(({ width, height }) => width > 0 && height > 0).map((one) => ({ x: one.left - at.left, y: one.top - at.top, width: one.width, height: one.height }))
  if (right < at.right) boxes.push({ x: right - at.left, y: 0, width: at.right - right, height: at.height })
  if (bottom < at.bottom) boxes.push({ x: 0, y: bottom - at.top, width: at.width, height: at.bottom - bottom })
  // On a computer the note that is written in keeps room for its bar, over it or under it.
  return { covered: boxes, margin: writes && !touch && at.width >= 600 ? { x: 32, y: Math.min(88, at.height / 6) } : { x: 16, y: 16 } }
}
