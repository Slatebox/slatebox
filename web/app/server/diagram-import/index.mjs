// Import a diagram from another tool: one registry of readers, each a file format Slatebox reads
// into native notes, lines and frames, its pictures as photo notes (pictures.mjs, stored by the import
// action; the file itself is never drawn as a picture). A file's format comes from its name, or
// from what it holds when the name says nothing (sniffing), so a dropped file just works.
//
// Pure: bytes in, a model out (graph.mjs importPlans draws it). MIT, free for everyone.
import { DiagramImportError, IMPORT_LIMITS, refuse } from './common.mjs'
import { importPlans as drawPlans, importPlansBy as drawPlansBy, IMPORT_ORIGIN } from './graph.mjs'
import { withBudget } from './budget.mjs'
import { drawioFromPng, drawioFromSvg, isPng, parseDrawio, sniffDrawio, sniffDrawioSvg } from './readers/drawio.mjs'
import { isOle, LEGACY_VISIO, parseVsdx, sniffVdx } from './readers/visio.mjs'
import { parseLucidCsv, sniffLucidCsv } from './readers/lucid-csv.mjs'
import { readExcalidraw, sniffExcalidraw } from './readers/excalidraw.mjs'
import { readTldraw, sniffTldraw } from './readers/tldraw.mjs'
import { readDot, sniffDot } from './readers/dot.mjs'
import { readPlantUml, sniffPlantUml } from './readers/plantuml.mjs'
import { readFreemind, readOpml, readXmind, sniffFreemind, sniffOpml } from './readers/mindmaps.mjs'
import { readMermaid, readOutline, sniffMermaid } from './readers/mermaid.mjs'
import { parsePptx, sniffPptx } from './readers/pptx.mjs'
import { XmlError } from './xml.mjs'
import { readZip } from './zip.mjs'
import { fileTooLarge } from '../../imports/api/common/diagram-formats.mjs'

export { DiagramImportError, IMPORT_LIMITS, IMPORT_ORIGIN }

/**
 * Anything a reader or the layout throws that is not its own plain refusal (a TypeError on input
 * no test foresaw) is still the file's fault: refused as a damaged diagram (422), never a 500,
 * and told to the server log so the reader can be fixed.
 */
function asRefusal(error, what) {
  if (error instanceof DiagramImportError) return error
  if (error instanceof XmlError) return new DiagramImportError(error.tooLarge ? 'diagram_too_large' : 'diagram_invalid', `The file could not be read: ${error.message}`)
  if (error instanceof RangeError && /Maximum call stack|Invalid array length|Invalid string length/i.test(error.message))
    return new DiagramImportError('diagram_too_large', 'The diagram is too large or too deeply nested to draw. Split it into smaller diagrams.')
  if (error instanceof RangeError) return new DiagramImportError('diagram_invalid', 'The file is damaged or cut short.')
  console.warn(`[diagram-import] ${what} failed on unexpected input: ${error?.name}: ${String(error?.message).slice(0, 200)}`)
  const refusal = new DiagramImportError('diagram_invalid', 'The diagram could not be read: the file holds something Slatebox does not expect. Export it again, or try another format.')
  refusal.unforeseen = `${what}: ${error?.name}: ${String(error?.message).slice(0, 200)}` // (apart/files.mjs says it to the log)
  return refusal
}

/** The plans that draw a read diagram (graph.mjs), within the import's budget; any failure a refusal. */
export function importPlans(model, options) {
  try {
    return withBudget(() => drawPlans(model, options))
  } catch (error) {
    throw asRefusal(error, 'drawing')
  }
}

/** The same, laid out by lay (graph.mjs importPlansBy): a server lays a large one out apart (../apart/diagrams.mjs). */
export async function importPlansBy(lay, model, options) {
  try {
    return await drawPlansBy(lay, model, options)
  } catch (error) {
    throw error?.forPeople ? error : asRefusal(error, 'drawing')
  }
}

const utf8 = (bytes) => bytes.toString('utf8')

// Each format: its name in plain words, the extensions it comes with, and its reader (bytes → model).
export const IMPORT_FORMATS = Object.freeze({
  drawio: { label: 'draw.io', extensions: ['.drawio', '.drawio.xml', '.drawio.svg', '.drawio.png', '.dio'], read: (bytes) => (isPng(bytes) ? drawioFromPng(bytes) : sniffDrawioSvg(utf8(bytes).slice(0, 65536)) ? drawioFromSvg(utf8(bytes)) : parseDrawio(utf8(bytes))) },
  visio: { label: 'Visio', extensions: ['.vsdx', '.vssx', '.vstx'], read: (bytes) => parseVsdx(bytes) },
  lucid: { label: 'Lucidchart', extensions: ['.csv'], read: (bytes) => parseLucidCsv(utf8(bytes)) },
  excalidraw: { label: 'Excalidraw', extensions: ['.excalidraw', '.excalidraw.json'], read: (bytes) => readExcalidraw(utf8(bytes)) },
  tldraw: { label: 'tldraw', extensions: ['.tldr'], read: (bytes) => readTldraw(utf8(bytes)) },
  dot: { label: 'Graphviz', extensions: ['.dot', '.gv'], read: (bytes) => readDot(utf8(bytes)) },
  plantuml: { label: 'PlantUML', extensions: ['.puml', '.plantuml', '.pu', '.iuml', '.wsd'], read: (bytes) => readPlantUml(utf8(bytes)) },
  mermaid: { label: 'Mermaid', extensions: ['.mmd', '.mermaid'], read: (bytes) => readMermaid(utf8(bytes)) },
  opml: { label: 'OPML', extensions: ['.opml'], read: (bytes) => readOpml(utf8(bytes)) },
  freemind: { label: 'FreeMind', extensions: ['.mm'], read: (bytes) => readFreemind(utf8(bytes)) },
  pptx: { label: 'PowerPoint', extensions: ['.pptx'], read: (bytes) => parsePptx(bytes) },
  xmind: { label: 'XMind', extensions: ['.xmind'], read: (bytes) => readXmind(bytes) },
  outline: { label: 'outline', extensions: ['.md', '.markdown', '.txt'], read: (bytes, { name } = {}) => readOutline(utf8(bytes), { title: name }) },
})
export const FORMAT_IDS = Object.freeze(Object.keys(IMPORT_FORMATS))
/** Every extension a file picker offers. */
// The pictures and documents the agent reads (vision.mjs) are offered too.
export const IMPORT_EXTENSIONS = Object.freeze([...new Set(Object.values(IMPORT_FORMATS).flatMap((f) => f.extensions)), '.xml', '.svg', '.png', '.json', '.vsd', '.vdx', '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.docx'])

