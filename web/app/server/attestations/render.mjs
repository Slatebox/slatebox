// The picture of a signed-off version, drawn by the server from the frozen JSON (never from what a
// browser sent): an SVG built here, a PNG drawn from it in the bounded child process every
// server-side SVG uses (server/common/render-svg.mjs: no environment, a time limit, a small heap),
// and a PDF made with pdf-lib. The SVG names no outside address (a picture note is drawn as a
// labelled box; only data: pictures are drawn), so drawing it reaches no network.
import { notePos } from 'slateboxjs/operations'
import getBounds from 'svg-path-bounds'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { slatePreview } from '../../imports/api/common/slate-preview.mjs'
import { ownChangeWords, STATEMENT_NOTE, saversWords } from '../../imports/api/common/sign-off-words.mjs'
import { slateLineLayout } from 'slateboxjs/lines'
import { stickyOutlineOf } from '../../imports/api/common/sticky-shape.mjs'
import { wrapWords } from '../common/note-words.mjs'
import { breaksOf, widthOfLetters } from '../common/letters.mjs'
import { MOST_WORK, textWork } from '../common/set-text.mjs'

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
// eslint-disable-next-line no-control-regex -- control characters are what this removes
const clean = (value) => String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
const COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/
const colorOr = (value, fallback) => (COLOR.test(String(value ?? '')) ? value : fallback)
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback)

// The canvas's named shapes in a 100-unit box (slateboxjs ShapeRegistry), scaled to each note.
const SHAPES = {
  rectangle: ['M 0 0 H 100 V 60 H 0 Z', 100, 60],
  roundedrectangle: ['M 10 0 H 90 Q 100 0 100 10 V 50 Q 100 60 90 60 H 10 Q 0 60 0 50 V 10 Q 0 0 10 0 Z', 100, 60],
  ellipse: ['M 50 0 A 50 30 0 1 1 50 60 A 50 30 0 1 1 50 0 Z', 100, 60],
  circle: ['M 50 0 A 50 50 0 1 1 50 100 A 50 50 0 1 1 50 0 Z', 100, 100],
  star: ['M 50 0 L 61.8 38.2 L 100 38.2 L 69.1 61.8 L 80.9 100 L 50 76.4 L 19.1 100 L 30.9 61.8 L 0 38.2 L 38.2 38.2 Z', 100, 100],
  triangle: ['M 50 0 L 100 87 L 0 87 Z', 100, 87],
  pentagon: ['M 50 0 L 97.6 34.5 L 79.4 90.5 L 20.6 90.5 L 2.4 34.5 Z', 100, 90.5],
  hexagon: ['M 25 0 L 75 0 L 100 43.3 L 75 86.6 L 25 86.6 L 0 43.3 Z', 100, 86.6],
  octagon: ['M 29.3 0 L 70.7 0 L 100 29.3 L 100 70.7 L 70.7 100 L 29.3 100 L 0 70.7 L 0 29.3 Z', 100, 100],
  trapezium: ['M 20 0 L 80 0 L 100 60 L 0 60 Z', 100, 60],
  parallelogram: ['M 20 0 L 100 0 L 80 60 L 0 60 Z', 100, 60],
  rarrow: ['M 0 15 L 70 15 L 70 0 L 100 30 L 70 60 L 70 45 L 0 45 Z', 100, 60],
  larrow: ['M 100 15 L 30 15 L 30 0 L 0 30 L 30 60 L 30 45 L 100 45 Z', 100, 60],
  diamond: ['M 50 0 L 100 50 L 50 100 L 0 50 Z', 100, 100],
}

function boxOf(node) {
  const o = node?.options || {}
  const { x, y } = notePos(o, 0)
  const width = Math.max(1, num(o.width, 120))
  const height = Math.max(1, num(o.height, 80))
  return { x, y, width, height }
}

