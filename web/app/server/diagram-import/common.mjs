// What every diagram reader shares: its error, its limits, plain text from rich labels, and colors
// as the slate takes them (#rrggbb). Pure. Readers never run what a file holds: text is text, a
// link is kept only when it is https, and nothing is fetched.
//
// The one model every reader returns (graph.mjs draws it):
//   { type: 'graph', title, positioned, direction?, notes, lines, groups?, warnings }
//     notes:  [{ key, text, shape, x?, y?, width?, height?, fill?, stroke?, color?, frame?, textOnly?, link? }]
//             (a positioned graph's note may also carry `look`, more of a note's style as a slate stores it; `group`, what moves
//             with it; `outline`, a closed path instead of a shape's name)
//     lines:  [{ from, to, label?, startArrow?, endArrow?, dashed?, dotted? }] (positioned: `look`, and `toPoint` in place of `to`)
//     strokes: [{ key, points: [[x, y, pressure]], box, color, size, opacity?, group? }] (positioned: drawn with the pen)
//     groups: [{ key, title, members: [note or group keys] }] (unpositioned graphs: frames to lay out)
//   or a mind map, { type: 'mindmap', root: { id, text, children, style? }, relations?, title, warnings }
//   or a Mermaid model (mermaid/parse.mjs: flowchart, mindmap, gantt).
export class DiagramImportError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'DiagramImportError'
    this.code = code
  }
}

export const refuse = (message, code = 'diagram_invalid') => {
  throw new DiagramImportError(code, message)
}

// What comes as text in a message (an agent's data) or through a connection is at most 5 MB; a file from the window goes by a
// road of its own and may be larger (road.mjs, diagram-formats.mjs IMPORT_MAX_BYTES). What one import may draw: a slate's own limits (mermaid/parse.mjs MERMAID_LIMITS).
export const IMPORT_LIMITS = Object.freeze({ bytes: 5 * 1024 * 1024, notes: 1000, lines: 5000, depth: 50, textChars: 10000 })

const amount = (n) => n.toLocaleString('en-US')

/** Refused before anything is drawn when a reader finds more than a slate holds. */
export function checkCounts(notes, lines) {
  if (notes > IMPORT_LIMITS.notes)
    refuse(`The diagram holds ${amount(notes)} shapes; a slate holds up to ${amount(IMPORT_LIMITS.notes)} notes. Split it into smaller diagrams.`, 'diagram_too_large')
  if (lines > IMPORT_LIMITS.lines)
    refuse(`The diagram holds ${amount(lines)} lines; a slate holds up to ${amount(IMPORT_LIMITS.lines)}. Split it into smaller diagrams.`, 'diagram_too_large')
}

/** The same limits for a reader still at work: stopped at the first thing past them. */
export function checkRoom(notes, lines) {
  if (notes > IMPORT_LIMITS.notes) refuse(`The diagram holds more than ${amount(IMPORT_LIMITS.notes)} shapes, the most a slate takes. Split it into smaller diagrams.`, 'diagram_too_large')
  if (lines > IMPORT_LIMITS.lines) refuse(`The diagram holds more than ${amount(IMPORT_LIMITS.lines)} lines, the most a slate takes. Split it into smaller diagrams.`, 'diagram_too_large')
}

// How much JSON is parsed. Its size alone doesn't say what it holds: a drawing of 20 MB is mostly its pictures, one long word
// each. So its marks outside words are weighed first, each at about what it takes once read (scripts/import-file-cost.child.mjs).
export const JSON_LIMITS = Object.freeze({ depth: 1000, bytes: 180 * 1024 * 1024 })
const WEIGHTS = new Map([['[', 64], ['{', 90], [':', 200], [',', 12]].map(([mark, bytes]) => [mark.charCodeAt(0), bytes]))

function weighJson(text) {
  let depth = 0
  let bytes = 0
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i)
    if (c === 34) {
      for (i += 1; i < text.length && text.charCodeAt(i) !== 34; i += 1) if (text.charCodeAt(i) === 92) i += 1
      continue
    }
    if (c === 91 || c === 123) depth += 1
    else if (c === 93 || c === 125) depth -= 1
    else if (c !== 58 && c !== 44) continue
    if (depth > JSON_LIMITS.depth) refuse('The file nests too deeply to be a drawing.', 'diagram_too_large')
    bytes += WEIGHTS.get(c) ?? 0
    if (bytes > JSON_LIMITS.bytes) refuse('The file holds far more than a diagram does. Split it into smaller diagrams.', 'diagram_too_large')
  }
}

/** JSON from a file, refused in plain words when it is not JSON, or holds more than a diagram does. */
export function readJson(text, what) {
  weighJson(text)
  try {
    return JSON.parse(String(text).replace(/^﻿/, ''))
  } catch {
    return refuse(`This is not ${/^[AEIOUX]/.test(what) ? 'an' : 'a'} ${what} file: it is not JSON.`)
  }
}

