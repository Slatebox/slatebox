// What the canvas paints beside a board's notes, as notes: the board's name and question over it, a timeline's line and years, a
// plan's dates and arrows, a budget's bars, a tree's branches. The engine paints these into the page (slateboxjs
// workshops/boardLayer), so an app that is given notes alone (drawn-document.mjs) showed a timeline without its line.
// Its painter is asked here for the board at rest: nobody holds, answers or edits it, and nothing is released to anybody, so it
// says what everybody's canvas says. Lines and bars become drawings, each piece of text a note without a box.
import { boardChromeShapes, roundedBox } from 'slateboxjs/workshops/model'
import { inkOnGround, isStandardInk, plainInk } from '../../imports/ui/common/boardGround.mjs'

const AT_REST = { origin: { x: 0, y: 0 }, layout: {}, clamp: null, refused: false }
// a board's name and its question; the rules' chips stand in the way of a small screen
const NAMED = new Set(['board-title', 'board-callout', 'board-callout-kicker'])
// ends to pull at, which nobody can here
const HELD = /^(edge|grip)-/

/** As much of a page's element as the engine's painter touches: what it is, its attributes, its words and what is in it. */
class Mark {
  constructor(name) { Object.assign(this, { name, attrs: {}, inside: [], words: '', named: null, style: { setProperty: (key, value) => { if (key === 'fill') this.named = value } } }) }
  get firstChild() { return this.inside[0] ?? null }
  get textContent() { return this.words }
  set textContent(words) { this.words = String(words) }
  setAttribute(key, value) { this.attrs[key] = String(value) }
  getAttribute(key) { return this.attrs[key] ?? null }
  hasAttribute(key) { return key in this.attrs }
  removeAttribute(key) { delete this.attrs[key] }
  toggleAttribute() {}
  addEventListener() {}
  contains() { return false }
  appendChild(mark) { this.inside.push(mark); return mark }
  insertBefore(mark) { return this.appendChild(mark) }
  removeChild(mark) { this.inside.splice(this.inside.indexOf(mark), 1); return mark }
  remove() {}
}

/** What a kit paints on this board, as marks. The painter makes elements of `document`: it is there for this one call, in which nothing waits. */
function paintedBy(kit, workshop) {
  const root = new Mark('svg'), had = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: { activeElement: null, createElementNS: (_ns, name) => new Mark(name) } })
  try { kit.layer({ canvas: { node: root } }).draw(workshop, null, AT_REST) } finally {
    if (had) Object.defineProperty(globalThis, 'document', had); else delete globalThis.document
  }
  // (what is drawn for the view alone, a sheet's cells and margins, is in no picture of it)
  return root.inside.filter((group) => !group.hasAttribute('data-export-never')).flatMap((group) => group.inside)
}

const escaped = (value) => String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const KEPT = ['x', 'y', 'width', 'height', 'rx', 'x1', 'y1', 'x2', 'y2', 'd', 'transform', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'opacity']
const markup = ({ name, attrs }) => `<${name} ${KEPT.filter((key) => key in attrs).map((key) => `${key}="${escaped(attrs[key])}"`).join(' ')}/>`

/** Where a mark is, with room for its line: [left, top, right, bottom]. A path goes to places of the board, or is an arrow's tip, 8 long, moved to its end. */
function placeOf({ name, attrs }) {
  const xs = [], ys = [], at = (key) => Number(attrs[key] ?? 0), tip = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(attrs.transform ?? '')
  let room = Number(attrs['stroke-width'] ?? 0) / 2 + 1
  if (tip) { xs.push(Number(tip[1])); ys.push(Number(tip[2])); room = 10 } else if (name === 'line') { xs.push(at('x1'), at('x2')); ys.push(at('y1'), at('y2')) } else if (name === 'rect') { xs.push(at('x'), at('x') + at('width')); ys.push(at('y'), at('y') + at('height')) } else {
    for (const [, step, rest] of (attrs.d ?? '').matchAll(/([MLHVCQA])([^A-Za-z]*)/g)) {
      // (an arc says its radii, turn and side before it says where it ends)
      rest.trim().split(/[ ,]+/).map(Number).slice(step === 'A' ? 5 : 0).forEach((value, i) => { if (step === 'V' || (step !== 'H' && i % 2)) ys.push(value); else xs.push(value) })
    }
  }
  return [Math.floor(Math.min(...xs) - room), Math.floor(Math.min(...ys) - room), Math.ceil(Math.max(...xs) + room), Math.ceil(Math.max(...ys) + room)]
}
const around = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
const holds = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3]

/**
 * The marks as few drawings, none of which wholly holds a column: the engine puts a note that holds another behind it
 * (core/frameLayer), and one drawing of the whole board lay unseen under its columns.
 */
function drawingsOf(marks, columns) {
  const drawings = []
  for (const mark of marks) {
    const place = placeOf(mark), last = drawings.at(-1), both = last && around(last.place, place)
    if (both && !columns.some((column) => holds(both, column))) { last.place = both; last.marks.push(mark) } else drawings.push({ place, marks: [mark] })
  }
  return drawings
}

