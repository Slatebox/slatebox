// "Day and Time are on top of each other": the design check (slateboxjs checkPage) compares the room lines take, and in a tight
// setting only the empty room above and below the letters meets. Such a finding is left out here, and only where the letters
// are known to stand clear: every line where the canvas draws it, at the size it draws it, and as high and as deep as its
// letters are in their own font. Whatever is not known is left as the check has it.
//
//   trulyFound(issues, by, { design, content, measure, reach })  → the issues that are true
//     by: Map of a note's id → its options; design, content: slateboxjs/design and slateboxjs/design/content;
//     reach(line, options, size) → { up, down } from the middle of the line to where its letters end, or null: not known
import { boxOf, wordsOf } from './pages.mjs'

const NO_COLOR = ['', 'transparent', 'none']
// Letters this near (a share of the larger size) touch to the eye, and one browser's middle of a line is not quite another's.
const NEAR = 0.03

/** Whether a note is its letters and nothing else, straight, and set by the design part. */
const plain = (o, { laysWords }) => Boolean(o && wordsOf(o) && laysWords(o)) && !(o.rotate?.rotationAngle || o.rotationAngle)
  && NO_COLOR.includes(String(o.backgroundColor ?? '').toLowerCase()) && !o.fillGradient && !o.image && !o.backgroundImage && !o.svgString && !o.filters?.text
  // (an outline of its own that does not say where its words go is measured by the canvas alone)
  && !((o.shape === 'custom' || /^\s*m/i.test(String(o.vectorPath ?? ''))) && !o.textBox)

/** From where to where a note's letters stand, as slateboxjs/design/content drawWords sets them, or null. */
export function lettersOf(o, by, { design, content, measure, reach }) {
  if (!plain(o, content)) return null
  const page = by.get(o.pageId)?.page, area = content.wordArea(o)
  const lines = content.linesOf(o, design.freshTextSet(o) ?? content.layWords(o, measure, page ? content.smallestWords(page) : 0, area))
  const high = lines.reduce((sum, line) => sum + line.height, 0), ink = { top: Infinity, bottom: -Infinity, size: 0 }
  let y = boxOf(o).y + (Number(o.textOffset?.y) || 0) + area.y + (o.textYAlign === 'top' ? 5 : o.textYAlign === 'bottom' ? area.h - 5 - high : (area.h - high) / 2)
  for (const { text, size, height, weight } of lines) {
    const middle = y + height / 2
    y += height
    if (!text.trim()) continue
    const its = reach(text, weight ? { ...o, fontWeight: weight } : o, size)
    if (!its || !Number.isFinite(its.up) || !Number.isFinite(its.down)) return null
    ink.top = Math.min(ink.top, middle - its.up)
    ink.bottom = Math.max(ink.bottom, middle + its.down)
    ink.size = Math.max(ink.size, size)
  }
  return ink.size ? ink : null
}

export const trulyFound = (issues, by, how) => issues.filter(({ code, noteIds = [] }) => {
  if (code !== 'overlap' || noteIds.length !== 2) return true
  const [a, b] = noteIds.map((id) => lettersOf(by.get(id), by, how))
  if (!a || !b) return true
  return Math.max(a.top - b.bottom, b.top - a.bottom) < NEAR * Math.max(a.size, b.size)
})
