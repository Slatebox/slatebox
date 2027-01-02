// tldraw (.tldr): its records, drawn as they were: shapes, sticky notes and words where they sat, as
// large and as turned, a child's place added to its frame's or group's; each with the color, fill,
// width, dashes and opacity tldraw gave it, its words in their size, font, weight and side; groups as
// groups, frames as frames with their name inside; arrows between things as lines with their words,
// also with an end on nothing (binding records in tldraw 2 and later, start/end bindings in older
// files); drawings, highlights and loose lines as pen strokes. One page after another, side by side.
// Pictures (an image shape and its asset's src: a data: address the file holds, or an https address)
// are photo notes where they sit (pictures.mjs); a bookmark or an embedded page is a card with its
// link. What a slate draws another way or not at all is counted and said (warnings). Colors, sizes and
// paddings are tldraw's own (defaultThemes.ts, default-shape-constants.ts, read 2026-12-31).
import { prepareShape } from 'slateboxjs/shapes'
import { STICKY_SHAPE } from '../../../imports/api/common/sticky-shape.mjs'
import { stickyStyle } from '../../../imports/api/common/note-look.mjs'
import { borderWidthFor } from '../../../imports/api/common/drawn-border.mjs'
import { checkCounts, cleanText, IMPORT_LIMITS, readJson, refuse, safeLink, sideBySide, tint } from '../common.mjs'
import { boxOf, drawnLine, listed, loops, num, place, pointAt, round, sizedNote, spread, STROKE_LIMITS, turnedAbout, within, WORDS_SIDE, WRAP_ROOM } from '../drawn.mjs'
import { checkTime } from '../budget.mjs'
import { pictureTaker } from '../pictures.mjs'

// tldraw's light theme. Each named color's line, the light fill it calls solid, its hatched fill, its ruled fill, and its sticky
// note's paper; then what its highlighter draws.
const COLORS = {
  black: ['#1d1d1d', '#e8e8e8', '#494949', '#363636', '#fce19c'], grey: ['#9fa8b2', '#eceef0', '#bcc3c9', '#bbc1c9', '#c0cad3'],
  'light-violet': ['#e085f4', '#f5eafa', '#e9acf8', '#e9abf7', '#dfb0f9'], violet: ['#ae3ec9', '#ecdcf2', '#bd63d3', '#be68d4', '#db91fd'],
  blue: ['#4465e9', '#dce1f8', '#6681ee', '#6580ec', '#8aa3ff'], 'light-blue': ['#4ba1f1', '#ddedfa', '#6fbbf8', '#7abaf5', '#9bc4fd'],
  yellow: ['#f1ac4b', '#f9f0e6', '#fecb92', '#f5c27a', '#fed49a'], orange: ['#e16919', '#f8e2d4', '#f78438', '#ea8643', '#faa475'],
  green: ['#099268', '#d3e9e3', '#39a785', '#0bad7c', '#6fc896'], 'light-green': ['#4cb05e', '#dbf0e0', '#65cb78', '#7ec88c', '#98d08a'],
  'light-red': ['#f87777', '#f4dadb', '#fe9e9e', '#f99a9a', '#f7a5a1'], red: ['#e03131', '#f4dadb', '#e55959', '#e75f5f', '#fc8282'],
  white: ['#ffffff', '#f5f5f5', '#f9f9f9', '#ffffff', '#ffffff'],
}
const MARKER = {
  black: '#fddd00', grey: '#cbe7f1', 'light-violet': '#ff88ff', violet: '#c77cff', blue: '#10acff', 'light-blue': '#00f4ff', yellow: '#fddd00', orange: '#ffa500',
  green: '#00ffc8', 'light-green': '#65f641', 'light-red': '#ff7fa3', red: '#ff636e', white: '#ffffff',
}
// A hatched fill is lines over a light ground: one plain color as light as the two together.
const HATCHED = 0.4
const colorsOf = (name) => listed(COLORS, name) ?? COLORS.black
const inkOf = (name) => colorsOf(name)[0]
// Its four sizes: how wide lines are, and how large words are in a shape or a sticky note, on their own, and on an arrow.
const STROKE = { s: 2, m: 3.5, l: 5, xl: 10 }
const LABEL = { s: 18, m: 22, l: 26, xl: 32 }
const WORDS = { s: 18, m: 24, l: 36, xl: 44 }
const ARROW_WORDS = { s: 18, m: 20, l: 24, xl: 28 }
const HAND = 'Indie Flower'
const FONTS = { draw: HAND, sans: 'IBM Plex Sans', serif: 'IBM Plex Serif', mono: 'IBM Plex Mono' }
const X_ALIGN = { start: 'left', 'start-legacy': 'left', middle: 'middle', 'middle-legacy': 'middle', end: 'right', 'end-legacy': 'right' }
const Y_ALIGN = { start: 'top', middle: 'middle', end: 'bottom' }
const LINE_HEIGHT = 1.35
const PADDING = 16
const NOTE = 200
// A frame's name stands inside it, on a band of its own, as an Excalidraw frame's does (excalidraw.mjs).
const FRAME_NAME = { fontSize: 16, offset: { x: 11, y: 8 }, band: 44 }
const PLAIN_HEADS = new Set(['arrow', 'triangle'])
const HEADINGS = [0, 2, 1.5, 1.17, 1, 0.83, 0.67]
const DEEPEST = 100

const sizeIn = (table, props) => (listed(table, props.size) ?? table.m) * (Math.abs(num(props.scale, 1)) || 1)
const byIndex = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

