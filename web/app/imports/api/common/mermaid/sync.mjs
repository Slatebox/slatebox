// Sync: a diagram read back onto the slate it came from, changing only what the diagram changed.
// The desired diagram (a canonical graph, canonical.mjs) is compared with what the slate says now:
//   - a note whose text or shape changed gets update_nodes (text, shape); never x, y, width or height
//   - a note or frame the diagram adds is drawn: inside its frame when the frame is already on the
//     slate (below the frame's notes; the frame grows taller only when the note would not fit),
//     otherwise as a small diagram of its own to the right of the slate's notes
//   - a line the diagram adds is connected, one it changes (label, arrow ends) is updated
//   - a note, frame or line the diagram drops is deleted only when it was in the base (the diagram
//     as last synced): a note added on the slate since then is never touched
//   - touched (noteId -> properties a person changed since the last sync) wins: a touched text is
//     kept and listed in kept; a touched note the diagram drops stays and is listed in kept
//     a note the person deleted (touched 'deleted') that the diagram still names is not drawn again:
//     it is listed in kept, and lines to it are left out
//   - a note somebody has an open comment on (commented: noteId -> why) stays when the diagram drops it: listed in kept, with a warning
//   - a locked note is never changed or deleted, and no line is drawn from it: it is listed in kept and in locked,
//     and a warning says it stayed. One the diagram drops keeps its lines too
// Plans keep to the public limits (50 operations each). A diagram that already matches the slate
// gives no plans at all: import, canonical export and sync import is zero operations.
import { notePos } from 'slateboxjs/operations'
import { canonicalFromModel, canonicalGraph, mermaidShapeOf } from './canonical.mjs'
import { diagramPlans, importNoteStyle, importOrigin, lastNoteLook, OPERATIONS_PER_PLAN } from './plan.mjs'
import { noteSize } from './layout.mjs'

const NOTE_ID = /^[A-Za-z0-9_-]{1,64}$/

function touchedSet(touched, id) {
  if (!touched) return new Set()
  const value = touched instanceof Map ? touched.get(id) : touched[id]
  if (!value) return new Set()
  return value instanceof Set ? value : new Set(Array.isArray(value) ? value : [value])
}

const arrowStyle = (arrow) => ({ showChildArrow: arrow !== 'none', showParentArrow: arrow === 'both' })
function lineStyle(edge) {
  const style = { ...arrowStyle(edge.arrow) }
  if (edge.label) style.label = edge.label.slice(0, 500)
  if (edge.stroke === 'dotted') style.lineDash = 'dotted'
  if (edge.stroke === 'thick') style.lineWidth = 6
  if (edge.stroke === 'invisible') style.lineOpacity = 0
  return style
}

const boxOf = (o) => ({ ...notePos(o, 0), width: Number(o.width ?? 120), height: Number(o.height ?? 80) })

/** The model drawn for new notes and frames with no frame on the slate (parse.mjs's flowchart shape). */
function subModel(nodes, frames, edges, direction) {
  return {
    type: 'flowchart',
    direction: direction === 'TD' ? 'TB' : direction || 'LR',
    nodes: nodes.map((n, k) => ({ id: n.id, text: n.text, shape: SLATE_TO_MERMAID[n.shape] || 'square', line: k, ...(n.link && { link: n.link }) })),
    subgraphs: frames.map((f, k) => ({ id: f.id, title: f.text, nodes: f.members, direction: null, line: k })),
    edges: edges.map((e) => ({ from: e.from, to: e.to, text: e.label, stroke: e.stroke, type: e.arrow === 'both' ? 'double_arrow_point' : e.arrow === 'none' ? 'arrow_open' : 'arrow_point', length: 1 })),
    warnings: [],
  }
}
const SLATE_TO_MERMAID = {
  rectangle: 'square', roundedrectangle: 'round', ellipse: 'stadium', circle: 'circle', diamond: 'diamond', hexagon: 'hexagon',
  parallelogram: 'lean_right', trapezium: 'trapezoid', rarrow: 'odd', larrow: 'odd', triangle: 'triangle',
}

