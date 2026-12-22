// A slate as every canvas draws it. One value a canvas can't take in one note keeps the whole slate from opening, so each
// is made one it takes: a color it can't read is written the way it reads it (readable-color.mjs), a fill of null is
// white, a gradient without its stops and an outline that is not text are left off (the note shows its plain color, in its
// plain shape), and what holds nothing of a note or a line is left out. Everything else stays exactly as it is, and a
// slate with nothing to change is the same object as before.
//
// readableNote is what a save stores (server/common/plain-stored.mjs); readableSlate the same for a slate already stored,
// before it is compared or shown; undrawable names what keeps one from opening, by the rule of the canvas that reads the
// fewest values (slateboxjs 4.2.1, svg.js 3.2.8).
//
// MIT, runs without Meteor, on the server and in the browser (scripts/readable-slate.test.mjs).
import { colorInstead, stopsCanvas, withReadableColors } from './readable-color.mjs'

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const drawsGradient = (gradient) => !gradient || (Array.isArray(gradient.stops) && gradient.stops.every((stop) => stop != null))
const drawsOutline = (outline) => !outline || typeof outline === 'string'
const linesOf = (note) => (Array.isArray(note.relationships?.associations) ? note.relationships.associations : [])
const withoutValues = (note) => note?.options === null || note?.options === undefined

/** What in a note, but its colors, a canvas can't draw, by the names of its values; "note" when it has no values. */
function inTheWay(note) {
  if (withoutValues(note)) return ['note']
  const { options } = note
  const found = []
  if (options.backgroundColor === null && !options.svgContent) found.push('backgroundColor') // (a drawing has no fill of its own)
  if (!drawsGradient(options.fillGradient)) found.push('fillGradient')
  if (!drawsOutline(options.vectorPath)) found.push('vectorPath')
  if (!options.vectorPath && !drawsOutline(options.shape)) found.push('shape') // (a path is drawn before a shape is asked for)
  if (linesOf(note).some((line) => line == null)) found.push('line')
  return found
}

/** The colors a canvas can't draw of a note. A line, a glow, a shadow or a gradient is drawn without its own. */
function colorsInTheWay({ options }) {
  const words = options.fontColor === undefined ? 'foregroundColor' : 'fontColor' // (the one it reads)
  // a fill is taken apart at its dashes, one kept as { color } is not; a drawing has neither a fill nor words
  const fill = options.backgroundColor
  const first = typeof fill === 'string' ? fill.split('-').find(Boolean) : fill?.color
  return [
    ...(!options.svgContent && stopsCanvas(first) ? ['backgroundColor'] : []),
    ...(!options.svgContent && stopsCanvas(options[words]) ? [words] : []),
    ...(stopsCanvas(options.borderColor) ? ['borderColor'] : []),
  ]
}

/**
 * What keeps a slate from opening: [{ id, value }], the note's id (null when it has none) and the value's name. An empty
 * list: it opens.
 */
export const undrawable = (slate) =>
  (Array.isArray(slate?.nodes) ? slate.nodes : []).flatMap((note) =>
    [...inTheWay(note), ...(withoutValues(note) ? [] : colorsInTheWay(note))].map((value) => ({ id: note?.options?.id ?? null, value })))

const colorsRead = (value, name) => withReadableColors(value, (_color, key) => colorInstead(key), name)

/** A note as every canvas draws it: itself when it does already, else a copy; null for what holds nothing of a note. */
export function readableNote(note) {
  const found = inTheWay(note)
  if (!found.length) return colorsRead(note, 'nodes')
  if (found[0] === 'note') {
    // (its values written beside its lines are somebody's words: they go where every canvas looks for them)
    if (!isObject(note)) return null
    const { options: _none, relationships, ...options } = note
    return Object.keys(options).length ? readableNote({ options, relationships: isObject(relationships) ? relationships : { associations: [] } }) : null
  }
  const options = { ...note.options }
  for (const key of found) {
    if (key === 'backgroundColor') options[key] = colorInstead(key)
    else if (key !== 'line') delete options[key]
  }
  if (found.includes('vectorPath') && !drawsOutline(options.shape)) delete options.shape // (asked for, now its path is gone)
  const relationships = found.includes('line') ? { ...note.relationships, associations: linesOf(note).filter((line) => line != null) } : note.relationships
  return colorsRead({ ...note, options, ...(relationships && { relationships }) }, 'nodes')
}

/** A slate ({ nodes, options }) as every canvas draws it: itself when it does already, else a copy. */
export function readableSlate(slate) {
  if (!isObject(slate)) return slate
  let nodes = slate.nodes
  if (Array.isArray(nodes)) {
    const read = nodes.map(readableNote)
    if (read.some((note, i) => note !== nodes[i] || note === null)) nodes = read.filter((note) => note !== null)
  }
  const options = colorsRead(slate.options, 'options')
  return nodes === slate.nodes && options === slate.options ? slate : { ...slate, nodes, options }
}
