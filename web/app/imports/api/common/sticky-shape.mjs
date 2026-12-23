// The sticky note's outline: the original Slatebox one (7,500 notes of the old templates): a straight top, sides almost
// straight, and the lower left corner curling up off the slate. Everything that draws a slate takes it from here.
//
// How it is stored: { shape: 'stickynote', vectorPath: 'stickynote-curl' }. 'stickynote' is a shape every reader has
// known for years (this same outline, stretched with the note); 'stickynote-curl' is the name this app draws at the
// note's own size, so the curl stays about as big on a wide or tall note. A page or an embed from before it, the
// engine on the server and any other reader finds no shape by that name and falls back to 'stickynote': the same
// note, its curl a little stretched. Notes saved with vectorPath 'stickynote' keep the outline they were saved with.
// Pure, and imports nothing.

export const STICKY_SHAPE = 'stickynote'
export const STICKY_CURL = 'stickynote-curl'
/** The three options that make a note's outline the sticky note's. */
export const STICKY_OUTLINE = Object.freeze({ shape: STICKY_SHAPE, vectorPath: STICKY_CURL, shapeHint: STICKY_SHAPE })

// The old notes' proportions (1 : 0.94), at the style bar's Medium.
const WIDTH = 160
const HEIGHT = 150
const RATIO = HEIGHT / WIDTH

/** A sticky note's size for its words' size in pixels: 160 x 150 at 18px, larger past 36px so a long word still fits. */
export function stickySize(fontSize) {
  const size = Number(fontSize) > 0 ? Number(fontSize) : 18
  const width = Math.max(WIDTH, Math.round(size * 4.4))
  return { width, height: Math.round(width * RATIO) }
}

/**
 * A sticky note's size for words that are drawn as they stand (a list, notes asked for in the chat): the usual size, and
 * a wider then a taller note when the words need it, since nothing on the server measures them.
 */
export function stickySizeFor(text, fontSize = 18) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean)
  const base = stickySize(fontSize)
  const need = (width) => {
    const perLine = Math.max(4, Math.floor((width - 16) / (fontSize * 0.58)))
    let lines = 1
    let used = 0
    for (const word of words) {
      if (used && used + 1 + word.length > perLine) { lines += 1; used = 0 }
      used += (used ? 1 : 0) + word.length
      while (used > perLine) { lines += 1; used -= perLine }
    }
    return Math.ceil(lines * fontSize * 1.32) + 28
  }
  for (const width of [base.width, base.width + 40, base.width + 80]) {
    const height = Math.round(width * RATIO)
    if (need(width) <= height) return { width, height }
  }
  const width = base.width + 80
  return { width, height: need(width) }
}

const num = (n) => String(Math.round(n * 100) / 100)

/**
 * The outline of a sticky note `width` x `height`, in its own pixels, touching all four sides of the box. At 160 x 150
 * it is the original, point for point. On a longer note the bottom and the left side get a straight run, so the curl
 * keeps about its size (it grows and shrinks more slowly than the note does); it never takes more of a small note
 * than its shape allows.
 */
