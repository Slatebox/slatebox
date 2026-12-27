// A photo in a shape, mirrored, and turned until it is level: the outlines (drawn here, each for the box it is in, so that no corner
// is stretched), which one a photo wears now, and what part of the photo shows. The photo's bar, a sentence and an agent all end in
// the note's own `shape` and `design.crop` (act.mjs). Pure.
const near = (n) => Math.round(n * 10) / 10
const within = (n, low, high) => Math.min(high, Math.max(low, n))

/** Straight sides, a half circle on top. */
const arch = (w, h) => { const r = Math.min(w / 2, h); return `M0 ${near(h)}V${near(r)}A${near(w / 2)} ${near(r)} 0 0 1 ${near(w)} ${near(r)}V${near(h)}Z` }
/** Corners round enough to be seen on a page of any size. */
function rounded(w, h) {
  const r = near(Math.min(w, h) * 0.12), [W, H] = [near(w), near(h)], arc = (x, y) => `A${r} ${r} 0 0 1 ${near(x)} ${near(y)}`
  return `M${r} 0H${near(w - r)}${arc(W, r)}V${near(h - r)}${arc(w - r, H)}H${r}${arc(0, h - r)}V${r}${arc(r, 0)}Z`
}
const heart = (w, h) => {
  const at = (x, y) => `${near(x * w)} ${near(y * h)}`
  return `M${at(0.5, 1)}C${at(0.42, 0.9)} ${at(0, 0.66)} ${at(0, 0.3)}C${at(0, 0.12)} ${at(0.12, 0)} ${at(0.275, 0)}C${at(0.375, 0)} ${at(0.46, 0.06)} ${at(0.5, 0.155)}C${at(0.54, 0.06)} ${at(0.625, 0)} ${at(0.725, 0)}C${at(0.88, 0)} ${at(1, 0.12)} ${at(1, 0.3)}C${at(1, 0.66)} ${at(0.58, 0.9)} ${at(0.5, 1)}Z`
}
/** Paper torn by hand along all four sides: the same tear for the same box, every time. */
function torn(w, h) {
  let seed = 7
  const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const step = Math.max(w, h) / 24, deep = Math.min(w, h) * 0.035
  const side = (long) => { // how far in the paper ends, along one side: a slow wave with small bites on it
    const n = Math.max(6, Math.round(long / step)), swing = chance() * 6
    return Array.from({ length: n }, (_, i) => ({ at: ((i + (i ? (chance() - 0.5) * 0.6 : 0)) / n) * long, in: deep * (0.3 + 0.25 * Math.sin(i * 0.7 + swing) + 0.45 * chance()) }))
  }
  // (the corners are one point each, so the sides never cross)
  const corner = deep * 0.7, inner = (list) => list.slice(1)
  const points = [
    [corner, corner], ...inner(side(w)).map((p) => [p.at, p.in]), [w - corner, corner], ...inner(side(h)).map((p) => [w - p.in, p.at]),
    [w - corner, h - corner], ...inner(side(w)).map((p) => [w - p.at, h - p.in]), [corner, h - corner], ...inner(side(h)).map((p) => [p.in, h - p.at]),
  ]
  return `M${points.map(([x, y]) => `${near(x)} ${near(y)}`).join('L')}Z`
}

/**
 * What a photo may wear. label: under its button; stored: the name its outline is kept by; is: how a reply says it. sides: the
 * proportions it needs (a circle is as wide as it is high); tall: at least this much higher than wide.
 */
