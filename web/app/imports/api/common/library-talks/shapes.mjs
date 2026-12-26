// Outlines for the 3D talks (this folder): each returns the path of one closed shape in the slate's own units, or the
// points of one. Our own arithmetic, no library: a talk's shapes are drawn with these and with paths written by hand.
//   poly circ hole holePoly cap petals gear smooth band   → a path ('M…Z'); hole and holePoly run the other way round
//   ngon starPts blobPts rot rect along                   → points [[x, y], …]
export const r1 = v => Math.round(v * 10) / 10
export const TAU = Math.PI * 2
export const poly = pts => 'M' + pts.map(p => p.map(r1).join(' ')).join('L') + 'Z'
export const circ = (cx, cy, r, ry = r) => `M${r1(cx + r)} ${r1(cy)}A${r} ${ry} 0 1 1 ${r1(cx - r)} ${r1(cy)}A${r} ${ry} 0 1 1 ${r1(cx + r)} ${r1(cy)}Z`
export const hole = (cx, cy, r) => `M${r1(cx + r)} ${r1(cy)}A${r} ${r} 0 1 0 ${r1(cx - r)} ${r1(cy)}A${r} ${r} 0 1 0 ${r1(cx + r)} ${r1(cy)}Z`
export const holePoly = pts => poly([...pts].reverse())
export const ngon = (cx, cy, r, n, a = -90) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((a + i * 360 / n) * Math.PI / 180), cy + r * Math.sin((a + i * 360 / n) * Math.PI / 180)])
export const starPts = (cx, cy, r, r2, n, a = -90) => Array.from({ length: n * 2 }, (_, i) => { const q = i % 2 ? r2 : r, t = (a + i * 180 / n) * Math.PI / 180; return [cx + q * Math.cos(t), cy + q * Math.sin(t)]; })
export const smooth = (pts, k = 1 / 6) => { const n = pts.length, at = i => pts[(i + n) % n]; let d = 'M' + at(0).map(r1).join(' '); for (let i = 0; i < n; i++) { const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; d += 'C' + [b[0] + (c[0] - a[0]) * k, b[1] + (c[1] - a[1]) * k, c[0] - (e[0] - b[0]) * k, c[1] - (e[1] - b[1]) * k, c[0], c[1]].map(r1).join(' '); } return d + 'Z'; }
export const rand = seed => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
export const blobPts = (cx, cy, rx, ry, seed = 7, wob = .14, n = 12) => { const f = rand(seed * 7919 + 13), ph = [f() * TAU, f() * TAU, f() * TAU]; return Array.from({ length: n }, (_, i) => { const t = i / n * TAU, m = 1 + wob * (Math.sin(2 * t + ph[0]) * .6 + Math.sin(3 * t + ph[1]) * .5 + Math.sin(5 * t + ph[2]) * .25); return [cx + rx * m * Math.cos(t), cy + ry * m * Math.sin(t)]; }); }
export const petals = (cx, cy, r, n, inner = .42, fat = 1, a0 = -90) => { let d = ''; for (let i = 0; i < n; i++) { const t = k => (a0 + (i + k) * 360 / n) * Math.PI / 180, p = (q, k) => [cx + q * Math.cos(t(k)), cy + q * Math.sin(t(k))]; const a = p(r * inner, -.5), b = p(r * inner, .5), c1 = p(r * 1.12, -.42 * fat), c2 = p(r * 1.12, .42 * fat); d += (i ? '' : 'M' + a.map(r1).join(' ')) + 'C' + [...c1, ...c2, ...b].map(r1).join(' '); } return d + 'Z'; }
export const gear = (cx, cy, r, n, depth = .16) => poly(Array.from({ length: n * 4 }, (_, i) => { const t = (i / (n * 4)) * TAU, q = i % 4 < 2 ? r : r * (1 - depth); return [cx + q * Math.cos(t), cy + q * Math.sin(t)]; }))
export const cap = (x, y, w, h) => { const r = Math.min(w, h) / 2; return w > h ? `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z` : `M${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + w} ${y + r}Z`; }
export const rot = (pts, cx, cy, deg) => pts.map(([x, y]) => { const t = deg * Math.PI / 180; return [cx + (x - cx) * Math.cos(t) - (y - cy) * Math.sin(t), cy + (x - cx) * Math.sin(t) + (y - cy) * Math.cos(t)]; })
export const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
export const band = (pts, w, soft = false) => { const L = [], R = []; pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, q = Array.isArray(w) ? w[i] : w; L.push([p[0] + nx * q / 2, p[1] + ny * q / 2]); R.unshift([p[0] - nx * q / 2, p[1] - ny * q / 2]); }); return soft ? smooth([...L, ...R]) : poly([...L, ...R]); }
export const along = (pts, step = 12) => { const out = [], n = pts.length, at = i => pts[Math.max(0, Math.min(n - 1, i))]; for (let i = 0; i < n - 1; i++) for (let k = 0; k < step; k++) { const t = k / step, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; out.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); } out.push(pts[n - 1]); return out; }

