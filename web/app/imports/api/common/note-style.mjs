// What the style bar shows and sends, kept apart from how it looks so it can be tested on its own.
// Every change is an ordinary slate package; the canvas page sends it through updateNode or
// updateLine (packageUp, collab.invoke, collab.send), so it is saved, shared and undoable as before.

import { olderFill } from 'slateboxjs/operations'
import { itemLink } from './tool-cards.mjs'
import { offeredFont } from './offered-font.mjs'
import { plainColor } from './svg-values.mjs'
import { citeWithPicture, hasPictureCredit } from './picture-credit.mjs'
import { mirrorKept } from './photos/photo-note.mjs'
import { isLineShape } from './drawn-line.mjs'
import { isStickyShape, STICKY_CURL, STICKY_SHAPE } from './sticky-shape.mjs'

export { isLineShape }

// ── Text size ────────────────────────────────────────────────────────────────────────────────
export const SIZES = [
  { key: 'S', size: 14, name: 'Small' },
  { key: 'M', size: 18, name: 'Medium' },
  { key: 'L', size: 28, name: 'Large' },
  { key: 'XL', size: 44, name: 'Extra large' },
]
export const MIN_SIZE = 6
export const MAX_SIZE = 400

// A size is drawn in the unit it is stored with: a number or "18px" in pixels, "14pt" in points
// (older slates' first notes are "14pt", drawn at 18.7px). The bar works in pixels.
const sizeNumber = (value) => {
  const raw = String(value ?? '').trim().toLowerCase()
  let n = typeof value === 'number' ? value : parseFloat(raw)
  if (typeof value !== 'number' && raw.endsWith('pt')) n = (n * 4) / 3
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null
}

/** Which size chip a note's font size picks: S, M, L, XL, or Custom with its number. */
export function sizeChoice(fontSize) {
  const n = sizeNumber(fontSize)
  if (n === null) return { key: null }
  const preset = SIZES.find((s) => s.size === n)
  return preset ? { key: preset.key } : { key: 'custom', size: n }
}

/** The package for a new text size, and only the size: never the text, the shape or the box. */
export function sizePackage(size) {
  const n = sizeNumber(size)
  if (n === null || n < MIN_SIZE || n > MAX_SIZE) return null
  return { type: 'onNodeTextChanged', data: { fontSize: n } }
}

// ── Fonts ────────────────────────────────────────────────────────────────────────────────────
// Served by the app itself (public/fonts, with their licences): no request leaves for a font.
export const FONTS = [
  { key: 'clean', name: 'Clean', family: 'Manrope' },
  { key: 'book', name: 'Book', family: 'Lora' },
  { key: 'typewriter', name: 'Typewriter', family: 'Courier Prime' },
  { key: 'handwritten', name: 'Handwritten', family: 'Caveat' },
]

