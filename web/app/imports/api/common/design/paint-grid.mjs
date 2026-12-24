// What a drawing paints over the whole of its box, seen once over in small squares: where it is, where it is cut at a side, and what
// color lies at a place. For a page laid out in another size (refit.mjs). Pure.
import { UNKNOWN, drawingOf, fitted, paintsAt } from './behind.mjs'

const N = 56, grids = new Map(), THIN = Array.from({ length: 64 }, (_, i) => (i + 0.5) / 64), IN = 0.003
const sides = (deep) => ({ left: THIN.map((t) => [deep, t]), right: THIN.map((t) => [1 - deep, t]), top: THIN.map((t) => [t, deep]), bottom: THIN.map((t) => [t, 1 - deep]) })
const EDGE = sides(IN), INSIDE = sides(0.03)
/**
 * { n, at: [row by row, a color, '?' where it is not known, or null], ink: { x, y, width, height } of 1, ends: { left, right, top, bottom } }:
 * what of its box a drawing covers, and at which sides it is cut off in a straight line. Null when it cannot be read.
 */
export function gridOf({ svg, fit = 'meet', align = 'xMidYMid', tokens = {} }, { width, height }) {
  const key = `${fit} ${align} ${Math.round((width / height) * 200)} ${JSON.stringify(tokens)} ${svg}`
  if (!grids.has(key)) { if (grids.size > 60) grids.clear(); grids.set(key, seen({ svg, fit, align }, tokens, { width, height })) }
  return grids.get(key)
}
function seen(art, tokens, box) {
  const { width, height } = box, say = (paint) => (paint === UNKNOWN ? '?' : paint ? tokens?.[paint.name] ?? paint.hex ?? '?' : null)
  const paints = paintsAt(art, box, Array.from({ length: N * N }, (_, i) => [((i % N) + 0.5) / N, (Math.floor(i / N) + 0.5) / N]))
  if (!paints) return null
  const at = paints.map(say), drawing = drawingOf(art.svg), { sx, sy, left, top } = fitted(drawing, art.fit, art.align, box), [vx, vy] = drawing.view
  // (a plate that only touches the side of its box gets much wider a little way in; what is cut there does not)
  const count = (spots) => paintsAt(art, box, spots, { tints: true }).filter(Boolean).length
  const ends = Object.fromEntries(Object.keys(EDGE).map((side) => { const n = count(EDGE[side]); return [side, n > 0 && count(INSIDE[side]) <= n * 2 + 1] }))
  for (const { rings, matrix: [a, b, c, d, e, f], thick, closed, color } of drawing.lines) for (const ring of rings) {
    const half = (thick * Math.sqrt(Math.abs(a * d - b * c)) * Math.min(sx, sy)) / 2, points = ring.map(([x, y]) => [(a * x + c * y + e - vx) * sx + left, (b * x + d * y + f - vy) * sy + top])
    points.forEach(([x, y], i) => {
      const [px, py] = i ? points[i - 1] : closed ? points.at(-1) : [x, y], steps = Math.max(1, Math.ceil(Math.hypot((x - px) / width, (y - py) / height) * N * 1.5))
      for (let k = 0; k <= steps; k += 1) {
        const qx = px + ((x - px) * k) / steps, qy = py + ((y - py) * k) / steps
        if (qx <= width * IN) ends.left = true
        if (qx >= width * (1 - IN)) ends.right = true
        if (qy <= height * IN) ends.top = true
        if (qy >= height * (1 - IN)) ends.bottom = true
        const [c0, c1, r0, r1] = [[qx - half, width], [qx + half, width], [qy - half, height], [qy + half, height]].map(([v, all]) => Math.min(N - 1, Math.max(0, Math.floor((v / all) * N))))
        for (let r = r0; r <= r1; r += 1) for (let q = c0; q <= c1; q += 1) at[r * N + q] ??= say(color)
      }
    })
  }
  const on = at.flatMap((paint, i) => (paint ? [[i % N, Math.floor(i / N)]] : [])), cols = on.map(([x]) => x), rows = on.map(([, y]) => y)
  const x0 = ends.left || !on.length ? 0 : Math.min(...cols) / N, y0 = ends.top || !on.length ? 0 : Math.min(...rows) / N
  const x1 = ends.right || !on.length ? 1 : (Math.max(...cols) + 1) / N, y1 = ends.bottom || !on.length ? 1 : (Math.max(...rows) + 1) / N
  return { n: N, at, ends, ink: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } }
}
/** Whether a drawing may be made wider or higher by itself: a few straight lines and plain areas, a frame or a slant of color. */
export function isPlain(svg) {
  const drawing = drawingOf(svg), all = drawing ? [...drawing.shapes, ...drawing.lines] : []
  return all.length > 0 && all.length <= 6 && all.every(({ rings }) => rings.every((ring) => ring.length <= 6))
}
/** A plain drawing in a box of another shape, its lines `by` as thick: a frame keeps its distance from every edge, the rest is stretched. */
export function stretchedTo({ svg, fit = 'meet', align = 'xMidYMid' }, was, box, by) {
  const drawing = drawingOf(svg), tag = /<svg\b[^>]*>/.exec(svg)?.[0]
  if (!drawing || !/\sviewBox="[^"]*"/.test(tag ?? '')) return null
  const [vx, vy, vw, vh] = drawing.view, { sx } = fitted(drawing, fit, align, was), [w, h] = [box.width / (sx * by), box.height / (sx * by)], round = (n) => Math.round(n * 100) / 100
  const window = tag.replace(/\sviewBox="[^"]*"/, ` viewBox="${[vx, vy, w, h].map(round).join(' ')}"`).replace(/\s(?:width|height)="[^"]*"/g, ''), fine = (n) => Math.round(n * 1e5) / 1e5
  if (/<(?!\/|svg\b|title\b|desc\b|rect\b)[a-z]/i.test(svg) || /\stransform=/.test(svg)) {
    const [kx, ky] = [w / vw, h / vh]
    return { svg: svg.replace(tag, `${window}<g transform="matrix(${fine(kx)} 0 0 ${fine(ky)} ${fine(vx - vx * kx)} ${fine(vy - vy * ky)})">`).replace(/<\/svg>\s*$/, '</g></svg>'), fit: 'meet' }
  }
  // (a short piece stays at the side it is at; a long one reaches as near to both as it did)
  const place = (at, long, start, size, now) => (long > size / 2 ? [at, now - (size - long)] : at + long / 2 < start + size / 2 ? [at, long] : [at + now - size, long])
  const out = svg.replace(tag, window).replace(/<rect\b[^>]*>/g, (rect) => {
    const of = (name) => Number(new RegExp(`\\s${name}="([^"]*)"`).exec(rect)?.[1] ?? 0), [x, wide] = place(of('x'), of('width'), vx, vw, w), [y, high] = place(of('y'), of('height'), vy, vh, h)
    return Object.entries({ x, y, width: wide, height: high }).reduce((all, [name, n]) => all.replace(new RegExp(`\\s${name}="[^"]*"`), '').replace(/^<rect/, `<rect ${name}="${round(n)}"`), rect)
  })
  return { svg: out, fit: 'meet' }
}
