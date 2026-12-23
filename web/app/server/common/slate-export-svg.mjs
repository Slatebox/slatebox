// A slate as an SVG document, on the server, for the agents' export (exports.slate,
// exports.presentation). It draws the picture show_slate's view draws (server/mcp/slate-view.mjs
// slateViewModel: each note's box, shape, colors and words, each line between two notes with its
// label and arrows) the way that view draws it (server/mcp/slate-viewer-html.mjs), as text: the
// words as paths in a bundled face (presentationCard.mjs), since the PNG renderer has no web fonts
// and fetches nothing. A person's own pictures are not fetched: a note with one draws its box.
// Nothing is added: no footer, no mark.
import { ogCardMeasure, ogCardText } from '../methods/presentationCard.mjs'
import { boxesMeet, validBox } from '../../imports/api/common/export-layout.mjs'
import { finish } from '../../imports/api/common/steps.mjs'
import { rotatedBounds } from '../../imports/ui/components/presentations/presentationFraming.mjs'

export const POLYGONS = Object.freeze({
  star: [[0.5, 0], [0.618, 0.382], [1, 0.382], [0.691, 0.618], [0.809, 1], [0.5, 0.764], [0.191, 1], [0.309, 0.618], [0, 0.382], [0.382, 0.382]],
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  pentagon: [[0.5, 0], [0.976, 0.381], [0.794, 1], [0.206, 1], [0.024, 0.381]],
  hexagon: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
  octagon: [[0.293, 0], [0.707, 0], [1, 0.293], [1, 0.707], [0.707, 1], [0.293, 1], [0, 0.707], [0, 0.293]],
  trapezium: [[0.2, 0], [0.8, 0], [1, 1], [0, 1]],
  parallelogram: [[0.2, 0], [1, 0], [0.8, 1], [0, 1]],
  rarrow: [[0, 0.25], [0.7, 0.25], [0.7, 0], [1, 0.5], [0.7, 1], [0.7, 0.75], [0, 0.75]],
  larrow: [[1, 0.25], [0.3, 0.25], [0.3, 0], [0, 0.5], [0.3, 1], [0.3, 0.75], [1, 0.75]],
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
})

const PAD = 40
// (without the few letters no SVG may hold: one in a name or an id would fail the whole picture)
const esc = (text) => String(text ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const r = (n) => Math.round(n * 100) / 100
const f = (n) => r(n).toString()
const attrs = (pairs) => Object.entries(pairs).filter(([, v]) => v !== null && v !== undefined && v !== false).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')

// How far past its box a note's border or a line's label and arrow may reach, in canvas units.
const NOTE_SLACK = 24
const LINE_SLACK = 160

/** A note's bounds as turned on the canvas. */
function turnedBounds(node) {
  if (!node.rotate) return { x: node.x, y: node.y, width: node.w, height: node.h }
  const angle = (node.rotate * Math.PI) / 180
  const cx = node.x + node.w / 2
  const cy = node.y + node.h / 2
  const halfW = (Math.abs(node.w * Math.cos(angle)) + Math.abs(node.h * Math.sin(angle))) / 2
  const halfH = (Math.abs(node.w * Math.sin(angle)) + Math.abs(node.h * Math.cos(angle))) / 2
  return { x: cx - halfW, y: cy - halfH, width: halfW * 2, height: halfH * 2 }
}

/** The notes' bounds with the canvas's 40 px margin (what Download SVG frames), or null with no notes. */
export function pictureBounds(picture, hide = null) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const node of picture?.nodes || []) {
    if (hide?.has(node.id)) continue
    const angle = ((node.rotate || 0) * Math.PI) / 180
    const cx = node.x + node.w / 2
    const cy = node.y + node.h / 2
    for (const [px, py] of [[node.x, node.y], [node.x + node.w, node.y], [node.x + node.w, node.y + node.h], [node.x, node.y + node.h]]) {
      const dx = px - cx
      const dy = py - cy
      const rx = cx + dx * Math.cos(angle) - dy * Math.sin(angle)
      const ry = cy + dx * Math.sin(angle) + dy * Math.cos(angle)
      minX = Math.min(minX, rx)
      minY = Math.min(minY, ry)
      maxX = Math.max(maxX, rx)
      maxY = Math.max(maxY, ry)
    }
  }
  if (!Number.isFinite(minX)) return null
  return { x: minX - PAD, y: minY - PAD, width: maxX - minX + 2 * PAD, height: maxY - minY + 2 * PAD }
}

