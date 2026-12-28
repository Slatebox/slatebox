// What a value in a drawing (an attribute, a style attribute, a <style> sheet) may call: a fixed list. A value whose
// calls are all on it, and that holds no escape, loads nothing from outside the drawing, whatever a browser makes of it.
// The canvas engine keeps the same rule for artwork and for what it draws (slateboxjs operations/svg-value.ts).
//
// Read once from left to right, so a long value takes no longer than its length.
//
// MIT, runs without Meteor, on the server and in the browser (scripts/svg-values.test.mjs).

const CALLS = new Set([
  // colors
  'rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'color-mix', 'light-dark',
  // transforms
  'matrix', 'matrix3d', 'translate', 'translatex', 'translatey', 'translatez', 'translate3d', 'scale', 'scalex', 'scaley', 'scalez', 'scale3d',
  'rotate', 'rotatex', 'rotatey', 'rotatez', 'rotate3d', 'skew', 'skewx', 'skewy', 'perspective',
  // filters
  'blur', 'brightness', 'contrast', 'drop-shadow', 'grayscale', 'hue-rotate', 'invert', 'opacity', 'saturate', 'sepia',
  // shapes, numbers and gradients
  'circle', 'ellipse', 'inset', 'polygon', 'path', 'rect', 'xywh', 'var', 'calc', 'min', 'max', 'clamp', 'cubic-bezier', 'steps',
  'linear-gradient', 'radial-gradient', 'conic-gradient', 'repeating-linear-gradient', 'repeating-radial-gradient', 'repeating-conic-gradient',
])
// A sheet also says a font's format, a font of the reader's own computer, and which elements a rule is for.
const SHEET_CALLS = new Set(['format', 'tech', 'local', 'not', 'is', 'where', 'lang', 'nth-child', 'nth-last-child', 'nth-of-type', 'nth-last-of-type'])

/** An element of the same drawing. The engine names patterns and gradients by UUID, which may begin with a digit. */
export const LOCAL_REF = /^#[\w.:-]+$/

// A character a function's name can hold: letters, digits, - and _, and anything outside ASCII.
const inName = (code) => (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57) || code === 45 || code === 95 || code > 127

// Far more calls than any value of a drawing makes: one with more is refused, so none takes long to look through.
const MAX_CALLS = 1e5

/** Brackets of any kind open inside each other in a value: a browser reads each in the last, and has room for only so many. */
const MAX_NESTED = 30
const CLOSES = { '(': ')', '[': ']', '{': '}' }

/** Whether a value (or a sheet) nests its brackets deeper than any drawing's: words in quotes and comments hold none. */
export function tooNested(text, most = MAX_NESTED) {
  if (!text.includes('(') && !text.includes('[') && !text.includes('{')) return false
  const open = []
  for (const [mark] of text.matchAll(/"[^"\n\r\f]*"?|'[^'\n\r\f]*'?|\/\*[^]*?(?:\*\/|$)|[()[\]{}]/g)) {
    if (Object.hasOwn(CLOSES, mark)) {
      if (open.push(CLOSES[mark]) > most) return true
    } else if (mark === open[open.length - 1]) open.pop()
  }
  return false
}

/** color-mix() calls in one value: a browser may take twice as long for each one inside another, however it is reached. */
const MAX_MIXES = 8

/**
 * Whether a value (or a style's declarations) mixes colors more often than any drawing does, or beside a custom property's
 * declaration: every value that names the property reads it again, so mixes in several of them add up.
 */
