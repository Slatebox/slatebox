// What the readers that keep a drawing's look share (readers/excalidraw.mjs, readers/drawio.mjs): where things lie, how
// large a note may be, a path as pen points, and the room the engine keeps around words.

// The engine keeps words this far from a note's sides, and wraps them 14 px narrower than the note.
export const WORDS_SIDE = 5
export const WRAP_ROOM = 14
// What strokes may bring: a pen stroke holds up to 2,000 points, and all together stay a small part of a slate.
export const STROKE_LIMITS = { each: 2000, all: 60000 }
// The smallest and largest a note is drawn (graph.mjs).
const SMALLEST = 20
export const LARGEST = 5000

// A file's own words are looked up as they are written, never as what every object has (a font called "constructor").
export const listed = (table, key) => (Object.hasOwn(table, String(key)) ? table[String(key)] : undefined)
export const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback)
export const within = (value, low, high) => Math.min(high, Math.max(low, value))
export const round = (value) => Math.round(value * 100) / 100
// Where a thing lies: a stray number far off the canvas is brought to its edge, so one mark never costs the whole drawing.
export const FAR = 400000
export const place = (value) => within(num(value), -FAR, FAR)

/** A note is 20 to 5,000 px each way: anything smaller or larger comes as near as it can, around its own middle (told counts it). */
export function sizedNote(box, told) {
  const width = within(box.width, SMALLEST, LARGEST)
  const height = within(box.height, SMALLEST, LARGEST)
  if (width > box.width || height > box.height) told.small += 1
  if (width < box.width || height < box.height) told.large += 1
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
}

/** A point turned about another, by an angle (radians, clockwise on the screen). */
export function turnedAbout(point, middle, angle) {
  if (!angle) return point
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
  const [dx, dy] = [point.x - middle.x, point.y - middle.y]
  return { x: middle.x + dx * cos - dy * sin, y: middle.y + dx * sin + dy * cos }
}

/** Points turned about the middle of the box of what is drawn through them, as a tool turns a line or a stroke. */
export function turnedPath(points, drawn, angle) {
  if (!angle || !points.length) return points
  const box = boxOf(drawn)
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  return points.map((point) => turnedAbout(point, middle, angle))
}

/** At most this many of a list, evenly spread, its first and last always among them. */
export const spread = (list, most) => (list.length <= most ? list : Array.from({ length: most }, (_, k) => list[Math.round((k * (list.length - 1)) / (most - 1))]))

/** Does a path end where it began (a tool fills it then)? */
export const loops = (path) => path.length > 2 && Math.hypot(path[0].x - path.at(-1).x, path[0].y - path.at(-1).y) <= 8

/** The box around points ([x, y] or {x, y}). */
export function boxOf(points) {
  let [x, y, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of points) {
    const [px, py] = Array.isArray(p) ? p : [p.x, p.y]
    x = Math.min(x, px)
    y = Math.min(y, py)
    right = Math.max(right, px)
    bottom = Math.max(bottom, py)
  }
  return { x, y, width: right - x, height: bottom - y }
}

/** The point a share of the way along a path. */
export function pointAt(path, share) {
  const lengths = path.slice(1).map((p, k) => Math.hypot(p.x - path[k].x, p.y - path[k].y))
  let left = lengths.reduce((sum, n) => sum + n, 0) * share
  for (const [k, length] of lengths.entries()) {
    if (left <= length && length > 0) return { x: path[k].x + ((path[k + 1].x - path[k].x) * left) / length, y: path[k].y + ((path[k + 1].y - path[k].y) * left) / length }
    left -= length
  }
  return path.at(-1)
}

/** A line or arrow on no shape, as the points a pen would draw: along it, with each arrowhead's two sides. */
export function drawnLine(way, startArrow, endArrow) {
  const long = way.slice(1).reduce((sum, p, k) => sum + Math.hypot(p.x - way[k].x, p.y - way[k].y), 0)
  const head = Math.min(20, long / 2)
  const sides = (tip, before) => {
    const back = Math.atan2(before.y - tip.y, before.x - tip.x)
    return [-1, 1].map((side) => ({ x: tip.x + Math.cos(back + side * 0.4) * head, y: tip.y + Math.sin(back + side * 0.4) * head }))
  }
  const start = startArrow ? sides(way[0], way[1]).flatMap((side) => [way[0], side]).concat([way[0]]) : []
  const end = endArrow ? sides(way.at(-1), way.at(-2)).flatMap((side) => [side, way.at(-1)]) : []
  const all = [...start, ...way, ...end]
  // Points close together keep corners sharp: the pen smooths a stroke between its points. A long straight way needs them only near its ends.
  const step = Math.max(3, long / 600)
  const out = [[round(all[0].x), round(all[0].y), 0.5]]
  for (const [k, p] of all.entries()) {
    if (!k) continue
    const before = all[k - 1]
    const length = Math.hypot(p.x - before.x, p.y - before.y)
    for (let done = 0; done < length;) {
      done = Math.min(length, done + (done >= 30 && length - done > 60 ? Math.max(step, Math.min(40, length - done - 30)) : step))
      if (length - done < 0.5) done = length
      out.push([round(before.x + ((p.x - before.x) * done) / length), round(before.y + ((p.y - before.y) * done) / length), 0.5])
    }
  }
  return spread(out, STROKE_LIMITS.each)
}
