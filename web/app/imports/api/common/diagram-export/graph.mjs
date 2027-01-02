// The slate as the diagram files are written from: the Mermaid exporter's graph (slateGraph: notes
// with their boxes, shapes, colors and links; lines with their words, arrow ends and dashes; frames
// as the notes that hold others), plus what a drawing tool keeps and Mermaid has no words for: a
// text-only note, a note with no border, a dotted line apart from a dashed one, a note with a picture. Positions start at
// (40, 40), so a file opens with the diagram at its top left. Pure: no Meteor, no DOM.
import { slateGraph } from '../mermaid/export.mjs'
import { isBorderless } from '../note-style.mjs'

export const MARGIN = 40

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/**
 * { notes, lines, loose, parent, warnings, pictures, name }: notes in drawing order, each with `box` moved to the
 * margin, `textOnly`, `noBorder`, `picture` and `depth` (how many frames hold it); lines with `dotted`. loose (a tool whose
 * writer takes them): the lines with an end on the open canvas (`toPoint`); without it they are left out, and that is said.
 */
export function diagramOf(slate, { loose: keepsLoose = false } = {}) {
  const graph = slateGraph(slate)
  const options = new Map()
  for (const node of Array.isArray(slate?.nodes) ? slate.nodes : []) if (node?.options?.id !== undefined) options.set(`${node.options.id}`, node.options)
  const parent = graph.frames.parent
  const depthOf = (id) => {
    let depth = 0
    const seen = new Set()
    for (let at = parent.get(id); at !== undefined && !seen.has(at); at = parent.get(at)) {
      seen.add(at)
      depth += 1
    }
    return depth
  }
  const minX = graph.notes.length ? Math.min(...graph.notes.map((n) => n.box.x)) : 0
  const minY = graph.notes.length ? Math.min(...graph.notes.map((n) => n.box.y)) : 0
  let pictures = 0
  const notes = graph.notes.map((note) => {
    const o = options.get(note.id) || {}
    const picture = Boolean(o.image)
    if (picture) pictures += 1
    return {
      ...note,
      box: { x: Math.round(note.box.x - minX + MARGIN), y: Math.round(note.box.y - minY + MARGIN), width: Math.max(1, Math.round(note.box.width)), height: Math.max(1, Math.round(note.box.height)) },
      textOnly: o.opacity === 0 || o.opacity === '0',
      noBorder: isBorderless(o),
      // what a tool that keeps sizes writes: its words' (the engine's 14 where none is stored) and its border's
      fontSize: Number(o.fontSize) > 0 ? Number(o.fontSize) : 14,
      borderWidth: Number.isFinite(Number(o.borderWidth ?? 1)) ? Number(o.borderWidth ?? 1) : 1,
      picture,
      frame: graph.frames.members.has(note.id),
      depth: depthOf(note.id),
    }
  })
  const known = new Set(notes.map((note) => note.id))
  const dotted = (line) => ({ ...line, dotted: line.dash && !line.dashed && !line.hidden })
  const lines = graph.lines.map(dotted)
  const writes = keepsLoose && graph.loose.every((line) => Number.isFinite(line.toPoint?.x) && Number.isFinite(line.toPoint?.y))
  const loose = !writes ? [] : graph.loose.filter((line) => known.has(line.from))
    .map((line) => ({ ...dotted(line), toPoint: { x: Math.round(line.toPoint.x - minX + MARGIN), y: Math.round(line.toPoint.y - minY + MARGIN) } }))
  // Mermaid's own warning about dashed lines is not true of these files: they keep both styles.
  const warnings = graph.warnings.filter((w) => !/^Mermaid has one broken-line style/.test(w) && !(writes && /with an end on the open canvas/.test(w))).map((w) => w.replace(': Mermaid lines join two steps.', ': a line in this file joins two shapes.'))
  if (pictures) warnings.push(`${plural(pictures, 'note holds a picture: it is', 'notes hold a picture: they are')} written as a box with ${pictures === 1 ? 'its' : 'their'} words, without the picture.`)
  if (graph.pictures) warnings.push(`${plural(graph.pictures, 'drawing or picture without words is', 'drawings or pictures without words are')} left out: save the slate as an SVG or a PNG to keep ${graph.pictures === 1 ? 'it' : 'them'}.`)
  return { notes, lines, loose, parent, warnings, pictures: graph.pictures, name: `${slate?.options?.name ?? ''}`.trim() }
}

/** Notes so that every frame comes before the notes it holds, and otherwise in drawing order. */
export const framesFirst = (notes) => [...notes].sort((a, b) => a.depth - b.depth || a.order - b.order)

/** A stable 31-bit number from a string (FNV-1a), for the ids and seeds a file needs to be the same every time. */
export function stableNumber(text) {
  let hash = 0x811c9dc5
  for (const ch of String(text)) {
    hash ^= ch.codePointAt(0)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash & 0x7fffffff
}
