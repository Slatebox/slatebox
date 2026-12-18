// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Where everything on a repository's map goes. One size of box on one grid, so nothing looks heavier than it is: what
// uses the rest at the top, what the rest uses below, stores and outside services along the bottom, each folder that was
// opened a frame around its own. Columns are chosen for the window it is fitted to (wide, or tall for a phone) so the
// words come out as large as they can. Places within a frame are then swapped while that makes lines shorter and
// crossings fewer. The same map always gives the same places. Pure: the picture and the editable slate both read it.
import { roleIcon } from '../architecture/roles.mjs'
import { straightOf } from '../architecture/routes.mjs'
import { routeAll } from './route.mjs'
import { engineRoomOf, meet, roomOf } from './shapes.mjs'

export const GRID = Object.freeze({ width: 216, gapX: 54, gapY: 54, pad: 24, title: 36, between: 54, strip: 17, stripPad: 14 })
// the window each shape is fitted to, in CSS pixels (a 1280 px page beside its margins; a phone's width)
export const WINDOWS = Object.freeze({ wide: { width: 1200, height: 660 }, tall: { width: 560, height: 1100 } })
const FONTS = [22, 20, 18, 16]
const CHAR = 0.58

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

const bitsOf = (name) => String(name).replace(/\.(?=[A-Za-z]{1,4}$)/, '\ue000').replace(/([a-z]{3,})(service|server|client|manager|controller)$/, '$1\u200b$2').match(/[^\s\-_/.\u200b]*[A-Z]?[^\s\-_/.A-Z\u200b]*[\s\-_/.\u200b]*/g)?.map((b) => b.replace(/\u200b/g, '').replace(/\ue000/g, '.')).filter(Boolean) || [String(name)]

/** A name on as few lines as fit, broken where its author put a mark or a capital: "dynamic-resource-/allocation". */
export function wrapName(name, chars, most = 3) {
  const bits = bitsOf(name)
  const lines = ['']
  for (const bit of bits) {
    const last = lines[lines.length - 1]
    if (last && (last + bit).trimEnd().length > chars) lines.push(bit)
    else lines[lines.length - 1] = last + bit
  }
  const out = lines.flatMap((l) => (l.trim().length > chars ? l.trim().match(new RegExp(`.{1,${Math.max(4, chars)}}`, 'g')) : [l.trim()])).filter(Boolean)
  return out.length > most ? [...out.slice(0, most - 1), `${out[most - 1].slice(0, Math.max(1, chars - 1))}…`] : out
}

const LEAD = 1.22
const ICON = { most: 38, least: 24, gap: 7 }
/** A box's words at the largest size that fits the map's one width, and the least height they and an icon need. */
function measure(box) {
  const room = roomOf(box.role, { x: 0, y: 0, width: GRID.width, height: 100 })
  let best = null
  for (const font of FONTS) {
    const chars = Math.floor(room.width / (font * CHAR))
    const lines = wrapName(box.name, chars)
    // a name cut inside a word is a last resort: smaller first
    const cut = bitsOf(box.name).some((bit) => bit.trim().length > chars)
    best = { font, lines }
    if (!cut && lines.length <= 2) break
  }
  const tall = best.lines.length * best.font * LEAD + ICON.gap + ICON.least + 4
  return { ...best, height: Math.ceil((tall * 100) / room.height) }
}
/** The icon and the words of a box, as one group in the middle of its shape's room. */
function dress(box, words, note) {
  const room = roomOf(box.role, note)
  const tall = words.lines.length * words.font * LEAD
  const icon = roleIcon(box.role)
  const side = icon ? Math.min(ICON.most, room.height - tall - ICON.gap) : 0
  if (side < 16) return { icon: null, mid: room.y + room.height / 2, center: room.x + room.width / 2 }
  const w = icon.aspect >= 1 ? side : side * icon.aspect
  const h = icon.aspect >= 1 ? side / icon.aspect : side
  const top = room.y + (room.height - tall - ICON.gap - h) / 2
  const center = room.x + room.width / 2
  return { icon: { x: Math.round(center - w / 2), y: Math.round(top), width: Math.round(w), height: Math.round(h) }, mid: top + h + ICON.gap + tall / 2, center }
}

