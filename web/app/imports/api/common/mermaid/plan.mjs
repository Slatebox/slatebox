// An imported diagram as canvas operation plans: real notes (add_nodes) and lines
// (connect_nodes), the same plans an agent or the canvas conversation sends. The engine's
// applier draws them, so an import is an ordinary edit: saved by the save core, sent to everyone
// on the slate, and readable afterwards. Plans keep to the public limits (50 operations each).
import { coloredByKind } from './by-kind.mjs'
import { notePos } from 'slateboxjs/operations'
import { faultsOf, meetsBox, SIDE_HANDLE } from './faults.mjs'
import { grow, labelSize, layoutMindMap, layoutWays, noteSize, spend, SPENT } from './layout.mjs'
import { syncModelPlans } from './sync.mjs'
import { boardOfChart } from './boards.mjs'
import { BOARD_KINDS, DRAWN_KINDS } from './kinds.mjs'
import { STICKY_PAPER, DARK_TEXT, cardEdge, cardStyle, stickyStyle } from '../note-look.mjs'
import { roleShape } from '../architecture/roles.mjs'
import { offeredFont } from '../offered-font.mjs'

export const OPERATIONS_PER_PLAN = 50
/** The lowest place of a note on a slate (the operations' own limit). */
const LOWEST = 1000000

// Mermaid shapes as the slate's own shapes. Where Mermaid has no counterpart the note is a rectangle. (A
// cylinder, [(db)], is the database outline Living architecture draws: slateShapeOf below; the synced file's
// canonical text compares it as a rectangle.)
export const SHAPE_TO_SLATE = {
  square: 'rectangle',
  round: 'roundedrectangle',
  stadium: 'ellipse',
  subroutine: 'rectangle',
  cylinder: 'rectangle',
  circle: 'circle',
  doublecircle: 'circle',
  odd: 'rarrow',
  diamond: 'diamond',
  hexagon: 'hexagon',
  lean_right: 'parallelogram',
  lean_left: 'parallelogram',
  trapezoid: 'trapezium',
  inv_trapezoid: 'trapezium',
  triangle: 'triangle',
}
// The note shape an imported Mermaid shape is drawn as: a cylinder is the database outline (roles.mjs, the one
// export writes back as [(db)]; DOGFOOD-ARCH-6, 2026-12-05: it came in as a rectangle).
const slateShapeOf = (shape) => (shape === 'cylinder' ? roleShape('database') : SHAPE_TO_SLATE[shape])

const MIND_TO_SLATE = {
  default: 'rectangle',
  square: 'rectangle',
  rounded: 'roundedrectangle',
  circle: 'circle',
  hexagon: 'hexagon',
  bang: 'star',
  cloud: 'ellipse',
}

// The colours of an imported note on a slate with no notes yet: the product's default note look, the
// sticky paper with dark words (common/note-look.mjs), not the engine's fallback. On such a slate a
// flowchart's steps are drawn as cards (a deeper 2px edge, a soft shadow) and a mind map's ideas as
// sticky notes (no border, the post-it shadow), in Manrope (dressed below). Owner, 2026-11-30: the
// sticky/card look everywhere; it was a flat blue (#23aad6) note.
export const NOTE_STYLE = Object.freeze({ backgroundColor: STICKY_PAPER, foregroundColor: DARK_TEXT })

// A subgraph is drawn as a frame: a light note behind its notes, its title at the top.
export const FRAME_STYLE = {
  backgroundColor: '#f3f6fa',
  borderColor: '#9aa8ba',
  borderWidth: 1,
  borderStyle: 'dashed',
  foregroundColor: '#2c3a4b',
  textXAlign: 'left', // top left, so a line into the frame passes beside its title
  textYAlign: 'top',
  fontSize: 16,
}

const NOTE_ID = /^[A-Za-z0-9_-]{1,64}$/
const COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/

/** Note ids for diagram names: the name where the slate accepts it and it is free. */
export function noteIds(taken) {
  const used = new Set(taken)
  const given = new Map()
  return (name) => {
    if (given.has(name)) return given.get(name)
    let base = `${name}`.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|(?<!_)_+$/g, '').slice(0, 56)
    if (!base || base.startsWith('__free_')) base = 'note'
    let id = base
    for (let k = 2; used.has(id) || !NOTE_ID.test(id); k += 1) id = `${base}_${k}`
    used.add(id)
    given.set(name, id)
    return id
  }
}

function lineStyle(edge) {
  const style = {}
  if (edge.text) style.label = edge.text.slice(0, 500)
  if (edge.type.startsWith('double_arrow')) {
    style.showParentArrow = true
    style.showChildArrow = true
  } else if (edge.type === 'arrow_open') {
    style.showParentArrow = false
    style.showChildArrow = false
  } else {
    style.showParentArrow = false
    style.showChildArrow = true
  }
  if (edge.stroke === 'dotted') style.lineDash = 'dotted'
  if (edge.stroke === 'dashed') style.lineDash = 'dashed'
  if (edge.stroke === 'thick') style.lineWidth = 6
  if (edge.stroke === 'invisible') style.lineOpacity = 0
  return style
}

// The shadows a note's look carries over (the engine's shape effects a note takes after).
const EFFECTS = ['postItNote', 'dropShadow']

/**
 * The look an imported note starts from: the app's new-note look, or on a slate that already has
 * notes, its last note's look (a new note takes after it, as addNote does in the app): its colours,
 * type, border width and shadow.
 */