function shapeFor(node) {
  const { x, y, w, h } = node
  const paint = { fill: node.fill || '#ffffff', stroke: node.stroke || '#9aa3ae', 'stroke-width': node.strokeWidth === null || node.strokeWidth === undefined ? 1 : node.strokeWidth, 'stroke-opacity': node.borderOpacity ?? null, opacity: node.opacity ?? null }
  if (node.dash === 'dashed') paint['stroke-dasharray'] = '8 5'
  if (node.dash === 'dotted') paint['stroke-dasharray'] = '2 4'
  if (node.shape === 'ellipse' || node.shape === 'circle') return `<ellipse${attrs({ cx: f(x + w / 2), cy: f(y + h / 2), rx: f(w / 2), ry: f(h / 2), ...paint })}/>`
  const points = POLYGONS[node.shape]
  if (points) return `<polygon${attrs({ points: points.map(([px, py]) => `${f(x + px * w)},${f(y + py * h)}`).join(' '), ...paint })}/>`
  const rx = node.shape === 'roundedrectangle' ? Math.min(12, w / 4, h / 4) : node.shape === 'stickynote' ? 3 : 2
  return `<rect${attrs({ x: f(x), y: f(y), width: f(w), height: f(h), rx: f(rx), ...paint })}/>`
}

const weightOf = (node) => (node.bold ? 'bold' : 'normal')
function measure(text, size, family, weight) {
  const width = ogCardMeasure({ text, size, family, weight })
  return width > 0 ? width : String(text).length * size * 0.56
}

/**
 * The most, from `least` (always taken) to `all`, that fits, where more is never narrower. It is looked for from `guess` in
 * steps that double, then by halves, so nothing much longer than what fits is ever measured.
 */
function mostThatFits(fits, least, all, guess) {
  let low = least
  let high = all + 1
  let step = 1
  for (let next = Math.min(all, Math.max(least + 1, guess)); high - low > 1 && next > low && next < high; step *= 2) {
    if (fits(next)) {
      low = next
      if (high <= all) break
      next = Math.min(all, low + step)
    } else {
      high = next
      if (low > least) break
      next = high - step
    }
  }
  while (high - low > 1) {
    const half = (low + high) >> 1
    if (fits(half)) low = half
    else high = half
  }
  return low
}

// Letters as people see them: a heart and what makes it red, a family, an accent on its letter. One of more than
// LONGEST_LETTER parts (no real one is) is taken apart again.
const LONGEST_LETTER = 40
const letterOf = new Intl.Segmenter('en', { granularity: 'grapheme' })
const PLAIN = /^[\x20-\x7e]*$/

/** Where each letter of a word ends. */
function letterEnds(word) {
  const ends = []
  let at = 0
  const parts = PLAIN.test(word) ? word : Array.from(letterOf.segment(word), ({ segment }) => segment)
  for (const part of parts) for (const letter of part.length > LONGEST_LETTER ? part : [part]) ends.push(at += letter.length)
  return ends
}

// A word up to this long is measured whole first.
const SHORT_WORD = 40

// A letter with no width of its own (an accent, a joiner) can make a longer line the one that fits: so far past a cut is
// looked at too (never needed in a word of plain letters).
const PAST = 6

