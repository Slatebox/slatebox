// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Where the parts of a diagram note go, so a label is never covered: its words, its icon (a Noun
// Project outline or a vendor's picture, a note of its own grouped with the note) and, on a linked
// note, the engine's link badge (a 24 point "↗" circle the engine draws inside the note: slateboxjs
// src/core/Node.ts linkBadgeCenter). Pure: numbers in, boxes out. Read by reconcile (where a new
// note's icon goes and how big a new note is) and by the geometry test.
//
// The words go where the engine writes them (slateboxjs Node.ts textArea, centerText): on an outline
// (a hexagon, an arrow, a cylinder, an oval...) inside the outline's own text box (roles.mjs
// OUTLINE_TEXT_BOXES), wrapped to its width; on a named shape across the whole note, wrapped to the
// shape's inset width. They are centred (owner 2026-12-02: "text spacing should be centered by default
// unless good reason to bottom justify"); a note with an icon centres the icon and its words as one
// group: the icon in a band of its own above the words, inside that same text box, the words moved down
// by half the band (the note's textOffset, wordsOffset), so whatever the shape the icon never meets them
// (owner 2026-12-01: icons drawn over the words of an oval, an octagon, an arrow, a hexagon).
import { OUTLINE_TEXT_BOXES, ROLE_LOOKS, roleShape } from './roles.mjs'

/** A note an operation adds has 20 point words (the engine's add_nodes default). */
export const DEFAULT_FONT = 20
export const MIN_ICON = 20
export const ICON_SIDE = 40
/** The engine's link badge: radius, inset from a rectangle's corner (its centre at w - r - inset, r + inset), and the gap kept around it. */
export const BADGE = Object.freeze({ r: 12, inset: 4, gap: 3 })
/**
 * The words as the engine draws them, a little generous: SVG.js's leading (1.3 x the font size); a
 * character's width at most 0.6 x the font size (the engine measures; this estimate wraps no later
 * than it does); the glyphs' ascent and descent around the baseline.
 */
export const TEXT = Object.freeze({ leading: 1.3, charWidth: 0.6, ascent: 0.95, descent: 0.3, pad: 5, wrapPad: 14 })
// The gap kept between an icon and the words below it.
export const ICON_GAP = 6

/** Whether two boxes ({ x, y, width, height }) share any area. */
export const intersects = (a, b) => Boolean(a && b) && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const NAMED_INSET = [[/diamond/, 0.6], [/triangle/, 0.55], [/star/, 0.5], [/ellipse|circle/, 0.82]]
/** An outline's name, from { name, d }, "custom:<name>" (as a note reads back) or the name itself; null for a named shape. */
function outlineName(shape) {
  if (shape && typeof shape === 'object') return String(shape.name ?? '')
  const s = String(shape ?? '')
  if (s.startsWith('custom:')) return s.slice(7)
  return OUTLINE_TEXT_BOXES[s] ? s : null
}

/**
 * Where the engine writes a note's words: { wrap, place } boxes on the canvas. wrap: the width the
 * words wrap to (a named shape's inset box, an outline's text box); place: the box they are aligned
 * in (the whole note for a named shape, the outline's text box for an outline).
 */
export function textArea(note, shape = 'rectangle') {
  const name = outlineName(shape)
  if (name !== null) {
    // an outline the table does not know: the engine keeps words to the middle half
    const b = OUTLINE_TEXT_BOXES[name] || { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }
    const box = { x: note.x + b.x * note.width, y: note.y + b.y * note.height, width: b.w * note.width, height: b.h * note.height }
    return { wrap: box, place: box }
  }
  const named = String(shape || 'rectangle').toLowerCase()
  const inset = NAMED_INSET.find(([re]) => re.test(named))?.[1] ?? 1
  const wrap = { x: note.x + (note.width * (1 - inset)) / 2, y: note.y + (note.height * (1 - inset)) / 2, width: note.width * inset, height: note.height * inset }
  return { wrap, place: { x: note.x, y: note.y, width: note.width, height: note.height } }
}

/**
 * The lines words wrap to at this width (the engine's wrapWords: between words, a word too long for
 * the line on its own line; explicit newlines kept) → { lines, widest } (widest in points).
 */
export function wrapLines(text, width, fontSize = DEFAULT_FONT) {
  const max = Math.max(24, width - TEXT.wrapPad)
  const w = (s) => s.length * fontSize * TEXT.charWidth
  let lines = 0
  let widest = 0
  for (const para of String(text ?? '').split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (line && w(next) > max) {
        lines += 1
        widest = Math.max(widest, w(line))
        line = word
      } else line = next
    }
    lines += 1
    widest = Math.max(widest, w(line))
  }
  return { lines: Math.max(1, lines), widest }
}

