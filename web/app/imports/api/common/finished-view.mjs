// Where the canvas looks when the agent has finished drawing: the whole drawing while its words can be read, else its
// beginning at a size that can, with the rest a pan (or "Fit to screen") away. 2026-12-24, TEST: a timeline of 26 notes
// was shown whole at 4%, every word under a pixel high. Pure (scripts/finished-view.test.mjs).
const MARGIN = 50 // the engine's own fit leaves this much
/** Letters shown smaller than this (screen pixels) can't be read; the beginning is shown with them this big. */
export const READABLE_LETTER = 11
export const START_LETTER = 14

const middle = (sizes) => sizes.sort((a, b) => a - b)[Math.floor(sizes.length / 2)]
const within = (at, size, from, extent) => (size >= extent ? from + extent / 2 - size / 2 : Math.min(Math.max(at, from), from + extent - size))

/**
 * notes: [{ id, x, y, width, height, fontSize, text }] in slate units; canvas: { width, height } in screen pixels;
 * children: ids of the notes a line leads to. → the view box to show, or null: the whole drawing fits, readable.
 */
export function finishedView({ notes, canvas, children = [] }) {
  const all = (notes || []).filter((n) => [n.x, n.y, n.width, n.height].every(Number.isFinite) && n.width > 0 && n.height > 0)
  const sizes = all.filter((n) => String(n.text ?? '').trim() && n.fontSize > 0).map((n) => n.fontSize)
  if (!sizes.length || !(canvas?.width > 0) || !(canvas?.height > 0)) return null
  const x = Math.min(...all.map((n) => n.x)) - MARGIN
  const y = Math.min(...all.map((n) => n.y)) - MARGIN
  const width = Math.max(...all.map((n) => n.x + n.width)) + MARGIN - x
  const height = Math.max(...all.map((n) => n.y + n.height)) + MARGIN - y
  const whole = Math.min(1, canvas.width / width, canvas.height / height)
  const letters = middle(sizes)
  if (letters * whole >= READABLE_LETTER) return null
  // It begins at the note every line starts from, else at its top left.
  const led = new Set(children)
  const roots = led.size ? all.filter((n) => !led.has(n.id)) : []
  const start = roots.length === 1 ? roots[0] : all.reduce((first, n) => (n.x + n.y < first.x + first.y ? n : first))
  const zoom = Math.max(whole, Math.min(1, START_LETTER / letters, canvas.width / (start.width + MARGIN), canvas.height / (start.height + MARGIN)))
  const w = canvas.width / zoom
  const h = canvas.height / zoom
  return { x: within(start.x + start.width / 2 - w / 2, w, x, width), y: within(start.y + start.height / 2 - h / 2, h, y, height), width: w, height: h }
}
