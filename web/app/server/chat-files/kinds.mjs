// What an attached file is, told by what it holds, never by its name: { kind, type, ext, pages? }, or a ChatFileError that
// says why it is not taken. A name decides only between texts nothing tells apart (a CSV of one column, a note), and which
// advice a file gets that cannot be read. Nothing is unpacked here but a zip's list of names. Pure.
import { isOle } from '../diagram-import/readers/visio.mjs'
import { formatOf, sniffFormat } from '../diagram-import/index.mjs'
import { ZipError, readZip } from '../diagram-import/zip.mjs'
import { PDF_PAGES_MOST, pdfPages } from '../diagram-import/pdf-pages.mjs'
import { photoKind } from '../common/photo-clean.mjs'
import { startsAsSvg } from '../common/svg-start.mjs'
import { cannotTake, shownName } from '../../imports/api/common/chat-files.mjs'
import { pngHoldsDrawio } from '../../imports/api/common/diagram-formats.mjs'
import { textIn } from './text.mjs'
import { separatorOf } from './csv.mjs'

/** A file that is not taken, or no longer here. code: file-kind, file-size, file-locked, file-broken, file-gone, file-count, files-off. */
export class ChatFileError extends Error {
  constructor(code, message, { status = 415, ...more } = {}) {
    super(message)
    this.name = 'ChatFileError'
    this.code = code
    this.status = status
    Object.assign(this, more)
  }
}
const STATUS = { 'file-kind': 415, 'file-size': 413, 'file-locked': 422, 'file-broken': 422, 'file-gone': 410, 'file-count': 409, 'files-off': 403 }
/** The refusal of the file `name` in its own words (imports/api/common/chat-files.mjs cannotTake), or in `message`. */
export const refuseFile = (code, name, { message, ...more } = {}) => new ChatFileError(code, message ?? cannotTake(name, code, more), { status: STATUS[code], fileName: shownName(name) })

const OFFICE = 'application/vnd.openxmlformats-officedocument.'
const TYPES = {
  docx: { kind: 'document', type: `${OFFICE}wordprocessingml.document`, ext: 'docx' },
  xlsx: { kind: 'table', type: `${OFFICE}spreadsheetml.sheet`, ext: 'xlsx' },
  pptx: { kind: 'slides', type: `${OFFICE}presentationml.presentation`, ext: 'pptx' },
  pdf: { kind: 'document', type: 'application/pdf', ext: 'pdf' },
  csv: { kind: 'table', type: 'text/csv', ext: 'csv' },
  text: { kind: 'document', type: 'text/plain', ext: 'txt' },
  svg: { kind: 'drawing', type: 'image/svg+xml', ext: 'svg' },
}
const PICTURES = { jpeg: ['image/jpeg', 'jpg'], png: ['image/png', 'png'], webp: ['image/webp', 'webp'], gif: ['image/gif', 'gif'] }
const diagram = (format) => ({ kind: 'diagram', type: `application/x-slatebox-${format}`, ext: 'bin', format })

const isPdf = (bytes) => bytes.subarray(0, 1024).includes('%PDF-')
// A PDF locked with a password says so in its trailer, or in the dictionary of its cross-reference stream: never packed.
const lockedPdf = (bytes) => /\/Encrypt\s{0,8}(?:\d{1,9}\s{1,8}\d{1,5}\s{1,8}R|<<)/.test(bytes.toString('latin1'))
const lockedOffice = (bytes) => bytes.includes(Buffer.from('EncryptedPackage', 'utf16le'))

function zipKind(bytes, name) {
  let names
  try {
    names = readZip(bytes)
  } catch (error) {
    if (error instanceof ZipError || error instanceof RangeError) throw refuseFile('file-broken', name)
    throw error
  }
  if (names.has('word/document.xml')) return TYPES.docx
  if (names.has('xl/workbook.xml')) return TYPES.xlsx
  if (names.has('ppt/presentation.xml')) return TYPES.pptx
  if (names.has('xl/workbook.bin')) throw refuseFile('file-kind', name, { found: 'table' })
  if ([...names.keys()].some((part) => part.startsWith('visio/'))) return diagram('visio')
  // (an OpenDocument file has a content.xml too, and says what it is)
  if (names.has('mimetype')) {
    const said = names.get('mimetype').size < 200 ? names.get('mimetype')().toString('latin1') : ''
    const found = /spreadsheet/.test(said) ? 'table' : /presentation/.test(said) ? 'slides' : /opendocument/.test(said) ? 'document' : null
    if (found) throw refuseFile('file-kind', name, { found })
  }
  if (names.has('content.json') || names.has('content.xml')) return diagram('xmind')
  throw refuseFile('file-kind', name)
}