export function newNoteStyle(look) {
  const style = { ...NOTE_STYLE }
  for (const key of ['backgroundColor', 'borderColor', 'foregroundColor']) if (COLOR.test(look?.[key] ?? '')) style[key] = look[key]
  // Another fill without its text colour: the canvas picks a text colour that reads on it.
  if (COLOR.test(look?.backgroundColor ?? '') && !COLOR.test(look?.foregroundColor ?? '')) delete style.foregroundColor
  // A font the operations take: the default stack of a note made without a font is Arial; one not offered is left out.
  const font = offeredFont(look?.fontFamily)
  if (font) style.fontFamily = font
  if (Number.isFinite(look?.borderWidth) && look.borderWidth >= 0 && look.borderWidth <= 20) {
    style.borderWidth = look.borderWidth
    style.borderOpacity = look.borderWidth > 0 ? 1 : 0
  }
  if (EFFECTS.includes(look?.effect)) style.effect = look.effect
  return style
}

/** Whether a note look names a colour an import takes after. */
function lastLookHasColour(look) {
  return ['backgroundColor', 'borderColor', 'foregroundColor'].some((key) => COLOR.test(look?.[key] ?? ''))
}

/**
 * The style of a note an import adds on its own (a step synced into a frame, say): the look it takes after
 * (`look`, the slate's last note or the team's preset) when there is one, else the default look's card.
 */
export function importNoteStyle(look) {
  return lastLookHasColour(look) ? newNoteStyle(look) : dressed(NOTE_STYLE, {}, 'card')
}

/**
 * The look a slate's next note takes after: its last own note that is drawn as a note (not an
 * imported frame, not an invisible text note): its colours, type, border width and shadow.
 * Undefined when it has none.
 */
export function lastNoteLook(nodes = []) {
  for (let k = nodes.length - 1; k >= 0; k -= 1) {
    const o = nodes[k]?.options
    if (!o) continue
    const frame = o.backgroundColor === FRAME_STYLE.backgroundColor && o.borderStyle === FRAME_STYLE.borderStyle
    if (frame || o.opacity === 0) continue
    const look = { backgroundColor: o.backgroundColor, borderColor: o.borderColor, foregroundColor: o.foregroundColor ?? o.fontColor }
    if (typeof o.fontFamily === 'string' && o.fontFamily) look.fontFamily = o.fontFamily
    if (Number.isFinite(Number(o.borderWidth)) && o.borderWidth !== null && o.borderWidth !== '') look.borderWidth = Number(o.borderWidth)
    if (EFFECTS.includes(o.filters?.vect)) look.effect = o.filters.vect
    return look
  }
  return undefined
}

function noteStyle(look = {}) {
  const style = {}
  if (COLOR.test(look.fill ?? '')) style.backgroundColor = look.fill
  if (COLOR.test(look.stroke ?? '')) style.borderColor = look.stroke
  if (COLOR.test(look.color ?? '')) style.foregroundColor = look.color
  return style
}

/**
 * A note's style on a slate with no note to take after: the default look (common/note-look.mjs) under what the
 * diagram itself says. `look` is 'sticky' or 'card'. The diagram's own fill, stroke and text colour win; a fill of
 * its own without a stroke gets its edge from that fill, and without a text colour lets the canvas pick one.
 */
function dressed(base, own, look) {
  const fill = own.backgroundColor ?? base.backgroundColor
  const style = { ...(look === 'sticky' ? stickyStyle(fill) : cardStyle(fill)), ...base, ...own }
  if (look === 'card' && !own.borderColor) style.borderColor = cardEdge(fill) ?? style.borderColor
  if (own.borderColor && look === 'sticky') Object.assign(style, { borderWidth: 2, borderOpacity: 1 })
  if (own.backgroundColor && !own.foregroundColor) delete style.foregroundColor
  return style
}

/** A picture in a mind map: 200 on its longer side, its proportions kept (at least 20 on each). */
function photoLeafSize({ width, height }) {
  const w = Math.max(1, Number(width) || 1)
  const h = Math.max(1, Number(height) || 1)
  const scale = 200 / Math.max(w, h)
  return { width: Math.max(20, Math.round(w * scale)), height: Math.max(20, Math.round(h * scale)) }
}

/**
 * A diagram model (parse.mjs) as a drawing: notes, frames and lines with their positions,
 * before any ids are given.
 */
