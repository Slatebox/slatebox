// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A diagram file as the import reads it (one model for every reader: Visio, draw.io, Mermaid,
// outlines ...) as a recipe's desired graph. Keys come from the file's own shape ids, so the same
// file always lands on the same notes and a change to one shape changes one note. A drawing that
// says where its shapes are (Visio, draw.io) keeps those places (layout 'positioned'); its frames
// hold the shapes drawn inside them. Pure.
import { GRAPH_LIMITS, graphFromMermaidModel } from '../_shared/graph.mjs'
import { https, plain } from '../_shared/text.mjs'

const finite = (n) => Number.isFinite(n)
const inside = (note, frame) => {
  const cx = note.x + (note.width || 0) / 2
  const cy = note.y + (note.height || 0) / 2
  return cx >= frame.x && cy >= frame.y && cx <= frame.x + (frame.width || 0) && cy <= frame.y + (frame.height || 0)
}

/** model → { nodes, edges, frames, layout }, every key under scope. */
export function graphFromImport(model, { scope = '' } = {}) {
  const k = (id) => plain(scope ? `${scope}/${id}` : String(id), GRAPH_LIMITS.keyChars)
  if (!model || typeof model !== 'object') return { nodes: [], edges: [], frames: [], layout: 'layered' }
  if (model.type === 'flowchart' || model.type === 'mindmap' || model.type === 'gantt') return graphFromMermaidModel(model, { scope })
  if (model.type !== 'graph') return { nodes: [], edges: [], frames: [], layout: 'layered' }
  const notes = (Array.isArray(model.notes) ? model.notes : []).filter((n) => n && n.key !== undefined && n.key !== null && !n.photo)
  const frameNotes = notes.filter((n) => n.frame)
  const shapes = notes.filter((n) => !n.frame).slice(0, GRAPH_LIMITS.nodes)
  const positioned = Boolean(model.positioned) && shapes.length > 0 && shapes.every((n) => finite(n.x) && finite(n.y))
  const nodes = []
  const keys = new Set()
  for (const n of shapes) {
    const key = k(n.key)
    if (!key || keys.has(key)) continue
    keys.add(key)
    const link = https(n.link)
    nodes.push({
      key,
      text: plain(n.text ?? '', GRAPH_LIMITS.textChars),
      shape: typeof n.shape === 'string' ? n.shape : 'rectangle',
      ...(typeof n.fill === 'string' && /^#[0-9a-f]{6}$/i.test(n.fill) && { colors: { background: n.fill } }),
      ...(link && { link }),
      ...(positioned && { at: { x: Math.round(n.x), y: Math.round(n.y) } }),
      ...(positioned && finite(n.width) && finite(n.height) && n.width > 0 && n.height > 0 && { size: { width: Math.round(n.width), height: Math.round(n.height) } }),
    })
  }
  const edges = []
  const pairs = new Set()
  for (const line of Array.isArray(model.lines) ? model.lines : []) {
    const from = k(line?.from)
    const to = k(line?.to)
    if (!keys.has(from) || !keys.has(to) || from === to || pairs.has(`${from}->${to}`)) continue
    pairs.add(`${from}->${to}`)
    edges.push({ from, to, ...(line.label && { label: plain(line.label, 80) }) })
    if (edges.length >= GRAPH_LIMITS.edges) break
  }
  const frames = []
  // A drawing's frames (containers, swimlanes): the shapes drawn inside each.
  for (const f of frameNotes) {
    if (!positioned || !finite(f.x) || !finite(f.y)) continue
    const members = shapes.filter((n) => inside(n, f)).map((n) => k(n.key)).filter((key) => keys.has(key))
    if (members.length) frames.push({ key: k('frame:' + f.key), text: plain(f.text || '', 120), members })
  }
  // An unpositioned graph's groups (Graphviz clusters, PlantUML packages): their member shapes.
  for (const g of Array.isArray(model.groups) ? model.groups : []) {
    const members = (Array.isArray(g?.members) ? g.members : []).map((m) => k(m)).filter((key) => keys.has(key))
    if (members.length) frames.push({ key: k('group:' + g.key), text: plain(g.title || '', 120), members })
  }
  return { nodes, edges, frames: frames.slice(0, GRAPH_LIMITS.frames), layout: positioned ? 'positioned' : 'layered' }
}
