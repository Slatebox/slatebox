// The drawing and its inscriptions share a coordinate space. Text remains
// searchable, cited and editable, including after a library fork or export.
import { sanitizeArtwork } from 'slateboxjs/operations'
import { LAYER, shapePart, textPart, luminance } from './components/parts.mjs'
import { labelFacts } from './model.mjs'
import { lineWidth } from './components/text.mjs'

/**
 * The typeface of a poster's words: the look's own, the one its sources are set in. (Arial until 2026-12-28.)
 * A plan is checked before it has a look: with the widest of the looks' faces.
 */
const faceOf = (base) => base.theme?.type.body.family ?? 'Manrope'
// A label's place is the top of its line (1.1 of its size), as whoever plans the drawing counts it. The engine starts a
// note's words at the top of their capitals instead, about this share of the size higher: headings touched the edge above
// them. Their note begins that much lower and ends where the line does.
const LINE = 1.1, LINE_TOP = 0.18
// Our widths are estimates: a word may be this much wider in the real face, and a line that broke in two would cover the next.
const ROOM = 1.1

export function composePlate(plate, sections, base, footer) {
  const { bg, pieces, labels } = plate
  const dark = luminance(bg) < 0.32
  const theme = {
    ...base.theme, background: { color: bg },
    colors: { ...base.theme.colors, paper: bg, ink: dark ? '#FFFFFF' : '#132234', inkMuted: dark ? '#DBE5F2' : '#34445A' },
  }
  const box = { x: 0, y: 0, w: 1080, h: 1214 }
  const parts = pieces.map(({ x, y, w, h, svg }, index) =>
    shapePart({ slot: 'art', index, role: 'art', layer: LAYER.art, x, y, w, h, shape: 'rectangle',
      style: { artwork: { svg, fit: 'meet', align: 'xMidYMid' } } }))
  const drawing = { section: sections.hero, parts, box, independent: true }
  labels.forEach(({ x, y, w, size, text, color, bold, align, ordinal }, index) => {
    const style = { family: faceOf(base), size, weight: bold ? 700 : 400, tracking: 0, lineHeight: LINE - LINE_TOP, case: 'none', numeric: 'proportional' }
    const width = Math.min(w, 1073 - x)
    const part = textPart(base, { slot: 'key', index, role: 'label', text, style, color, x, y: Math.round(y - 7 + size * LINE_TOP), w: width,
      align, h: Math.ceil(size * (LINE - LINE_TOP)) + 14 })
    // Step numbers are navigation. A fact reference resolving to a digit still gets its citation.
    if (ordinal) part.role = 'badge'
    drawing.parts.push(part)
  })
  // A secondary layout may drop an entire chart to fit its operation cap.
  // Its facts can still appear in the poster and must keep their sources.
  const usedFacts = [...new Set([...base.usedFacts, ...labelFacts(sections.hero.data)])]
  const ctx = { ...base, theme, scale: 0.92, usedFacts }
  const data = sections.footer.data || {}
  const h = footer.measure(data, ctx).heightFor(984)
  const footerBox = { x: 48, y: Math.min(1348 - h, 1214 + (136 - h) / 2), w: 984, h }
  return { theme, all: [drawing, { section: sections.footer, box: footerBox, parts: footer.layout(data, footerBox, ctx) }] }
}