/** The words in lines that fit the width, at most maxLines (the last ends with … when cut). → { lines, cut } */
function wrapped(text, maxWidth, maxLines, width) {
  const out = []
  let letters = 8 // that fitted the last line a word was cut for: the next one's guess
  // the lines a word fills, each as many of its letters as fit, but for its last, which other words may follow
  const cutWord = (word) => {
    const ends = letterEnds(word)
    const past = PLAIN.test(word) ? 0 : PAST
    for (let from = 0, done = 0; out.length < maxLines;) {
      const left = ends.length - done
      const rest = word.slice(from)
      if (left <= 1 || (left <= SHORT_WORD && width(rest) <= maxWidth)) return rest
      const part = (n) => word.slice(from, ends[done + n - 1])
      const fits = (n) => width(part(n)) <= maxWidth
      const all = left <= SHORT_WORD ? left - 1 : left
      let cut = mostThatFits(fits, 1, all, letters)
      for (let n = Math.min(all, cut + past); n > cut; n--) if (fits(n)) cut = n
      if (cut === left) return rest
      out.push(part(cut))
      letters = cut
      done += cut
      from = ends[done - 1]
    }
    return ''
  }
  for (const paragraph of String(text || '').split(/\r?\n/)) {
    if (out.length >= maxLines) break
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (!words.length) {
      out.push('')
      continue
    }
    let line = ''
    for (let i = 0; i < words.length && out.length < maxLines;) {
      if (!line) {
        // a line begins with a word, or with what is left of one too long for a line of its own
        line = cutWord(words[i])
        if (out.length >= maxLines) break
        i += 1
      }
      // then as many of the next words as fit
      let more = mostThatFits((n) => width(`${line} ${words.slice(i, i + n).join(' ')}`) <= maxWidth, 0, words.length - i, 1)
      const alone = words.slice(i, i + more).findIndex((word) => word.length > 1 && width(word) > maxWidth)
      if (alone >= 0) more = alone
      if (more) line = `${line} ${words.slice(i, i + more).join(' ')}`
      i += more
      if (i < words.length) {
        out.push(line)
        line = ''
      }
    }
    if (line && out.length < maxLines) out.push(line)
  }
  while (out.length && out[out.length - 1] === '') out.pop()
  const all = String(text || '').replace(/\s+/g, ' ').trim()
  const shown = out.join(' ').replace(/\s+/g, ' ').trim()
  const cut = shown.length < all.length
  if (out.length && cut) out[out.length - 1] = `${out[out.length - 1].slice(0, letterEnds(out[out.length - 1]).at(-2) ?? 0)}…`
  return { lines: out, cut }
}
export const wrapWords = (...how) => wrapped(...how).lines

// The most lines of words one note is drawn with: as many as its longest text has letters (mcp/slate-view.mjs), so none of
// a note is ever left out for it.
export const MAX_NOTE_LINES = 600

// Signs that take no room and show nothing (a zero-width space keeps an empty paragraph on the canvas): a face without them
// would draw each as an empty box.
const NO_WIDTH = /[\u200B\u2060\uFEFF]/g

// The server's faces run a little wider than the canvas's, so words that fit there may not here: they are drawn smaller, all
// at one size, when one of these has room for all of them. Words that need more are cut at their own size.
const SMALLER = [0.95, 0.9, 0.85]