// CSS named colors the vendors write (draw.io, Graphviz, PlantUML, FreeMind); others are left out.
const NAMED = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00',
  orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', gray: '#808080', grey: '#808080', brown: '#a52a2a',
  cyan: '#00ffff', magenta: '#ff00ff', lime: '#00ff00', navy: '#000080', teal: '#008080', olive: '#808000',
  maroon: '#800000', silver: '#c0c0c0', gold: '#ffd700', violet: '#ee82ee', indigo: '#4b0082', beige: '#f5f5dc',
  lightblue: '#add8e6', lightgreen: '#90ee90', lightgray: '#d3d3d3', lightgrey: '#d3d3d3', lightyellow: '#ffffe0',
  lightpink: '#ffb6c1', lightcyan: '#e0ffff', lightcoral: '#f08080', lightsalmon: '#ffa07a', lightskyblue: '#87cefa',
  darkblue: '#00008b', darkgreen: '#006400', darkred: '#8b0000', darkgray: '#a9a9a9', darkgrey: '#a9a9a9',
  darkorange: '#ff8c00', skyblue: '#87ceeb', steelblue: '#4682b4', tomato: '#ff6347', salmon: '#fa8072',
  khaki: '#f0e68c', lavender: '#e6e6fa', wheat: '#f5deb3', tan: '#d2b48c', coral: '#ff7f50', crimson: '#dc143c',
  aliceblue: '#f0f8ff', honeydew: '#f0fff0', mintcream: '#f5fffa', ivory: '#fffff0', azure: '#f0ffff',
  palegreen: '#98fb98', paleturquoise: '#afeeee', palegoldenrod: '#eee8aa', lemonchiffon: '#fffacd',
  turquoise: '#40e0d0', aquamarine: '#7fffd4', orchid: '#da70d6', plum: '#dda0dd', thistle: '#d8bfd8',
  seagreen: '#2e8b57', forestgreen: '#228b22', royalblue: '#4169e1', dodgerblue: '#1e90ff', slategray: '#708090',
  slategrey: '#708090', gainsboro: '#dcdcdc', whitesmoke: '#f5f5f5', snow: '#fffafa', mistyrose: '#ffe4e1',
  peachpuff: '#ffdab9', moccasin: '#ffe4b5', bisque: '#ffe4c4', cornsilk: '#fff8dc', linen: '#faf0e6',
}

/** A color as #rrggbb, or undefined: #rgb, #rrggbb, #rrggbbaa (alpha dropped), rgb(), CSS names. */
export function color(value) {
  const text = String(value ?? '').trim().toLowerCase()
  if (!text) return undefined
  if (/^#[0-9a-f]{6}$/.test(text)) return text
  if (/^#[0-9a-f]{8}$/.test(text)) return text.slice(0, 7)
  if (/^#[0-9a-f]{3}$/.test(text)) return `#${[...text.slice(1)].map((c) => c + c).join('')}`
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*[\d.]+\s*)?\)$/.exec(text)
  if (rgb) return `#${rgb.slice(1, 4).map((v) => Math.min(255, Number(v)).toString(16).padStart(2, '0')).join('')}`
  const name = text.replace(/[\s_-]/g, '')
  return Object.hasOwn(NAMED, name) ? NAMED[name] : undefined
}

/** A color mixed toward white: amount 0 keeps it, 1 is white (a sticky note's lighter fill). */
export function tint(hex, amount) {
  const c = color(hex)
  if (!c) return undefined
  const mix = (k) => Math.round(Number.parseInt(c.slice(k, k + 2), 16) * (1 - amount) + 255 * amount).toString(16).padStart(2, '0')
  return `#${mix(1)}${mix(3)}${mix(5)}`
}

/** Text that reads on a fill: black on light colors, white on dark ones. */
export function textOn(fill) {
  const c = color(fill)
  if (!c) return undefined
  const [r, g, b] = [1, 3, 5].map((k) => Number.parseInt(c.slice(k, k + 2), 16) / 255)
  return 0.299 * r + 0.587 * g + 0.114 * b < 0.5 ? '#ffffff' : '#000000'
}

const ENTITIES = { nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", amp: '&', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', bull: '•' }

/**
 * HTML labels (draw.io html=1, Miro, Graphviz <…> labels) as plain lines. Never more than 10,000
 * characters. Tags go first, then entities are decoded: an escaped &lt;b&gt; is the text "<b>" its
 * author wrote, kept as text (a note's text is plain text, escaped wherever it is drawn, as typed text is).
 */
export function plainText(value) {
  const text = String(value ?? '')
    .slice(0, HTML_CHARS)
    .replace(/\r\n?/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li|h[1-6]|tr)>/gi, '\n')
  return cleanText(decodeHtml(stripTags(text)))
}

// An HTML label is read up to 200,000 characters (its markup included); its text keeps 10,000.
export const HTML_CHARS = 200000

/**
 * Tags taken out, a <script> or <style> with what it holds, in one pass (indexOf, never a regex
 * that rescans the rest of the text for each "<"). A "<" with no ">" after it is text.
 */
export function stripTags(text) {
  const source = String(text ?? '')
  const lower = source.toLowerCase()
  let out = ''
  let at = 0
  while (at < source.length) {
    const lt = source.indexOf('<', at)
    if (lt < 0) break
    const gt = source.indexOf('>', lt + 1)
    if (gt < 0) break
    out += source.slice(at, lt)
    const tag = /^<(script|style)\b/.exec(lower.slice(lt, lt + 8))
    if (tag) {
      const close = lower.indexOf(`</${tag[1]}`, gt + 1)
      const closeEnd = close < 0 ? -1 : source.indexOf('>', close)
      at = closeEnd < 0 ? source.length : closeEnd + 1
    } else at = gt + 1
  }
  return out + source.slice(at)
}

export function decodeHtml(text) {
  return text
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, body) => {
      if (body[0] === '#') {
        const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10)
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
      }
      return ENTITIES[body.toLowerCase()] ?? whole
    })
}

