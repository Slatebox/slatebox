// Any diagram a reader returns, as operation plans: real notes (add_nodes) and lines
// (connect_nodes), the plans every import and agent sends (slateboxjs applyPlanToJSON), so an
// imported diagram is an ordinary slate to edit, share and sign off.
//   - a positioned graph (draw.io, Visio, Excalidraw, tldraw, Miro) keeps where its shapes were
//     drawn: frames first (larger behind), then notes, then lines with their labels, arrows and dashes;
//     a picture is a photo note its size, where it was drawn, once it is stored (pictures.mjs)
//   - an unpositioned graph (Graphviz, PlantUML, Lucid CSV) is drawn as a flowchart is
//     (mermaid/plan.mjs diagramPlans): laid out in its direction, its groups as frames
//   - a mind map (OPML, FreeMind, XMind, PlantUML mind maps, outlines) and a Mermaid model go to
//     diagramPlans as they are
import { noteSize } from '../../imports/api/common/mermaid/layout.mjs'
import { diagramPlans, FRAME_STYLE, NOTE_STYLE, noteIds, OPERATIONS_PER_PLAN } from '../../imports/api/common/mermaid/plan.mjs'
import { checkCounts, refuse, slateShape } from './common.mjs'
import { LEFT_OUT } from './pictures.mjs'

export const IMPORT_ORIGIN = Object.freeze({ x: 5000, y: 5000 })
const clamp = (value, low, high) => Math.min(high, Math.max(low, Math.round(Number.isFinite(value) ? value : low)))
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

function message(label, notes, first, what = 'diagram') {
  const article = /^[aeiou]/i.test(label) ? 'an' : 'a'
  return first ? `Imported ${article} ${label} ${what}: ${plural(notes, 'note')}.` : `Imported ${article} ${label} ${what} (continued).`
}

function chunk(operations, label, notes) {
  const plans = []
  for (let start = 0; start < operations.length; start += OPERATIONS_PER_PLAN)
    plans.push({ message: message(label, notes, start === 0), operations: operations.slice(start, start + OPERATIONS_PER_PLAN) })
  return plans
}

function lineStyle(line) {
  const style = { showChildArrow: line.endArrow !== false, showParentArrow: Boolean(line.startArrow) }
  if (line.label) style.label = String(line.label).slice(0, 500)
  if (line.dashed) style.lineDash = 'dashed'
  else if (line.dotted) style.lineDash = 'dotted'
  // A reader that routes a line (a picture's line around the notes in its way, diagram-import/vision.mjs) keeps it.
  if (line.lineType === 'orthogonal') style.lineType = 'orthogonal'
  return style
}

function noteLook(note) {
  // A reader that names the whole look (a picture's sticky notes, labels and board frames, diagram-import/sticky.mjs)
  // gets it as it is; any other frame the frame look.
  if (note.slateStyle) return { ...note.slateStyle }
  if (note.frame) return { ...FRAME_STYLE }
  if (note.textOnly) return { backgroundColor: '#ffffff', borderWidth: 0, foregroundColor: note.color || '#1f2933', opacity: 0 }
  return {
    // A shape with a border or font color but no fill is white, as its tool drew it; one with neither takes the new-note look.
    backgroundColor: note.fill || (note.stroke || note.color ? '#ffffff' : NOTE_STYLE.backgroundColor),
    ...(note.stroke && !note.noBorder && { borderColor: note.stroke }),
    // A shape its tool draws with no border (draw.io strokeColor=none) has none here either.
    ...(note.noBorder && { borderWidth: 0 }),
    foregroundColor: note.color || '#000000',
  }
}

/** Notes with one key each: a second shape under a key already taken (a repeated id) is left out. */
function uniqueNotes(list, warnings) {
  const seen = new Set()
  const notes = []
  let repeats = 0
  for (const note of list) {
    if (!note || note.key === undefined || note.key === null) continue
    const key = String(note.key)
    if (seen.has(key)) {
      repeats += 1
      continue
    }
    seen.add(key)
    notes.push(note)
  }
  if (repeats) warnings.push(`${plural(repeats, 'shape')} repeating another's id ${repeats === 1 ? 'is' : 'are'} left out.`)
  return notes
}

/**
 * Pictures that were not stored are left out: one settlePictures left out is already named in the
 * warnings (photo null); one never settled (no import action around it) is named here.
 */
