// The picture of a shared link, put together: 1200 by 630, a part of a slate drawn as an export draws it, and Slatebox's name in
// one place on every one of them, at the lower left. Three arrangements: the picture over a dark strip that names it (a slate, a
// presentation's step, a wide design), a page beside its title (an upright design), and a title alone (what cannot be drawn).
// Where the slate goes on past the picture's edge it fades out there, and no word stands half: a note whose words would be cut
// keeps its shape and loses them. Pure: SVG documents, words as paths in the app's own faces (course-og.mjs textPath).
import { plainXmlText } from '../../imports/api/common/plain-xml.mjs'
import { layoutOf, lineGeometry } from '../common/slate-export-svg.mjs'
import { OG_SIZE, firstLetters, measure, textPath, wrapTitle } from '../learn/course-og.mjs'
import { LINK_PICTURE } from './slate-link-frame.mjs'

const { width: W, height: H } = OG_SIZE
const LEFT = 64, NAME_Y = 606, STRIP = '#0b0d12'
/** The ground a design's page lies on. */
export const DESK = '#e9eaee'

const esc = (value) => plainXmlText(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const document = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${inner}</svg>`
const oneLine = (fonts, text, size, width) => wrapTitle(fonts, text, { sizes: [size], width, most: 1 }).lines[0] || ''

/** Slatebox's name, the same small mark in the same place on every picture made here. */
const nameMark = (faces, fill) => textPath(faces.strong, { text: 'Slatebox', x: LEFT, y: NAME_Y, size: 26, fill, family: 'sans-serif', weight: 800 })

/** The strip under a picture: Slatebox, the title, and what it is at the right. */
function strip({ title, says }, faces) {
  const from = LEFT + measure(faces.strong, 'Slatebox', 26) + 28, saysWide = measure(faces.text, says, 20)
  const room = W - LEFT - saysWide - 32 - from
  return `<rect y="${LINK_PICTURE.height}" width="${W}" height="${H - LINK_PICTURE.height}" fill="${STRIP}"/>${nameMark(faces, '#ffffff')}`
    + `<rect x="${Math.round(from - 15)}" y="${NAME_Y - 20}" width="2" height="24" fill="#565b6b"/>`
    + textPath(faces.text, { text: oneLine(faces.text, firstLetters(title, 200), 24, room), x: from, y: NAME_Y, size: 24, fill: '#f4f5f7', family: 'sans-serif', weight: 600 })
    + textPath(faces.text, { text: says, x: W - LEFT - saysWide, y: NAME_Y, size: 20, fill: '#aeb3c0', family: 'sans-serif', weight: 600 })
}

/** A drawing (an SVG document of a slate) put into a box of the picture, faded out toward the sides that go on (pixels each). */
function placed(svg, box, fades = {}) {
  const inner = svg.replace(/^<svg\b([^>]*)>/, (_, had) => `<svg${had.replace(/\s(?:x|y|width|height)="[^"]*"/g, '')} x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}">`)
  const sides = Object.entries(fades).filter(([, wide]) => wide > 0)
  if (!sides.length) return inner
  const { x, y, width, height } = box
  const lies = { left: [x, y, 0, 1], right: [x + width, y, 0, 1], top: [x, y, 1, 0], bottom: [x, y + height, 1, 0] }
  const made = sides.map(([side, wide]) => {
    const [ax, ay, flat] = lies[side], back = side === 'left' || side === 'top' ? 1 : -1
    const area = flat ? { x, y: back > 0 ? y : y + height - wide, width, height: wide } : { x: back > 0 ? x : x + width - wide, y, width: wide, height }
    const ends = flat ? `x1="0" y1="${ay}" x2="0" y2="${ay + back * wide}"` : `x1="${ax}" y1="0" x2="${ax + back * wide}" y2="0"`
    return {
      gradient: `<linearGradient id="lc-${side}" gradientUnits="userSpaceOnUse" ${ends}><stop offset="0" stop-color="#000"/><stop offset="0.12" stop-color="#000"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>`,
      cover: `<rect x="${area.x}" y="${area.y}" width="${area.width}" height="${area.height}" fill="url(#lc-${side})"/>`,
    }
  })
  return `<defs>${made.map((one) => one.gradient).join('')}<mask id="lc-fade" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${width}" height="${height}"><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#fff"/>${made.map((one) => one.cover).join('')}</mask></defs>`
    + `<g mask="url(#lc-fade)">${inner}</g>`
}

/** A part of a slate over the strip with its name. ground: what shows where it fades. */
export const overStrip = ({ svg, ground, fades, title, says }, faces = {}) =>
  document(`<rect width="${W}" height="${H}" fill="${esc(ground)}"/>${placed(svg, { x: 0, y: 0, ...LINK_PICTURE }, fades)}${strip({ title, says }, faces)}`)

const SHADE = (box) => `<rect x="${box.x - 1}" y="${box.y + 5}" width="${box.width + 2}" height="${box.height + 2}" rx="3" fill="#14161c" fill-opacity="0.14"/>`
/** A design's page this wide for its height stands over the strip; one less wide, beside its title. */
export const WIDE = 1.45
/** Where a design's page lies on the picture, in its own proportions. */
export function pageBox({ width, height }) {
  const wide = width / height >= WIDE
  const room = wide ? { x: 40, y: 24, width: W - 80, height: LINK_PICTURE.height - 48 } : { x: W - 40 - 600, y: 32, width: 600, height: H - 64 }
  const by = Math.min(room.width / width, room.height / height), w = Math.round(width * by), h = Math.round(height * by)
  return { wide, x: wide ? Math.round((W - w) / 2) : W - 56 - w, y: Math.round(room.y + (room.height - h) / 2), width: w, height: h }
}
/** A design's page, its name beside it or under it and never on it. */
export function besideTitle({ svg, box, title, kicker, line }, faces = {}) {
  const page = SHADE(box) + placed(svg, box)
  if (box.wide) return document(`<rect width="${W}" height="${H}" fill="${DESK}"/>${page}${strip({ title, says: line }, faces)}`)
  const room = box.x - LEFT - 48, said = wrapTitle(faces.display, title, { sizes: [72, 62, 54, 46, 40], width: room, most: 4 }), high = Math.round(said.size * 1.08), top = 190
  return document(`<rect width="${W}" height="${H}" fill="${DESK}"/>${page}`
    + `<rect x="${LEFT}" y="92" width="44" height="6" rx="3" fill="#c2410c"/>`
    + textPath(faces.mono, { text: kicker, x: LEFT + 60, y: 102, size: 22, fill: '#c2410c', tracking: 2.5, family: 'monospace', weight: 700 })
    + said.lines.map((text, i) => textPath(faces.display, { text, x: LEFT, y: Math.round(top + said.size * 0.2 + i * high), size: said.size, fill: '#14161c', family: 'Georgia, serif', weight: 800 })).join('')
    + textPath(faces.text, { text: oneLine(faces.text, line, 24, room), x: LEFT, y: Math.round(top + said.size * 0.2 + (said.lines.length - 1) * high + 56), size: 24, fill: '#4b5060', family: 'sans-serif', weight: 600 })
    + nameMark(faces, '#14161c'))
}

/** The title alone: for what cannot be drawn. */
export function titleAlone({ title, kicker, line }, faces = {}) {
  const said = wrapTitle(faces.display, title, { sizes: [84, 72, 60], width: W - 2 * LEFT, most: 3 }), high = Math.round(said.size * 1.08)
  return document(`<rect width="${W}" height="${H}" fill="#14161c"/><rect x="${LEFT}" y="92" width="44" height="6" rx="3" fill="#ffd166"/>`
    + textPath(faces.mono, { text: kicker, x: LEFT + 60, y: 102, size: 22, fill: '#ffd166', tracking: 2.5, family: 'monospace', weight: 700 })
    + said.lines.map((text, i) => textPath(faces.display, { text, x: LEFT, y: Math.round(210 + said.size * 0.2 + i * high), size: said.size, fill: '#ffffff', family: 'Georgia, serif', weight: 800 })).join('')
    + textPath(faces.text, { text: line, x: LEFT, y: Math.round(210 + said.size * 0.2 + (said.lines.length - 1) * high + 60), size: 26, fill: '#aeb3c0', family: 'sans-serif', weight: 600 })
    + nameMark(faces, '#ffffff'))
}

/** A page of an infographic for its card's right side: whole, or from its top and fading out where it is much taller than wide. */
export function pageAtRight(svg, { width, height }, box) {
  const by = box.width / width, tall = height * by > box.height * 1.3
  if (!tall) { const k = Math.min(by, box.height / height), w = width * k, h = height * k; return { svg: placed(svg, { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, width: w, height: h }), part: null } }
  return { svg: placed(svg, box, { bottom: 90 }), part: box.height / by }
}

// ---------------------------------------------------------------------------------------------------------------------
// Where a slate goes on past the picture.

/** Where a note's words stand, as they are drawn; null when it has none to be seen. */
function wordsOf(note) {
  const laid = note.text?.trim() ? layoutOf(note) : null, lines = (laid?.lines ?? []).filter((line) => line.text.trim())
  if (!lines.length) return null
  const scale = laid.shrink?.scale ?? 1, from = laid.shrink ?? { x: 0, y: 0 }, at = (v, about) => about + (v - about) * scale
  const x = Math.min(...lines.map((l) => at(l.x, from.x))), y = Math.min(...lines.map((l) => at(l.y - l.size * 0.8, from.y)))
  return { x: note.x + x, y: note.y + y, w: Math.max(...lines.map((l) => at(l.x, from.x) + l.width * scale)) - x, h: Math.max(...lines.map((l) => at(l.y + l.size * 0.25, from.y))) - y }
}
// How wide a side fades, in the picture's pixels; and how far into it words may still stand.
const LEAST = 56, MOST = 200, INTO = 0.35
/**
 * → { fades: { left, right, top, bottom } in pixels of the picture, nodes, lines }: a side where notes are cut fades out from the
 * last words that stand whole there, and what would be read half (a note's words, a line's label) goes without words, or with its first lines.
 * frame: the part shown. A ground (a note that fills that whole side) is not cut there: it is what the rest stands on.
 */
export function goingOn(picture, frame) {
  const k = LINK_PICTURE.width / frame.width, right = frame.x + frame.width, bottom = frame.y + frame.height, slack = 2 / k
  const seen = picture.nodes.filter((n) => n.w > 0 && n.h > 0 && n.x < right && n.x + n.w > frame.x && n.y < bottom && n.y + n.h > frame.y)
  const past = {
    left: (n) => n.x < frame.x - slack && n.h < frame.height * 0.9, right: (n) => n.x + n.w > right + slack && n.h < frame.height * 0.9,
    top: (n) => n.y < frame.y - slack && n.w < frame.width * 0.9, bottom: (n) => n.y + n.h > bottom + slack && n.w < frame.width * 0.9,
  }
  const cut = Object.keys(past).filter((side) => seen.some(past[side]))
  const words = new Map(seen.map((n) => [n, wordsOf(n)]).filter(([, box]) => box))
  const within = (deep) => { const at = (side) => (deep[side] || 0) * INTO / k; return (b) => b.x >= frame.x + at('left') - slack && b.y >= frame.y + at('top') - slack && b.x + b.w <= right - at('right') + slack && b.y + b.h <= bottom - at('bottom') + slack }
  // (first as little as may be, to see which words stand; then as far as the last of them)
  const least = Object.fromEntries(cut.map((side) => [side, LEAST])), standing = within(least)
  const linesDown = (n, to) => { const laid = layoutOf(n), past = laid.lines.findIndex((line) => n.y + line.y + line.size * 0.25 > to); return past < 0 ? laid.lines : laid.lines.slice(0, past) }
  const cuttable = (n) => !n.textLines && !layoutOf(n).shrink
  const stand = [...words].flatMap(([n, box]) => {
    if (standing(box)) return [box]
    const lines = cuttable(n) && standing({ ...box, h: 0 }) ? linesDown(n, bottom - ((least.bottom || 0) * INTO) / k).filter((line) => line.text.trim()) : []
    return lines.length ? [{ ...box, h: n.y + lines.at(-1).y + lines.at(-1).size * 0.25 - box.y }] : []
  })
  const gap = { left: () => Math.min(...stand.map((b) => b.x)) - frame.x, right: () => right - Math.max(...stand.map((b) => b.x + b.w)), top: () => Math.min(...stand.map((b) => b.y)) - frame.y, bottom: () => bottom - Math.max(...stand.map((b) => b.y + b.h)) }
  const fades = Object.fromEntries(cut.map((side) => [side, stand.length ? Math.round(Math.max(LEAST, Math.min(MOST, gap[side]() * k))) : LEAST]))
  const whole = within(fades), clearBottom = bottom - ((fades.bottom || 0) * INTO) / k + slack
  // A list cut at the bottom keeps the lines that stand whole, where they stood.
  const begun = (n) => {
    if (!cuttable(n) || !whole({ ...words.get(n), h: 0 })) return null
    const first = layoutOf(n).lines[0], text = linesDown(n, clearBottom).map((line) => line.text).join('\n').trimEnd()
    if (!text) return null
    const made = { ...n, text, alignY: 'top' }, [across, down] = n.textOffset || [0, 0]
    return { ...made, textOffset: [across, down + first.y - layoutOf(made).lines[0].y] }
  }
  const labels = new Map(lineGeometry(picture).filter(({ labelAt }) => labelAt).map(({ id, labelAt, labelWidth }) => [id, { x: labelAt.x - labelWidth / 2, y: labelAt.y - 8, w: labelWidth, h: 16 }]))
  return {
    fades,
    nodes: picture.nodes.map((n) => (words.has(n) && !whole(words.get(n)) ? begun(n) || { ...n, text: '' } : n)),
    lines: (picture.lines || []).map((line) => (line.label && labels.has(line.id) && !whole(labels.get(line.id)) ? { ...line, label: null } : line)),
  }
}
