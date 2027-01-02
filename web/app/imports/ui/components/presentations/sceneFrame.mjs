// How a step in 3D is framed for a shape: wide, tall or square. A video and the scene editor's own preview of one ask here, and
// nobody else does it, so what is seen while a scene is set is what the video shows. Pure.
//   A scene somebody set by hand is one place to stand, in every shape: the eye keeps its direction, its light and its distance.
// A tall picture is the wide one with more above and below it, drawn in from the sides only as far as it takes to fill it. It looks
// a little aside where it must, so that what the step is about is all in it and no words lie on that (seatOf).
//   A camera Slatebox chose fits what the step is about into the shape, and comes closer round that while too much of the picture is
// the bare ground of the slate.
import { placed, pointsIn, sides } from './liftMoves.mjs'

/** The stage a scene is set on, in pixels of the page: a laptop's, with what the camera keeps clear there. */
const SET_ON = Object.freeze({ w: 1152, h: 648, top: 64, bottom: 70, side: 0.05 })
/** So much of the picture may be bare ground before the camera comes closer, how much closer it may come to what Slatebox framed,
 * and how many times wider than the picture that may be then. */
/** In a scene set by hand, which keeps what its person had in view: what may be bare, and what more than that weighs against words cut. */
export const BY_HAND = Object.freeze({ most: 0.37, weighs: 8, whole: true })
const BARE = 0.34, CLOSER = 2.2, WIDER = 1.25
const STEPS = 16, ROUNDS = 8, CUT = 0.3, HELD = 100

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

/** From how high to how high a note stands: by its own numbers where it has them, else up to `usual` (highIn). up: how far a step raises it. */
export function standsIn({ solidThickness, solidBase, solidKind } = {}, usual, up = 0) {
  const low = Math.max(0, Number(solidBase) || 0) + (Number(up) || 0)
  if (solidKind === 'flat' || solidKind === 'cut') return { low, high: low }
  return Number(solidThickness) > 0 ? { low, high: low + Number(solidThickness) } : { low, high: Math.max(low, usual) }
}

/** Where the top of a note, or the words on it, are on a screen. */
export function topIn(shot, screen, { x, y, width, height }, high) {
  const at = pointsIn(shot, screen, [[x, y, high], [x + width, y, high], [x, y + height, high], [x + width, y + height, high]]), xs = at.map((p) => p.x), ys = at.map((p) => p.y)
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
}

const RING = Array.from({ length: 24 }, (_, k) => [Math.cos((k * Math.PI) / 12), Math.sin((k * Math.PI) / 12)])
/** Whether a note's edge is one whole ellipse, by its name or as a path of two half ones. */
export const isRound = ({ shape, vectorPath } = {}) => (vectorPath || shape) === 'ellipse' || /^M(\S+) (\S+)A(\S+) (\S+) 0 1 1 (\S+) (\S+)A\3 \4 0 1 1 \1 \2Z$/.test(vectorPath || '')
/** Where all of a note is on a screen, from `low` to `high`. round: its edge is an ellipse, so its box's corners are no part of it. */
export function bodyIn(shot, screen, { x, y, width, height }, { low, high, round = false }) {
  const edge = round ? RING.map(([a, b]) => [x + (width * (1 + a)) / 2, y + (height * (1 + b)) / 2]) : [[x, y], [x + width, y], [x, y + height], [x + width, y + height]]
  const at = pointsIn(shot, screen, (high > low ? [low, high] : [low]).flatMap((z) => edge.map(([a, b]) => [a, b, z]))), xs = at.map((p) => p.x), ys = at.map((p) => p.y)
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
}