/**
 * Plans that bring a slate in line with a desired canonical graph.
 * options: { current: slate JSON, base?: canonical graph as last synced, touched?: Map|object, direction? }
 * → { kind, plans, created, updated, deleted, connected, disconnected, kept, locked, warnings, ids: { [desiredId]: noteId } }
 */
export function syncPlans(desired, { current, base = null, touched = null, commented = {}, direction = 'LR' } = {}) {
  const now = canonicalGraph(current)
  const warnings = [...(desired.warnings || [])]
  const slateNodes = Array.isArray(current?.nodes) ? current.nodes : []
  const allIds = new Set(slateNodes.map((n) => `${n?.options?.id ?? ''}`).filter(Boolean))
  const nowNodes = new Map(now.nodes.map((n) => [n.id, n]))
  const nowFrames = new Map(now.frames.map((f) => [f.id, f]))
  const nowEdges = new Map(now.edges.map((e) => [e.id, e]))
  const baseIds = new Set(base ? [...base.nodes.map((n) => n.id), ...base.frames.map((f) => f.id)] : [])
  const baseEdges = new Set(base ? base.edges.map((e) => e.id) : [])

  const updates = []
  const deletes = []
  const connects = []
  const disconnects = []
  const edgeUpdates = []
  const out = { created: [], updated: [], deleted: [], connected: [], disconnected: [], kept: [], locked: [] }
  const lockedNotes = new Map(slateNodes.filter((n) => n?.options?.isLocked === true).map((n) => [`${n.options.id ?? ''}`, n.options]))
  // A locked note the diagram would have changed or removed: it stays, and the answer says so.
  const stays = (id) => {
    if (!lockedNotes.has(id)) return false
    if (!out.locked.includes(id)) {
      out.kept.push(id)
      out.locked.push(id)
      warnings.push(lockedWords(id, lockedNotes.get(id).text))
    }
    return true
  }

  // The stored lines a line of the diagram stands for, the one it was read from first. The diagram writes one line for
  // each way between two notes, and a plan that names both ends would take the lines of the other way too.
  const slateLines = slateNodes.flatMap((n) => n?.relationships?.associations ?? [])
  const readFrom = new Set(now.edges.map((e) => e.ends.join('\n')))
  const linesOf = ({ ends: [from, to] }) => {
    const [ahead, back] = [[from, to], [to, from]].map(([a, b]) => slateLines.filter((line) => `${line?.parentId}` === a && `${line?.childId}` === b))
    const found = [...ahead, ...(readFrom.has(`${to}\n${from}`) ? [] : back)]
    return found.length && found.every((line) => typeof line.id === 'string' && line.id) ? [...new Set(found.map((line) => line.id))] : null
  }
  const named = (have, ids) => (ids ? { connectionIds: ids } : { from: { ids: [have.ends[0]] }, to: { ids: [have.ends[1]] } })

  // Ids for what the diagram adds: its own name where a note may carry it and it is free.
  const ids = {}
  const taken = new Set(allIds)
  const idFor = (name) => {
    if (ids[name]) return ids[name]
    if (nowNodes.has(name) || nowFrames.has(name)) return (ids[name] = name)
    let base = NOTE_ID.test(name) && !name.startsWith('__free_') ? name : `${name}`.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|(?<!_)_+$/g, '').slice(0, 56) || 'note'
    let id = base
    for (let k = 2; taken.has(id); k += 1) id = `${base}_${k}`
    taken.add(id)
    return (ids[name] = id)
  }

  // Changed notes and frames.
  const desiredIds = new Set()
  // notes the person deleted on the slate since the last sync: never drawn again, nor lines to them
  const goneByPerson = new Set()
  const newNodes = []
  const newFrames = []
  for (const node of desired.nodes) {
    desiredIds.add(node.id)
    const have = nowNodes.get(node.id)
    if (!have) {
      if (touchedSet(touched, node.id).has('deleted') && !allIds.has(node.id)) {
        out.kept.push(node.id)
        goneByPerson.add(node.id)
        continue
      }
      if (nowFrames.has(node.id) || (allIds.has(node.id) && !nowNodes.has(node.id))) {
        warnings.push(`${node.id} is already on the slate as something else; it is left as it is.`)
        out.kept.push(node.id)
        continue
      }
      newNodes.push(node)
      continue
    }
    const person = touchedSet(touched, node.id)
    const changes = {}
    if (have.text !== node.text) {
      if (person.has('text')) out.kept.push(node.id)
      else changes.text = node.text.slice(0, 10000)
    }
    if (mermaidShapeOf(have.shape) !== mermaidShapeOf(node.shape) && !person.has('shape')) changes.shape = node.shape
    if (Object.keys(changes).length && !stays(node.id)) {
      updates.push({ kind: 'update_nodes', target: { ids: [node.id] }, changes })
      out.updated.push(node.id)
    }
  }
  for (const frame of desired.frames) {
    desiredIds.add(frame.id)
    const have = nowFrames.get(frame.id)
    if (!have) {
      if (touchedSet(touched, frame.id).has('deleted') && !allIds.has(frame.id)) {
        out.kept.push(frame.id)
        goneByPerson.add(frame.id)
        continue
      }
      if (allIds.has(frame.id)) {
        warnings.push(`${frame.id} is already on the slate as a note; it is left as it is.`)
        out.kept.push(frame.id)
        continue
      }
      newFrames.push(frame)
      continue
    }
    if (have.text !== frame.text) {
      if (touchedSet(touched, frame.id).has('text')) out.kept.push(frame.id)
      else if (!stays(frame.id)) {
        updates.push({ kind: 'update_nodes', target: { ids: [frame.id] }, changes: { text: frame.text.slice(0, 10000) } })
        out.updated.push(frame.id)
      }
    }
  }

  // Dropped notes and frames: only what the last sync knew, and never what a person touched.
  const dropped = []
  for (const id of baseIds) {
    if (desiredIds.has(id) || !(nowNodes.has(id) || nowFrames.has(id))) continue
    if (touchedSet(touched, id).size) {
      out.kept.push(id)
      continue
    }
    if (stays(id)) {
      dropped.push(id)
      continue
    }
    if (Object.hasOwn(commented, id)) {
      dropped.push(id) // (its lines stay with it, as a locked note's do)
      out.kept.push(id)
      warnings.push(stayedWords(id, (nowNodes.get(id) ?? nowFrames.get(id)).text, `stays: ${commented[id]}`))
      continue
    }
    deletes.push(id)
    out.deleted.push(id)
  }
  const deleted = new Set([...deletes, ...dropped])

  // Lines.
  // A new frame is drawn round its new notes (and new frames) only. One that would hold none of them,
  // its notes all on the slate already, would be an empty box beside them (owner 2026-12-03): it is
  // not drawn, and the sync says so.
  const drawnFrames = []
  for (let more = true; more; ) {
    more = false
    const holding = new Set([...newNodes.map((n) => n.id), ...drawnFrames.map((f) => f.id)])
    for (const f of newFrames) {
      if (drawnFrames.includes(f) || !f.members.some((m) => holding.has(m))) continue
      drawnFrames.push(f)
      more = true
    }
  }
  for (const f of newFrames) if (!drawnFrames.includes(f)) warnings.push(`The frame ${f.id} was not drawn: its notes are on the slate already, outside it.`)
  const newIds = new Set([...newNodes.map((n) => n.id), ...drawnFrames.map((f) => f.id)])
  const drawnWithNew = []
  for (const edge of desired.edges) {
    const have = nowEdges.get(edge.id) || (edge.arrow === 'none' ? nowEdges.get(`${edge.to}->${edge.from}`) : null)
    if (!have && (goneByPerson.has(edge.from) || goneByPerson.has(edge.to))) continue
    if (!have) {
      if (newIds.has(edge.from) && newIds.has(edge.to)) {
        drawnWithNew.push(edge)
        continue
      }
      const fromOk = newIds.has(edge.from) || ((nowNodes.has(edge.from) || nowFrames.has(edge.from)) && !deleted.has(edge.from))
      const toOk = newIds.has(edge.to) || ((nowNodes.has(edge.to) || nowFrames.has(edge.to)) && !deleted.has(edge.to))
      if (!fromOk || !toOk) {
        warnings.push(`The line ${edge.from} → ${edge.to} names a step that is not drawn; it is left out.`)
        continue
      }
      if (lockedNotes.has(edge.from)) {
        warnings.push(`The line ${edge.from} → ${edge.to} was not drawn: ${edge.from} is locked.`)
        continue
      }
      connects.push(edge)
      continue
    }
    if (touchedSet(touched, have.id).size) continue
    const changes = {}
    if (have.label !== edge.label && edge.stroke !== 'invisible') changes.label = edge.label
    if (have.arrow !== edge.arrow) Object.assign(changes, arrowStyle(edge.arrow))
    if (Object.keys(changes).length) {
      edgeUpdates.push({ kind: 'update_connections', ...named(have, linesOf(have)?.slice(0, 1)), changes })
      out.updated.push(have.id)
    }
  }
  const desiredEdges = new Set(desired.edges.flatMap((e) => (e.arrow === 'none' ? [e.id, `${e.to}->${e.from}`] : [e.id])))
  for (const id of baseEdges) {
    const have = nowEdges.get(id)
    if (!have || desiredEdges.has(id) || deleted.has(have.from) || deleted.has(have.to)) continue
    if (touchedSet(touched, id).size) {
      out.kept.push(id)
      continue
    }
    disconnects.push({ kind: 'disconnect_nodes', ...named(have, linesOf(have)) })
    out.disconnected.push(id)
  }

  // What the diagram adds: notes in the look of the slate's last note (colours, type, border, shadow), or the
  // default look's card on a slate with none.
  const look = importNoteStyle(lastNoteLook(slateNodes))
  const adds = []
  const insideFrames = new Map()
  const loose = []
  for (const node of newNodes) {
    if (node.frame && nowFrames.has(node.frame) && !deleted.has(node.frame)) (insideFrames.get(node.frame) || insideFrames.set(node.frame, []).get(node.frame)).push(node)
    else loose.push(node)
  }
  const optionsOf = new Map(slateNodes.map((n) => [`${n?.options?.id ?? ''}`, n.options]))
  for (const [frameId, nodes] of insideFrames) {
    const frameBox = boxOf(optionsOf.get(frameId))
    const members = nowFrames.get(frameId).members.map((id) => optionsOf.get(id)).filter(Boolean).map(boxOf)
    let y = members.length ? Math.max(...members.map((b) => b.y + b.height)) + 30 : frameBox.y + 50
    let x = frameBox.x + 30
    let rowHeight = 0
    let bottom = frameBox.y + frameBox.height
    for (const node of nodes) {
      const size = noteSize(node.text, node.shape)
      if (x + size.width > frameBox.x + frameBox.width - 20 && x > frameBox.x + 30) {
        x = frameBox.x + 30
        y += rowHeight + 30
        rowHeight = 0
      }
      const id = idFor(node.id)
      adds.push({ kind: 'add_nodes', count: 1, ids: [id], shape: node.shape, text: node.text.slice(0, 10000), x: Math.round(x), y: Math.round(y), width: size.width, height: size.height, style: look })
      out.created.push(id)
      x += size.width + 30
      rowHeight = Math.max(rowHeight, size.height)
      bottom = Math.max(bottom, y + size.height + 30)
    }
    if (bottom > frameBox.y + frameBox.height && !lockedNotes.has(frameId)) {
      updates.push({ kind: 'update_nodes', target: { ids: [frameId] }, changes: { height: Math.min(5000, Math.round(bottom - frameBox.y)) } })
      warnings.push(`The frame ${frameId} grew taller to hold its new notes.`)
    }
  }
  if (loose.length || drawnFrames.length) {
    const nodes = loose.map((n) => ({ ...n, id: idFor(n.id) }))
    const frames = drawnFrames.map((f) => ({ ...f, id: idFor(f.id), members: f.members.filter((m) => newIds.has(m)).map(idFor) }))
    const edges = drawnWithNew.map((e) => ({ ...e, from: idFor(e.from), to: idFor(e.to) }))
    const drawn = diagramPlans(subModel(nodes, frames, edges, direction), {
      existingIds: [...taken].filter((id) => !nodes.some((n) => n.id === id) && !frames.some((f) => f.id === id)),
      existingConnectorIds: [...nowEdges.keys()],
      origin: importOrigin(slateNodes),
      noteStyle: lastNoteLook(slateNodes),
    })
    for (const plan of drawn.plans) adds.push(...plan.operations)
    out.created.push(...drawn.created)
    out.connected.push(...drawn.plans.flatMap((p) => p.operations.filter((op) => op.kind === 'connect_nodes').map((op) => op.ids[0])))
  }
  for (const edge of connects) {
    const from = idFor(edge.from)
    const to = idFor(edge.to)
    adds.push({ kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, ids: [`${from}->${to}`], style: lineStyle(edge) })
    out.connected.push(`${from}->${to}`)
  }

  const operations = [
    ...updates,
    ...disconnects,
    ...(deletes.length ? [{ kind: 'delete_nodes', target: { ids: deletes } }] : []),
    ...adds,
    ...edgeUpdates,
  ]
  const plans = []
  for (let start = 0; start < operations.length; start += OPERATIONS_PER_PLAN)
    plans.push({ message: start === 0 ? syncMessage(out) : 'Synced a Mermaid diagram (continued).', operations: operations.slice(start, start + OPERATIONS_PER_PLAN) })
  return { kind: 'flowchart', sync: true, plans, ...out, kept: [...new Set(out.kept)], warnings, ids }
}