function textFor(node, failed, leftOut) {
  const text = String(node.text || '').replace(NO_WIDTH, '')
  if (!text) return ''
  const full = Number.isFinite(node.fontSize) ? node.fontSize : 16
  const pad = 8
  const family = node.fontFamily || 'Roboto'
  const weight = weightOf(node)
  const at = (size) => {
    const lineHeight = size * 1.25
    const width = (t) => measure(t, size, family, weight)
    return { size, lineHeight, width, ...wrapped(text, Math.max(1, node.w - pad * 2), Math.min(MAX_NOTE_LINES, Math.max(1, Math.floor((node.h - pad) / lineHeight))), width) }
  }
  let drawn = at(full)
  for (const k of drawn.cut ? SMALLER : []) {
    const smaller = at(full * k)
    if (smaller.cut) continue
    drawn = smaller
    break
  }
  if (drawn.cut || node.longer) leftOut()
  const { size, lineHeight, width, lines } = drawn
  if (!lines.length) return ''
  const block = lines.length * lineHeight
  const top = node.alignY === 'top' ? node.y + pad : node.alignY === 'bottom' ? node.y + node.h - pad - block : node.y + (node.h - block) / 2
  const fill = node.color || '#1f2328'
  const words = lines.map((line, i) => {
    const w = width(line)
    const x = node.alignX === 'left' ? node.x + pad : node.alignX === 'right' ? node.x + node.w - pad - w : node.x + (node.w - w) / 2
    // The baseline: a line's top plus about four fifths of the size.
    return ogCardText({ text: line, x: r(x), y: r(top + i * lineHeight + size * 0.8), size, family, weight, fill, failed })
  }).join('')
  return node.textOpacity === null || node.textOpacity === undefined || node.textOpacity === 1 ? words : `<g opacity="${node.textOpacity}">${words}</g>`
}

function edgePoint(box, toward) {
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const dx = toward.x - cx
  const dy = toward.y - cy
  if (!dx && !dy) return { x: cx, y: cy }
  const sx = dx ? box.w / 2 / Math.abs(dx) : Infinity
  const sy = dy ? box.h / 2 / Math.abs(dy) : Infinity
  const s = Math.min(sx, sy)
  return { x: cx + dx * s, y: cy + dy * s }
}

function arrow(at, from, color, width) {
  const angle = Math.atan2(at.y - from.y, at.x - from.x)
  const len = 8 + width * 2
  const spread = 0.45
  const p1 = { x: at.x - len * Math.cos(angle - spread), y: at.y - len * Math.sin(angle - spread) }
  const p2 = { x: at.x - len * Math.cos(angle + spread), y: at.y - len * Math.sin(angle + spread) }
  return `<polygon${attrs({ points: [at, p1, p2].map((p) => `${f(p.x)},${f(p.y)}`).join(' '), fill: color })}/>`
}

/** The canvas's arrowhead (slateboxjs utils/markers.js): `size` long, 0.8 of that wide, its tip on the note's edge. */
function canvasArrow(tip, color) {
  const cos = Math.cos(tip.angle)
  const sin = Math.sin(tip.angle)
  const base = { x: tip.x - tip.size * cos, y: tip.y - tip.size * sin }
  const half = tip.size * 0.4
  const points = [{ x: tip.x, y: tip.y }, { x: base.x - half * sin, y: base.y + half * cos }, { x: base.x + half * sin, y: base.y - half * cos }]
  return `<polygon${attrs({ points: points.map((p) => `${f(p.x)},${f(p.y)}`).join(' '), fill: color })}/>`
}

/**
 * A line on the path the canvas draws it on (line.path, from slateboxjs/lines: routed around the
 * boxes in its way, ends on the notes' outlines, the arrowheads' tips on their edges), with its label
 * where the canvas puts it, on the canvas's chip.
 */
function canvasLineFor(line, background, failed) {
  const color = line.color || '#333333'
  const width = line.width === null || line.width === undefined ? 3 : line.width
  const dash = line.dash === 'dashed' ? '8 6' : line.dash === 'dotted' ? '2 5' : null
  let out = `<path${attrs({ d: line.path.d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-dasharray': dash })}/>`
  if (line.path.end) out += canvasArrow(line.path.end, color)
  if (line.path.start) out += canvasArrow(line.path.start, color)
  if (line.label && line.path.labelAt) {
    // the canvas's size: the line's labelFontSize, else 13 (slateboxjs/lines labelSize)
    const size = line.path.labelSize ?? 13
    const w = measure(line.label, size, 'Roboto', 'normal')
    const { x, y } = line.path.labelAt
    out += `<rect${attrs({ x: f(x - w / 2 - 5), y: f(y - size / 2 - 4), width: f(w + 10), height: f(size + 8), rx: 3, fill: '#ffffff', 'fill-opacity': 0.85 })}/>`
    out += ogCardText({ text: line.label, x: r(x - w / 2), y: r(y + size * 0.36), size, family: 'Roboto', weight: 'normal', fill: '#333333', failed })
  }
  return `<g${attrs({ opacity: line.opacity ?? null, 'data-line': line.id })}>${out}</g>`
}