function shapePath(o, box) {
  const sticky = stickyOutlineOf(o, box.width, box.height)
  if (sticky) return { d: sticky, transform: `translate(${box.x} ${box.y})` }
  const named = String(o.vectorPath || o.shape || 'rectangle').toLowerCase()
  const spec = SHAPES[named] || (/^[a-z]+$/.test(named) ? SHAPES.rectangle : null)
  if (spec) {
    const [d, w, h] = spec
    return { d, transform: `translate(${box.x} ${box.y}) scale(${box.width / w} ${box.height / h})` }
  }
  // A path of the note's own: scaled from its own bounds into the note's box.
  const d = String(o.vectorPath).slice(0, 200000)
  if (!/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/.test(d)) return { d: SHAPES.rectangle[0], transform: `translate(${box.x} ${box.y}) scale(${box.width / 100} ${box.height / 60})` }
  try {
    const [left, top, right, bottom] = getBounds(d)
    const sx = box.width / Math.max(1e-6, right - left)
    const sy = box.height / Math.max(1e-6, bottom - top)
    return { d, transform: `translate(${box.x} ${box.y}) scale(${sx} ${sy}) translate(${-left} ${-top})` }
  } catch {
    return { d: SHAPES.rectangle[0], transform: `translate(${box.x} ${box.y}) scale(${box.width / 100} ${box.height / 60})` }
  }
}

// Letters about twice as wide as Latin ones: a line of them is measured.
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
/** A paragraph of them in lines no wider than `most` em: it breaks between words, and in Chinese and Japanese between letters too, never before a comma. */
function wideLines(para, most) {
  const lines = []
  let line = ''
  let long = 0
  for (const word of para.split(/\s+/).filter(Boolean)) {
    for (const [i, part] of breaksOf(word).flatMap((piece) => wrapWords(piece, most, widthOfLetters)).entries()) {
      const wide = widthOfLetters(part)
      const space = line && !i ? 0.28 : 0
      if (line && long + space + wide > most) {
        lines.push(line)
        line = ''
        long = 0
      }
      line += (line && !i ? ' ' : '') + part
      long += (long ? space : 0) + wide
    }
  }
  return [...lines, line]
}

/** A note's text as lines that fit its width (a rough measure: the server has no layout engine). */
export function wrapText(text, width, fontSize) {
  const per = Math.max(4, Math.floor((width - 12) / (fontSize * 0.52)))
  const out = []
  for (const para of clean(text).split('\n')) {
    if (WIDE.test(para)) {
      out.push(...wideLines(para, Math.max(2, (width - 12) / fontSize)))
      continue
    }
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (!line) line = word
      else if ((line + ' ' + word).length <= per) line += ' ' + word
      else {
        out.push(line)
        line = word
      }
      // A word longer than the note is wide is broken only when it is far too long to overhang.
      while (line.length > per * 1.6) {
        out.push(line.slice(0, per))
        line = line.slice(per)
      }
    }
    out.push(line)
  }
  return out
}

// The note's words as the canvas shows them, signs included: every line is escaped where it is drawn.
const nodeText = (o) => clean(String(o.text ?? ''))

// (a photo stored in the slate itself; one at an address is never fetched)
const isDrawn = (image) => typeof image === 'string' && (image.startsWith('data:image/png;base64,') || image.startsWith('data:image/jpeg;base64,'))