export const PHOTO_SHAPES = Object.freeze([
  { id: 'plain', label: 'Straight', builtin: 'rectangle', is: 'has straight edges' },
  { id: 'circle', label: 'Circle', builtin: 'circle', is: 'is in a circle', sides: [1, 1] },
  { id: 'arch', label: 'Arch', stored: 'Arch', path: arch, is: 'is in an arch', sides: [4, 5], tall: 1.1 },
  { id: 'rounded', label: 'Rounded', stored: 'Rounded corners', path: rounded, is: 'has rounded corners' },
  { id: 'heart', label: 'Heart', stored: 'Heart', path: heart, is: 'is in a heart', sides: [1, 1] },
  { id: 'torn', label: 'Torn', stored: 'Torn edge', path: torn, is: 'has torn edges' },
])
export const photoShape = (id) => PHOTO_SHAPES.find((one) => one.id === id) ?? null
/** The outline of a shape for a box, as path data from its corner; null for the ones the canvas draws itself. */
export const outlineOf = (id, { width, height }) => photoShape(id)?.path?.(width, height) ?? null
/** What add_nodes and update_nodes take as `shape`, for a photo with this box. */
export function shapeValue(id, box) {
  const one = photoShape(id), d = outlineOf(id, box)
  return d ? { name: one.stored, d } : one?.builtin ?? null
}
/** The shape a photo wears: an id of PHOTO_SHAPES, or null for one of the many others a note can have. */
export function shapeOn(o) {
  const name = String((o?.shape && o.shape !== 'custom' ? o.shape : o?.vectorPath) ?? '').toLowerCase()
  if (o?.shape === 'custom' || /^\s*m/.test(name)) return PHOTO_SHAPES.find(({ stored }) => stored && stored === o?.shapeRef?.name)?.id ?? null
  return /^(?:|rect|rectangle|square)$/.test(name) ? 'plain' : name === 'circle' ? 'circle' : name === 'roundedrectangle' ? 'rounded' : null
}
/** A note's shape as an operation takes it back: what it wore before. */
export const shapeAgain = (o) => (o.shape === 'custom' && o.vectorPath ? { name: o.shapeRef?.name || 'custom', d: o.vectorPath, ...(o.fillRule && { fillRule: o.fillRule }), ...(o.shapeRef?.id && { ref: { id: o.shapeRef.id, ...(o.shapeRef.name && { name: o.shapeRef.name }) } }) } : o.shape || 'rectangle')
/**
 * What Cancel (or Escape) in a crop puts back: only what the shapes chosen in it changed, and each only where it still has the value
 * the page gave it, so a move, a resize or another change made meanwhile by a teammate or an agent stays. was: the photo when the crop
 * was opened; gave: the photo right after the last shape put on in it (null: none was); now: the photo now.
 * → the changes for an update_nodes operation, or null when there is nothing of ours to put back.
 */
export function shapeTakenBack(was, gave, now) {
  if (!was || !gave || !now) return null
  const box = (o) => [o.x ?? o.xPos, o.y ?? o.yPos, o.width, o.height]
  const same = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 0.5)
  const changes = {}
  if (!same(box(gave), box(was)) && same(box(now), box(gave))) Object.assign(changes, { x: box(was)[0], y: box(was)[1], width: was.width, height: was.height })
  const outline = (o) => JSON.stringify([o.shape ?? null, o.vectorPath ?? null])
  if (outline(gave) !== outline(was) && outline(now) === outline(gave)) changes.shape = shapeAgain(was)
  const part = (o) => JSON.stringify(o.imageCrop ?? null)
  if (part(gave) !== part(was) && part(now) === part(gave)) changes.design = { crop: was.imageCrop ?? null }
  return Object.keys(changes).length ? changes : null
}

/**
 * What somebody else changed before a shape is put on (or between two shapes) belongs to them: it goes into what Cancel would put
 * back. was: the photo when the crop was opened; base: what our last change left (gave), else was; now: the photo now.
 * → was, with every part that differs between base and now taken from now.
 */
export function theirsKept(was, base, now) {
  if (!was || !base || !now) return was
  const out = { ...was }
  const box = (o) => [o.x ?? o.xPos, o.y ?? o.yPos, o.width, o.height]
  if (!box(now).every((value, i) => Math.abs(value - box(base)[i]) < 0.5)) Object.assign(out, { x: now.x ?? now.xPos, xPos: now.xPos ?? now.x, y: now.y ?? now.yPos, yPos: now.yPos ?? now.y, width: now.width, height: now.height })
  if (JSON.stringify([base.shape ?? null, base.vectorPath ?? null]) !== JSON.stringify([now.shape ?? null, now.vectorPath ?? null])) {
    for (const key of ['shape', 'vectorPath', 'shapeRef', 'fillRule']) { if (key in now) out[key] = now[key]; else delete out[key] }
  }
  if (JSON.stringify(base.imageCrop ?? null) !== JSON.stringify(now.imageCrop ?? null)) out.imageCrop = now.imageCrop
  return out
}

/**
 * Escape in a crop is Cancel. The engine's crop takes the key on target in the capture phase and lets no later listener have it, so
 * this listens from before any crop opens (as the bar comes). held: { was, gave }, as the bar keeps them; closed(): whether the crop
 * has really closed (with the focus on one of the bar's own buttons the engine lets the key through and keeps the crop); putBack(was,
 * gave). → a function that stops listening.
 */
