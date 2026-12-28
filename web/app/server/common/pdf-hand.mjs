// Words written into a PDF in the app's own fonts (certificate-type.mjs), for a certificate and for a signed paper: real
// text, to select, search and read aloud. Hindi and its like are drawn as outlines, as their signs keep their places only so;
// letters no font of ours holds are a picture its caller places. Both have the words themselves over them, unseen (say).
import { PDFHexString, PDFName, PDFNumber, PDFOperator, PDFString, rgb } from 'pdf-lib'
import * as fontkit from 'fontkit'
import { wordWriter } from '../../imports/api/common/pdf-words.mjs'
import { familiesOf, isFromRight, languageOf } from './letters.mjs'

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
/** Attributes, each value escaped whatever it is: words may stand in any of them. A missing one is left out. */
export const attrs = (set) => Object.entries(set).map(([name, value]) => (value === null || value === undefined ? '' : ` ${name}="${esc(value)}"`)).join('')
const round = (n) => Math.round(n * 100) / 100
export const colorOf = (hex) => rgb(...[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255))

const COMMANDS = { moveTo: 'm', lineTo: 'l', quadraticCurveTo: 'q', bezierCurveTo: 'c' }
/** A letter's outline, a thousand to its size, each point told from the last. */
export function letterPath(glyph, scale) {
  let d = ''
  let [x, y, startX, startY] = [0, 0, 0, 0]
  for (const { command, args } of glyph.path.commands) {
    if (command === 'closePath') { d += 'z'; [x, y] = [startX, startY]; continue }
    const to = args.map((value, i) => Math.round((i % 2 ? -value : value) * scale))
    d += COMMANDS[command] + to.map((value, i) => value - (i % 2 ? y : x)).join(' ').replace(/ -/g, '-')
    ;[x, y] = to.slice(-2)
    if (command === 'moveTo') [startX, startY] = [x, y]
  }
  return d
}

/**
 * Letters no font of ours holds (a run of shape's, in its line), as SVG text in their place, which begins at x: in color where they
 * are emoji, in the forms of their language, and no wider than that place (common/set-text.mjs), in the picture this server draws of it.
 * A line written from the right is set from the right; not so one of ours that only begins with such a name (s.ours).
 */
export function asText(run, line, s, x, y) {
  const fromRight = !s.ours && isFromRight(line)
  return `<text${attrs({
    x: round(run.hangs === 'start' ? x : x + (run.width * s.size) / 2), y: round(y), 'text-anchor': run.hangs === 'start' && fromRight ? 'end' : run.hangs, direction: fromRight ? 'rtl' : null, 'font-family': familiesOf(s.role === 'text' || s.role === 'strong' ? 'sans-serif' : 'serif'),
    'font-size': round(s.size), 'font-weight': s.role === 'strong' || s.role === 'title' ? 600 : 400, 'xml:lang': languageOf(run.text, line), fill: s.color, 'data-room': round(run.width * s.size),
  })}>${esc(run.text)}</text>`
}

// pdf-lib asks fontkit 1's way for the letters a file uses; the app has fontkit 2.
const fontReader = {
  create(bytes) {
    const font = fontkit.create(Buffer.from(bytes))
    const cut = font.createSubset.bind(font)
    font.createSubset = () => {
      const subset = cut()
      subset.encodeStream = () => {
        const told = {}
        const stream = { on(name, run) { told[name] = run; return stream } }
        queueMicrotask(() => { try { told.data?.(subset.encode()); told.end?.() } catch (error) { told.error?.(error) } })
        return stream
      }
      return subset
    }
    return font
  },
}

// Scripts whose letters change their shape and place beside each other, and that a font of ours holds.
const JOINED = /\p{Script=Devanagari}/u

/**
 * The hand that writes one PDF. Measures are the caller's units, k points to one; `down(y)`: a height from the page's top as points from its foot.
 *   run(page, one of shape's runs that has a face, { role, size, color, tracking, left: where its line begins, y: what it stands on, count: letters before it }) → letters written
 *   say(page, words, { x, y, width, size }): the words unseen, over their picture    end(): the unseen words' font, once all are said
 */
export function pdfHand(pdf, { k = 1, down }) {
  pdf.registerFontkit(fontReader)
  const fonts = new Map()
  const fontOf = async (face) => {
    if (!fonts.has(face.file)) fonts.set(face.file, await pdf.embedFont(face.bytes, { subset: true }))
    return fonts.get(face.file)
  }
  let unseen = null
  const say = (page, text, { x, y, width, size }) => (unseen ??= wordWriter({ PDFName, PDFString, PDFHexString, PDFNumber, PDFOperator }, pdf))
    .page(page, page.getHeight(), { words: [{ text, x: x * k, y: page.getHeight() - down(y - size), width: width * k, height: size * 1.25 * k }] })
  async function run(page, one, { size, color, tracking = 0, left, y, count = 0 }) {
    if (JOINED.test(one.text)) {
      const scale = 1000 / one.face.font.unitsPerEm
      for (const [i, letter] of one.glyphs.entries()) {
        const d = letter.glyph ? letterPath(letter.glyph, scale) : ''
        if (d) page.drawSvgPath(d, { x: (left + letter.x * size + (count + i) * (tracking * size)) * k, y: down(y - letter.y * size), scale: (size / 1000) * k, color: colorOf(color) })
      }
      say(page, one.text, { x: left + one.x * size + count * (tracking * size), y, width: one.width * size, size })
      return one.glyphs.length
    }
    // letters that stand as far apart as they are wide are written in one go; a pair set closer (To, AV) starts a new one
    const font = await fontOf(one.face)
    let text = ''
    let from = 0
    let next = 0
    const write = () => { if (text.trim()) page.drawText(text, { x: from * k, y: down(y), size: size * k, font, color: colorOf(color) }); text = '' }
    for (const [i, letter] of one.glyphs.entries()) {
      const x = left + (letter.x + (count + i) * tracking) * size
      if (!letter.glyph && !one.face.spaces) write()
      else {
        if (!text || Math.abs(x - next) > 0.02) { write(); from = x }
        text += letter.text
      }
      next = x + letter.own * size
    }
    write()
    return one.glyphs.length
  }
  return { run, say, end: () => unseen?.end() }
}