function noteSvg(node, { photos = true } = {}) {
  const o = node.options || {}
  const box = boxOf(node)
  const fill = colorOr(o.backgroundColor, '#ffffff')
  const stroke = colorOr(o.borderColor, '#333333')
  const strokeWidth = Math.max(0, Math.min(20, num(o.borderWidth, 1)))
  const opacity = Math.max(0, Math.min(1, num(o.opacity, 1)))
  const dash = o.borderStyle === 'dashed' || o.borderStyle === '-' ? '8 5' : o.borderStyle === 'dotted' || o.borderStyle === '.' ? '2 4' : null
  const { d, transform } = shapePath(o, box)
  const parts = [`<g>`]
  parts.push(`<path d="${esc(d)}" transform="${transform}" fill="${fill}" fill-opacity="${opacity}" stroke="${stroke}" stroke-opacity="${strokeWidth ? opacity * Math.max(0, Math.min(1, num(o.borderOpacity, 1))) : 0}" stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`)
  const image = typeof o.image === 'string' ? o.image : ''
  if (photos && isDrawn(image)) {
    parts.push(`<image href="${esc(image)}" x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" preserveAspectRatio="xMidYMid meet"/>`)
  } else if (image) {
    parts.push(`<rect x="${box.x + 4}" y="${box.y + 4}" width="${Math.max(1, box.width - 8)}" height="${Math.max(1, box.height - 8)}" fill="#eef1f5" stroke="#9aa8ba" stroke-dasharray="4 3"/>`)
    parts.push(`<text x="${box.x + box.width / 2}" y="${box.y + box.height / 2}" font-size="12" text-anchor="middle" fill="#52606d" font-family="Arial, sans-serif">picture</text>`)
  }
  const text = nodeText(o)
  if (text) {
    const fontSize = Math.max(6, Math.min(200, num(o.fontSize, 18)))
    const lines = wrapText(text, box.width, fontSize).slice(0, 60)
    const lineHeight = fontSize * 1.2
    const xAlign = o.textXAlign === 'left' ? 'start' : o.textXAlign === 'right' ? 'end' : 'middle'
    const tx = xAlign === 'start' ? box.x + 8 : xAlign === 'end' ? box.x + box.width - 8 : box.x + box.width / 2
    const total = lines.length * lineHeight
    const top = o.textYAlign === 'top' ? box.y + 8 : o.textYAlign === 'bottom' ? box.y + box.height - total - 6 : box.y + (box.height - total) / 2
    const color = colorOr(o.foregroundColor ?? o.fontColor, '#000000')
    const family = esc(`${String(o.fontFamily || 'Arial').replace(/[^A-Za-z0-9 ,-]/g, '')}, Arial, sans-serif`)
    parts.push(`<text font-size="${fontSize}" font-family="${family}" fill="${color}" fill-opacity="${Math.max(0, Math.min(1, num(o.textOpacity, 1)))}" text-anchor="${xAlign}">`)
    lines.forEach((line, k) => parts.push(`<tspan x="${tx}" y="${(top + lineHeight * (k + 0.8)).toFixed(1)}">${esc(line)}</tspan>`))
    parts.push('</text>')
  }
  parts.push('</g>')
  return parts.join('')
}

// Lines are drawn as the canvas draws them (slateboxjs/lines): over the frames at the back (a boundary,
// a lane), under every other note, each on the canvas's own path (an orthogonal line routed around the
// boxes in its way, its ends on the notes' outlines, the arrowhead's tip on the edge).
const fmt = (n) => (Math.round(n * 10) / 10).toFixed(1)

/** The canvas's arrowhead: `size` long, 0.8 of that wide, its tip on the note's edge. */
function arrowSvg(arrow, color, opacity) {
  const [x, y] = arrow.tip
  const cos = Math.cos(arrow.angle)
  const sin = Math.sin(arrow.angle)
  const bx = x - arrow.size * cos
  const by = y - arrow.size * sin
  const half = arrow.size * 0.4
  return `<polygon points="${fmt(x)},${fmt(y)} ${fmt(bx - half * sin)},${fmt(by + half * cos)} ${fmt(bx + half * sin)},${fmt(by - half * cos)}" fill="${color}" fill-opacity="${opacity}"/>`
}

function lineSvg(assoc, drawn) {
  if (!drawn) return ''
  const color = colorOr(assoc.lineColor, '#333333')
  const width = Math.max(0.5, Math.min(20, num(assoc.lineWidth, 2)))
  const opacity = Math.max(0, Math.min(1, num(assoc.lineOpacity, 1)))
  const dash = assoc.lineDash === 'dotted' ? ' stroke-dasharray="2 5"' : assoc.lineDash && assoc.lineDash !== 'solid' ? ' stroke-dasharray="9 6"' : ''
  const parts = [`<path d="${drawn.d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-opacity="${opacity}"${dash}/>`]
  if (drawn.arrowEnd) parts.push(arrowSvg(drawn.arrowEnd, color, opacity))
  if (drawn.arrowStart) parts.push(arrowSvg(drawn.arrowStart, color, opacity))
  const label = clean(assoc.label || '').trim()
  if (label && drawn.labelAt) {
    const [mx, my] = drawn.labelAt
    // 14 px here, unless the line names its own size (labelFontSize): then the canvas's (slateboxjs/lines labelSize),
    // its chip, wrap and leading scaled with it
    const size = typeof assoc.labelFontSize === 'number' ? drawn.labelSize : 14
    const k14 = size / 14
    const lines = wrapText(label, 240 * k14, size).slice(0, 6)
    const w = Math.min(240 * k14, Math.max(...lines.map((l) => (WIDE.test(l) ? widthOfLetters(l) * 1.75 : l.length))) * 8 * k14 + 14)
    const h = lines.length * 17 * k14 + 8
    parts.push(`<rect x="${(mx - w / 2).toFixed(1)}" y="${(my - h / 2).toFixed(1)}" width="${w}" height="${h}" rx="4" fill="#ffffff" stroke="${color}" stroke-width="1"/>`)
    parts.push(`<text font-size="${size}" font-family="Arial, sans-serif" fill="#1f2933" text-anchor="middle">`)
    lines.forEach((line, k) => parts.push(`<tspan x="${mx.toFixed(1)}" y="${(my - h / 2 + 17 * k14 * (k + 1)).toFixed(1)}">${esc(line)}</tspan>`))
    parts.push('</text>')
  }
  return parts.join('')
}

