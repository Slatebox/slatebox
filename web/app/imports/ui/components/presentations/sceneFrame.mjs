// How a step in 3D is framed for a shape: wide, tall or square. A video and the scene editor's own preview of one ask here, and
// nobody else does it, so what is seen while a scene is set is what the video shows. Pure.
//   A scene somebody set by hand is one place to stand, in every shape: the eye stays where it was put and looks at the same middle.
// A tall picture is the wide one with more above and below it, drawn in from the sides only as far as it takes to fill it.
//   A camera Slatebox chose fits what the step is about into the shape, and comes closer round that while too much of the picture is
// the bare ground of the slate.
import { pointsIn, placed } from './liftMoves.mjs'

/** The stage a scene is set on, in pixels of the page: a laptop's, with what the camera keeps clear there. */
const SET_ON = Object.freeze({ w: 1152, h: 648, top: 64, bottom: 70, side: 0.05 })
/** So much of the picture may be bare ground before the camera comes closer, how much closer it may come to what Slatebox framed,
 * and how many times wider than the picture that may be then. */
const BARE = 0.34, CLOSER = 2.2, WIDER = 1.25
const STEPS = 16, CUT = 0.3

/** The wide stage inside a screen: as large as goes in, in its middle. high: how many times higher the screen is than that. */
export function stageIn({ w, h }) {
  const k = Math.min(w / SET_ON.w, h / SET_ON.h)
  return { k, left: (w - SET_ON.w * k) / 2, top: (h - SET_ON.h * k) / 2, high: h / (SET_ON.h * k) }
}
export const setOn = () => ({ w: SET_ON.w, h: SET_ON.h })
export const setEdge = () => ({ top: SET_ON.top, bottom: SET_ON.bottom, left: SET_ON.w * SET_ON.side, right: SET_ON.w * SET_ON.side })
/** Margins on the wide stage, as margins on the screen it stands in. */
export function marginsIn(screen, margins) {
  const { k, left, top } = stageIn(screen)
  return { top: top + margins.top * k, bottom: top + margins.bottom * k, left: left + margins.left * k, right: left + margins.right * k }
}

const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
function hull(points) {
  const all = [...points].sort((a, b) => a.x - b.x || a.y - b.y), half = (list) => { const out = []; for (const p of list) { while (out.length > 1 && cross(out.at(-2), out.at(-1), p) <= 0) out.pop(); out.push(p) } out.pop(); return out }
  return [...half(all), ...half(all.reverse())]
}
const inside = (shape, p) => shape.length > 2 && shape.every((a, i) => cross(a, shape[(i + 1) % shape.length], p) >= 0)

/** Where the top of a note, or the words on it, are on a screen. */
export function topIn(shot, screen, { x, y, width, height }, high) {
  const at = pointsIn(shot, screen, [[x, y, high], [x + width, y, high], [x, y + height, high], [x + width, y + height, high]]), xs = at.map((p) => p.x), ys = at.map((p) => p.y)
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
}