export function drawingOf(model, base = NOTE_STYLE, { dress = base === NOTE_STYLE } = {}) {
  const warnings = [...(model.warnings || [])]
  // On a slate with no note to take after, the default look: a flowchart's steps (and a gantt's tasks) as cards, a
  // mind map's ideas as sticky notes (its circles, clouds and other shapes as cards). Otherwise the colours taken
  // after the slate's last note, as before.
  const wear = (own, look) => (dress ? dressed(base, own, look) : { ...base, ...own })
  const mindLook = (shape) => (shape === 'rectangle' || shape === 'roundedrectangle' ? 'sticky' : 'card')
  // What the source writes first comes first: steps and subgraphs by the line they start on.
  const sourceOrder = (item, k) => (Number.isFinite(item.line) ? item.line * 100000 : 0) + k
  // A flowchart, and the kinds read into its model (kinds.mjs: class, state, ER, C4, architecture; a board drawn as frames).
  if (model.type === 'flowchart' || DRAWN_KINDS.includes(model.type) || model.asFrames) {
    const notes = model.nodes.map((node, k) => {
      // A diagram read from another tool (server/diagram-import) or another kind names the slate's own shape and look.
      const shape = node.slateShape || slateShapeOf(node.shape) || 'rectangle'
      const fits = noteSize(node.text, typeof shape === 'string' ? shape : 'rectangle')
      const size = node.size ?? (node.minSize ? { width: Math.max(fits.width, node.minSize.width), height: Math.max(fits.height, node.minSize.height) } : fits)
      return {
        name: node.id,
        text: node.text,
        shape,
        order: sourceOrder(node, k),
        style: wear({ ...noteStyle(node.style), ...node.slateStyle }, 'card'),
        ...(node.link && { link: node.link }),
        width: size.width,
        height: size.height,
      }
    })
    const frames = model.subgraphs.map((s, k) => ({ name: s.id, title: s.title, members: s.nodes, direction: s.direction, order: sourceOrder(s, k) }))
    const lines = model.edges.map((edge) => ({ from: edge.from, to: edge.to, style: lineStyle(edge) }))
    return { kind: model.type, direction: model.direction, notes, frames, lines, warnings, title: model.title }
  }
  if (model.type === 'mindmap') {
    const notes = []
    const lines = []
    const children = new Map()
    const walk = (item) => {
      children.set(item.id, item.children.map((child) => child.id))
      const shape = MIND_TO_SLATE[item.shape] || 'rectangle'
      // A mind-map app's picture (an imported XMind topic's image, stored as a photo): a photo note.
      if (item.photo) notes.push({ name: item.id, text: '', shape: 'rectangle', style: {}, photo: item.photo, ...photoLeafSize(item.photo) })
      else {
        // (letters: an agent's map has larger ones in its middle and on its branches, by-kind.mjs)
        const style = { ...wear(noteStyle(item.style), mindLook(shape)), ...(item.letters && { fontSize: item.letters }) }
        // An idea with no shape of its own is a sticky note, outline and all (it is written back as the plain idea it
        // was, export.mjs); one drawn as a rounded box stays one.
        const sticky = shape === 'rectangle' && style.effect === 'postItNote'
        notes.push({ name: item.id, text: item.text, shape: sticky ? 'stickynote' : shape, style, ...noteSize(item.text, shape, item.letters) })
      }
      for (const child of item.children) {
        lines.push({ from: item.id, to: child.id, style: { showParentArrow: false, showChildArrow: false } })
        walk(child)
      }
    }
    walk(model.root)
    // A mind-map app's links across branches (XMind relationships, FreeMind arrow links): dashed, with their label.
    for (const relation of model.relations || []) {
      lines.push({ from: relation.from, to: relation.to, style: { showParentArrow: false, showChildArrow: true, lineDash: 'dashed', ...(relation.text && { label: relation.text.slice(0, 500) }) } })
    }
    return { kind: 'mindmap', direction: 'LR', notes, frames: [], lines, warnings, mindMap: true, tree: { root: model.root.id, children } }
  }
  if (model.type === 'gantt') {
    const notes = model.tasks.map((task) => {
      const length = task.duration ? `\n${task.duration}` : ''
      const text = `${task.name}${length}`
      const shape = task.tags.includes('milestone') ? 'diamond' : 'rectangle'
      return { name: task.id, text, shape, style: wear(noteStyle(task.style), 'card'), ...noteSize(text, shape) }
    })
    const frames = model.sections.map((section) => ({
      name: section.id,
      title: section.title,
      members: model.tasks.filter((t) => t.section === section.id).map((t) => t.id),
      direction: 'LR',
    }))
    const lines = model.tasks.flatMap((task) =>
      task.after.map((before) => ({ from: before, to: task.id, style: { showParentArrow: false, showChildArrow: true } }))
    )
    return { kind: 'gantt', direction: 'TB', notes, frames, lines, warnings, title: model.title }
  }
  throw new Error(`Unknown diagram ${model.type}`)
}

/**
 * Plans that draw a diagram model on a slate.
 * options.existingIds: note and connector ids already on the slate.
 * options.origin: where the diagram's top-left corner goes.
 * options.noteStyle: the slate's last note look (lastNoteLook), which new notes take after.
 * options.preset: the team's note look (its default preset's colours and type), for a slate with no
 * note to take after; without either, the default look (common/note-look.mjs).
 * options.sync: { current, base?, touched?, idMap? }: read the diagram back onto the slate
 * current instead (adds, text and shape changes, line changes, deletions of what base held;
 * never a move). See sync.mjs.
 * options.arrange: a caller's own layout (draw-link/arrange.mjs): the drawing → what layoutDiagram returns, with
 * lineStyles (a line's place in the drawing → its style), or null to use this module's.
 * options.budget: { work: 0, most? }, for a caller that wants to know what a clear drawing cost, or allow it less (layoutWays).
 */