export function tooMixed(text) {
  const mixes = text.split(/mix\(/i).length - 1
  return mixes > MAX_MIXES || (mixes > 0 && /(?:^|[^(])--/.test(text))
}

/**
 * Whether a value calls only what is on the list, and holds no escape. target: which address a url() may name, as it is
 * written without its quotes (a part of the drawing, unless given). sheet: the value is a whole sheet or a style's declarations.
 */
export function loadsNothing(value, { target = (address) => LOCAL_REF.test(address), sheet = false } = {}) {
  const text = String(value)
  if (text.includes('\\') || tooNested(text) || tooMixed(text)) return false
  let from = 0
  let calls = 0
  for (let open = text.indexOf('('); open !== -1; open = text.indexOf('(', from)) {
    if ((calls += 1) > MAX_CALLS) return false
    let start = open
    while (start > from && inName(text.charCodeAt(start - 1))) start -= 1
    const name = text.slice(start, open).toLowerCase()
    from = open + 1
    if (name === 'url') {
      const close = text.indexOf(')', from)
      if (close === -1) return false
      let address = text.slice(from, close).trim()
      const quote = address[0]
      if (quote === '"' || quote === "'") {
        if (address.length < 2 || !address.endsWith(quote)) return false
        address = address.slice(1, -1).trim()
      }
      if (!target(address)) return false
      from = close + 1
    } else if (name && !CALLS.has(name) && !(sheet && SHEET_CALLS.has(name))) return false // (a bracket after no name calls nothing)
  }
  return true
}

/** The rules a sheet may open with @: a font, a condition, an animation. @import loads another sheet. */
const AT_RULE = /@(?!(?:font-face|media|supports|(?:-webkit-)?keyframes)\b)/i

/** Whether a sheet (or a style attribute) loads nothing: loadsNothing, and no @ rule but those above. */
export const sheetLoadsNothing = (css, target) => !AT_RULE.test(css) && loadsNothing(css, { target, sheet: true })

// Every bracket of a value is closed, and none closes twice.
function closed(value) {
  let depth = 0
  for (const char of value) {
    if (char === '(') depth += 1
    else if (char === ')' && --depth < 0) return false
  }
  return depth === 0
}

/**
 * A stored slate's background color or gradient, for a style or a style sheet: what was stored when it is made of plain
 * words, numbers and the calls above, each name with its bracket and each bracket closed, with no address and nothing
 * that ends a declaration; else what is given.
 */
export const plainBackground = (value, otherwise = null) =>
  typeof value === 'string' && value.length <= 1000 && /^[\w\s#%.,()/+-]*$/.test(value) && !/\w\s+\(/.test(value) && closed(value) &&
    loadsNothing(value, { target: () => false }) ? value : otherwise

/**
 * One color, as anyone may have written it (a person's in presence, a note's, a course's), for the page's own styles:
 * a hex color, a word, or a color function of numbers and words. The page's sheets take a value as it is, so what ends
 * a declaration matters as much as an address. Anything else is what is given.
 */
export const plainColor = (value, otherwise = null) =>
  typeof value === 'string' && value.length <= 100 && /^(?:#[\da-f]{3,8}|[a-z]{3,30}|(?:rgba?|hsla?|hwb|(?:ok)?lab|(?:ok)?lch|color)\([\w\s.,%/+-]*\))$/i.test(value) ? value : otherwise

/** A fill taken apart at the dashes outside brackets, each part as it is written. */
export function gradientParts(value) {
  const parts = ['']
  let depth = 0
  for (const char of value) {
    if (char === '(') depth += 1
    else if (char === ')') depth -= 1
    if (char === '-' && !depth) parts.push('')
    else parts[parts.length - 1] += char
  }
  return parts
}

/**
 * Whether a value is a fill the canvas draws as a gradient: its colors with a dash between them, and an angle before them
 * or none ("rgb(1,2,3)-#fff", "90-#fff-#000"). It is taken apart at the dashes outside brackets, and each part is a
 * color on its own (plainColor), so nothing else can stand in one.
 */
export function plainGradient(value) {
  if (typeof value !== 'string' || value.length > 500) return false
  const parts = gradientParts(value)
  if (/^\d{1,3}(?:\.\d{1,4})?$/.test(parts[0].trim())) parts.shift()
  return parts.length > 1 && parts.every((part) => plainColor(part.trim()))
}

const palettes = new WeakMap()
/** An object of colors (a course's palette) with only its plain ones; the same object answers the same one. */
export function plainColors(palette) {
  if (!palette || typeof palette !== 'object') return null
  if (!palettes.has(palette)) palettes.set(palette, Object.freeze(Object.fromEntries(Object.entries(palette).filter(([, color]) => plainColor(color)))))
  return palettes.get(palette)
}

/** A font's name, for between double quotes in a style: letters of any script, digits and the marks names have. */
export const plainFont = (value, otherwise = 'inherit') =>
  typeof value === 'string' && value.length <= 100 && /^[\p{L}\p{M}\p{N} ._&+'’-]+$/u.test(value) ? value : otherwise
/** Whether a slate is a dark one, by its background. */
export const darkBackground = (color) => {
  const hex = String(color || '').trim().replace('#', '')
  if (!/^[0-9a-f]{6}$/i.test(hex)) return false
  const n = parseInt(hex, 16)
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 128
}