const primaryFamily = (family) => String(family ?? '').split(',')[0].replace(/['"]/g, '').trim()

/**
 * Which font a note's family is, by its name in the bar. One of the four shows by its name (Clean ...).
 * Any other font the operations offer (offeredFont, the engine's DEFAULT_FONTS) shows as the font the canvas
 * draws: a note made through the API or MCP holds 'Arial, sans-serif' and reads "Arial", with its own key
 * (offered:Arial) so a selection of Arial and Roboto notes reads as mixed. Anything else is "Other: <name>".
 */
export function fontChoice(family) {
  const primary = primaryFamily(family)
  if (!primary) return { key: 'clean', name: 'Clean' }
  const font = FONTS.find((f) => f.family.toLowerCase() === primary.toLowerCase())
  if (font) return { key: font.key, name: font.name }
  const offered = offeredFont(family)
  return offered ? { key: `offered:${offered}`, name: offered } : { key: 'other', name: `Other: ${primary}` }
}

/** The offered font a bar key names beyond the four (offered:Arial), else undefined. */
export function offeredKeyFont(key) {
  return typeof key === 'string' && key.startsWith('offered:') ? offeredFont(key.slice('offered:'.length)) : undefined
}

export function fontPackage(key) {
  const family = FONTS.find((f) => f.key === key)?.family ?? offeredKeyFont(key)
  return family ? { type: 'onNodeTextChanged', data: { fontFamily: family } } : null
}

export function boldPackage(on) {
  return { type: 'onNodeTextChanged', data: { fontWeight: on ? 'bold' : 'normal' } }
}

// The engine's own words (its operations accept only these; it draws anything else in the centre).
export const ALIGN_ACROSS = ['left', 'middle', 'right']
export const ALIGN_UP_DOWN = ['top', 'middle', 'bottom']

// Up over the curl and a little to the right of it: the engine shrinks a long word to the note's width less 12 and
// starts it 5 from the left, so past 2 its last letter would touch the right edge.
const CLEAR_OF_CURL = { x: 2, y: -9 }
export function alignPackage({ x, y } = {}, options = {}) {
  const data = {}
  if (ALIGN_ACROSS.includes(x)) data.textXAlign = x
  if (ALIGN_UP_DOWN.includes(y)) data.textYAlign = y
  // A sticky note's lower left corner is curled up: words sent there stand clear of it, and go back when sent elsewhere.
  const at = options.textOffset || {}
  const moved = at.x === CLEAR_OF_CURL.x && at.y === CLEAR_OF_CURL.y
  if (isStickyShape(options) && (moved || !(at.x || at.y))) {
    const corner = (data.textXAlign || options.textXAlign) === 'left' && (data.textYAlign || options.textYAlign) === 'bottom'
    if (corner !== moved) data.textOffset = corner ? { ...CLEAR_OF_CURL } : { x: 0, y: 0 }
  }
  return Object.keys(data).length ? { type: 'onNodeTextChanged', data } : null
}

// ── Colours ──────────────────────────────────────────────────────────────────────────────────
// Fills chosen so a note's text stays easy to read; the last three are dark, for white text.
export const DEFAULT_SWATCHES = [
  { name: 'Mint', colour: '#d4e9e2' }, { name: 'Butter', colour: '#fbdfac' }, { name: 'Lilac', colour: '#dcdcf3' },
  { name: 'Sky', colour: '#dceaf3' }, { name: 'Blush', colour: '#f0d6dc' }, { name: 'White', colour: '#ffffff' },
  { name: 'Sage', colour: '#cfe0c3' }, { name: 'Lemon', colour: '#fdeea6' }, { name: 'Peach', colour: '#f6c4b0' },
  { name: 'Stone', colour: '#e5e3de' }, { name: 'Leaf', colour: '#8bb174' }, { name: 'Forest', colour: '#24493a' },
  { name: 'Ink', colour: '#1f2a2a' },
]
export const DARK_TEXT = '#1b1f1d'
export const LIGHT_TEXT = '#ffffff'

const NAMED = { white: '#ffffff', black: '#000000', transparent: '#ffffff' }

/** A colour as #rrggbb (lower case), or null when it cannot be read. */
export function toHex(colour) {
  if (colour == null) return null
  const c = String(colour).trim().toLowerCase()
  if (NAMED[c]) return NAMED[c]
  let m = /^#([0-9a-f]{3})$/.exec(c)
  if (m) return '#' + m[1].split('').map((d) => d + d).join('')
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(c)
  if (m) return '#' + m[1]
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(c)
  if (m) return '#' + [m[1], m[2], m[3]].map((v) => Math.min(255, Number(v)).toString(16).padStart(2, '0')).join('')
  return null
}

const luminance = (hex) => {
  const h = toHex(hex)
  if (!h) return 1
  const ch = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/**
 * A colour's name for a screen reader and a tooltip: the default swatch's own name, or words
 * for its shade and hue ("light orange", "dark green"), never a hex code.
 */
export function colourName(colour) {
  const hex = toHex(colour)
  if (!hex) return 'Color'
  const known = [...DEFAULT_SWATCHES, ...LINE_SWATCHES].find((s) => s.colour === hex)
  if (known) return known.name
  const [r, g, b] = toRgb(hex).map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const light = (max + min) / 2
  const sat = max === min ? 0 : light > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min)
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1)
  if (sat < 0.12 || max - min < 0.06) {
    if (light > 0.95) return 'White'
    if (light < 0.08) return 'Black'
    return cap(light > 0.7 ? 'light gray' : light < 0.3 ? 'dark gray' : 'gray')
  }
  let hue = 0
  if (max === r) hue = ((g - b) / (max - min)) % 6
  else if (max === g) hue = (b - r) / (max - min) + 2
  else hue = (r - g) / (max - min) + 4
  hue = (hue * 60 + 360) % 360
  const names = [[15, 'red'], [40, 'orange'], [68, 'yellow'], [160, 'green'], [195, 'teal'], [255, 'blue'], [290, 'purple'], [335, 'pink'], [361, 'red']]
  let name = names.find(([end]) => hue < end)[1]
  if (name === 'orange' && light < 0.4) name = 'brown'
  const shade = light > 0.78 ? 'pale ' : light > 0.62 ? 'light ' : light < 0.3 ? 'dark ' : ''
  return cap(shade + name)
}

/** Colours for lines: dark enough to show as a line on a light canvas (3:1 or more on white). */
export const LINE_SWATCHES = [
  { name: 'Charcoal', colour: '#3d4543' }, { name: 'Gray', colour: '#6b7370' }, { name: 'Forest', colour: '#24493a' },
  { name: 'Green', colour: '#2e7d32' }, { name: 'Teal', colour: '#00796b' }, { name: 'Blue', colour: '#1565c0' },
  { name: 'Indigo', colour: '#3949ab' }, { name: 'Purple', colour: '#7b1fa2' }, { name: 'Red', colour: '#c62828' },
  { name: 'Orange', colour: '#c25100' }, { name: 'Brown', colour: '#795548' },
]

/** A note's fill: every colour of an older gradient ("#a-#b", "90-#a-#b"), and the one shown on the swatch. */
export function fillOf(options = {}) {
  const { stops } = olderFill(String(options.backgroundColor || '#ffffff'))
  const colours = (stops.length ? stops : [{ color: '#ffffff' }]).map(({ color }) => toHex(color) ?? plainColor(color, '#ffffff'))
  return { colours, colour: colours[colours.length - 1] }
}

/** Text Auto: dark or white, whichever is easier to read on the fill. */
export function autoTextColour(fill) {
  return contrast(LIGHT_TEXT, fill) > contrast(DARK_TEXT, fill) ? LIGHT_TEXT : DARK_TEXT
}

/**
 * Whether a note's text colour is Auto: none was set, or it is plain dark or plain white (the
 * two colours Auto chooses between, as notes made before Auto existed have them). A colour a
 * person picked (red, a brand green) is theirs and is kept.
 */
export function isAutoText(options = {}) {
  const text = toHex(options.fontColor ?? options.foregroundColor)
  if (!text) return true
  const l = luminance(text)
  return l >= 0.9 || l <= 0.02
}

/** A new fill. A note on Auto text gets the readable text colour with it. */
export function fillPackages(options, colour, opacity = 1) {
  const pkgs = [{ type: 'onNodeColorChanged', data: { color: colour, opacity } }]
  if (isAutoText(options)) {
    const next = autoTextColour(colour)
    // Sent unless the text is already exactly that colour (a faded white from an old note becomes plain white).
    if (next !== (options.fontColor ?? options.foregroundColor) || (options.textOpacity ?? 1) !== 1) {
      pkgs.push({ type: 'onNodeTextChanged', data: { fontColor: next, textOpacity: 1 } })
    }
  }
  return pkgs
}

export function textColourPackage(colour, options = {}, opacity = 1) {
  if (colour === 'auto') {
    return { type: 'onNodeTextChanged', data: { fontColor: autoTextColour(fillOf(options).colour), textOpacity: 1 } }
  }
  return { type: 'onNodeTextChanged', data: { fontColor: colour, textOpacity: opacity } }
}

export const BORDER_WIDTHS = [
  { key: 'none', name: 'None', width: 0 },
  { key: 'thin', name: 'Thin', width: 1 },
  { key: 'medium', name: 'Medium', width: 3 },
  { key: 'thick', name: 'Thick', width: 6 },
]
export const BORDER_STYLES = [
  { key: 'solid', name: 'Solid', value: null },
  { key: 'dashed', name: 'Dashed', value: '-' },
  { key: 'dotted', name: 'Dotted', value: '.' },
]

/** Border changes, one package per property: colour and opacity never overwrite each other. */
export function borderPackages({ colour, opacity, width, style } = {}) {
  const pkg = (prop, val) => ({ type: 'onNodeBorderPropertiesChanged', data: { prop, val } })
  const out = []
  if (colour !== undefined) out.push(pkg('borderColor', colour))
  if (opacity !== undefined) out.push(pkg('borderOpacity', opacity))
  if (width !== undefined) {
    const w = BORDER_WIDTHS.find((b) => b.key === width)?.width ?? (Number.isFinite(width) ? width : null)
    if (w !== null) out.push(pkg('borderWidth', w))
  }
  if (style !== undefined) {
    const s = BORDER_STYLES.find((b) => b.key === style)
    if (s) out.push(pkg('borderStyle', s.value))
  }
  return out
}

export const borderWidthKey = (w) => {
  const n = Number(w ?? undefined)
  if (!Number.isFinite(n)) return 'thin'
  if (n <= 0) return 'none'
  return n >= 5 ? 'thick' : n >= 2 ? 'medium' : 'thin'
}
/** Whether a note shows no border: it has no width, or it cannot be seen. */
export const isBorderless = (options = {}) => borderWidthKey(options.borderWidth) === 'none' || Number(options.borderOpacity ?? 1) <= 0

/**
 * A border change for one note. On a note that shows no border, choosing a thickness, a line or a color brings one back
 * at once: it can be seen again (a sticky note's is hidden twice, no width and no opacity), thin unless a thickness was
 * chosen, in a color that stands off the note's fill unless a color was. "None" only takes the width away, so the
 * border's color and line are there when it comes back. A line shape is drawn by its border alone: it keeps it.
 */
export function borderChange(options = {}, change = {}) {
  if (change.width === 'none' && isLineShape(options)) return []
  if (change.width === 'none' || !isBorderless(options)) return borderPackages(change)
  const colour = change.colour ?? (contrast(toHex(options.borderColor) ?? '#cccccc', fillOf(options).colour) >= 1.6 ? undefined : autoTextColour(fillOf(options).colour))
  const width = change.width ?? (borderWidthKey(options.borderWidth) === 'none' ? 'thin' : undefined)
  return borderPackages({ ...change, colour, width, opacity: change.opacity ?? 1 })
}
/** The thicknesses these notes are offered: no None where every one is a line shape. */
export const borderWidthsFor = (nodes) => (nodes.length && nodes.every((n) => isLineShape(opts(n))) ? BORDER_WIDTHS.filter((w) => w.key !== 'none') : BORDER_WIDTHS)
export const borderStyleKey = (s) => (s === '-' || s === '--.' ? 'dashed' : s === '.' ? 'dotted' : 'solid')

/** Recent colours for a slate: newest first, no repeats, at most seven. */
export function recentColoursAfter(list, colour) {
  const c = toHex(colour) ?? colour
  return [c, ...(list || []).filter((x) => x !== c)].slice(0, 7)
}

// The shadows a note is most often given, where its border is chosen; every other effect is in More.
export const NOTE_SHADOWS = [
  { key: '', name: 'None' },
  { key: 'postItNote', name: 'Sticky note' },
  { key: 'dropShadow', name: 'Soft' },
]

// ── Effects ──────────────────────────────────────────────────────────────────────────────────
const EFFECT_NAMES = { dropShadow: 'Shadow', blur: 'Blur', outline: 'Outline', postItNote: 'Sticky note', pencil: 'Pencil' }
export function effectName(id) {
  if (!id || id === 'none' || id === 'None') return 'None'
  return (Object.hasOwn(EFFECT_NAMES, id) && EFFECT_NAMES[id]) || String(id).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())
}
export const effectId = (id) => (!id || id === 'none' || id === 'None' ? '' : id)

