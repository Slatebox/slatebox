// What a person sees of a slate when it opens, measured: how large it shows on a laptop and on a phone, how high its
// words are then, words that are covered or cross each other, lines that run through notes, words that hardly show on
// their color, and one color for everything. An agent that made the slate hears what is wrong and what helps, in plain
// sentences (server/mcp/slate-sight.mjs); of a good slate, nothing. It reads the picture the exports draw
// (slate-picture.mjs), so what it says is what is drawn. Pure. scripts/slate-sight.test.mjs
import { flattenShape, parseShapePath } from 'slateboxjs/shapes'
import { layoutOf, lineGeometry, POLYGONS, turnedBounds } from './slate-export-svg.mjs'

/** The canvas of a 1440 x 900 laptop and of a 390-wide phone, in screen pixels. */
export const SCREENS = Object.freeze({ laptop: Object.freeze({ width: 1440, height: 835 }), phone: Object.freeze({ width: 390, height: 720 }) })
/** Words lower than this on the screen are not read without zooming in. */
export const LEAST = 11
const MARGIN = 50 // the canvas's own fit leaves this much around the notes, and never shows more than 100%
const ROOM_FOR = 15 // notes that a wide slate holds with words a laptop shows readable
const SHOWN = 3 // notes named in one sentence
const COVERS = 0.6 // a fill this strong hides what is under it
const WORK = 2000000 // steps at most for one slate (some 10 ms), each side of an outline asked about a place is one: the rest of a huge slate is not looked at
const POINTS = 120 // of an outline at most: a finer one is thinned
const PLACES = 160 // on an outline's edge that are asked about

const meets = (a, b, by = 0) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > by && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > by
const holds = (a, b, slack = 3) => b.x >= a.x - slack && b.y >= a.y - slack && b.x + b.width <= a.x + a.width + slack && b.y + b.height <= a.y + a.height + slack
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1]
const seen = (paint) => Boolean(paint) && paint !== 'none' && paint !== 'transparent'

const ROUND = Array.from({ length: 32 }, (_, i) => [0.5 + Math.cos((i * Math.PI) / 16) / 2, 0.5 + Math.sin((i * Math.PI) / 16) / 2])
/** A note's outline as it is drawn, as rings of points on the slate (slate-export-svg.mjs shapeFor); [] of one that can't be read: it hides nothing, then. */
function outlineOf({ x, y, w, h, shape, path, sticky }, work) {
  const own = shape === 'custom' && path
  if (!own) {
    const side = shape === 'circle' ? Math.min(w, h) : 0
    const [left, top, wide, tall] = side ? [x + (w - side) / 2, y + (h - side) / 2, side, side] : [x, y, w, h]
    return [(shape === 'ellipse' || shape === 'circle' ? ROUND : POLYGONS[shape] ?? [[0, 0], [1, 0], [1, 1], [0, 1]]).map(([px, py]) => [left + px * wide, top + py * tall])]
  }
  if (path.length > 8000 || work.left < 0) return []
  work.left -= path.length * 10 // (reading it)
  try {
    const drawn = flattenShape(parseShapePath(path)), every = Math.ceil(drawn.reduce((sum, ring) => sum + ring.length, 0) / POINTS)
    const rings = every > 1 ? drawn.map((ring) => ring.filter((_, i) => i % every === 0)).filter((ring) => ring.length > 2) : drawn
    if (sticky) return rings.map((ring) => ring.map(([px, py]) => [x + px, y + py]))
    const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]), left = Math.min(...xs), top = Math.min(...ys)
    const wide = Math.max(...xs) - left, tall = Math.max(...ys) - top
    return wide > 0 && tall > 0 ? rings.map((ring) => ring.map(([px, py]) => [x + ((px - left) / wide) * w, y + ((py - top) / tall) * h])) : []
  } catch { return [] }
}
/** Whether a place is inside an outline (a hole in it is not). work: { left } steps, taken from here; none are left, nothing is. */
function inside(rings, x, y, work) {
  let within = false
  for (const ring of rings) if ((work.left -= ring.length) >= 0) for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[k]
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within
  }
  return within
}
/** Whether an outline hides a letter or more of a line of words: two places next to each other, half a letter apart, at its middle height. */
function hides(rings, line, work) {
  const step = Math.max(line.size * 0.3, line.width / 200), y = line.y + line.height / 2
  let run = 0
  for (let x = line.x + step / 2; x < line.x + line.width && work.left > 0; x += step) { run = inside(rings, x, y, work) ? run + 1 : 0; if (run > 1) return true }
  return false
}
/** Whether two notes' outlines lie over each other by more than a touch: a place on the one's edge well inside the other. */
function overlaps(a, b, work) {
  const edge = (from, to) => {
    const step = Math.max(8, (4 * (from.box.width + from.box.height)) / PLACES)
    return from.outline.some((ring) => ring.some(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length], n = Math.min(PLACES, Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step)))
      work.left -= n
      for (let k = 0; k < n && work.left > 0; k++) if (deepIn(to, ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, 6, work)) return true
      return false
    }))
  }
  return edge(a, b) || edge(b, a)
}
/** Whether a place is inside a note and at least `by` from its edge. */
const deepIn = (note, x, y, by, work) => x > note.box.x + by && x < note.box.x + note.box.width - by && y > note.box.y + by && y < note.box.y + note.box.height - by &&
  [[0, 0], [by, 0], [-by, 0], [0, by], [0, -by]].every(([dx, dy]) => inside(note.outline, x + dx, y + dy, work))