/** The nearest a thing is seen, as pointsIn's `ahead`; and a box's edges, by its corners' places: bit 1 across, 2 down, 4 up. */
const NEAR = 0.02, EDGES = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((a) => [1, 2, 4].filter((bit) => !(a & bit)).map((bit) => [a, a | bit]))
/** How much of a picture is bare ground, 0 to 1. bodies: [{ box, low, high }], what stands on the slate, from how high to how high (low: 0 when left out); flat: [rect] on the screen (words). */
export function bareIn(shot, screen, bodies, flat = []) {
  const { w, h } = screen, across = 18, down = Math.max(8, Math.round((across * h) / w)), shapes = []
  for (const { box: { x, y, width, height }, low = 0, high } of bodies) {
    const ends = [low, high].flatMap((z) => [[x, y, z], [x + width, y, z], [x, y + height, z], [x + width, y + height, z]]), at = pointsIn(shot, screen, ends), before = at.map(({ ahead }) => ahead >= NEAR)
    // (what is behind the eye is not in the picture: a floor or a wall that goes on past it ends there)
    const met = EDGES.filter(([a, b]) => before[a] !== before[b]).map(([a, b]) => { const u = (NEAR - at[a].ahead) / (at[b].ahead - at[a].ahead); return ends[a].map((v, i) => v + (ends[b][i] - v) * u) })
    const seen = [...at.filter((_, i) => before[i]), ...pointsIn(shot, screen, met)]
    if (seen.length > 2) shapes.push(hull(seen))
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
/** Whether words are not to be read there: cut, or out of the picture. */
export const lostAt = (r, screen) => cutAt(r, screen) || r.right <= 0 || r.left >= screen.w || r.bottom <= 0 || r.top >= screen.h
/** Whether somebody misses these words there: they are gone, or more than a quarter of them is out of the picture. type: how high they are on it: smaller than READ of its width nobody read them anyway. */
const READ = 0.032, QUARTER = 0.25
export function missedAt(r, { w, h }, type, gone = false) {
  const share = (from, to, end) => Math.max(0, Math.min(to, end) - Math.max(from, 0)) / Math.max(1, to - from)
  return type >= READ * w && (gone || share(r.left, r.right, w) * share(r.top, r.bottom, h) < 1 - QUARTER)
}
/**
 * The things a step is about: its notes, without those that stand on another of them and are small beside it. Parts laid on one another,
 * each about as large as the next, are a tower: all of them, for each stands at its own height. None where one is nearly all of it, carries
 * others and none is as large: that is a floor or a plate, and a picture may end inside it. floors: that one too, for a scene somebody set
 * with all of it in view: a card with its words, a board with what is on it. boxes: [{ x, y, width, height }]
 */
export function thingsOf(boxes, floors = false) {
  const on = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1, area = (b) => b.width * b.height
  const out = boxes.filter((a) => !boxes.some((b) => b !== a && on(a, b) && area(a) < FLOOR * area(b)))
  if (floors || boxes.length < 2) return out
  const x = Math.min(...out.map((b) => b.x)), y = Math.min(...out.map((b) => b.y)), all = (Math.max(...out.map((b) => b.x + b.width)) - x) * (Math.max(...out.map((b) => b.y + b.height)) - y)
  return out.some((b) => area(b) > FLOOR * all && boxes.some((a) => a !== b && on(a, b)) && !out.some((a) => a !== b && (on(a, b) || on(b, a)))) ? [] : out
}
const FLOOR = 0.7
/** Whether a floor is a room, not a card, a board or a plate: a wall stands on it, thin, along most of a side, and higher than a quarter of its longer side. floor, bodies: { box, high } */
export const isPlace = ({ box: b }, bodies) => bodies.some(({ box: a, high }) => a !== b && a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1 && high > 0.25 * Math.max(b.width, b.height) && ((a.width > 0.6 * b.width && a.height < 0.1 * b.height) || (a.height > 0.6 * b.height && a.width < 0.1 * b.width)))
/** A video's camera goes on round a step while that stands, in degrees as far as this at the most in a tall or a square one (video/plan.mjs): what is held is held all that way. */
export const SWINGS = Object.freeze([0, -6, 6])
/** Whether all of a rectangle is in the picture. */
export const wholeAt = (r, { w, h }) => r.left >= 0 && r.right <= w && r.top >= 0 && r.bottom <= h
/** What a picture costs: the bare ground over what may be, and each of `words` (rectangles) that is cut (whole: or is not in it), and before all else each of `things` that is not whole. Nothing: a good one. */
export const costOf = (bare, words, screen, { most, weighs, whole } = { most: BARE, weighs: 1 }, things = []) => HELD * things.filter((r) => !wholeAt(r, screen)).length + weighs * Math.max(0, bare - most) + CUT * words.filter((r) => (whole ? lostAt : cutAt)(r, screen)).length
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

/** Whether the picture behind words is busy: a side of something runs through them. Words that lie wholly on one thing are not. */
export const busyBehind = (words, things) => words.some((w) => things.some((r) => {
  const across = Math.min(r.right, w.right) - Math.max(r.left, w.left), down = Math.min(r.bottom, w.bottom) - Math.max(r.top, w.top), air = 0.08 * (w.bottom - w.top)
  return across > air && down > air && !(r.left <= w.left && r.right >= w.right && r.top <= w.top && r.bottom >= w.bottom)
}))

/**
 * The engine's fit of a step into a room, looked at once more: through a tall picture's strong lens it can end beside it. frame: the
 * engine's; body(shot): where what was fitted is on the screen; room: margins. → a frame with that in the room, as large as goes
 */
export function fitted({ screen: { w, h }, angle, frame, room, body }) {
  const wide = Math.max(1, w - room.left - room.right), high = Math.max(1, h - room.top - room.bottom)
  const off = (at) => { const r = body({ ...angle, frame: at }); return { k: Math.max((r.right - r.left) / wide, (r.bottom - r.top) / high), x: (r.left + r.right) / 2 - room.left - wide / 2, y: (r.top + r.bottom) / 2 - room.top - high / 2 } }
  const good = ({ k, x, y }) => k < 1.15 && k > 0.8 && Math.abs(x) < 0.08 * w && Math.abs(y) < 0.08 * h
  if (good(off(frame))) return frame
  // (from so far away that all of it is before the eye, then nearer and to its middle by turns)
  let at = placed(frame, { near: 0.2 }, angle), best = null
  for (let round = 0; round < 80; round += 1) {
    const by = off(at), far = Math.abs(Math.log(by.k)) + Math.abs(by.x) / w + Math.abs(by.y) / h
    if (Number.isFinite(far) && (!best || far < best.far)) best = { at, far }
    if (far < 0.002) break
    at = placed(at, { x: (-1.4 * by.x) / w, y: (1.4 * by.y) / h }, angle)
    at = placed(at, { near: Math.min(1.5, Math.max(0.6, by.k ** -0.7)) }, angle)
  }
  return best?.at ?? frame
}

const middleOf = (f) => ({ x: f.x + f.width / 2, y: f.y + f.height / 2 })
/** The frame a scene set by hand is counted from: what the wide stage shows of what the step is about, before anybody moved it. */
function onWide({ screen, angle, edge, fits }) {
  const { high } = stageIn(screen), { w, h } = screen, stood = fits({ ...angle, lens: angle.lens * high }, marginsIn(screen, edge)), on = middleOf(stood)
  const seen = Math.max(stood.height, (stood.width * h) / w) / high, wide = (seen * SET_ON.w) / SET_ON.h
  return { x: on.x - wide / 2, y: on.y - seen / 2, width: wide, height: seen, z: stood.z }
}
/**
 * The other way round, for the first hand on a camera Slatebox chose, in a tall or a square picture: near, x and y of a scene that has the
 * same in its middle, as near as it looks. frame: what is seen now; shotAt(place): setFrame's, of a scene set there.
 */
export function placeOf({ screen, frame, angle, edge, fits, shotAt }) {
  const from = onWide({ screen, angle, edge, fits }), { right, up } = sides(angle), a = middleOf(from), b = middleOf(frame), way = [b.x - a.x, b.y - a.y, (frame.z || 0) - (from.z || 0)]
  const along = (axis) => axis.reduce((sum, v, k) => sum + v * way[k], 0), within = (v, least, most) => Math.min(most, Math.max(least, v))
  let at = { x: within((-2 * along(right)) / from.width, -1, 1), y: within((-2 * along(up)) / from.height, -1, 1) }
  const looks = from.width / frame.width
  // (how far in it comes hangs on how near it is, and what the step is about has its seat in this shape, so the picture doesn't go as far as
  // the hand: a step nearer each time. Each look frames the whole scene, so there are few of them; from another start only where the first ends beside it.)
  const begins = at
  let best = null
  for (const share of [0, 0.5, 1]) {
    if (best?.off < 0.05) break
    let near = within(looks / stageIn(screen).high ** share, 0.5, 2.5)
    at = begins
    for (let round = 0; round < ROUNDS; round += 1) {
      const shot = shotAt({ near, ...at }), c = middleOf(shot.frame), left = [b.x - c.x, b.y - c.y], by = (axis) => axis[0] * left[0] + axis[1] * left[1]
      const size = Math.abs(Math.log((near * shot.drawn) / looks)), off = Math.hypot(by(right), by(up)) / frame.width + size
      if (!best || off < best.off) best = { off, near, ...at }
      if (off < 0.004) break
      at = { x: within(at.x - (2 * by(right)) / from.width, -1, 1), y: within(at.y - (2 * by(up)) / from.height, -1, 1) }
      near = within(round < 4 ? looks / shot.drawn : Math.sqrt((near * looks) / shot.drawn), 0.5, 2.5)
    }
  }
  return { near: best.near, x: best.x, y: best.y }
}

/** What a scene set by hand is about counts as looked at when this much of it is in the wide picture, or when it takes this much of that. */
const LOOKED = 0.3
/** What words on the thing a step is about weigh: more than any bare ground, less than a thing that is cut. */
const ON_WORDS = 20
/** How far back a scene set by hand may step in another shape, and the engine's strongest lens. */
const BACK = [0.92, 0.84, 0.76, 0.68, 0.6, 0.52], LENS_MOST = 4
const area = (r) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top)
const shared = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) })
/** How much of a rectangle is in another one, 0 to 1. */
export const shareIn = (r, of) => area(shared(r, of)) / Math.max(1, area(r))
const meet = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
/**
 * Where what a step is about stands in a tall or a square picture of a scene set by hand: whole, or, where it is larger
 * than the picture, as much of it as the picture shows before it is drawn in; and beside its words. about(shot): where all of it is on the screen in a shot; wide: the shot that is as the wide picture; words: rectangles there
 * head, foot: how much what is said takes of its top and of its foot
 * side: how much of its way from the middle to a side it keeps (a tall picture has its words over it, so it stands nearer to the middle)
 * each(shot): where all of it is there at each end of a video camera's way round it, and in the middle, the middle first
 * → (s, shotAt) => { x, y, price }: how far the picture moves over, in shares of the screen, once it is drawn in s times, and what is
 *   still wrong then, as costOf counts. shotAt(x, y): the shot moved over so far. Null where the wide picture looks at something else.
 */
