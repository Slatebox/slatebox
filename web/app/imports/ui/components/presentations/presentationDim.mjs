// What stays lit on a presentation step besides the step's own notes, so dimming never takes the
// contrast a lit note is read with:
// - its ground: a note whose box holds a lit note (a dark backdrop, a panel, a frame). Dimming it
//   would fade it toward the slate's background, and the lit words on it (white words on a dark
//   backdrop) would go with it. Kept lit, the other notes on it fade toward it instead.
// - its row's labels: a label (a note with no fill, only words) beside a lit note in the same row,
//   as a comparison's row heading beside its cells.
// Both the live stage (livePresenter.mjs) and the SVG player (BasePresent.jsx) use it.

import { withoutTags } from '../../../api/common/mermaid/text-scan.mjs'
import { notePos, olderFill } from 'slateboxjs/operations'
import { roomDrawingKey } from '../../../api/common/rooms/layout.mjs'

const EDGE = 1

const valid = (box) => box && [box.x, box.y, box.width, box.height].every(Number.isFinite) && box.width > 0 && box.height > 0
const area = (box) => box.width * box.height
const holds = (outer, inner) => outer.x <= inner.x + EDGE && outer.y <= inner.y + EDGE
  && outer.x + outer.width >= inner.x + inner.width - EDGE && outer.y + outer.height >= inner.y + inner.height - EDGE
  && area(outer) > area(inner)
const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))

/** Whether `label` sits in `cell`'s row, beside it. */
function sameRow(label, cell) {
  const shared = overlap(label.y, label.y + label.height, cell.y, cell.y + cell.height)
  if (shared < 0.8 * Math.min(label.height, cell.height)) return false
  const gap = Math.max(0, label.x - (cell.x + cell.width), cell.x - (label.x + label.width))
  return gap <= 0.25 * Math.max(label.width, cell.width)
}

/**
 * The notes a step lights: `lit` (its own notes) with the labels in their rows and every note they
 * are drawn on. `boxes`: Map id → { x, y, width, height } in one space. `labels`: ids of notes with
 * no fill. `off`: ids the screen does not show whole (a phone), never lit as a row's label. → Set of ids.
 */
export function litWithGround(lit, boxes, { labels = null, off = null } = {}) {
  const out = new Set([...(lit || [])].map(String))
  if (!boxes?.size || !out.size) return out
  // A room drawing lit anywhere is lit whole (rooms/layout.mjs roomDrawingKey): the bars a reveal draws into a poll
  // that is on screen come in lit, though the deck, made before the reveal, never named them.
  const drawings = new Set([...out].map(roomDrawingKey).filter(Boolean))
  if (drawings.size) boxes.forEach((_, id) => { if (drawings.has(roomDrawingKey(id))) out.add(String(id)) })
  if (labels?.size) {
    // A worn style's own note (a heading, a caption: sb-stage-*) lights no row: a compare step's heading in a row of
    // the slate lit the slate's note at the row's end ("41 minutes, never again" on checkout-postmortem's compare).
    const cells = [...out].filter((id) => !id.startsWith('sb-stage-')).map((id) => boxes.get(id)).filter(valid)
    // A label on a ground of its own that isn't lit belongs to that ground (the sum under the next lane's heading), not to a
    // row that runs past it. (A ground with nothing but labels on it is a column of row names: those are the rows' own.)
    const filled = [...boxes].filter(([id, box]) => !labels.has(id) && valid(box))
    const grounds = filled.filter(([id, box]) => filled.some(([other, inner]) => other !== id && holds(box, inner)))
    const elsewhere = (box, cell) => grounds.some(([id, ground]) => !out.has(id) && holds(ground, box) && !holds(ground, cell))
    labels.forEach((raw) => {
      const id = String(raw)
      const box = boxes.get(id)
      // a label the screen cuts (`off`: a phone's litOnScreen) is a neighbor, not part of a lit row
      if (!out.has(id) && !off?.has(id) && valid(box) && cells.some((cell) => sameRow(box, cell) && !elsewhere(box, cell))) out.add(id)
    })
  }
  const shown = [...out].map((id) => boxes.get(id)).filter(valid)
  boxes.forEach((box, id) => {
    if (!out.has(id) && valid(box) && shown.some((inner) => holds(box, inner))) out.add(id)
  })
  return out
}

