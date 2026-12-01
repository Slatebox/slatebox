// The slate's PDF and PNG downloads in the browser (Export in the slate menu). The pictures are the
// engine's own (Slate.png with a frame, the way a grid sheet's pages print: workshop/gridPrint.js),
// placed by the page sums in api/common/export-layout.mjs and bound by api/common/export-pdf.mjs.
//   PDF of the slate: one fitted page, or tiled at true size, on Letter or A4.
//   PDF of the presentation: a 16:9 page per step, framing what the step's camera frames.
//   PowerPoint of the presentation: the same pages as slides, the presenter's speaker notes on
//   each slide's notes page (api/common/export-pptx.mjs).
//   PNG at 1x, 2x or 4x.
// All free, on every plan, with nothing added to the picture.
import { withNativeInk } from '../../common/canvasTheme.mjs'
import { picturesToPdf } from '../../../api/common/export-pdf.mjs'
import { picturesToPptx } from '../../../api/common/export-pptx.mjs'
import { notesForSteps } from '../../../api/common/speaker-notes.mjs'
import { deckFrame, deckPage, slatePages, validBox } from '../../../api/common/export-layout.mjs'

// A browser draws a canvas up to about 16k pixels a side, and far fewer in all than 16k × 16k:
// Safari and Firefox refuse a canvas past roughly 64 to 268 million pixels, and a tab runs out of
// memory well before the largest. Past either, the picture comes back empty.
export const MAX_PNG_SIDE = 16384
export const MAX_PNG_PIXELS = 64e6

const VIEWBOX = /viewBox="(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)"/

/** The slate's drawn bounds (what Download SVG frames), in canvas units, or null on an empty slate. */
export function contentBounds(engine) {
  const svg = withNativeInk(() => engine.svg({}))
  const match = typeof svg === 'string' ? VIEWBOX.exec(svg) : null
  if (!match) return null
  const [x, y, width, height] = match.slice(1).map(Number)
  const box = { x, y, width, height }
  return validBox(box) ? box : null
}

const drawable = (bounds, s) =>
  bounds.width * s <= MAX_PNG_SIDE && bounds.height * s <= MAX_PNG_SIDE && bounds.width * s * bounds.height * s <= MAX_PNG_PIXELS

/** The largest of the asked scale and the smaller ones that a browser can draw for these bounds. */
export function drawableScale(bounds, scale) {
  if (!validBox(bounds)) return scale
  for (const s of [scale, 4, 2, 1].filter((v) => v <= scale)) if (drawable(bounds, s)) return s
  const side = Math.min(MAX_PNG_SIDE / bounds.width, MAX_PNG_SIDE / bounds.height)
  const area = Math.sqrt(MAX_PNG_PIXELS / (bounds.width * bounds.height))
  return Math.max(0.25, Math.floor(Math.min(side, area) * 100) / 100)
}