/** An effect for the note's shape ('vect') or text ('text'). "None" clears it: the id is empty. */
export function effectPackage(target, id) {
  return { type: 'onNodeEffectChanged', data: { filter: { apply: target === 'text' ? 'text' : 'vect', id: effectId(id) } } }
}
/** Every effect and animation that is on, in words (the Effects and animation row's value). */
export function effectsSummary(options = {}, animations = {}) {
  const animName = (id) => (Object.hasOwn(animations, id) && animations[id]?.display) || effectName(id)
  const parts = []
  if (options.filters?.vect) parts.push(effectName(options.filters.vect))
  if (options.animations?.vect) parts.push(animName(options.animations.vect))
  if (options.filters?.text) parts.push(`text ${effectName(options.filters.text)}`)
  if (options.animations?.text) parts.push(`text ${animName(options.animations.text)}`)
  return parts.length ? parts.join(', ') : 'None'
}

export function animationPackage(target, id) {
  return { type: 'onNodeEffectChanged', data: { filter: { apply: target === 'text' ? 'text' : 'vect', isAnimation: true, id: effectId(id) } } }
}

// ── Shape, picture, link, lock, order ────────────────────────────────────────────────────────
/**
 * The Line shape. A straight line has no height of its own, and a box with no height is not drawn at all, nor is a
 * filter on one: so the line is an outline across the middle of a box LINE_HEIGHT high (the engine draws an outline
 * with no height in a 100 by 60 frame, whose middle is 30), as thick as its border at any size, with no note effect.
 * It has no paper to fill, and its color reads on the light canvas and on the dark one.
 */
export const LINE_PATH = 'M0,30 L100,30'
export const LINE_HEIGHT = 24
export const LINE_COLOR = '#6b7773'
const LINE_OUTLINE = Object.freeze({ shape: 'custom', vectorPath: LINE_PATH, fillRule: 'nonzero' })

/** A new line's own options. `last`: the slate's last line, whose color, thickness and dashes the next one takes. */
export function lineLook(last = {}) {
  return {
    ...LINE_OUTLINE, height: LINE_HEIGHT, backgroundColor: 'transparent', opacity: 1,
    borderWidth: Number(last.borderWidth) > 0 ? last.borderWidth : 3,
    borderColor: last.borderColor || LINE_COLOR,
    borderOpacity: Number(last.borderOpacity) > 0 ? last.borderOpacity : 1,
    ...(last.borderStyle && { borderStyle: last.borderStyle }),
  }
}

/** What a note wears that the Line shape takes away: kept on the note (the engine keeps what comes with a shape). */
const beforeLine = (o) => ({
  borderWidth: o.borderWidth ?? 1, borderColor: o.borderColor ?? '#cccccc', borderOpacity: o.borderOpacity ?? 1, borderStyle: o.borderStyle ?? null,
  effect: effectId(o.filters?.vect),
})
/**
 * A note given another shape than Line gets back what it wore before it was one: its effect, and its border unless
 * somebody changed the line's since. A line from the + menu wore nothing before: its border is all there is to see of it.
 * → { look, packages, data } or null where there is nothing to give back; `data` goes with the shape change.
 */
function afterLine(options) {
  const had = options.beforeLine
  if (!had || !isLineShape(options)) return null
  const untouched = options.borderWidth === 3 && options.borderColor === LINE_COLOR && options.borderOpacity === 1
  const effect = effectId(options.filters?.vect) || had.effect
  const { borderWidth, borderColor, borderOpacity, borderStyle } = untouched ? had : options
  const look = { ...options, shape: undefined, vectorPath: undefined, borderWidth, borderColor, borderOpacity, borderStyle, filters: { ...options.filters, vect: effect || null } }
  const packages = Object.entries(untouched ? { borderColor, borderOpacity, borderWidth, borderStyle } : {})
    .map(([prop, val]) => ({ type: 'onNodeBorderPropertiesChanged', data: { prop, val } }))
  if (effect !== effectId(options.filters?.vect)) packages.push(effectPackage('vect', effect))
  return { look, packages, data: { beforeLine: null } }
}

/** A shape change: the path and its size; the line shape also gets a border that shows, and loses the note's effect. */
export function shapePackage({ path, hint, width, height }, options = {}) {
  const out = []
  if (options.opacity === 0) out.push({ type: 'onNodeColorChanged', data: { opacity: 1, color: options.backgroundColor } })
  if (hint === 'line') {
    out.push({ type: 'onNodeShapeChanged', data: { ...LINE_OUTLINE, hint, width, height: LINE_HEIGHT, ...(!isLineShape(options) && { beforeLine: beforeLine(options) }) } })
    out.push({ type: 'onNodeBorderPropertiesChanged', data: { prop: 'borderWidth', val: 3 } })
    out.push({ type: 'onNodeBorderPropertiesChanged', data: { prop: 'borderColor', val: LINE_COLOR } })
    out.push({ type: 'onNodeBorderPropertiesChanged', data: { prop: 'borderOpacity', val: 1 } })
    if (options.filters?.vect) out.push(effectPackage('vect', 'none'))
    return out
  }
  const back = afterLine(options)
  out.push({ type: 'onNodeShapeChanged', data: { shape: path, hint, width, height, ...back?.data } }, ...(back?.packages ?? []))
  return out
}

