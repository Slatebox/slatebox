// A slate as every canvas draws it. One value a canvas can't take in one note keeps the whole slate from opening, so each
// is made one it takes: a color it can't read is written the way it reads it (readable-color.mjs), a fill of null is
// white, a gradient without its stops and an outline that is not text are left off (the note shows its plain color, in its
// plain shape), and what holds nothing of a note or a line is left out. Everything else stays exactly as it is, and a slate
// with nothing to change is the same object as before.
//
// readableNote is what a save stores (server/common/plain-stored.mjs); readableSlate the same for a slate already stored,
// before it is compared or shown; undrawable names what is in the way.
//
// MIT, runs without Meteor, on the server and in the browser (scripts/readable-slate.test.mjs).
import { colorInstead, readableColor, withReadableColors } from './readable-color.mjs'

const NOTE_COLORS = ['backgroundColor', 'foregroundColor', 'fontColor', 'borderColor']
const OUTLINES = ['shape', 'vectorPath']

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const drawsColor = (color) => typeof color !== 'string' || readableColor(color) === color
const drawsGradient = (gradient) => !gradient || (Array.isArray(gradient.stops) && gradient.stops.every((stop) => stop != null))
const drawsOutline = (outline) => !outline || typeof outline === 'string'
const linesOf = (note) => (Array.isArray(note.relationships?.associations) ? note.relationships.associations : [])

/** What a canvas can't draw of a note, by the names of its values; "note" when it is no note. */
function inTheWay(note) {
  if (!isObject(note?.options)) return ['note']
  const { options } = note
  const found = NOTE_COLORS.filter((key) => !drawsColor(options[key]))
  if (options.backgroundColor === null && !options.svgContent) found.unshift('backgroundColor') // (a drawing has no fill of its own)
  if (!drawsGradient(options.fillGradient)) found.push('fillGradient')
  found.push(...OUTLINES.filter((key) => !drawsOutline(options[key])))
  for (const line of linesOf(note)) {
    if (line == null) found.push('line')
    else if (!drawsColor(line.lineColor)) found.push('lineColor')
  }
  return found
}

/**
 * What the canvas can't draw of a slate: [{ id, value }], the note's id (null when it has none) and the value's name. An
 * empty list: it draws all of it.
 */
export const undrawable = (slate) =>
  (Array.isArray(slate?.nodes) ? slate.nodes : []).flatMap((note) => inTheWay(note).map((value) => ({ id: note?.options?.id ?? null, value })))

const readable = (key, color) => readableColor(color ?? '') || colorInstead(key)

/** A note as every canvas draws it: itself when it does already, else a copy; null for what holds nothing of a note. */
export function readableNote(note) {
  const found = inTheWay(note)
  if (!found.length) return note
  if (found[0] === 'note') {
    // (one that holds values elsewhere is somebody's words: it is named, and kept as it is)
    return isObject(note) && Object.keys(note).some((key) => key !== 'options' && key !== 'relationships') ? note : null
  }
  const options = { ...note.options }
  for (const key of found) {
    if (NOTE_COLORS.includes(key)) options[key] = readable(key, options[key])
    else if (key === 'fillGradient' || OUTLINES.includes(key)) delete options[key]
  }
  if (!found.some((key) => key === 'line' || key === 'lineColor')) return { ...note, options }
  const associations = linesOf(note).filter((line) => line != null).map((line) => (drawsColor(line.lineColor) ? line : { ...line, lineColor: readable('lineColor', line.lineColor) }))
  return { ...note, options, relationships: { ...note.relationships, associations } }
}

const colorsRead = (value, name) => withReadableColors(value, (_color, key) => colorInstead(key), name)

/** A slate ({ nodes, options }) as every canvas draws it: itself when it does already, else a copy. */
export function readableSlate(slate) {
  if (!isObject(slate)) return slate
  let nodes = slate.nodes
  if (Array.isArray(nodes)) {
    const read = nodes.map((note) => colorsRead(readableNote(note), 'nodes'))
    if (read.some((note, i) => note !== nodes[i] || note === null)) nodes = read.filter((note) => note !== null)
  }
  const options = colorsRead(slate.options, 'options')
  return nodes === slate.nodes && options === slate.options ? slate : { ...slate, nodes, options }
}