function withoutUnstored(notes, warnings) {
  let unstored = 0
  const kept = notes.filter((note) => {
    if (!note.picture || note.photo) return true
    if (note.photo === undefined) unstored += 1
    return false
  })
  if (unstored) warnings.push(LEFT_OUT.noStore(unstored))
  return kept
}

/** A positioned graph's plans, keeping the drawing's own layout from its top left at origin. */
function positionedPlans(graph, { origin, existingIds, existingConnectorIds, label }) {
  const warnings = [...(graph.warnings || [])]
  let notes = withoutUnstored(uniqueNotes(graph.notes, warnings), warnings)
  if (!notes.length) refuse('The diagram holds only pictures, and none of them could be brought in.', 'diagram_empty')
  notes = notes.map((note) => (note.width > 0 && note.height > 0 ? note : { ...note, ...noteSize(note.text, slateShape(note.shape)) }))
  const minX = Math.min(...notes.map((n) => n.x || 0))
  const minY = Math.min(...notes.map((n) => n.y || 0))
  const ordered = [...notes.filter((n) => n.frame).sort((a, b) => b.width * b.height - a.width * a.height), ...notes.filter((n) => !n.frame)]
  const idFor = noteIds(existingIds)
  const ids = new Map()
  ordered.forEach((note, k) => ids.set(String(note.key), idFor(`n${k + 1}`)))
  const operations = []
  for (const note of ordered) {
    const at = { x: clamp(origin.x + (note.x || 0) - minX, -1e6, 1e6), y: clamp(origin.y + (note.y || 0) - minY, -1e6, 1e6) }
    if (note.photo) {
      // A photo note: the stored picture filling a note the size it was drawn (no text, no shape of its own).
      operations.push({ kind: 'add_nodes', count: 1, ids: [ids.get(String(note.key))], photo: note.photo, ...at, width: clamp(note.width, 20, 5000), height: clamp(note.height, 20, 5000) })
      continue
    }
    const style = noteLook(note)
    if (note.link) style.link = note.link
    operations.push({
      kind: 'add_nodes',
      count: 1,
      ids: [ids.get(String(note.key))],
      shape: note.frame ? 'rectangle' : slateShape(note.shape),
      text: String(note.text || '').slice(0, 10000),
      ...at,
      width: clamp(note.width, 20, 5000),
      height: clamp(note.height, 20, 5000),
      style,
    })
  }
  // A slate keeps one line from a note to another (as mermaid/plan.mjs draws them): a second line
  // between the same two shapes is drawn as that one line, its label joined to the first's.
  const drawnLine = new Map()
  const connectorIds = new Set(existingConnectorIds)
  let loose = 0
  let loops = 0
  let repeated = 0
  for (const line of graph.lines) {
    const from = ids.get(String(line.from))
    const to = ids.get(String(line.to))
    if (!from || !to) {
      loose += 1
      continue
    }
    if (from === to) {
      loops += 1
      continue
    }
    const pair = `${from}>${to}`
    const before = drawnLine.get(pair)
    if (before) {
      repeated += 1
      const label = line.label ? String(line.label).slice(0, 500) : ''
      if (label && !String(before.style.label || '').split(' / ').includes(label)) before.style.label = [before.style.label, label].filter(Boolean).join(' / ').slice(0, 500)
      continue
    }
    let id = `${from}->${to}`
    for (let k = 2; connectorIds.has(id); k += 1) id = `${from}->${to}~${k}`
    connectorIds.add(id)
    const operation = { kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, ids: [id], style: lineStyle(line) }
    drawnLine.set(pair, operation)
    operations.push(operation)
  }
  if (loose) warnings.push(`${plural(loose, 'line')} not joining two shapes ${loose === 1 ? 'is' : 'are'} left out.`)
  if (loops) warnings.push(`${plural(loops, 'line')} from a shape to itself ${loops === 1 ? 'is' : 'are'} left out: a line on a slate joins two notes.`)
  if (repeated) warnings.push(`${plural(repeated, 'line')} between two shapes already joined ${repeated === 1 ? 'was' : 'were'} drawn as that one line, labels joined.`)
  const created = ordered.map((note) => ids.get(String(note.key)))
  return {
    kind: 'diagram',
    plans: chunk(operations, label, ordered.length),
    mindMap: false,
    title: graph.title || null,
    notes: ordered.filter((n) => !n.frame && !n.photo).length,
    frames: ordered.filter((n) => n.frame).length,
    photos: ordered.filter((n) => n.photo).length,
    lines: operations.filter((op) => op.kind === 'connect_nodes').length,
    created,
    warnings,
  }
}

