// How much a drawing comes to when it is drawn (svg-parts.mjs, the engine's own count), read from the drawing as the
// reader writes it (export-svg-sanitize.mjs). A drawing that comes to more than a browser draws at once is not taken: the
// app and the engine take the same drawings.
//
// The written drawing is read as a tree of { name, attrs, children }, words as { text }. Each declaration of a style is
// one more attribute, as a browser reads it (marker gives all three markers); text elements carry their words.
//
// MIT, runs without Meteor, on the server and in the browser (scripts/drawing-parts.test.mjs).
import { MOST_WORK, drawnParts, drawsTooMuch } from './svg-parts.mjs'

// The most parts a drawing may have: its tags, attributes, declarations and sheet rules, about ten times the busiest
// real drawing's (about 25,000). Counted roughly from its text before anything is read, and again, one by one, as its
// tree is made, so a drawing larger than that is refused before it takes any memory to speak of.
export const MOST_PARTS = 250_000

/** Its parts counted roughly from its text: each <, =, ; and { (an upper bound on what any reading of it holds); past most, most + 1. */
export function roughParts(svg, most = MOST_PARTS) {
  let n = 0
  for (const sign of ['<', '=', ';', '{']) {
    for (let at = svg.indexOf(sign); at !== -1; at = svg.indexOf(sign, at + 1)) if ((n += 1) > most) return most + 1
  }
  return n
}

const TOKEN = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[^\s=/>]+="[^"]*")*)\s*(\/?)>|<\?[^]*?\?>|([^<]+)/y
const ATTRIBUTE = /([^\s=/>]+)="([^"]*)"/g
const ENTITY = /&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decoded = (text) => text.replace(ENTITY, (_, decimal, hex, name) => (name ? NAMED[name.toLowerCase()] : String.fromCodePoint(decimal ? +decimal : parseInt(hex, 16))))

// A style's marks as a browser reads them: a comment, an address without quotes, a quoted text (a line break ends it); a
// run of letters that are none of these is one mark.
const MARKS = /\/\*[^]*?(?:\*\/|$)|url\(\s*[^\s"')][^)]*\)?|"[^"\n\r\f]*"?|'[^'\n\r\f]*'?|[^;()"'/u]+|[^]/gi

/** A style's declarations as written, each by itself, without comments (a ; inside brackets or quotes ends none). */
export function stylePieces(css) {
  const pieces = ['']
  let depth = 0
  for (const [mark] of css.matchAll(MARKS)) {
    if (mark === ';' && !depth) pieces.push('')
    else pieces[pieces.length - 1] += mark.startsWith('/*') ? ' ' : mark
    if (mark === '(') depth += 1
    else if (mark === ')') depth = Math.max(0, depth - 1)
  }
  return pieces
}

/** A style attribute's declarations, as [property, value] pairs: marker is all three markers, as a browser reads it. */
export function declarations(css) {
  const pairs = []
  for (const one of stylePieces(css)) {
    const colon = one.indexOf(':')
    if (colon <= 0) continue
    const name = one.slice(0, colon).trim().toLowerCase(), value = one.slice(colon + 1).trim()
    if (name === 'marker') pairs.push(['marker-start', value], ['marker-mid', value], ['marker-end', value])
    else if (name) pairs.push([name, value])
  }
  return pairs
}

const WORDS = /^(text|tspan|textPath)$/
function wordsOf(part) {
  let text = ''
  for (const child of part.children) text += 'text' in child ? child.text : wordsOf(child)
  if (WORDS.test(part.name)) part.textContent = text
  return text
}

/** The written drawing as a tree, or null when it is not one, or holds more than most parts (each element, attribute, declaration and piece of words is one). */
export function* drawingTree(svg, most = MOST_PARTS) {
  const stack = []
  let root = null, k = 0, parts = 0
  // its own (it waits between turns, and another drawing may be read meanwhile)
  const token = new RegExp(TOKEN.source, TOKEN.flags)
  while (token.lastIndex < svg.length) {
    if ((k += 1) % 1000 === 0) yield
    const m = token.exec(svg)
    if (!m) return null
    const [, closing, name, attributes, selfClosing, text] = m
    const parent = stack[stack.length - 1]
    if ((parts += 1) > most) return null
    if (text !== undefined) {
      if (parent) parent.children.push({ text: decoded(text) })
    } else if (name && closing) {
      if (stack.pop()?.name !== name) return null
    } else if (name) {
      const attrs = []
      for (const [, key, value] of attributes.matchAll(ATTRIBUTE)) {
        const plain = decoded(value)
        const before = attrs.length
        attrs.push([key, plain])
        if (key === 'style') attrs.push(...declarations(plain))
        if ((parts += attrs.length - before) > most) return null
      }
      const part = { name, attrs, children: [] }
      if (parent) parent.children.push(part)
      else if (root) return null
      else root = part
      if (!selfClosing) stack.push(part)
    }
  }
  if (!root || stack.length) return null
  wordsOf(root)
  return root
}

/** Whether a written drawing comes to more than a browser draws at once (one that is not a tree does too). work: what its count may do. */
export function* drawsTooMuchOf(svg, work = { left: MOST_WORK }) {
  if (roughParts(svg) > MOST_PARTS) return true
  const root = yield* drawingTree(svg)
  return !root || drawsTooMuch(drawnParts(root, undefined, work))
}