/** How much of what is behind it a color hides: 1 all, 0 nothing. */
function covering(color) {
  const alpha = /^#(?:[0-9a-f]{3}([0-9a-f])|[0-9a-f]{6}([0-9a-f]{2}))$/i.exec(String(color)), rgba = /^(?:rgb|hsl)a?\([^)]*[,/]\s*([\d.]+)(%?)\s*\)$/i.exec(String(color))
  if (alpha) return parseInt(alpha[1] ? alpha[1] + alpha[1] : alpha[2], 16) / 255
  return rgba && (/a\(/i.test(color) || color.includes('/')) ? Number(rgba[1]) / (rgba[2] ? 100 : 1) : 1
}

/** A note as the checks read it: its box as drawn, where each line of its words is, and how large its letters are. */
function measured(node, work) {
  const laid = node.text && node.textOpacity !== 0 && node.opacity !== 0 ? layoutOf(node) : null
  const scale = laid?.shrink?.scale ?? 1
  const from = laid?.shrink ?? { x: 0, y: 0 }
  const at = (v, about) => about + (v - about) * scale
  const lines = (laid?.lines ?? []).filter((line) => line.text.trim()).map((line) => ({
    x: node.x + at(line.x, from.x), y: node.y + at(line.y - line.size * 0.75, from.y), width: line.width * scale, height: line.size * 0.95 * scale, size: line.size * scale, color: line.color || node.color,
  }))
  const box = turnedBounds({ ...node, h: Math.max(node.h, laid?.height ?? 0) })
  const filled = seen(node.fill) && node.opacity !== 0
  // all the room it takes, its words that stand out of its box too: what does not meet here is never looked at closer
  const x = Math.min(box.x, ...lines.map((l) => l.x)), y = Math.min(box.y, ...lines.map((l) => l.y))
  const reach = { x, y, width: Math.max(box.x + box.width, ...lines.map((l) => l.x + l.width)) - x, height: Math.max(box.y + box.height, ...lines.map((l) => l.y + l.height)) - y }
  let rings = null
  return {
    id: node.id, node, box, lines, reach, filled, turned: Boolean(node.rotate),
    // (what stands behind a pale glass is still read)
    covers: filled && (node.gradient ? 1 : covering(node.fill)) * (node.opacity ?? 1) >= COVERS,
    get outline() { return (rings ??= outlineOf(node, work)) },
  }
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
function light(color) {
  if (!HEX.test(String(color))) return null
  const hex = color.length === 4 ? [...color.slice(1)].map((c) => c + c).join('') : color.slice(1)
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const [x, y] = [light(a), light(b)]; return x === null || y === null ? null : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

/** Points along a path of M, L, H, V, C and Q (what lines are drawn with), about `step` apart; null for any other. */
export function pointsOn(d, step = 10) {
  const parts = String(d || '').match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? []
  const points = []
  let at = null, k = 0, command = ''
  const number = () => Number(parts[k++])
  const run = (length, place) => { const n = Math.min(400, Math.max(1, Math.ceil(length / step))); for (let i = 1; i <= n; i++) points.push(place(i / n)) }
  while (k < parts.length) {
    if (/[a-zA-Z]/.test(parts[k])) command = parts[k++]
    if (command === 'M') { at = { x: number(), y: number() }; points.push(at); command = 'L'; continue }
    if (!at || !'LHVCQ'.includes(command)) return null
    const a = at
    if (command === 'C' || command === 'Q') {
      const c = Array.from({ length: command === 'C' ? 3 : 2 }, () => ({ x: number(), y: number() }))
      const b = c.at(-1), c1 = c[0], c2 = command === 'C' ? c[1] : null
      const one = (t, v) => c2 ? (1 - t) ** 3 * a[v] + 3 * (1 - t) ** 2 * t * c1[v] + 3 * (1 - t) * t * t * c2[v] + t ** 3 * b[v] : (1 - t) ** 2 * a[v] + 2 * (1 - t) * t * c1[v] + t * t * b[v]
      run(Math.hypot(c1.x - a.x, c1.y - a.y) + Math.hypot(b.x - c1.x, b.y - c1.y), (t) => ({ x: one(t, 'x'), y: one(t, 'y') }))
      at = b
    } else {
      const b = command === 'L' ? { x: number(), y: number() } : command === 'H' ? { x: number(), y: a.y } : { x: a.x, y: number() }
      run(Math.hypot(b.x - a.x, b.y - a.y), (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }))
      at = b
    }
    if (![at.x, at.y].every(Number.isFinite)) return null
  }
  return points
}

/** How large the whole slate shows on a screen: 1 is 100%. */
const wholeAt = (bounds, screen) => Math.min(1, screen.width / (bounds.width + 2 * MARGIN), screen.height / (bounds.height + 2 * MARGIN))

/** What is measured of a picture (slatePicture), or null of one without words. */
export function sightOf(picture) {
  const work = { left: WORK }
  const notes = (picture?.nodes ?? []).map((node) => measured(node, work))
  const worded = notes.filter((n) => n.lines.length)
  if (!worded.length) return null
  const x = Math.min(...notes.map((n) => n.box.x)), y = Math.min(...notes.map((n) => n.box.y))
  const bounds = { x, y, width: Math.max(...notes.map((n) => n.box.x + n.box.width)) - x, height: Math.max(...notes.map((n) => n.box.y + n.box.height)) - y }
  const sizes = worded.flatMap((n) => n.lines.map((line) => line.size))
  const shows = Object.fromEntries(Object.entries(SCREENS).map(([name, screen]) => {
    const zoom = wholeAt(bounds, screen)
    return [name, { zoom, smallest: Math.min(...sizes) * zoom, most: middle(sizes) * zoom }]
  }))
  const covered = new Set(), crossing = new Set(), faint = new Set(), through = []
  // later notes are drawn over earlier ones
  notes.forEach((n, at) => {
    if (!n.lines.length) return
    notes.forEach((other, k) => {
      if (k <= at || covered.has(n.id) || other.turned || n.turned || work.left < 0 || !meets(n.reach, other.reach)) return
      work.left -= n.lines.length * (other.lines.length + 1)
      if (other.covers && n.lines.some((line) => meets(line, other.box, 2) && hides(other.outline, line, work))) covered.add(n.id)
      else if (other.lines.some((b) => n.lines.some((a) => meets(a, b, 2)))) crossing.add(n.id).add(other.id)
      else if (n.filled && other.filled && other.lines.length && meets(n.box, other.box, 6) && !holds(n.box, other.box) && !holds(other.box, n.box) && overlaps(n, other, work)) crossing.add(n.id).add(other.id)
    })
    const under = n.filled ? n.node.fill : notes.slice(0, at).findLast((other) => other.filled && holds(other.box, n.box))?.node.fill ?? picture.background?.color ?? '#ffffff'
    if (n.lines.some((line) => { const c = contrast(line.color, under); return c !== null && c < 2.6 })) faint.add(n.id)
  })
  const byId = new Map(notes.map((n) => [n.id, n]))
  for (const line of lineGeometry(picture)) {
    if (work.left < 0) break
    const points = pointsOn(line.d)
    if (!points?.length) continue
    work.left -= points.length
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y), lx = Math.min(...xs), ly = Math.min(...ys)
    const along = { x: lx - 1, y: ly - 1, width: Math.max(...xs) - lx + 2, height: Math.max(...ys) - ly + 2 }
    const ends = [line.from, line.to].map((id) => byId.get(id)).filter(Boolean)
    const hit = notes.find((n) => {
      if (work.left < 0 || !meets(n.reach, along)) return false
      if (ends.includes(n) || n.turned || !(n.filled || n.lines.length) || ends.some((end) => holds(n.box, end.box) || holds(end.box, n.box))) return false
      work.left -= points.length * (n.lines.length + 1)
      if (n.filled) return points.some((p) => deepIn(n, p.x, p.y, 4, work))
      return points.some((p) => n.lines.some((r) => p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height))
    })
    if (hit) through.push({ line: line.id, note: hit.id, from: line.from, to: line.to })
  }
  const boxes = worded.filter((n) => n.filled)
  const fills = new Map()
  for (const n of boxes) fills.set(String(n.node.fill).toLowerCase(), (fills.get(String(n.node.fill).toLowerCase()) ?? 0) + 1)
  const oneColor = boxes.length >= 8 && Math.max(...fills.values()) >= boxes.length * 0.95
  return { notes: worded.length, bounds, shows, letters: middle(sizes), covered: [...covered], crossing: [...crossing], faint: [...faint], through, oneColor }
}

const PLAIN_ID = /^[A-Za-z0-9_-]{1,40}$/
const whole = (n) => Math.max(1, Math.round(n))
const percent = (zoom) => `${Math.max(1, Math.round(zoom * 100))}%`
const tens = (n) => (Math.round(n / 10) * 10).toLocaleString('en-US')

/**
 * What to do about it: at most three plain sentences, the one that helps most first; [] of a good slate.
 * Notes are named by their ids, so an agent finds them; an id that is no plain name is left out: it could hold any words.
 */
export function sightAdvice(sight) {
  if (!sight) return []
  const name = (id) => (PLAIN_ID.test(id) ? `"${id}"` : 'a note')
  const { bounds, shows, notes, letters } = sight
  const some = (ids) => ids.slice(0, SHOWN).map(name).join(', ') + (ids.length > SHOWN ? ` and ${ids.length - SHOWN} more` : '')
  const out = []
  if (shows.laptop.most < LEAST) {
    // the same notes laid out wide, as large as their room allows
    const wide = Math.sqrt((bounds.width + 2 * MARGIN) * (bounds.height + 2 * MARGIN) * (SCREENS.laptop.width / SCREENS.laptop.height))
    const better = Math.min(1, SCREENS.laptop.width / wide)
    const tall = bounds.width / bounds.height < 1.35 && better > shows.laptop.zoom * 1.12
    const much = notes > ROOM_FOR * 1.6
    const what = tall ? `Lay it out wide instead of tall: in ${tens(wide)} x ${tens((wide * SCREENS.laptop.height) / SCREENS.laptop.width)} the same notes show at ${percent(better)}` : `Draw it no wider than about 2,400`
    const size = Math.ceil((LEAST + 1) / Math.min(0.6, Math.max(tall ? better : shows.laptop.zoom, 0.42)) / 2) * 2
    out.push(`Whole on a laptop it shows at ${percent(shows.laptop.zoom)}, so most words are ${whole(shows.laptop.most)} px high and can't be read without zooming in. ${what}, and give the notes letters of ${Math.max(size, Math.round(letters))}${much ? `; ${notes} notes are much for one view, so keep what must be read or decided and put the rest in a second group far to the right, or on another slate` : ''}.`)
  } else if (shows.laptop.smallest < LEAST - 2) {
    out.push(`On a laptop the smallest words are ${whole(shows.laptop.smallest)} px high: give them letters of ${Math.ceil((LEAST + 1) / shows.laptop.zoom)} or more.`)
  }
  if (sight.covered.length) out.push(`Words are hidden under another note: ${some(sight.covered)}.`)
  if (sight.crossing.length) out.push(`These notes lie over each other: ${some(sight.crossing)}.`)
  if (sight.through.length) out.push(`${sight.through.length === 1 ? 'A line runs' : `${sight.through.length} lines run`} through a note that is not theirs (${sight.through.slice(0, SHOWN).map((t) => `${name(t.from)} to ${name(t.to)} through ${name(t.note)}`).join('; ')}): move the note or leave the line out.`)
  if (sight.faint.length) out.push(`Words hardly show on their color: ${some(sight.faint)}.`)
  if (sight.oneColor) out.push('Every note has the same color: give each kind of note one fill of its own.')
  return out.slice(0, 3)
}
