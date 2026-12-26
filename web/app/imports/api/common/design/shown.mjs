// What is shown of a change before it is on the slate: the page as it would be, as notes beside the real one, and the same page
// small for the conversation. Worked out by the engine's own code for operations, so what is shown is what lands. Pure.
//
//   A thing shown: { key, name, page: { x, y, width, height }, nodes }. canvasOf puts several into the one canvas a preview draws
//   (conversation-preview.mjs previewArtwork: `designs`, each with its dashed line and its name).
import { applyPlanToJSON } from 'slateboxjs/operations'
import { besidePage } from './act.mjs'
import { FAMILIES } from './fonts/catalog.mjs'
import { boxOf, readPages } from './pages.mjs'
import { clipFor } from './photo-shapes.mjs'

const FONTS = FAMILIES.map(({ name }) => name)
/** The slate's notes with operations on them; the ones handed in are not touched. */
export function afterOps(nodes, ops) {
  let slate = { options: { id: 'shown' }, nodes: structuredClone(nodes) }
  // (one plan holds 50 operations: a longer change is several, act.mjs `plans`)
  for (let i = 0; i < Math.max(ops.length, 1); i += 50) slate = applyPlanToJSON(slate, { message: 'Shown', operations: ops.slice(i, i + 50) }, { fonts: FONTS }).slate
  return slate.nodes
}

// The canvas keeps this much around words, whatever their box's size (the engine's design/fit.ts ROOM), so a small copy's box is made
// that much larger, evenly: its words then have the room theirs have, and shrink to fit and break where the real ones do.
const ROOM = 14
const plainShape = (o) => /^(?:rectangle|roundedrectangle)?$/i.test(String(o.shape ?? ''))
/** Where a note stands in the small copy of its page: { x, y, width, height }, from the copy's own corner. */
function smaller(o, was, page, scale) {
  const box = { x: (was.x - page.box.x) * scale, y: (was.y - page.box.y) * scale, width: was.width * scale, height: was.height * scale }
  const words = String(o.text ?? '').trim() && !o.image && !o.svgContent && !o.artwork?.svg && !o.textInset
  const part = plainShape(o) ? { x: 0, y: 0, w: 1, h: 1 } : o.shape === 'custom' && o.textBox
  if (scale === 1 || o.id === page.id || !words || !(part?.w > 0 && part.h > 0)) return box
  const more = ROOM * (1 - scale), width = box.width + more / part.w, height = box.height + more / part.h
  return { x: box.x - more / 2 - part.x * (width - box.width), y: box.y - more / 2 - part.y * (height - box.height), width, height }
}
const REFS = ['pageId', 'groupId', 'pageSet']
/** A note's own values at another place. (A note on an open slate says its place twice, as x and as xPos, and x is read first.) */
const placedAt = ({ x: _x, y: _y, ...rest }, at) => ({ ...rest, xPos: at.x, yPos: at.y })
/** A page and what is on it as notes of their own: other ids, another place, another size. */
export function pageCopy(nodes, page, { prefix, at = page.box, scale = 1 }) {
  const ids = new Set([page.id, ...page.parts.map((o) => o.id)])
  const big = (value) => Math.round(Number(value) * scale * 100) / 100
  return nodes.filter((node) => ids.has(node?.options?.id)).map(({ options: o }) => {
    const was = boxOf(o)
    const to = smaller(o, was, page, scale), r = (value) => Math.round(value * 100) / 100
    const next = { ...placedAt(o, { x: at.x + to.x, y: at.y + to.y }), id: `${prefix}${o.id}`, width: r(to.width), height: r(to.height), isLocked: false }
    for (const key of REFS) if (o[key]) next[key] = `${prefix}${o[key]}`
    if (scale !== 1) {
      for (const key of ['fontSize', 'borderWidth']) if (Number(o[key])) next[key] = big(o[key])
      // (how far words were moved from where their box puts them is a distance too)
      if (o.textOffset) next.textOffset = { ...o.textOffset, x: big(o.textOffset.x || 0), y: big(o.textOffset.y || 0) }
      if (o.page) next.page = { ...o.page, unit: 'px', w: Math.round(next.width), h: Math.round(next.height), bleed: 0, margin: null }
    }
    return { options: next, relationships: { associations: [] } }
  })
}