/** Boxes of a presentation layout (presentationData: a tree of { nodeId, metrics: { bbox } }). */
export function layoutBoxes(presentationData) {
  const out = new Map()
  const visit = (nodes) => (nodes || []).forEach((node) => {
    if (node?.nodeId != null && node.metrics?.bbox) out.set(String(node.nodeId), { ...node.metrics.bbox })
    visit(node?.childrenNodes)
  })
  visit(presentationData?.nodes)
  return out
}

/** Whether a note's options draw no fill (a label: only its words show). */
export function isLabelNote(options) {
  if (!options) return false
  const fill = String(options.backgroundColor ?? '').trim().toLowerCase()
  if (Number(options.opacity) === 0) return true
  // A note with an outline is a cell, not a label, even with no fill (Blueprint's line-art notes: every one has no
  // fill, so every one counted as a label and lit its row's neighbors, as "Why it broke" on the Replay step).
  if (Number(options.borderWidth) > 0) return false
  return fill === 'transparent' || fill === 'none'
}

// ─── readable dimming ────────────────────────────────────────────────────────

/** The contrast a dimmed note's words keep, at least (WCAG's large-text and graphics minimum). */
export const DIM_CONTRAST = 3

const rgbOf = (color) => {
  const value = String(color || '').trim().split('-')[0].replace('#', '')
  const hex = /^[0-9a-f]{3}$/i.test(value) ? value.split('').map((c) => c + c).join('') : value
  if (!/^[0-9a-f]{6}$/i.test(hex)) return null
  const n = parseInt(hex, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const luminance = (rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** The contrast ratio between two colors (each '#rrggbb' or [r, g, b]). */
export function contrastRatio(a, b) {
  const x = Array.isArray(a) ? a : rgbOf(a)
  const y = Array.isArray(b) ? b : rgbOf(b)
  if (!x || !y) return null
  const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m)
  return (hi + 0.05) / (lo + 0.05)
}
const mix = (fg, bg, alpha) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha))

/**
 * The least opacity a note can be dimmed to and still have its words read: its words against what is behind them
 * (its own fill where it has one, else the slate's background), both faded toward the background as the note fades,
 * at DIM_CONTRAST, or at what the note has lit when that is less (then a little under it). → 0 for a note without
 * words or colors this can read (its style's dim stands).
 */
export function readableFloor(options, background) {
  const o = options || {}
  if (!String(o.text ?? '').trim()) return 0
  const ink = rgbOf(o.fontColor ?? o.foregroundColor)
  const ground = rgbOf(background)
  if (!ink || !ground) return 0
  const fillRaw = String(o.backgroundColor ?? '').trim().toLowerCase()
  const fill = fillRaw && fillRaw !== 'transparent' && fillRaw !== 'none' && Number(o.opacity) !== 0 ? rgbOf(olderFill(fillRaw).stops[0]?.color) : null
  const behind = fill || ground
  const lit = contrastRatio(ink, behind)
  if (!lit) return 0
  const target = Math.min(DIM_CONTRAST, 1 + (lit - 1) * 0.6)
  for (let alpha = 0.05; alpha <= 1; alpha += 0.01) {
    if (contrastRatio(mix(ink, ground, alpha), mix(behind, ground, alpha)) >= target) return Math.round(alpha * 100) / 100
  }
  return 1
}

/** Boxes and labels of slate notes ({ options } each, as saved or as the engine holds them). */
// Each note's words and type size, by id, for the boxes slateNoteBoxes made (noteWords): what a phone's reading fit
// (presentationCamera.mjs stepForScreen) reads a step's title and its smallest words from. Kept off the boxes
// themselves, so a box stays { x, y, width, height }.
const WORDS = new WeakMap()