export const MAX_SIDE = 4000
/** Said under the picture and in the report when the photos together are too large to draw. */
export const PHOTOS_LEFT_OUT = 'Photos are left out of this picture; they are in slate.json.'

/** What the picture leaves out, in one plain line for the person who reads it, or ''. A note's own drawing (an icon, an illustration) is in the signed JSON and not in the picture. */
const leftOutLine = (count) => (count ? `This picture leaves out ${count === 1 ? '1 drawing' : `${count} drawings`}. The signed slate JSON holds ${count === 1 ? 'it' : 'them'}.` : '')

/**
 * The SVG of a slate (its stored JSON: options, nodes, creative). footer: a line drawn under the
 * picture (who signed it off, when, the hash). A picture that leaves something out says so on a line of its own. photos
 * false: a photo stored in the slate is a labelled box too, and a second line under the picture says so.
 * → { svg, width, height, leftOut: what it leaves out in one line, or '' }
 */
export function slateSvg(slate, { footer = '', photos = true } = {}) {
  const drawn = slatePreview({ options: slate.options || {}, nodes: slate.nodes || [], ...(slate.creative && { creative: slate.creative }) })
  const nodes = drawn.nodes.filter((node) => node?.options?.id)
  const leftOut = leftOutLine(nodes.filter((node) => node.options.svgContent || node.options.svgString).length)
  const boxes = new Map(nodes.map((node) => [node.options.id, boxOf(node)]))
  const all = [...boxes.values()]
  const pad = 40
  const minX = all.length ? Math.min(...all.map((b) => b.x)) - pad : 0
  const minY = all.length ? Math.min(...all.map((b) => b.y)) - pad : 0
  const maxX = all.length ? Math.max(...all.map((b) => b.x + b.width)) + pad : 400
  const maxY = all.length ? Math.max(...all.map((b) => b.y + b.height)) + pad : 300
  const footerHeight = (footer ? 44 : 0) + (photos ? 0 : 28)
  // Wide enough for the footer line under the picture (about 8 units a character at 15).
  const viewW = Math.max(leftOut ? 560 : 200, maxX - minX, footer ? Math.min(2400, clean(footer).slice(0, 300).length * 8 + 40) : 0)
  // (read at a glance on a large slate too, whose picture is drawn small)
  const saySize = Math.max(15, Math.min(60, viewW / 70))
  const sayHeight = leftOut ? Math.round(saySize * 2.2) : 0
  const viewH = Math.max(120, maxY - minY) + footerHeight + sayHeight
  const scale = Math.min(1, MAX_SIDE / Math.max(viewW, viewH))
  const width = Math.round(viewW * scale)
  const height = Math.round(viewH * scale)
  let layout = { under: [], lines: [] }
  try { layout = slateLineLayout({ nodes }) } catch { /* no lines rather than no picture */ }
  const drawnLines = new Map(layout.lines.map((line) => [line.id, line]))
  const under = new Set(layout.under)
  const lines = nodes.flatMap((node) => (node.relationships?.associations || []).filter((a) => a.parentId === node.options.id)
    .map((a) => lineSvg(a, drawnLines.get(String(a.id ?? `${a.parentId}->${a.childId}`)))))
  const background = colorOr(drawn.options?.containerStyle?.backgroundColor, '#ffffff')
  const footerSvg = footer
    ? `<rect x="${minX}" y="${maxY}" width="${viewW}" height="${footerHeight}" fill="#f3f6fa"/><text x="${minX + 16}" y="${maxY + 27}" font-size="15" font-family="Arial, sans-serif" fill="#2c3a4b">${esc(clean(footer).slice(0, 300))}</text>${photos ? '' : `<text x="${minX + 16}" y="${maxY + 55}" font-size="15" font-family="Arial, sans-serif" fill="#2c3a4b">${PHOTOS_LEFT_OUT}</text>`}`
    : ''
  const bottom = minY + viewH - sayHeight
  const saySvg = leftOut
    ? `<rect x="${minX}" y="${bottom}" width="${viewW}" height="${sayHeight}" fill="#fff4d6"/><text x="${minX + 16}" y="${(bottom + sayHeight / 2 + saySize * 0.36).toFixed(1)}" font-size="${saySize.toFixed(1)}" font-family="Arial, sans-serif" fill="#5c4300">${esc(leftOut)}</text>`
    : ''
  const drawnNote = (node) => noteSvg(node, { photos })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX} ${minY} ${viewW} ${viewH}"><rect x="${minX}" y="${minY}" width="${viewW}" height="${viewH}" fill="${background}"/>${nodes.filter((node) => under.has(String(node.options.id))).map(drawnNote).join('')}${lines.join('')}${nodes.filter((node) => !under.has(String(node.options.id))).map(drawnNote).join('')}${footerSvg}${saySvg}</svg>`
  return { svg, width, height, leftOut }
}