const GAP = 0.12
/** Takes of one page side by side beside it, smaller than the real one: → [{ key, name, page, nodes, small }]. */
export function takesBeside(nodes, page, takes, { scale = 2 / 3 } = {}) {
  const width = page.box.width * scale, height = page.box.height * scale, gap = Math.max(36, width * GAP)
  const spot = besidePage(nodes, page, { width: takes.length * width + (takes.length - 1) * gap, height })
  return takes.flatMap((take, i) => {
    const after = afterOps(nodes, take.ops), changed = readPages(after).find((one) => one.id === page.id)
    if (!changed) return []
    const x = spot.x + i * (width + gap)
    // (a page that has another size is drawn as wide as the others)
    const fit = Math.min(width / changed.box.width, height / changed.box.height)
    return [{ key: take.id, name: take.name, also: take.also ?? [], ops: take.ops, page: { x, y: spot.y, width: changed.box.width * fit, height: changed.box.height * fit },
      nodes: pageCopy(after, changed, { prefix: `shown${i + 1}-`, at: { x, y: spot.y }, scale: fit }), small: smallPage(after, changed) }]
  })
}

/** A change that waits for Keep: new pages where they will stand, a changed page as it would be, beside it. */
export function keepShown(nodes, ops, pageIds = []) {
  const after = afterOps(nodes, ops), before = new Set(nodes.map((node) => node?.options?.id))
  const pages = readPages(after), found = pageIds.map((id) => pages.find((one) => one.id === id)).filter(Boolean)
  const list = found.length ? found : pages.filter((one) => !before.has(one.id))
  const taken = [...nodes]
  return list.map((page, i) => {
    if (!before.has(page.id)) return { key: page.id, name: page.name, page: { ...page.box }, nodes: pageCopy(after, page, { prefix: `shown${i + 1}-` }), small: smallPage(after, page) }
    const real = readPages(nodes).find((one) => one.id === page.id) ?? page
    const scale = Math.min(1, (real.box.height * 2) / 3 / page.box.height), size = { width: page.box.width * scale, height: page.box.height * scale }
    const at = besidePage(taken, real, size)
    taken.push({ options: { id: `spot-${i}`, xPos: at.x, yPos: at.y, ...size } })
    return { key: page.id, name: page.name, page: { ...at, ...size }, nodes: pageCopy(after, page, { prefix: `shown${i + 1}-`, at, scale }), small: smallPage(after, page) }
  })
}

/** Whole designs, moved into one row right of everything: what comes back after another of them was kept. */
export function rowBeside(nodes, shown) {
  const boxes = nodes.filter((node) => Number(node?.options?.width) > 0).map((node) => boxOf(node.options))
  if (!boxes.length || !shown.length) return shown
  let x = Math.max(...boxes.map((box) => box.x + box.width)) + 80
  const y = Math.min(...boxes.map((box) => box.y))
  return shown.map((one) => {
    const dx = x - one.page.x, dy = y - one.page.y
    x += one.page.width + Math.max(80, one.page.width * GAP)
    return { ...one, page: { ...one.page, x: one.page.x + dx, y: one.page.y + dy }, nodes: one.nodes.map((node) => { const was = boxOf(node.options); return { ...node, options: placedAt(node.options, { x: was.x + dx, y: was.y + dy }) } }) }
  })
}

/** The canvas a preview draws: only: the key of the one to show alone. */
export function canvasOf(shown, only = null) {
  const list = only ? shown.filter(({ key }) => key === only) : shown
  return list.length ? { nodes: list.flatMap(({ nodes }) => nodes), links: [], designs: list.map(({ name, page }) => ({ ...page, name })) } : null
}

