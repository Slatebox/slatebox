// What a drawing made for a design has to know: the design's colors by name, its other art, the shape of the place it
// goes, and the page it joins. Read from a slate's notes as they are stored, so the canvas, Ask Slatebox and the API all
// draw the same thing. Pure: no Meteor, no engine, no DOM.
//
// A design here is a page note and the notes that name it (slateboxjs src/design/types.ts: options.page, pageId, pageSet,
// look, slot). A slate with no pages still has a design in this sense: its notes, their colors and their drawings.
import { drawingOf, slatePalette } from '../drawings.mjs'

export const LOOK_COLORS = ['accent', 'ink', 'accent2', 'soft', 'paper']
const HEX = /^#[0-9a-f]{6}$/i
const BASE = /^[a-z][a-z0-9]{0,18}$/
const optionsOf = (nodes) => (nodes || []).map((node) => node?.options).filter((o) => o && typeof o.id === 'string')
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0)
/** Where a note stands. An open canvas's own x and y come before the stored xPos and yPos, which it lets go stale (slateboxjs notePos). */
export const boxOf = (o) => ({ x: num(o.x ?? o.xPos), y: num(o.y ?? o.yPos), width: num(o.width), height: num(o.height) })
const inside = (box, { x, y }) => x >= box.x && y >= box.y && x <= box.x + box.width && y <= box.y + box.height
const isPage = (o) => Boolean(o.page && typeof o.page === 'object')
const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
const near = (a, b) => Math.hypot(...channels(a).map((n, i) => n - channels(b)[i])) < 24

/** A note a drawing may be put into: a picture or logo slot, or one that holds a drawing already. */
export const holdsArt = (o) => Boolean(o) && !o.isLocked && !o.isComment && (o.slot === 'picture' || o.slot === 'logo' || Boolean(designDrawingOf(o)))

/**
 * A drawing a design can redraw: as drawingOf, and also one that wears the design's colors. An infographic's pieces, whose
 * tokens belong to their page, still are not.
 * → { svg, title, tokens } or null
 */
export function designDrawingOf(o) {
  if (!o?.artwork || typeof o.artwork !== 'object' || o.sbPart || o.part) return null
  const tokens = o.artwork.tokens && typeof o.artwork.tokens === 'object' ? o.artwork.tokens : {}
  const found = drawingOf({ ...o, artwork: { ...o.artwork, tokens: undefined } })
  return found && { ...found, tokens: { ...tokens } }
}

/** The page a point or a view shows: the one that holds its middle, else the one it shows most of. → its id or null. view: { x, y, width, height } */
export function pageInView(nodes, view) {
  if (!view) return null
  const pages = optionsOf(nodes).filter(isPage).map((o) => ({ id: o.id, box: boxOf(o) }))
  const middle = { x: view.x + num(view.width) / 2, y: view.y + num(view.height) / 2 }
  const on = pages.find(({ box }) => inside(box, middle))
  if (on) return on.id
  const seen = ({ box }) => Math.max(0, Math.min(box.x + box.width, view.x + num(view.width)) - Math.max(box.x, view.x)) * Math.max(0, Math.min(box.y + box.height, view.y + num(view.height)) - Math.max(box.y, view.y))
  const best = pages.map((page) => ({ id: page.id, area: seen(page) })).sort((a, b) => b.area - a.area)[0]
  return best?.area > 0 ? best.id : null
}

/** The page a thing lands on: the one that holds its middle, the front one of two. → its id or null */
export function pageUnder(nodes, box) {
  const middle = { x: box.x + num(box.width) / 2, y: box.y + num(box.height) / 2 }
  return optionsOf(nodes).filter((o) => isPage(o) && inside(boxOf(o), middle)).at(-1)?.id ?? null
}

/** The colors a design is made of, by name, most important first: its look's, then those its other art is painted with, then what its notes are painted with. */
export function designColors(notes, look) {
  const out = []
  const add = (name, hex) => {
    if (out.length < 8 && BASE.test(name) && typeof hex === 'string' && HEX.test(hex) && !out.some((c) => c.name === name || near(c.hex, hex))) out.push({ name, hex: hex.toLowerCase() })
  }
  for (const name of LOOK_COLORS) add(name, look?.tokens?.[name])
  const worn = new Map()
  for (const o of notes) for (const [name, hex] of Object.entries(o.artwork?.tokens ?? {})) if (BASE.test(name)) {
    const kept = worn.get(name) ?? { hex, uses: 0 }
    kept.uses += 1
    worn.set(name, kept)
  }
  for (const [name, { hex }] of [...worn].sort((a, b) => b[1].uses - a[1].uses)) add(name, hex)
  if (out.length < 3) slatePalette(notes.map((options) => ({ options }))).forEach((hex, i) => add(`color${i + 1}`, hex))
  return out
}

/**
 * The design around a request. noteId: the slot or the drawing it is for; pageId: the page in view.
 * → { pageId, page: { x, y, width, height } | null, fill: the page's color, look: its tokens or null, colors, pieces: [{ svg, width, height }], into: { noteId, shape, width, height, drawing } | null }
 * null when there is nothing here to belong to.
 */
