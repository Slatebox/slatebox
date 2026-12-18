// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Where a system's parts go when a diagram is opened from a link (draw-link/slate.mjs): close together, in layers in the
// diagram's direction, with square lines that go around the boxes. The importer's own layout (mermaid/layout.mjs) draws
// every line straight from note to note and moves the notes apart until none is in the way: right for a process, but a
// system with many lines between its parts ends up a few small boxes on a very wide page. This uses what Living
// architecture uses (architecture/layout-c4.mjs, routes.mjs).
//
// arrange(drawing) → what mermaid/plan.mjs takes as its layout, or null when the importer's own should be used: a diagram
// too large to try every order of, a line to a frame, frames more than two deep, or no clean place for a frame.
import { titleSize } from '../mermaid/layout.mjs'
import { C4_LAYOUT, c4Layout } from '../architecture/layout-c4.mjs'
import { titleBandOf } from '../architecture/ortho-route.mjs'
import { ARCH_LABEL_SIZE, LABEL, lineTypeFor, pathOf, placeLabels } from '../architecture/routes.mjs'
import { intersects } from '../architecture/geometry.mjs'

/** A frame's title, in px: larger than an import's, so a group's name reads beside its 20 px boxes. */
export const FRAME_TITLE = 18
const MOST_NOTES = 40
const MOST_LINES = 40
const FRAME_PAD = 24
const FRAME_TOP = 46
// How much room there is, tried in this order until the lines read apart (crowding): rows of a left-to-right drawing this
// much closer (or, below 0, further apart) than the columns of a top-down one, layers this much further apart, and every
// other layer set this far along (a line to a near box and one to a far box behind it leave at the same place otherwise).
const ROOM = [[24, 0, 0], [-24, 0, 0], [-24, 60, 40], [-24, 0, 40], [0, 0, 0], [-24, 60, 0], [-24, 60, -40], [-24, 0, 70]]
// (a few px short in all is apart enough: each try routes every line again, on the page's own thread)
const APART_ENOUGH = 6
// Only for a drawing this small: a larger one takes the first, which keeps a full one quick.
const ROOM_MOST = 24
// Two lines that meet a box on one side read as two from this far apart; a line reads as passing a box, not touching it,
// from this far off.
const PORTS_APART = 16
const CLEAR_OF_BOX = 14

/** Each note's layer: after everything that leads to it, lines that close a loop left out; a start sits beside what it leads to. */
export function layersOf(keys, edges) {
  const next = new Map(keys.map((key) => [key, []]))
  for (const edge of edges) if (edge.from !== edge.to) next.get(edge.from).push(edge.to)
  // depth first, without recursion: a line to a note still open closes a loop
  const state = new Map()
  const forward = new Map(keys.map((key) => [key, []]))
  const finished = []
  for (const root of keys) {
    if (state.has(root)) continue
    const stack = [[root, 0]]
    state.set(root, 'open')
    while (stack.length) {
      const top = stack[stack.length - 1]
      const to = next.get(top[0])[top[1]]
      top[1] += 1
      if (to === undefined) {
        state.set(top[0], 'done')
        finished.push(top[0])
        stack.pop()
      } else if (state.get(to) !== 'open') {
        forward.get(top[0]).push(to)
        if (!state.has(to)) { state.set(to, 'open'); stack.push([to, 0]) }
      }
    }
  }
  const layer = new Map(keys.map((key) => [key, 0]))
  for (const key of finished.reverse()) for (const to of forward.get(key)) layer.set(to, Math.max(layer.get(to), layer.get(key) + 1))
  const led = new Set([...forward.values()].flat())
  for (const key of keys) if (!led.has(key) && forward.get(key).length) layer.set(key, Math.max(0, Math.min(...forward.get(key).map((to) => layer.get(to))) - 1))
  return layer
}

/** Whether two square paths run along each other, for more than a corner's length. */
function sharesStretch(one, other) {
  const runs = (path) => path.slice(1).map((q, i) => [path[i], q])
  return runs(one).some(([a, b]) => runs(other).some(([c, d]) => [0, 1].some((axis) => {
    const flat = 1 - axis
    if (Math.abs(a[flat] - b[flat]) > 1 || Math.abs(c[flat] - d[flat]) > 1 || Math.abs(a[flat] - c[flat]) > 6) return false
    return Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], d[axis])) - Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], d[axis])) > 30
  })))
}

