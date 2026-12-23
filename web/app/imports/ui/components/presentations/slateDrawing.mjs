// The slate's drawing as the presenter puts it into its page. A published deck's drawing was sent by its author's
// browser, and anyone with the link plays it, so it is written again from an allowlist here, where it is shown
// (export-svg-sanitize.mjs): only drawing is left, whoever sent it and whenever it was stored.
//
// The reader reads XML. A drawing stored as a page's own markup (an old deck: a bare &nbsp;, an attribute with no
// value) is repaired first (svg-repair.mjs), as text: no browser reads it before the reader has.
//
// One that comes to more than a browser draws at once (drawing-parts.mjs, as a slate counts it) is left out, and the
// page says so; the rest of the deck plays. Each drawing is read once: the answer is kept by its text.
import { drawsTooMuchOf } from '../../../api/common/drawing-parts.mjs'
import { finish } from '../../../api/common/steps.mjs'
import { readDrawing } from '../../../api/common/svg-repair.mjs'

const NONE = { svg: '', left: false }
const known = new Map()
const MOST_KNOWN = 12

function read(svg) {
  const start = typeof svg === 'string' ? svg.search(/<svg[\s>]/i) : -1
  if (start === -1) return NONE
  try {
    const written = finish(readDrawing(svg.slice(start), { pictures: 'linked' })).svg
    if (finish(drawsTooMuchOf(written))) return { svg: '', left: true }
    return { svg: written.replace(/^<\?xml[^>]*\?>\s*/, ''), left: false }
  } catch (error) {
    console.error('The slate’s drawing could not be read:', error)
    return NONE
  }
}

/** The drawing's markup, safe to insert ('' when there is none or it cannot be read), and whether it was left out. */
export function slateDrawingOf(svg) {
  if (typeof svg !== 'string') return NONE
  let answer = known.get(svg)
  if (!answer) {
    answer = read(svg)
    if (known.size >= MOST_KNOWN) known.delete(known.keys().next().value)
    known.set(svg, answer)
  }
  return answer
}

/** The drawing's markup, safe to insert; '' when there is none, it cannot be read or it is left out. */
export const slateDrawing = (svg) => slateDrawingOf(svg).svg

/** What the stage says in the place of a drawing that is left out. */
export const DRAWING_LEFT_OUT = 'This drawing is too large to show, so it is left out. The rest of the presentation plays.'