/** A PNG data URL the engine drew, or null when it came back empty ("data:," or nothing). */
export const drawnDataUrl = (dataUrl) => (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/png') && dataUrl.length >= 32 ? dataUrl : null)

async function framedPng(engine, frame, scale, nodes) {
  const blob = await withNativeInk(() => engine.png({ frame, scale, asBinary: true, ...(nodes && { nodes }) }))
  if (!blob || !blob.size) throw new Error('The picture could not be drawn.')
  return new Uint8Array(await blob.arrayBuffer())
}

// A page's picture is at most this many pixels a side (a tile at 200 dpi is well under it).
const pageScale = (page) => Math.min(page.pixelScale, MAX_PNG_SIDE / page.frame.width, MAX_PNG_SIDE / page.frame.height)

/**
 * The slate as a PDF: { layout: 'fit' | 'tiled', paper: 'letter' | 'a4' } → bytes, page count, and
 * trueSize (false when tiles had to be drawn smaller to fit 48 pages). onPage(n, total) before each page.
 */
export async function slatePdfBytes(engine, { layout = 'fit', paper = 'letter', title = '', onPage = null } = {}) {
  const bounds = contentBounds(engine)
  if (!bounds) throw new Error('This slate has nothing to export yet.')
  const { pages, trueSize } = slatePages(bounds, { layout, paper })
  const pictures = []
  for (const [i, page] of pages.entries()) {
    onPage?.(i + 1, pages.length)
    pictures.push({ size: page.size, place: page.place, png: await framedPng(engine, page.frame, pageScale(page)) })
  }
  return { bytes: await picturesToPdf(pictures, { title, date: new Date() }), pages: pages.length, trueSize }
}

/**
 * The presentation's steps as the player frames them (presentations.get + playableDeck): each step's
 * box, fill and the style's notes hidden on it, its kicker and caption, its speaker notes (your own
 * deck's: a published deck someone else made comes without them), and whether its pictures show the
 * captions (a deck that wears a style). Empty when the slate has no presentation.
 */
export async function presentationSteps({ shareId, slateJSON, call }) {
  const { playableDeck } = await import('../presentations/presentationBake.mjs')
  // Your own latest deck, else the slate's published one: the deck the agents' export takes too.
  const plays = (p) => Array.isArray(p?.viewpoints) && p.viewpoints.length > 0
  const own = await call('presentations.get', { slateShareId: shareId, asPublished: false })
  let row = (own?.presentations || []).find(plays) || null
  if (!row) {
    const published = await call('presentations.get', { slateShareId: shareId, asPublished: true })
    row = plays(published?.presentation) ? published.presentation : null
  }
  if (!row) return []
  let deck = null
  try {
    deck = playableDeck({ deck: row.deck ?? null, viewpoints: row.viewpoints, slateJSON })
  } catch {
    deck = null
  }
  // The words go with their steps only when the player plays a step for each of the deck's.
  const points = Array.isArray(row.viewpoints) && row.viewpoints.length === deck?.steps?.length ? row.viewpoints : []
  const said = notesForSteps(points, row.speakerNotes)
  const worn = Boolean(row.style?.id)
  return (deck?.steps || []).map((step, i) => ({
    box: step.box || null,
    fill: step.camera?.fill,
    hide: Array.isArray(step.hide) ? step.hide.map(String) : [],
    kicker: String(points[i]?.kicker || ''),
    caption: String(points[i]?.narrative || ''),
    speakerNotes: said[i] || '',
    captionAsText: !worn,
  }))
}

// Each step's page: its frame, drawn by the engine, with the step's words beside it.
async function deckPictures(engine, steps, onPage) {
  if (!steps.length) throw new Error('This slate has no presentation yet. Press Present to make one.')
  const bounds = contentBounds(engine)
  const all = engine?.nodes?.allNodes ?? []
  const pictures = []
  for (const [i, step] of steps.entries()) {
    onPage?.(i + 1, steps.length)
    const frame = deckFrame(step.box, step.fill, bounds)
    if (!frame) continue
    const page = deckPage(frame)
    const hidden = new Set(step.hide)
    const nodes = hidden.size ? all.filter((node) => !hidden.has(node.id)) : null
    pictures.push({
      size: page.size, place: page.place, png: await framedPng(engine, page.frame, pageScale(page), nodes),
      kicker: step.kicker || '', caption: step.caption || '', notes: step.speakerNotes || '', captionAsText: Boolean(step.captionAsText),
    })
  }
  if (!pictures.length) throw new Error('This slate has nothing to export yet.')
  return pictures
}

/** The presentation as a PDF: one 16:9 page per step. */
export async function deckPdfBytes(engine, steps, { title = '', onPage = null } = {}) {
  const pictures = await deckPictures(engine, steps, onPage)
  return { bytes: await picturesToPdf(pictures, { title, date: new Date() }), pages: pictures.length }
}

/** The presentation as a PowerPoint file: one 16:9 slide per step, its speaker notes on its notes page. */
export async function deckPptxBytes(engine, steps, { title = '', onPage = null } = {}) {
  const pictures = await deckPictures(engine, steps, onPage)
  return { bytes: picturesToPptx(pictures, { title, date: new Date() }), pages: pictures.length }
}

/** Save bytes as a file the browser downloads. */
export function saveFile(bytes, fileName, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
