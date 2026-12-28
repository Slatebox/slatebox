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
// (with the Arabic signs Unicode keeps for several alphabets: ؛ ؞ ؟ and the letter stretcher)
const RIGHT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\u061b\u061e\u061f\u0640]/u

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
const OTHER = new RegExp(`(?!${RIGHT.source})\\p{L}`, 'u')
const ARABIC = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u
const CLOSES = { ')': '(', ']': '[', '}': '{' }
/**
 * A line as it lies on the page, left to right, which is how a PDF holds it and Apple's reader (Preview, Safari) takes it: words read from
 * the right are turned round sign by sign (a vowel mark lies before its letter), numbers and other words are not, and a sign lies where the
 * alphabet beside it or the whole line puts it. This is Unicode's order (UAX 9), without the marks that ask for another one.
 * right: whether the line is read from the right; by its first letter when nobody says.
 */
export function asLaid(text, right = RIGHT.test(/\p{L}/u.exec(text)?.[0] ?? '')) {
  if (!right && !RIGHT.test(text)) return text
  const signs = Array.from(text), all = signs.length, home = right ? 'R' : 'L'
  // R, L, a number (E; A among Arabic words, which takes no sign with it), or null for a sign that goes by what is beside it
  const kinds = new Array(all).fill(null)
  let strong = home, arabic = false
  for (let i = 0; i < all; i += 1) {
    const sign = signs[i]
    if (/\p{M}/u.test(sign) && i) kinds[i] = kinds[i - 1]
    else if (RIGHT.test(sign) && !/\p{Nd}/u.test(sign)) { kinds[i] = 'R'; arabic = ARABIC.test(sign) }
    else if (/\p{L}/u.test(sign)) { kinds[i] = 'L'; arabic = false }
    else if (/\p{Nd}/u.test(sign)) kinds[i] = arabic || ARABIC.test(sign) || /[\u0660-\u0669]/.test(sign) ? 'A' : 'E'
  }
  const number = (kind) => kind === 'E' || kind === 'A'
  for (let i = 1; i < all - 1; i += 1) if (!kinds[i] && number(kinds[i - 1]) && kinds[i + 1] === kinds[i - 1] && (/[.,:/\u00a0]/.test(signs[i]) || (kinds[i - 1] === 'E' && /[-+]/.test(signs[i])))) kinds[i] = kinds[i - 1]
  // (what a number is written with: 100%, $5)
  const joins = (i, by) => { for (let k = i; k >= 0 && k < all && !kinds[k] && /[%\u2030\u00b0#\p{Sc}]/u.test(signs[k]); k += by) kinds[k] = 'E' }
  for (let i = 0; i < all; i += 1) if (kinds[i] === 'E') { joins(i - 1, -1); joins(i + 1, 1) }
  // (a number after other words is one of them)
  for (let i = 0; i < all; i += 1) if (kinds[i] === 'L' || kinds[i] === 'R') strong = kinds[i]; else if (kinds[i] === 'E' && strong === 'L') kinds[i] = 'L'
  const side = (kind) => (kind === 'L' ? 'L' : kind ? 'R' : null)
  // Brackets go together, by what stands in them (63 in one another at most, as Unicode has it).
  const open = []
  for (let i = 0, last = home; i < all && open.length < 64; i += 1) {
    if (kinds[i]) { last = side(kinds[i]); continue }
    if (/[([{]/.test(signs[i])) open.push({ i, before: last })
    else if (CLOSES[signs[i]]) {
      const at = open.findLastIndex((one) => signs[one.i] === CLOSES[signs[i]])
      if (at < 0) continue
      const [{ i: from, before }] = open.splice(at), inside = new Set()
      for (let k = from + 1; k < i; k += 1) if (kinds[k]) inside.add(side(kinds[k]))
      if (inside.size) last = kinds[from] = kinds[i] = inside.has(home) || before === home ? home : [...inside][0]
    }
  }
  // Every other sign: between two of one side it is theirs, else the line's.
  for (let i = 0; i < all; i += 1) {
    if (kinds[i]) continue
    let to = i
    while (to < all && !kinds[to]) to += 1
    const before = i ? side(kinds[i - 1]) : home, after = to < all ? side(kinds[to]) : home
    kinds.fill(before === after ? before : home, i, to)
    i = to
  }
  const levels = kinds.map((kind) => (kind === 'R' ? 1 : kind === 'L' && !right ? 0 : 2))
  for (const level of [2, 1]) for (let i = 0; i < all; i += 1) {
    if (levels[i] < level) continue
    let to = i
    while (to < all && levels[to] >= level) to += 1
    for (let a = i, b = to - 1; a < b; a += 1, b -= 1) [signs[a], signs[b]] = [signs[b], signs[a]]
    i = to
  }
  // (Apple's reader takes a line that ends in words read from the right for one of theirs: this mark, which shows nothing, says it is not)
  if (!right && strong === 'R') signs.push('\u200e')
  return signs.join('')
}

// Letters read from the right with the spaces between them, and no number or sign: some signs count as numbers for poppler. (A vowel
// mark of Hebrew is of its alphabet too: it is only ever taken as a mark, or a line of them would be tried in every way there is.)
const LETTER = `(?![\\p{Nd}\\p{M}])${RIGHT.source}\\p{M}*`
const STRETCH = new RegExp(`${LETTER}(?:\\s*${LETTER})*`, 'gu'), PLAIN = new RegExp(`^\\s*${LETTER}(?:\\s*${LETTER})*\\s*$`, 'u')
const ENDS_SURE = /[\p{L}\p{Nd}]$/u
/**
 * Words with some read from the right as poppler (pdftotext, readers on Linux) is told them, or null where the letters as they lie are
 * enough. That reader turns each stretch of such letters round by itself, and keeps the rest; on a page of mostly such words (`right`) it
 * takes the stretches from the right too. The marks between them show nothing: without them the space or sign beside a stretch goes along
 * to the wrong side, and a vowel mark that ends one, and so comes first, is left behind.
 */
export function toldInBoth(text, right = false) {
  if (!RIGHT.test(text)) return right && !ENDS_SURE.test(text) && /\S/.test(text) ? `${text}\u200e` : null
  if (PLAIN.test(text) && !/\p{M}$/u.test(text)) return null
  const out = []
  let from = 0
  for (const { 0: stretch, index } of text.matchAll(STRETCH)) {
    if (index > from) out.push(right ? `${text.slice(from, index)}\u200e` : text.slice(from, index))
    const laid = Array.from(stretch).reverse().join(''), end = index + stretch.length
    out.push(`${/^\p{M}/u.test(laid) ? '\u200f' : ''}${laid}${!right && end < text.length ? '\u200e' : ''}`)
    from = end
  }
  if (from < text.length) out.push(right ? `\u200f${text.slice(from)}\u200e` : text.slice(from))
  return right ? out.reverse().join('') : out.join('')
}

/**
 * A line's runs as they lie, from the left → { read: the line as it is read, or null for one with no words from the right, or of one run;
 * runs: what each run holds in the file }. In a line of only such words the first lies last. In one that also has others, each stretch of
 * them does, and the signs at its ends go where the line has them; where such words begin it, every word stays where the picture shows it.
 */
function lineOf(line) {
  const from = line.map((text) => RIGHT.test(text)), other = line.map((text) => OTHER.test(text))
  if (line.length < 2 || !from.includes(true)) return { read: null, runs: line.map((text) => asLaid(text)) }
  if (!other.includes(true)) return { read: line.toReversed().join(''), runs: line.map((text) => asLaid(text, true)) }
  const read = []
  for (let i = 0; i < line.length; i += 1) {
    let to = i
    if (from[i] && !other[i]) for (let k = i + 1; k < line.length && !other[k]; k += 1) if (from[k]) to = k
    read.push(...line.slice(i, to + 1).reverse())
    i = to
  }
  const said = read.join('')
  if (RIGHT.test(/\p{L}/u.exec(said)?.[0] ?? '')) return { read: said, runs: line.map((text) => asLaid(text)) }
  const signs = Array.from(asLaid(said, false))
  return { read: said, runs: line.map((text, i) => signs.splice(0, i === line.length - 1 ? signs.length : Array.from(text).length).join('')) }
}

/** Whether most of the letters of these words are read from the right. */
const mostRight = (words) => words.reduce((sum, { text }) => sum + [...String(text ?? '')].reduce((all, sign) => all + (RIGHT.test(sign) ? 1 : OTHER.test(sign) ? -1 : 0), 0), 0) > 0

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
      const ops = [], lines = []
      let next = null // where the last run ended: one that goes on from there is the same line, and is written as one
      for (const { text, x, y, width, height, size = height / 1.25, angle = 0 } of words) {
        const written = String(text ?? '').normalize('NFC')
        if (!written || ![x, y, width, height, size, angle].every(Number.isFinite) || !(width > 0 && height > 0 && size > 0)) continue
        const turn = (angle * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn), down = height * BASE
        const at = [cos, -sin, sin, cos, inside(x - sin * down, wide), inside(tall - (y + cos * down), tall)] // (a reader passes over letters that begin off the page: a word that stands on its foot is moved onto it)
        const goesOn = next && next.angle === angle && Math.hypot(at[4] - next.x, at[5] - next.y) < size / 50
        if (!goesOn) lines.push([])
        lines.at(-1).push({ written, at, width, said: size * SAID })
        next = { angle, x: at[4] + cos * width, y: at[5] - sin * width }
      }
      const right = words.length > 1 && mostRight(words) // (one name by itself says nothing of its page)
      for (const line of lines) {
        const laid = lineOf(line.map(({ written }) => written)), whole = laid.read === null ? null : toldInBoth(laid.read, right)
        const tell = (told, write) => {
          if (told) ops.push(lib.PDFOperator.of('BDC', [PDFName.of('Span'), context.obj({ ActualText: PDFHexString.fromText(told) })]))
          write()
          if (told) ops.push(lib.PDFOperator.of('EMC'))
        }
        ops.push(lib.PDFOperator.of('Tm', line[0].at.map((value) => lib.PDFNumber.of(Math.round(value * 10000) / 10000))))
        tell(whole, () => {
          for (const [i, { written, width, said }] of line.entries()) {
            // (the font has 65,535 numbers: a file with more different letters than that keeps the ones it has)
            const all = Array.from(laid.runs[i]).filter((letter) => known.has(letter) || known.size < 65534)
            if (all.length) tell(whole === null ? toldInBoth(written, right) : null, () => ops.push(
              lib.PDFOperator.of('Tz', [n((width * 100000) / (all.length * ONE * said))]),
              lib.PDFOperator.of('Tf', [PDFName.of('Words'), n(said)]),
              lib.PDFOperator.of('Tj', [PDFHexString.of(all.map((letter) => hex(numberOf(letter))).join(''))]),
            ))
          }
        })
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