export function seatOf({ screen, about: bodyAt, each = null, wide: first, words = [], head = 0, foot = 0, side = 1 }) {
  const about = bodyAt(first), { w, h } = screen, band = h / stageIn(screen).high, wide = { left: 0, top: (h - band) / 2, right: w, bottom: (h + band) / 2 }, air = 0.03 * w, seen = shared(about, wide)
  if (area(seen) < LOOKED * Math.min(area(about), area(wide))) return null
  const fits = about.right - about.left <= w && about.bottom - about.top <= h, part = fits ? about : shared(about, { left: 0, top: 0, right: w, bottom: h })
  const near = (v, least, most) => (least > most ? (least + most) / 2 : Math.min(most, Math.max(least, v))), gap = 0.016 * h
  const all = { left: air, top: air, right: w - air, bottom: h - air }, free = { ...all, top: Math.max(air, head), bottom: h - Math.max(air, foot) }
  // (the room beside the words: over them, under them, left and right of them)
  const room = words.length ? { left: Math.min(...words.map((r) => r.left)), top: Math.min(...words.map((r) => r.top)), right: Math.max(...words.map((r) => r.right)), bottom: Math.max(...words.map((r) => r.bottom)) } : null
  const beside = room ? [{ ...free, top: Math.max(free.top, room.bottom + gap) }, { ...free, bottom: Math.min(free.bottom, room.top - gap) }, { ...free, right: room.left - air }, { ...free, left: room.right + air }] : []
  // (of all of it, as shares: that part of it in any other shot)
  const [l, t, r, b] = [(part.left - about.left) / (about.right - about.left), (part.top - about.top) / (about.bottom - about.top), (part.right - about.left) / (about.right - about.left), (part.bottom - about.top) / (about.bottom - about.top)]
  // (from further back all of it is meant; only that part again where all of it does not go in, and never as good as all of it: `cut`)
  const partIn = (shot, s) => { const all = bodyAt(shot), wide = all.right - all.left, high = all.bottom - all.top; if (s < 1 && wide <= w - 2 * air + 0.5 && high <= h - 2 * air + 0.5) return all; return { cut: s < 1, left: all.left + l * wide, top: all.top + t * high, right: all.left + r * wide, bottom: all.top + b * high } }
  const wants = (from, s) => {
    const [a, b] = [from.right - from.left, from.bottom - from.top], to = { x: w / 2 + ((part.left + part.right) / 2 - w / 2) * side, y: (part.top + part.bottom) / 2 }
    const put = (r) => ({ x: near(to.x, r.left + a / 2, r.right - a / 2), y: near(to.y, r.top + b / 2, r.bottom - b / 2) }), rect = (c) => ({ left: c.x - a / 2, top: c.y - b / 2, right: c.x + a / 2, bottom: c.y + b / 2 })
    const goes = (r) => a <= r.right - r.left + 0.5 && b <= r.bottom - r.top + 0.5, covers = (c) => words.some((r) => meet(rect(c), r))
    let at = put(goes(free) ? free : all), price = goes(free) ? (from.cut ? ON_WORDS : 0) : goes(all) || s <= 1 ? ON_WORDS : HELD
    if (covers(at)) {
      const next = beside.filter(goes).map(put).sort((p, q) => Math.hypot(p.x - at.x, p.y - at.y) - Math.hypot(q.x - at.x, q.y - at.y))[0]
      if (next) at = next
      else price += ON_WORDS
    }
    return { x: (at.x - (from.left + from.right) / 2) / w, y: (at.y - (from.top + from.bottom) / 2) / h, price }
  }
  // (as long as the step stands: all of it where that goes into the picture, else as much of it as the wide one shows)
  const inWide = each ? shareIn(each(first)[0], wide) : 0
  const short = (shot) => {
    if (!each) return 0
    const all = each(shot), [now] = all, goes = now.right - now.left <= GOES * w && now.bottom - now.top <= GOES * h
    const asked = SHOWN * (goes ? 1 : inWide), least = Math.min(...all.map((r) => shareIn(r, { left: 0, top: 0, right: w, bottom: h })))
    return least < asked ? HELD * (1 - least / asked) : 0
  }
  const far = ({ x, y }) => Math.abs(x) + Math.abs(y)
  // (what is nearer to the eye moves further than what is behind it: so it is looked at again where it came to)
  return (s, shotAt) => {
    const at = placeAt(s, shotAt)
    return { ...at, price: at.price + short(shotAt(at.x, at.y)) }
  }
  function placeAt(s, shotAt) {
    const left = (x, y) => wants(partIn(shotAt(x, y), s), s)
    let x = 0, y = 0, by = null
    for (let round = 0; round < 4; round += 1) {
      by = left(x, y)
      x += by.x; y += by.y
      if (far(by) < 0.002) return { x, y, price: by.price }
    }
    const stood = left(x, y)
    return far(stood) < SETTLED ? { x, y, price: stood.price } : sought(left, far)
  }
}
/** So far from its place, in shares of the picture, it still counts as there. */
const SETTLED = 0.01, LOOKS = 24
/** What goes into a picture, in shares of it, and how much of what is to be seen has to be there all the time. */
const GOES = 0.95
export const SHOWN = 0.92
/**
 * The same place, for what stands so near to the eye that it moves more than twice as far as the picture does: each correction by what is
 * missing goes further past it than the last. So it is measured how far it goes, across and up and down, and moved by that; the best place on
 * the way counts, and one that is not reached is said to be wrong. left(x, y): what is missing there
 */