/**
 * An unpositioned graph as the flowchart model diagramPlans lays out (its groups as subgraphs,
 * inner first). What a reader hands over is made safe to lay out first, whatever the file said:
 *   - one note per key (a repeat is left out), one frame per key (a repeated frame, such as a
 *     PlantUML package declared twice, is one frame holding both's members)
 *   - frames get ids no note has, so a note named like a frame never stands for it
 *   - every member is a kept note or a kept frame, in one frame only (the first that names it),
 *     and never in a frame inside itself: a membership that would close a loop is dropped
 *   - empty frames are left out, as is any member naming one
 */
export function graphAsFlowchart(graph) {
  const warnings = [...(graph.warnings || [])]
  const notes = uniqueNotes(graph.notes || [], warnings)
  const noteKeys = new Set(notes.map((note) => String(note.key)))
  // Frames merged by key; each given an id that is no note's.
  const frames = new Map()
  const taken = new Set(noteKeys)
  for (const group of graph.groups || []) {
    if (!group || group.key === undefined || group.key === null) continue
    const key = String(group.key)
    if (!frames.has(key)) {
      let id = `frame:${key}`
      for (let k = 2; taken.has(id); k += 1) id = `frame:${key}~${k}`
      taken.add(id)
      frames.set(key, { id, title: group.title || '', members: [], order: frames.size })
    }
    frames.get(key).members.push(...(Array.isArray(group.members) ? group.members : []).map(String))
  }
  // A member is a note when a note has its key, else a frame.
  const idOf = (key) => (noteKeys.has(key) ? key : frames.has(key) ? frames.get(key).id : null)
  const frameById = new Map([...frames.values()].map((frame) => [frame.id, frame]))
  const parentOf = new Map()
  let loops = 0
  const inside = (id, frameId) => {
    // Whether frameId sits in id (walking frameId's frames up): then id in frameId closes a loop.
    for (let at = frameId, steps = 0; at !== undefined && steps <= frames.size + 1; at = parentOf.get(at), steps += 1) if (at === id) return true
    return false
  }
  for (const frame of frames.values()) {
    for (const key of frame.members) {
      const id = idOf(key)
      if (!id || parentOf.has(id)) continue
      if (inside(id, frame.id)) {
        loops += 1
        continue
      }
      parentOf.set(id, frame.id)
    }
  }
  if (loops) warnings.push(`${plural(loops, 'frame')} said to sit inside ${loops === 1 ? 'itself was' : 'themselves were'} drawn beside instead.`)
  // Frames with nothing in them (after all of the above, inner ones first) are left out.
  const membersOf = new Map([...frames.values()].map((frame) => [frame.id, []]))
  for (const [id, frameId] of parentOf) membersOf.get(frameId).push(id)
  const depth = (id) => {
    let d = 0
    for (let at = parentOf.get(id); at !== undefined && d <= frames.size; at = parentOf.get(at)) d += 1
    return d
  }
  const kept = new Set()
  const ordered = [...frames.values()].sort((a, b) => depth(b.id) - depth(a.id))
  for (const frame of ordered) {
    const members = membersOf.get(frame.id).filter((id) => !frameById.has(id) || kept.has(id))
    membersOf.set(frame.id, members)
    if (members.length) kept.add(frame.id)
  }
  const subgraphs = ordered
    .filter((frame) => kept.has(frame.id))
    .map((frame) => ({ id: frame.id, title: frame.title, nodes: membersOf.get(frame.id), direction: null, line: frame.order }))
  const endOf = (key) => {
    const text = String(key)
    const id = idOf(text)
    return id && (!frameById.has(id) || kept.has(id)) ? id : `missing:${text}`
  }
  const edgeType = (line) => (line.endArrow !== false && line.startArrow ? 'double_arrow_point' : line.endArrow !== false || line.startArrow ? 'arrow_point' : 'arrow_open')
  return {
    type: 'flowchart',
    direction: graph.direction || 'TB',
    nodes: notes.map((note, k) => ({
      id: String(note.key),
      text: String(note.text ?? ''),
      shape: 'square',
      slateShape: slateShape(note.shape),
      ...((note.fill || note.stroke || note.color) && { style: { ...(note.fill && { fill: note.fill }), ...(note.stroke && { stroke: note.stroke }), ...(note.color && { color: note.color }) } }),
      // A reader that names the whole look and size (a picture's sticky notes, diagram-import/sticky.mjs) keeps them.
      ...(note.slateStyle && { slateStyle: { ...note.slateStyle } }),
      ...(note.size && { size: { width: note.size.width, height: note.size.height } }),
      ...(note.link && { link: note.link }),
      line: k,
    })),
    // A line with only a start arrow is the same line the other way round.
    edges: (graph.lines || []).map((line) => {
      const back = line.startArrow && line.endArrow === false
      return { from: endOf(back ? line.to : line.from), to: endOf(back ? line.from : line.to), text: line.label || '', type: edgeType(line), stroke: line.dashed ? 'dashed' : line.dotted ? 'dotted' : 'normal', length: 1 }
    }),
    subgraphs,
    warnings,
    title: graph.title || null,
  }
}