/**
 * The sticky note's shape on a note, at the size it has: the outline by its name (sticky-shape.mjs), so its curl keeps
 * its size when the note is resized, and the post-it shadow when the note wears no effect.
 */
export function stickyShapePackages(options = {}) {
  const out = []
  if (options.opacity === 0) out.push({ type: 'onNodeColorChanged', data: { opacity: 1, color: options.backgroundColor } })
  const back = afterLine(options)
  const size = Number(options.width) > 0 && Number(options.height) > 0 ? { width: options.width, height: options.height } : {}
  out.push({ type: 'onNodeShapeChanged', data: { shape: STICKY_SHAPE, hint: STICKY_SHAPE, vectorPath: STICKY_CURL, ...size, ...back?.data } }, ...(back?.packages ?? []))
  if (!effectId((back?.look ?? options).filters?.vect)) out.push(effectPackage('vect', 'postItNote'))
  return out
}

// ── A new icon ───────────────────────────────────────────────────────────────────────────────
// An icon or a custom shape is often made of thin lines: without an outline there is little of it to see, and the
// default note's look has none (a sticky note: border None, its shadow). So a new one is given the outline its list
// shows, unless a border was chosen. The list paints itself from the same look (iconPaint), so the two cannot differ.
const ICON_BORDER = 2
const ICON_DARK = '#333'
const ICON_LIGHT = '#fff'
const STICKY_SHADOW = 'postItNote'

/** Dark on a light fill, light on a dark one: whatever the slate's color, the fill or the outline stands off it. */
const iconBorder = (fill) => {
  const c = toHex(fill)
  return c && contrast(ICON_LIGHT, c) > contrast(ICON_DARK, c) ? ICON_LIGHT : ICON_DARK
}
const withoutShadow = (options) => (options.filters?.vect === STICKY_SHADOW ? { ...options, filters: { ...options.filters, vect: null } } : options)
const outlined = (options) => ({ ...withoutShadow(options), borderWidth: ICON_BORDER, borderColor: iconBorder(options.backgroundColor), borderOpacity: 1 })
/** Whether an icon's outline is the one it was given here (nobody has changed it): it says nothing about other notes. */
export const hasIconOutline = (options) => options?.shape === 'custom' && options.borderWidth === ICON_BORDER
  && (options.borderColor === ICON_DARK || options.borderColor === ICON_LIGHT)

/**
 * The look of a new icon, from the look a new note takes here (addNote.js noteBase). A border somebody gave the notes is
 * kept, and None on an icon; any other effect than the sticky note's own shadow too.
 */
export function newIconLook(base = {}) {
  if (hasIconOutline(base)) return outlined(base) // (its fill may have changed since)
  const icon = base.shape === 'custom'
  if (Number(base.borderWidth) > 0) return icon ? base : withoutShadow(base)
  const none = icon && base.borderWidth !== undefined && base.filters?.vect !== STICKY_SHADOW
  return none ? base : outlined(base)
}

/** A note's look once it is given a custom shape: an untouched sticky note gets the outline, any other keeps its own. */
export function shapedLook(options = {}) {
  const untouched = options.shape !== 'custom' && options.filters?.vect === STICKY_SHADOW && options.borderWidth !== undefined && !(Number(options.borderWidth) > 0)
  return untouched ? outlined(options) : options
}

/** The fill and the outline the lists of icons and shapes are painted with. */
export const iconPaint = (look = {}) => ({ fill: look.backgroundColor, stroke: Number(look.borderWidth ?? 1) > 0 && look.borderOpacity !== 0 ? look.borderColor || ICON_DARK : 'none' })

/**
 * A custom shape (one path from slateboxjs/shapes: { name, d, fillRule, aspect, textBox, id? }) on
 * one note. keepProportions sizes the note from its own width and the shape's proportions, so a
 * mixed selection keeps each note's width.
 */
export function customShapePackage(shape, options = {}, { keepProportions = true } = {}) {
  const out = []
  if (options.opacity === 0) out.push({ type: 'onNodeColorChanged', data: { opacity: 1, color: options.backgroundColor } })
  const back = afterLine(options)
  const width = Number(options.width) || 180
  const aspect = Math.min(10, Math.max(0.1, Number(shape.aspect) || 1))
  const height = keepProportions ? Math.max(20, Math.round(width / aspect)) : Number(options.height) || Math.round(width / aspect)
  out.push({
    type: 'onNodeShapeChanged',
    data: {
      shape: 'custom',
      hint: 'custom',
      vectorPath: shape.d,
      fillRule: shape.fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
      textBox: shape.textBox ?? null,
      shapeRef: shape.id ? { id: shape.id, name: shape.name } : { name: shape.name },
      width,
      height,
      ...back?.data,
    },
  }, ...(back?.packages ?? []))
  const worn = back?.look ?? options
  const look = shapedLook(worn)
  if (look !== worn) {
    out.push(...borderPackages({ colour: look.borderColor, opacity: look.borderOpacity, width: look.borderWidth }), effectPackage('vect', 'none'))
  }
  return out
}

/** A picture from a search result, or none (clears it). */
export function imagePackage(item) {
  if (!item?.link) return { type: 'onNodeImageChanged', data: { img: null } }
  return { type: 'onNodeImageChanged', data: { img: item.link, w: item.image?.width, h: item.image?.height } }
}

/**
 * A picture picked for one note (options: the note's). A note that carries artwork (options.artwork: an infographic's
 * hero art, a drawn illustration) is drawn as its artwork whenever it has one, over any picture, so picking a picture
 * takes the artwork off first (onNodeArtworkChanged with none, the engine's own way to take it off, saved and shared
 * like every edit; Undo puts it back): the note then shows the picture, also after a reload. Removing a picture leaves
 * the artwork alone. A picture from the open collections brings its credit and license, kept on the note (picture-credit.mjs),
 * and any other picture, or none, takes the one before's off. (TEST v2.15.0 walk: More > Picture on ig-1-hero--art-0 set options.image, the art stayed.)
 */
export function picturePackages(item, options = {}) {
  const packages = [imagePackage(item)]
  const imageCrop = item?.link ? mirrorKept(options, item.image) : null, more = {
    ...((item?.credit || hasPictureCredit(options)) && { cite: citeWithPicture(options?.cite, item?.link, item?.link ? item.credit : null) }), ...(imageCrop && { imageCrop }),
  }
  if (Object.keys(more).length) packages.push({ type: 'onNodeOptionsChanged', data: { options: more } })
  if (!item?.link || !options?.artwork) return packages
  return [{ type: 'onNodeArtworkChanged', data: { svgContent: null, artwork: null } }, ...packages]
}

/** The picture a generation answered with, or null for an error answer or none at all. */
export function imageFromGeneration(res) {
  const first = Array.isArray(res) ? res[0] : null
  return typeof first === 'string' && first ? first : null
}