// ─── Order: who uses whom ────────────────────────────────────────────────────────────────────────
/** 0 (uses the rest) to 1 (is used by the rest) for each box, from the lines it has; a box with none is in between. */
function ranks(map) {
  const out = new Map(map.boxes.map((b) => [b.id, 0]))
  const inn = new Map(out)
  for (const l of map.lines) {
    const w = 1 + Math.log2(1 + l.weight)
    out.set(l.from, out.get(l.from) + w)
    inn.set(l.to, inn.get(l.to) + w)
  }
  return new Map(map.boxes.map((b) => [b.id, out.get(b.id) + inn.get(b.id) ? inn.get(b.id) / (out.get(b.id) + inn.get(b.id)) : 0.5]))
}

/** Rows as even as they can be: 7 boxes in 3 columns are 3, 2 and 2. */
function rowsOf(list, columns) {
  const rows = Math.ceil(list.length / columns)
  const out = []
  let at = 0
  for (let r = 0; r < rows; r++) {
    const n = Math.ceil((list.length - at) / (rows - r))
    out.push(list.slice(at, at + n))
    at += n
  }
  return out
}

function tree(map, rank) {
  const block = (frame) => {
    const own = map.boxes.filter((b) => (b.frame ?? null) === (frame?.id ?? null))
    const inside = map.frames.filter((f) => (f.parent ?? null) === (frame?.id ?? null)).map(block)
    const outside = own.filter((b) => b.kind === 'store' || b.kind === 'service' || b.kind === 'package')
    const parts = own.filter((b) => b.kind === 'part').sort((a, b) => rank.get(a.id) - rank.get(b.id) || cmp(a.id, b.id))
    const more = own.filter((b) => b.kind === 'more')
    // beside opened folders, the parts that use them go above and the ones they use go below
    const up = inside.length ? parts.filter((b) => rank.get(b.id) <= 0.5) : parts
    const down = inside.length ? parts.filter((b) => rank.get(b.id) > 0.5) : []
    return { frame, up, inside, down, more, outside }
  }
  return block(null)
}

function stripLines(text, width) {
  const chars = Math.floor((width - 2 * GRID.stripPad - 34) / (GRID.strip * 0.52))
  const lines = ['']
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1]
    if (last && last.length + 1 + word.length > chars) lines.push(word)
    else lines[lines.length - 1] = last ? `${last} ${word}` : word
  }
  return lines
}

/** The size of a block with these columns; places it at (x, y) when put is given. spread: extra height to take up. */
function place(block, columns, cell, beside, put = null, x = 0, y = 0, most = null) {
  const pad = block.frame ? GRID.pad : 0
  const rowWidth = (n) => n * GRID.width + Math.max(0, n - 1) * GRID.gapX
  const k = columns(block)
  const kids = block.inside.map((b) => ({ block: b, ...place(b, columns, cell, beside) }))
  const kidsWidth = kids.length ? (beside ? kids.reduce((n, s) => n + s.width, 0) + GRID.between * (kids.length - 1) : Math.max(...kids.map((s) => s.width))) : 0
  const kidsHeight = kids.length ? (beside ? Math.max(...kids.map((s) => s.height)) : kids.reduce((n, s) => n + s.height, 0) + GRID.between * (kids.length - 1)) : 0
  // loose rows beside frames are as wide as the frames are
  const across = kids.length ? Math.max(k, Math.floor((kidsWidth + GRID.gapX) / (GRID.width + GRID.gapX))) : k
  const bands = [rowsOf(block.up, across), null, rowsOf(block.down, across), rowsOf(block.outside, Math.max(across, Math.min(block.outside.length, k)))]
  const widest = Math.max(kidsWidth, ...bands.flatMap((b) => (b || []).map((r) => rowWidth(r.length))), block.frame ? rowWidth(1) : 0)
  const inner = Math.max(widest, most ? most.width - 2 * pad : 0)
  const strips = block.more.map((b) => ({ box: b, lines: stripLines(b.name, inner) }))
  const items = []
  bands.forEach((b, i) => {
    if (i === 1) {
      if (kids.length) items.push({ kids, height: kidsHeight, gap: GRID.between })
    } else for (const r of b) items.push({ row: r, height: cell, gap: GRID.gapY })
    // what else is here is said last, under everything
    if (i === 3) for (const s of strips) items.push({ strip: s, height: s.lines.length * GRID.strip * 1.35 + 2 * GRID.stripPad, gap: 30 })
  })
  const gapAt = (i) => Math.max(items[i - 1].gap, items[i].gap, 0) - (items[i].strip ? Math.max(items[i - 1].gap, 30) - 34 : 0)
  let height = items.reduce((n, it, i) => n + it.height + (i ? gapAt(i) : 0), 0)
  const top = block.frame ? GRID.title + 14 : 0
  const size = { width: Math.round(inner + 2 * pad), height: Math.round(height + top + pad) }
  if (!put) return size
  const spare = most ? Math.max(0, most.height - size.height) : 0
  const stretch = items.length > 1 ? spare / (items.length - 1) : 0
  if (block.frame) put.frames.push({ id: block.frame.id, name: block.frame.name, dir: block.frame.dir, x, y, width: size.width, height: size.height + spare })
  let cy = y + top + (items.length === 1 ? spare / 2 : 0)
  const mid = x + size.width / 2
  items.forEach((it, i) => {
    if (i) cy += gapAt(i) + stretch
    if (it.row) {
      let cx = mid - rowWidth(it.row.length) / 2
      for (const b of it.row) {
        put.slots.push({ id: b.id, x: Math.round(cx), y: Math.round(cy), home: `${block.frame?.id ?? ''}|${b.kind === 'part' ? 'part' : 'out'}` })
        cx += GRID.width + GRID.gapX
      }
    } else if (it.strip) {
      put.strips.push({ id: it.strip.box.id, x: Math.round(mid - inner / 2), y: Math.round(cy), width: Math.round(inner), height: Math.round(it.height), lines: it.strip.lines })
    } else if (beside) {
      const extra = (inner - kidsWidth) / kids.length
      let cx = mid - inner / 2
      for (const s of it.kids) {
        place(s.block, columns, cell, beside, put, cx, cy, { width: s.width + extra, height: kidsHeight })
        cx += s.width + extra + GRID.between
      }
    } else {
      let ky = cy
      for (const s of it.kids) {
        place(s.block, columns, cell, beside, put, mid - inner / 2, ky, { width: inner, height: s.height })
        ky += s.height + GRID.between
      }
    }
    cy += it.height
  })
  return size
}