/**
 * The plans that draw a read diagram.
 * options: { origin, existingIds, existingConnectorIds, noteStyle (the slate's last note look), preset (the team's note look,
 * for a slate with no note to take after), label (the tool's name) }
 * → { kind, plans, mindMap, title, notes, frames, lines, created, warnings }
 */
export function importPlans(model, options) {
  const { done, model: flow, look, told } = toLayOut(model, options)
  return done ?? told(diagramPlans(flow, look))
}

/** The same, laid out by lay(model, options) → what diagramPlans returns, or a promise of it. */
export async function importPlansBy(lay, model, options) {
  const { done, model: flow, look, told } = toLayOut(model, options)
  return done ?? told(await lay(flow, look))
}

// done: the plans of a graph that has its places already. Else the model and options of diagramPlans, and told: its plans as this import says them.
function toLayOut(model, { origin = IMPORT_ORIGIN, existingIds = [], existingConnectorIds = [], noteStyle, preset, label = 'diagram' } = {}) {
  if (!model || typeof model !== 'object') refuse('The file holds no diagram.', 'diagram_empty')
  // A graph from an older caller may come without its type.
  if (!model.type && Array.isArray(model.notes)) model = { ...model, type: 'graph' }
  if (model.type === 'graph') {
    const notes = (model.notes || []).length
    if (!notes) refuse('The diagram holds no shapes to draw.', 'diagram_empty')
    checkCounts(notes + (model.groups || []).length, (model.lines || []).length)
    if (model.positioned) return { done: positionedPlans(model, { origin, existingIds, existingConnectorIds, label }) }
    model = graphAsFlowchart(model)
  }
  let photos = 0
  if (model.type === 'mindmap') ({ model, photos } = mindMapPictures(model))
  const told = (drawn) => {
    // Mermaid's own plans say what kind of Mermaid diagram they draw; another tool's say its name.
    const notes = drawn.notes - photos
    if (label !== 'Mermaid') for (const [k, plan] of drawn.plans.entries()) plan.message = message(label, notes, k === 0, model.type === 'mindmap' ? 'mind map' : 'diagram')
    return { ...drawn, notes, photos, title: drawn.title ?? model.title ?? null }
  }
  return { model, look: { origin, existingIds, existingConnectorIds, noteStyle, preset }, told }
}

/**
 * A mind map's pictures (an XMind topic's image, a leaf under its topic): stored ones drawn as photo
 * notes (mermaid/plan.mjs), the rest left out, as in a positioned graph. → { model, photos }
 */
function mindMapPictures(model) {
  const warnings = [...(model.warnings || [])]
  let unstored = 0
  let photos = 0
  const prune = (topic, depth = 0) => {
    if (depth > 1000) return topic
    const children = []
    for (const child of topic.children || []) {
      if (child.picture && !child.photo) {
        if (child.photo === undefined) unstored += 1
        continue
      }
      if (child.photo) photos += 1
      children.push(prune(child, depth + 1))
    }
    return { ...topic, children }
  }
  const root = prune(model.root)
  if (unstored) warnings.push(LEFT_OUT.noStore(unstored))
  return { model: { ...model, root, warnings }, photos }
}