export function diagramPlans(model, { existingIds = [], existingConnectorIds = [], origin = { x: 0, y: 0 }, noteStyle: last, preset, sync = null, arrange = null, byKind = false, budget = { work: 0 } } = {}) {
  // Sync: the diagram read back onto the slate it came from, changing only what it changed (sync.mjs).
  if (sync) return syncModelPlans(model, sync)
  if (byKind && !preset && !last) model = coloredByKind(model)
  // A kanban or quadrant chart is a smart component's board, saved as the library adds one; past a board's limits, frames of notes.
  if (BOARD_KINDS.includes(model.type) && !model.asFrames) {
    const made = boardOfChart(model)
    if (made.frames) model = made.frames
    else {
      const { workshop } = made
      return {
        kind: model.type,
        board: { component: made.component, workshop },
        plans: [],
        mindMap: false,
        title: workshop.title,
        notes: 0,
        frames: 0,
        lines: 0,
        lanes: made.component === 'impact-effort' ? 0 : workshop.lanes.length,
        cards: workshop.cards.length,
        created: [],
        bounds: null,
        warnings: made.warnings,
      }
    }
  }
  // A slate with a note to take after keeps its look; one without takes the team's preset (its colours and type);
  // with neither, the default look (drawingOf).
  const look = lastLookHasColour(last) ? last : preset
  const drawing = drawingOf(model, newNoteStyle(look), { dress: !lastLookHasColour(look) })
  const idFor = noteIds(existingIds)
  const frameIds = new Map(drawing.frames.map((frame) => [frame.name, idFor(frame.name)]))
  const noteId = new Map(drawing.notes.map((note) => [note.name, idFor(note.name)]))
  const endId = (name) => noteId.get(name) ?? frameIds.get(name)

  const frameOf = new Map()
  for (const frame of drawing.frames) for (const member of frame.members) frameOf.set(member, frame.name)
  // A mind map is laid out around its root, on two sides (layoutMindMap); every other drawing in layers.
  const own = (!drawing.tree && arrange?.(drawing)) || (drawing.tree && layoutMindMap({
    nodes: drawing.notes.map((note) => ({ id: note.name, width: note.width, height: note.height })),
    children: drawing.tree.children,
    root: drawing.tree.root,
  }))
  const { layout, sides } = own ? { layout: own, sides: sideRoutes(drawing, own, frameOf) } : clearestLayout(drawing, {
    nodes: drawing.notes.map((note) => ({ id: note.name, width: note.width, height: note.height, order: note.order })),
    edges: drawing.lines.map((line) => ({ from: line.from, to: line.to, label: line.style.label || '' })),
    groups: drawing.frames.map((frame) => ({
      id: frame.name, title: frame.title, members: frame.members, direction: frame.direction, order: frame.order,
    })),
    direction: drawing.direction,
    ...(drawing.kind === 'gantt' && { lowest: LOWEST - origin.y }),
  }, frameOf, budget)
  const round = (value) => Math.round(value)
  const operations = []
  // Frames first, outer ones before inner ones, so each is drawn behind what it holds.
  const depths = new Map()
  const depth = (name) => {
    const chain = []
    let at = name
    while (!depths.has(at) && frameOf.has(at) && chain.length <= drawing.frames.length) {
      chain.push(at)
      at = frameOf.get(at)
    }
    let d = depths.get(at) ?? 0
    for (let k = chain.length - 1; k >= 0; k -= 1) depths.set(chain[k], (d += 1))
    return depths.get(name) ?? 0
  }
  const frames = [...drawing.frames].sort((a, b) => depth(a.name) - depth(b.name))
  for (const frame of frames) {
    const box = layout.groups.get(frame.name)
    operations.push({
      kind: 'add_nodes',
      count: 1,
      ids: [frameIds.get(frame.name)],
      shape: 'rectangle',
      text: frame.title ?? '',
      x: round(origin.x + box.x),
      y: round(origin.y + box.y),
      width: round(Math.min(FRAME_MOST, box.width)),
      height: round(Math.min(FRAME_MOST, box.height)),
      style: FRAME_STYLE,
    })
  }
  for (const note of drawing.notes) {
    const at = layout.nodes.get(note.name)
    if (note.photo) {
      operations.push({ kind: 'add_nodes', count: 1, ids: [noteId.get(note.name)], photo: note.photo, x: round(origin.x + at.x), y: round(origin.y + at.y), width: note.width, height: note.height })
      continue
    }
    operations.push({
      kind: 'add_nodes',
      count: 1,
      ids: [noteId.get(note.name)],
      shape: note.shape,
      text: note.text.slice(0, 10000),
      x: round(origin.x + at.x),
      y: round(origin.y + at.y),
      width: note.width,
      height: note.height,
      ...(Object.keys(note.style).length || note.link
        ? { style: { ...note.style, ...(note.link && { link: note.link }) } }
        : {}),
    })
  }
  const pairs = new Set()
  const connectorIds = new Set(existingConnectorIds)
  let dropped = 0
  let loops = 0
  let unknown = 0
  drawing.lines.forEach((line, index) => {
    if (layout.labelAt.has(index)) line.style = { ...line.style, labelPosition: Math.round(layout.labelAt.get(index) * 100) / 100 }
  })
  for (const [index, style] of layout.lineStyles ?? []) if (!sides.has(index)) drawing.lines[index].style = { ...drawing.lines[index].style, ...style }
  const routed = []
  // A mind map's own lines run from the side of an idea that faces its child to the child's facing side,
  // as mind-map apps draw them: the right side to the left one on the right of the root, mirrored on its left.
  const branched = []
  const inTree = (line) => Boolean(drawing.tree?.children.get(line.from)?.includes(line.to))
  const widthOf = new Map(drawing.notes.map((note) => [note.name, note.width]))
  const middleX = (name) => layout.nodes.get(name).x + (widthOf.get(name) ?? 0) / 2
  for (const [index, line] of drawing.lines.entries()) {
    const from = endId(line.from)
    const to = endId(line.to)
    if (!from || !to) {
      unknown += 1
      continue
    }
    // A slate's line joins two notes; one from a note to itself cannot be drawn.
    if (from === to) {
      loops += 1
      continue
    }
    // The slate keeps one line from a note to another; a second from the same note to the same note is one line.
    const pair = `${from}\u0000${to}`
    if (pairs.has(pair)) {
      dropped += 1
      continue
    }
    pairs.add(pair)
    let id = `${from}->${to}`
    for (let k = 2; connectorIds.has(id); k += 1) id = `${from}->${to}~${k}`
    connectorIds.add(id)
    const side = sides.get(index)
    const style = side ? Object.fromEntries(Object.entries(line.style).filter(([key]) => key !== 'labelPosition')) : line.style
    operations.push({ kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, ids: [id], style })
    if (side) routed.push({ id, side })
    else if (drawing.tree && inTree(line) && layout.nodes.has(line.from) && layout.nodes.has(line.to)) {
      const right = middleX(line.to) >= middleX(line.from)
      branched.push({ id, fromEnd: right ? 'right' : 'left', toEnd: right ? 'left' : 'right' })
    }
  }
  for (const { id, fromEnd, toEnd } of branched) operations.push({ kind: 'update_connections', connectionIds: [id], changes: { fromEnd, toEnd } })
  // A line that would be drawn over another one running the other way leaves and enters its notes on one side,
  // curving round beside them (connect_nodes takes no ends, so the ends are set once the line is there).
  for (const { id, side } of routed) {
    operations.push({ kind: 'update_connections', connectionIds: [id], changes: { fromEnd: side.name, toEnd: side.name } })
  }
  const box = { minX: 0, minY: 0, maxX: layout.width, maxY: layout.height }
  for (const { side } of routed) {
    for (const [x, y] of side.points) {
      box.minX = Math.min(box.minX, x - SIDE_ROUTE_MARGIN)
      box.minY = Math.min(box.minY, y - SIDE_ROUTE_MARGIN)
      box.maxX = Math.max(box.maxX, x + SIDE_ROUTE_MARGIN)
      box.maxY = Math.max(box.maxY, y + SIDE_ROUTE_MARGIN)
    }
  }
  const lines = (n) => `${n} line${n === 1 ? '' : 's'}`
  const was = (n) => (n === 1 ? 'was' : 'were')
  if (dropped) drawing.warnings.push(`${lines(dropped)} repeating another ${was(dropped)} drawn once.`)
  if (loops) drawing.warnings.push(`${lines(loops)} from a step to itself ${loops === 1 ? 'is' : 'are'} left out: a line on a slate joins two notes.`)
  if (unknown) drawing.warnings.push(`${lines(unknown)} naming a step that is not drawn ${unknown === 1 ? 'is' : 'are'} left out.`)

  const plans = []
  for (let start = 0; start < operations.length; start += OPERATIONS_PER_PLAN) {
    const part = operations.slice(start, start + OPERATIONS_PER_PLAN)
    plans.push({ message: importMessage(drawing, start === 0), operations: part })
  }
  return {
    kind: drawing.kind,
    plans,
    mindMap: Boolean(drawing.mindMap),
    title: drawing.title ?? model.title ?? null,
    notes: drawing.notes.length,
    frames: drawing.frames.length,
    lines: operations.filter((op) => op.kind === 'connect_nodes').length,
    created: operations.filter((op) => op.kind === 'add_nodes').map((op) => op.ids[0]),
    bounds: { x: round(origin.x + box.minX), y: round(origin.y + box.minY), width: round(box.maxX - box.minX), height: round(box.maxY - box.minY) },
    warnings: drawing.warnings,
  }
}

