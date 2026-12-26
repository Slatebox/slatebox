// The picture on a page: what the model drew, read, spread out, colored, checked and cut into notes.
//
// The model answers one <svg> in the page's own coordinates with up to four groups (back, main, small, front), colors by
// name and marks for whatever repeats. This reads it with a small parser that knows only the elements a drawing needs.
// Anything that runs, loads, links or writes (script, image, a, use, foreignObject, text, an on… attribute, a link) refuses
// the whole drawing; nothing is taken out quietly and used. What is left goes through the engine's own sanitizeArtwork,
// which every drawing on a slate goes through, and becomes one note a group, cut at the page's edge. Pure.
import { sanitizeArtwork } from 'slateboxjs/operations'
import { distance, hexOf, hslOf, lifted, rgbOf, shade, toHex } from './color.mjs'
import { SLOTS } from './idea.mjs'
import { IDENTITY, matrixOf, numbers, pathRings, times } from '../../imports/api/common/design/svg-points.mjs'

export const GROUPS = Object.freeze(['back', 'main', 'small', 'front'])
export const DRAW_LIMITS = Object.freeze({ chars: 140_000, elements: 900, depth: 24, drawn: 1400, repeat: 120, note: 110_000, extraColors: 3 })

export class DrawingRefused extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'DrawingRefused'
    this.code = code
  }
}
const refuse = (code, message) => { throw new DrawingRefused(code, message) }

