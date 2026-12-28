// The words of a page's picture, laid over it in a PDF where nobody sees them: they can be selected, searched, read
// aloud, and read by a program (a site that takes a resume). Loaded by export-pdf.mjs only for a page that has words.
// The font holds no shapes, only widths and which letter each number stands for, so every script is there at the same
// small cost and no face goes into the file.
const ONE = 500 // how wide every letter of that font is, in thousandths of its size; each run is then set to its real width
const BASE = 0.8 // where a run's letters stand, as a share of its height
// How large the font is said to be, as a share of what the letters are drawn at. A reader takes a gap for a space by this size, and
// tightly set words (a name in large bold letters) have narrow ones; its letters are that much taller, so they are marked whole.
const SAID = 0.8

const LINK = /^(?:https?|mailto|tel):/i
const RIGHT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u

/** A font of two empty letters: head, hhea, hmtx, loca, maxp and an empty glyf, which is all a PDF's reader asks of one. */
export function shapelessFont() {
  const table = (size, fill) => { const view = new DataView(new ArrayBuffer(size)); fill?.(view); return new Uint8Array(view.buffer) }
  const tables = Object.entries({
    glyf: table(4),
    head: table(54, (v) => { v.setUint32(0, 0x10000); v.setUint32(4, 0x10000); v.setUint32(12, 0x5f0f3cf5); v.setUint16(18, 1000); v.setInt16(38, -300); v.setInt16(40, ONE); v.setInt16(42, 1000); v.setUint16(46, 8); v.setInt16(48, 2) }),
    hhea: table(36, (v) => { v.setUint32(0, 0x10000); v.setInt16(4, 1000); v.setInt16(6, -300); v.setUint16(10, ONE); v.setInt16(18, 1); v.setUint16(34, 2) }),
    hmtx: table(8, (v) => { v.setUint16(0, ONE); v.setUint16(4, ONE) }),
    loca: table(6),
    maxp: table(32, (v) => { v.setUint32(0, 0x10000); v.setUint16(4, 2); v.setUint16(14, 2) }),
  })
  const start = 12 + tables.length * 16, long = (n) => (n + 3) & ~3
  const out = new Uint8Array(start + tables.reduce((sum, [, bytes]) => sum + long(bytes.length), 0)), view = new DataView(out.buffer)
  const sum = (from, size) => { let n = 0; for (let i = from; i < from + long(size); i += 4) n = (n + view.getUint32(i)) >>> 0; return n }
  view.setUint32(0, 0x10000); view.setUint16(4, tables.length); view.setUint16(6, 64); view.setUint16(8, 2); view.setUint16(10, tables.length * 16 - 64)
  let at = start, head = 0
  tables.forEach(([name, bytes], i) => {
    const entry = 12 + i * 16
    out.set(bytes, at)
    for (let c = 0; c < 4; c += 1) out[entry + c] = name.charCodeAt(c)
    view.setUint32(entry + 4, sum(at, bytes.length)); view.setUint32(entry + 8, at); view.setUint32(entry + 12, bytes.length)
    if (name === 'head') head = at
    at += long(bytes.length)
  })
  view.setUint32(head + 8, (0xb1b0afba - sum(0, out.length)) >>> 0)
  return out
}

const hex = (n) => n.toString(16).padStart(4, '0').toUpperCase()
/**
 * Letters read from the right, turned round as they lie on the page: sign by sign, as every reader turns them back so (a vowel mark
 * that stayed behind its letter would come out before it). A number in them reads left to right.
 */
const turned = (text) => Array.from(text).reverse().join('').replace(/\p{Nd}+(?:[.,:/]\p{Nd}+)*/gu, (number) => [...number].reverse().join(''))
// Words read from the right that no other letter parts, with the numbers among and after them.
const FROM_RIGHT = new RegExp(`${RIGHT.source}(?:(?:(?!\\p{L}|${RIGHT.source})[^]|${RIGHT.source})*(?:${RIGHT.source}|\\p{Nd}))?\\p{M}*`, 'gu')
/** A run as it lies on the page, left to right: how a PDF holds words that are read from the right. Those around them stay as they are. */
export const asLaid = (text) => (RIGHT.test(text) ? text.replace(FROM_RIGHT, turned) : text)

