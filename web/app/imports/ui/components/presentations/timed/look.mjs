// Looking around a presentation that stands still: where a hand takes the camera, how far it may, and the way back. Pure.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const mix = (a, b, u) => a + (b - a) * u
/** No closer and no further than this many times what the step shows. */
export const NEAR = [0.25, 5]
const LEAN = 88
const middle = (frame) => ({ x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 })

/** In 3D: a drag turns it, a slide moves what is looked at, a wheel or a pinch comes closer to the point under the hand (at). from: as the step has it. */
export function turned(from, to, { x, y, near, slide, at: hand = null }, { h }) {
  const wide = clamp(to.frame.width / near, from.frame.width / NEAR[1], from.frame.width / NEAR[0]), k = wide / to.frame.width, height = to.frame.height * k
  const at = middle(to.frame), begun = middle(from.frame)
  const near2 = hand && k !== 1 ? (1 / k - 1) : 0 // (how much of the way to the hand's point the middle goes, as the view gets smaller)
  if (slide || near2) {
    const unit = height / h, a = (to.turn * Math.PI) / 180, px = (slide ? -x : 0) + near2 * (hand?.x ?? 0), py = (slide ? -y : 0) + near2 * (hand?.y ?? 0)
    const dx = px * unit, dy = py * unit / Math.max(0.35, Math.cos((to.tilt * Math.PI) / 180))
    at.x = clamp(at.x + dx * Math.cos(a) - dy * Math.sin(a), begun.x - from.frame.width, begun.x + from.frame.width)
    at.y = clamp(at.y + dx * Math.sin(a) + dy * Math.cos(a), begun.y - from.frame.height, begun.y + from.frame.height)
  }
  return { ...to, turn: slide ? to.turn : to.turn - x * 0.35, tilt: slide ? to.tilt : clamp(to.tilt - y * 0.3, 0, LEAN), frame: { ...to.frame, x: at.x - wide / 2, y: at.y - height / 2, width: wide, height } }
}

/** On a flat slate: a drag moves it, and it comes closer to the point under the hand. */
export function nearer(from, to, { x, y, near, at }) {
  const scale = clamp(to.scale * near, from.scale * NEAR[0], from.scale * NEAR[1]), p = at ?? { x: 0, y: 0 }
  // (the slate's point under the hand stays there; the canvas may be turned a little)
  const a = (-(to.roll || 0) * Math.PI) / 180, turnedBy = (dx, dy) => [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]
  const [px, py] = turnedBy(p.x, p.y), [dx, dy] = turnedBy(x, y), keep = 1 / to.scale - 1 / scale, far = 4 / from.scale * 600
  return { ...to, scale, cx: clamp(to.cx + px * keep - dx / scale, from.cx - far, from.cx + far), cy: clamp(to.cy + py * keep - dy / scale, from.cy - far, from.cy + far) }
}

/** The way back, u from 0 to 1: it sets out and lands softly. */
export function easeBack(from, to, u, how) {
  const e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2
  if (how !== 'turn') return { ...to, cx: mix(to.cx, from.cx, e), cy: mix(to.cy, from.cy, e), scale: Math.exp(mix(Math.log(to.scale), Math.log(from.scale), e)), roll: mix(to.roll, from.roll, e), dy: mix(to.dy, from.dy, e) }
  // (the short way round)
  const turn = from.turn + ((((to.turn - from.turn) % 360) + 540) % 360 - 180) * (1 - e), a = middle(to.frame), b = middle(from.frame)
  const width = Math.exp(mix(Math.log(to.frame.width), Math.log(from.frame.width), e)), height = width * from.frame.height / from.frame.width
  return { ...to, turn, tilt: mix(to.tilt, from.tilt, e), lens: mix(to.lens, from.lens, e), frame: { x: mix(a.x, b.x, e) - width / 2, y: mix(a.y, b.y, e) - height / 2, width, height, ...((to.frame.z || from.frame.z) && { z: mix(to.frame.z || 0, from.frame.z || 0, e) }) } }
}