// ─── Swapping places ─────────────────────────────────────────────────────────────────────────────
const crosses = (a, b) => {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  return side(b[0], b[1], a[0]) * side(b[0], b[1], a[1]) < 0 && side(a[0], a[1], b[0]) * side(a[0], a[1], b[1]) < 0
}
/** What an arrangement costs to read: long lines, lines that run up, cross, or pass over a box that is not theirs. */
function cost(at, lines, cell) {
  let n = 0
  const segs = []
  for (const l of lines) {
    const a = at.get(l.from)
    const b = at.get(l.to)
    if (!a || !b) continue
    const dx = (a[0] - b[0]) / GRID.width
    const dy = (a[1] - b[1]) / cell
    n += Math.abs(dx) * 1.1 + Math.abs(dy) * 0.9 + (dy > 0.1 ? 2.5 : 0) + (Math.abs(dy) < 0.1 && Math.abs(dx) > 1.5 ? 3 : 0)
    segs.push([a, b, l])
  }
  for (let i = 0; i < segs.length; i++) {
    const [a, b, l] = segs[i]
    for (let j = i + 1; j < segs.length; j++) {
      const [, , m] = segs[j]
      if (l.from !== m.from && l.to !== m.to && l.from !== m.to && l.to !== m.from && crosses(segs[i], segs[j])) n += 2
    }
    for (const [id, p] of at) {
      if (id === l.from || id === l.to) continue
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len)
      if (t <= 0 || t >= 1) continue
      const off = Math.hypot(a[0] + t * (b[0] - a[0]) - p[0], a[1] + t * (b[1] - a[1]) - p[1])
      if (off < cell * 0.42) n += 2.2
    }
  }
  return n
}
function settle(slots, lines, cell) {
  const at = new Map(slots.map((s) => [s.id, [s.x + GRID.width / 2, s.y + cell / 2]]))
  const homes = new Map()
  for (const s of slots) (homes.get(s.home) || homes.set(s.home, []).get(s.home)).push(s.id)
  let now = cost(at, lines, cell)
  for (let round = 0; round < 12; round++) {
    let better = false
    for (const ids of homes.values()) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = at.get(ids[i])
      const b = at.get(ids[j])
      at.set(ids[i], b).set(ids[j], a)
      const then = cost(at, lines, cell)
      if (then < now - 1e-9) {
        now = then
        better = true
      } else at.set(ids[i], a).set(ids[j], b)
    }
    if (!better) break
  }
  return at
}

