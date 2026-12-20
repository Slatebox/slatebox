// The slate's drawing as the presenter puts it into its page. A published deck's drawing was sent by its author's
// browser, and anyone with the link plays it, so it is written again from an allowlist here, where it is shown
// (export-svg-sanitize.mjs): only drawing is left, whoever sent it and whenever it was stored.
//
// The reader reads XML. A drawing stored as a page's own markup (an old deck: a bare &nbsp;, an attribute with no
// value) is read by the browser's HTML reader first, in a document of its own where nothing runs or loads.
import { sanitizeExportSvg } from '../../../api/common/export-svg-sanitize.mjs'

const written = (svg) => sanitizeExportSvg(svg, { pictures: 'linked' }).svg.replace(/^<\?xml[^>]*\?>\s*/, '')

/** The drawing's markup, safe to insert; '' when there is none or it cannot be read. */
export function slateDrawing(svg, { Parser = globalThis.DOMParser, Serializer = globalThis.XMLSerializer } = {}) {
  if (typeof svg !== 'string' || !svg.trim()) return ''
  try {
    return written(svg)
  } catch {
    try {
      const drawn = new Parser().parseFromString(svg, 'text/html').querySelector('svg')
      return drawn ? written(new Serializer().serializeToString(drawn)) : ''
    } catch (error) {
      console.error('The slate’s drawing could not be read:', error)
      return ''
    }
  }
}
