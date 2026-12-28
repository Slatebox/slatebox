// The words of a signed paper (a sign-off, a training or exercise report), in every script. A paragraph whose letters its
// standard fonts can write stays with them, to the byte as ever. One with any other letter is set in the app's own fonts;
// letters none of those holds are drawn by the server's fonts, one picture to a page, with the words themselves over it to
// search and copy; and a letter no font holds shows as an empty box, its number named in the paper's small print, and so is a sign no
// picture can hold (U+FFFF), where U+FFFD stands. The sealed record is only read here: its bytes, its checksum and its chain are never this file's matter.
import { drawable, isFromRight, lettersOf, mayRunWide, UNDRAWABLE, UNSEEN, widthOfLetters } from './letters.mjs'
import { wrapWords } from './note-words.mjs'
import { asText, pdfHand } from './pdf-hand.mjs'
import { serverLetters } from './server-letters.mjs'
import { inkOf, linePieces, plainLine, shape, widthOf } from '../learn/certificate-type.mjs'

// eslint-disable-next-line no-control-regex -- control characters are what this removes
const clean = (value) => drawable(String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ''), '\ufffd')
const ASCII = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '\u00a0': ' ', '•': '*', '·': '-' }
const OUTSIDE = /[^\n\x20-\x7e¡-ÿ]/g
/** Text the PDF's standard font can write (WinAnsi); anything else becomes '?'. */
export const pdfSafe = (value) => clean(value).replace(OUTSIDE, (c) => ASCII[c] ?? '?')
/** Whether a text has a letter the standard fonts cannot write. */
export const needsLetters = (value) => (clean(value).match(OUTSIDE) ?? []).some((c) => ASCII[c] === undefined)

/** A name or a text inside a line of the paper's own: words from the right end there (U+200E, unseen), so a date or a number after them stays after them. */
export const within = (text) => (isFromRight([...String(text)].reverse().join('')) ? `${text}\u200e` : text)

// More paragraphs than a review note may have (NOTE_MAX letters). What goes on past them is in the record itself.
const PDF_PARAGRAPHS = 5000
// Far more letters than any text the app takes.
const PDF_LETTERS = 120_000
const REST = '(The rest is in the record itself.)'
const paragraphsOf = (text, said) => {
  const paragraphs = said(text.slice(0, PDF_LETTERS)).split('\n')
  return text.length > PDF_LETTERS || paragraphs.length > PDF_PARAGRAPHS ? [...paragraphs.slice(0, PDF_PARAGRAPHS), REST] : paragraphs
}

/**
 * A record's words as the lines a PDF page holds, in a standard font: all of them, however many lines that is, with every
 * empty line kept, up to PDF_PARAGRAPHS paragraphs and PDF_LETTERS letters.
 */
export function pdfLines(text, font, size, maxWidth) {
  const width = (line) => font.widthOfTextAtSize(line, size)
  return paragraphsOf(String(text ?? ''), pdfSafe).flatMap((paragraph) => {
    const lines = wrapWords(paragraph, maxWidth, width)
    return lines.length ? lines : ['']
  })
}

const hex = ({ red, green, blue }) => `#${[red, green, blue].map((part) => Math.round(part * 255).toString(16).padStart(2, '0')).join('')}`
const widths = new Map()
/** How wide a letter is, in em: in a font of ours, or about as wide as the server's fonts draw it. */
function wide(role, letter) {
  const key = role + letter
  if (!widths.has(key)) {
    if (widths.size > 20_000) widths.clear()
    widths.set(key, letter === ' ' ? widthOf(role, 'n n', 1) - widthOf(role, 'nn', 1) : shape(role, letter).runs[0]?.face ? shape(role, letter).width : guessed(letter))
  }
  return widths.get(key)
}
// (the server's fonts draw most scripts no more than a tenth wider than guessed; what would go past its place is set narrower)
const guessed = (text) => widthOfLetters(text) * (mayRunWide(text.replaceAll('ー', '')) ? 1.1 : 1)

/** A paragraph in lines no wider than `most` (em), broken between words, or the letters of a language written without spaces. */
function wrapped(role, paragraph, most) {
  const lines = []
  let [now, long] = ['', 0]
  const end = () => { if (now) lines.push(now); now = ''; long = 0 }
  for (const [piece, joined] of linePieces(paragraph)) {
    const letters = lettersOf(piece), space = now && !joined ? wide(role, ' ') : 0
    const own = letters.reduce((sum, letter) => sum + wide(role, letter), 0)
    if (now && long + space + own > most) end()
    else if (space) { now += ' '; long += space }
    if (own <= most) { now += piece; long += own; continue }
    for (const letter of letters) {
      if (now && long + wide(role, letter) > most) end()
      now += letter
      long += wide(role, letter)
    }
  }
  end()
  return lines.length ? lines : ['']
}

/** A line shaped, its parts that no font of ours holds as wide as the server's fonts are likely to draw them, all of it no wider than `most`. */
function laid(role, line, most) {
  const made = shape(role, line)
  let x = 0
  const runs = made.runs.map((run) => {
    const width = run.face ? run.width : guessed(run.text), moved = x - run.x
    const at = { ...run, x, width, ...(run.face ? { glyphs: run.glyphs.map((glyph) => ({ ...glyph, x: glyph.x + moved })) } : { hangs: 'start' }) }
    x += width
    return at
  })
  const last = runs.at(-1)
  if (x > most && last && !last.face && last.width > x - most) { last.width -= x - most; x = most }
  return { line: made.line, runs, width: x }
}