export function stickyPath(width, height) {
  const w = Math.max(1, Number(width) || 0)
  const h = Math.max(1, Number(height) || 0)
  const scale = Math.min(w / WIDTH, h / HEIGHT)
  const k = scale ** (scale < 1 ? 0.5 : 0.4)
  const lift = Math.min(8.547 * k, h * 0.16) // how high the corner stands off the bottom
  const out = Math.min(2.664 * k, w * 0.04) // how far the left side leans past the corner
  const along = Math.min(116.578 * k, w * 0.7286) // the curl's reach along the bottom
  const up = Math.min(87.709 * k, h * 0.5847) // and up the left side
  const slant = Math.min(0.687 * k, w * 0.01, h * 0.01) // the other sides are not quite straight
  const low = out + along // where the bottom touches the box
  const cornerY = h - lift
  const high = cornerY - up // where the left side touches it
  const right = w - slant * 0.94
  const foot = h - slant * 0.55
  const p = (x, y) => `${num(x)} ${num(y)}`
  return [
    `M ${p(slant * 0.474, 0)}`,
    `L ${p(w, slant)}`,
    `L ${p(right, foot)}`,
    // The lower edge to its lowest point (a straight run, on a wide note), then up to the lifted corner.
    `C ${p(right, foot)} ${p(low + (right - low) * 0.573, h)} ${p(low, h)}`,
    `C ${p(out + along * 0.6375, h)} ${p(out + along * 0.1048, h - lift * 0.1498)} ${p(out, cornerY)}`,
    // The left side, leaning out a little above the corner, then up to the top.
    `C ${p(out * 0.1836, cornerY - up * 0.1184)} ${p(0, cornerY - up * 0.5953)} ${p(0, high)}`,
    `C ${p(0, high * 0.4608)} ${p(slant * 0.474, 0)} ${p(slant * 0.474, 0)}`,
    'Z',
  ].join(' ')
}

// The outline as the engine's 'stickynote' has drawn it since before the curl kept its size, stretched to the box:
// for the readers here that draw a note saved with it.
const OLD_BOX = { x: 0.989, y: 1, w: 18.011, h: 17.953 }
function stretchedPath(w, h) {
  const x = (v) => num(((v - OLD_BOX.x) / OLD_BOX.w) * w)
  const y = (v) => num(((v - OLD_BOX.y) / OLD_BOX.h) * h)
  return `M ${x(1)} ${y(1)} L ${x(19)} ${y(1.1)} L ${x(18.9)} ${y(18.9)} C ${x(18.9)} ${y(18.9)} ${x(3.4)} ${y(19.3)} ${x(1.3)} ${y(17.9)}`
    + ` C ${x(0.9)} ${y(15.8)} ${x(1)} ${y(1)} ${x(1)} ${y(1)} Z`
}

const name = (value) => String(value ?? '').trim().toLowerCase()

/** Whether a note's outline is the sticky note's (either name), from its stored options. */
export function isStickyShape(options = {}) {
  const path = name(options?.vectorPath)
  return path === STICKY_CURL || path === STICKY_SHAPE || (name(options?.shape) === STICKY_SHAPE && !/^m/.test(path))
}

/**
 * The outline of a sticky note as a path in its own box (0, 0 to width, height), or null for any other shape: what the
 * server's pictures, SVG, PDF, PowerPoint and previews draw, since only the canvas in a browser knows the name.
 */
export function stickyOutlineOf(options = {}, width = options?.width, height = options?.height) {
  if (!isStickyShape(options)) return null
  const w = Number(width) > 0 ? Number(width) : 100
  const h = Number(height) > 0 ? Number(height) : 60
  return name(options.vectorPath) === STICKY_CURL ? stickyPath(w, h) : stretchedPath(w, h)
}

/**
 * A slate whose sticky notes carry their outline itself where they name it: for a reader that draws or measures notes
 * with the engine but has no such name (the server's line layout, the /draw page's picture). The same slate when it has none.
 */
export function withStickyOutlines(slate) {
  const curled = (node) => name(node?.options?.vectorPath) === STICKY_CURL
  if (!Array.isArray(slate?.nodes) || !slate.nodes.some(curled)) return slate
  return { ...slate, nodes: slate.nodes.map((node) => (curled(node) ? { ...node, options: { ...node.options, vectorPath: stickyOutlineOf(node.options) } } : node)) }
}

/** The shape as slateboxjs registers it (ShapeRegistry.registerShape): drawn again at every size. */
export const STICKY_DEFINITION = Object.freeze({
  path: stickyPath(WIDTH, HEIGHT),
  viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
  defaultWidth: WIDTH,
  defaultHeight: HEIGHT,
  pathAt: stickyPath,
})
