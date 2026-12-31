// Where one of our drawn things ends: points along its edges, so a hat sits on its top and a ribbon goes round its middle, whatever it is.
import { THINGS } from './bits.mjs'

const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
function matrix(text = '') {
  let m = [1, 0, 0, 1, 0, 0]
  for (const [, what, args] of text.matchAll(/(translate|rotate|scale|matrix)\(([^)]*)\)/g)) {
    const [a, b, x = 0, y = 0, ...rest] = args.split(/[\s,]+/).filter(Boolean).map(Number)
    if (what === 'translate') m = mul(m, [1, 0, 0, 1, a, b ?? 0])
    else if (what === 'scale') m = mul(m, [a, 0, 0, b ?? a, 0, 0])
    else if (what === 'matrix') m = mul(m, [a, b, x, y, ...rest])
    else { const t = (a * Math.PI) / 180, turn = [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0]; m = b === undefined ? mul(m, turn) : mul(mul(mul(m, [1, 0, 0, 1, b, x]), turn), [1, 0, 0, 1, -b, -x]) }
  }
  return m
}
const COUNT = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
function along(d) {
  const parts = d.match(/[a-zA-Z]|-?(?:\d*\.\d+|\d+)(?:e-?\d+)?/g) ?? [], out = []; let i = 0, op = '', x = 0, y = 0, sx = 0, sy = 0
  while (i < parts.length) {
    if (/[a-zA-Z]/.test(parts[i])) op = parts[i++]
    const up = op.toUpperCase(), rel = op !== up, n = parts.slice(i, i + COUNT[up]).map(Number); i += COUNT[up]
    if (up === 'Z') { [x, y] = [sx, sy]; continue }
    const [ox, oy] = [x, y], X = (v) => (rel ? ox + v : v), Y = (v) => (rel ? oy + v : v)
    if (up === 'H') x = X(n[0]); else if (up === 'V') y = Y(n[0]); else [x, y] = [X(n.at(-2)), Y(n.at(-1))]
    if (up === 'M') { [sx, sy] = [x, y]; op = rel ? 'l' : 'L'; out.push([x, y]); continue }
    const [p1, p2] = up === 'C' ? [[X(n[0]), Y(n[1])], [X(n[2]), Y(n[3])]] : up === 'Q' || up === 'S' ? [[X(n[0]), Y(n[1])], [X(n[0]), Y(n[1])]] : [null, null]
    for (let k = 1; k <= 8; k++) {
      const t = k / 8, q = 1 - t
      if (p1 && up === 'C') out.push([q ** 3 * ox + 3 * q * q * t * p1[0] + 3 * q * t * t * p2[0] + t ** 3 * x, q ** 3 * oy + 3 * q * q * t * p1[1] + 3 * q * t * t * p2[1] + t ** 3 * y])
      else if (p1) out.push([q * q * ox + 2 * q * t * p1[0] + t * t * x, q * q * oy + 2 * q * t * p1[1] + t * t * y])
      else if (up === 'A') { const r = Math.max(n[0], Math.hypot(x - ox, y - oy) / 2), dx = x - ox, dy = y - oy, h = Math.hypot(dx, dy) || 1, bulge = (n[4] ? 1 : -1) * (n[3] ? r + Math.sqrt(Math.max(0, r * r - (h * h) / 4)) : r - Math.sqrt(Math.max(0, r * r - (h * h) / 4))), s = Math.sin(Math.PI * t) * bulge; out.push([ox + dx * t + (dy / h) * s, oy + dy * t - (dx / h) * s]) }
      else out.push([ox + (x - ox) * t, oy + (y - oy) * t])
    }
  }
  return out
}
/** Points on the edges of everything the thing is drawn with, in shares of its own width and height. */
export function edges(name) {
  const one = THINGS[name], points = [], stack = [[1, 0, 0, 1, 0, 0]], num = (a, k) => Number(new RegExp(` ${k}="([^"]*)"`).exec(a)?.[1] ?? 0)
  for (const [, close, tag, a, self] of one.marks.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>/g)) {
    if (close) { if (tag === 'g') stack.pop(); continue }
    const m = mul(stack.at(-1), matrix(/ transform="([^"]*)"/.exec(a)?.[1])); if (tag === 'g' && !self) { stack.push(m); continue }
    const ring = (x, y, rx, ry) => Array.from({ length: 24 }, (_, i) => [x + rx * Math.cos((i * Math.PI) / 12), y + ry * Math.sin((i * Math.PI) / 12)])
    const list = tag === 'path' ? along(/ d="([^"]*)"/.exec(a)[1]) : tag === 'circle' ? ring(num(a, 'cx'), num(a, 'cy'), num(a, 'r'), num(a, 'r')) : tag === 'ellipse' ? ring(num(a, 'cx'), num(a, 'cy'), num(a, 'rx'), num(a, 'ry')) : tag === 'rect' ? along(`M${num(a, 'x')} ${num(a, 'y')}h${num(a, 'width')}v${num(a, 'height')}h${-num(a, 'width')}Z`) : []
    for (const [x, y] of list) points.push([(m[0] * x + m[2] * y + m[4]) / one.w, (m[1] * x + m[3] * y + m[5]) / one.h])
  }
  return points
}
/** The top: where it is highest (x), how high (y), and how wide the thing is a little below it (l, r). */
export function crown(name, depth = 0.16) {
  const all = edges(name), y = Math.min(...all.map((q) => q[1])), top = all.filter((q) => q[1] < y + 0.012), near = all.filter((q) => q[1] < y + depth), xs = near.map((q) => q[0]), mid = top.reduce((s, q) => s + q[0], 0) / top.length
  return { x: mid, y, l: Math.min(...xs), r: Math.max(...xs) }
}
/** How far it reaches at a height: [left, right]. */
export const reach = (name, at, tall = 0.06) => { const xs = edges(name).filter((q) => Math.abs(q[1] - at) < tall).map((q) => q[0]); return xs.length ? [Math.min(...xs), Math.max(...xs)] : [0.1, 0.9] }
