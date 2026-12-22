// The slate's drawing as the presenter puts it into its page. A published deck's drawing was sent by its author's
// browser, and anyone with the link plays it, so it is written again from an allowlist here, where it is shown
// (export-svg-sanitize.mjs): only drawing is left, whoever sent it and whenever it was stored.
//
// The reader reads XML. A drawing stored as a page's own markup (an old deck: a bare &nbsp;, an attribute with no
// value) is repaired first (svg-repair.mjs), as text: no browser reads it before the reader has.
import { finish } from '../../../api/common/steps.mjs'
import { readDrawing } from '../../../api/common/svg-repair.mjs'

/** The drawing's markup, safe to insert; '' when there is none or it cannot be read. */
export function slateDrawing(svg) {
  const start = typeof svg === 'string' ? svg.search(/<svg[\s>]/i) : -1
  if (start === -1) return ''
  try {
    return finish(readDrawing(svg.slice(start), { pictures: 'linked' })).svg.replace(/^<\?xml[^>]*\?>\s*/, '')
  } catch (error) {
    console.error('The slate’s drawing could not be read:', error)
    return ''
  }
}