function sought(left, far) {
  let at = { x: 0, y: 0 }, by = left(0, 0), goes = { x: 2, y: 2 }, best = { ...at, by }
  for (let look = 0; look < LOOKS && far(best.by) >= 0.002; look += 1) {
    const to = { x: at.x + by.x / goes.x, y: at.y + by.y / goes.y }, then = left(to.x, to.y), next = { ...goes }
    for (const axis of ['x', 'y']) {
      const moved = to[axis] - at[axis], came = by[axis] - then[axis]
      if (Math.abs(moved) > 1e-4) next[axis] = Math.min(12, Math.max(0.5, came / moved))
    }
    // (further off than before: half as far from where it was)
    if (far(then) > 1.5 * far(by)) { goes = { x: goes.x * 2, y: goes.y * 2 }; continue }
    at = to; by = then; goes = next
    if (far(by) < far(best.by)) best = { ...at, by }
  }
  return { x: best.x, y: best.y, price: best.by.price + (far(best.by) < SETTLED ? 0 : HELD) }
}
/**
 * A scene set by hand. fits(angle, margins): the frame that holds what the step is about; lift: the scene; angle: its angle;
 * edge: what is clear on the wide stage; cost(shot): costOf's
 * seat: seatOf's, or null
 * → { frame, lens, drawn }; drawn: how far in from the sides it came, 1 to stageIn's high, less than 1 for one further back. ease(drawn): another one instead (a hand's).
 */
