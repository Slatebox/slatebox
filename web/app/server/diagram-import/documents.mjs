// A picture or document the agent reads (vision.mjs), as the file it is: what it is by its bytes, and what of it goes to the
// agent. Pure: bytes in, plain data out.
import { cleanText, refuse } from './common.mjs'
import { readZip } from './zip.mjs'
import { decodeEntities } from './xml.mjs'
import { withBudget } from './budget.mjs'
import { upTo } from '../../imports/api/common/mermaid/text-scan.mjs'
import { fileTooLarge, pngHoldsDrawio } from '../../imports/api/common/diagram-formats.mjs'
import { PDF_PAGES_MOST, pdfPages } from './pdf-pages.mjs'

export const DOCUMENT_LIMITS = Object.freeze({ bytes: 5 * 1024 * 1024, documentChars: 60000 })

// What a file is, from its first bytes (never its name alone).
const startsWith = (bytes, text, at = 0) => bytes.length >= at + text.length && bytes.toString('latin1', at, at + text.length) === text
export const isPngBytes = (bytes) => bytes.length >= 8 && bytes.readUInt32BE(0) === 0x89504e47 && bytes.readUInt32BE(4) === 0x0d0a1a0a
const isJpeg = (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
const isGif = (bytes) => startsWith(bytes, 'GIF87a') || startsWith(bytes, 'GIF89a')
const isWebp = (bytes) => startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8)
const isPdf = (bytes) => startsWith(bytes, '%PDF-')
const isZip = (bytes) => bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50

/** The picture's media type, or null: PNG, JPEG, GIF or WebP. */
export function pictureType(bytes) {
  if (!Buffer.isBuffer(bytes)) return null
  if (isPngBytes(bytes)) return 'image/png'
  if (isJpeg(bytes)) return 'image/jpeg'
  if (isGif(bytes)) return 'image/gif'
  if (isWebp(bytes)) return 'image/webp'
  return null
}

function isDocx(bytes) {
  if (!isZip(bytes)) return false
  try {
    return readZip(bytes).has('word/document.xml')
  } catch {
    return false
  }
}

const textLike = (bytes) => {
  const head = bytes.subarray(0, 4096)
  // Text has no NUL bytes and decodes as UTF-8 without replacement characters.
  return !head.includes(0) && !bytes.toString('utf8', 0, Math.min(bytes.length, 65536)).includes('�')
}

/**
 * Whether the agent reads this file, and as what: 'picture' (a PNG, JPEG, GIF or WebP that is not
 * a draw.io PNG) or 'document' (a PDF or a Word .docx), or with format named outright 'document'
 * for a text file too (a Markdown plan read by the agent, not as an outline). null: a diagram reader
 * takes it (or no one does). Refuses a named format the bytes are not.
 */
export function agentFormatOf(bytes, given) {
  if (given === 'picture') {
    if (!pictureType(bytes)) refuse('A picture is a PNG, JPEG, GIF or WebP file.', 'diagram_unsupported')
    return 'picture'
  }
  if (given === 'document') {
    if (isPdf(bytes) || isDocx(bytes) || textLike(bytes)) return 'document'
    refuse('A document is a PDF, a Word file (.docx), or text such as Markdown.', 'diagram_unsupported')
  }
  if (given) return null
  if (pictureType(bytes)) return isPngBytes(bytes) && pngHoldsDrawio(bytes) ? null : 'picture'
  if (isPdf(bytes) || isDocx(bytes)) return 'document'
  return null
}

/** A Word document's words, a paragraph a line (headings marked with #), at most documentChars. */
export function docxText(bytes) {
  return withBudget(() => {
    let entries
    try {
      entries = readZip(bytes)
    } catch {
      return refuse('This Word file could not be opened.')
    }
    const part = entries.get('word/document.xml')
    if (!part) return refuse('This is not a Word document (.docx).', 'diagram_unsupported')
    // (up to the last paragraph that ends, and no tag holds a "<": read once from left to right)
    const xml = upTo(part().toString('utf8'), '</w:p>')
    const lines = []
    let length = 0
    const paragraph = /<w:p[\s>][\s\S]*?<\/w:p>/g
    for (let match = paragraph.exec(xml); match && length < DOCUMENT_LIMITS.documentChars; match = paragraph.exec(xml)) {
      const p = match[0]
      let words = ''
      for (const [, piece] of p.matchAll(/<w:t(?:\s[^<>]*)?>([^<]*)<\/w:t>/g)) {
        words += decodeEntities(piece)
        if (words.length > DOCUMENT_LIMITS.documentChars) break
      }
      if (!words.trim()) continue
      const heading = /<w:pStyle\s+w:val="(?:Heading|Title)(\d?)"/i.exec(p)
      const listed = /<w:numPr[\s>/]/.test(p)
      const line = heading ? `${'#'.repeat(Math.min(6, Number(heading[1]) || 1))} ${words.trim()}` : listed ? `- ${words.trim()}` : words.trim()
      lines.push(line)
      length += line.length + 1
    }
    return lines.join('\n').slice(0, DOCUMENT_LIMITS.documentChars)
  })
}

/**
 * What the agent reads: { kind: 'image', mediaType, base64 } for a picture, { kind: 'pdf', base64 }
 * for a PDF, { kind: 'text', text } for a Word document or a text file. Refuses an empty one, one larger than
 * maxBytes, and a PDF with more pages than the agent reads.
 */
export function sourceOf(format, bytes, { maxBytes = DOCUMENT_LIMITS.bytes } = {}) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) refuse('The file is empty.', 'diagram_empty')
  if (bytes.length > maxBytes) refuse(fileTooLarge(bytes.length, maxBytes), 'diagram_too_large')
  if (format === 'picture') return { kind: 'image', mediaType: pictureType(bytes), base64: bytes.toString('base64') }
  if (isPdf(bytes)) {
    const pages = pdfPages(bytes)
    if (pages > PDF_PAGES_MOST) refuse(`This PDF has ${pages.toLocaleString('en-US')} pages. The agent reads up to ${PDF_PAGES_MOST} pages at a time: save the pages that matter as a PDF of their own and import that.`, 'diagram_too_large')
    return { kind: 'pdf', base64: bytes.toString('base64') }
  }
  const text = isDocx(bytes) ? docxText(bytes) : cleanText(bytes.toString('utf8').replace(/^\uFEFF/, '')).slice(0, DOCUMENT_LIMITS.documentChars)
  if (!text.trim()) refuse('The document has no words to draw.', 'diagram_empty')
  return { kind: 'text', text }
}