/** How much of a picture is bare ground, 0 to 1. bodies: [{ box, high }], what stands on the slate; flat: [rect] on the screen (words). */
export function bareIn(shot, screen, bodies, flat = []) {
  const { w, h } = screen, across = 18, down = Math.max(8, Math.round((across * h) / w)), shapes = []
  for (const { box: { x, y, width, height }, high } of bodies) {
    const at = pointsIn(shot, screen, [0, high].flatMap((z) => [[x, y, z], [x + width, y, z], [x, y + height, z], [x + width, y + height, z]]))
    // (what is behind the eye is not in the picture)
    if (at.every((p) => Number.isFinite(p.x) && Math.abs(p.x) < 50 * w && Math.abs(p.y) < 50 * h)) shapes.push(hull(at))
  }
  let bare = 0
  for (let i = 0; i < across; i += 1) for (let k = 0; k < down; k += 1) {
    const p = { x: ((i + 0.5) * w) / across, y: ((k + 0.5) * h) / down }
    if (!flat.some((r) => p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom) && !shapes.some((shape) => inside(shape, p))) bare += 1
  }
  return bare / (across * down)
}
/** Whether words (a rectangle) lie across a side or the foot of the screen: half of them is worse than none. */
export function cutAt(r, { w, h }) { const air = 0.03 * w; return r.right > 0 && r.left < w && r.top < h && r.bottom > 0 && (r.left < air || r.right > w - air || r.bottom > h) }
/** What a picture costs: the bare ground over what may be, and each of `words` (rectangles) that is cut. Nothing: a good one. */
export const costOf = (bare, words, screen) => Math.max(0, bare - BARE) + CUT * words.filter((r) => cutAt(r, screen)).length
/** The first of these, from the widest to the closest, that costs nothing; else the cheapest. */
function filled(most, at, cost) {
  if (!(most > 1.001)) return at(1)
  let best = null
  for (let i = 0; i <= STEPS; i += 1) {
    const shot = at(most ** (i / STEPS)), price = cost(shot)
    if (!price) return shot
    if (!best || price < best.price - 0.01) best = { shot, price }
  }
  return best.shot
}

/**
 * A scene set by hand. fits(angle, margins): the frame that holds what the step is about; lift: the scene; angle: its angle;
 * edge: what is clear on the wide stage; cost(shot): costOf's
 * → { frame, lens }
 */
export function setFrame({ screen, lift, angle, edge, fits, cost }) {
  const { high } = stageIn(screen), { w, h } = screen, stood = fits({ ...angle, lens: angle.lens * high }, marginsIn(screen, edge))
  const seen = Math.max(stood.height, (stood.width * h) / w) / high, wide = (seen * SET_ON.w) / SET_ON.h, middle = (f) => ({ x: f.x + f.width / 2, y: f.y + f.height / 2 }), on = middle(stood)
  const set = placed({ x: on.x - wide / 2, y: on.y - seen / 2, width: wide, height: seen, z: stood.z }, lift, angle), to = middle(set)
  return filled(high, (s) => {
    const height = (set.height * high) / s, width = (height * w) / h
    return { frame: { x: to.x - width / 2, y: to.y - height / 2, width, height, z: set.z }, lens: (angle.lens * high) / s }
  }, cost)
}
/**
 * How much of the screen what a frame was fitted to takes, as the engine knows it (a raised part is higher than its note says): fitted by
 * its height alone, and by its width alone, against the frame that holds both. It lies in the middle of the room. → a rectangle
 */
export function takenIn({ screen: { w, h }, room, stood, fits }) {
  const FREE = 1e5, seen = (f) => Math.max(f.height, (f.width * h) / w), by = (margins) => Math.min(1, seen(fits({ ...room, ...margins })) / seen(stood))
  const high = (h - room.top - room.bottom) * by({ left: -FREE, right: -FREE }), wide = (w - room.left - room.right) * by({ top: -FREE, bottom: -FREE }), x = (room.left + w - room.right) / 2, y = (room.top + h - room.bottom) / 2
  return { left: x - wide / 2, top: y - high / 2, right: x + wide / 2, bottom: y + high / 2 }
}

/**
 * A camera Slatebox chose, closer while the picture is too bare. about: a rectangle on the screen, what the step is about: it keeps its
 * upper edge, so it grows downward and to the sides and never up under the words over it, and most of it stays in the picture.
 */
export function closerFrame({ screen: { w, h }, frame, angle, about, cost }) {
  const wide = Math.max(1, about.right - about.left), high = Math.max(1, about.bottom - about.top), most = Math.min(CLOSER, (WIDER * w) / wide, (h - about.top) / high)
  const at = { x: (about.left + about.right) / 2 / w - 0.5, y: about.top / h - 0.5 }
  return filled(most, (s) => ({ frame: s === 1 ? frame : placed(frame, { near: s, x: -2 * at.x * (1 - 1 / s), y: 2 * at.y * (1 - 1 / s) }, angle), lens: angle.lens }), cost).frame
}
