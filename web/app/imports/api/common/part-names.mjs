// What the parts of a slate are called by the people who look at it: the title, the border, the background, the shape behind some
// words. A part somebody named keeps its name. A shape without words or a name had none before, so "make the border gold" gave a
// certificate a second border and left the one people see (2026-12-27). Read by the card that says what changed (what-changed.mjs)
// and by what the agent is told of a slate (native-graph-draft.mjs, design/pages.mjs). Pure.
const wordsOf = (o) => String(o?.text ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
const box = (o) => ({ x: Number(o.x ?? o.xPos) || 0, y: Number(o.y ?? o.yPos) || 0, w: Number(o.width) || 0, h: Number(o.height) || 0 })
const area = (b) => b.w * b.h
const holds = (a, b, by = 2) => a.x <= b.x + by && a.y <= b.y + by && a.x + a.w >= b.x + b.w - by && a.y + a.h >= b.y + b.h - by
const isPage = (o) => Boolean(o.page && typeof o.page === 'object') || o.sbRole === 'background'
const pictured = (o) => Boolean(o.image || o.photo?.url || o.artwork || o.svgContent || o.ink || o.slot)
const seen = (color, opacity) => Boolean(color) && !/^(?:transparent|none)$/i.test(color) && !/^#[0-9a-f]{6}00$/i.test(color) && !(Number(opacity) === 0 && opacity !== null && opacity !== '')
/** Whether a note's own ground, and its own edge, can be seen. */
export const groundSeen = (o) => seen(o.backgroundColor, o.backgroundOpacity) || Boolean(o.gradient)
export const edgeSeen = (o) => Number(o.borderWidth) > 0 && seen(o.borderColor ?? '#000000', o.borderOpacity)

const SHAPES = { rectangle: 'rectangle', roundedrectangle: 'rounded rectangle', ellipse: 'oval', circle: 'circle', cloud: 'cloud', diamond: 'diamond', triangle: 'triangle', hexagon: 'hexagon', pentagon: 'pentagon', octagon: 'octagon', star: 'star', heart: 'heart', cross: 'cross', plus: 'cross',
  parallelogram: 'parallelogram', trapezoid: 'trapezoid', cylinder: 'cylinder', database: 'cylinder', stickynote: 'sticky note', 'stickynote-curl': 'sticky note', speechbubble: 'speech bubble', chatbubble: 'speech bubble', callout: 'speech bubble', arrow: 'arrow', rightarrow: 'arrow', twowayarrow: 'two-way arrow', document: 'document' }
/** A note's shape as a word ("cloud"), or null when it has no everyday name. */
export function shapeWord(o) {
  const name = [o?.shapeHint, o?.shape, o?.vectorPath].find((one) => typeof one === 'string' && Object.hasOwn(SHAPES, one.toLowerCase().replace(/[\s_]/g, '')))
  if (!name) return null
  const word = SHAPES[name.toLowerCase().replace(/[\s_]/g, '')], { w, h } = box(o)
  return word === 'oval' && w && Math.abs(w - h) <= 0.04 * w ? 'circle' : word
}

/** A frame round nearly all there is: an edge with nothing in it, or a color with another ground laid inside it. */
function isBorder(o, b, whole, others) {
  if (!whole || area(b) < 0.55 * area(whole)) return false
  if (edgeSeen(o) && !seen(o.backgroundColor, o.backgroundOpacity)) return true
  const inner = others.find((one) => one.o !== o && holds(b, one.b) && !wordsOf(one.o) && !pictured(one.o) && groundSeen(one.o) && area(one.b) >= 0.7 * area(b) && area(one.b) < area(b))
  return Boolean(inner) || (edgeSeen(o) && Number(o.borderWidth) >= 3)
}

/**
 * Every note of these with a name of its own: Map id → 'title' | 'border' | 'background' | 'oval behind “Back on the menu”' | …
 * A note known by its words, and what nobody would name, is not in it. notes: the options of the slate's notes.
 */
export function partNames(notes) {
  const all = (notes ?? []).map((one) => one?.options ?? one).filter((o) => o?.id != null && !o.isComment).map((o) => ({ o, b: box(o) }))
  const pages = all.filter(({ o }) => isPage(o)), names = new Map()
  const pageOf = ({ o, b }) => pages.find((page) => page.o !== o && (o.pageId === page.o.id || holds(page.b, b, 8)))
  const groups = new Map()
  for (const one of all) if (!isPage(one.o)) { const page = pageOf(one); groups.set(page ?? null, [...(groups.get(page ?? null) ?? []), one]) }
  for (const [page, parts] of groups) {
    const lines = parts.filter(({ o }) => wordsOf(o) && !pictured(o)).sort((a, b) => (Number(b.o.fontSize) || 0) - (Number(a.o.fontSize) || 0))
    const named = parts.find(({ o }) => /^(?:title|headline|heading)$/i.test(String(o.partName ?? '').trim()))
    // (the largest words of a page, or of a slate where they stand out: a row of notes alike has no title)
    const title = named ?? (lines.length > 1 && Number(lines[0].o.fontSize) >= (page ? 1.15 : 1.4) * Number(lines[1].o.fontSize) ? lines[0] : null)
    if (title) names.set(title.o.id, 'title')
    for (const one of parts) {
      const { o, b } = one, own = String(o.partName ?? '').trim().toLowerCase()
      if (names.has(o.id)) continue
      if (own && own.length < 24 && !/\d/.test(own)) { names.set(o.id, own); continue }
      if (wordsOf(o) || pictured(o)) continue
      if (page && isBorder(o, b, page.b, parts)) { names.set(o.id, 'border'); continue }
      if (!groundSeen(o) && !edgeSeen(o)) continue
      if (page && area(b) >= 0.55 * area(page.b)) { names.set(o.id, 'background'); continue }
      const middle = (line) => ({ x: line.b.x + line.b.w / 2, y: line.b.y + line.b.h / 2, w: 0, h: 0 })
      const over = lines.find((line) => holds(b, middle(line)))
      const shape = shapeWord(o) ?? 'shape'
      if (over) names.set(o.id, over === title ? `${shape} behind the title` : `${shape} behind “${short(wordsOf(over.o))}”`)
      else if (page) names.set(o.id, shape)
    }
  }
  for (const { o } of pages) names.set(o.id, 'page')
  // (two of one name are told apart by nobody: the agent goes by their ids, and the card says how many)
  return names
}
const short = (text, most = 36) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text)