function lineFor(line, byId, background, failed) {
  const a = byId.get(line.from)
  const b = byId.get(line.to)
  if (!a || !b) return ''
  if (line.path?.d) return canvasLineFor(line, background, failed)
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }
  const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  const start = edgePoint(a, cb)
  const end = edgePoint(b, ca)
  const color = line.color || '#6b7280'
  const width = line.width === null || line.width === undefined ? 2 : line.width
  let d
  let c1 = start
  let c2 = end
  if (line.straight) d = `M${f(start.x)},${f(start.y)} L${f(end.x)},${f(end.y)}`
  else {
    const horizontal = Math.abs(cb.x - ca.x) >= Math.abs(cb.y - ca.y)
    c1 = horizontal ? { x: (start.x + end.x) / 2, y: start.y } : { x: start.x, y: (start.y + end.y) / 2 }
    c2 = horizontal ? { x: (start.x + end.x) / 2, y: end.y } : { x: end.x, y: (start.y + end.y) / 2 }
    d = `M${f(start.x)},${f(start.y)} C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(end.x)},${f(end.y)}`
  }
  const dash = line.dash === 'dashed' ? '8 6' : line.dash === 'dotted' ? '2 5' : null
  let out = `<path${attrs({ d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-dasharray': dash })}/>`
  if (line.arrowEnd) out += arrow(end, c2, color, width)
  if (line.arrowStart) out += arrow(start, c1, color, width)
  if (line.label) {
    const size = line.labelSize ?? 12
    const w = measure(line.label, size, 'Roboto', 'normal')
    // The label sits on the line: a patch of the canvas behind it keeps it readable.
    out += `<rect${attrs({ x: f((start.x + end.x) / 2 - w / 2 - 3), y: f((start.y + end.y) / 2 - 4 - size), width: f(w + 6), height: f(size + 4), rx: 2, fill: background })}/>`
    out += ogCardText({ text: line.label, x: r((start.x + end.x) / 2 - w / 2), y: r((start.y + end.y) / 2 - 4), size, family: 'Roboto', weight: 'normal', fill: '#374151', failed })
  }
  return `<g${attrs({ opacity: line.opacity ?? null })}>${out}</g>`
}

/**
 * Every line of a picture as plain geometry, for files that draw lines as their own shapes (the
 * editable PowerPoint file Save to Canva sends): the path the canvas draws (curved, elbow or
 * straight, from slateboxjs/lines), else the simple path lineFor draws; its arrowheads' tips
 * ({ x, y, angle, size }); its label where it sits, with its measured width; its color, width, dash
 * and opacity, with the same defaults as the SVG. Lines whose notes are not in the picture are left out.
 * → [{ id, from, to, d, color, width, dash, opacity, start, end, label, labelAt, labelSize, labelWidth, routed }]
 */
