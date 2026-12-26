// Whether two drawings look the same at a glance, told by code: what each paints is seen in small squares (paint-grid.mjs), its
// plain ground left out, and laid over the other as it stands, at the same size, and as in a mirror. A choice that is
// nearly the drawing it would replace is no choice, so none is offered (server/design/swap-runs.mjs). Pure.
import { gridOf } from './paint-grid.mjs'

/** From this on, two drawings are one to somebody who looks at both. Set on pairs of our own art (scripts/swap.test.mjs). */
export const TOO_ALIKE = 0.6
const M = 32

/** What a drawing shows, without a ground of one color that fills its whole box. */
function figure(art, box) {
  const grid = gridOf(art, box)
  if (!grid) return null
  const { n, at } = grid, corners = [at[0], at[n - 1], at[n * (n - 1)], at[n * n - 1]]
  const ground = corners[0] && corners.every((color) => color === corners[0]) ? corners[0] : null
  const cells = ground ? at.map((color) => (color === ground ? null : color)) : at
  const on = cells.flatMap((color, i) => (color ? [[i % n, Math.floor(i / n)]] : []))
  if (!on.length) return null
  const xs = on.map(([x]) => x), ys = on.map(([, y]) => y), [x0, y0] = [Math.min(...xs), Math.min(...ys)]
  return { n, cells, x: x0, y: y0, width: Math.max(...xs) - x0 + 1, height: Math.max(...ys) - y0 + 1 }
}
/** A part of it, read in M by M squares. */
const read = ({ n, cells }, { x, y, width, height }) => Array.from({ length: M * M }, (_, i) => cells[Math.min(n - 1, Math.floor(y + (((Math.floor(i / M)) + 0.5) / M) * height)) * n + Math.min(n - 1, Math.floor(x + (((i % M) + 0.5) / M) * width))])
const mirrored = (cells) => cells.map((_, i) => cells[Math.floor(i / M) * M + (M - 1 - (i % M))])
/**
 * How much of what either paints, the other paints there too, area on area: a color stands for whichever color of the other
 * it lies on most, so the same drawing in other colors is still the same drawing.
 */
function over(a, b) {
  const pairs = new Map()
  let either = 0
  for (let i = 0; i < a.length; i += 1) if (a[i] || b[i]) {
    either += 1
    if (a[i] && b[i]) { const key = `${a[i]} ${b[i]}`; pairs.set(key, (pairs.get(key) ?? 0) + 1) }
  }
  if (!either) return 1
  const most = (side) => {
    const best = new Map()
    for (const [key, count] of pairs) { const color = key.split(' ')[side]; best.set(color, Math.max(best.get(color) ?? 0, count)) }
    return [...best.values()].reduce((all, count) => all + count, 0)
  }
  return Math.min(most(0), most(1)) / either
}

/**
 * 0 (nothing alike) to 1 (the same picture). a, b: { svg, fit?, align?, tokens? }; box: { width, height } of the place both go.
 * A close look at the same thing is another picture, so what is drawn at the same size is compared only when they are
 * about as large. Null when one of them cannot be read.
 */
export function alike(a, b, box) {
  const [p, q] = [figure(a, box), figure(b, box)]
  if (!p || !q) return null
  const whole = { x: 0, y: 0, width: p.n, height: p.n }, [pw, qw] = [read(p, whole), read(q, whole)]
  const sizes = (p.width * p.height) / (q.width * q.height), tall = p.width / p.height / (q.width / q.height), near = (n, by) => n < by && n > 1 / by
  const same = near(sizes, 2) && near(tall, 1.5) ? [read(p, p), read(q, q)] : null
  return Math.max(...[[pw, qw], ...(same ? [same] : [])].flatMap(([one, two]) => [over(one, two), over(one, mirrored(two))]))
}

/** Whether a drawing is too near one of the others to be offered beside them. */
export const tooAlike = (art, others, box) => others.some((other) => (alike(art, other, box) ?? 0) >= TOO_ALIKE)