/** How crowded a drawing's lines are: the px missing where two meet a box too close together, or one runs too close by a box. 0: none. */
function crowding(lines, boxes) {
  const ports = new Map()
  let missing = 0
  for (const { from, to, path } of lines) {
    for (const [key, point] of [[from, path[0]], [to, path[path.length - 1]]]) {
      const box = boxes.get(key)
      const upright = [box.y, box.y + box.height].some((y) => Math.abs(point[1] - y) < 2)
      const near = upright ? point[1] < box.y + box.height / 2 : point[0] < box.x + box.width / 2
      const side = `${upright}${near}`
      const at = ports.get(key) ?? ports.set(key, {}).get(key)
      ;(at[side] ??= []).push(point[upright ? 0 : 1])
    }
    for (const [key, box] of boxes) {
      if (key === from || key === to) continue
      const off = Math.min(...path.slice(1).map((q, i) => Math.hypot(...[0, 1].map((axis) => {
        const [low, high] = axis ? [box.y, box.y + box.height] : [box.x, box.x + box.width]
        return Math.max(low - Math.max(path[i][axis], q[axis]), Math.min(path[i][axis], q[axis]) - high, 0)
      }))))
      missing += Math.max(0, CLEAR_OF_BOX - off)
    }
  }
  for (const sides of ports.values()) for (const side of Object.values(sides)) {
    side.sort((a, b) => a - b)
    for (let i = 1; i < side.length; i += 1) missing += Math.max(0, PORTS_APART - (side[i] - side[i - 1]))
  }
  return missing
}

export function arrange(drawing) {
  let best = null
  const placedBy = new Map()
  for (const [tighter, wider, along] of Math.max(drawing.lines.length, drawing.notes.length) > ROOM_MOST ? ROOM.slice(0, 1) : ROOM) {
    const placed = arrangeWith(drawing, tighter, wider, along, placedBy)
    if (placed && (!best || placed.crowded < best.crowded)) best = placed
    if (!placed || best.crowded < APART_ENOUGH) break
  }
  return best?.answer() ?? null
}

