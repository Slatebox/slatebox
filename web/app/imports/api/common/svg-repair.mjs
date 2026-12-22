// A drawing that is not quite XML, made into XML: a bare &, a name of the page's (&nbsp;), an attribute with no quotes, no
// value or given twice, a tag left open, crossed or closed once too often, a DOCTYPE. People paste these and agents write
// them, and a browser draws them. What comes out is text for the reader (export-svg-sanitize.mjs), which decides what is
// kept as it does for any drawing: nothing here is trusted, and nothing is left out for what it says.
//
// Where the text itself is cut off (a quote, a comment or a tag that never ends) no repair is a guess worth making, and
// the drawing is refused (SvgSanitizeError). Read once from left to right, in steps.
//
// MIT, runs without Meteor, on the server and in the browser (scripts/svg-repair.test.mjs).
import { ELEMENTS, NAME, STEP, SvgSanitizeError, decodeAll, escapeAttribute, escapeText, inPieces, plainSpaces, readExportSvg, xmlChar } from './export-svg-sanitize.mjs'

const NAMES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', bull: '•', middot: '·', times: '×', divide: '÷', plusmn: '±', minus: '−',
  deg: '°', micro: 'µ', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾', euro: '€', pound: '£', cent: '¢', yen: '¥', sect: '§', para: '¶',
  larr: '←', uarr: '↑', rarr: '→', darr: '↓', harr: '↔', le: '≤', ge: '≥', ne: '≠', asymp: '≈', infin: '∞', sum: '∑', radic: '√', check: '✓',
  ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', shy: '\u00ad', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ',
  auml: 'ä', ouml: 'ö', uuml: 'ü', szlig: 'ß', agrave: 'à', egrave: 'è', ccedil: 'ç',
}
// eslint-disable-next-line no-control-regex
const NOT_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g

// A reference that names nothing stays the words it is.
const loose = (raw) => raw.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z][a-z0-9]{1,10}));/gi, (whole, hex, decimal, name) => {
  if (name) return Object.hasOwn(NAMES, name) ? NAMES[name] : whole
  const code = hex ? parseInt(hex, 16) : parseInt(decimal, 10)
  return xmlChar(code) ? String.fromCodePoint(code) : '\ufffd'
})

const TAGS = new Map([...ELEMENTS].map((name) => [name.toLowerCase(), name]))
// Page tags that never hold anything.
const VOID = new Set(['br', 'img', 'hr', 'input', 'meta', 'link', 'wbr', 'source', 'area', 'base', 'col', 'embed', 'track'])
// A shape holds words about itself and nothing drawn: one left open ends where the next begins.
const LEAF = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'image', 'use', 'stop'])
const WORDS = new Set(['title', 'desc'])

const DOCTYPE = /<!doctype[^>[]*(?:\[[^\]]*\]\s*)?>/iy
const COMMENT_END = /--!?>/g
const BETWEEN = /[\s/]*/y
const SPACES = /\s*/y
const ATTRIBUTE = /[^\s/>=][^\s/>=<]*/y
const UNQUOTED = /[^\s>]*/y

const cutOff = (what) => new SvgSanitizeError(`The SVG has ${what}.`)

