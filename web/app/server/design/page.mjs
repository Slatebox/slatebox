// One design as ordinary notes: the page, the drawing's parts, the words, all in one group. Drawn in the page's own
// coordinates (0, 0 is its top left corner) and put on the slate by `placed`. Pure.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { artNote, drawingParts } from './drawing.mjs'
import { paint, setWords, wordNote } from './layout.mjs'
import { withTheirColors } from './idea.mjs'
import { photoNote } from './photo-place.mjs'

export const PAGE = 'page'
const holds = (a, b) => a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const join = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y } }
const boxOf = (op) => ({ x: op.x, y: op.y, w: op.width, h: op.height })

/**
 * The canvas keeps a note that wholly holds a smaller one behind it, and brings a pressed note to the front unless it
 * holds one. So the parts' boxes (see-through where nothing is drawn) are made to say what is over what: a part under
 * some words holds one of them whole, and what is behind holds what is in front of it. The drawing itself does not move.
 */
function ordered(parts, wordBoxes, page) {
  const whole = { x: 0, y: 0, w: page.width, h: page.height }
  const inPage = (box) => ({ x: Math.max(0, box.x), y: Math.max(0, box.y), w: Math.min(page.width, box.x + box.w) - Math.max(0, box.x), h: Math.min(page.height, box.y + box.h) - Math.max(0, box.y) })
  const by = Object.fromEntries(parts.map((part) => [part.group, { ...part }]))
  // a front that would hold some words whole goes behind them, where the canvas would put it
  if (by.front && wordBoxes.some((box) => holds(by.front.box, box))) by.front.group = 'small-front'
  for (const part of Object.values(by)) {
    if (part.group === 'front') continue
    const touched = wordBoxes.filter((box) => meets(part.box, box) && holds(whole, box))
    if (!touched.length || touched.some((box) => holds(part.box, box))) continue
    const grown = touched.map((box) => inPage(join(part.box, box))).sort((a, b) => a.w * a.h - b.w * b.h)[0]
    part.box = { x: Math.floor(grown.x), y: Math.floor(grown.y), w: Math.ceil(grown.w), h: Math.ceil(grown.h) }
  }
  for (const [under, over] of [['main', 'small'], ['back', 'main'], ['back', 'small']]) {
    const [a, b] = [by[under], by[over]]
    if (a && b && holds(b.box, a.box)) a.box = { ...b.box }
  }
  return Object.values(by)
}

/** A drawing's colors with only so much of them left in the page's own. */
const faded = (colors, left) => Object.fromEntries(Object.entries(colors).map(([slot, hex]) => [slot, slot === 'page' || !/^#[0-9a-f]{6}$/i.test(hex ?? '') ? hex : `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * left + parseInt(colors.page.slice(i, i + 2), 16) * (1 - left)).toString(16).padStart(2, '0')).join('')}`]))

/**
 * An idea and its drawing as notes. drawing: readDrawing's, or null. change: what repairs asked for: { sizes, moves,
 * wordColors, art: { [group]: {…} }, gone: [word numbers of ours] }. → { notes, set, colors, parts, extra } or null when the
 * words do not fit the page.
 */
export function composeDesign({ idea, words, design, drawing = null, change = {}, id = PAGE }) {
  const kept = words.filter((word) => !(word.by === 'ours' && change.gone?.includes(word.n)))
  const colored = withTheirColors(idea, design)
  const set = setWords(colored, kept, design, change)
  if (!set) return null
  const { items, colors, plain } = paint(set, colored, change)
  const more = { groupId: `${id}-group` }
  const named = (part) => (id === PAGE ? part : `${id}-${part}`)
  const wordNotes = items.map((item) => wordNote(item, named(`w${item.n}`), more, design.page))
  const made = drawing ? drawingParts(drawing, change.art?.faint ? faded(colors, change.art.faint) : colors, design.page, change.art) : { parts: [], extra: 0 }
  const parts = ordered(made.parts, wordNotes.map(boxOf), design.page)
  const page = { kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: '', x: 0, y: 0, width: design.page.width, height: design.page.height, style: { backgroundColor: colors.page, borderWidth: 0, role: 'background', ...more } }
  const art = (group) => parts.filter((part) => part.group === group).map((part) => artNote(part, named(group), more))
  const photo = idea.photo ? [photoNote(idea.photo, colors, design, named('photo'), more)] : []
  const notes = [page, ...photo, ...art('back'), ...art('main'), ...art('small'), ...art('small-front'), ...wordNotes, ...art('front')]
  return { notes, set: { ...set, items }, colors, parts, extra: made.extra, plain }
}

/** The notes as the slate they make, the way a save makes it. */
export const slateOf = (notes) => applyPlanToJSON({ options: {}, nodes: [] }, { message: 'Design', operations: structuredClone(notes) }).slate

/** A design's notes at a place on a slate, under ids of their own: { x, y, id } (designContext's page). */
export function placed(notes, { x, y, id }) {
  const old = notes[0].ids[0]
  const rename = (name) => (name === old ? id : `${id}-${name.startsWith(`${old}-`) ? name.slice(old.length + 1) : name}`)
  return notes.map((note) => ({ ...note, ids: note.ids.map(rename), x: Math.round((note.x + x) * 10) / 10, y: Math.round((note.y + y) * 10) / 10, style: { ...note.style, groupId: `${id}-group` } }))
}
