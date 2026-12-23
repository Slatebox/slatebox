// How much a drawing comes to when it is drawn (svg-parts.mjs, the engine's own count), read from the drawing as the
// reader writes it (export-svg-sanitize.mjs). A drawing that comes to more than a browser draws at once is not taken: the
// app and the engine take the same drawings.
//
// The written drawing is read as a tree of { name, attrs, children }, words as { text }. Each declaration of a style is
// one more attribute, as a browser reads it (marker gives all three markers); text elements carry their words.
//
// MIT, runs without Meteor, on the server and in the browser (scripts/drawing-parts.test.mjs).
import { drawnParts, drawsTooMuch } from './svg-parts.mjs'

const TOKEN = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[^\s=/>]+="[^"]*")*)\s*(\/?)>|<\?[^]*?\?>|([^<]+)/y
const ATTRIBUTE = /([^\s=/>]+)="([^"]*)"/g
const ENTITY = /&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decoded = (text) => text.replace(ENTITY, (_, decimal, hex, name) => (name ? NAMED[name.toLowerCase()] : String.fromCodePoint(decimal ? +decimal : parseInt(hex, 16))))

/** A style's declarations as written, each by itself (a ; inside brackets or quotes ends none). */
export function stylePieces(css) {
  const pieces = []
  let depth = 0, quote = '', start = 0
  for (let i = 0; i <= css.length; i++) {
    const c = css[i]
    if (i === css.length || (c === ';' && !depth && !quote)) {
      pieces.push(css.slice(start, i))
      start = i + 1
    } else if (quote) {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '(') depth += 1
    else if (c === ')') depth = Math.max(0, depth - 1)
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

/** The written drawing as a tree, or null when it is not one. */
export function* drawingTree(svg) {
  const stack = []
  let root = null, k = 0
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < svg.length) {
    if ((k += 1) % 1000 === 0) yield
    const m = TOKEN.exec(svg)
    if (!m) return null
    const [, closing, name, attributes, selfClosing, text] = m
    const parent = stack[stack.length - 1]
    if (text !== undefined) {
      if (parent) parent.children.push({ text: decoded(text) })
    } else if (name && closing) {
      if (stack.pop()?.name !== name) return null
    } else if (name) {
      const attrs = []
      for (const [, key, value] of attributes.matchAll(ATTRIBUTE)) {
        const plain = decoded(value)
        attrs.push([key, plain])
        if (key === 'style') attrs.push(...declarations(plain))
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

/** Whether a written drawing comes to more than a browser draws at once (one that is not a tree does too). */
export function* drawsTooMuchOf(svg) {
  const root = yield* drawingTree(svg)
  return !root || drawsTooMuch(drawnParts(root))
}