export function setFrame({ screen, lift, angle, edge, fits, cost, seat = null, ease = null }) {
  const { high } = stageIn(screen), { w, h } = screen, set = placed(onWide({ screen, angle, edge, fits }), lift, angle), to = middleOf(set)
  const at = (s) => {
    const height = (set.height * high) / s, width = (height * w) / h
    const plain = { x: to.x - width / 2, y: to.y - height / 2, width, height, z: set.z }, lens = Math.min(LENS_MOST, (angle.lens * high) / s), over = (x, y) => (x || y ? placed(plain, { x: 2 * x, y: -2 * y }, angle) : plain)
    const { x, y, price } = seat?.(s, (x, y) => ({ ...angle, lens, frame: over(x, y) })) ?? { x: 0, y: 0, price: 0 }
    return { frame: over(x, y), lens, drawn: s, price }
  }
  // (where what it is about is larger than the picture, or words would lie on it, from a little further back if that is enough)
  // (and where no place is good, the best of all that were looked at: from further back too)
  const backs = seat && at(1).price ? BACK.map(at) : [], least = backs.reduce((a, b) => (!a || b.price < a.price ? b : a), null), back = backs.find((one) => !one.price)
  const closer = back ?? filled(high, at, (one) => one.price + cost(one)), shot = least && least.price < closer.price - 0.01 ? least : closer
  return ease ? at(ease(shot.drawn)) : shot
}
/**
 * How much of the screen what a frame was fitted to takes, as the engine knows it (a raised part is higher than its note says): fitted by
 * its height alone, and by its width alone, against the frame that holds both. It lies in the middle of the room. → a rectangle
 */