/**
 * The picture of a signed-off version, always made: when its photos together are too large to draw, each is a labelled box
 * and the picture says so. One with so much Chinese, Arabic or the like that it would hold everybody's turn is drawn smaller,
 * as the renderer goes through all of it again for each 2000 points. draw(svg): the drawing (renderSvgToPng). → { png, width, height, photosLeftOut? }
 */
export async function signedOffPicture(slate, footer, draw) {
  const drawing = (options) => {
    const { svg, width, height } = slateSvg(slate, { footer, ...options })
    // whole, else no more than 2000 points high (or wide), else both
    const sizes = [1, Math.min(1, 2000 / Math.min(width, height)), Math.min(1, 2000 / Math.max(width, height))]
      .map((k) => ({ width: k < 1 ? Math.floor(width * k) : width, height: k < 1 ? Math.floor(height * k) : height }))
    const size = sizes.find((one) => textWork(svg, one, null, { latin: 0 }) <= MOST_WORK) || sizes.at(-1)
    return svg.replace(`width="${width}" height="${height}"`, `width="${size.width}" height="${size.height}"`)
  }
  try {
    return await draw(drawing())
  } catch (error) {
    if (error?.code !== 'too-large' || !(slate?.nodes || []).some((node) => isDrawn(node?.options?.image))) throw error
    return { ...await draw(drawing({ photos: false })), photosLeftOut: true }
  }
}

// ------------------------------------------------------------------ PDF

const ASCII = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', ' ': ' ', '•': '*', '·': '-' }
/** Text the PDF's standard font can write (WinAnsi); anything else becomes '?'. */
export function pdfSafe(value) {
  return clean(String(value ?? '')).replace(/[^\n\x20-\x7e¡-ÿ]/g, (c) => ASCII[c] ?? '?')
}

// More paragraphs than a review note may have (NOTE_MAX letters). What goes on past them is in the record itself.
const PDF_PARAGRAPHS = 5000
// Far more letters than any text the app takes.
const PDF_LETTERS = 120_000

/**
 * A record's words as the lines a PDF page holds (the sign-off's here, the training and exercise reports'): all of them,
 * however many lines that is, with every empty line kept, up to PDF_PARAGRAPHS paragraphs
 * and PDF_LETTERS letters.
 */