// The canvas draws a line whose ends are pinned to the middle of a side as a cubic curve leaving and entering
// along that side's outward normal, its handles 0.12 + 0.55 x curviness (0.3, the default) of the span, at
// least 20 (slateboxjs svg.connectable geometry). sideRoutes samples the same curve.
const FRAME_MOST = 5000 // a frame is drawn no wider or higher
/** How far a drawing has to be made smaller to be seen whole on a laptop's screen (1440 by 835 of it is canvas). */
const shownAt = ({ width, height }) => Math.max(width / 1440, height / 835)
const BOXES = 3 // boxes over each other, in what faultsOf counts
const SIDE_ROUTE_MARGIN = 8
const SIDE_ROUTE_LEAST = 5 // when no side is clear by that much
const SIDE_WORK = 4 // a note held against a curve, in checks of a straight line
const CROSS_WORK = 2 // a line held against another line's curve
const ANY_SIDE = ['right', 'left', 'bottom', 'top']
const SIDE_NORMAL = { right: [1, 0], left: [-1, 0], bottom: [0, 1], top: [0, -1] }

/**
 * The layout and the lines' sides a drawing gets: the usual ones when nothing is wrong with them; else the ones with the
 * fewest faults, the smaller drawing of two alike, and never one that has more of any fault than the usual ones. A
 * diagram so large that looking for it would take long gets the usual ones.
 */
