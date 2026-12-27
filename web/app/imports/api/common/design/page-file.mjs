// A page as a file, at its own size: how many pixels it is drawn at, the paper a PDF of it is on, and what it is called.
// Pure (the drawing is ui/components/design/pageDownload.mjs).
import { readPages, sizeWords } from './pages.mjs'

const POINTS = { in: 72, mm: 72 / 25.4, px: 0.75 }
const DPI = 300
export const PAGE_FORMATS = Object.freeze([
  Object.freeze({ id: 'png', label: 'PNG', type: 'image/png' }),
  Object.freeze({ id: 'jpg', label: 'JPEG', type: 'image/jpeg' }),
  Object.freeze({ id: 'pdf', label: 'PDF', type: 'application/pdf' }),
])
/** Pixels to a canvas unit: a page for a screen is drawn pixel for pixel (or twice that), one for paper at 300 to an inch. */
export const pixelsPerUnit = (size, twice = false) => (size.unit === 'px' ? (twice ? 2 : 1) : DPI / 96)
// The largest picture a browser is asked to draw, the same as an export's (components/slate/slatePdf.js).
export const MOST = Object.freeze({ side: 16384, pixels: 64e6 })
/** What a page is really drawn at: the above, or as fine as one picture can be for a very large sheet (24 x 36 in: 272 to an inch). */
export function pageScale(page, twice = false) {
  const { width, height } = page.box
  return Math.min(pixelsPerUnit(page.size, twice), MOST.side / width, MOST.side / height, Math.sqrt(MOST.pixels / (width * height)))
}
/** The picture's own size: { width, height } in pixels. */
export function pagePixels(page, twice = false) {
  const scale = pageScale(page, twice)
  if (scale < pixelsPerUnit(page.size, twice)) return { width: Math.floor(page.box.width * scale), height: Math.floor(page.box.height * scale) }
  const { unit, w, h } = page.size, one = unit === 'in' ? DPI : unit === 'mm' ? DPI / 25.4 : twice ? 2 : 1
  return { width: Math.round(w * one), height: Math.round(h * one) }
}
/** A PDF page's size in points. */
export const pagePoints = ({ size }) => [size.w * POINTS[size.unit], size.h * POINTS[size.unit]]
const MOST_SHEETS = 48
/**
 * A design's own pages as the sheets of its PDF, each at its true size (slatePages' shape: size and place in points, frame on
 * the slate), or null when there is none, or when anything else is on the slate too: that file still shows the whole slate.
 */
export function designSheets(nodes) {
  const pages = readPages(nodes)
  if (!pages.length || pages.length > MOST_SHEETS || !pages.every((page) => page.real)) return null
  const held = new Set(pages.flatMap((page) => [page.id, ...page.parts.map((part) => part.id)]))
  // (what holds a set of sizes together is not drawn)
  if ((nodes ?? []).some(({ options }) => options && !options.isComment && !options.set && !held.has(options.id))) return null
  return pages.map((page) => { const [width, height] = pagePoints(page); return { size: [width, height], frame: { ...page.box }, place: { x: 0, y: 0, width, height }, pixelScale: pageScale(page) } })
}
/** What the file will be, in words: "1080 x 1350 pixels", "5 x 7 in, sharp enough to print". */
export function fileWords(page, format, twice = false) {
  const { width, height } = pagePixels(page, twice)
  if (format === 'pdf') return `${sizeWords(page.size)}, at its real size`
  return page.size.unit === 'px' ? `${width} x ${height} pixels` : `${sizeWords(page.size)}, ${width} x ${height} pixels, sharp enough to print`
}
const plain = (text) => String(text ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\s-]+/g, ' ').trim().replace(/[\s_-]+/g, '-').slice(0, 60).replace(/-+$/, '')
/** "Reef-knot-Story.png"; a slate already called what the page is says it once: "Wren-and-Otis-invitation.pdf". */
export function fileNameOf(slateName, page, format, all = false) {
  const slate = plain(slateName), one = all ? '' : plain(page.name)
  const said = one && `-${slate}`.toLowerCase().endsWith(`-${one.toLowerCase()}`)
  return `${[slate, said ? '' : one].filter(Boolean).join('-') || 'Slatebox-page'}.${format}`
}
