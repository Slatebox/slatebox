// Colors as every canvas reads them. The canvas takes rgb() as three whole numbers with commas between them,
// "rgb(10, 20, 30)", and no other way: spaces between them, percentages, decimals or a fourth value stop it from drawing.
// Here such a color is written as #rrggbb, or rgba(r,g,b,a) when it is see-through: the same color to the eye. Every other
// value (a hex color, a word, rgba(), hsl(), a gradient of them, a shadow's own line of CSS) stays exactly as it is.
//
// The save makes a stored slate's colors so (server/common/plain-stored.mjs), and the applier a plan's
// (server/common/apply-readable.mjs), which open pages draw as it is.
//
// MIT, runs without Meteor, on the server and in the browser (scripts/readable-colors.test.mjs).
import { gradientParts, plainGradient } from './svg-values.mjs'

// A property that says how something looks, by its name: backgroundColor, lineColor, fillGradient, filters.
const STYLE = /colou?rs?$|gradient|shadow|cursor$|^(?:fill|stroke|filters?|font|fontFamily|background|borderStyle|borderRadius|glow)$/i
// Under one of those, a word that is not a style.
const NOT_STYLE = /name$|label$|title$|text$|url$|image$|href$|^src$|key$|^id$|ids$/i
/** What holds colors under a name of its own: a worn style's record (options.style.overrides). */
const COLORS = /^(?:bg|palette)$/

/** How a property under `name` is read, inside one read `within`: 'style', 'colors' (its colors alone are looked at), or ''. */
export function readAs(name, within = '') {
  if (NOT_STYLE.test(name)) return ''
  if (within === 'style' || STYLE.test(name)) return 'style'
  return within || (COLORS.test(name) ? 'colors' : '')
}

/** What stands in for a color that is none: white for a ground, dark gray for a line or words. */
export const colorInstead = (key) => (/background|fill/i.test(key) ? '#ffffff' : /colou?rs?$|stroke/i.test(key) ? '#333333' : undefined)

/** Whether the canvas stops at this color: it takes a value that starts so for its own form, and it is not. */
export const stopsCanvas = (color) => typeof color === 'string' && color.startsWith('rgb(') && !/rgb\(\d+,\d+,\d+\)/.test(color.replace(/\s/g, ''))

// No color or fill is longer.
const MAX_LENGTH = 4000

const NUMBER = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d{1,3})?)(%?)$/i
const between = (n, most) => Math.min(most, Math.max(0, n))

// One of the color's values, from 0 to `most` (which 100% is); null for anything else.
function amount(text, most) {
  const found = NUMBER.exec(text)
  return found ? between(found[2] ? (Number(found[1]) * most) / 100 : Number(found[1]), most) : null
}

/**
 * An rgb() color the canvas stops at, as one it draws; null when it is no color. Read as a browser reads it (which closes
 * a last bracket left open).
 */
function rewritten(color) {
  const inside = /^rgb\(([^()]*)\)?$/.exec(color.trimEnd())?.[1]
  if (inside === undefined) return null
  let values
  if (inside.includes(',')) {
    values = inside.split(',').map((text) => text.trim()) // (a slash is in no value)
    const percent = values.slice(0, 3).filter((text) => text.endsWith('%')).length
    if (values.length < 3 || values.length > 4 || (percent && percent < 3)) return null
  } else {
    const [three, alpha, more] = inside.split('/').map((text) => text.trim())
    values = three.split(/\s+/)
    if (values.length !== 3 || more !== undefined) return null
    if (alpha !== undefined) values.push(alpha)
    values = values.map((text) => (/^none$/i.test(text) ? '0' : text))
  }
  const rgb = values.slice(0, 3).map((text) => amount(text, 255))
  const alpha = values.length > 3 ? amount(values[3], 1) : 1
  if (alpha === null || rgb.includes(null)) return null
  const [r, g, b] = rgb.map(Math.round)
  const seen = Number(alpha.toFixed(3))
  return seen < 1 ? `rgba(${r},${g},${b},${seen})` : '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')
}

/**
 * A color, or a fill of colors with dashes between them, as every canvas reads it: the value itself, unless the canvas
 * would stop at it. null: it would, and the value is no color.
 */
export function readableColor(value) {
  if (!value.includes('rgb(')) return value
  // (a canvas takes a fill apart at every dash)
  if (!value.split('-', MAX_LENGTH).some(stopsCanvas)) return value
  if (value.length > MAX_LENGTH) return null
  if (!plainGradient(value)) return rewritten(value)
  const parts = gradientParts(value).map((part) => (stopsCanvas(part) ? rewritten(part) : part))
  return parts.includes(null) ? null : parts.join('-')
}

const MAX_DEPTH = 16

/**
 * The value itself, or a copy with the colors in it readable (a plan, a slate). unread(color, name): asked for what stands
 * in for one that is no color; it stays as it is when there is nothing.
 */
export function withReadableColors(value, unread = () => {}, name = '', read = '', depth = 0) {
  if (typeof value === 'string') {
    if (!read) return value
    const next = readableColor(value)
    return next ?? unread(value, name) ?? value
  }
  if (!value || typeof value !== 'object' || depth > MAX_DEPTH || ArrayBuffer.isView(value)) return value
  let copy = null
  for (const key of Object.keys(value)) {
    const inner = value[key]
    if (inner === null || (typeof inner !== 'string' && typeof inner !== 'object')) continue
    const own = Array.isArray(value) ? name : key
    const next = withReadableColors(inner, unread, own, readAs(own, read), depth + 1)
    if (next === inner) continue
    copy ??= Array.isArray(value) ? [...value] : { ...value }
    copy[key] = next
  }
  return copy ?? value
}