/** What the page says when there is none: the server's own sentences, which say what to do next and give no advice about the words
 *  but where the words were refused. An error without any for a person (a dropped connection, a fault of ours) gets these. */
export function pictureFailedWords(failed) {
  const words = String(failed?.reason || (failed instanceof Error ? '' : failed?.message) || '').trim()
  return words && words !== 'Internal server error' ? words.replace(/([^.!?])$/, '$1.') : 'The picture could not be made. Try again in a minute.'
}

export function linkPackage(url, { remove = false } = {}) {
  if (remove) return { pkg: { type: 'onNodeLinkRemoved', data: {} } }
  const address = String(url ?? '').trim()
  if (!address) return { error: 'Type a web address, starting with https://.' }
  if (!/^https?:\/\/\S+$/i.test(address)) return { error: 'A link must start with http:// or https://.' }
  return { pkg: { type: 'onNodeLinkAdded', data: { link: { show: true, type: 'url', data: address } } } }
}

// What a locked note still takes: unlocking, locking and its order. Anything else (a colour, a
// size) is dropped, even from a bar that has not yet heard that someone else locked it.
const ON_LOCKED = new Set(['onNodeLocked', 'onNodeUnlocked', 'onNodeToFront', 'onNodeToBack'])
export function forNote(options = {}, pkgs = []) {
  return options.isLocked ? pkgs.filter((p) => ON_LOCKED.has(p?.type)) : pkgs
}

export const lockPackage = (on) => ({ type: on ? 'onNodeLocked' : 'onNodeUnlocked', data: {} })
export const orderPackage = (where) => ({ type: where === 'back' ? 'onNodeToBack' : 'onNodeToFront', data: {} })

// ── Several notes ───────────────────────────────────────────────────────────────────────────
/** One value shared by all, or mixed. */
export function shared(values) {
  if (!values.length) return { value: undefined, mixed: false }
  const first = JSON.stringify(values[0])
  return values.every((v) => JSON.stringify(v) === first) ? { value: values[0], mixed: false } : { value: undefined, mixed: true }
}

const opts = (n) => n?.options ?? n ?? {}

/** Each setting of the selection: shared, or mixed. */
export function selectionStyle(nodes) {
  const list = nodes.map(opts)
  const pick = (fn) => shared(list.map(fn))
  return {
    fill: pick((o) => fillOf(o).colour),
    // A note that shows no border has the thickness None, and no color or line: nothing is drawn in either.
    border: pick((o) => (isBorderless(o) ? null : toHex(o.borderColor) ?? plainColor(o.borderColor))),
    borderWidth: pick((o) => (isBorderless(o) ? 'none' : borderWidthKey(o.borderWidth))),
    borderStyle: pick((o) => (isBorderless(o) ? null : borderStyleKey(o.borderStyle))),
    effect: pick((o) => effectId(o.filters?.vect)),
    textColour: pick((o) => (isAutoText(o) ? 'auto' : toHex(o.fontColor ?? o.foregroundColor))),
    size: pick((o) => sizeNumber(o.fontSize)),
    font: pick((o) => fontChoice(o.fontFamily).key),
    bold: pick((o) => o.fontWeight === 'bold'),
    // A note made with the engine's default holds "center", drawn the same as "middle".
    alignX: pick((o) => (ALIGN_ACROSS.includes(o.textXAlign) ? o.textXAlign : 'middle')),
    alignY: pick((o) => o.textYAlign || 'middle'),
    locked: pick((o) => Boolean(o.isLocked)),
  }
}

const tab = (list, flag) => list.every((o) => o[flag] !== false)

/**
 * Which bar controls the selection gets. A hidden tab (showXTab) takes its whole control with it.
 * Templates set those flags; chat and exec set them as the operations key hiddenControls.
 */
export function barControls(nodes) {
  const list = nodes.map(opts)
  const one = list.length === 1
  const colour = tab(list, 'showColorTab')
  const text = tab(list, 'showTextTab')
  return {
    fill: colour,
    border: colour,
    textColour: text,
    sizes: text,
    align: text,
    shape: one && tab(list, 'showShapeTab'),
    effect: tab(list, 'showEffectTab'),
    ask: tab(list, 'showAITab'),
    // The bar never holds a text box: text is typed on the note itself.
    text: false,
  }
}

/**
 * What stays open once the bar's controls change under it (exec hid one, someone locked the
 * note): a popover or sheet whose button is gone closes, and a More detail panel whose row is
 * gone goes back to the rows. `rows` are the keys moreRows gives the note.
 */
export function panelsStillShown({ open = null, colourTab = 'fill', moreView = null, phoneSheet } = {}, show, rows = [], locked = false) {
  const colourShown = { fill: show.fill, border: show.border, text: show.textColour }[colourTab]
  const popShown = {
    colour: !locked && colourShown,
    size: !locked && show.sizes,
    align: !locked && show.align,
    shape: !locked && show.shape,
  }
  const keep = (key) => key === null || !(key in popShown) || Boolean(popShown[key])
  // A locked note's More keeps Locked and Order (the rest are actions, not panels).
  const viewShown = moreView !== null && rows.includes(moreView) && (!locked || moreView === 'order')
  const out = { open: keep(open) ? open : null, moreView: viewShown ? moreView : null }
  if (phoneSheet !== undefined) {
    const sheetShown = {
      colour: !locked && (show.fill || show.border || show.textColour),
      style: !locked && (show.sizes || show.shape),
    }
    out.phoneSheet = phoneSheet === null || !(phoneSheet in sheetShown) || sheetShown[phoneSheet] ? phoneSheet : null
  }
  return out
}