function clearestLayout(drawing, diagram, frameOf, budget) {
  const sizes = new Map(drawing.notes.map((note) => [note.name, note]))
  const holds = holdsIn(drawing, frameOf)
  const round = Math.round
  const labels = drawing.lines.filter((line) => line.style.label).length
  const judged = (layout, careful, sides = sideRoutes(drawing, layout, frameOf, careful, budget)) => {
    spend(budget, drawing.lines.length * (drawing.notes.length + drawing.frames.length) + (labels * labels) / 2)
    budget.work += drawing.lines.length * (drawing.notes.length + drawing.frames.length)
    const boxes = [
      ...[...layout.nodes].map(([name, at]) => ({ name, x: round(at.x), y: round(at.y), width: sizes.get(name).width, height: sizes.get(name).height })),
      ...drawing.frames.map((frame) => {
        const box = layout.groups.get(frame.name)
        return { name: frame.name, title: frame.title ?? '', x: round(box.x), y: round(box.y), width: round(Math.min(FRAME_MOST, box.width)), height: round(Math.min(FRAME_MOST, box.height)) }
      }),
    ]
    const known = new Set(boxes.map((box) => box.name))
    const lines = drawing.lines.map((line, index) => {
      const side = sides.get(index)?.name
      return { from: line.from, to: line.to, label: line.style.label, at: side ? 0.5 : round((layout.labelAt.get(index) ?? 0.5) * 100) / 100, side }
    }).filter((line) => known.has(line.from) && known.has(line.to))
    const faults = faultsOf({ boxes, lines, holds })
    return { layout, sides, faults, all: faults.reduce((sum, n) => sum + n, 0), pairs: faults.at(-1), area: layout.width * layout.height }
  }
  let usual = null
  let best = null
  const ways = layoutWays(diagram, budget)
  const first = ways.next().value
  const asUsual = { layout: first, sides: sideRoutes(drawing, first, frameOf) }
  const look = (layout) => {
    // Room is worth a line off a note or a label, or two boxes apart, less so two lines drawn as one: a drawing much larger is not clearer.
    const [times, more] = usual && usual.all > usual.pairs ? [1.5, 600] : [1.25, 250]
    // (whole frames beside one filled in rows: a long row is low, so what counts is how large each shows on a screen)
    const larger = layout.whole && !usual?.layout.whole
      ? usual && shownAt(layout) > shownAt(usual.layout) * times
      : usual && ['width', 'height'].some((side) => layout[side] > Math.max(usual.layout[side] * times, usual.layout[side] + more))
    if (larger) return
    for (const careful of usual ? [true] : [false, true]) {
      if (careful && best === usual && layout === usual.layout && !usual.sides.size && !usual.pairs) continue // no line to route
      const one = careful ? judged(layout, true) : judged(layout, false, asUsual.sides)
      usual ??= one
      const better = !best || one.all < best.all || (one.all === best.all && one.area < best.area)
      // (a frame cut off at its limit, with notes outside it, is worth more of another kind: fewer in all is enough)
      const mends = one.faults[BOXES] < usual.faults[BOXES] && one.all < usual.all
      if (better && (mends || one.faults.every((n, kind) => n <= usual.faults[kind]))) best = one
      if (!best.all) return
    }
  }
  try {
    look(first)
    while (best.all) {
      const { value, done } = ways.next()
      if (done) break
      look(value)
    }
  } catch (error) {
    if (error !== SPENT) throw error
    return asUsual
  }
  return best
}

/** Whether a frame is `name`, or holds it at any depth. */
const holdsIn = (drawing, frameOf) => (outer, name) => {
  if (outer === name || !drawing.frames.length) return outer === name
  for (let at = name, hops = 0; at != null && hops <= drawing.frames.length + 1; at = frameOf.get(at), hops += 1) if (at === outer) return true
  return false
}

/**
 * Lines drawn on top of each other: two lines between the same two ends, running opposite ways, where an end
 * may be a frame holding the other line's end (a note and the frame holding it share a middle line). The
 * one running back against the layout (up, or leftwards) is routed round one side of its notes, a side where
 * the curve meets no other note. Returns line index -> { name, points } (points: the sampled curve).
 * careful: the whole curve is measured, not its points alone, and when the one finds no free side the other goes round.
 */
