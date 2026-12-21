/* eslint-disable no-param-reassign -- SVG elements are written in place */
// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Paints a diagram link's picture (picture.mjs) as the engine draws the slate: the same elements, attributes and words
// wrapped at the same places, without the engine (1.2 MB of script and its boot). Plain SVG through the DOM, never HTML:
// every word and color from the link is an attribute value or a text node. scripts/draw-link.spec.mjs holds the drawing
// to the engine's own (each note's box, words and colors, each line's path) on every kind of diagram.
import { wrapWords } from './wrap-words.mjs'

const NS = 'http://www.w3.org/2000/svg'
const LEADING = 1.3 // the engine's line height

const el = (doc, name, attrs = {}, parent = null) => {
  const node = doc.createElementNS(NS, name)
  for (const [key, value] of Object.entries(attrs)) if (value !== null && value !== undefined) node.setAttribute(key, value)
  parent?.appendChild(node)
  return node
}

// The engine's effects on a note's shape (core/Paint.ts EFFECTS): offset, blur, opacity.
const SHADOWS = { dropShadow: ['sb-draw-drop-shadow', 3, 3, 2, 0.3], postItNote: ['sb-draw-postit-drop-shadow', 0, 4, 1, 0.5] }

function shadow(doc, defs, name) {
  const known = SHADOWS[name]
  if (!known) return null
  const [id, dx, dy, blur, opacity] = known
  if (![...defs.children].some((child) => child.id === id)) {
    const filter = el(doc, 'filter', { id, x: '-25%', y: '-25%', width: '160%', height: '170%', 'color-interpolation-filters': 'sRGB' }, defs)
    el(doc, 'feGaussianBlur', { in: 'SourceAlpha', stdDeviation: blur, result: 'b' }, filter)
    el(doc, 'feOffset', { in: 'b', dx, dy, result: 'o' }, filter)
    el(doc, 'feFlood', { 'flood-color': '#000000', 'flood-opacity': opacity, result: 'c' }, filter)
    el(doc, 'feComposite', { in: 'c', in2: 'o', operator: 'in', result: 's' }, filter)
    const merge = el(doc, 'feMerge', {}, filter)
    el(doc, 'feMergeNode', { in: 's' }, merge)
    el(doc, 'feMergeNode', { in: 'SourceGraphic' }, merge)
  }
  return `url(#${id})`
}

/** The arrowhead for lines of one color and width, made once. */
function arrow(doc, defs, arrows, { color, width }, end) {
  const key = `${end}|${color}|${width}`
  if (!arrows.has(key)) {
    const size = Math.max(12, width * 3 + 6)
    const tall = size * 0.8
    const id = `sb-draw-arrow-${arrows.size}`
    const marker = el(doc, 'marker', { id, viewBox: `0 0 ${size} ${tall}`, refX: end ? 0 : size, refY: tall / 2, markerWidth: size, markerHeight: tall, markerUnits: 'userSpaceOnUse', orient: 'auto' }, defs)
    el(doc, 'path', { d: end ? `M 0 0 L 0 ${tall} L ${size} ${tall / 2} z` : `M 0 ${tall / 2} L ${size} 0 L ${size} ${tall} z`, fill: color }, marker)
    arrows.set(key, `url(#${id})`)
  }
  return arrows.get(key)
}

/**
 * Where a note's picture lies in its pattern, as the engine lays it (slateboxjs core/Images.ts fit): the pattern's box has the
 * note's proportions, its longer side 64, and the picture covers it or lies whole inside it, at its own proportions. Fitted to
 * the shape's outline instead (a rectangle's is 100 x 60, stretched to the note) a square icon was cut and stretched.
 */
export function pictureBox({ width, height, cover }, note) {
  const units = (w, h) => { const longer = Math.max(w, h); return [(w / longer) * 64, (h / longer) * 64] }
  const box = units(note.width, note.height)
  const [w, h] = units(width, height)
  const scale = (cover ? Math.max : Math.min)(box[0] / w, box[1] / h)
  return { box, x: (box[0] - w * scale) / 2, y: (box[1] - h * scale) / 2, width: w * scale, height: h * scale }
}

function picture(doc, defs, note, k) {
  const { src, cover } = note.image
  const { box, ...at } = pictureBox(note.image, note)
  const id = `sb-draw-picture-${k}`
  const pattern = el(doc, 'pattern', { id, patternUnits: 'objectBoundingBox', viewBox: `0 0 ${box[0]} ${box[1]}`, preserveAspectRatio: 'none', width: '100%', height: '100%' }, defs)
  el(doc, 'image', { href: src, ...at, preserveAspectRatio: cover ? 'xMidYMid slice' : 'xMidYMid meet' }, pattern)
  return `url(#${id})`
}