/** The rows of More, each with its current value. */
export function moreRows(nodes, { copiedStyle = null, template = false, phone = false, animations = {}, security = false, infographic = false, solid = false, cutOut = null } = {}) {
  const list = nodes.map(opts)
  const one = list.length === 1
  const style = selectionStyle(list)
  const rows = []
  const textShown = tab(list, 'showTextTab')
  // On a phone the bar has no room for the line tool's button, so it leads More.
  if (phone && one) rows.push({ key: 'line', label: 'Draw a line', value: 'To a note or anywhere' })
  if (phone && tab(list, 'showColorTab')) {
    rows.push({ key: 'border', label: 'Border', value: style.borderWidth.value === 'none' ? 'None' : style.borderWidth.mixed || style.borderStyle.mixed ? 'Mixed'
      : `${BORDER_WIDTHS.find((b) => b.key === style.borderWidth.value)?.name}, ${style.borderStyle.value}` })
  }
  if (phone && textShown) {
    const names = { left: 'Left', middle: 'Center', right: 'Right' }
    rows.push({ key: 'alignment', label: 'Alignment', value: style.alignX.mixed ? 'Mixed' : names[style.alignX.value] })
  }
  if (textShown) {
    const font = style.font.mixed ? 'Mixed' : fontChoice(list[0].fontFamily).name
    rows.push({ key: 'font', label: 'Font', value: font + (style.bold.value ? ', bold' : '') })
  }
  if (one && tab(list, 'showImageTab')) rows.push({ key: 'picture', label: 'Picture', value: list[0].image ? 'Set' : 'None' })
  // Take a photo's background away (cutOut: this photo's words for it, or nothing where it cannot be: design/cutout.mjs cutOutValue).
  if (one && !template && cutOut) rows.push({ key: 'cut-out', label: 'Cut out', value: cutOut })
  if (tab(list, 'showEffectTab')) {
    const v = shared(list.map((o) => effectsSummary(o, animations)))
    rows.push({ key: 'effects', label: 'Effects and animation', value: v.mixed ? 'Mixed' : v.value })
  }
  if (one && !template) rows.push({ key: 'link', label: 'Link', value: list[0].link?.show ? 'Edit' : 'Add' })
  // What the note is in security terms (a service, a data store, a trust boundary ...): security.get and .set.
  if (one && !template && security) rows.push({ key: 'security', label: 'Security', value: 'Data, encryption, sign-in' })
  // What the note is in 3D (where it is turned on): SolidNotePanel.
  if (solid) {
    const kind = shared(list.map((o) => o.solidKind ?? null))
    rows.push({ key: 'solid', label: 'Thickness and holes', value: kind.mixed ? 'Mixed' : { add: 'Solid', cut: 'Hole', flat: 'Flat' }[kind.value] ?? 'Automatic' })
  }
  rows.push({ key: 'locked', label: 'Locked', value: style.locked.mixed ? 'Mixed' : style.locked.value ? 'On' : 'Off', toggle: true })
  rows.push({ key: 'order', label: 'Order', value: 'Front, back', divider: true })
  // A phone has no Ctrl+C: the notes go on the clipboard here, and Paste takes them from it on any slate (clipboard/).
  if (phone) rows.push({ key: 'copy-notes', label: one ? 'Copy' : `Copy ${list.length} notes`, value: 'To any slate' }, { key: 'paste-notes', label: 'Paste' })
  rows.push({ key: 'duplicate', label: 'Duplicate' })
  if (one) rows.push({ key: 'copy-style', label: 'Copy style' })
  if (copiedStyle) rows.push({ key: 'paste-style', label: one ? 'Paste style' : `Paste style on ${list.length} notes` })
  if (!template) {
    rows.push({ key: 'copy-picture', label: 'Copy as picture', divider: true })
    rows.push({ key: 'selection-svg', label: 'Selection as SVG' })
  }
  // Make an infographic from the selected notes' words (Ask Slatebox runs infographics.create with them): where the
  // person may ask the agent on this slate (the bar says so), never on a template.
  if (infographic && !template && list.some((o) => String(o.text ?? '').trim())) {
    rows.push({ key: 'infographic', label: 'Make an infographic', value: one ? 'From this note' : `From ${list.length} notes`, divider: true })
  }
  return rows
}

// ── Copy style ──────────────────────────────────────────────────────────────────────────────
const STYLE_KEYS = ['backgroundColor', 'opacity', 'borderColor', 'borderOpacity', 'borderWidth', 'borderStyle',
  'fontSize', 'fontFamily', 'fontColor', 'textOpacity', 'fontWeight', 'textXAlign', 'textYAlign']

/** The style of a note, without its text, size, shape or picture. */
export function copyStyleOf(options = {}) {
  const style = {}
  for (const key of STYLE_KEYS) if (options[key] !== undefined) style[key] = options[key]
  if (style.fontColor === undefined && options.foregroundColor !== undefined) style.fontColor = options.foregroundColor
  if (options.filters && (options.filters.vect || options.filters.text)) {
    style.filters = { vect: options.filters.vect || '', text: options.filters.text || '' }
  }
  return style
}

/**
 * The packages that put a copied style on a note (`options`: that note's), sent to the selection only. A line shape is
 * all border: it takes one that shows, never a note's "none", nor the note's fill or shadow (either way it would vanish).
 */
export function pasteStylePackages(style = {}, options = {}) {
  const out = []
  const line = isLineShape(options)
  const border = !line || !(isBorderless(style) || style.borderWidth === undefined)
  if (style.backgroundColor !== undefined && !line) out.push({ type: 'onNodeColorChanged', data: { color: style.backgroundColor, opacity: style.opacity ?? 1 } })
  if (border) out.push(...borderPackages({
    colour: style.borderColor,
    opacity: style.borderOpacity,
    width: style.borderWidth,
  }))
  if (border && style.borderStyle !== undefined) out.push({ type: 'onNodeBorderPropertiesChanged', data: { prop: 'borderStyle', val: style.borderStyle } })
  const text = {}
  for (const key of ['fontSize', 'fontFamily', 'fontColor', 'textOpacity', 'fontWeight', 'textXAlign', 'textYAlign']) {
    if (style[key] !== undefined) text[key] = style[key]
  }
  if (Object.keys(text).length) out.push({ type: 'onNodeTextChanged', data: text })
  if (style.filters) {
    if (!line) out.push(effectPackage('vect', style.filters.vect))
    out.push(effectPackage('text', style.filters.text))
  }
  return out
}

// ── Lines ───────────────────────────────────────────────────────────────────────────────────
export const LINE_WIDTHS = [
  { key: 'thin', name: 'Thin', width: 2 },
  { key: 'medium', name: 'Medium', width: 4 },
  { key: 'thick', name: 'Thick', width: 8 },
]
export const lineWidthKey = (w) => (w >= 6 ? 'thick' : w >= 3 ? 'medium' : 'thin')

/** A line's values, read from the line itself first, then from its note's defaults. */
export function lineValues(assoc = {}, owner = {}) {
  const pick = (key, fallback) => assoc[key] ?? owner[key] ?? fallback
  return {
    colour: pick('lineColor', '#666666'),
    width: pick('lineWidth', 3),
    opacity: pick('lineOpacity', 1),
    effect: assoc.lineEffect ?? owner.lineEffect ?? '',
    elbow: assoc.lineType === 'orthogonal',
    curveType: assoc.lineCurveType || 'cubic',
    curviness: assoc.lineCurviness ?? 0.1,
    startArrow: Boolean(assoc.showParentArrow),
    endArrow: assoc.showChildArrow ?? true,
    dash: assoc.lineDash || 'solid',
    label: assoc.label || '',
  }
}

/**
 * How a line's ends behave. An end on a note follows it (no anchor) or is pinned to a spot on
 * its edge (an anchor); an end on no note is free. `mode` is follow or pinned when every end on a
 * note agrees, null when they differ; `summary` says it in words.
 */
export function lineEnds(assoc = {}) {
  const start = assoc.sourceAnchor ? 'pinned' : 'follow'
  const end = assoc.targetPoint ? 'free' : assoc.targetAnchor ? 'pinned' : 'follow'
  const attached = [start, end].filter((s) => s !== 'free')
  const mode = attached.every((s) => s === attached[0]) ? attached[0] : null
  const words = { follow: 'follows its note', pinned: 'pinned', free: 'free' }
  const summary = mode && end !== 'free' ? (mode === 'follow' ? 'follow the notes' : 'pinned')
    : `start ${words[start]}, end ${words[end]}`
  return { start, end, mode, summary }
}

