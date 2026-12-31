// The lines and curves every drawing of ours is made with, in a file of its own: the ready-made designs (library-designs/kit.mjs)
// and the studio's own shapes (server/design/shapes.mjs) both use them, and a server loads no ready-made design for them. Pure.

export const r1 = (n) => Math.round(n * 10) / 10 + 0
/** A repeatable stream of numbers from 0 to 1: the same drawing every time. */
export const seeded = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
/** Points joined by a smooth curve. */
export function smooth(points, closed = false, tension = 6) {
  const n = points.length
  const at = (i) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))])
  let d = `M${r1(points[0][0])} ${r1(points[0][1])}`
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    d += `C${r1(b[0] + (c[0] - a[0]) / tension)} ${r1(b[1] + (c[1] - a[1]) / tension)} ${r1(c[0] - (e[0] - b[0]) / tension)} ${r1(c[1] - (e[1] - b[1]) / tension)} ${r1(c[0])} ${r1(c[1])}`
  }
  return d + (closed ? 'Z' : '')
}
/** A limb, a tail, a stem: a smooth line through points whose width runs along `widths`, first to last. */
export function taper(points, widths) {
  const n = points.length
  const side = (sign) => points.map(([x, y], i) => {
    const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(n - 1, i + 1)]]
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const long = Math.hypot(dx, dy) || 1
    const at = (i / (n - 1)) * (widths.length - 1)
    const k = Math.min(widths.length - 2, Math.floor(at))
    const half = (widths[k] + (widths[k + 1] - widths[k]) * (at - k)) / 2
    return [x + (-dy / long) * half * sign, y + (dx / long) * half * sign]
  })
  return `${smooth(side(1))}${smooth(side(-1).reverse()).replace('M', 'L')}Z`
}
/** `n` + 1 points evenly along the smooth line through `points`, each [x, y, and the unit across it]: for what sits along a rope or a stem. */
export function along(points, n) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))]
  const fine = []
  for (let i = 0; i < points.length - 1; i++) for (let s = 0; s < 40; s++) {
    const [a, b, c, d, t] = [at(i - 1), at(i), at(i + 1), at(i + 2), s / 40]
    fine.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)))
  }
  fine.push(points.at(-1))
  const run = [0]
  for (let i = 1; i < fine.length; i++) run.push(run[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]))
  return Array.from({ length: n + 1 }, (_, i) => {
    const want = (run.at(-1) * i) / n
    const j = Math.max(1, run.findIndex((v) => v >= want - 1e-6))
    const [p, q] = [fine[j - 1], fine[j]]
    const long = run[j] - run[j - 1] || 1
    const t = (want - run[j - 1]) / long
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, -(q[1] - p[1]) / long, (q[0] - p[0]) / long]
  })
}
/**
 * A palette's brushes. fill('sun') and line('sun', 4) are the attributes that paint a mark with that token,
 * stop('sun', 0.5) a gradient stop. artwork() reads the token names back and stores their colors on the note.
 */
export function brushes(palette) {
  const color = (name) => {
    if (!palette[name]) throw new Error(`starter palette has no ${name}`)
    return palette[name]
  }
  return {
    fill: (name, opacity) => `fill="${color(name)}" data-sb-token-fill="${name}"${opacity === undefined ? '' : ` fill-opacity="${opacity}"`}`,
    line: (name, width, opacity) => `fill="none" stroke="${color(name)}" data-sb-token-stroke="${name}" stroke-width="${r1(width)}" stroke-linecap="round" stroke-linejoin="round"${opacity === undefined ? '' : ` stroke-opacity="${opacity}"`}`,
    stop: (name, offset, opacity = 1) => `<stop offset="${offset}" stop-color="${color(name)}" data-sb-token-stop="${name}"${opacity === 1 ? '' : ` stop-opacity="${opacity}"`}/>`,
  }
}
export const rect = (x, y, w, h, paint, corner = 0) => `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}"${corner ? ` rx="${r1(corner)}"` : ''} ${paint}/>`
export const circle = (x, y, r, paint) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" ${paint}/>`
export const oval = (x, y, rx, ry, paint, turn = 0) => `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(rx)}" ry="${r1(ry)}" ${paint}${turn ? ` transform="rotate(${r1(turn)} ${r1(x)} ${r1(y)})"` : ''}/>`
export const path = (d, paint, more = '') => `<path d="${d}" ${paint}${more}/>`
export const group = (inside, transform, more = '') => `<g${transform ? ` transform="${transform}"` : ''}${more}>${inside}</g>`
/** The point `d` from (x, y), `degrees` clockwise from the right. */
export const polar = (x, y, degrees, d) => [x + Math.cos((degrees * Math.PI) / 180) * d, y + Math.sin((degrees * Math.PI) / 180) * d]