export function sniffTldraw(text) {
  return /^\s*\{[\s\S]{0,400}"tldrawFileFormatVersion"/.test(text)
}

/**
 * A shape's words as lines, each with the look of its first ones: { text, heavy, italic, scale, mixed }. props.richText is
 * TipTap's (tldraw 3), props.text plain (before). link: the one address a link among the words opens, when there is one.
 */
function linesOf(props) {
  const lines = []
  const seen = { link: null, links: 0, ruled: false }
  if (!props.richText) return { lines: String(props.text ?? '').slice(0, 20000).split(/\r\n?|\n/).map((text) => ({ text })), ...seen }
  let left = 20000
  let line = null
  const next = (lead = '', scale = 1) => { left -= 1; line = { text: lead, lead: lead.length, scale }; lines.push(line) }
  const walk = (node, depth, scale, lead) => {
    if (!node || typeof node !== 'object' || depth > 30 || left <= 0) return
    const inside = Array.isArray(node.content) ? node.content : []
    if (node.type === 'text') {
      if (!line) next()
      const text = String(node.text ?? '').slice(0, left)
      left -= text.length
      const marks = Array.isArray(node.marks) ? node.marks.slice(0, 20) : []
      const has = (name) => marks.some((mark) => mark?.type === name)
      const look = { heavy: has('bold') || scale !== 1, italic: has('italic') }
      if (has('underline') || has('strike')) seen.ruled = true
      const href = safeLink(marks.find((mark) => mark?.type === 'link')?.attrs?.href)
      if (href && href !== seen.link) { seen.links += 1; seen.link ??= href }
      if (text.trim() && line.heavy === undefined) Object.assign(line, look)
      else if (text.trim() && (line.heavy !== look.heavy || line.italic !== look.italic)) line.mixed = true
      line.text += text
    } else if (node.type === 'hardBreak') next()
    else if (['paragraph', 'heading', 'codeBlock'].includes(node.type)) {
      const large = node.type === 'heading' ? HEADINGS[within(Math.round(num(node.attrs?.level, 1)), 1, 6)] : 1
      next(lead, large)
      for (const child of inside) walk(child, depth + 1, large, '')
    } else {
      const start = within(Math.round(num(node.attrs?.start, 1)), 0, 1e6)
      for (const [k, child] of inside.entries()) {
        const mark = node.type === 'bulletList' ? '• ' : node.type === 'orderedList' ? `${start + k}. ` : node.type === 'taskList' ? (child?.attrs?.checked ? '☑ ' : '☐ ') : null
        // What an item holds after its first words stands under them.
        walk(child, depth + 1, scale, mark ? `${lead.replace(/\S/g, ' ')}${mark}` : k ? lead.replace(/\S/g, ' ') : lead)
      }
    }
  }
  walk(props.richText, 0, 1, '')
  return { lines, ...seen }
}

/** Points through a shape's own box, as an outline; null for one that a slate has a shape for. flip: mirrored in tldraw. */
function outlineOf(geo, w, h, flipX, flipY) {
  const X = (x) => round(flipX ? w - x : x)
  const Y = (y) => round(flipY ? h - y : y)
  const through = (points) => points.map(([x, y], k) => `${k ? 'L' : 'M'} ${X(x)} ${Y(y)}`).join(' ')
  const closed = (...points) => `${through(points)} Z`
  const round4 = (...points) => points.map(([x, y]) => `${X(x)} ${Y(y)}`).join(' ')
  // Corners evenly round a ring, the first at the top, stretched to the box.
  const ring = (count, near = null) => {
    const points = Array.from({ length: near ? count * 2 : count }, (_, k) => {
      const far = near && k % 2 ? near : 1
      const angle = -Math.PI / 2 + (k * 2 * Math.PI) / (near ? count * 2 : count)
      return [Math.cos(angle) * far, Math.sin(angle) * far]
    })
    const box = boxOf(points)
    return closed(...points.map(([x, y]) => [((x - box.x) / box.width) * w, ((y - box.y) / box.height) * h]))
  }
  const slant = Math.min(w, h) * 0.38
  const [side, top] = [w * 0.16, h * 0.16]
  // The engine stretches a plain rectangle's border with it: on a long one two sides come out thicker, so it is drawn as an outline.
  if (geo === 'rectangle') { const long = (w * 60) / (h * 100); return long > 1.5 || long < 0.67 ? closed([0, 0], [w, 0], [w, h], [0, h]) : null }
  if (geo === 'triangle') return flipY ? closed([w / 2, 0], [w, h], [0, h]) : null
  if (geo === 'pentagon') return ring(5)
  if (geo === 'hexagon') return ring(6)
  if (geo === 'octagon') return ring(8)
  if (geo === 'star') return ring(5, 0.5)
  if (geo === 'rhombus') return closed([slant, 0], [w, 0], [w - slant, h], [0, h])
  if (geo === 'rhombus-2') return closed([0, 0], [w - slant, 0], [w, h], [slant, h])
  if (geo === 'trapezoid') return closed([slant, 0], [w - slant, 0], [w, h], [0, h])
  if (geo === 'arrow-right') return closed([0, top], [w - slant, top], [w - slant, 0], [w, h / 2], [w - slant, h], [w - slant, h - top], [0, h - top])
  if (geo === 'arrow-left') return closed([slant, 0], [slant, top], [w, top], [w, h - top], [slant, h - top], [slant, h], [0, h / 2])
  if (geo === 'arrow-up') return closed([w / 2, 0], [w, slant], [w - side, slant], [w - side, h], [side, h], [side, slant], [0, slant])
  if (geo === 'arrow-down') return closed([side, 0], [w - side, 0], [w - side, h - slant], [w, h - slant], [w / 2, h], [0, h - slant], [side, h - slant])
  if (geo === 'x-box') return `${closed([0, 0], [w, 0], [w, h], [0, h])} ${closed([0, 0], [w, h])} ${closed([w, 0], [0, h])}`
  if (geo === 'check-box') {
    const size = Math.min(w, h) * 0.82
    const at = (x, y) => [(w - size) / 2 + size * x, (h - size) / 2 + size * y]
    return `${closed([0, 0], [w, 0], [w, h], [0, h])} ${closed(at(0.25, 0.52), at(0.45, 0.82), at(0.82, 0.22), at(0.45, 0.82))}`
  }
  if (geo === 'oval') {
    // Two half rounds and what is straight between them; 0.5523 is a quarter round's own bend.
    const r = Math.min(w, h) / 2
    const k = r * 0.4477
    return `M ${round4([r, 0])} L ${round4([w - r, 0])} C ${round4([w - k, 0], [w, k], [w, r])} L ${round4([w, h - r])} C ${round4([w, h - k], [w - k, h], [w - r, h])} L ${round4([r, h])} C ${round4([k, h], [0, h - k], [0, h - r])} L ${round4([0, r])} C ${round4([0, k], [k, 0], [r, 0])} Z`
  }
  if (geo === 'heart') {
    const at = (x, y) => [w * x, h * y]
    return `M ${round4(at(0.5, 1))} C ${round4(at(0.35, 0.86), at(0, 0.62), at(0, 0.3))} C ${round4(at(0, 0.1), at(0.12, 0), at(0.27, 0))} C ${round4(at(0.38, 0), at(0.46, 0.06), at(0.5, 0.17))} C ${round4(at(0.54, 0.06), at(0.62, 0), at(0.73, 0))} C ${round4(at(0.88, 0), at(1, 0.1), at(1, 0.3))} C ${round4(at(1, 0.62), at(0.65, 0.86), at(0.5, 1))} Z`
  }
  if (geo === 'cloud') {
    const at = (x, y) => [w * x, h * y]
    return `M ${round4(at(0.25, 0.25))} C ${round4(at(0.05, 0.25), at(0, 0.5), at(0.16, 0.55))} C ${round4(at(0, 0.66), at(0.18, 0.9), at(0.31, 0.8))} C ${round4(at(0.4, 1), at(0.7, 1), at(0.8, 0.8))} C ${round4(at(1, 0.8), at(1, 0.6), at(0.875, 0.5))} C ${round4(at(1, 0.3), at(0.8, 0.1), at(0.625, 0.2))} C ${round4(at(0.5, 0.05), at(0.3, 0.05), at(0.25, 0.25))} Z`
  }
  return null
}
const GEO = { rectangle: 'rectangle', ellipse: 'ellipse', diamond: 'diamond', triangle: 'triangle' }

/** A half-size number's value from its 16 bits. */
function halfOf(bits) {
  const sign = bits & 0x8000 ? -1 : 1
  const power = (bits >> 10) & 0x1f
  const rest = bits & 0x3ff
  if (power === 31) return 0
  return sign * (power ? 2 ** (power - 15) * (1 + rest / 1024) : (rest / 1024) * 2 ** -14)
}

/**
 * A stroke's points in the shape's own place: [x, y, pressure]. Written out ({ points }), or packed (path): the first point as
 * numbers of 4 bytes, each after it as its way from the one before, 2 bytes a number; with no pressure (dim 2) two numbers a point.
 */
function segmentPoints(segment, most) {
  if (Array.isArray(segment?.points)) return spread(segment.points, most).map((p) => [num(p?.x), num(p?.y), within(num(p?.z, 0.5), 0, 1)])
  if (typeof segment?.path !== 'string') return []
  const bytes = Buffer.from(segment.path, 'base64')
  const each = segment.dim === 2 ? 2 : 3
  if (bytes.length < each * 4) return []
  const at = Array.from({ length: each }, (_, k) => num(bytes.readFloatLE(k * 4)))
  const points = [[at[0], at[1], within(at[2] ?? 0.5, 0, 1)]]
  // Only every so-many-th is kept of a very long one, and the last (each is a step from the one before, so all are read).
  const count = Math.floor((bytes.length - each * 4) / (each * 2)), step = Math.max(1, Math.ceil(count / most))
  for (let n = 1; n <= count; n += 1) {
    const from = each * 4 + (n - 1) * each * 2
    for (let k = 0; k < each; k += 1) at[k] += halfOf(bytes.readUInt16LE(from + k * 2))
    if (n % step === 0 || n === count) points.push([at[0], at[1], within(at[2] ?? 0.5, 0, 1)])
  }
  return points
}

/** An arc from a to b, `bend` px out to one side in the middle, as points; straight when it hardly bends. */
function arc(a, b, bend) {
  const long = Math.hypot(b.x - a.x, b.y - a.y)
  if (!long || Math.abs(bend) < 1) return [a, b]
  const out = { x: (-(b.y - a.y) / long) * bend * 2, y: ((b.x - a.x) / long) * bend * 2 }
  const top = { x: (a.x + b.x) / 2 + out.x, y: (a.y + b.y) / 2 + out.y }
  return Array.from({ length: 25 }, (_, k) => {
    const t = k / 24
    const at = (key) => (1 - t) ** 2 * a[key] + 2 * t * (1 - t) * top[key] + t ** 2 * b[key]
    return { x: at('x'), y: at('y') }
  })
}

export function readTldraw(input) {
  const file = typeof input === 'string' ? readJson(input, 'tldraw') : input
  const records = Array.isArray(file?.records) ? file.records : null
  if (!records && file?.document?.pages && file.document.version !== undefined) refuse('This file is from the first version of tldraw. Open it at tldraw.com, save it there, and bring the new file.')
  if (!records || file.tldrawFileFormatVersion === undefined) refuse('This is not a tldraw file (.tldr): it holds no records.')
  if (records.length > 50000) refuse('The tldraw file holds more than 50,000 records; a slate holds up to 1,000 notes.', 'diagram_too_large')
  const shapes = new Map()
  const pages = []
  const assets = new Map()
  // An arrow's two ends: binding records (tldraw 2 and later), else its own start and end (older files).
  const ends = new Map()
  for (const record of records) {
    if (!record || typeof record !== 'object') continue
    if (record.typeName === 'shape' && typeof record.id === 'string') shapes.set(record.id, record)
    else if (record.typeName === 'asset' && typeof record.id === 'string') assets.set(record.id, record)
    else if (record.typeName === 'page') pages.push(record)
    else if (record.typeName === 'binding' && record.type === 'arrow') {
      const end = ends.get(record.fromId) ?? {}
      end[record.props?.terminal === 'start' ? 'start' : 'end'] = { id: String(record.toId), anchor: record.props?.normalizedAnchor }
      ends.set(record.fromId, end)
    }
  }
  pages.sort((a, b) => byIndex(String(a.index ?? ''), String(b.index ?? '')))
  const told = { videos: 0, cards: 0, plainCards: 0, unknown: 0, empty: 0, blank: 0, hatched: 0, ruledFill: 0, heads: 0, bends: 0, loose: 0, looseDashed: 0, lineWords: 0, links: 0, wordLinks: 0, fills: 0, cropped: 0, nested: 0, hand: false, mixed: 0, ruled: 0, markers: 0, small: 0, large: 0, crowded: 0, under: 0, cut: 0 }
  const pictures = pictureTaker()

  // Where a shape stands on its page: its own place, turn and opacity on top of its parents' (frames and groups), and the
  // outermost group it is in.
  const standing = new Map()
  const stand = (id, depth = 0) => {
    if (standing.has(id)) return standing.get(id)
    const shape = shapes.get(id)
    const nowhere = { x: 0, y: 0, angle: 0, opacity: 1, page: null }
    if (!shape || depth > DEEPEST) return nowhere
    standing.set(id, nowhere) // (a shape that is its own parent ends here)
    const parent = String(shape.parentId ?? '')
    const base = parent.startsWith('shape:') ? stand(parent, depth + 1) : { ...nowhere, page: parent }
    const at = turnedAbout({ x: base.x + place(shape.x), y: base.y + place(shape.y) }, base, base.angle)
    const isGroup = shapes.get(parent)?.type === 'group'
    if (isGroup && base.group) told.nested += 1
    const here = { x: place(at.x), y: place(at.y), angle: base.angle + num(shape.rotation), opacity: base.opacity * within(num(shape.opacity, 1), 0, 1), page: base.page, ...(isGroup && { group: base.group ?? parent }), ...(!isGroup && base.group && { group: base.group }) }
    standing.set(id, here)
    return here
  }
  // What lies behind comes first: a page's shapes in their order, each with what it holds after it.
  const children = new Map()
  for (const shape of shapes.values()) {
    const parent = String(shape.parentId ?? '')
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent).push(shape)
  }
  const ordered = []
  const gone = new Set()
  const gather = (parent, depth) => {
    if (depth > DEEPEST) return
    for (const shape of (children.get(parent) ?? []).sort((a, b) => byIndex(String(a.index ?? ''), String(b.index ?? '')))) {
      if (gone.has(shape.id)) continue
      gone.add(shape.id)
      ordered.push(shape)
      gather(shape.id, depth + 1)
    }
  }
  for (const parent of [...pages.map((page) => String(page.id)), ...[...children.keys()].filter((key) => !key.startsWith('shape:')), ...children.keys()]) gather(parent, 0)
  // The top of what each frame holds, for its name to stand clear of it.
  const frameTop = new Map()
  for (const shape of ordered) if (shapes.get(shape.parentId)?.type === 'frame' && shape.type !== 'arrow') frameTop.set(shape.parentId, Math.min(frameTop.get(shape.parentId) ?? Infinity, num(shape.y)))

  const byPage = new Map()
  // (what stands on no page the file has goes with the first)
  const known = new Set(pages.map((page) => page.id))
  const pageOf = (named) => {
    const id = known.has(named) || !pages.length ? named : pages[0].id
    if (!byPage.has(id)) byPage.set(id, { notes: [], lines: [], strokes: [] })
    return byPage.get(id)
  }
  let strokes = 0
  let strokePoints = 0
  const pen = (page, stroke) => {
    if (strokes >= IMPORT_LIMITS.notes || strokePoints + stroke.points.length > STROKE_LIMITS.all) {
      told.crowded += 1
      return false
    }
    strokes += 1
    strokePoints += stroke.points.length
    page.strokes.push(stroke)
    return true
  }
  const turned = (at) => {
    const degrees = round((at.angle * 180) / Math.PI) % 360
    return degrees ? { rotationAngle: degrees } : {}
  }
  const seen = (at) => (at.opacity < 1 ? { opacity: round(at.opacity) } : {})
  const grouped = (at) => (at.group ? { group: at.group } : {})
  // A box from its top left corner, turned about it: where the note stands before its own turn, which is about its middle.
  const boxAt = (at, width, height) => {
    const middle = turnedAbout({ x: at.x + width / 2, y: at.y + height / 2 }, at, at.angle)
    return { x: middle.x - width / 2, y: middle.y - height / 2, width, height }
  }
  /** A shape's words and their look. table: how large they are here. */
  const wordsOf = (props, table) => {
    const { lines, link, links, ruled } = linesOf(props)
    const kept = lines.map((line) => ({ ...line, text: cleanText(line.text) }))
    while (kept.length && !kept[0].text) kept.shift()
    while (kept.length && !kept.at(-1).text) kept.pop()
    if (!kept.length) return { text: '', size: sizeIn(table, props), long: 0, look: {} }
    const size = round(within(sizeIn(table, props), 1, 500))
    const lead = kept.find((line) => line.text)
    if (ruled) told.ruled += 1
    if (kept.some((line) => line.mixed || (line.text && Boolean(line.italic) !== Boolean(lead.italic)))) told.mixed += 1
    if (links > (props.url ? 0 : 1)) told.wordLinks += 1
    const font = listed(FONTS, props.font) ?? HAND
    if (font === HAND) told.hand = true
    const sized = (line) => round(within(size * (line.scale ?? 1), 1, 500))
    const own = kept.slice(0, 100).map((line) => {
      const differs = line.text && { ...(sized(line) !== sized(lead) && { fontSize: sized(line) }), ...(Boolean(line.heavy) !== Boolean(lead.heavy) && { weight: line.heavy ? 'bold' : 'normal' }) }
      return differs && Object.keys(differs).length ? differs : null
    })
    // (the engine gives an empty line no height once the lines of a note look different: it goes)
    const plain = !own.some(Boolean)
    const shown = plain ? kept.map((line) => [line]) : kept.map((line, k) => [line, own[k]]).filter(([line]) => line.text)
    return {
      text: shown.map(([line]) => line.text).join('\n'),
      size,
      link,
      long: Math.max(...kept.map((line) => line.text.length * sized(line) * (line.heavy ? 0.6 : font === 'IBM Plex Mono' ? 0.6 : 0.52))),
      tall: kept.reduce((sum, line) => sum + sized(line) * LINE_HEIGHT, 0),
      look: {
        fontSize: sized(lead), fontFamily: font, lineHeight: LINE_HEIGHT,
        // This font's joined fi leaves a gap after it; any spacing at all sets the two letters apart (excalidraw.mjs).
        ...(font === HAND && { letterSpacing: 0.001 }),
        ...(lead.heavy && { fontWeight: 700 }),
        ...(lead.italic && { fontStyle: 'italic' }),
        ...(!plain && { textLines: shown.map(([, one]) => one ?? null) }),
      },
    }
  }
  // Words set to a side stand as far from it as tldraw keeps them.
  const sides = (props, scale, lean = { x: 0, y: 0 }) => {
    const x = listed(X_ALIGN, props.align) ?? 'middle'
    const y = listed(Y_ALIGN, props.verticalAlign) ?? 'middle'
    const inset = round(PADDING * scale - WORDS_SIDE)
    const offset = { x: x === 'left' ? inset : x === 'right' ? -inset : round(lean.x), y: y === 'top' ? inset : y === 'bottom' ? -inset : round(lean.y) }
    return { textXAlign: x, textYAlign: y, ...((offset.x || offset.y) && { textOffset: offset }) }
  }
  const dashed = (props) => (props.dash === 'dashed' || props.dash === 'dotted' ? { borderStyle: props.dash } : {})
  const linkOf = (props, words) => {
    const link = safeLink(props.url) ?? words?.link
    return link ? { link } : {}
  }
  const paper = (props, page, box) => {
    const [, solid, pattern, ruled] = colorsOf(props.color)
    // (strokes are drawn over the notes here: one that lay under a filled shape comes out)
    if (props.fill && props.fill !== 'none') for (const s of page.strokes) if (!s.under && meets(s.box, box)) { s.under = true; told.under += 1 }
    if (props.fill === 'solid') return solid
    if (props.fill === 'fill') return inkOf(props.color)
    if (props.fill === 'pattern') { told.hatched += 1; return tint(pattern, HATCHED) }
    if (props.fill === 'lined-fill') { told.ruledFill += 1; return ruled }
    if (props.fill === 'semi') return '#fcfffe'
    // No fill: see-through where it lies over something, else white paper.
    return page.notes.length <= IMPORT_LIMITS.notes && page.notes.some((other) => !other.frame && meets(other, box)) ? 'transparent' : '#ffffff'
  }

  for (const shape of ordered) {
    checkTime()
    const props = shape.props && typeof shape.props === 'object' ? shape.props : {}
    const at = stand(shape.id)
    const page = pageOf(at.page)
    const scale = Math.abs(num(props.scale, 1)) || 1
    const width = Math.abs(place(props.w))
    const height = Math.abs(place(props.h))
    const key = shape.id
    if (shape.type === 'geo') {
      const tall = height + Math.max(0, place(props.growY))
      if (width <= 0 || tall <= 0) { told.empty += 1; continue }
      const words = wordsOf(props, LABEL)
      const box = sizedNote(boxAt(at, width, tall), told)
      const d = outlineOf(props.geo, box.width, box.height, props.flipX === true, props.flipY === true)
      const drawn = d ? prepareShape({ name: 'Shape', d }) : null
      const outline = drawn?.ok ? d : null
      const name = listed(GEO, props.geo) ?? 'rectangle'
      if (!outline && !listed(GEO, props.geo)) told.unknown += 1
      const bare = props.dash === 'none'
      // tldraw writes in the middle of the shape's box, a slate in the middle of the room its outline leaves.
      const room = outline && drawn.shape.textBox
      const lean = room ? { x: (0.5 - room.x - room.w / 2) * box.width, y: (0.5 - room.y - room.h / 2) * box.height } : undefined
      page.notes.push({
        key, text: words.text, ...(outline ? { outline } : { shape: name }), ...box, fill: paper(props, page, box), bare: !props.fill || props.fill === 'none', stroke: inkOf(props.color), ...(bare && { noBorder: true }), color: inkOf(props.labelColor),
        ...linkOf(props, words), ...grouped(at),
        look: { borderWidth: bare ? 0 : borderWidthFor(sizeIn(STROKE, props), outline ? 'custom' : name, box.width, box.height), ...dashed(props), ...seen(at), ...turned(at), ...words.look, ...sides(props, scale, lean) },
      })
    } else if (shape.type === 'note') {
      const words = wordsOf(props, LABEL)
      const box = sizedNote(boxAt(at, NOTE * scale, (NOTE + Math.max(0, place(props.growY))) * scale), told)
      // How far the words were shrunk to fit: a share of their size, in files before 2026 the size itself.
      const fit = num(props.fontSizeAdjustment, 0)
      const shrunk = fit > 0 ? (fit <= 1 ? fit : Math.min(1, (fit * scale) / words.size)) : 1
      page.notes.push({
        key, text: words.text, shape: STICKY_SHAPE, ...box, slateStyle: { ...stickyStyle(colorsOf(props.color)[4]), foregroundColor: props.labelColor && props.labelColor !== 'black' ? inkOf(props.labelColor) : '#000000' },
        ...linkOf(props, words), ...grouped(at), look: { ...words.look, ...(shrunk < 1 && words.text && { fontSize: round(words.look.fontSize * shrunk) }), ...sides(props, scale), ...seen(at), ...turned(at) },
      })
    } else if (shape.type === 'text') {
      const words = wordsOf(props, WORDS)
      if (!words.text) { told.empty += 1; continue }
      const own = props.autoSize === false && width > 0
      const side = listed(X_ALIGN, props.textAlign ?? props.align) ?? 'left'
      const long = own ? width * scale : Math.max(words.long, words.size)
      const rows = own ? Math.max(1, words.text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * words.size * 0.52) / long)), 0)) : 0
      const tall = own ? Math.max(words.tall, rows * words.size * LINE_HEIGHT) : words.tall
      // The note is wider than the words by the room the engine keeps beside them and grows away from the side they are set to; its
      // words begin at its top, where tldraw's do, however many lines they turn out to take. (tldraw keeps half of what a line is
      // taller than its letters above the first one, a slate none.)
      const wide = long * (own ? 1 : 1.12) + WRAP_ROOM
      const high = Math.max(tall + WRAP_ROOM, 30)
      const left = side === 'left' ? at.x - WORDS_SIDE : side === 'right' ? at.x + long + WORDS_SIDE - wide : at.x + long / 2 - wide / 2
      const middle = turnedAbout({ x: left + wide / 2, y: at.y - WORDS_SIDE + Math.round((words.size * (LINE_HEIGHT - 1)) / 2) + high / 2 }, at, at.angle)
      page.notes.push({
        key, text: words.text, shape: 'rectangle', ...sizedNote({ x: middle.x - wide / 2, y: middle.y - high / 2, width: wide, height: high }, told), textOnly: true, color: inkOf(props.color), ...linkOf(props, words), ...grouped(at),
        look: { ...words.look, textXAlign: side, textYAlign: 'top', ...(at.opacity < 1 && { textOpacity: round(at.opacity) }), ...turned(at) },
      })
    } else if (shape.type === 'frame') {
      if (width <= 0 || height <= 0) { told.empty += 1; continue }
      // tldraw writes a frame's name above it; here it stands inside, so a frame whose first shapes sit at its very top begins a little higher.
      const up = within(FRAME_NAME.band - (frameTop.get(key) ?? Infinity), 0, FRAME_NAME.band)
      const box = boxAt(at, width, height)
      page.notes.push({
        key, text: cleanText(props.name) || 'Frame', ...sizedNote({ ...box, y: box.y - up, height: height + up }, told), frame: true, look: turned(at),
        slateStyle: {
          backgroundColor: '#ffffff', borderColor: props.color && props.color !== 'black' ? inkOf(props.color) : '#717171', borderWidth: borderWidthFor(1.5, 'rectangle', width, height), foregroundColor: '#1d1d1d',
          fontSize: FRAME_NAME.fontSize, textXAlign: 'left', textYAlign: 'top', textOffset: { ...FRAME_NAME.offset },
        },
      })
    } else if (shape.type === 'image') {
      if (width <= 0 || height <= 0) { told.empty += 1; continue }
      const asset = typeof props.assetId === 'string' ? assets.get(props.assetId) : null
      const src = asset?.type === 'image' && typeof asset.props?.src === 'string' ? asset.props.src : typeof props.url === 'string' ? props.url : ''
      const picture = src ? pictures.take({ src }) : pictures.leaveOut('missing')
      if (picture.missing) continue
      const crop = props.crop && typeof props.crop === 'object' ? props.crop : null
      if (props.flipX || props.flipY || (crop && [crop.topLeft?.x, crop.topLeft?.y].some((n) => num(n) !== 0)) || (crop && [crop.bottomRight?.x, crop.bottomRight?.y].some((n) => num(n, 1) !== 1))) told.cropped += 1
      if (asset?.type === 'image' && safeLink(props.url)) told.links += 1
      page.notes.push({ key, picture: { ...picture, ...(cleanText(props.altText) && { alt: cleanText(props.altText) }) }, text: '', ...sizedNote(boxAt(at, width, height), told), ...grouped(at), look: { ...seen(at), ...turned(at) } })
    } else if (shape.type === 'bookmark' || shape.type === 'embed') {
      const about = assets.get(props.assetId)?.props ?? {}
      const address = props.url ?? about.src
      const link = safeLink(address)
      const words = cleanText(about.title) || link || (/^http:\/\/\S{1,2000}$/.test(String(address)) ? String(address) : '')
      if (width <= 0 || height <= 0 || !words) { told.unknown += 1; continue }
      if (link) told.cards += 1
      else told.plainCards += 1
      page.notes.push({
        key, text: words, shape: 'roundedrectangle', ...sizedNote(boxAt(at, width, height), told), fill: '#ffffff', stroke: '#c0cad3', color: '#1d1d1d', ...(link && { link }), ...grouped(at),
        look: { borderWidth: 1, fontSize: 18, fontFamily: FONTS.sans, ...seen(at), ...turned(at) },
      })
    } else if (shape.type === 'draw' || shape.type === 'highlight' || shape.type === 'line') {
      const marker = shape.type === 'highlight'
      const wide = marker ? sizeIn(WORDS, props) * 1.12 : sizeIn(STROKE, props)
      let points
      if (shape.type === 'line') {
        const own = Object.values(props.points ?? props.handles ?? {}).filter((p) => p && typeof p === 'object').slice(0, STROKE_LIMITS.each).sort((a, b) => byIndex(String(a.index ?? ''), String(b.index ?? '')))
        const way = own.map((p) => ({ x: num(p.x), y: num(p.y) }))
        points = way.length > 1 ? drawnLine(props.spline === 'cubic' ? curveThrough(way) : way, false, false) : []
      } else {
        // As tldraw stretches a stroke: its points times its scale each way.
        const [sx, sy] = [num(props.scaleX, 1) || 1, num(props.scaleY, 1) || 1]
        const segments = (Array.isArray(props.segments) ? props.segments : []).slice(0, STROKE_LIMITS.each)
        const most = Math.max(2, Math.ceil((STROKE_LIMITS.each * 2) / Math.max(1, segments.length)))
        points = spread(segments.flatMap((segment) => segmentPoints(segment, most)), STROKE_LIMITS.each).map(([x, y, z]) => [x * sx, y * sy, z])
      }
      const drawn = points.map(([x, y, z]) => { const p = turnedAbout({ x: at.x + x, y: at.y + y }, at, at.angle); return [round(place(p.x)), round(place(p.y)), z] })
      if (!drawn.length) { told.blank += 1; continue }
      const color = marker ? listed(MARKER, props.color) ?? MARKER.black : inkOf(props.color)
      const size = within(round(marker || shape.type === 'line' ? wide : 1 + wide * 1.2), 1, 64)
      if (!pen(page, { key, points: drawn, box: boxOf(drawn), color, size, ...(marker ? { opacity: round(at.opacity * 0.4) } : seen(at)), ...grouped(at) })) continue
      if (marker) told.markers += 1
      if (!marker && shape.type === 'draw' && props.fill && props.fill !== 'none' && (props.isClosed || loops(drawn.map(([x, y]) => ({ x, y }))))) told.fills += 1
      if (props.dash === 'dashed' || props.dash === 'dotted') told.looseDashed += 1
    } else if (shape.type === 'video') told.videos += 1
    else if (shape.type !== 'arrow' && shape.type !== 'group') told.unknown += 1
  }

  // Arrows come last, once it is known what stands on the slate for them to end on.
  const boxes = new Map()
  for (const page of byPage.values()) {
    for (const one of [...page.notes, ...page.strokes]) {
      const box = one.box ?? one
      boxes.set(one.key, { ...box, note: !one.box, page })
      if (!one.group) continue
      const all = boxes.get(one.group)
      const corners = [[box.x, box.y], [box.x + box.width, box.y + box.height], ...(all ? [[all.x, all.y], [all.x + all.width, all.y + all.height]] : [])]
      boxes.set(one.group, { ...boxOf(corners), page })
    }
  }
  for (const shape of ordered) {
    if (shape.type !== 'arrow') continue
    checkTime()
    const props = shape.props && typeof shape.props === 'object' ? shape.props : {}
    const at = stand(shape.id)
    const page = pageOf(at.page)
    const bound = ends.get(shape.id) ?? {}
    const endOf = (name) => {
      const own = props[name] && typeof props[name] === 'object' ? props[name] : {}
      const to = bound[name] ?? (own.type === 'binding' ? { id: String(own.boundShapeId), anchor: own.normalizedAnchor } : null)
      const box = to ? boxes.get(to.id) : null
      // An end on a stroke or a group, which a line here cannot hold on to, stays at that spot.
      if (box && box.page === page) return { ...(box.note && { id: to.id }), x: box.x + box.width * within(num(to.anchor?.x, 0.5), 0, 1), y: box.y + box.height * within(num(to.anchor?.y, 0.5), 0, 1) }
      if (own.x === undefined && own.y === undefined) return null
      return turnedAbout({ x: at.x + place(own.x), y: at.y + place(own.y) }, at, at.angle)
    }
    const [start, end] = [endOf('start'), endOf('end')]
    if (!start || !end) { told.empty += 1; continue }
    const words = wordsOf(props, ARROW_WORDS)
    const head = (value) => Boolean(value) && value !== 'none'
    const [startArrow, endArrow] = [head(props.arrowheadStart), props.arrowheadEnd === undefined || head(props.arrowheadEnd)]
    told.heads += [startArrow && props.arrowheadStart, endArrow && (props.arrowheadEnd ?? 'arrow')].filter((kind) => kind && !PLAIN_HEADS.has(kind)).length
    const ink = inkOf(props.color)
    const wide = sizeIn(STROKE, props)
    const bend = props.kind === 'elbow' ? 0 : place(props.bend)
    const share = within(num(props.labelPosition, 0.5), 0.05, 0.95)
    if (words.link) told.links += 1
    if ((start.id || end.id) && start.id !== end.id) {
      const back = !start.id
      if (bend && Math.abs(bend) > 1) told.bends += 1
      if (words.text && (props.labelColor ?? 'black') !== 'black') told.lineWords += 1
      page.lines.push({
        from: back ? end.id : start.id, ...(start.id && end.id ? { to: end.id } : { toPoint: { x: (back ? start : end).x, y: (back ? start : end).y } }),
        label: words.text, startArrow: back ? endArrow : startArrow, endArrow: back ? startArrow : endArrow, dashed: props.dash === 'dashed', dotted: props.dash === 'dotted',
        look: {
          lineColor: ink, lineWidth: within(wide, 0.1, 64), lineType: props.kind === 'elbow' ? 'orthogonal' : Math.abs(bend) > 1 ? 'bezier' : 'straight', ...(at.opacity < 1 && { lineOpacity: round(at.opacity) }),
          ...(words.text && { labelFontSize: within(words.size, 8, 72) }), ...(words.text && share !== 0.5 && { labelPosition: round(back ? 1 - share : share) }),
        },
      })
      continue
    }
    const way = props.kind === 'elbow' ? [start, { x: (start.x + end.x) / 2, y: start.y }, { x: (start.x + end.x) / 2, y: end.y }, end] : arc(start, end, bend)
    if (Math.hypot(end.x - start.x, end.y - start.y) < 1 && Math.abs(bend) < 1) { told.empty += 1; continue }
    const drawn = drawnLine(way, startArrow, endArrow)
    if (!pen(page, { key: shape.id, points: drawn, box: boxOf(drawn), color: ink, size: within(wide, 1, 64), ...seen(at), ...grouped(at) })) continue
    told.loose += 1
    if (props.dash === 'dashed' || props.dash === 'dotted') told.looseDashed += 1
    if (words.text) {
      const mid = pointAt(way, share)
      const [w, h] = [words.long * 1.12 + WRAP_ROOM, words.tall + WRAP_ROOM]
      page.notes.push({ key: `${shape.id}:words`, text: words.text, shape: 'rectangle', x: mid.x - w / 2, y: mid.y - h / 2, width: w, height: h, over: true, fill: '#ffffff', noBorder: true, color: inkOf(props.labelColor), look: { ...words.look, borderWidth: 0 }, ...grouped(at) })
    }
  }

  // Two lines between the same shapes, one each way, lie on each other: their words stand nearer to where each begins.
  for (const { lines } of byPage.values()) {
    const ways = new Set(lines.filter((line) => line.to && line.label).map((line) => `${line.from}\n${line.to}`))
    for (const line of lines) if (line.to && line.label && line.look.labelPosition === undefined && ways.has(`${line.to}\n${line.from}`)) line.look.labelPosition = 0.3
  }

  // What reaches out of its frame, tldraw cuts off there.
  for (const shape of ordered) {
    const frame = shapes.get(shape.parentId)
    const [box, around] = [boxes.get(shape.id), boxes.get(frame?.id)]
    if (frame?.type === 'frame' && box && around && (box.x < around.x - 1 || box.y < around.y - 1 || box.x + box.width > around.x + around.width + 1 || box.y + box.height > around.y + around.height + 1)) told.cut += 1
  }

  // A shape with no fill never hides a stroke that was drawn across it.
  for (const page of byPage.values()) for (const note of page.notes) if (note.bare && page.strokes.some((s) => meets(s.box, note))) note.fill = 'transparent'
  const order = [...pages.map((p) => p.id), ...[...byPage.keys()].filter((id) => !pages.some((p) => p.id === id))]
  const laid = sideBySide(order.filter((id) => byPage.has(id)).map((id, index) => ({ ...byPage.get(id), index, name: cleanText(pages.find((p) => p.id === id)?.name) })))
  checkCounts(laid.notes.length, laid.lines.length)
  // Shapes and words come first: strokes take the room that is left.
  const room = IMPORT_LIMITS.notes - laid.notes.length
  if (laid.strokes.length > room) told.crowded += laid.strokes.splice(room).length
  const warnings = [...pictures.warnings()]
  const say = (n, one, many, rest) => n && warnings.push(`${plural(n, one, many)} ${rest}`)
  say(told.videos, 'video is', 'videos are', 'left out.')
  say(told.unknown, 'shape is', 'shapes are', `of a kind Slatebox does not know and ${told.unknown === 1 ? 'is' : 'are'} left out or drawn as a plain box.`)
  say(told.empty, 'thing with nothing to draw is', 'things with nothing to draw are', 'left out.')
  say(told.blank, 'drawing with no stroke in it is', 'drawings with no stroke in them are', 'left out.')
  say(told.crowded, 'drawing or loose line is', 'drawings and loose lines are', 'left out: the file holds more than a slate takes.')
  say(told.cards, 'bookmark or embedded page is', 'bookmarks and embedded pages are', `drawn as ${told.cards === 1 ? 'a card with its link' : 'cards with their links'}.`)
  say(told.plainCards, 'bookmark or embedded page is', 'bookmarks and embedded pages are', `drawn as ${told.plainCards === 1 ? 'a card' : 'cards'} without a link: a slate links only to https addresses.`)
  say(told.hatched, 'hatched fill is', 'hatched fills are', 'drawn as a plain color.')
  say(told.ruledFill, 'lined fill is', 'lined fills are', 'drawn as a plain color.')
  say(told.fills, 'closed drawing loses', 'closed drawings lose', `${told.fills === 1 ? 'its' : 'their'} fill.`)
  say(told.under, 'stroke that lay under a filled shape is', 'strokes that lay under filled shapes are', 'drawn over it.')
  say(told.markers, 'highlight lies', 'highlights lie', 'over what was highlighted, as a see-through stroke.')
  say(told.heads, 'arrowhead of another kind is', 'arrowheads of another kind are', 'drawn as a plain arrowhead.')
  say(told.bends, 'line with a bend of its own takes', 'lines with bends of their own take', "Slatebox's own way between the two ends.")
  say(told.loose, 'arrow that joins no two things is', 'arrows that join no two things are', `drawn with the pen: ${told.loose === 1 ? 'it does' : 'they do'} not follow a shape you move.`)
  say(told.looseDashed, 'dashed stroke becomes', 'dashed strokes become', 'a whole line.')
  say(told.lineWords, "line's words take", "lines' words take", "a slate's own color.")
  say(told.mixed, 'text with more than one look in a line takes', 'texts with more than one look in a line take', "each line's first.")
  say(told.ruled, 'underlined or struck text is', 'underlined or struck texts are', 'written without the line.')
  say(told.wordLinks, 'text with several links keeps', 'texts with several links keep', 'one of them.')
  say(told.links, 'link is', 'links are', 'left out: here a shape or words can hold one, a line or a picture can not.')
  say(told.cropped, 'cropped or mirrored picture is', 'cropped or mirrored pictures are', 'shown whole.')
  say(told.cut, 'shape reaches', 'shapes reach', `out of ${told.cut === 1 ? 'its' : 'their'} frame: tldraw cuts off that part, here it is shown.`)
  say(told.small, 'thing smaller than 20 pixels is', 'things smaller than 20 pixels are', 'drawn 20 pixels large.')
  say(told.large, 'thing larger than 5,000 pixels is', 'things larger than 5,000 pixels are', 'drawn 5,000 pixels large.')
  if (told.nested) warnings.push('A group inside another group is one with the outer group here.')
  if (told.hand) warnings.push(`Words in tldraw's hand-drawn font are set in ${HAND}.`)
  if (ordered.some((shape) => (shape.props?.dash ?? 'draw') === 'draw' && ['geo', 'arrow', 'line'].includes(shape.type))) warnings.push('The hand-drawn wobble of outlines is left out: they are drawn as clean lines.')
  return { type: 'graph', title: cleanText(pages[0]?.name) || null, positioned: true, notes: laid.notes.map(({ bare: _bare, ...note }) => note), lines: laid.lines, strokes: laid.strokes.map(({ under: _under, ...stroke }) => stroke), warnings }
}

/** A curve through points, as a tool that bends a line between them draws it. */
function curveThrough(path) {
  const out = [path[0]]
  const steps = Math.max(2, Math.min(12, Math.floor(400 / path.length)))
  for (let k = 0; k < path.length - 1; k += 1) {
    const [a, b, c, d] = [path[k - 1] ?? path[k], path[k], path[k + 1], path[k + 2] ?? path[k + 1]]
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps
      const at = (key) => 0.5 * (2 * b[key] + (c[key] - a[key]) * t + (2 * a[key] - 5 * b[key] + 4 * c[key] - d[key]) * t * t + (3 * b[key] - a[key] - 3 * c[key] + d[key]) * t * t * t)
      out.push({ x: at('x'), y: at('y') })
    }
  }
  return out
}