// Compact strings keep a detailed composition within one planning call. The
// model never supplies note options. Parse and bound each object separately.
const PIECE = /^(\d+) (\d+) (\d+) (\d+)\s*\|([\s\S]+)$/
const LEGEND = /^(\d+) (\d+) (\d+) (\d+) (#[a-f\d]{6}) ([LCR])(B?)\s*\|(.+)$/i
const ref = /\{([a-zA-Z0-9_-]+)\}/g

export function illustratedPlan(sections, base) {
  const { paper, pieces, labels, mode } = sections.hero?.data || {}
  if (mode === 'raster' || mode === 'none' || !/^#[a-f\d]{6}$/i.test(paper) ||
      !Array.isArray(pieces) || pieces.length < 3 || pieces.length > 10 ||
      !Array.isArray(labels) || labels.length < 3 || labels.length > 32 ||
      pieces.join('').length > 22000) return null
  const plate = { bg: paper, pieces: [], labels: [] }
  for (const source of pieces) {
    const match = PIECE.exec(source.trim())
    if (!match) return null
    const [x, y, w, h] = match.slice(1, 5).map(Number)
    if (w < 20 || h < 20 || x + w > 1080 || y + h > 1214) return null
    const clean = sanitizeArtwork(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${match[5]}</svg>`)
    if (!clean.ok || !/<(path|circle|rect|ellipse|line|polygon|polyline)\b/.test(clean.svg)) return null
    plate.pieces.push({ x, y, w, h, svg: clean.svg })
  }
  for (const source of labels) {
    const match = LEGEND.exec(source.trim())
    if (!match) return null
    const [x, y, w, requested] = match.slice(1, 5).map(Number)
    const color = match[5], bold = !!match[7]
    const align = { L: 'left', C: 'center', R: 'right' }[match[6].toUpperCase()]
    const text = match[8].trim().replace(ref, (token, id) => {
      const fact = base.facts.get(id)
      return fact && (fact.status !== 'unsourced' || fact.approved) ? fact.display : token
      // a fact's id left beside its words with no braces ("CALL: 555-0142 f5") is the program's mark, never theirs
    }).replace(/(?:^|\s)(f\d{1,3})(?=$|[\s.,;:)])/g, (token, id) => {
      const fact = base.facts.get(id)
      return !fact ? token : match[8].trim() === id ? String(fact.display ?? '') : ''
    }).trim()
    if (!text || /[{}<>]/.test(text) || x < 7 || y < 7 || w < 16 || x + w > 1073) return null
    const advance = lineWidth(text, { family: faceOf(base), weight: bold ? 700 : 400, size: 1 })
    const size = Math.min(130, requested, Math.floor(w / (advance * ROOM)))
    if (size < 14 || y + Math.ceil(size * 1.1) > 1214) return null
    const ordinal = /^0?\d$/.test(match[8].trim())
    // Keep selection handles close to the printed words. Empty margins of
    // adjacent captions frequently intersect even when the ink does not.
    const width = Math.min(w, Math.ceil(advance * size * ROOM + 4), 1050)
    const offset = (w - width) * (align === 'center' ? 0.5 : align === 'right' ? 1 : 0)
    const left = Math.max(15, Math.min(x + offset, 1065 - width))
    plate.labels.push({ x: left, y: Math.max(15, y), w: width, size, color, bold, align, text, ordinal })
  }
  // Opposite edges of one line can share a baseline. Fit them to the
  // available run while keeping the two outer edges on their anchors.
  for (const a of plate.labels.filter(l => l.align === 'left')) {
    for (const b of plate.labels.filter(l => l.align === 'right')) {
      if (a.x >= b.x || a.x + a.w <= b.x || a.y >= b.y + b.size * 1.1 || b.y >= a.y + a.size * 1.1) continue
      const factor = (b.x + b.w - a.x - 16) / (a.w + b.w)
      if (factor < 0.72 || Math.min(a.size, b.size) * factor < 14) return null
      b.x += b.w - Math.floor(b.w * factor)
      for (const line of [a, b]) {
        line.size = Math.floor(line.size * factor)
        line.w = Math.floor(line.w * factor)
      }
    }
  }
  // Tighten a line when the next one encroaches on its leading. Never
  // reposition a label away from its mark or shrink an unreadable collision.
  for (const a of plate.labels) {
    for (const b of plate.labels) {
      if (a === b || a.x >= b.x + b.w || b.x >= a.x + a.w || b.y < a.y) continue
      const fits = Math.floor((b.y - a.y - 1) / 1.1)
      if (fits < Math.max(14, a.size * 0.68)) return null
      a.size = Math.min(a.size, fits)
    }
  }
  return plate
}