export function takenIn({ screen: { w, h }, room, stood, fits }) {
  const FREE = 1e5, reach = (f) => Math.max(f.height, (f.width * h) / w), by = (margins) => Math.min(1, reach(fits({ ...room, ...margins })) / reach(stood))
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
/**
 * The same camera, so much higher that no words of the step stand on what it is about: a ring round its labels may reach further up than
 * those. words: rectangles on the screen; rects(shot): of each thing in the light, on the screen. One larger than half of it is ground.
 * Or so much lower, for words in the lower half that stand on the foot of a thing, where there is room over all of them.
 */
export function clearOfWords({ screen: { w, h }, frame, angle, words, rects }) {
  const small = (r) => r.right - r.left < 0.75 * w || r.bottom - r.top < 0.5 * h, onFoot = (r, word) => word.top > 0.5 * h && r.left < word.right && r.right > word.left && r.top < word.top && r.bottom > word.top - 0.012 * h && small(r)
  const lies = (r, word) => r.left < word.right && r.right > word.left && r.top < word.bottom + 0.012 * h && r.bottom > word.bottom && small(r)
  let at = frame
  const stood = rects({ ...angle, frame }), up = Math.max(0, ...stood.flatMap((r) => words.filter((word) => onFoot(r, word)).map((word) => r.bottom + 0.016 * h - word.top)))
  const free = Math.min(h, ...stood.filter((r) => small(r) && r.right > 0 && r.left < w && r.bottom > 0).map((r) => r.top)) - 0.03 * h
  if (up >= 1 && up <= free) at = placed(at, { y: (2 * up) / h }, angle)
  for (let round = 0; round < 3; round += 1) {
    const by = Math.max(0, ...rects({ ...angle, frame: at }).flatMap((r) => words.filter((word) => lies(r, word)).map((word) => word.bottom + 0.016 * h - r.top)))
    if (by < 1) return at
    at = placed(at, { y: (-2 * Math.min(by, 0.15 * h)) / h }, angle)
  }
  return at
}