function pdfKind(bytes, name) {
  if (lockedPdf(bytes)) throw refuseFile('file-locked', name)
  const pages = pdfPages(bytes)
  if (pages > PDF_PAGES_MOST) throw refuseFile('file-size', name, { message: `"${shownName(name)}" has ${pages.toLocaleString('en-US')} pages. Slatebox reads up to ${PDF_PAGES_MOST} at a time: save the pages that matter as a PDF of their own, then attach that.` })
  return { ...TYPES.pdf, ...(pages && { pages }) }
}

function textKind(bytes, name) {
  const text = textIn(bytes)
  if (text === null) throw refuseFile('file-kind', name)
  if (!text.trim()) throw refuseFile('file-broken', name)
  if (/^\{\\rtf/.test(text)) throw refuseFile('file-kind', name, { found: 'document' })
  const written = /\.(?:md|markdown|txt|text)$/i.test(name)
  let format = null
  try {
    format = sniffFormat(Buffer.from(text.slice(0, 65_536), 'utf8'))
  } catch {
    throw refuseFile('file-kind', name) // (an old Visio drawing in XML)
  }
  // a note that shows a Mermaid diagram among its words is a note; a file that is one is a diagram
  if (format && !(written && format === 'mermaid' && !startsAsMermaid(text))) return diagram(format)
  if (startsAsSvg(bytes)) return TYPES.svg
  if (/\.(?:csv|tsv|tab)$/i.test(name)) return TYPES.csv
  if (written) return TYPES.text
  // a diagram's own ending, for one its first lines do not show (an outline is a document here)
  const named = formatOf(name, null)
  if (named && !['outline', 'lucid', 'pptx', 'visio', 'xmind'].includes(named) && !/\.(?:xml|svg|png)$/i.test(name)) return diagram(named)
  return separatorOf(text) ? TYPES.csv : TYPES.text
}
const startsAsMermaid = (text) => /^\s*(?:(?:```|~~~)\s*mermaid|flowchart\b|graph\s+(?:TB|TD|BT|RL|LR)\b|mindmap\b|gantt\b|sequenceDiagram\b|classDiagram\b|stateDiagram|erDiagram\b|---\r?\n)/.test(text)

/** What the file is. Throws ChatFileError. */
export function kindOfFile(bytes, name = '') {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw refuseFile('file-broken', name)
  const picture = photoKind(bytes) ?? (/^GIF8[79]a/.test(bytes.toString('latin1', 0, 6)) ? 'gif' : null)
  if (picture === 'png' && pngHoldsDrawio(bytes)) return diagram('drawio')
  if (picture) return { kind: 'picture', type: PICTURES[picture][0], ext: PICTURES[picture][1] }
  if (isPdf(bytes)) return pdfKind(bytes, name)
  if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50) return zipKind(bytes, name)
  if (isOle(bytes)) throw refuseFile(lockedOffice(bytes) ? 'file-locked' : 'file-kind', name)
  // a phone's photo the page could not open (heic, avif), and other pictures nothing here reads
  if (bytes.toString('latin1', 4, 8) === 'ftyp' || /^(?:BM|II\*\0|MM\0\*|8BPS)/.test(bytes.toString('latin1', 0, 4))) throw refuseFile('file-kind', name, { found: 'picture' })
  return textKind(bytes, name)
}

/** Whether a file by this name may be one of these kinds that need no agent, before any of it has come. */
export function needsNoAgent(name, kinds = ['picture', 'drawing', 'diagram']) {
  if (kinds.includes('picture') && /\.(?:png|jpe?g|gif|webp|heic|heif|avif|svg)$/i.test(name)) return true
  // (a diagram may come as a picture that holds one)
  if (kinds.includes('diagram') && /\.drawio\.(?:png|svg)$/i.test(name)) return true
  return kinds.includes('diagram') && Boolean(nameFormat(name))
}
function nameFormat(name) {
  try {
    const format = formatOf(name, null)
    return ['outline', 'pptx', 'lucid'].includes(format) || /\.(?:png|svg)$/i.test(name) ? null : format
  } catch { return null }
}