function arrangeWith({ notes, lines, frames, direction }, tighter, wider, along, placedBy) {
  const across = direction === 'LR'
  if (!across && !['TB', 'TD'].includes(direction)) return null
  if (notes.length < 2 || notes.length > MOST_NOTES || lines.length > MOST_LINES) return null
  const keys = notes.map((note) => note.name)
  const known = new Set(keys)
  if (lines.some((line) => !known.has(line.from) || !known.has(line.to))) return null
  const frameNames = new Set(frames.map((frame) => frame.name))
  const parent = new Map(frames.flatMap((frame) => frame.members.filter((member) => frameNames.has(member)).map((member) => [member, frame.name])))
  for (const frame of frames) if (!frame.members.length || parent.has(parent.get(parent.get(frame.name)))) return null

  const layer = layersOf(keys, lines)
  const chips = lines.map((line) => (line.style.label ? `${line.style.label}`.length * LABEL.fontSize * LABEL.charWidth + LABEL.padX : 0))
  // Room between two layers for the longest label and both its line's ends.
  const room = across ? Math.max(0, Math.min(230, Math.max(0, ...chips)) + 56 - C4_LAYOUT.gapY) + wider : wider
  // Left to right is top to bottom on its side: the sizes are turned, then the places.
  const size = new Map(notes.map((note) => [note.name, across
    ? { width: Math.max(20, note.height - tighter), height: note.width + room }
    : { width: note.width - tighter + ROOM[0][0], height: note.height + room }]))
  // (the order search is the slow part, and the same for the same sizes)
  const sizes = `${tighter} ${wider}`
  const placed = placedBy.get(sizes) ?? c4Layout({
    nodes: keys.map((key) => ({ key, tier: layer.get(key) })),
    edges: lines.map((line) => ({ from: line.from, to: line.to, ...(!across && { label: line.style.label }) })),
    frames: frames.map((frame) => ({ key: frame.name, members: frame.members.filter((member) => known.has(member)), parent: parent.get(frame.name) ?? null })),
  }, size)
  placedBy.set(sizes, placed)

  const boxes = new Map()
  for (const note of notes) {
    const at = placed.get(note.name)
    const middle = { x: at.x + at.width / 2, y: at.y + at.height / 2 }
    middle.x += layer.get(note.name) % 2 ? along : 0
    const [x, y] = across ? [middle.y, middle.x] : [middle.x, middle.y]
    boxes.set(note.name, { x: x - note.width / 2, y: y - note.height / 2, width: note.width, height: note.height })
  }
  // Frames around their notes, inner ones first.
  const groups = new Map()
  const holds = new Map()
  for (const frame of [...frames].sort((a, b) => Number(parent.has(b.name)) - Number(parent.has(a.name)))) {
    const members = frame.members.map((member) => boxes.get(member) ?? groups.get(member)).filter(Boolean)
    if (!members.length) return null
    const x = Math.min(...members.map((box) => box.x)) - FRAME_PAD
    const y = Math.min(...members.map((box) => box.y)) - FRAME_TOP
    const right = Math.max(...members.map((box) => box.x + box.width)) + FRAME_PAD
    const bottom = Math.max(...members.map((box) => box.y + box.height)) + FRAME_PAD
    groups.set(frame.name, { x, y, width: Math.max(right - x, titleSize(frame.title ?? '').width * 1.3), height: bottom - y })
    holds.set(frame.name, new Set(frame.members.flatMap((member) => [member, ...(holds.get(member) ?? [])])))
  }
  for (const [name, frame] of groups) {
    for (const [key, box] of [...boxes, ...groups]) {
      if (key !== name && !holds.get(name).has(key) && !holds.get(key)?.has(name) && intersects(frame, box)) return null
    }
  }

  const all = [...boxes.values(), ...groups.values()]
  const left = Math.min(...all.map((box) => box.x))
  const top = Math.min(...all.map((box) => box.y))
  for (const box of all) { box.x = Math.round(box.x - left); box.y = Math.round(box.y - top) }

  // The lines, as the engine routes them: around every other box, and a frame's title when they cross the frame.
  const title = (frame) => titleBandOf({ ...groups.get(frame.name), text: frame.title ?? '', fontSize: FRAME_TITLE, textXAlign: 'left', textYAlign: 'top' })
  const bands = new Map(frames.map((frame) => [frame.name, { ...groups.get(frame.name), title: title(frame) }]))
  const drawn = lines.map((line, index) => {
    const others = [...boxes].filter(([key]) => key !== line.from && key !== line.to).map(([, box]) => box)
    const crossed = [...bands.values()]
    const type = lineTypeFor(boxes.get(line.from), boxes.get(line.to), others, crossed)
    return { id: index, from: line.from, to: line.to, label: line.style.label || '', type, obstacles: [...others, ...crossed] }
  })
  // Two lines drawn along the same stretch read as one: the one running back is drawn as a curve round a side.
  const sides = new Map()
  const paths = new Map()
  const path = (line) => paths.get(line.id) ?? paths.set(line.id, pathOf(boxes.get(line.from), boxes.get(line.to), line.type, line.obstacles)).get(line.id)
  const back = (line) => layer.get(line.to) <= layer.get(line.from)
  for (const a of drawn) {
    for (const b of drawn) {
      if (a.id >= b.id || sides.has(a.id) || sides.has(b.id) || back(a) === back(b) || !sharesStretch(path(a), path(b))) continue
      sides.set((back(a) ? a : b).id, across ? ['bottom', 'top'] : ['right', 'left'])
    }
  }
  const titles = [...bands.values()].map((band) => band.title).filter(Boolean)
  const answer = () => {
    const labels = placeLabels(drawn, new Map([...boxes, ...titles.map((band, k) => [`\u0000title${k}`, band])]))
    return {
      nodes: new Map([...boxes].map(([key, { x, y }]) => [key, { x, y }])),
      groups,
      width: Math.max(...all.map((box) => box.x + box.width)),
      height: Math.max(...all.map((box) => box.y + box.height)),
      labelAt: new Map(),
      sides,
      lineStyles: new Map(drawn.map((line) => [line.id, {
        lineType: line.type,
        ...(line.label && { labelFontSize: ARCH_LABEL_SIZE, labelPosition: Math.round(Math.min(0.95, Math.max(0.05, labels.get(line.id)?.at ?? 0.5)) * 100) / 100 }),
      }])),
    }
  }
  // (its labels are placed only if it is the one drawn)
  return { answer, crowded: crowding(drawn.map((line) => ({ ...line, path: path(line) })).filter((line) => !sides.has(line.id)), boxes) }
}