/** The drawing as XML, in steps. */
export function* repairedSvg(source) {
  if (typeof source !== 'string' || !source.trim()) throw new SvgSanitizeError('The SVG is empty.')
  const s = yield* inPieces(source, (text) => text.replace(NOT_XML, ''))
  const n = s.length
  const done = []
  let out = []
  const open = []
  const count = new Map() // how many of each name are open
  let rootClosed = false
  const close = () => {
    const name = open.pop()
    count.set(name, count.get(name) - 1)
    out.push(`</${name}>`)
    if (!open.length) rootClosed = true
  }
  function* words(raw) {
    if (open.length && raw) out.push(yield* inPieces(yield* decodeAll(raw, loose), escapeText))
  }
  let i = 0
  let next = STEP
  while (i < n) {
    if (i > next) {
      next = i + STEP
      done.push(out.join(''))
      out = []
      yield
    }
    const lt = s.indexOf('<', i)
    yield* words(s.slice(i, lt === -1 ? n : lt))
    if (lt === -1) break
    i = lt
    if (s.startsWith('<!--', i)) {
      // (as a page reads it: "<!-->" ends at once, and "--!>" ends one too)
      const short = /^-?>/.exec(s.slice(i + 4, i + 6))
      COMMENT_END.lastIndex = i + 4
      if (!short && !COMMENT_END.exec(s)) throw cutOff('an unclosed comment')
      i = short ? i + 4 + short[0].length : COMMENT_END.lastIndex
      continue
    }
    if (s.startsWith('<![CDATA[', i)) {
      const end = s.indexOf(']]>', i + 9)
      if (end === -1) throw cutOff('an unclosed CDATA section')
      if (open.length) out.push(yield* inPieces(s.slice(i + 9, end), escapeText))
      i = end + 3
      continue
    }
    DOCTYPE.lastIndex = i
    if (DOCTYPE.test(s)) {
      i = DOCTYPE.lastIndex
      continue
    }
    if (/^<[!?]/.test(s.slice(i, i + 2)) || (s[i + 1] === '/' && !/[A-Za-z_]/.test(s[i + 2] ?? ''))) {
      const end = s.indexOf('>', i)
      if (end === -1) throw cutOff('a tag that is cut off')
      i = end + 1
      continue
    }
    const closing = s[i + 1] === '/'
    NAME.lastIndex = i + (closing ? 2 : 1)
    const written = NAME.exec(s)?.[0]
    if (!written) { // (a < in words)
      yield* words('&lt;')
      i += 1
      continue
    }
    const name = TAGS.get(written.toLowerCase()) ?? written
    let j = NAME.lastIndex
    if (closing) {
      const end = s.indexOf('>', j)
      if (end === -1) throw cutOff('a tag that is cut off')
      i = end + 1
      if (count.get(name)) while (count.get(name) && open[open.length - 1] !== name) close()
      if (count.get(name)) close()
      continue
    }
    const attributes = []
    const seen = new Set()
    let ended = false
    for (;;) {
      if (j > next) {
        next = j + STEP
        yield
      }
      BETWEEN.lastIndex = j
      const slash = BETWEEN.exec(s)[0].endsWith('/')
      j = BETWEEN.lastIndex
      if (j >= n) throw cutOff('a tag that is cut off')
      if (s[j] === '>') {
        ended ||= slash
        j += 1
        break
      }
      if (s[j] === '<') break // (its own > was forgotten)
      if (s[j] === '=') {
        j += 1
        continue
      }
      ATTRIBUTE.lastIndex = j
      const given = ATTRIBUTE.exec(s)[0]
      SPACES.lastIndex = ATTRIBUTE.lastIndex
      SPACES.exec(s)
      j = ATTRIBUTE.lastIndex
      let raw = ''
      if (s[SPACES.lastIndex] === '=') {
        SPACES.lastIndex += 1
        SPACES.exec(s)
        j = SPACES.lastIndex
        if (s[j] === '"' || s[j] === "'") {
          const end = s.indexOf(s[j], j + 1)
          if (end === -1) throw cutOff('an unclosed attribute')
          raw = s.slice(j + 1, end)
          j = end + 1
        } else {
          UNQUOTED.lastIndex = j
          raw = UNQUOTED.exec(s)[0]
          j = UNQUOTED.lastIndex
          if (raw.endsWith('/') && s[j] === '>') {
            raw = raw.slice(0, -1)
            ended = true
          }
        }
      }
      // (the first of two counts, as on a page; names are not told apart by their capitals there)
      const attribute = /[a-z]/.test(given) ? given : given.toLowerCase()
      if (seen.has(given.toLowerCase()) || !/^[A-Za-z_][\w.:-]*$/.test(given)) continue
      seen.add(given.toLowerCase())
      attributes.push(` ${attribute}="${yield* inPieces(yield* inPieces(yield* decodeAll(raw, loose), plainSpaces), escapeAttribute)}"`)
    }
    i = j
    if (VOID.has(name.toLowerCase())) continue
    if (LEAF.has(open[open.length - 1]) && ELEMENTS.has(name) && !WORDS.has(name)) close()
    if (rootClosed) throw new SvgSanitizeError('The SVG has more than one root.')
    if (!open.length && name !== 'svg') throw new SvgSanitizeError('The file is not an SVG.')
    out.push(`<${name}${attributes.join('')}${ended ? '/' : ''}>`)
    if (ended) rootClosed ||= !open.length
    else {
      open.push(name)
      count.set(name, (count.get(name) ?? 0) + 1)
    }
  }
  while (open.length) close()
  done.push(out.join(''))
  return done.join('')
}

/** readExportSvg, and once more on the drawing repaired when it is not XML as it stands. */
export function* readDrawing(svg, options) {
  try {
    return yield* readExportSvg(svg, options)
  } catch (error) {
    if (!(error instanceof SvgSanitizeError)) throw error
  }
  return yield* readExportSvg(yield* repairedSvg(svg), options)
}
