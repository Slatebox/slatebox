// The Pen bar's choices (InkTools.jsx): its tools, colors and sizes, and what Tidy ink tells the person.
// Pure, so a test reads them without React. The drawing itself is the engine's (slateboxjs startInkTool).

export const INK_TOOL_NAMES = Object.freeze(['pen', 'highlighter', 'eraser'])

const LABELS = { pen: 'Pen', highlighter: 'Highlighter', eraser: 'Eraser' }
export const inkToolLabel = (tool) => LABELS[tool] ?? 'Pen'

// Ink colors that read on a light and a dark canvas; the highlighter's yellow first for it.
export const INK_COLORS = Object.freeze([
  { name: 'Black', value: '#1f2937' },
  { name: 'Blue', value: '#2563eb' },
  { name: 'Red', value: '#dc2626' },
  { name: 'Green', value: '#16a34a' },
  { name: 'Yellow', value: '#facc15' },
  { name: 'Purple', value: '#9333ea' },
])

export const INK_SIZES = Object.freeze({
  pen: Object.freeze([{ name: 'Fine', value: 2 }, { name: 'Medium', value: 4 }, { name: 'Bold', value: 8 }]),
  highlighter: Object.freeze([{ name: 'Fine', value: 12 }, { name: 'Medium', value: 18 }, { name: 'Bold', value: 28 }]),
})

/** The settings a tool starts with: the pen in black, the highlighter in yellow, each at its medium size. */
export function inkDefaults(tool) {
  if (tool === 'highlighter') return { tool, color: '#facc15', size: 18 }
  if (tool === 'eraser') return { tool }
  return { tool: 'pen', color: '#1f2937', size: 4 }
}

/** What Tidy ink says once it has run on this many strokes. */
export function tidyInkMessage(count) {
  if (!count) return 'Nothing to tidy: no stroke looks like a box, oval, triangle, diamond or straight line.'
  return count === 1 ? 'Tidied 1 stroke into a shape.' : `Tidied ${count} strokes into shapes.`
}