/**
 * The packages that make every end of a line that is on a note follow it, or pin it where it is
 * now (`anchorOf(which)` gives where: the engine's lineEndAnchor). A free end is left as it is,
 * and an end already as asked sends nothing.
 */
export function lineEndsPackages(assoc, mode, anchorOf) {
  const out = []
  for (const which of ['source', 'target']) {
    if (which === 'target' && assoc?.targetPoint) continue
    const prop = which === 'source' ? 'sourceAnchor' : 'targetAnchor'
    const now = assoc?.[prop] ?? null
    if (mode === 'follow' && now) out.push(linePackage(prop, null, assoc))
    if (mode === 'pinned' && !now) {
      const anchor = anchorOf?.(which)
      if (anchor) out.push(linePackage(prop, { x: anchor.x, y: anchor.y }, assoc))
    }
  }
  return out
}

export function linePackage(prop, val, assoc) {
  const value = prop === 'lineEffect' ? effectId(val) : val
  return { type: 'onLinePropertiesChanged', data: { prop, val: value, associationId: assoc?.id } }
}

// ── Placement ───────────────────────────────────────────────────────────────────────────────
export const BAR_GAP = 12
export const NOTE_BAR_WIDTH = { full: 786, compact: 606, phone: 290 }
export const FULL_WIDTH = { note: 786, nodes: 851, line: 638, card: 438 }

/** Full, compact (sizes folded into "Size: M", "Ask"), or the phone's five buttons. */
export function barMode({ kind = 'note', canvasWidth, phone = false }) {
  if (phone) return 'phone'
  return (FULL_WIDTH[kind] ?? FULL_WIDTH.note) > canvasWidth - 32 ? 'compact' : 'full'
}

/**
 * A phone's bar beside the zoom bar, which lay over its right end, where Delete is. place: where the bar would stand; bar: its size
 * when nothing holds it narrow, and `least`(): how narrow it can be, each word whole and each button 40 px; zoom: the zoom bar's box,
 * or null. It moves to the left as far as that takes; is made narrower; and stands over the zoom bar where even that is too wide. → { left, top,
 * room: the width it may have, or null }. Asked with the bar's own width, never the narrowed one: what it says cannot change it.
 * words: the box of the words being typed: it never moves onto them. keepClear: as placeBar's (a phone's Keep all and Discard all
 * among them): it never moves onto one of those either, and goes over it as well where it goes over the zoom bar.
 */
export function besideZoom({ place, bar, canvas, zoom, words = null, keepClear = [], gap = 8 }) {
  const free = { ...place, room: null }
  if (!zoom || place.top >= zoom.bottom + gap || place.top + bar.height <= zoom.top - gap || place.left + bar.width <= zoom.left - gap || place.left >= zoom.right + gap) return free
  const from = canvas.left + gap, room = Math.floor(zoom.left - gap - from)
  const covers = ({ left, top, room: width }, box) => Boolean(box) && left < box.right && left + (width ?? bar.width) > box.left && top < box.bottom && top + bar.height > box.top
  const over = { ...free, top: zoom.top - gap - bar.height }
  for (const box of [...keepClear].sort((a, b) => b.top - a.top)) if (covers({ ...over, top: over.top + gap }, box)) over.top = box.top - gap - bar.height
  over.top = Math.max(canvas.top + gap, over.top)
  const beside = bar.width <= room ? { ...free, left: zoom.left - gap - bar.width } : room >= bar.least() ? { ...free, left: from, room } : null
  const to = beside && !keepClear.some((box) => covers(beside, box) && !covers(free, box)) ? beside : over
  return covers(to, words) && !covers(free, words) ? free : to
}

/**
 * How far Undo and who's here are raised on a phone, so that a bar in their corner (a large note's, which has no other place)
 * covers neither: until they stand `gap` over it, or 0. `tools`: their boxes where they stand when they are not raised.
 */
export function raisedOverBar({ bar, tools, gap = 8 }) {
  if (!tools.some((t) => t.left < bar.right && t.right > bar.left && t.top < bar.bottom && t.bottom > bar.top)) return 0
  return Math.max(0, Math.ceil(Math.max(...tools.map((t) => t.bottom)) - bar.top + gap))
}

/**
 * Where the bar goes: centred over the selection, 12px clear of the engine's handles above it,
 * or below when there is no room above; always inside the visible canvas. Null while the
 * selection moves or is off the canvas.
 *
 * keepClear: rects of the bars along the top of the canvas (dot voting and the timer, a private
 * round of ideas). The bar never covers them: when it would, the canvas's top is taken as their
 * bottom and the bar is placed again, so a selected card's bar never sits over Reveal results. A card in the lower half
 * (the photo card at the foot on a computer) is kept clear the same way: the canvas ends above it.
 */
export function placeBar({ frame, bar, canvas, anchorTop = null, keepClear = [] }) {
  const first = placeWithin({ frame, bar, canvas, anchorTop })
  const clear = (Array.isArray(keepClear) ? keepClear : []).filter((c) => c && c.right > c.left && c.bottom > c.top)
  if (!first || !clear.length) return first
  const covers = (at, c) => at.left < c.right && at.left + bar.width > c.left && at.top < c.bottom && at.top + bar.height > c.top
  let place = first
  // A plain copy: the canvas is often a DOMRect, whose sides are getters that a spread does not copy.
  let area = { left: canvas.left, top: canvas.top, right: canvas.right, bottom: canvas.bottom }
  for (let i = 0; i < clear.length; i++) {
    const hits = clear.filter((c) => covers(place, c))
    if (!hits.length) return place
    // placeWithin keeps 8px inside the canvas's edges, so this leaves BAR_GAP under the lowest bar hit, and above the
    // highest card hit at the foot.
    const atFoot = (c) => (c.top + c.bottom) / 2 > (canvas.top + canvas.bottom) / 2
    area = { ...area, top: Math.max(area.top, ...hits.filter((c) => !atFoot(c)).map((c) => c.bottom + BAR_GAP - 8)),
      bottom: Math.min(area.bottom, ...hits.filter(atFoot).map((c) => c.top - BAR_GAP + 8)) }
    const next = placeWithin({ frame, bar, canvas: area, anchorTop })
    if (!next || !Number.isFinite(next.left) || !Number.isFinite(next.top)) {
      // The selection itself is behind what stands at the foot (a phone's Keep all and Discard all): over that, so that both can be
      // pressed. Under the bars along the top (or the numbers went wrong) there is nothing better than where it was.
      const over = { left: place.left, top: area.bottom - 8 - bar.height, below: false }
      return area.bottom < canvas.bottom && over.top >= area.top + 8 && !clear.some((c) => covers(over, c)) ? over : place
    }
    place = next
  }
  return place
}

/**
 * One rule for a note's bar on every canvas: while somebody types it never lies over the words, and afterward only where
 * there is no other place. places: where it would stand, the best first (nulls are left out); after them the canvas's upper
 * and lower edge. A bar about as wide as the canvas has no way around the canvas's tools and the call's buttons (tools():
 * their boxes, asked only then): it takes the first place that is clear of them too, if there is one. words: the words' box,
 * or null. keepClear: what placeBar kept clear of; the canvas's edges are counted from the inside of it. → a place, or null:
 * it waits until the writing ends.
 */