// ─── The whole map ───────────────────────────────────────────────────────────────────────────────
/**
 * layoutOf(map, 'wide' | 'tall') → { width, height, cell, boxes: [{ id, x, y, width, height, font, lines, icon, words, offset }],
 * strips: [{ id, x, y, width, height, lines }], frames: [{ id, name, x, y, width, height }], lines: [{ ...line, points }] }
 * words: the middle of a box's words; offset: from where the engine would center them on a note (its textOffset).
 */
export function layoutOf(map, shape = 'wide') {
  const win = WINDOWS[shape] || WINDOWS.wide
  const rank = ranks(map)
  const words = new Map(map.boxes.filter((b) => b.kind !== 'more').map((b) => [b.id, measure(b)]))
  const cell = Math.min(132, Math.max(108, ...[...words.values()].map((w) => w.height)))
  const root = tree(map, rank)
  const blocks = []
  const walk = (b) => {
    blocks.push(b)
    b.inside.forEach(walk)
  }
  walk(root)
  // the columns that show the words largest in this window
  let best = null
  const most = shape === 'tall' ? 2 : 7
  const counts = blocks.map((b) => Math.max(1, Math.min(most, Math.max(b.up.length + (b.inside.length ? 0 : b.down.length), b.down.length, b.outside.length, 1))))
  const pick = blocks.map(() => 1)
  const tryAll = (i) => {
    if (i < blocks.length) {
      for (let c = shape === 'tall' ? counts[i] : Math.min(2, counts[i]); c <= counts[i]; c++) {
        pick[i] = c
        tryAll(i + 1)
      }
      return
    }
    for (const beside of shape === 'tall' ? [false] : [true, false]) {
      const size = place(root, (b) => pick[blocks.indexOf(b)], cell, beside)
      const scale = Math.min(win.width / size.width, win.height / size.height, shape === 'tall' ? Infinity : 1.15)
      if (!best || scale > best.scale + 1e-6) best = { scale, pick: [...pick], beside }
    }
  }
  // (a map has at most three opened folders, so this is at most some hundred sizes)
  tryAll(0)
  const put = { slots: [], strips: [], frames: [] }
  const size = place(root, (b) => best.pick[blocks.indexOf(b)], cell, best.beside, put)
  const at = settle(put.slots, map.lines, cell)
  const boxes = map.boxes.filter((b) => at.has(b.id)).map((b) => {
    const [cx, cy] = at.get(b.id)
    const w = words.get(b.id)
    const note = { x: Math.round(cx - GRID.width / 2), y: Math.round(cy - cell / 2), width: GRID.width, height: cell }
    const { icon, mid, center } = dress(b, w, note)
    const engine = engineRoomOf(b.role, note)
    return { id: b.id, ...note, font: w.font, lines: w.lines, icon, words: { x: center, y: mid }, offset: { x: Math.round(center - engine.x - engine.width / 2), y: Math.round(mid - engine.y - engine.height / 2) } }
  })
  const byId = new Map(boxes.map((b) => [b.id, b]))
  const role = new Map(map.boxes.map((b) => [b.id, b.role]))
  const drawn = map.lines.filter((l) => byId.has(l.from) && byId.has(l.to))
  const titles = put.frames.map((f) => ({ x: f.x + 12, y: f.y + 6, width: Math.min(f.width - 24, String(f.name).length * 10.5 + 20), height: 34 }))
  const paths = routeAll(drawn, byId, { strips: put.strips, titles, frames: put.frames })
  const lines = drawn.map((l, i) => {
    const points = paths[i] || straightOf(byId.get(l.from), byId.get(l.to))
    const z = points.length - 1
    const ends = [meet(role.get(l.from), byId.get(l.from), points[0], points[1]), meet(role.get(l.to), byId.get(l.to), points[z], points[z - 1])]
    return { ...l, points: [ends[0], ...points.slice(1, z), ends[1]] }
  })
  // lines that go round the outside need their own room
  const reach = lines.flatMap((l) => l.points)
  const edge = { left: Math.min(0, ...reach.map((p) => p[0])), top: Math.min(0, ...reach.map((p) => p[1])), right: Math.max(size.width, ...reach.map((p) => p[0])), bottom: Math.max(size.height, ...reach.map((p) => p[1])) }
  return { shape, x: edge.left, y: edge.top, width: edge.right - edge.left, height: edge.bottom - edge.top, cell, boxes, strips: put.strips, frames: put.frames, lines }
}