/** The width an outline's (or a named shape's) note needs so its longest word fits its text box. */
export function widthForWords(text, shape = 'rectangle', fontSize = DEFAULT_FONT) {
  const longest = String(text ?? '').split(/\s+/).reduce((m, word) => Math.max(m, word.length), 0)
  const name = outlineName(shape)
  const share = name !== null ? (OUTLINE_TEXT_BOXES[name]?.w ?? 0.5) : NAMED_INSET.find(([re]) => re.test(String(shape).toLowerCase()))?.[1] ?? 1
  return Math.ceil((longest * fontSize * TEXT.charWidth + TEXT.wrapPad + 2) / share)
}

/** The architecture views' (layout c4) fixed width of a box: its role's, wider only where a word would not fit its shape's text box (the engine would shrink all its words), at most 320. */
export const C4_MAX_WIDTH = 320
export function fixedWidth({ minSize, shape, text, fontSize = DEFAULT_FONT }) {
  let width = Math.min(C4_MAX_WIDTH, Math.max(minSize?.width || 0, widthForWords(text, shape, fontSize)))
  // and wide enough that each of its lines wraps once at most (a narrow outline's words otherwise make
  // a tower: Outside services on a hexagon was 280 tall)
  const paragraphs = String(text ?? '').split('\n').length
  const name = outlineName(shape)
  const share = name !== null ? (OUTLINE_TEXT_BOXES[name]?.w ?? 0.5) : NAMED_INSET.find(([re]) => re.test(String(shape).toLowerCase()))?.[1] ?? 1
  while (width < C4_MAX_WIDTH && wrapLines(text, width * share, fontSize).lines > paragraphs + 1) width = Math.min(C4_MAX_WIDTH, width + 10)
  return width
}

/** The words' height (their lines at the engine's leading, the first line's ascent and the last's descent). */
export function wordsHeight(text, width, fontSize = DEFAULT_FONT) {
  const { lines } = wrapLines(text, width, fontSize)
  return (lines - 1) * fontSize * TEXT.leading + (TEXT.ascent + TEXT.descent) * fontSize
}

/**
 * The box a note's words take, where the engine aligns them (align: 'bottom', 'middle' or 'top';
 * xAlign 'center' or 'left'), in the note's text area for its shape. Centered words are given their
 * whole wrap width (the estimate of their width is not exact).
 */
export function textBox(note, text, fontSize = DEFAULT_FONT, align = 'middle', shape = 'rectangle', xAlign = 'center', offsetY = 0) {
  const { wrap, place } = textArea(note, shape)
  const { lines, widest } = wrapLines(text, wrap.width, fontSize)
  const lead = fontSize * TEXT.leading
  const extra = (lines - 1) * lead
  let top
  if (align === 'top') top = place.y + TEXT.pad
  else if (align === 'middle') top = place.y + place.height / 2 - extra / 2 - 0.6 * fontSize
  else top = place.y + place.height - TEXT.pad - extra - TEXT.ascent * fontSize
  top += Number(offsetY) || 0
  const height = align === 'middle' ? extra + 1.2 * fontSize : extra + (TEXT.ascent + TEXT.descent) * fontSize
  if (xAlign === 'left') return { x: place.x + TEXT.pad, y: top, width: Math.min(widest, wrap.width - TEXT.wrapPad), height }
  return { x: wrap.x + TEXT.wrapPad / 2, y: top, width: Math.max(0, wrap.width - TEXT.wrapPad), height }
}

// The named shapes whose top-right corner is part of the note (slateboxjs Node.ts CORNER_SHAPES).
const CORNER_SHAPES = new Set(['rectangle', 'rect', 'square', 'roundedrectangle', 'stickynote'])

/**
 * Where the engine draws a linked note's badge (slateboxjs Node.ts linkBadgeCenter), with its gap: inside
 * the top-right corner of a rectangle, a rounded rectangle or a sticky note; inside the top-right corner
 * of an outline's text box (the icon's band: the icon steps left of it, the words are below); at 0.85 x
 * 0.15 of a circle or an ellipse; at 0.72 x 0.28 of any other shape. shape: the note's shape (as textArea
 * takes it).
 */
export function badgeBox(note, shape = 'rectangle') {
  const { r, inset, gap } = BADGE
  const name = outlineName(shape) !== null ? null : String(shape || 'rectangle').toLowerCase()
  let cx = note.width * 0.72
  let cy = note.height * 0.28
  const area = !name && textArea(note, shape).place
  if (area && area.width >= 2 * r && area.height >= 2 * r) {
    cx = area.x - note.x + area.width - r - 2
    cy = area.y - note.y + r + 2
  } else if (name && CORNER_SHAPES.has(name)) {
    cx = note.width - r - inset
    cy = r + inset
  } else if (name === 'circle' || name === 'ellipse') {
    cx = note.width * 0.85
    cy = note.height * 0.15
  }
  return { x: note.x + cx - r - gap, y: note.y + cy - r - gap, width: 2 * (r + gap), height: 2 * (r + gap) }
}