export function designAt(nodes, { noteId = null, pageId = null } = {}) {
  const all = optionsOf(nodes)
  const byId = new Map(all.map((o) => [o.id, o]))
  const target = noteId ? byId.get(noteId) : null
  const into = target && holdsArt(target) ? target : null
  const page = [target?.pageId, pageId].map((id) => byId.get(id)).find((o) => o && isPage(o)) ?? (target && isPage(target) ? target : null)
  const set = page?.pageSet ? byId.get(page.pageSet) : null
  // a design's pages share its art: a set's other pages show the hand as well as this one does
  const pages = new Set(page ? all.filter((o) => isPage(o) && (o.id === page.id || (set && o.pageSet === set.id))).map((o) => o.id) : [])
  const members = page ? all.filter((o) => pages.has(o.id) || pages.has(o.pageId)) : all
  if (!page && !into) return null
  const notes = [...members].sort((a, b) => Number(b.pageId === page?.id) - Number(a.pageId === page?.id))
  const pieces = notes.filter((o) => o.id !== into?.id).flatMap((o) => {
    const drawing = designDrawingOf(o)
    return drawing ? [{ svg: drawing.svg, width: num(o.width), height: num(o.height) }] : []
  })
  return {
    pageId: page?.id ?? null,
    page: page ? boxOf(page) : null,
    fill: HEX.test(page?.backgroundColor ?? '') ? page.backgroundColor.toLowerCase() : null,
    look: (set?.look ?? page?.look)?.tokens ?? null,
    colors: designColors(notes, set?.look ?? page?.look),
    pieces: pieces.slice(0, 12),
    into: into && { noteId: into.id, shape: typeof into.shape === 'string' ? into.shape : null, ...pick(boxOf(into)), drawing: designDrawingOf(into) },
  }
}
const pick = ({ width, height }) => ({ width, height })

const hits = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** A border's middle is open, so it is in nobody's way. */
export const isBorder = (o) => /<pattern[^>]* id="edge-run/.test(o.svgContent ?? '')

/** What stands on a page. over: what covers it, borders left out; rest: everything else but borders. */
export function onPage(nodes, pageId) {
  const all = optionsOf(nodes)
  const page = all.find((o) => o.id === pageId)
  if (!page) return { over: [], rest: [] }
  const box = boxOf(page)
  const here = all.filter((o) => o.id !== pageId && !isPage(o) && !o.set && !isBorder(o) && num(o.width) > 0 && num(o.height) > 0 && hits(boxOf(o), box))
  const covers = (o) => num(o.width) * num(o.height) >= box.width * box.height * 0.9
  return { over: here.filter(covers), rest: here.filter((o) => !covers(o)) }
}

/**
 * The place a kind of art takes on a page when nobody said where: a scene, a pattern and a border cover it; a thing sits
 * in its middle, or, when something stands there already, in the tallest open stretch of the page.
 * taken: boxes to keep clear of; below: room to keep under it for the words that come with it
 */
export function placeOnPage(kind, page, art, { taken = [], below = 0 } = {}) {
  if (kind === 'scene' || kind === 'pattern' || kind === 'border') return { ...page }
  const share = kind === 'icons' ? 0.6 : kind === 'logo' ? 0.28 : 0.45
  const within = (top, room) => {
    const width = Math.min(page.width * share, (Math.min(page.height * share, room - below) * art.width) / art.height)
    const height = (width * art.height) / art.width
    return { x: page.x + (page.width - width) / 2, y: top + (room - height - below) / 2, width, height }
  }
  const middle = within(page.y, page.height)
  if (!taken.some((box) => hits({ ...middle, height: middle.height + below }, box))) return middle
  const gap = page.height * 0.03
  let from = page.y + gap
  let best = { top: from, room: 0 }
  for (const box of [...taken].sort((a, b) => a.y - b.y).concat({ y: page.y + page.height, height: 0 })) {
    if (box.y - gap - from > best.room) best = { top: from, room: box.y - gap - from }
    from = Math.max(from, box.y + box.height + gap)
  }
  return best.room - below >= page.height * 0.12 ? within(best.top, best.room) : middle
}

/** The proportions a drawing for this design is asked for. Undefined: its own. */
export function aspectFor(kind, design) {
  const box = design?.into ?? (['scene', 'pattern', 'border'].includes(kind) ? design?.page : null)
  return box && box.width > 0 && box.height > 0 ? Math.min(5, Math.max(0.2, box.width / box.height)) : undefined
}

/** The drawings of a slate (or of one page's design) that wear named colors, as recolorPlan (slateboxjs/art) takes them. */
export function wornArt(nodes, { pageId = null } = {}) {
  const all = optionsOf(nodes)
  const page = pageId ? all.find((o) => o.id === pageId) : null
  const pages = page ? new Set(all.filter((o) => isPage(o) && (o.id === page.id || (page.pageSet && o.pageSet === page.pageSet))).map((o) => o.id)) : null
  return all.flatMap((o) => {
    const drawing = (!pages || pages.has(o.pageId)) && !o.isLocked ? designDrawingOf(o) : null
    return drawing && Object.keys(drawing.tokens).length ? [{ id: o.id, svg: drawing.svg, fit: o.artwork.fit, align: o.artwork.align, tokens: drawing.tokens }] : []
  })
}