const NUMBER = /-?\d*\.?\d+(?:e-?\d+)?/gi
/** The box [x, y, right, bottom] of a path drawn with M L H V C A Z, along its curves. */
export const pathBox = (d) => {
  const at = [[], []]
  let [x, y, sx, sy] = [0, 0, 0, 0]
  for (const [, letter, rest] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const n = (rest.match(NUMBER) || []).map(Number)
    const put = (a, b) => { at[0].push(a); at[1].push(b); x = a; y = b }
    if (letter === 'M' || letter === 'L') for (let i = 0; i < n.length; i += 2) { put(n[i], n[i + 1]); if (letter === 'M' && !i) [sx, sy] = [x, y] }
    else if (letter === 'H') n.forEach((v) => put(v, y))
    else if (letter === 'V') n.forEach((v) => put(x, v))
    else if (letter === 'C') for (let i = 0; i < n.length; i += 6) {
      const p = [x, y, ...n.slice(i, i + 6)]
      for (let k = 1; k <= 24; k += 1) { const t = k / 24, u = 1 - t, of = (j) => u ** 3 * p[j] + 3 * u * u * t * p[j + 2] + 3 * u * t * t * p[j + 4] + t ** 3 * p[j + 6]; at[0].push(of(0)); at[1].push(of(1)) }
      x = p[6]; y = p[7]
    } else if (letter === 'A') for (let i = 0; i < n.length; i += 7) arc(at, [x, y], n.slice(i, i + 7), put)
    else if (letter === 'Z') [x, y] = [sx, sy]
    else throw new Error(`a presentation's outlines use M L H V C A Z, not ${letter}`)
  }
  return [Math.min(...at[0]), Math.min(...at[1]), Math.max(...at[0]), Math.max(...at[1])]
}
/** The points of an arc with no turned axis (the only kind drawn here). */
function arc(at, [x0, y0], [rx0, ry0, , large, sweep, x1, y1], put) {
  const [hx, hy] = [(x0 - x1) / 2, (y0 - y1) / 2]
  const grow = Math.max(1, Math.sqrt((hx / rx0) ** 2 + (hy / ry0) ** 2))
  const [rx, ry] = [rx0 * grow, ry0 * grow]
  const most = Math.max(0, (rx * ry) ** 2 - (rx * hy) ** 2 - (ry * hx) ** 2) / ((rx * hy) ** 2 + (ry * hx) ** 2 || 1)
  const s = (large === sweep ? -1 : 1) * Math.sqrt(most)
  const [cx, cy] = [(s * rx * hy) / ry + (x0 + x1) / 2, (-s * ry * hx) / rx + (y0 + y1) / 2]
  const from = Math.atan2((y0 - cy) / ry, (x0 - cx) / rx)
  let turn = Math.atan2((y1 - cy) / ry, (x1 - cx) / rx) - from
  if (sweep && turn < 0) turn += 2 * Math.PI
  if (!sweep && turn > 0) turn -= 2 * Math.PI
  for (let k = 1; k < 48; k += 1) { const t = from + (turn * k) / 48; at[0].push(cx + rx * Math.cos(t)); at[1].push(cy + ry * Math.sin(t)) }
  put(x1, y1)
}