/** A note's words in lines, as the engine wraps them: { lines: [{ text, size, weight, dy }], shrink }. */
function wordsOf(note, context) {
  const width = Math.max(24, note.fit.w - 14)
  const measure = (size, bold) => {
    context.font = `${bold ? 'bold ' : ''}${size}px ${note.font}`
    return (text) => context.measureText(text).width
  }
  if (!note.styles) {
    const { lines, scale } = wrapWords(note.text, width, measure(note.size, false))
    // a blank line's height goes to the next line with words
    let blank = 0
    return { scale, lines: lines.map((text, k) => {
      const dy = k ? note.size * LEADING + blank : 0
      if (!text) { blank += note.size * LEADING; return { text, dy: null } }
      blank = 0
      return { text, dy }
    }), extra: (lines.length - 1) * note.size * LEADING }
  }
  const out = []
  let scale = 1
  note.text.split('\n').forEach((paragraph, k) => {
    const style = note.styles[k] || {}
    const size = Number(style.fontSize) || note.size
    const wrapped = paragraph.trim() ? wrapWords(paragraph, width, measure(size, style.weight === 'bold')) : { lines: [''], scale: 1 }
    scale = Math.min(scale, wrapped.scale)
    for (const text of wrapped.lines) out.push({ text, size, style, dy: 0 })
  })
  const step = (above, line) => (note.down === 'top' ? 1.2 * above + 0.1 * line : note.down === 'bottom' ? 0.35 * above + 0.95 * line : 0.65 * above + 0.65 * line)
  let extra = 0
  for (let k = 1; k < out.length; k += 1) {
    const dy = step(out[k - 1].size, out[k].size)
    out[k].dy = Math.round(dy * 100) / 100
    extra += dy
  }
  return { lines: out, scale, extra }
}

function paintWords(doc, group, note, context) {
  const { lines, scale, extra } = wordsOf(note, context)
  const { place } = note
  const x = note.across === 'left' ? place.x + 5 + note.dx : note.across === 'right' ? place.x + place.w - 5 + note.dx : place.x + place.w / 2 + note.dx
  let y = note.down === 'top' ? place.y + 5 + note.dy : note.down === 'bottom' ? place.y + place.h - 5 + note.dy : place.y + place.h / 2 + note.dy
  if (lines.length > 1 && note.down !== 'top') y -= note.down === 'bottom' ? extra : extra / 2
  const text = el(doc, 'text', {
    'font-family': note.font, 'font-size': note.size, fill: note.ink, x, y,
    'text-anchor': note.across === 'left' ? 'start' : note.across === 'right' ? 'end' : 'middle',
    'dominant-baseline': note.down === 'top' ? 'hanging' : note.down === 'bottom' ? 'auto' : 'central',
  }, group)
  for (const line of lines) {
    el(doc, 'tspan', { x, dy: line.dy, 'font-size': line.style?.fontSize, fill: line.style?.color, 'font-weight': line.style?.weight }, text).textContent = line.text
  }
  return { text, scale }
}

function paintNote(doc, root, defs, note, k, context) {
  const group = el(doc, 'g', { 'data-node-id': note.id, transform: `translate(${note.x} ${note.y})` }, root)
  const filter = shadow(doc, defs, note.shadow)
  const look = {
    fill: note.image ? picture(doc, defs, note, k) : note.fill, stroke: note.stroke, 'stroke-width': note.strokeWidth, 'stroke-opacity': note.strokeOpacity,
    'stroke-dasharray': note.dash, opacity: note.opacity, 'data-node-background-path': 1,
  }
  if (note.d) {
    // The shadow is on a group inside the shape's own svg, as the engine wears it (core/shapeFilter.ts): measured in the
    // outline's units, and whole in every browser (on that svg itself Firefox cut the shape off). Only a see-through
    // shape's border is still cut at its box then.
    const { view } = note
    const viewBox = view.join(' ')
    const shape = el(doc, 'svg', { width: note.width, height: note.height, viewBox, preserveAspectRatio: note.keepAspect ? null : 'none', overflow: note.whole || filter ? 'visible' : null }, group)
    let holder = filter ? el(doc, 'g', { filter }, shape) : shape
    if (filter && !note.whole && note.opacity < 1) holder = el(doc, 'svg', { x: view[0], y: view[1], width: view[2], height: view[3], viewBox }, holder)
    el(doc, 'path', { d: note.d, ...look, ...(note.own && { 'fill-rule': note.rule, 'vector-effect': 'non-scaling-stroke' }) }, holder)
  } else el(doc, 'rect', { width: note.width, height: note.height, rx: 4, ry: 4, filter, ...look }, group)
  return note.text ? { note, ...paintWords(doc, group, note, context) } : null
}