export const UNSUPPORTED = 'Slatebox imports draw.io, Visio (.vsdx), Lucidchart (CSV or .vsdx), PowerPoint (.pptx), Excalidraw, tldraw, Graphviz (.dot), PlantUML, Mermaid, XMind, FreeMind, OPML and Markdown outlines, and the agent reads pictures (PNG, JPEG, GIF, WebP), PDFs and Word documents. Export the diagram as one of those.'

/** What the bytes hold, when the name says nothing (or says .xml, .json, .svg, .png). */
export function sniffFormat(bytes) {
  if (isPng(bytes)) return 'drawio'
  if (isOle(bytes)) refuse(LEGACY_VISIO, 'diagram_unsupported')
  if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50) {
    let names = []
    try {
      names = [...readZip(bytes).keys()]
    } catch {
      return null
    }
    if (names.some((name) => name.startsWith('visio/'))) return 'visio'
    if (sniffPptx(names)) return 'pptx'
    if (names.includes('content.json') || names.includes('content.xml')) return 'xmind'
    return null
  }
  const head = utf8(bytes.subarray(0, 65536))
  if (sniffDrawio(head) || sniffDrawioSvg(head)) return 'drawio'
  if (sniffVdx(head)) refuse(LEGACY_VISIO, 'diagram_unsupported')
  if (sniffExcalidraw(head)) return 'excalidraw'
  if (sniffTldraw(head)) return 'tldraw'
  if (sniffOpml(head)) return 'opml'
  if (sniffFreemind(head)) return 'freemind'
  if (sniffPlantUml(head)) return 'plantuml'
  if (sniffDot(head)) return 'dot'
  if (sniffLucidCsv(head)) return 'lucid'
  if (sniffMermaid(head)) return 'mermaid'
  return null
}

/**
 * The format of a file: given (when it is one), else its name's extension (the longest that fits),
 * else what it holds. A Markdown or text file holding Mermaid is Mermaid; else an outline.
 */
export function formatOf(fileName = '', bytes = null, given = undefined) {
  if (given && Object.hasOwn(IMPORT_FORMATS, given)) return given
  const lower = String(fileName).toLowerCase()
  if (/\.(vsd|vdx)$/.test(lower)) refuse(LEGACY_VISIO, 'diagram_unsupported')
  let best = null
  for (const [format, spec] of Object.entries(IMPORT_FORMATS)) {
    for (const ext of spec.extensions) if (lower.endsWith(ext) && (!best || ext.length > best.ext.length)) best = { format, ext }
  }
  // A Markdown or text file (and pasted text, sent as pasted.txt) is what it holds when that is a
  // diagram format (Mermaid, Graphviz, PlantUML, OPML, a Lucid CSV ...), else an outline.
  if (best?.format === 'outline' && bytes) return sniffFormat(bytes) || 'outline'
  if (best) return best.format
  const sniffed = bytes ? sniffFormat(bytes) : null
  // An .xml file that is none of the XML formats is read as draw.io, which says plainly what it is not.
  return sniffed || (lower.endsWith('.xml') ? 'drawio' : null)
}

/** bytes (Buffer) → the model its reader returns. Throws DiagramImportError with plain words. */
// maxBytes: a file a connection exported for the person (a Canva design as PowerPoint) may be larger
// than one uploaded; what it unpacks to is still bounded by the import's budget (budget.mjs).
export function readDiagram(format, bytes, { name, maxBytes = IMPORT_LIMITS.bytes } = {}) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) refuse('The file is empty.', 'diagram_empty')
  if (bytes.length > maxBytes) refuse(fileTooLarge(bytes.length, maxBytes), 'diagram_too_large')
  const spec = IMPORT_FORMATS[format]
  if (!spec) refuse(UNSUPPORTED, 'diagram_unsupported')
  try {
    return withBudget(() => spec.read(bytes, { name }))
  } catch (error) {
    throw asRefusal(error, `reading ${format}`)
  }
}

/** A file read and drawn: { format, label, model, drawn }. */
export function importFile({ fileName, bytes, format: given, name, ...options }) {
  const format = formatOf(fileName, bytes, given)
  if (!format) refuse(UNSUPPORTED, 'diagram_unsupported')
  const model = readDiagram(format, bytes, { name })
  const label = IMPORT_FORMATS[format].label
  return { format, label, model, drawn: importPlans(model, { ...options, label: format === 'outline' ? 'outline' : label }) }
}
