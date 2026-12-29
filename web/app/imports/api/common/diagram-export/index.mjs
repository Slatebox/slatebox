// A slate as a diagram file another tool opens, the formats Slatebox also imports: draw.io
// (.drawio), Excalidraw (.excalidraw) and Mermaid (.mmd). Plain text work with no renderer, shared by
// the server (export_slate for the API, MCP, CLI and exec; Diagrams as code's files in a repository)
// and the slate's Export panel in the browser. Each writes the same file for the same slate, so a
// file kept in a repository changes only when the diagram does. Pure: no Meteor, no DOM.
import { slateToDrawio } from './drawio.mjs'
import { slateToExcalidraw } from './excalidraw.mjs'
import { slateToMermaid } from '../mermaid/export.mjs'

export { slateToDrawio } from './drawio.mjs'
export { slateToExcalidraw } from './excalidraw.mjs'

export const DIAGRAM_FORMATS = Object.freeze(['drawio', 'excalidraw', 'mermaid'])
export const DIAGRAM_MIME = Object.freeze({ drawio: 'application/vnd.jgraph.mxfile', excalidraw: 'application/vnd.excalidraw+json', mermaid: 'text/vnd.mermaid' })
export const DIAGRAM_EXTENSION = Object.freeze({ drawio: 'drawio', excalidraw: 'excalidraw', mermaid: 'mmd' })
export const DIAGRAM_LABEL = Object.freeze({ drawio: 'draw.io', excalidraw: 'Excalidraw', mermaid: 'Mermaid' })

const NO_WORDS = (tool) => `${tool} files hold notes and lines, and this slate has only drawings or pictures. Save it as an SVG or a PNG.`

export class DiagramExportError extends Error {
  constructor(code, message, status = 422) {
    super(message)
    this.name = 'DiagramExportError'
    this.code = code
    this.status = status
  }
}

/**
 * The slate as a file of one format: { format, content, mimeType, extension, notes, lines, warnings }.
 * A slate with no notes is refused (diagram_empty): an empty file is never written.
 */
export function slateToDiagram(slate, format) {
  if (!DIAGRAM_FORMATS.includes(format)) throw new DiagramExportError('bad_format', `Diagram files are ${DIAGRAM_FORMATS.join(', ')}.`, 400)
  let out
  if (format === 'mermaid') {
    const written = slateToMermaid(slate, { format: 'auto' })
    out = { content: `${written.mermaid}\n`, notes: written.notes ?? 0, lines: written.lines ?? 0, warnings: written.warnings || [] }
  } else out = format === 'drawio' ? slateToDrawio(slate) : slateToExcalidraw(slate)
  const { pictures = 0, ...file } = out
  if (!file.notes) throw Object.assign(new DiagramExportError('diagram_empty', pictures ? NO_WORDS(DIAGRAM_LABEL[format]) : 'This slate has no notes to write as a diagram.'), { pictures })
  return { format, mimeType: DIAGRAM_MIME[format], extension: DIAGRAM_EXTENSION[format], ...file }
}