function paintLine(doc, group, defs, arrows, line) {
  el(doc, 'path', {
    d: line.d, fill: 'none', stroke: line.color, 'stroke-width': line.width, 'stroke-opacity': line.opacity, 'stroke-dasharray': line.dash, 'stroke-linecap': line.round ? 'round' : null,
    'marker-start': line.start ? arrow(doc, defs, arrows, line, false) : null, 'marker-end': line.end ? arrow(doc, defs, arrows, line, true) : null,
    'data-connection-id': line.id,
  }, group)
  if (!line.label) return null
  const chip = el(doc, 'rect', { fill: '#ffffff', 'fill-opacity': 0.85, rx: 3, ry: 3 }, group)
  const text = el(doc, 'text', { 'font-size': line.labelSize, 'font-family': 'Arial, sans-serif', fill: '#333333', 'text-anchor': 'middle', x: line.labelAt[0], y: line.labelAt[1] }, group)
  // (as the engine writes it: the words first, then the line breaks)
  line.label.split('\n').forEach((words, k) => { el(doc, 'tspan', { x: line.labelAt[0], dy: k ? line.labelSize * LEADING : 0 }, text).textContent = words })
  return { chip, text, at: line.labelAt }
}

/**
 * Paints `drawing` into `holder` (an element on the page: its words are measured there), hidden until whole. turn():
 * gives the thread back between pieces (null: all at once); late(): whether a piece has run long enough; viewBox: the view
 * it opens on, so its words are measured at the size they are first seen. → { svg, grown }:
 * the drawing, and the heights of the plain notes whose words need more room than they have (the lines are then laid out
 * again around them: the engine grows those notes the same way).
 */
export async function paintPicture(holder, drawing, { turn = null, late = () => false, viewBox = null } = {}) {
  const doc = holder.ownerDocument
  const svg = el(doc, 'svg', { width: '100%', height: '100%', preserveAspectRatio: 'xMidYMid slice', viewBox })
  svg.style.cssText = 'display:block;visibility:hidden'
  const defs = el(doc, 'defs', {}, svg)
  const context = doc.createElement('canvas').getContext('2d')
  const words = []
  const labels = []
  const arrows = new Map()
  const lines = () => {
    const group = el(doc, 'g', {}, svg)
    for (const line of drawing.lines) { const label = paintLine(doc, group, defs, arrows, line); if (label) labels.push(label) }
  }
  for (let k = 0; k < drawing.notes.length; k += 1) {
    if (k === drawing.under) lines()
    const painted = paintNote(doc, svg, defs, drawing.notes[k], k, context)
    if (painted) words.push(painted)
    // eslint-disable-next-line no-await-in-loop
    if (turn && late()) await turn()
  }
  if (drawing.under >= drawing.notes.length) lines()
  holder.appendChild(svg)
  // every box is read in one go, then written: one layout of the page, not one a note
  const boxes = words.map(({ text }) => text.getBBox())
  const chips = labels.map(({ text }) => text.getBBox())
  const grown = {}
  words.forEach(({ note, text, scale }, k) => {
    const box = boxes[k]
    if (!(box.width > 0 && box.height > 0)) return
    const need = Math.ceil(box.height * Math.min(1, Math.max(0.3, scale))) + 14
    if (!note.own && need > note.height + 1) { grown[note.id] = need; return }
    const [w, h] = [note.fit.w - 12, note.fit.h - 10]
    if (w <= 0 || h <= 0) return
    const fit = Math.min(w / box.width, h / box.height)
    if (fit >= 0.999) return
    const cx = note.across === 'left' ? box.x : note.across === 'right' ? box.x + box.width : box.x + box.width / 2
    const cy = note.down === 'top' ? box.y : note.down === 'bottom' ? box.y + box.height : box.y + box.height / 2
    text.setAttribute('transform', `translate(${cx} ${cy}) scale(${Math.max(fit, 0.3).toFixed(4)}) translate(${-cx} ${-cy})`)
  })
  labels.forEach(({ chip, text, at }, k) => {
    const box = chips[k]
    const move = at[1] - (box.y + box.height / 2)
    text.setAttribute('y', at[1] + move)
    for (const [key, value] of Object.entries({ x: at[0] - box.width / 2 - 5, y: at[1] - box.height / 2 - 2, width: box.width + 10, height: box.height + 4 })) chip.setAttribute(key, value)
  })
  return { svg, grown }
}