/** Whether a note says something: words that can be read, or lost under something. */
export const withWords = (options) => Boolean(withoutTags(String(options?.text ?? '')).trim()) && Number(options?.opacity ?? 1) > 0
/**
 * Where a note's words are in its box, as near as can be told without drawing them (a lane's name stands at the top of
 * it): never outside it, and rather too large than too small.
 */
export function wordsIn(options, box) {
  const font = Number(options?.fontSize) || 16, pad = Math.min(font, box.width / 8, box.height / 8)
  const lines = withoutTags(String(options?.text ?? '').replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n')).split('\n').map((line) => line.trim()).filter(Boolean)
  const across = Math.max(1, box.width - 2 * pad), rows = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * font * 0.6) / across)), 0)
  const width = Math.min(box.width, Math.max(0, ...lines.map((line) => line.length * font * 0.6)) + 2 * pad), height = Math.min(box.height, rows * font * 1.35 + 2 * pad)
  const place = (align, room, size) => (/^(top|left|start)$/.test(align ?? '') ? 0 : /^(bottom|right|end)$/.test(align ?? '') ? room - size : (room - size) / 2)
  return { x: box.x + place(options?.textXAlign, box.width, width), y: box.y + place(options?.textYAlign, box.height, height), width, height }
}

/** The words and type size of each note slateNoteBoxes measured into `boxes` (id -> { text, font }), or null. */
export const noteWords = (boxes) => (boxes && WORDS.get(boxes)) || null

// The notes with holes in them (solidKind 'cut', docs/3d.md), by the same boxes: a drawn part. A phone shows one whole.
const PARTS = new WeakMap()

/** The ids of the notes that have a hole in them: of the notes a hole's middle lies on, the smallest. */
export function holedNotes(boxes) {
  const holes = (boxes && PARTS.get(boxes)) || new Set()
  const found = new Set()
  holes.forEach((hole) => {
    const at = boxes.get(hole)
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
    let under = null
    boxes.forEach((b, id) => {
      if (holes.has(id) || !(x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height)) return
      if (b.width * b.height > at.width * at.height && !(under && under.size <= b.width * b.height)) under = { id, size: b.width * b.height }
    })
    if (under) found.add(under.id)
  })
  return found
}

// The notes that are a picture and nothing else (no words on them), by the same boxes.
const PICTURES = new WeakMap()

/** The ids of the notes slateNoteBoxes measured into `boxes` that show a picture and have no words. */
export const pictureNotes = (boxes) => (boxes && PICTURES.get(boxes)) || new Set()

export function slateNoteBoxes(nodes, { background = null } = {}) {
  const boxes = new Map()
  const holes = new Set()
  PARTS.set(boxes, holes)
  const pictures = new Set()
  PICTURES.set(boxes, pictures)
  const words = new Map()
  WORDS.set(boxes, words)
  const labels = new Set()
  // Each note's readable floor (readableFloor) on the slate's background, when it is given: dimming never goes under it.
  const floors = new Map()
  ;(nodes || []).forEach((node) => {
    const o = node?.options || {}
    if (o.id == null) return
    const id = String(o.id)
    boxes.set(id, { ...notePos(o), width: Number(o.width), height: Number(o.height) })
    const text = withoutTags(String(o.text ?? '')).replace(/\s+/g, ' ').trim()
    if (text && Number(o.fontSize) > 0) words.set(id, { text, font: Number(o.fontSize) })
    if (o.solidKind === 'cut') holes.add(id)
    if (o.image && !text) pictures.add(id)
    if (isLabelNote(o)) labels.add(id)
    if (background) {
      const floor = readableFloor(o, background)
      if (floor > 0) floors.set(id, floor)
    }
  })
  return { boxes, labels, floors }
}