const INK = (o) => o.fontColor ?? o.foregroundColor ?? '#1b1f1d'
const clear = (color) => !color || ['transparent', 'none'].includes(String(color).toLowerCase())
/** A photo and the part of it that shows, from 0 to 1. Only an address of ours or a web one is ever drawn. */
const photo = (o) => (/^(?:https?:\/\/|\/|data:image\/)[^"'()\\\s]+$/.test(String(o.image ?? '')) ? { src: o.image, crop: o.imageCrop ?? null, ...(clipFor(o, boxOf(o)) && { clip: clipFor(o, boxOf(o)) }) } : null)
/** A page as make/StarterPage.jsx draws one: { shape, notes }, everything measured from its own corner. */
export function smallPage(nodes, page) {
  const notes = nodes.map((node) => node?.options).filter((o) => o && page.parts.some(({ id }) => id === o.id)).flatMap((o) => {
    const box = boxOf(o), at = { x: box.x - page.box.x, y: box.y - page.box.y, width: box.width, height: box.height }
    const drawn = o.svgContent || o.artwork?.svg
    // (a drawing stands right on the page: the slate paints no box behind one, whatever color its note has)
    const picture = photo(o), back = picture || drawn || clear(o.backgroundColor) ? null : o.backgroundColor
    return [
      ...(picture ? [{ ids: [`${o.id}-photo`], ...at, text: '', photo: picture, style: {} }] : []),
      ...(back ? [{ ids: [`${o.id}-back`], ...at, text: '', style: { backgroundColor: back } }] : []),
      ...(drawn ? [{ ids: [`${o.id}-art`], ...at, text: '', style: { artwork: { svg: inked(drawn, o.artwork?.tokens) } } }] : []),
      ...(String(o.text ?? '').trim() ? [{ ids: [o.id], ...at, text: o.text, style: { foregroundColor: INK(o), fontFamily: o.fontFamily, fontSize: Number(o.fontSize) || 14, fontWeight: o.fontWeight, fontStyle: o.fontStyle, lineHeight: o.lineHeight, letterSpacing: o.letterSpacing,
        textTransform: o.textTransform, textXAlign: o.textXAlign, textYAlign: o.textYAlign, textBox: o.textBox ?? null, textOffset: o.textOffset ?? null, rotationAngle: o.rotate?.rotationAngle ?? 0 } }] : []),
    ]
  })
  return { shape: { id: page.id, width: page.box.width, height: page.box.height }, notes: [{ ids: ['page'], x: 0, y: 0, width: page.box.width, height: page.box.height, text: '', style: { backgroundColor: clear(page.options.backgroundColor) ? '#ffffff' : page.options.backgroundColor } }, ...notes] }
}
/** A drawing with its colors written in: a picture of its own knows nothing of the note's. */
const PAINTS = { fill: 'fill', stroke: 'stroke', stop: 'stop-color' }
const inked = (svg, tokens = {}) => {
  const sized = /<svg[^>]*\sxmlns=/.test(svg) ? svg : svg.replace(/<svg/, '<svg xmlns="http://www.w3.org/2000/svg"')
  // a part that names its color (data-sb-token-fill="coral") wears what the drawing says that is now
  const painted = sized.replace(/<[a-z][^<>]*\sdata-sb-token-[^<>]*>/gi, (tag) => Object.entries(PAINTS).reduce((out, [slot, paint]) => {
    const color = tokens?.[new RegExp(`\\sdata-sb-token-${slot}="([^"]*)"`).exec(out)?.[1]]
    return /^#[0-9a-f]{3,8}$/i.test(color ?? '') ? out.replace(new RegExp(`(\\s${paint}=)"[^"]*"`), `$1"${color}"`) : out
  }, tag))
  return painted.replace(/var\(\s*--(?:sb-)?([\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (all, name, other) => (/^#[0-9a-f]{3,8}$/i.test(tokens?.[name] ?? '') ? tokens[name] : other?.trim() || 'currentColor'))
}