/** How far a note's centred words move down for an icon `iconHeight` tall above them (its textOffset.y). */
export const wordsOffset = (iconHeight) => (iconHeight > 0 ? Math.round((iconHeight + ICON_GAP) / 2) : 0)

const shapeFor = (role, shape) => shape ?? (ROLE_LOOKS[role] ? roleShape(role) : 'rectangle')

/**
 * Where a note's icon goes (x, y, width, height): above its words, the two centred in the text area of
 * the note's shape as one group (shape: the note's shape; by default its role's), the words moved down by
 * wordsOffset(height); left of the link badge on a linked note where the badge reaches down to it;
 * ICON_SIDE on its longer side, smaller when the area is shorter; null when there is no room for one of
 * at least MIN_ICON (an earlier run's smaller note: notes keep their size).
 */
export function iconSpot(role, note, text, aspect = 1, fontSize = DEFAULT_FONT, { linked = false, shape } = {}) {
  if (!note || !(note.width > 0) || !(note.height > 0)) return null
  const s = shapeFor(role, shape)
  const { wrap, place } = textArea(note, s)
  const centred = textBox(note, text, fontSize, 'middle', s)
  const outline = outlineName(s) !== null
  const top = outline ? place.y + 2 : note.y + 6
  const floor = outline ? place.y + place.height : note.y + note.height - TEXT.pad
  const left = Math.max(note.x + 4, wrap.x)
  const right = Math.min(note.x + note.width - 4, wrap.x + wrap.width)
  const badge = linked ? badgeBox(note, s) : null
  const a = Number(aspect) > 0 ? Number(aspect) : 1
  const center = wrap.x + wrap.width / 2
  for (let side = Math.min(ICON_SIDE, Math.floor(floor - top - centred.height - ICON_GAP), Math.floor((right - left) * 0.6)); side >= MIN_ICON; side -= 2) {
    const width = Math.round(a >= 1 ? side : side * a)
    const height = Math.round(a >= 1 ? side / a : side)
    // the words, moved down by half the icon's band; the icon just above them (the two read as one)
    const words = { ...centred, y: centred.y + wordsOffset(height) }
    const y = Math.round(words.y - ICON_GAP - height)
    const fits = (spot) => spot.y >= top - 0.01 && words.y + words.height <= floor + 0.01 && spot.x >= left - 0.01 && spot.x + spot.width <= right + 0.01 &&
      !intersects(spot, badge) && !intersects(words, badge)
    const spot = { x: Math.max(Math.ceil(left), Math.min(Math.floor(right - width), Math.round(center - width / 2))), y, width, height }
    if (fits(spot)) return spot
    // left of the badge where the badge reaches down to it
    if (badge) {
      const shifted = { ...spot, x: Math.max(Math.ceil(left), Math.min(spot.x, Math.floor(badge.x - 2 - width))) }
      if (fits(shifted)) return shifted
    }
  }
  return null
}

/** Where a note's words are drawn: centred, or moved down below its icon (spot: iconSpot's answer, or null). */
export function wordsBox(note, text, fontSize = DEFAULT_FONT, shape = 'rectangle', spot = null) {
  return textBox(note, text, fontSize, 'middle', shape, 'center', spot ? wordsOffset(spot.height) : 0)
}

/**
 * A new note's least size: its role's size, wide enough for its words, and tall enough for its words
 * (in its shape's text area) with a full-size icon above them (icon) and, on a linked note, clear of
 * the link badge. width: the width its words want (noteWidth); the note is never narrower.
 */
export function noteRoom({ text, minSize, width, icon = false, linked = false, fontSize = DEFAULT_FONT, role, shape, aspect = 1 }) {
  const s = shapeFor(role, shape)
  const w = Math.max(minSize?.width || 0, width || 0, 20)
  const fits = (height) => {
    const note = { x: 0, y: 0, width: w, height }
    const { place } = textArea(note, s)
    const words = textBox(note, text, fontSize, 'middle', s)
    // the words in their area, at their full size (the engine shrinks words that do not fit)
    if (words.y < place.y + TEXT.pad - 0.01 || words.height > place.height - 10) return false
    if (linked && intersects(badgeBox(note, s), words)) return false
    if (!icon) return true
    const spot = iconSpot(role, note, text, aspect, fontSize, { linked, shape: s })
    // full size, or as big as the note's width allows
    const { wrap } = textArea(note, s)
    const across = Math.floor((Math.min(w - 4, wrap.x + wrap.width) - Math.max(4, wrap.x)) * 0.6)
    return Boolean(spot) && Math.max(spot.width, spot.height) >= Math.min(ICON_SIDE, Math.max(MIN_ICON, across)) - 2.01
  }
  let height = Math.max(minSize?.height || 0, 20)
  while (height < 1200 && !fits(height)) height += 4
  return { width: Math.round(w), height: Math.round(height) }
}
