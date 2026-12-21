// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Where everything on a repository's map goes. One size of box on one grid, so nothing looks heavier than it is: what
// uses the rest at the top, what the rest uses below, stores and outside services along the bottom or down the right
// side, each folder that was opened a frame around its own. A box has its icon and name, and under them what it is in
// its author's words when those come out large enough to read in the window the map is fitted to; else they are left
// to the card beside the map. Columns and sides are chosen so the words come out large and little stays empty. Places
// within a frame are then swapped while that makes lines shorter and crossings fewer, the main way's most of all.
// The same map always gives the same places. Pure: the picture and the editable slate both read it.
import { roleIcon } from '../architecture/roles.mjs'
import { straightOf } from '../architecture/routes.mjs'
import { ROLE_WORDS } from './part-role.mjs'
import { routeAll } from './route.mjs'
import { meet, roomOf } from './shapes.mjs'

// the window each shape is fitted to, in CSS pixels (a 1280 px page beside its margins; a phone's width), and its grid
export const SHAPES = Object.freeze({
  wide: { width: 1200, height: 580, box: 250, gapX: 46, gapY: 44, pad: 20, title: 36, between: 46, most: 7, names: [19, 17.5, 16, 14.5], about: 14, icon: 26, largest: 1.2 },
  tall: { width: 470, height: 1100, box: 204, gapX: 30, gapY: 40, pad: 14, title: 34, between: 36, most: 2, names: [18, 16.5, 15, 14], about: 0, icon: 24, largest: 9 },
  card: { width: 1152, height: 452, box: 350, gapX: 51, gapY: 46, pad: 0, title: 0, between: 0, most: 3, names: [32, 29, 26, 23], about: 21.5, icon: 42, largest: 1 },
})
// words smaller than this on a screen are not worth their room on a box
export const LEGIBLE = 10.4
// the canvas's own line height, so the same words take the same room there
const LEAD = 1.3
const LEAD_ABOUT = 1.3

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/** How wide words come out, near enough to break lines by (the map's fonts: Inter, then Roboto and Helvetica, all alike). */
const EM = (c) => (/[ilj|.,:;'!]/.test(c) ? 0.27 : /[ftrI()[\]\-/ ]/.test(c) ? 0.35 : /[mwMW@%—…]/.test(c) ? 0.88 : /[A-Z&]/.test(c) ? 0.69 : /[0-9_]/.test(c) ? 0.6 : c > '\u2e7f' ? 1 : 0.57)
export const widthOf = (text, size, strong = false) => [...String(text)].reduce((n, c) => n + EM(c), 0) * size * (strong ? 1.05 : 1)

/** Words on at most `most` lines, the last one cut with "…" when there is more. */
export function wrapWords(text, size, width, most) {
  const lines = ['']
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1]
    if (last && widthOf(`${last} ${word}`, size) > width) {
      if (lines.length === most) return [...lines.slice(0, -1), cutTo(`${last} ${word}`, size, width, true)]
      lines.push(word)
    } else lines[lines.length - 1] = last ? `${last} ${word}` : word
  }
  return lines.map((l) => cutTo(l, size, width))
}
export function cutTo(text, size, width, more = false, strong = false) {
  let out = text
  if (!more && widthOf(out, size, strong) <= width) return out
  while (out.length > 1 && widthOf(`${out}…`, size, strong) > width) out = out.slice(0, -1)
  return `${out.replace(/[\s,;:.(–—-]+$/, '')}…`
}

const bitsOf = (name) => String(name).replace(/\.(?=[A-Za-z]{1,4}$)/, '\ue000').replace(/([a-z]{3,})(service|server|client|manager|controller)$/, '$1\u200b$2').match(/[^\s\-_/.\u200b]*[A-Z]?[^\s\-_/.A-Z\u200b]*[\s\-_/.\u200b]*/g)?.map((b) => b.replace(/\u200b/g, '').replace(/\ue000/g, '.')).filter(Boolean) || [String(name)]