function sideRoutes(drawing, layout, frameOf, careful = false, budget = { work: 0 }) {
  const routes = new Map()
  const notes = new Map(drawing.notes.map((note) => [note.name, note]))
  const boxOf = (name) => {
    const group = layout.groups.get(name)
    if (group) return group
    const at = layout.nodes.get(name)
    const note = notes.get(name)
    return at && note ? { x: at.x, y: at.y, width: note.width, height: note.height } : null
  }
  const holds = holdsIn(drawing, frameOf)
  const meets = (a, b) => holds(a, b) || holds(b, a)
  const centre = (b) => [b.x + b.width / 2, b.y + b.height / 2]
  const seen = new Set()
  const lines = drawing.lines.map((line, index) => ({ line, index, from: boxOf(line.from), to: boxOf(line.to) }))
    .filter((l) => l.from && l.to && l.line.from !== l.line.to)
    // (a line repeating another is not drawn)
    .filter((l) => {
      const pair = `${l.line.from}\u0000${l.line.to}`
      return !careful || (!seen.has(pair) && Boolean(seen.add(pair)))
    })
  const names = [...drawing.notes.map((note) => note.name), ...drawing.frames.map((frame) => frame.name)]
  const back = (l) => {
    const [fx, fy] = centre(l.from)
    const [tx, ty] = centre(l.to)
    return Math.abs(ty - fy) >= Math.abs(tx - fx) ? ty < fy : tx < fx
  }
  const frameNames = new Set(drawing.frames.map((frame) => frame.name))
  const titles = drawing.frames.map((frame) => {
    const b = boxOf(frame.name)
    return { name: frame.name, box: { x: b.x, y: b.y, width: Math.min(b.width, [...`${frame.title ?? ''}`].length * 9.6 + 28), height: 40 } }
  })
  // Where each line's label sits while the line is straight (border to border, at its place along it).
  const chipAt = (mid, text) => {
    const { width, height } = labelSize(text)
    return { x: mid.x - width / 2, y: mid.y - height / 2, width, height }
  }
  const chips = new Map()
  for (const l of lines) {
    if (!l.line.style?.label) continue
    const [p, q] = straight(l.from, l.to, centre)
    const at = layout.labelAt.get(l.index) ?? 0.5
    chips.set(l.index, chipAt({ x: p[0] + (q[0] - p[0]) * at, y: p[1] + (q[1] - p[1]) * at }, l.line.style.label))
  }
  const context = { names, boxOf, holds, centre, titles, frameNames, chips, chipAt }
  const take = (l, route) => {
    if (route?.chip) context.chips.set(l.index, route.chip)
    else if (route) context.chips.delete(l.index)
    if (route) routes.set(l.index, route)
  }
  // (what is held against each other through the frames holding it costs more the deeper those lie)
  const deep = careful ? 1 + Math.max(0, ...drawing.frames.map((frame) => { let n = 0; for (let at = frame.name; at != null && n <= drawing.frames.length; at = frameOf.get(at)) n += 1; return n })) : 0
  for (const a of lines) {
    if (routes.has(a.index)) continue
    if (careful) spend(budget, lines.length * deep / 4)
    const b = lines.find((o) => o.index !== a.index && !routes.has(o.index) && meets(a.line.from, o.line.to) && meets(a.line.to, o.line.from))
    if (!b) continue
    // The one running back is routed; when both or neither run back, the one written later.
    const routedLine = back(a) !== back(b) ? (back(a) ? a : b) : (a.index > b.index ? a : b)
    if (!careful) {
      take(routedLine, sideRoute(routedLine, context))
      continue
    }
    const other = routedLine === a ? b : a
    // Clear by the margin, or by a little less; when neither side has room for this one the other goes round, and
    // last either of them by any side that is free. The way that crosses the fewest other lines is taken, the earlier of two alike.
    const tries = [[routedLine, null], [other, null], [routedLine, ANY_SIDE], [other, ANY_SIDE]]
      .flatMap(([line, only]) => (only ?? [null]).flatMap((side) => [SIDE_ROUTE_MARGIN, SIDE_ROUTE_LEAST]
        .map((margin) => [line, { only: side && [side], margin, careful }])))
    let chosen = null
    const measured = new Set()
    for (const [line, how] of tries) {
      if (how.only && measured.has(`${line.index} ${how.only[0]}`)) continue
      budget.work += names.length * SIDE_WORK
      spend(budget, names.length * (SIDE_WORK + deep) + chips.size + lines.length * CROSS_WORK)
      const route = sideRoute(line, context, how)
      if (!route || measured.has(`${line.index} ${route.name}`)) continue
      measured.add(`${line.index} ${route.name}`)
      const most = chosen ? chosen.crossed : Infinity
      const reach = reachOf(route.points)
      let crossed = 0
      for (let k = 0; k < lines.length && crossed < most; k += 1) {
        const o = lines[k]
        if (o !== a && o !== b && crosses(route.points, reach, routes.get(o.index)?.points ?? (o.straight ??= straight(o.from, o.to, centre)))) crossed += 1
      }
      if (!chosen || crossed < chosen.crossed) chosen = { line, route, crossed }
      if (!crossed) break
    }
    if (chosen) take(chosen.line, chosen.route)
  }
  // A caller's own layout may ask for more of its lines to go round a side (draw-link/arrange.mjs), the sides it names.
  for (const [index, only] of layout.sides ?? []) {
    const l = lines.find((line) => line.index === index)
    if (l && !routes.has(index)) take(l, sideRoute(l, context, { only }))
  }
  return routes
}

function sideRoute(l, { names, boxOf, holds, centre, titles, frameNames, chips, chipAt }, { only = null, margin = SIDE_ROUTE_MARGIN, careful = false } = {}) {
  const [fx, fy] = centre(l.from)
  const [tx, ty] = centre(l.to)
  const upright = Math.abs(ty - fy) >= Math.abs(tx - fx)
  const port = (b, side) => {
    const [cx, cy] = centre(b)
    if (side === 'right') return [b.x + b.width, cy]
    if (side === 'left') return [b.x, cy]
    if (side === 'bottom') return [cx, b.y + b.height]
    return [cx, b.y]
  }
  // Every other note and frame the curve could cross: not an end, not held by an end, not holding an end.
  const ends = [l.line.from, l.line.to]
  const obstacles = names
    .filter((name) => !ends.some((end) => holds(end, name) || holds(name, end)))
    .map(boxOf)
    .filter(Boolean)
  for (const name of only ?? (upright ? ['right', 'left'] : ['bottom', 'top'])) {
    const p1 = port(l.from, name)
    const p2 = port(l.to, name)
    const [nx, ny] = SIDE_NORMAL[name]
    const handle = Math.max(20, Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * SIDE_HANDLE)
    const c1 = [p1[0] + nx * handle, p1[1] + ny * handle]
    const c2 = [p2[0] + nx * handle, p2[1] + ny * handle]
    const points = []
    for (let k = 0; k <= 24; k += 1) {
      const t = k / 24
      const u = 1 - t
      points.push([0, 1].map((i) => u * u * u * p1[i] + 3 * u * u * t * c1[i] + 3 * u * t * t * c2[i] + t * t * t * p2[i]))
    }
    const m = margin
    // Only what lies near the curve can be in its way.
    const reach = reachOf(points)
    const near = (b) => b.x - m <= reach[2] && b.x + b.width + m >= reach[0] && b.y - m <= reach[3] && b.y + b.height + m >= reach[1]
    const close = obstacles.filter(near)
    const off = (x, y, b, by) => x < b.x - by || x > b.x + b.width + by || y < b.y - by || y > b.y + b.height + by
    // Clear of every other note and frame, and of every frame title but the ends' own.
    const titlesInWay = titles.filter((t) => !ends.includes(t.name) && near(t.box)).map((t) => t.box)
    if (!points.every(([x, y]) => close.every((b) => off(x, y, b, m)) && titlesInWay.every((b) => off(x, y, b, 0)))) continue
    if (careful) {
      // Between the points too; nor back across its own notes, nor over another line's label.
      const path = points.map(([x, y]) => ({ x, y }))
      const labels = [...chips].filter(([index, box]) => index !== l.index && near(box)).map(([, box]) => box)
      const inTheWay = [...close.map((b) => grow(b, m)), ...titlesInWay, ...labels, grow(l.from, -1), grow(l.to, -1)]
      if (inTheWay.some((b) => meetsBox(path, b))) continue
    }
    // The label, halfway along the curve, clear of notes, titles, frames holding neither end, and other labels.
    let chip = null
    if (l.line.style?.label) {
      const [x, y] = halfway(points)
      chip = chipAt({ x, y }, l.line.style.label)
      const meets = (a, b, by = 0) => a.x < b.x + b.width + by && b.x < a.x + a.width + by && a.y < b.y + b.height + by && b.y < a.y + a.height + by
      const boxes = names.filter((n) => !frameNames.has(n) || !ends.some((end) => holds(n, end))).map(boxOf).filter(Boolean)
      if (boxes.some((b) => meets(chip, b, 10)) || titles.some((t) => meets(chip, t.box))) continue
      if ([...chips].some(([index, other]) => index !== l.index && meets(chip, other, 20))) continue
    }
    return { name, points, chip }
  }
  return null
}