export function escapeTakesBack(target, { held, closed, putBack, later = (fn) => setTimeout(fn) }) {
  const key = (event) => {
    if (event.key !== 'Escape') return
    const { was, gave } = held()
    if (gave) later(() => { if (closed()) putBack(was, gave) })
  }
  target.addEventListener('keydown', key, { capture: true })
  return () => target.removeEventListener('keydown', key, { capture: true })
}

/**
 * The box the next shape is worked out from. A circle in a wide photo is smaller than it, so a person trying one shape after another
 * would end with a small photo. last: { id, from, now }, what the last shape was made from and the box it left; while the photo still
 * stands there, that is `from` again. Moved, resized or undone since: the box it has.
 */
export const shapedFrom = (last, id, box) => (last?.id === id && ['x', 'y', 'width', 'height'].every((key) => Math.abs(last.now[key] - box[key]) < 0.5) ? last.from : box)
/** A shape whose own proportions are the point of it: never stretched to fill a place, as other photos are. */
export const keepsSides = (o) => ['circle', 'heart'].includes(shapeOn(o))
/** The outline a photo needs in a box of other proportions, or null when the one it has is right. */
export const reshaped = (o, box) => { const id = shapeOn(o); return photoShape(id)?.path && !photoShape(id).sides || id === 'arch' ? shapeValue(id, box) : null }

/** The largest box of these proportions in the middle of another. */
export function insideBox(box, [a, b]) {
  const width = Math.min(box.width, (box.height * a) / b), height = (width * b) / a
  return { x: near(box.x + (box.width - width) / 2), y: near(box.y + (box.height - height) / 2), width: near(width), height: near(height) }
}
/** The box a photo takes to wear a shape: its own, unless the shape needs other proportions. */
export function boxFor(id, box) {
  const { sides, tall } = photoShape(id) ?? {}
  return !sides || (tall && box.height >= box.width * tall) ? box : insideBox(box, sides)
}

// ---- the part of it that shows ---------------------------------------------------------------------------------------

/** Degrees from -180 to 180. */
export const turnOf = (n) => ((((Number(n) + 180) % 360) + 360) % 360) - 180
/**
 * The part of a photo a frame shows when the photo is turned in it: the whole frame stays inside the photo, so no empty corner shows
 * (the engine's design/crop.ts hold). middle: the point in the frame's middle, in fractions of the photo; most: the largest part's
 * width in the photo's pixels.
 */
export function turnedPart({ W, H }, frame, { middle, width, rotate }) {
  const angle = (rotate * Math.PI) / 180, cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle)), tall = frame.height / frame.width
  const half = { x: Math.max(1, cos + tall * sin) / 2, y: Math.max(tall, sin + tall * cos) / 2 }
  const w = Math.min(width, W / (2 * half.x), H / (2 * half.y))
  const x = within(middle.x * W, half.x * w, W - half.x * w), y = within(middle.y * H, half.y * w, H - half.y * w)
  return { x: x / W - w / W / 2, y: y / H - (w * tall) / H / 2, w: w / W, h: (w * tall) / H }
}
/** How a photo lies in its frame, beside which part shows: only what is so is written. */
export const lying = ({ rotate = 0, flipX = false, flipY = false } = {}) => ({ ...(rotate && { rotate: Math.round(turnOf(rotate) * 100) / 100 }), ...(flipX && { flipX: true }), ...(flipY && { flipY: true }) })
/** As a mirror shows it, side to side or top to bottom, whatever its turn (the engine's flip). */
export const mirrored = (crop, down = false) => { const { x, y, w, h, rotate = 0, flipX, flipY } = crop; return { x, y, w, h, ...lying({ rotate: -rotate, flipX: down ? flipX : !flipX, flipY: down ? !flipY : flipY }) } }

// ---- as other parts of the page draw it --------------------------------------------------------------------------------

/** The same shape as a style of a box this large, for a page drawn small; null for straight edges. */
export function clipFor(o, { width, height }) {
  const id = shapeOn(o), d = outlineOf(id, { width, height })
  return id === 'circle' ? `circle(${near(Math.min(width, height) / 2)}px)` : d ? `path("${d}")` : null
}