/** A name on as few lines as fit, broken where its author put a mark or a capital: "dynamic-resource-/allocation". */
export function wrapName(name, chars, most = 2) {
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


const count = (n) => Number(n).toLocaleString('en-US')
/** What is said under a name when nobody described the part, or there is no room for it: what it is, how much of it. */
export function underName(box, { short = false } = {}) {
  // (a part nothing speaks for is not called anything: its language says more)
  const what = box.kind === 'part' ? box.label || (box.role === 'library' && box.language) || ROLE_WORDS[box.role] : ROLE_WORDS[box.role] || ROLE_WORDS.external
  if (box.kind !== 'part') return box.words && box.kind === 'store' && !short ? `${what}: ${box.words}` : what
  const size = box.length && box.files === 1 ? `${count(box.length)} lines` : `${count(box.files)} ${box.files === 1 ? 'file' : 'files'}`
  return short && what.length > 11 ? what : `${what} · ${size}`
}

const sub = (box, font, wide, short) => (widthOf(underName(box, { short }), font) <= wide ? underName(box, { short }) : cutTo(underName(box, { short: true }).split(' · ')[0], font, wide))

/** A box's words at the largest size that fits the map's one width, and the least height they need. */
function measure(box, g, about, most = 3) {
  const room = roomOf(box.role, { x: 0, y: 0, width: g.box, height: 100 })
  const wide = room.width - g.icon - 10
  let name = null
  for (const font of g.names) {
    const fits = (chars) => wrapName(box.name, chars, 2)
    const chars = Math.max(4, Math.floor(wide / (font * 0.565)))
    const one = widthOf(box.name, font, true) <= wide
    const lines = one ? [box.name] : fits(chars)
    const whole = !bitsOf(box.name).some((bit) => widthOf(bit.trim(), font, true) > wide)
    const ok = whole && lines.join('').replace(/\s/g, '').length >= box.name.replace(/\s/g, '').length
    name = { font, lines: lines.map((l) => cutTo(l, font, wide, false, true)) }
    // one line a little smaller beats two
    if (one || (ok && font <= g.names[1])) break
  }
  const say = about && box.about?.text
  const font = about ? g.about : Math.max(12.5, g.names[0] * 0.7)
  const under = say ? wrapWords(box.about.text, font, room.width, name.lines.length > 1 ? Math.min(2, most) : most) : [sub(box, font, wide, g.box < 220)]
  const top = Math.max(name.lines.length * name.font * LEAD, say ? g.icon : 0)
  const tall = top + (say ? 6 : 2) + under.length * font * LEAD_ABOUT
  return { name, under: { lines: under, font, beside: !say }, top, tall, height: Math.ceil((Math.max(tall, g.icon) * 100) / room.height) + 4 }
}
/** The icon, the name beside it and the words under them, as one group in the middle of its shape's room. */
function dress(box, w, note, g) {
  const room = roomOf(box.role, note)
  const y = room.y + Math.max(0, (room.height - Math.max(w.tall, g.icon)) / 2)
  const icon = roleIcon(box.role)
  const iw = icon.aspect >= 1 ? g.icon : g.icon * icon.aspect
  const ih = icon.aspect >= 1 ? g.icon / icon.aspect : g.icon
  const beside = w.under.beside ? Math.max(w.tall, g.icon) : w.top
  const x = room.x + g.icon + 10
  const at = y + (w.under.beside ? Math.max(0, (g.icon - w.tall) / 2) : (w.top - w.name.lines.length * w.name.font * LEAD) / 2)
  return {
    icon: { x: room.x + (g.icon - iw) / 2, y: y + (beside - ih) / 2, width: iw, height: ih },
    title: { x, y: at, lines: w.name.lines, font: w.name.font, lead: w.name.font * LEAD },
    under: { x: w.under.beside ? x : room.x, y: (w.under.beside ? at + w.name.lines.length * w.name.font * LEAD + 2 : y + w.top + 6), lines: w.under.lines, font: w.under.font, lead: w.under.font * LEAD_ABOUT, said: !w.under.beside },
  }
}

// ─── Order: who uses whom ────────────────────────────────────────────────────────────────────────
/** 0 (uses the rest) to 1 (is used by the rest) for each box, from the lines it has; the main way runs from 0 to 1. */
function ranks(map) {
  const out = new Map(map.boxes.map((b) => [b.id, 0]))
  const inn = new Map(out)
  for (const l of map.lines) {
    const w = 1 + Math.log2(1 + l.weight)
    out.set(l.from, out.get(l.from) + w)
    inn.set(l.to, inn.get(l.to) + w)
  }
  const rank = new Map(map.boxes.map((b) => [b.id, out.get(b.id) + inn.get(b.id) ? inn.get(b.id) / (out.get(b.id) + inn.get(b.id)) : 0.5]))
  // a part no line reaches comes last: at the top it would look like where to begin
  const tied = new Set(map.lines.flatMap((l) => [l.from, l.to]))
  for (const b of map.boxes) if (!tied.has(b.id)) rank.set(b.id, 1.01)
  const way = map.way || []
  way.forEach((id, i) => rank.set(id, 0.01 + (0.98 * i) / (way.length - 1)))
  return rank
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

const isOutside = (b) => b.kind === 'store' || b.kind === 'service' || b.kind === 'package'
/** The map as blocks: the root's and each frame's. plan: { left, right }: what stands in a column of its own beside the root's. */
function tree(map, rank, plan) {
  const block = (frame) => {
    const own = map.boxes.filter((b) => (b.frame ?? null) === (frame?.id ?? null))
    const inside = frame ? [] : map.frames.map(block)
    const outside = own.filter(isOutside)
    const parts = own.filter((b) => b.kind === 'part').sort((a, b) => rank.get(a.id) - rank.get(b.id) || cmp(a.id, b.id))
    const more = own.find((b) => b.kind === 'more') || null
    // beside opened folders, the parts that use them go first and the ones they use go after
    const up = inside.length ? parts.filter((b) => rank.get(b.id) <= 0.5) : parts
    const down = inside.length ? parts.filter((b) => rank.get(b.id) > 0.5) : []
    const left = !frame && plan.left ? up : []
    const right = !frame && plan.right ? [...(plan.left ? down : []), ...outside] : []
    return { frame, inside, more, left, right, up: left.length ? [] : up, down: right.includes(down[0]) ? [] : down, outside: right.length ? [] : outside }
  }
  return block(null)
}

const across = (n, g) => n * g.box + Math.max(0, n - 1) * g.gapX
/** The size of a block with these columns; places it at (x, y) when put is given. */
function place(block, columns, cell, beside, g, put = null, x = 0, y = 0, least = 0) {
  const pad = block.frame ? g.pad : 0
  const k = columns.get(block) || 1
  const kids = block.inside.map((b) => ({ block: b, ...place(b, columns, cell, beside, g) }))
  const kidsWidth = !kids.length ? 0 : beside ? kids.reduce((n, s) => n + s.width, 0) + g.between * (kids.length - 1) : Math.max(...kids.map((s) => s.width))
  const kidsHeight = !kids.length ? 0 : beside ? Math.max(...kids.map((s) => s.height)) : kids.reduce((n, s) => n + s.height, 0) + g.between * (kids.length - 1)
  // loose rows beside frames are as wide as the frames are
  const many = kids.length ? Math.max(k, Math.floor((kidsWidth + g.gapX) / (g.box + g.gapX))) : k
  const rows = { up: rowsOf(block.up, many), down: rowsOf(block.down, many), outside: rowsOf(block.outside, Math.max(many, Math.min(block.outside.length, k))) }
  const items = [...rows.up.map((row) => ({ row })), ...(kids.length ? [{ kids }] : []), ...rows.down.map((row) => ({ row })), ...rows.outside.map((row) => ({ row }))]
    .map((it) => ({ ...it, height: it.row ? cell : kidsHeight }))
  const gap = (i) => (items[i].kids || items[i - 1].kids ? g.between : g.gapY)
  const widest = Math.max(kidsWidth, ...items.map((it) => (it.row ? across(it.row.length, g) : 0)), block.frame ? g.box : 0)
  const side = (list) => {
    const deep = list.length <= 5 ? list.length : Math.ceil(list.length / 2)
    return { list, deep, cols: list.length ? Math.ceil(list.length / deep) : 0, width: list.length ? across(Math.ceil(list.length / deep), g) + g.between + 18 : 0, height: list.length ? deep * cell + (deep - 1) * g.gapY : 0 }
  }
  const left = side(block.left)
  const right = side(block.right)
  const middle = items.reduce((n, it, i) => n + it.height + (i ? gap(i) : 0), 0)
  const body = Math.max(middle, left.height, right.height)
  const foot = block.more && !block.frame ? { gap: 26, height: 32 } : null
  const top = block.frame ? g.title : 0
  const size = { width: Math.max(least, left.width + widest + right.width + 2 * pad), height: body + top + (block.frame ? g.pad : 0) + (foot ? foot.gap + foot.height : 0) }
  if (!put) return size
  const f = block.frame
  if (f) {
    put.frames.push({ id: f.id, name: f.name, dir: f.dir, x, y, width: size.width, height: size.height })
    // what else is in the folder is said beside its name, where it takes no room from the parts
    const name = widthOf(f.name, 18, true)
    const room = size.width - 2 * pad - name - 22
    if (block.more && room > 70) put.strips.push({ id: block.more.id, x: x + pad + name + 18, y: y + 6, width: room, height: 24, font: 14, inFrame: true, lines: [restText(block.more, 14, room)] })
  } else if (foot) put.strips.push({ id: block.more.id, x, y: y + body + foot.gap, width: size.width, height: foot.height, font: 15.5, inFrame: false, lines: [restText(block.more, 15.5, size.width - 52)] })
  const slot = (b, sx, sy, home) => put.slots.push({ id: b.id, x: Math.round(sx), y: Math.round(sy), home })
  const column = (c, sx, home) => c.list.forEach((b, i) => slot(b, sx + Math.floor(i / c.deep) * (g.box + g.gapX), y + (body - c.height) / 2 + (i % c.deep) * (cell + g.gapY), `${home}|${isOutside(b) ? 'out' : 'part'}`))
  column(left, x, 'left')
  column(right, x + size.width - right.width + g.between + 18, 'right')
  const mid = x + left.width + (size.width - left.width - right.width) / 2
  let cy = y + top + (body - middle) / 2
  items.forEach((it, i) => {
    if (i) cy += gap(i)
    if (it.row) it.row.forEach((b, j) => slot(b, mid - across(it.row.length, g) / 2 + j * (g.box + g.gapX), cy, `${f?.id ?? ''}|${isOutside(b) ? 'out' : 'part'}`))
    else {
      let kx = mid - kidsWidth / 2
      let ky = cy
      for (const s of it.kids) {
        place(s.block, columns, cell, beside, g, put, beside ? kx : mid - kidsWidth / 2, ky, beside ? 0 : kidsWidth)
        if (beside) kx += s.width + g.between
        else ky += s.height + g.between
      }
    }
    cy += it.height
  })
  return size
}
/** "+ 18 more: font, next-routing, …": as many names as the room holds. */
export function restText(box, font, room) {
  const n = box.inside.length
  const all = `+ ${count(n)} more: ${box.names.join(', ')}`
  return widthOf(all, font) <= room && box.names.length >= n ? all : cutTo(all, font, room, true)
}

// ─── Swapping places ─────────────────────────────────────────────────────────────────────────────
const crosses = (a, b) => {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  return side(b[0], b[1], a[0]) * side(b[0], b[1], a[1]) < 0 && side(a[0], a[1], b[0]) * side(a[0], a[1], b[1]) < 0
}
/** What an arrangement costs to read: long lines, lines that run up, cross, or pass over a box that is not theirs. */
function cost(at, lines, cell, g) {
  let n = 0
  const segs = []
  for (const l of lines) {
    const a = at.get(l.from)
    const b = at.get(l.to)
    if (!a || !b) continue
    const dx = (a[0] - b[0]) / g.box
    const dy = (a[1] - b[1]) / cell
    n += (Math.abs(dx) * 1.1 + Math.abs(dy) * 0.9 + (dy > 0.1 ? 2.5 : 0) + (Math.abs(dy) < 0.1 && Math.abs(dx) > 1.5 ? 3 : 0) + (l.way && dx > 0.1 ? 0.8 : 0)) * (l.way ? 3 : 1)
    segs.push([a, b, l])
  }
  for (let i = 0; i < segs.length; i++) {
    const [a, b, l] = segs[i]
    for (let j = i + 1; j < segs.length; j++) {
      const [, , m] = segs[j]
      if (l.from !== m.from && l.to !== m.to && l.from !== m.to && l.to !== m.from && crosses(segs[i], segs[j])) n += l.way || m.way ? 4 : 2
    }
    for (const [id, p] of at) {
      if (id === l.from || id === l.to) continue
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len)
      if (t <= 0 || t >= 1) continue
      const off = Math.hypot(a[0] + t * (b[0] - a[0]) - p[0], a[1] + t * (b[1] - a[1]) - p[1])
      if (off < cell * 0.42) n += l.way ? 6 : 2.2
    }
  }
  return n
}
function settle(slots, lines, cell, g) {
  const at = new Map(slots.map((s) => [s.id, [s.x + g.box / 2, s.y + cell / 2]]))
  const homes = new Map()
  for (const s of slots) (homes.get(s.home) || homes.set(s.home, []).get(s.home)).push(s.id)
  let now = cost(at, lines, cell, g)
  for (let round = 0; round < 12; round++) {
    let better = false
    for (const ids of homes.values()) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = at.get(ids[i])
      const b = at.get(ids[j])
      at.set(ids[i], b).set(ids[j], a)
      const then = cost(at, lines, cell, g)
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
/** Every way to set the columns of these blocks, at most `most` each. */
function* choices(blocks, g) {
  const counts = blocks.map((b) => Math.max(1, Math.min(g.most, Math.max(b.up.length, b.down.length, b.outside.length, 1))))
  const pick = blocks.map((b, i) => (g.most === 2 ? counts[i] : Math.min(2, counts[i])))
  for (;;) {
    yield new Map(blocks.map((b, i) => [b, pick[i]]))
    let i = 0
    while (i < pick.length && pick[i] === counts[i]) {
      pick[i] = g.most === 2 ? counts[i] : Math.min(2, counts[i])
      i += 1
    }
    if (i === pick.length) return
    pick[i] += 1
  }
}

function bestPlace(map, rank, cell, g) {
  let best = null
  const outside = map.boxes.filter(isOutside).length
  const loose = map.boxes.filter((b) => b.kind === 'part' && !b.frame).length
  const drawn = map.boxes.filter((b) => b.kind !== 'more').length
  for (const right of g.most > 2 && outside && outside <= 10 ? [false, true] : [false]) for (const left of g.most > 2 && map.frames.length && loose && loose <= 8 ? [false, true] : [false]) {
    const root = tree(map, rank, { left, right })
    for (const columns of choices([root, ...root.inside], g)) for (const beside of g.most > 2 && root.inside.length > 1 ? [true, false] : [false]) {
      const size = place(root, columns, cell, beside, g)
      const scale = Math.min(g.width / size.width, g.most === 2 ? Infinity : g.height / size.height, g.largest)
      const blank = 1 - (drawn * g.box * cell) / (size.width * size.height)
      const score = scale * (1 - 0.35 * blank)
      if (!best || score > best.score + 1e-6) best = { score, scale, root, columns, beside }
    }
  }
  return best
}

/**
 * layoutOf(map, 'wide' | 'tall') → { width, height, cell, scale, boxes: [{ id, x, y, width, height, icon, title, under, step }],
 * strips: [{ id, x, y, width, height, font, lines, inFrame }], frames: [{ id, name, x, y, width, height }], lines: [{ ...line, points }] }
 * title and under: words from their top left { x, y, lines, font, lead }; under.said: they are the part's own words.
 * step: its place on the main way, from 1.
 */
export function layoutOf(map, shape = 'wide') {
  const full = SHAPES[shape] || SHAPES.wide
  const rank = ranks(map)
  const shown = map.boxes.filter((b) => b.kind !== 'more')
  const tryWith = (about, most, g = full) => {
    const words = new Map(shown.map((b) => [b.id, measure(b, g, about, most)]))
    const cell = Math.max(64, ...[...words.values()].map((w) => w.height))
    return { g, words, cell, ...bestPlace(map, rank, cell, g) }
  }
  // what each part is stays on its box while it can be read there: shorter first, then on narrower boxes
  let best = null
  if (full.about) {
    const narrow = { ...full, box: 216, gapX: 40, gapY: 40 }
    for (const [most, g] of [[3, full], [2, full], [3, narrow], [2, narrow]]) {
      best = tryWith(true, most, g)
      if (best.scale * g.about >= LEGIBLE) break
    }
  }
  if (!best || best.scale * full.about < LEGIBLE) best = tryWith(false)
  const { g } = best
  const put = { slots: [], strips: [], frames: [] }
  const size = place(best.root, best.columns, best.cell, best.beside, g, put)
  return finish(map, { shape, g, best, put, size, at: settle(put.slots, map.lines, best.cell, g) })
}

/** Between two boxes that face each other closely the router's way out and way in overlap in a knot: straight across. */
export function unknot(points) {
  const a = points[0]
  const z = points[points.length - 1]
  for (const [along, over] of [[0, 1], [1, 0]]) {
    if (points.length > 2 && Math.abs(a[over] - z[over]) < 1 && points.every((p) => Math.abs(p[over] - a[over]) <= 16 && p[along] >= Math.min(a[along], z[along]) - 1 && p[along] <= Math.max(a[along], z[along]) + 1)) return [a, z]
  }
  return points
}

function finish(map, { shape, g, best, put, size, at, lines: only = map.lines }) {
  const { cell } = best
  const boxes = map.boxes.filter((b) => at.has(b.id)).map((b) => {
    const [cx, cy] = at.get(b.id)
    const note = { x: Math.round(cx - g.box / 2), y: Math.round(cy - cell / 2), width: g.box, height: cell }
    const step = (map.way || []).indexOf(b.id) + 1
    return { id: b.id, ...note, ...dress(b, best.words.get(b.id), note, g), ...(step && { step }) }
  })
  const byId = new Map(boxes.map((b) => [b.id, b]))
  const role = new Map(map.boxes.map((b) => [b.id, b.role]))
  const drawn = only.filter((l) => byId.has(l.from) && byId.has(l.to))
  const titles = put.frames.map((f) => ({ x: f.x + 8, y: f.y + 4, width: widthOf(f.name, 18, true) + 26, height: 30 }))
  const paths = routeAll(drawn, byId, { strips: put.strips, titles, frames: put.frames })
  const lines = drawn.map((l, i) => {
    const points = unknot(paths[i] || straightOf(byId.get(l.from), byId.get(l.to)))
    const z = points.length - 1
    const ends = [meet(role.get(l.from), byId.get(l.from), points[0], points[1]), meet(role.get(l.to), byId.get(l.to), points[z], points[z - 1])]
    return { ...l, points: [ends[0], ...points.slice(1, z), ends[1]] }
  })
  // lines that go round the outside need their own room
  const reach = lines.flatMap((l) => l.points)
  const edge = { left: Math.min(0, ...reach.map((p) => p[0])), top: Math.min(0, ...reach.map((p) => p[1])), right: Math.max(size.width, ...reach.map((p) => p[0])), bottom: Math.max(size.height, ...reach.map((p) => p[1])) }
  return { shape, x: edge.left, y: edge.top, width: edge.right - edge.left, height: edge.bottom - edge.top, cell, scale: Math.round(best.scale * 1000) / 1000, boxes, strips: put.strips, frames: put.frames, lines }
}

// the path's lines; with no path, the strongest line of each box to another one on the card
function shownOn(lines, ids, way) {
  if (way.length) return lines.filter((l) => l.way)
  const on = new Set(ids)
  const seen = new Set()
  const picked = []
  for (const l of lines.filter((x) => on.has(x.from) && on.has(x.to)).sort((a, b) => (b.rank ?? b.weight) - (a.rank ?? a.weight) || cmp(`${a.from}>${a.to}`, `${b.from}>${b.to}`))) {
    if (seen.has(l.from) && seen.has(l.to)) continue
    seen.add(l.from).add(l.to)
    picked.push(l)
  }
  return picked
}

/**
 * The map in six boxes, for a picture seen at the size of a thumb: the main way first, in reading order and then back
 * along the second row, and beside it the parts that matter most. → a layout like layoutOf's, and left: how many are not on it
 */
export function cardOf(whole) {
  // with no frames around them, two boxes of one name ("lib" and the "lib" in "app") each take the folder above
  const same = (b) => b.kind === 'part' && b.dir?.includes('/') && b.name === b.dir.split('/').pop() && whole.boxes.some((x) => x !== b && x.name === b.name)
  const map = { ...whole, boxes: whole.boxes.map((b) => (same(b) ? { ...b, name: b.dir.split('/').slice(-2).join('/') } : b)) }
  const g = SHAPES.card
  const of = new Map(map.boxes.map((b) => [b.id, b]))
  const way = (map.way || []).filter((id) => of.has(id)).slice(0, 6)
  const tied = new Map()
  for (const l of map.lines) for (const id of [l.from, l.to]) tied.set(id, (tied.get(id) || 0) + 1)
  const worth = (b) => (tied.get(b.id) || 0) * 2 + (b.users || 0) + (b.about ? 4 : 0) + (b.entry ? 4 : 0) + (b.kind === 'part' && b.role !== 'library' ? 2 : 0) + (b.kind === 'part' ? 3 : b.kind === 'store' ? 2 : 0) - (b.loose ? 4 : 0)
  const rest = map.boxes.filter((b) => b.kind !== 'more' && !way.includes(b.id)).sort((a, b) => worth(b) - worth(a) || cmp(a.id, b.id))
  const ids = [...way, ...rest.map((b) => b.id)].slice(0, 6)
  const words = new Map(ids.map((id) => [id, measure(of.get(id), g, true)]))
  const cell = Math.min(204, Math.max(178, ...[...words.values()].map((w) => w.height)))
  // the way turns back under itself, so each step is beside the one before
  const spots = ids.length > 3 && way.length > 3 ? [[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [0, 1]] : [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]
  const lines = shownOn(map.lines, ids, way)
  const slots = ids.map((id, i) => ({ id, x: spots[i][0] * (g.box + g.gapX), y: spots[i][1] * (cell + g.gapY), home: way.includes(id) ? id : 'rest' }))
  // the path keeps its order; the rest change places while that makes their lines shorter
  const at = settle(slots, lines, cell, g)
  const size = { width: across(Math.min(3, ids.length), g), height: ids.length > 3 ? 2 * cell + g.gapY : cell }
  const parts = map.boxes.reduce((n, b) => n + (b.kind === 'more' ? b.inside.length : 1), 0)
  const out = finish(map, { shape: 'card', g, best: { cell, words, scale: 1 }, put: { strips: [], frames: [] }, size, at, lines })
  return { ...out, left: parts - ids.length }
}