export function barOffWords({ places, bar, canvas, words = null, typing = false, tools = () => [], keepClear = [] }) {
  const own = places.filter(Boolean)
  if (!own.length || !words) return own[0] ?? null
  const meets = (at, box, gap) => at.left < box.right + gap && box.left < at.left + bar.width + gap && at.top < box.bottom + gap && box.top < at.top + bar.height + gap
  const { left } = own[0]
  const inWay = keepClear.filter((c) => c && c.right > left && c.left < left + bar.width && c.bottom > c.top), middle = (canvas.top + canvas.bottom) / 2
  const upper = Math.max(canvas.top + 8, ...inWay.filter((c) => (c.top + c.bottom) / 2 <= middle).map((c) => c.bottom + BAR_GAP))
  const lower = Math.min(canvas.bottom - 8, ...inWay.filter((c) => (c.top + c.bottom) / 2 > middle).map((c) => c.top - BAR_GAP)) - bar.height
  const edges = [upper, lower].filter((top) => top >= canvas.top).map((top) => ({ left, top }))
  const free = [...own, ...edges].filter((at) => !meets(at, words, 4))
  const over = free.length > 1 && canvas.right - canvas.left < bar.width + 120 ? tools() : []
  return free.find((at) => !over.some((box) => meets(at, box, 0))) ?? free[0] ?? (typing ? null : own[0])
}

function placeWithin({ frame, bar, canvas, anchorTop = null }) {
  if (!frame || !frame.rect || frame.kind === 'none' || frame.moving) return null
  const r = frame.rect
  if (r.right < canvas.left || r.left > canvas.right || r.bottom < canvas.top || r.top > canvas.bottom) return null
  const clearance = frame.topClearance ?? 0
  const edge = 8
  // Above an anchor (a card's lane) when there is room there; otherwise placed for the selection
  // itself, so it never drops below a card over the rest of its lane.
  if (anchorTop !== null && anchorTop - clearance - BAR_GAP - bar.height < canvas.top + edge) {
    // As high as the canvas allows, covering as little of the lane's title as it can, while it
    // still clears the card; otherwise placed for the card itself.
    const top = canvas.top + edge
    if (top + bar.height + BAR_GAP <= r.top) {
      const centre = (r.left + r.right) / 2
      const left = Math.max(canvas.left + edge, Math.min(centre - bar.width / 2, canvas.right - edge - bar.width))
      return { left, top, below: false }
    }
    return placeWithin({ frame, bar, canvas })
  }
  // A line: clear of the line and of the notes at its ends. Above the line, below it, then above
  // or below everything (the line and both notes), whichever is first to fit and cover none.
  const avoid = Array.isArray(frame.avoid) ? frame.avoid.filter(Boolean) : []
  if (avoid.length && anchorTop === null) {
    const all = [r, ...avoid]
    const union = {
      top: Math.min(...all.map((a) => a.top)), bottom: Math.max(...all.map((a) => a.bottom)),
      left: Math.min(...all.map((a) => a.left)), right: Math.max(...all.map((a) => a.right)),
    }
    const centre = (r.left + r.right) / 2
    const left = Math.max(canvas.left + edge, Math.min(centre - bar.width / 2, canvas.right - edge - bar.width))
    const covers = (top) => all.some((a) => left < a.right && left + bar.width > a.left && top < a.bottom && top + bar.height > a.top)
    const fits = (top) => top >= canvas.top + edge && top + bar.height <= canvas.bottom - edge
    const tries = [
      [r.top - clearance - BAR_GAP - bar.height, false],
      [r.bottom + clearance + BAR_GAP, true],
      [union.top - clearance - BAR_GAP - bar.height, false],
      [union.bottom + clearance + BAR_GAP, true],
    ]
    const found = tries.find(([top]) => fits(top) && !covers(top))
    if (found) return { left, top: found[0], below: found[1] }
  }
  const topEdge = anchorTop ?? r.top
  let top = topEdge - clearance - BAR_GAP - bar.height
  let below = false
  if (top < canvas.top + edge) {
    below = true
    top = r.bottom + clearance + BAR_GAP
    if (top + bar.height > canvas.bottom - edge) top = Math.max(canvas.top + edge, canvas.bottom - edge - bar.height)
  }
  const centre = (r.left + r.right) / 2
  let left = centre - bar.width / 2
  left = Math.min(left, canvas.right - edge - bar.width)
  left = Math.max(left, canvas.left + edge)
  return { left, top, below }
}

// ── Workshop cards ──────────────────────────────────────────────────────────────────────────
/** What a workshop card's bar offers: only what the workshop allows. */
export function cardBar({ workshop, cardId, destinations, asksFirst, editable, canEdit, author, conversation, answering = false }) {
  const card = workshop?.cards?.find((c) => c.id === cardId)
  if (!card) return { controls: [], lanes: [], moveLabel: '' }
  // A learner's answer chip on a knowledge check (its author too, taking it on a course step): Move to is their answer,
  // and nothing else is offered (no rename, no Ask, no taking it off the board everyone else sees).
  if (answering) {
    const open = new Set((destinations(workshop, cardId) || []).map((l) => l.id))
    const lanes = workshop.lanes.filter((l) => open.has(l.id) || l.id === card.laneId).map((l) => ({ id: l.id, label: l.label, here: l.id === card.laneId }))
    const current = workshop.lanes.find((l) => l.id === card.laneId)
    return { card, lanes, controls: lanes.length > 1 ? ['move'] : [], moveLabel: `Move to: ${current?.label ?? ''}` }
  }
  // A lane the rules refuse that the card may still be moved to anyway (asksFirst) is listed too, in the board's order,
  // marked "asks first": choosing it opens "Move anyway?". On a phone this menu is how a card is moved.
  const open = new Set((destinations(workshop, cardId) || []).map((l) => l.id))
  const lanes = workshop.lanes
    .filter((l) => open.has(l.id) || (editable && asksFirst?.(workshop, cardId, l.id)))
    .map((l) => ({ id: l.id, label: l.label, here: l.id === card.laneId, ...(!open.has(l.id) && { asks: true }) }))
  const current = workshop.lanes.find((l) => l.id === card.laneId)
  const controls = []
  if (editable && canEdit) controls.push('edit')
  if (editable && lanes.length > 1) controls.push('move')
  if (conversation) controls.push('ask')
  // a card from a tool: its pull request or issue there
  const link = itemLink(card)
  if (link) controls.push('link')
  if (editable && author) controls.push('remove')
  return { card, lanes, controls, ...(link && { link }), moveLabel: `Move to: ${current?.label ?? ''}` }
}

// ── Words ───────────────────────────────────────────────────────────────────────────────────
/** A tooltip names the control only: never a keyboard shortcut a person would have to learn. */
export function tooltipFine(label) {
  return !/[⌘⌥⇧⌃]|\b(ctrl|cmd|command|alt|option|shift)\s*\+/i.test(String(label))
}