const OTHER = new RegExp(`(?!${RIGHT.source})\\p{L}`, 'u')
const BEGINS_MARKED = /^\p{M}/u
const ONLY_RIGHT = new RegExp(`${RIGHT.source}(?:(?:(?!\\p{L}|${RIGHT.source})[^]|${RIGHT.source})*${RIGHT.source})?\\p{M}*`, 'gu')
/**
 * Words read from the right with others or numbers beside them, as poppler (pdftotext, readers on Linux) is told them, or null. The
 * mark after each such stretch shows nothing: without it that reader moves the space or sign that follows to the wrong side. Nor
 * does the one before a stretch that ends in a vowel mark, which lies first on the page: without it that vowel is left behind.
 */
export function toldInBoth(text) {
  if (!RIGHT.test(text) || !(OTHER.test(text) || /\p{Nd}|\p{M}$/u.test(text))) return null
  return text.replace(ONLY_RIGHT, (stretch, at) => {
    const laid = turned(stretch)
    return `${BEGINS_MARKED.test(laid) ? '\u200f' : ''}${laid}${at + stretch.length < text.length ? '\u200e' : ''}`
  })
}

const firstLetter = (text) => /\p{L}/u.exec(text)?.[0] ?? ''
/**
 * A run that begins with words read from the right and goes on with others, or null for any other. Apple's reader (Preview, Safari) then
 * takes the whole of it from the right, a number by itself: held in that order, it gives the words back as they were written.
 */
export function fromTheRight(text) {
  if (!RIGHT.test(firstLetter(text)) || !OTHER.test(text)) return null
  const runs = []
  for (const part of text.split(/( +)/)) {
    const last = runs.at(-1), kind = RIGHT.test(part) ? 'right' : /\p{L}/u.test(part) ? 'left' : 'number'
    if (/^ *$/.test(part)) { if (last) last.after += part } else if (last?.kind === kind && kind !== 'number') { last.text += last.after + part; last.after = '' } else runs.push({ kind, text: part, after: '' })
  }
  return runs.reverse().map((run, i) => (run.kind === 'right' ? turned(run.text) : run.text) + (runs[i + 1]?.after ?? '')).join('')
}