const DENSITY = 288
const drawn = async (svg) => {
  const { renderSvgToPng } = await import('./render-svg.mjs')
  // (a JPEG goes into a PDF as it is: nothing for the server's own thread to unpack. In memory of its own: pdf-lib reads that from its start)
  return Uint8Array.from((await renderSvgToPng(svg, { density: DENSITY, timeoutMs: 20_000, jpeg: 92, background: '#ffffff' })).png)
}

/**
 * The writer of one paper's words. record: what is written, looked through once: only one with other letters asks for more.
 *   lines(text, { font, size, width, role: 'text' | 'strong' | 'mono' }) → [{ text, above, below, … }]: above, below: more room, in points, for a line with tall letters
 *     ours: a line of the paper's own that a name may begin, not a text somebody wrote: it starts at the left whatever that name is
 *   put(page, a line, { x, y: what it stands on, size, font, color })
 *   draws(text): whether a font here holds every letter of it      title(text): a document's title as readers show it
 *   smallPrint() → what to say of letters no font holds, or ''     await end(): once all is put
 */
export async function paperLetters(pdf, record, { draw = drawn, letters = serverLetters } = {}) {
  const holds = needsLetters(JSON.stringify(record)) ? await letters() : () => false
  const later = []
  const missing = new Set()
  const undrawable = new Set()
  const lacking = (role, text) => lettersOf(plainLine(text)).filter((letter) => letter !== ' ' && !shape(role, letter).runs[0]?.face)
    .flatMap((letter) => [...letter].filter((ch) => !UNSEEN.test(ch) && !holds(ch)))

  return {
    title: (text) => (needsLetters(text) ? plainLine(clean(text)) : pdfSafe(text)),
    draws: (text) => !String(text).match(UNDRAWABLE) && !lacking('text', text).length,
    lines(text, { font, size, width, role = 'text', ours = false }) {
      if (!needsLetters(text)) return pdfLines(text, font, size, width).map((line) => ({ text: line }))
      for (const sign of String(text).match(UNDRAWABLE) ?? []) undrawable.add(sign.codePointAt(0))
      return paragraphsOf(clean(text), (all) => all).flatMap((paragraph) => {
        for (const ch of lacking(role, paragraph)) missing.add(ch.codePointAt(0))
        const fromRight = !ours && isFromRight(paragraph)
        return wrapped(role, plainLine(paragraph), width / size).map((line) => {
          const made = laid(role, line, width / size), { up, down } = inkOf(made.runs)
          return { text: line, made, role, fromRight, above: Math.max(0, up - 1) * size, below: Math.max(0, down + 0.06 - 0.3) * size }
        })
      })
    },
    put(page, line, { x, y, size, font, color }) {
      if (!line.made) page.drawText(line.text, { x, y, size, font, color })
      else if (line.text) later.push({ page, line, x, y, size, color: hex(color) })
    },
    smallPrint() {
      const named = (all) => {
        const codes = [...all].sort((a, b) => a - b).map((code) => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`)
        return `${codes.slice(0, 40).join(', ')}${codes.length > 40 ? ` and ${codes.length - 40} more` : ''}`
      }
      return [
        missing.size ? `Where a letter above is an empty box, this server has no font for it: ${named(missing)}. The record itself holds it.` : '',
        undrawable.size ? `U+FFFD, the replacement sign, stands above for a sign that cannot be shown on paper: ${named(undrawable)}. The record itself holds it.` : '',
      ].filter(Boolean).join(' ')
    },
    async end() {
      if (!later.length) return
      const hand = pdfHand(pdf, { down: (y) => y })
      const pictures = new Map() // page → its letters no font of ours holds
      for (const { page, line, x, y, size, color } of later) {
        for (const run of line.made.runs) {
          if (run.face) { await hand.run(page, run, { size, color, left: x, y }); continue }
          if (!pictures.has(page)) pictures.set(page, [])
          pictures.get(page).push({ run, line, x: x + run.x * size, y, size, color })
          hand.say(page, run.text, { x: x + run.x * size, y, width: run.width * size, size })
        }
      }
      for (const [page, all] of pictures) {
        const left = Math.min(...all.map((one) => one.x)) - 4, right = Math.max(...all.map((one) => one.x + one.run.width * one.size)) + 4
        const foot = Math.min(...all.map((one) => one.y - one.size * 0.7)), top = Math.max(...all.map((one) => one.y + one.size * 1.4))
        const [width, height] = [Math.ceil(right - left), Math.ceil(top - foot)]
        const texts = all.map(({ run, line, x, y, size, color }) => asText(run, line.text, { role: line.role, fromRight: line.fromRight, size, color }, x - left, top - y)).join('')
        const picture = await pdf.embedJpg(await draw(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${texts}</svg>`))
        // (multiplied: its white leaves whatever stands beside it as it is)
        page.drawImage(picture, { x: left, y: top - height, width, height, blendMode: 'Multiply' })
      }
      hand.end()
    },
  }
}