/** What a sync says of a locked note it left alone. */
export const lockedWords = (id, text) => stayedWords(id, text, 'is locked, so it stayed as it is')
function stayedWords(id, text, why) {
  const words = `${text ?? ''}`.replace(/\s+/g, ' ').trim()
  return `${words ? `"${words.length > 60 ? `${words.slice(0, 59)}…` : words}" (${id})` : id} ${why}.`
}

/** The sentence a sync's edit is saved under and answers with. */
export function syncMessage(out) {
  const parts = []
  const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
  if (out.created.length) parts.push(`${n(out.created.length, 'note')} added`)
  if (out.updated.length) parts.push(`${n(out.updated.length, 'change')}`)
  if (out.deleted.length) parts.push(`${n(out.deleted.length, 'note')} removed`)
  if (out.connected.length) parts.push(`${n(out.connected.length, 'line')} added`)
  if (out.disconnected.length) parts.push(`${n(out.disconnected.length, 'line')} removed`)
  if (out.locked.length) parts.push(`${n(out.locked.length, 'locked note')} stayed`)
  return `Synced a Mermaid diagram: ${parts.join(', ') || 'no changes'}.`
}

/** A parsed Mermaid model synced onto a slate (diagramPlans with sync). */
export function syncModelPlans(model, { idMap = {}, current, base = null, touched = null, commented = {} } = {}) {
  const desired = canonicalFromModel(model, { names: idMap })
  return syncPlans(desired, { current, base, touched, commented, direction: model.direction })
}