/** Which letter each number of the font stands for, for a program that reads the file. */
export function letterTable(known) {
  const rows = [...known].map(([letter, id]) => `<${hex(id)}> <${Array.from({ length: letter.length }, (_, i) => hex(letter.charCodeAt(i))).join('')}>`)
  const blocks = []
  for (let i = 0; i < rows.length; i += 100) blocks.push(`${Math.min(100, rows.length - i)} beginbfchar\n${rows.slice(i, i + 100).join('\n')}\nendbfchar`)
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`
}

/**
 * The writer of one file's words. `lib` is pdf-lib, `pdf` its document.
 * page(sheet, height, { words, links }): words: [{ text, x, y, width, height, size, angle }] in points from the page's top left, x and y
 * a run's own top left corner before it is turned by `angle` (degrees, clockwise) about it, size the size of its letters, in the
 * order they are read; a line's runs lie from left to right, also where it is read from the right, as a PDF holds such a line;
 * links: [{ url, x, y, width, height }]. end(): the font, once every page has its words.
 */
export function wordWriter(lib, pdf) {
  const { context } = pdf, { PDFName, PDFString, PDFHexString } = lib
  const known = new Map(), ref = context.nextRef()
  const numberOf = (letter) => { if (!known.has(letter)) known.set(letter, known.size + 1); return known.get(letter) }
  const n = (value) => lib.PDFNumber.of(Math.round(value * 1000) / 1000)
  return {
    page(sheet, tall, { words = [], links = [] }) {
      const inside = (value, long) => Math.min(long - 0.5, Math.max(0.5, value)), wide = sheet.getWidth()
      const ops = []
      let next = null // where the last run ended: one that goes on from there is the same line, and is written as one
      for (const { text, x, y, width, height, size = height / 1.25, angle = 0 } of words) {
        // (the font has 65,535 numbers: a file with more different letters than that keeps the ones it has)
        const written = String(text ?? '').normalize('NFC'), right = fromTheRight(written), told = toldInBoth(written)
        const all = Array.from(right ?? asLaid(written)).filter((letter) => known.has(letter) || known.size < 65534)
        if (!all.length || ![x, y, width, height, size, angle].every(Number.isFinite) || !(width > 0 && height > 0 && size > 0)) continue
        const turn = (angle * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn), down = height * BASE
        const at = [cos, -sin, sin, cos, inside(x - sin * down, wide), inside(tall - (y + cos * down), tall)] // (a reader passes over letters that begin off the page: a word that stands on its foot is moved onto it)
        const said = size * SAID, goesOn = next && next.angle === angle && Math.hypot(at[4] - next.x, at[5] - next.y) < size / 50
        if (!goesOn) ops.push(lib.PDFOperator.of('Tm', at.map((value) => lib.PDFNumber.of(Math.round(value * 10000) / 10000))))
        if (told) ops.push(lib.PDFOperator.of('BDC', [PDFName.of('Span'), context.obj({ ActualText: PDFHexString.fromText(told) })]))
        ops.push(
          lib.PDFOperator.of('Tz', [n((width * 100000) / (all.length * ONE * said))]),
          lib.PDFOperator.of('Tf', [PDFName.of('Words'), n(said)]),
          lib.PDFOperator.of('Tj', [PDFHexString.of(all.map((letter) => hex(numberOf(letter))).join(''))]),
        )
        if (told) ops.push(lib.PDFOperator.of('EMC'))
        next = { angle, x: at[4] + cos * width, y: at[5] - sin * width }
      }
      if (ops.length) {
        sheet.node.setFontDictionary(PDFName.of('Words'), ref)
        // 3: neither filled nor drawn
        sheet.pushOperators(lib.PDFOperator.of('q'), lib.PDFOperator.of('BT'), lib.PDFOperator.of('Tr', [lib.PDFNumber.of(3)]))
        // (piece by piece: a large slate has more of them than one call takes)
        for (let i = 0; i < ops.length; i += 5000) sheet.pushOperators(...ops.slice(i, i + 5000))
        sheet.pushOperators(lib.PDFOperator.of('ET'), lib.PDFOperator.of('Q'))
      }
      for (const { url, x, y, width, height } of links) {
        if (!LINK.test(url) || ![x, y, width, height].every(Number.isFinite)) continue
        sheet.node.addAnnot(context.register(context.obj({
          Type: 'Annot', Subtype: 'Link', Rect: [x, tall - y - height, x + width, tall - y].map(n), Border: [0, 0, 0], F: 4,
          A: { Type: 'Action', S: 'URI', URI: PDFString.of(plain(url)) },
        })))
      }
    },
    end() {
      if (!known.size) return
      const file = context.register(context.flateStream(shapelessFont(), { Length1: shapelessFont().length }))
      // every number but the first is the one empty letter
      const map = new Uint8Array((known.size + 1) * 2); for (let i = 1; i <= known.size; i += 1) map[i * 2 + 1] = 1
      const name = 'AAAAAA+Words'
      const about = context.register(context.obj({ Type: 'FontDescriptor', FontName: name, Flags: 4, FontBBox: [0, -300, ONE, 1000], ItalicAngle: 0, Ascent: 1000, Descent: -300, CapHeight: 900, StemV: 80, FontFile2: file }))
      const one = context.register(context.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: name, CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }, FontDescriptor: about, DW: ONE, CIDToGIDMap: context.register(context.flateStream(map)) }))
      context.assign(ref, context.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: name, Encoding: 'Identity-H', DescendantFonts: [one], ToUnicode: context.register(context.flateStream(letterTable(known))) }))
    },
  }
}

/** An address in plain letters: what is escaped in it already stays as it is, so it opens the same place. */
const plain = (url) => url.toWellFormed().replace(/[^\x21-\x7e]|[\\()]/gu, (c) => (c.codePointAt(0) < 128 ? `%${c.codePointAt(0).toString(16).toUpperCase().padStart(2, '0')}` : encodeURIComponent(c)))