const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'])
const KNOWN = new Set([...SHAPES, 'svg', 'title', 'g', 'clipPath', 'defs'])
const ATTRS = new Set(['id', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'd', 'points', 'transform', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity',
  'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'opacity', 'clip-path', 'clip-rule'])
const REPEATS = ['repeat', 'turn', 'about', 'step', 'grow']
const NUMBERS = new Set(['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'stroke-width'])

/** The one svg in an answer, whatever was said around it. Cut off, or none: refused. */
export function svgIn(answer) {
  const text = String(answer ?? '')
  const from = text.search(/<svg[\s>]/i)
  if (from < 0) refuse('none', 'there is no svg in the answer')
  const to = text.toLowerCase().indexOf('</svg>', from)
  if (to < 0) refuse('cut-off', 'the drawing stops before its end')
  if (to + 6 - from > DRAW_LIMITS.chars) refuse('too-large', 'the drawing is too long')
  return text.slice(from, to + 6)
}

/** The tree of a drawing: { name, attrs, children }. */
function parse(svg) {
  const tags = /<!--[\s\S]*?-->|<\/([\w:-]+)\s*>|<([\w:-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|</g
  const root = { name: '#root', attrs: {}, children: [] }
  const stack = [root]
  let count = 0
  for (const match of svg.matchAll(tags)) {
    const [whole, close, open, attrText, self, text] = match
    if (whole.startsWith('<!--')) continue
    const top = stack.at(-1)
    if (text !== undefined) {
      if (text.trim() && top.name !== 'title') refuse('letters', 'the drawing has letters in it')
      continue
    }
    if (close !== undefined) {
      if (stack.length < 2 || top.name !== close) refuse('broken', `the drawing closes </${close.slice(0, 20)}> where it is not open`)
      stack.pop()
      continue
    }
    if (open === undefined) refuse('broken', 'the drawing has a tag that cannot be read')
    if (!KNOWN.has(open)) refuse(/^(?:text|tspan|textPath)$/.test(open) ? 'letters' : 'element', `a drawing may not have <${open.slice(0, 24)}>`)
    if (open === 'svg' && stack.length > 1) refuse('element', 'a drawing is one svg')
    const clipping = open === 'clipPath' || stack.some((each) => each.name === 'clipPath')
    count += 1
    if (count > DRAW_LIMITS.elements) refuse('too-many', 'the drawing has too many shapes')
    if (stack.length > DRAW_LIMITS.depth) refuse('too-many', 'the drawing has groups too deep in groups')
    const attrs = {}
    for (const [, name, a, b] of (attrText ?? '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const value = (a ?? b).trim()
      if (/^on/i.test(name) || /href$|^src$/i.test(name) || /javascript:|data:|expression\(|@import|&#|&\w+;/i.test(value)) refuse('unsafe', `a drawing may not have ${name.slice(0, 24)}`)
      if (/url\(/i.test(value) && !/^url\(\s*['"]?#[\w.-]+['"]?\s*\)$/i.test(value)) refuse('unsafe', 'a drawing may not load anything')
      if (name === 'style') {
        for (const rule of value.split(';')) {
          const [key, said] = rule.split(':').map((part) => part?.trim())
          if (key && said && ATTRS.has(key)) attrs[key] ??= said
        }
      } else if (ATTRS.has(name) || REPEATS.includes(name) || (open === 'svg' && name === 'viewBox')) attrs[name] = value
    }
    // (one that names itself would be followed for ever)
    if (clipping && attrs['clip-path']) refuse('broken', 'a clipPath may not be clipped itself')
    const element = { name: open, attrs, children: [] }
    top.children.push(element)
    if (!self) stack.push(element)
  }
  if (stack.length > 1) refuse('broken', 'the drawing has a group that never ends')
  const svgs = root.children
  if (svgs.length !== 1 || svgs[0].name !== 'svg') refuse('broken', 'a drawing is one svg')
  return svgs[0]
}

const f = (n) => String(Math.round(n * 100) / 100)

/** The transforms a group's repeat marks ask for: one a copy. */
function copiesOf(attrs) {
  if (attrs.repeat === undefined) return null
  const [across, down = 1] = numbers(attrs.repeat).map((n) => Math.round(n))
  const total = across * down
  if (!(across >= 1) || !(down >= 1) || total > DRAW_LIMITS.repeat) refuse('too-many', `a part may repeat up to ${DRAW_LIMITS.repeat} times`)
  const [turn = 0] = numbers(attrs.turn), [ax = 0, ay = 0] = numbers(attrs.about), [dx = 0, dy = 0] = numbers(attrs.step), [grow = 1] = numbers(attrs.grow)
  if (!(grow > 0.2 && grow < 3)) refuse('broken', 'grow is from 0.2 to 3')
  const out = []
  for (let row = 0; row < down; row += 1) {
    for (let col = 0; col < across; col += 1) {
      const k = row * across + col
      const parts = []
      // a grid steps across and down; a row steps both ways at once
      const move = down > 1 ? [dx * col, dy * row] : [dx * k, dy * k]
      if (move[0] || move[1]) parts.push(`translate(${f(move[0])} ${f(move[1])})`)
      if (turn && k) parts.push(`rotate(${f(turn * k)} ${f(ax)} ${f(ay)})`)
      if (grow !== 1 && k) { const s = grow ** k; parts.push(`translate(${f(ax)} ${f(ay)})`, `scale(${Math.round(s * 1e4) / 1e4})`, `translate(${f(-ax)} ${f(-ay)})`) }
      out.push(parts.join(' '))
    }
  }
  return out
}

/** Marks spread into copies. Clips are kept once, whatever repeats them. */
function spreadOut(element, count) {
  const children = element.children.map((child) => spreadOut(child, count))
  const { repeat: _r, turn: _t, about: _a, step: _s, grow: _g, ...attrs } = element.attrs
  const copies = element.name === 'g' ? copiesOf(element.attrs) : null
  const sizeOf = (e) => 1 + e.children.reduce((sum, child) => sum + sizeOf(child), 0)
  if (!copies) return { ...element, attrs, children }
  const bare = (e) => ({ ...e, attrs: Object.fromEntries(Object.entries(e.attrs).filter(([key]) => key !== 'id')), children: e.children.filter((c) => c.name !== 'clipPath' && c.name !== 'defs' && c.name !== 'title').map(bare) })
  const once = children.map(bare)
  count.n += copies.length * (1 + once.reduce((sum, child) => sum + sizeOf(child), 0))
  if (count.n > DRAW_LIMITS.drawn) refuse('too-many', 'the drawing repeats into too many shapes')
  const clips = []
  const collect = (e) => { if (e.name === 'clipPath') clips.push(e); else e.children.forEach(collect) }
  children.forEach(collect)
  return { ...element, attrs, children: [...clips, ...copies.map((transform) => ({ name: 'g', attrs: transform ? { transform } : {}, children: once }))] }
}

const NAMED = new RegExp(`^(${SLOTS.join('|')})(-dark|-light)?$`)
/**
 * The colors of a drawing: the design's five by name, each also darker or lighter, and up to three of its own. Any other
 * color becomes the nearest the design has, so no drawing adds a palette of its own.
 */
export function painter(colors, more = {}) {
  const tokens = {}
  const extra = new Set()
  // (lift: the whole drawing lighter or darker, where it could hardly be seen, measure.mjs hardToSee)
  const lift = (hex) => tint(more.lift ? lifted(hex, more.lift) : hex)
  // (tint: what was one color of its own is one of the design's, its light and dark sides kept)
  const tint = (hex) => { const { from, slot } = more.tint ?? {}, [a, b] = from ? [hslOf(hex), hslOf(from)] : []; return from && (Math.min(a.c, b.c) < 0.08 ? Math.abs(a.c - b.c) < 0.12 : Math.abs(((a.h - b.h + 540) % 360) - 180) < 40) ? lifted(colors[slot], a.l - b.l) : hex }
  // (faint: only so much of a color of its own is left in the page's; the design's five are faded before they come here)
  const fade = (hex) => (more.faint ? toHex(rgbOf(hex).map((v, i) => v * more.faint + rgbOf(colors.page)[i] * (1 - more.faint))) : hex)
  const plain = Object.fromEntries(SLOTS.flatMap((slot) => [[slot, colors[slot]], [`${slot}-dark`, shade(colors[slot], 'dark')], [`${slot}-light`, shade(colors[slot], 'light')]]))
  const table = Object.fromEntries(Object.entries(plain).map(([name, hex]) => [name, lift(hex)]))
  const swap = (name) => { const found = NAMED.exec(name); return more.swap?.[found[1]] ? `${more.swap[found[1]]}${found[2] ?? ''}` : name }
  const nearest = (hex) => Object.keys(plain).reduce((best, name) => (distance(plain[name], hex) < distance(plain[best], hex) ? name : best), 'main')
  return {
    tokens, extra,
    /** → { value, token } */
    read(said) {
      const word = String(said).trim().toLowerCase()
      if (word === 'none' || word === 'transparent') return { value: 'none' }
      if (/^url\(/.test(word)) return { value: 'none' } // no gradients: a flat color is asked for
      const named = word.replace(/^var\(--|\)$/g, '')
      if (NAMED.test(named)) { const name = swap(named); tokens[name] = table[name]; return { value: table[name], token: name } }
      const hex = hexOf(word) ?? { white: '#ffffff', black: '#111111' }[word]
      if (hex) {
        const name = nearest(hex)
        if (distance(plain[name], hex) < 24) { tokens[name] = table[name]; return { value: table[name], token: name } }
        if (extra.has(hex) || extra.size < DRAW_LIMITS.extraColors) { extra.add(hex); return { value: fade(lift(hex)) } }
        tokens[name] = table[name]
        return { value: table[name], token: name }
      }
      tokens.main = table.main
      return { value: table.main, token: 'main' }
    },
  }
}

// ---- where it is -----------------------------------------------------------------------------------------------------

const union = (a, b) => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])])
const overlap = (a, b) => { const r = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]; return r[2] > r[0] && r[3] > r[1] ? r : null }

/** Points along a path. steps: how many to a curve. */
export function pathPoints(d, steps) {
  try { return pathRings(d, steps).flat() } catch { return refuse('broken', 'the drawing has a line that cannot be read') }
}

// So many that the crest of a curve as large as a page is less than a unit past them: a note is cut at its drawing's box.
const BOX_STEPS = 32
function pointsOf({ name, attrs: a }) {
  const n = (key) => Number(a[key] ?? 0)
  const ring = (cx, cy, rx, ry) => Array.from({ length: BOX_STEPS * 2 }, (_, i) => [cx + Math.cos((i * Math.PI) / BOX_STEPS) * rx, cy + Math.sin((i * Math.PI) / BOX_STEPS) * ry])
  if (name === 'rect') return [[n('x'), n('y')], [n('x') + n('width'), n('y')], [n('x'), n('y') + n('height')], [n('x') + n('width'), n('y') + n('height')]]
  if (name === 'circle') return ring(n('cx'), n('cy'), n('r'), n('r'))
  if (name === 'ellipse') return ring(n('cx'), n('cy'), n('rx'), n('ry'))
  if (name === 'line') return [[n('x1'), n('y1')], [n('x2'), n('y2')]]
  if (name === 'path') return pathPoints(a.d ?? '', BOX_STEPS)
  const all = numbers(a.points)
  return Array.from({ length: Math.floor(all.length / 2) }, (_, i) => [all[i * 2], all[i * 2 + 1]])
}

const moved = (transform) => { try { return matrixOf(transform) } catch { return refuse('broken', 'the drawing moves a part in a way that cannot be read') } }

/** The box a part fills, clips counted, or null for nothing drawn. */
function boundsOf(element, clips, matrix = IDENTITY, inherited = {}) {
  if (element.name === 'clipPath' || element.name === 'title' || element.name === 'defs') return null
  const at = times(matrix, element.attrs.transform ? moved(element.attrs.transform) : IDENTITY)
  const paint = { fill: element.attrs.fill ?? inherited.fill, stroke: element.attrs.stroke ?? inherited.stroke, width: element.attrs['stroke-width'] ?? inherited.width }
  let box = null
  if (SHAPES.has(element.name)) {
    if (paint.fill === 'none' && (!paint.stroke || paint.stroke === 'none')) return null
    const half = paint.stroke && paint.stroke !== 'none' ? ((Number(paint.width ?? 1) || 0) / 2) * Math.hypot(at[0], at[1]) : 0
    for (const [x, y] of pointsOf(element)) {
      const [px, py] = [at[0] * x + at[2] * y + at[4], at[1] * x + at[3] * y + at[5]]
      if (!Number.isFinite(px) || !Number.isFinite(py) || Math.abs(px) > 1e5 || Math.abs(py) > 1e5) refuse('broken', 'the drawing has a point that is nowhere')
      box = union(box, [px - half, py - half, px + half, py + half])
    }
  }
  for (const child of element.children) box = union(box, boundsOf(child, clips, at, paint))
  const clip = /#([\w.-]+)/.exec(element.attrs['clip-path'] ?? '')?.[1]
  if (box && clip && clips.has(clip)) {
    const cut = clips.get(clip).children.reduce((all, child) => union(all, boundsOf(child, clips, at, {})), null)
    box = cut && overlap(box, cut)
  }
  return box
}

// ---- writing it out --------------------------------------------------------------------------------------------------

function write(element, brush) {
  if (element.name === 'title' || (element.name === 'defs' && !element.children.length)) return ''
  let attrs = ''
  for (const [key, value] of Object.entries(element.attrs)) {
    if (key === 'fill' || key === 'stroke') {
      const { value: hex, token } = brush.read(value)
      attrs += ` ${key}="${hex}"${token ? ` data-sb-token-${key}="${token}"` : ''}`
    } else if (NUMBERS.has(key)) { const n = Number.parseFloat(value); if (Number.isFinite(n)) attrs += ` ${key}="${f(n)}"` }
    else attrs += ` ${key}="${value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')}"`
  }
  const inner = element.children.map((child) => write(child, brush)).join('')
  return inner ? `<${element.name}${attrs}>${inner}</${element.name}>` : `<${element.name}${attrs}/>`
}

/**
 * A drawing read: { says, groups: { back, main, small, front } (trees), clips }. Parts outside the four groups are the
 * main thing's. `page`: { width, height }; a drawing made in another box is set over the page.
 */
export function readDrawing(answer, page) {
  try { return readTree(answer, page) } catch (error) {
    if (error instanceof DrawingRefused) throw error
    // whatever else can't be read is a drawing that can't be used, never the end of a design
    throw new DrawingRefused('broken', 'the drawing cannot be read')
  }
}
function readTree(answer, page) {
  const svg = parse(svgIn(answer))
  const count = { n: 0 }
  const spreadTree = spreadOut(svg, count)
  const says = String(/<title>([^<]*)<\/title>/i.exec(String(answer))?.[1] ?? '').replace(/[<>&"]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
  const [vx = 0, vy = 0, vw = page.width, vh = page.height] = numbers(svg.attrs.viewBox)
  const fits = !(vw > 0 && vh > 0) || (Math.abs(vw - page.width) < 2 && Math.abs(vh - page.height) < 2 && !vx && !vy)
  const over = fits ? null : `scale(${f(page.width / vw)} ${f(page.height / vh)}) translate(${f(-vx)} ${f(-vy)})`
  const clips = new Map()
  const groups = Object.fromEntries(GROUPS.map((id) => [id, []]))
  const collect = (element) => { if (element.name === 'clipPath' && element.attrs.id) clips.set(element.attrs.id, element); element.children.forEach(collect) }
  collect(spreadTree)
  for (const child of spreadTree.children) {
    if (child.name === 'title' || child.name === 'defs' || child.name === 'clipPath') continue
    groups[GROUPS.includes(child.attrs.id) ? child.attrs.id : 'main'].push(child)
  }
  if (!GROUPS.some((id) => groups[id].length)) refuse('none', 'nothing is drawn')
  const inherit = Object.fromEntries(['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'].filter((key) => svg.attrs[key]).map((key) => [key, svg.attrs[key]]))
  // drawn, but nowhere on the page: said now, while it can be asked for again
  const onPage = ([x1, y1, x2, y2]) => Math.min(x2, page.width) - Math.max(x1, 0) >= 2 && Math.min(y2, page.height) - Math.max(y1, 0) >= 2
  const boxes = GROUPS.filter((id) => groups[id].length).map((id) => boundsOf({ name: 'g', attrs: over ? { transform: over } : {}, children: groups[id] }, clips))
  if (!boxes.some((box) => box && onPage(box))) refuse('none', `nothing is drawn on the page, which is ${page.width} by ${page.height} from its top left corner`)
  return { says, over, clips, groups, inherit }
}

/**
 * A drawing's groups as notes of the page, each cut at the page's edge. change: { [group]: { scale, dx, dy, swap, lift, tint: { from, slot }, gone }, ground: { x, y, r, fill } }.
 * → { parts: [{ group, box: { x, y, w, h }, full: [x1, y1, x2, y2] (before the cut), svg, tokens }], extra: how many colors of its own }
 */
export function drawingParts(drawing, colors, page, change = {}) {
  const { ground } = change
  if (ground && !drawing.over) drawing = { ...drawing, groups: { ...drawing.groups, back: [...drawing.groups.back, { name: 'circle', attrs: { cx: f(ground.x), cy: f(ground.y), r: f(ground.r), fill: ground.fill }, children: [] }] } }
  const parts = []
  const extra = new Set()
  const whole = [0, 0, page.width, page.height]
  for (const group of GROUPS) {
    const how = change[group] ?? {}
    if (!drawing.groups[group].length || how.gone) continue
    const brush = painter(colors, { swap: how.swap, lift: how.lift, tint: how.tint, faint: change.faint })
    // every part has a color of its own: what names none is the main color, never the browser's black
    let body = { name: 'g', attrs: { fill: 'main', ...drawing.inherit, ...(drawing.over && { transform: drawing.over }) }, children: drawing.groups[group] }
    let full = boundsOf(body, drawing.clips)
    if (!full) continue
    if (how.scale || how.dx || how.dy) {
      const s = how.scale ?? 1, cx = (full[0] + full[2]) / 2, cy = (full[1] + full[3]) / 2
      body = { name: 'g', attrs: { transform: `translate(${f(cx + (how.dx ?? 0))} ${f(cy + (how.dy ?? 0))}) scale(${f(s)}) translate(${f(-cx)} ${f(-cy)})` }, children: [body] }
      full = boundsOf(body, drawing.clips)
    }
    // the whole drawing beside the words (measure.mjs clearOf); what is behind everything stays
    if (change.all && group !== 'back') {
      const { scale: s, x, y } = change.all
      body = { name: 'g', attrs: { transform: `translate(${f(x)} ${f(y)}) scale(${f(s)})` }, children: [body] }
      full = boundsOf(body, drawing.clips)
    }
    const cut = overlap(full, whole)
    if (!cut) continue
    // a whisker past what is drawn, inside the page, on whole numbers
    const [x1, y1, x2, y2] = [Math.max(0, Math.floor(cut[0] - 1)), Math.max(0, Math.floor(cut[1] - 1)), Math.min(page.width, Math.ceil(cut[2] + 1)), Math.min(page.height, Math.ceil(cut[3] + 1))]
    if (x2 - x1 < 4 || y2 - y1 < 4) continue
    const needed = new Set()
    const find = (e) => { const id = /#([\w.-]+)/.exec(e.attrs['clip-path'] ?? '')?.[1]; if (id && drawing.clips.has(id)) needed.add(id); e.children.forEach(find) }
    find(body)
    const inside = new Set()
    const hold = (e) => { if (e.name === 'clipPath' && e.attrs.id) inside.add(e.attrs.id); e.children.forEach(hold) }
    hold(body)
    const clips = [...needed].filter((id) => !inside.has(id)).map((id) => write(drawing.clips.get(id), brush)).join('')
    const marks = (clips ? `<defs>${clips}</defs>` : '') + write(body, brush)
    for (const hex of brush.extra) extra.add(hex)
    parts.push({ group, box: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, full, marks, tokens: { ...brush.tokens }, says: drawing.says })
  }
  if (!parts.length) refuse('none', 'nothing is drawn on the page')
  return { parts, extra: extra.size }
}

/** One part as a note. The engine's own cleaning has the last word. */
export function artNote(part, id, more = {}) {
  const { x, y, w, h } = part.box
  const title = part.says ? `<title>${part.says}</title>` : ''
  const clean = sanitizeArtwork(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}">${title}${part.marks}</svg>`)
  if (!clean.ok) refuse('unsafe', clean.message)
  if (clean.svg.length > DRAW_LIMITS.note) refuse('too-large', 'the drawing is too large for a note')
  return {
    kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: '', x, y, width: w, height: h,
    style: { role: 'art', borderWidth: 0, artwork: { svg: clean.svg, fit: 'meet', align: 'xMidYMid', tokens: part.tokens }, ...more },
  }
}