const note = (options) => ({ options: { shapeHint: 'rectangle', backgroundColor: 'transparent', borderColor: 'transparent', borderWidth: 0, ...options }, relationships: { associations: [] } })
/** How wide a line can be at most, in the size of its letters: one is a little over half its size, a capital, a digit or a Cyrillic one more, one of the writings of the East all of it. */
const across = (line, bold) => [...line].reduce((sum, letter) => sum + (/[\u1100-\u1dff\u2e80-\uffef]|[^\0-\uffff]/u.test(letter) ? 1.05 : /[\p{Lu}\p{Script=Cyrillic}\d@%&]/u.test(letter) ? 0.8 : bold ? 0.64 : 0.6), 0)

/** One text as a note: `x`, `y` where the painter starts it (its baseline), `anchor` which end of it that is. */
function wordNote({ x, y, words, size, anchor = 'start', bold, color, leading = size * 1.25 }, id, origin, font) {
  // (what the engine keeps free of a note's edge is 5)
  const lines = words.split('\n'), width = Math.ceil(Math.max(...lines.map((line) => across(line, bold))) * size) + 14, down = leading * (lines.length - 1)
  // (a note too low for its words grows downward, and they would stand lower than they are painted: room for a line of its face and the note's edges)
  const height = Math.ceil(Math.max(leading, size * 1.4) + down + 16)
  const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width + 5 : x - 5
  return note({ id, text: words, name: words, xPos: origin.x + left, yPos: origin.y + y - size * 0.35 + down / 2 - height / 2, width, height, vectorPath: roundedBox(width, height, 0),
    foregroundColor: color, fontSize: size, textXAlign: anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left', ...(font && { fontFamily: font }), ...(bold && { fontWeight: 'bold' }) })
}

/**
 * The notes for what is painted beside a board: `under` goes over its columns and under everything else. size: the board's own
 * box; kit: its kit, for a board that has one; columns: where its columns are, [left, top, right, bottom] from its corner;
 * painted: those of them with a fill (words over another one stand on the slate); ground: what the slate's own background is (boardGround.mjs groundOf), for the words that stand on it.
 */
export function boardPaint(workshop, { origin, style, size, kit, columns, painted = columns, ground = null }) {
  const marks = kit ? paintedBy(kit, workshop).filter((mark) => !HELD.test(mark.attrs['data-board-layer'] ?? '')) : []
  const drawn = marks.filter((mark) => mark.name !== 'text' && mark.name !== 'g'), said = []
  for (const { attrs, words, inside, named } of marks.filter((mark) => mark.name === 'text')) {
    said.push({ x: Number(attrs.x), y: Number(attrs.y), words: inside.length ? inside.map((line) => line.words.trim()).join('\n') : words, size: Number(attrs['font-size']), anchor: attrs['text-anchor'], bold: 'font-weight' in attrs, color: named ?? attrs.fill, leading: Number(inside[1]?.attrs.dy) || undefined })
  }
  const chrome = boardChromeShapes(workshop, size, {})
  for (const [i, shape] of chrome.entries()) {
    // (its kicker is light on a dark label, which is painted right before it)
    if (shape.role === 'board-callout-kicker' && chrome[i - 1]?.t === 'path') drawn.push({ name: 'path', attrs: { d: chrome[i - 1].d, fill: plainInk(chrome[i - 1].fill) } })
    if (shape.t === 'text' && NAMED.has(shape.role)) said.push({ x: shape.x, y: shape.y, words: (shape.lines ?? [shape.text]).join('\n'), size: shape.size, anchor: shape.anchor, bold: shape.bold, color: shape.color, leading: shape.lineHeight })
  }
  // The words that stand beside the columns, on the slate itself: a color that can be read there, or a card of white, under everything drawn.
  const cards = []
  for (const one of said) {
    const { x, y, words, bold, anchor, size: high, color, leading = high * 1.25 } = one, lines = words.split('\n')
    const wide = Math.max(...lines.map((line) => across(line, bold))) * high, left = x - (anchor === 'middle' ? wide / 2 : anchor === 'end' ? wide : 0), up = y - high / 3
    const on = painted.some((column) => left + wide / 2 > column[0] && left + wide / 2 < column[2] && up > column[1] && up < column[3])
    const look = !on && isStandardInk(color) ? inkOnGround(plainInk(color), ground) : null
    one.color = look?.ink ?? plainInk(color)
    if (look?.behind && words.trim()) cards.push({ name: 'rect', attrs: { x: left - 4, y: y - high, width: wide + 8, height: high * 1.3 + leading * (lines.length - 1), rx: 4, fill: look.behind } })
  }
  const under = said.filter(({ words }) => words.trim()).map((one, i) => wordNote(one, `layer-text-${i + 1}`, origin, style.fontFamily))
  const art = drawingsOf([...cards, ...drawn], columns).map(({ place: [left, top, right, bottom], marks: its }, i) => {
    const width = right - left, height = bottom - top, box = [left, top, width, height]
    return note({ id: `layer-art-${i + 1}`, text: '', name: workshop.title, xPos: origin.x + left, yPos: origin.y + top, width, height, vectorPath: roundedBox(width, height, 0),
      svgContent: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}">${its.map(markup).join('')}</svg>`, artwork: { fit: 'meet', align: 'xMidYMid', tokens: {}, viewBox: box, v: 1 } })
  })
  return [...art, ...under]
}