export function pdfLines(text, font, size, maxWidth) {
  const width = (line) => font.widthOfTextAtSize(line, size)
  const words = String(text ?? '')
  const paragraphs = pdfSafe(words.slice(0, PDF_LETTERS)).split('\n')
  const kept = words.length > PDF_LETTERS || paragraphs.length > PDF_PARAGRAPHS ? [...paragraphs.slice(0, PDF_PARAGRAPHS), '(The rest is in the record itself.)'] : paragraphs
  return kept.flatMap((paragraph) => {
    const lines = wrapWords(paragraph, maxWidth, width)
    return lines.length ? lines : ['']
  })
}

/**
 * The PDF of a signed-off version: a page of the record (who, when, the note, the sources, the hash
 * and where to check it) and a page of the picture.
 *   record: the public record (core.mjs publicRecord); png: the picture's bytes and size; leftOut: what it leaves out (slateSvg).
 */
export async function attestationPdf(record, { png, width, height, leftOut = '', photosLeftOut = false }) {
  const pdf = await PDFDocument.create()
  const at = new Date(record.reviewedAt)
  pdf.setTitle(pdfSafe(`Signed-off version: ${record.name}`))
  pdf.setSubject('A diagram version signed off in Slatebox')
  pdf.setProducer('Slatebox')
  pdf.setCreator('Slatebox')
  pdf.setCreationDate(at)
  pdf.setModificationDate(at)
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const mono = await pdf.embedFont(StandardFonts.Courier)
  let page = pdf.addPage([612, 792])
  const margin = 54
  let y = 792 - margin
  const ink = rgb(0.12, 0.16, 0.2)
  const quiet = rgb(0.35, 0.4, 0.45)
  const write = (text, { size = 11, f = font, color = ink, gap = 4 } = {}) => {
    for (const line of pdfLines(text, f, size, 612 - margin * 2)) {
      if (y < margin + size) {
        page = pdf.addPage([612, 792])
        y = 792 - margin
      }
      page.drawText(line, { x: margin, y: y - size, size, font: f, color })
      y -= size + gap
    }
  }
  const field = (label, value, f = font) => {
    write(label, { size: 9, f: bold, color: quiet, gap: 2 })
    write(value, { f })
    y -= 6
  }
  write('Signed-off diagram version', { size: 20, f: bold, gap: 8 })
  write(record.name || 'Untitled slate', { size: 14, gap: 14 })
  field('Signed off by', record.reviewer.name)
  field('Date (UTC)', at.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC'))
  field('Review note', record.note)
  if (record.selfReview) field('Own change', 'The person who signed off also made changes in this version.')
  else if (record.ownChange) field('Own change', ownChangeWords(record))
  if (record.statement) field('Statement by the person who signed off', `"${record.statement}" ${STATEMENT_NOTE}`)
  const savers = saversWords(record)
  if (savers) field(savers.label, savers.text)
  if (record.sources?.length) field('Sources', record.sources.map((s) => `${s.label ? `${s.label}: ` : ''}${s.url}`).join('\n'))
  if (record.imported) field('Imported from', record.imported.sourceUrl
    ? `${record.imported.format}: ${record.imported.fileName}, ${record.imported.sourceUrl} (SHA-256 ${record.imported.fileSha256})`
    : `${record.imported.format} file ${record.imported.fileName} (SHA-256 ${record.imported.fileSha256})`)
  field('Slate version', `Revision ${record.revision}. Sign-off ${record.seq} on this slate.`)
  field('SHA-256 of the slate JSON', record.contentHash, mono)
  field('Check it', record.verifyUrl)
  write('Anyone can check this record at the address above: drop the slate JSON file on that page, or run shasum -a 256 slate.json and compare the result with the hash. The picture on the next page was drawn by the Slatebox server from the signed-off JSON.', { size: 9, color: quiet })
  if (leftOut) write(leftOut, { size: 11, f: bold })
  if (photosLeftOut) write(PHOTOS_LEFT_OUT, { size: 9, color: quiet, gap: 3 })

  const image = await pdf.embedPng(png)
  const landscape = width > height
  const pw = landscape ? 792 : 612
  const ph = landscape ? 612 : 792
  const picture = pdf.addPage([pw, ph])
  const fit = Math.min((pw - 72) / width, (ph - 72) / height, 1)
  picture.drawImage(image, { x: (pw - width * fit) / 2, y: (ph - height * fit) / 2, width: width * fit, height: height * fit })
  return Buffer.from(await pdf.save({ useObjectStreams: false }))
}
