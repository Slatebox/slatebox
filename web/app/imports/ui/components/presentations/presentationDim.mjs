// What stays lit on a presentation step besides the step's own notes, so dimming never takes the
// contrast a lit note is read with:
// - its ground: a note whose box holds a lit note (a dark backdrop, a panel, a frame). Dimming it
//   would fade it toward the slate's background, and the lit words on it (white words on a dark
//   backdrop) would go with it. Kept lit, the other notes on it fade toward it instead.
// - its row's labels: a label (a note with no fill, only words) beside a lit note in the same row,
//   as a comparison's row heading beside its cells.
// Both the live stage (livePresenter.mjs) and the SVG player (BasePresent.jsx) use it.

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
 * no fill. → Set of ids.
 */
export function litWithGround(lit, boxes, { labels = null } = {}) {
  const out = new Set([...(lit || [])].map(String))
  if (!boxes?.size || !out.size) return out
  // A room drawing lit anywhere is lit whole (rooms/layout.mjs roomDrawingKey): the bars a reveal draws into a poll
  // that is on screen come in lit, though the deck, made before the reveal, never named them.
  const drawings = new Set([...out].map(roomDrawingKey).filter(Boolean))
  if (drawings.size) boxes.forEach((_, id) => { if (drawings.has(roomDrawingKey(id))) out.add(String(id)) })
  if (labels?.size) {
    const cells = [...out].map((id) => boxes.get(id)).filter(valid)
    labels.forEach((raw) => {
      const id = String(raw)
      const box = boxes.get(id)
      if (!out.has(id) && valid(box) && cells.some((cell) => sameRow(box, cell))) out.add(id)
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
  return Number(options.opacity) === 0 || fill === 'transparent' || fill === 'none'
}

/** Boxes and labels of slate notes ({ options } each, as saved or as the engine holds them). */
export function slateNoteBoxes(nodes) {
  const boxes = new Map()
  const labels = new Set()
  ;(nodes || []).forEach((node) => {
    const o = node?.options || {}
    if (o.id == null) return
    const id = String(o.id)
    boxes.set(id, { x: Number(o.xPos ?? o.x), y: Number(o.yPos ?? o.y), width: Number(o.width), height: Number(o.height) })
    if (isLabelNote(o)) labels.add(id)
  })
  return { boxes, labels }
}