export function lineGeometry(picture) {
  const byId = new Map((picture?.nodes || []).map((node) => [node.id, node]))
  const out = []
  for (const line of picture?.lines || []) {
    const a = byId.get(line.from)
    const b = byId.get(line.to)
    if (!a || !b) continue
    const routed = Boolean(line.path?.d)
    const width = line.width === null || line.width === undefined ? (routed ? 3 : 2) : line.width
    const color = line.color || (routed ? '#333333' : '#6b7280')
    let d
    let start = null
    let end = null
    let labelAt = null
    if (routed) {
      d = line.path.d
      start = line.path.start || null
      end = line.path.end || null
      labelAt = line.path.labelAt || null
    } else {
      const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }
      const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
      const p0 = edgePoint(a, cb)
      const p1 = edgePoint(b, ca)
      let c1 = p0
      let c2 = p1
      if (line.straight) d = `M${f(p0.x)},${f(p0.y)} L${f(p1.x)},${f(p1.y)}`
      else {
        const horizontal = Math.abs(cb.x - ca.x) >= Math.abs(cb.y - ca.y)
        c1 = horizontal ? { x: (p0.x + p1.x) / 2, y: p0.y } : { x: p0.x, y: (p0.y + p1.y) / 2 }
        c2 = horizontal ? { x: (p0.x + p1.x) / 2, y: p1.y } : { x: p1.x, y: (p0.y + p1.y) / 2 }
        d = `M${f(p0.x)},${f(p0.y)} C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(p1.x)},${f(p1.y)}`
      }
      const size = 8 + width * 2
      const tip = (at, from) => ({ x: r(at.x), y: r(at.y), size, angle: Math.atan2(at.y - from.y, at.x - from.x) })
      if (line.arrowEnd) end = tip(p1, c2.x === p1.x && c2.y === p1.y ? p0 : c2)
      if (line.arrowStart) start = tip(p0, c1.x === p0.x && c1.y === p0.y ? p1 : c1)
      labelAt = { x: r((p0.x + p1.x) / 2), y: r((p0.y + p1.y) / 2) }
    }
    const labelSize = routed ? (line.path.labelSize ?? 13) : (line.labelSize ?? 12)
    out.push({
      id: line.id,
      from: line.from,
      to: line.to,
      d,
      color,
      width,
      dash: line.dash || null,
      opacity: line.opacity ?? null,
      start,
      end,
      label: line.label || null,
      labelAt: line.label ? labelAt : null,
      labelSize,
      labelWidth: line.label ? r(measure(line.label, labelSize, 'Roboto', 'normal')) : 0,
      routed,
    })
  }
  return out
}

// A picture's notes as drawn, kept while the picture is (up to KEPT_LETTERS of them): every page of a file and every step
// of a presentation shows many of the same ones.
const KEPT_LETTERS = 16e6
const drawnPictures = new WeakMap() // picture → { left, notes: Map(note → its SVG), wordless: Map(id → why), cut and drawings: Set(id) }
const drawnOf = (picture) => {
  if (!drawnPictures.has(picture)) drawnPictures.set(picture, { left: KEPT_LETTERS, notes: new Map(), wordless: new Map(), cut: new Set(), drawings: new Set() })
  return drawnPictures.get(picture)
}

/** The notes and lines of a picture drawn so far whose words, or some of them, the font code could not draw: Map(id → its error's message). */
export const wordlessIn = (picture) => drawnPictures.get(picture)?.wordless ?? new Map()

/** The ids of a picture's notes drawn so far whose box has no room for all their words (not of words nobody can see). */
export const cutIn = (picture) => drawnPictures.get(picture)?.cut ?? new Set()

/** The ids of a picture's notes drawn so far that hold a drawing, or have an outline of their own, of which only the box is drawn. */
export const drawingsLeftOutOf = (picture) => drawnPictures.get(picture)?.drawings ?? new Set()

function noteSvg(node, picture) {
  const kept = drawnOf(picture)
  if (kept.notes.has(node)) return kept.notes.get(node)
  const cx = node.x + node.w / 2
  const cy = node.y + node.h / 2
  const svg = `<g${attrs({ transform: node.rotate ? `rotate(${f(node.rotate)} ${f(cx)} ${f(cy)})` : null, 'data-note': node.id })}>${shapeFor(node)}${textFor(node, (error) => kept.wordless.set(node.id, String(error?.message)), () => node.textOpacity !== 0 && kept.cut.add(node.id))}</g>`
  if (node.drawing || (node.shape === 'custom' && node.opacity !== 0)) kept.drawings.add(node.id)
  if (svg.length <= kept.left) {
    kept.notes.set(node, svg)
    kept.left -= svg.length
  }
  return svg
}

