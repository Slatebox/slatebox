// How much a drawing comes to when it is drawn (svg-parts.mjs, the engine's own count), read from the drawing as the
// reader writes it (export-svg-sanitize.mjs). A drawing that comes to more than a browser draws at once is not taken: the
// app and the engine take the same drawings.
//
// The written drawing is read as a tree of { name, attrs, children }, words as { text }. Each declaration of a style is
// one more attribute, as a browser reads it (marker gives all three markers); text elements carry their words. at and end
// say where an element is written.
//
// MIT, runs without Meteor, on the server and in the browser (scripts/drawing-parts.test.mjs).
import { drawnParts, drawsTooMuch } from './svg-parts.mjs'
import { MOST_PARTS, budget as newBudget, markupInSteps, roughParts } from './svg-pictures.mjs'

export { MOST_PARTS, roughParts }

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

// What a count reads (svg-parts.mjs): ids, lines, links to a part, and values that point at a part or are taken over. (And
// the mark of a slate's note.)
const COUNTED = /^(?:id|d|points|data-node-id)$/
const counted = ([name, value]) => COUNTED.test(name) || (/href$/.test(name) ? value.includes('#') : /url\(|context-|inherit/i.test(value))
// The addresses of the SVG pictures a value holds (as the export's reader writes them: by themselves, or in a style's url()).
const heldIn = ([name, value]) => (/data:image\/svg/i.test(value) ? (/href$/.test(name) ? [value] : value.match(/data:image\/svg[^"')]*/gi)) : [])

/**
 * The written drawing as a tree, or null when it is not one, or holds more than most parts (each element, attribute,
 * declaration and piece of words is one). light: only what a count reads is kept, and is what most is for: a whole slate's
 * picture takes a small part of the memory, and is counted with less work. (A part's pictures: the SVG pictures it holds.)
 */
export function* drawingTree(svg, most = MOST_PARTS, light = false) {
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
      if (!parent || (light && !stack.some(({ name: tag }) => WORDS.test(tag)))) parts -= 1
      else parent.children.push({ text: decoded(text) })
    } else if (name && closing) {
      const ended = stack.pop()
      if (ended?.name !== name) return null
      ended.end = token.lastIndex
    } else if (name) {
      const attrs = [], pictures = []
      for (const [, key, value] of attributes.matchAll(ATTRIBUTE)) {
        const plain = decoded(value)
        const before = attrs.length
        attrs.push([key, plain])
        if (key === 'style') attrs.push(...declarations(plain))
        if (light) {
          const its = attrs.splice(before)
          // (a style is read by its declarations)
          for (const one of its) if (one[0] !== 'style') pictures.push(...heldIn(one))
          attrs.push(...its.filter(counted))
        }
        if ((parts += attrs.length - before) > most) return null
      }
      const part = { name, attrs, children: [], at: m.index, end: token.lastIndex, ...(pictures.length && { pictures }) }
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

/**
 * Whether a written drawing comes to more than a browser draws at once (one that is not a tree does too), with the SVG
 * pictures it holds in their addresses (svg-pictures.mjs, as the engine reads them). What was read is taken off the budget.
 */
export function* drawsTooMuchOf(svg, budget = newBudget()) {
  // (read once: the drawing and what it holds have one budget)
  if (/data:image/i.test(svg)) return yield* markupInSteps(svg, budget)
  if ((budget.parts -= roughParts(svg, budget.parts)) < 0) return true
  const root = yield* drawingTree(svg)
  return !root || drawsTooMuch(drawnParts(root, undefined, budget))
}