const reachOf = (points) => {
  const reach = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of points) {
    if (x < reach[0]) reach[0] = x
    if (y < reach[1]) reach[1] = y
    if (x > reach[2]) reach[2] = x
    if (y > reach[3]) reach[3] = y
  }
  return reach
}

/** Whether a line, as points along it (reach: reachOf them), crosses another. */
function crosses(one, reach, other) {
  for (let k = 1; k < other.length; k += 1) {
    const [cx, cy] = other[k - 1]
    const [dx, dy] = other[k]
    if (Math.max(cx, dx) < reach[0] || Math.min(cx, dx) > reach[2] || Math.max(cy, dy) < reach[1] || Math.min(cy, dy) > reach[3]) continue
    // The side of the other's stretch each point lies on; only where that changes can the two cross.
    let was = Math.sign((dx - cx) * (one[0][1] - cy) - (dy - cy) * (one[0][0] - cx))
    for (let i = 1; i < one.length; i += 1) {
      const [bx, by] = one[i]
      const now = Math.sign((dx - cx) * (by - cy) - (dy - cy) * (bx - cx))
      if (now !== was) {
        const [ax, ay] = one[i - 1]
        if (Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) !== Math.sign((bx - ax) * (dy - ay) - (by - ay) * (dx - ax))) return true
      }
      was = now
    }
  }
  return false
}

const straightExit = (b, from, to) => {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  let t = 1
  if (dx > 0) t = Math.min(t, (b.x + b.width - from[0]) / dx)
  if (dx < 0) t = Math.min(t, (b.x - from[0]) / dx)
  if (dy > 0) t = Math.min(t, (b.y + b.height - from[1]) / dy)
  if (dy < 0) t = Math.min(t, (b.y - from[1]) / dy)
  return [from[0] + dx * t, from[1] + dy * t]
}
/** A line following its notes: border to border on the line between their middles. */
function straight(a, b, centre) {
  const ca = centre(a)
  const cb = centre(b)
  return [straightExit(a, ca, cb), straightExit(b, cb, ca)]
}
/** The point halfway along a sampled curve, by length. */
function halfway(points) {
  const lengths = points.slice(1).map((q, i) => Math.hypot(q[0] - points[i][0], q[1] - points[i][1]))
  let left = lengths.reduce((sum, l) => sum + l, 0) / 2
  for (let i = 0; i < lengths.length; i += 1) {
    if (left <= lengths[i]) {
      const t = lengths[i] ? left / lengths[i] : 0
      return [points[i][0] + (points[i + 1][0] - points[i][0]) * t, points[i][1] + (points[i + 1][1] - points[i][1]) * t]
    }
    left -= lengths[i]
  }
  return points[points.length - 1]
}

export const KIND_NAME = Object.freeze({
  flowchart: 'flowchart', mindmap: 'mind map', gantt: 'Gantt chart', class: 'class diagram', state: 'state diagram', er: 'ER diagram',
  c4: 'C4 diagram', architecture: 'architecture diagram', kanban: 'kanban board', quadrant: 'quadrant chart',
})
function importMessage(drawing, first) {
  const what = `${drawing.notes.length} note${drawing.notes.length === 1 ? '' : 's'}`
  return first ? `Imported a Mermaid ${KIND_NAME[drawing.kind]}: ${what}.` : `Imported a Mermaid ${KIND_NAME[drawing.kind]} (continued).`
}

/** Where an import goes on a slate that already has notes: to the right of them, top-aligned. */
export function importOrigin(nodes = []) {
  const boxes = nodes
    .map((node) => node?.options)
    .filter(Boolean)
    .map((o) => ({ ...notePos(o, 0), w: Number(o.width ?? 120), h: Number(o.height ?? 80) }))
    .filter((b) => [b.x, b.y, b.w, b.h].every(Number.isFinite))
  if (!boxes.length) return { x: 5000, y: 5000 }
  const right = Math.max(...boxes.map((b) => b.x + b.w))
  const top = Math.min(...boxes.map((b) => b.y))
  return { x: Math.round(right + 200), y: Math.round(top) }
}