/**
 * The picture as an SVG document, in short steps: one note or line at a time, so a server answers others between them
 * (slate-export.mjs). Each step says how long the drawing is so far. slateSvg draws it at once.
 * @param picture slateViewModel(drawnSlate(slate))
 * @param {{frame?: {x,y,width,height}, width?: number, height?: number, hide?: Iterable<string>}} [opts]
 *   frame: the part of the slate drawn (default: every note, with a margin); width/height: the
 *   document's size in px (default the frame's); hide: notes left out (a presentation step's).
 */
export function* slateSvgSteps(picture, { frame = null, width = null, height = null, hide = null, roll = 0 } = {}) {
  const hidden = new Set(hide || [])
  const box = validBox(frame) ? frame : pictureBounds(picture, hidden) || { x: 0, y: 0, width: 400, height: 300 }
  // roll (degrees): the slate is turned about the frame's centre under a level frame, as the
  // presenter's camera turns it (presentationCamera.mjs); what is drawn is what crosses the turned frame.
  const turn = Number.isFinite(roll) && roll % 360 ? roll : 0
  const reach = turn ? rotatedBounds(box, turn) : box
  const w = Number.isFinite(width) && width > 0 ? width : box.width
  const h = Number.isFinite(height) && height > 0 ? height : box.height
  const nodes = (picture?.nodes || []).filter((node) => !hidden.has(node.id))
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const background = picture?.background || '#ffffff'
  // Only what crosses the frame is drawn (a tile of a large slate holds a few of its notes): a note
  // by its turned bounds, a line by the box around its two notes, with room for borders and labels.
  const onPage = (b, slack) => !validBox(frame) || boxesMeet(b, reach, slack)
  const crossing = (picture?.lines || []).filter((line) => {
    const a = byId.get(line.from)
    const b = byId.get(line.to)
    if (!a || !b) return false
    const x = Math.min(a.x, b.x)
    const y = Math.min(a.y, b.y)
    return onPage({ x, y, width: Math.max(a.x + a.w, b.x + b.w) - x, height: Math.max(a.y + a.h, b.y + b.h) - y }, LINE_SLACK)
  })
  let lines = ''
  for (const line of crossing) {
    lines += lineFor(line, byId, background, (error) => drawnOf(picture).wordless.set(line.id, String(error?.message)))
    yield lines.length
  }
  // As the canvas paints them (slateboxjs core/lineLayer.ts): the frames at the back (a boundary, a
  // lane: picture.nodes[].under), then the lines, then every other note, so a line runs under the boxes
  // and stays visible over the frame it crosses.
  const shown = nodes.filter((node) => onPage(turnedBounds(node), NOTE_SLACK))
  let under = ''
  let notes = ''
  for (const node of shown) {
    if (node.under) under += noteSvg(node, picture)
    else notes += noteSvg(node, picture)
    yield lines.length + under.length + notes.length
  }
  return `<svg xmlns="http://www.w3.org/2000/svg"${attrs({ viewBox: `${f(box.x)} ${f(box.y)} ${f(box.width)} ${f(box.height)}`, width: f(w), height: f(h), preserveAspectRatio: 'xMidYMid meet' })}>` +
    `<title>${esc(picture?.name || 'Slate')}</title>` +
    `<rect${attrs({ x: f(box.x), y: f(box.y), width: f(box.width), height: f(box.height), fill: background })}/>` +
    (turn
      ? `<g${attrs({ transform: `rotate(${f(turn)} ${f(box.x + box.width / 2)} ${f(box.y + box.height / 2)})` })}><g>${under}</g><g>${lines}</g><g>${notes}</g></g></svg>`
      : `<g>${under}</g><g>${lines}</g><g>${notes}</g></svg>`)
}

export const slateSvg = (picture, options) => finish(slateSvgSteps(picture, options))