/** A link a note may carry: https only. */
export const safeLink = (value) => (typeof value === 'string' && /^https:\/\/[^\s"<>]{1,2000}$/.test(value.trim()) ? value.trim() : undefined)

const SLATE_SHAPES = new Set(['rectangle', 'roundedrectangle', 'ellipse', 'circle', 'diamond', 'hexagon', 'parallelogram', 'trapezium', 'triangle', 'star', 'rarrow', 'stickynote'])
/** A slate shape name, or rectangle. */
export const slateShape = (shape) => (SLATE_SHAPES.has(shape) ? shape : 'rectangle')

/** Notes laid out side by side, one per page: each page's notes moved right of the last page. */
export function sideBySide(pages, gap = 300) {
  const notes = []
  const lines = []
  const strokes = []
  let offsetX = 0
  for (const page of pages) {
    // Pen strokes and a line's free end move with their page.
    const drawn = page.strokes ?? []
    const boxes = [...page.notes, ...drawn.map((stroke) => stroke.box)]
    if (!boxes.length) continue
    const minX = Math.min(...boxes.map((n) => n.x))
    const minY = Math.min(...boxes.map((n) => n.y))
    const maxX = Math.max(...boxes.map((n) => n.x + n.width))
    const move = offsetX - minX
    if (pages.length > 1 && page.name !== undefined)
      notes.push({ key: `page:${page.index}`, text: page.name || `Page ${page.index + 1}`, shape: 'rectangle', x: offsetX, y: minY - 70, width: 260, height: 50, textOnly: true })
    for (const note of page.notes) notes.push({ ...note, x: note.x - minX + offsetX })
    lines.push(...page.lines.map((line) => (line.toPoint ? { ...line, toPoint: { x: line.toPoint.x + move, y: line.toPoint.y } } : line)))
    strokes.push(...drawn.map((stroke) => ({ ...stroke, box: { ...stroke.box, x: stroke.box.x + move }, points: stroke.points.map(([x, y, pressure]) => [x + move, y, pressure]) })))
    offsetX += maxX - minX + gap
  }
  return { notes, lines, strokes }
}

/**
 * Text that is already plain (Graphviz and PlantUML labels, CSV cells, JSON strings, XML text and
 * attribute values): kept as written, "<" and "&" included; only control characters go, blank runs
 * shrink and it is capped at 10,000 characters.
 */
export function cleanText(value) {
  return String(value ?? '')
    .slice(0, HTML_CHARS)
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, IMPORT_LIMITS.textChars)
}

/** Joins text onto text, never past a note's 10,000 characters (so many small pieces stay linear). */
export function appendText(before, more, separator = '\n') {
  const head = before || ''
  if (!more) return head
  if (head.length >= IMPORT_LIMITS.textChars) return head
  return (head ? head + separator + more : more).slice(0, IMPORT_LIMITS.textChars)
}

/**
 * What an XML file holds after its BOM, blanks, <?xml ...?> declaration and comments, found with
 * indexOf (a regex over a run of comments can take exponential time). At most 64 KB is looked at.
 */
export function xmlBody(text) {
  let rest = String(text ?? '').slice(0, 65536).replace(/^\ufeff/, '')
  for (;;) {
    rest = rest.trimStart()
    if (rest.startsWith('<?xml')) {
      const end = rest.indexOf('?>')
      if (end < 0) return ''
      rest = rest.slice(end + 2)
    } else if (rest.startsWith('<!--')) {
      const end = rest.indexOf('-->', 4)
      if (end < 0) return ''
      rest = rest.slice(end + 3)
    } else return rest
  }
}
