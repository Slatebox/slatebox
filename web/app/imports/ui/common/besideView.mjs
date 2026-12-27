// A panel about one thing of a slate stands beside it, on a computer. Where neither side has the room, the view moves just far
// enough (and shows a little more of the slate, when the thing alone is too wide) that the thing and the panel are both seen whole
// from side to side: a drawing shown in place under half a panel can't be judged.
import { sameView } from '../../api/common/fit-clear.mjs'
import { viewOf } from './showPage.mjs'

// GAP and EDGE are the popover's own (stylebar/parts.jsx Pop); a little more, so that rounding never sends it to the other side
const GAP = 12, EDGE = 8, SPARE = 4, LEAST = 180

/** The view to show, or null where nothing has to move. view, thing: boxes of the slate; canvas: { width, height } and `need`, the panel's width, on the screen. */
export function besideView({ view, canvas, thing, need }) {
  if (!(view?.width > 0) || !(canvas?.width > 0) || !(thing?.width > 0) || !(need > 0)) return null
  const zoom = canvas.width / view.width, side = need + GAP + EDGE
  const left = (thing.x - view.x) * zoom, right = left + thing.width * zoom
  if ((left >= 0 && right + side <= canvas.width) || (left - side >= 0 && right <= canvas.width)) return null
  const free = canvas.width - side - SPARE - EDGE
  if (free < LEAST) return null
  const next = Math.min(zoom, free / thing.width), middle = thing.y + thing.height / 2
  return { x: thing.x - (EDGE + (free - thing.width * next)) / next, y: middle - (middle - view.y) * zoom / next, width: canvas.width / next, height: canvas.height / next }
}

const centre = (v) => v && { x: v.x + v.width / 2, y: v.y + v.height / 2, width: v.width, height: 0 }
// (the engine says nothing of a view set from outside: its bars and panels are placed again when it does)
const show = (engine, view) => { engine.fitToWidth(view, 0, Infinity); engine.frameViewChanged?.() }
/** Makes the room for a panel `need` wide beside a note of the slate; what it gives back puts the view back, unless somebody has moved it since. */
export function roomBeside(engine, options, need) {
  const box = engine?.element?.getBoundingClientRect?.(), from = viewOf(engine)
  const thing = options && { x: Number(options.x ?? options.xPos), y: Number(options.y ?? options.yPos), width: Number(options.width), height: Number(options.height) }
  const to = box && besideView({ view: from, canvas: box, thing, need })
  if (!to || typeof engine.fitToWidth !== 'function') return () => {}
  show(engine, to)
  const shown = viewOf(engine)
  return () => { if (sameView(centre(shown), centre(viewOf(engine)), 1)) show(engine, from) }
}
