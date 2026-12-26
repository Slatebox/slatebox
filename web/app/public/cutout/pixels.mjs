// What the cut-out does to pixels, before and after the model: the view it looks at, the edge, the color at the edge,
// and the separate parts it found. Pure: runs in the worker and in Node (scripts/cutout.test.mjs).

const MEAN = [0.485, 0.456, 0.406]
const DEV = [0.229, 0.224, 0.225]

/** RGBA pixels of an n x n view → the model's input (one plane for each color). */
export function toInput(rgba, n) {
  const count = n * n
  const out = new Float32Array(3 * count)
  for (let c = 0; c < 3; c++) {
    const plane = c * count
    for (let i = 0; i < count; i++) out[plane + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / DEV[c]
  }
  return out
}

// For each place along one side of the larger picture: the two places it lies between in the smaller, and how far.
function steps(from, to) {
  const a = new Int32Array(to)
  const b = new Int32Array(to)
  const t = new Float32Array(to)
  for (let i = 0; i < to; i++) {
    const at = Math.min(from - 1, Math.max(0, ((i + 0.5) * from) / to - 0.5))
    a[i] = Math.floor(at)
    b[i] = Math.min(from - 1, a[i] + 1)
    t[i] = at - a[i]
  }
  return { a, b, t }
}

/** An n x n map of 0 to 1 → w x h bytes. A nearly empty or nearly full place becomes quite empty or quite full. */
export function toAlpha(map, n, w, h) {
  const out = new Uint8ClampedArray(w * h)
  const x = steps(n, w)
  const y = steps(n, h)
  for (let j = 0, i = 0; j < h; j++) {
    const r0 = y.a[j] * n
    const r1 = y.b[j] * n
    const ty = y.t[j]
    for (let k = 0; k < w; k++, i++) {
      const tx = x.t[k]
      const top = map[r0 + x.a[k]] * (1 - tx) + map[r0 + x.b[k]] * tx
      const low = map[r1 + x.a[k]] * (1 - tx) + map[r1 + x.b[k]] * tx
      out[i] = Math.round(((top * (1 - ty) + low * ty) - 0.02) * (255 / 0.96))
    }
  }
  return out
}

/** What was already clear in the photo stays clear: a place is never more solid than it was. In place. */
export function keepClear(alpha, rgba) {
  for (let i = 0; i < alpha.length; i++) if (rgba[i * 4 + 3] < alpha[i]) alpha[i] = rgba[i * 4 + 3]
  return alpha
}

// The average over a square around each place, by running sums: its cost does not grow with the square.
function blur(src, n, radius) {
  const across = new Float32Array(n * n)
  const out = new Float32Array(n * n)
  for (let j = 0; j < n; j++) {
    const row = j * n
    let sum = 0
    for (let i = 0; i < Math.min(radius, n); i++) sum += src[row + i]
    for (let i = 0; i < n; i++) {
      if (i + radius < n) sum += src[row + i + radius]
      if (i - radius - 1 >= 0) sum -= src[row + i - radius - 1]
      across[row + i] = sum
    }
  }
  const sums = new Float32Array(n)
  for (let j = 0; j < Math.min(radius, n); j++) for (let i = 0; i < n; i++) sums[i] += across[j * n + i]
  for (let j = 0; j < n; j++) {
    if (j + radius < n) for (let i = 0; i < n; i++) sums[i] += across[(j + radius) * n + i]
    if (j - radius - 1 >= 0) for (let i = 0; i < n; i++) sums[i] -= across[(j - radius - 1) * n + i]
    out.set(sums, j * n)
  }
  return out
}

/**
 * The colors of the subject and of the background near each place of the n x n view (sums weighted by the map, divided
 * by the weight). Twice: a wide look first, which takes the background's part out of the mixed places; then a near look
 * at what is left, so a mixed place does not count its own mixture. → { subject, behind }: 3 planes each.
 */
export function nearColors(rgba, map, n) {
  const count = n * n
  const subject = new Float32Array(3 * count)
  const behind = new Float32Array(3 * count)
  const wide = Math.max(3, Math.round(n / 24))
  const near = Math.max(2, Math.round(n / 170))
  const other = map.map((a) => 1 - a)
  const [wideMap, wideOther, nearMap, nearOther] = [blur(map, n, wide), blur(other, n, wide), blur(map, n, near), blur(other, n, near)]
  const one = new Float32Array(count)
  const two = new Float32Array(count)
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < count; i++) {
      one[i] = rgba[i * 4 + c] * map[i]
      two[i] = rgba[i * 4 + c] * other[i]
    }
    const f = blur(one, n, wide)
    const b = blur(two, n, wide)
    for (let i = 0; i < count; i++) {
      const a = map[i]
      f[i] /= wideMap[i] + 1e-3
      b[i] /= wideOther[i] + 1e-3
      const own = f[i] + a * (rgba[i * 4 + c] - a * f[i] - (1 - a) * b[i])
      one[i] = Math.min(255, Math.max(0, own)) * a
      two[i] = b[i] * other[i]
    }
    const nearOne = blur(one, n, near)
    const nearTwo = blur(two, n, near)
    for (let i = 0; i < count; i++) {
      // the wide answer counts for a little, so a place with nothing sure beside it still has one
      subject[c * count + i] = (nearOne[i] + 0.02 * f[i]) / (nearMap[i] + 0.02)
      behind[c * count + i] = (nearTwo[i] + 0.02 * b[i]) / (nearOther[i] + 0.02)
    }
  }
  return { subject, behind }
}

/**
 * At a soft edge (hair, fur, glass) a pixel is part subject and part background. Takes the background's part out of the
 * color, in place, so the cut-out has no rim of the old background. rgba: the w x h photo; alpha: its w x h bytes.
 */
export function cleanEdges(rgba, alpha, w, h, colors, n) {
  const count = n * n
  const x = steps(n, w)
  const y = steps(n, h)
  const { subject, behind } = colors
  for (let j = 0, i = 0; j < h; j++) {
    for (let k = 0; k < w; k++, i++) {
      const v = alpha[i]
      if (v === 0 || v === 255) continue
      const a = v / 255
      const at = (y.t[j] < 0.5 ? y.a[j] : y.b[j]) * n + (x.t[k] < 0.5 ? x.a[k] : x.b[k])
      for (let c = 0; c < 3; c++) {
        const f = subject[c * count + at]
        const b = behind[c * count + at]
        const p = i * 4 + c
        // (the array clamps to 0 to 255)
        rgba[p] = f + a * (rgba[p] - a * f - (1 - a) * b)
      }
    }
  }
  return rgba
}

/** How small the parts' map is, against the model's view. */
export const PART_STEP = 4
/** A part smaller than this share of the picture is a crumb, not a part. */
const PART_LEAST = 0.004

/**
 * The separate things in an n x n map. → { side, labels, parts }: labels is side x side bytes (0: nothing; else the
 * number of the part the place belongs to, soft edges included); parts are the largest first, at most eight:
 * { id, share, x, y, w, h } as fractions of the picture.
 */
export function findParts(map, n) {
  const side = Math.floor(n / PART_STEP)
  const size = side * side
  const strong = new Uint8Array(size)
  const soft = new Uint8Array(size)
  for (let j = 0, i = 0; j < side; j++) {
    for (let k = 0; k < side; k++, i++) {
      let most = 0
      let sum = 0
      for (let dj = 0; dj < PART_STEP; dj++) for (let dk = 0; dk < PART_STEP; dk++) {
        const v = map[(j * PART_STEP + dj) * n + k * PART_STEP + dk]
        sum += v
        if (v > most) most = v
      }
      strong[i] = sum / (PART_STEP * PART_STEP) > 0.4 ? 1 : 0
      soft[i] = most > 0.02 ? 1 : 0
    }
  }
  const mark = new Int32Array(size)
  const queue = new Int32Array(size)
  const found = []
  const around = (i, visit) => {
    const k = i % side
    if (k > 0) visit(i - 1)
    if (k < side - 1) visit(i + 1)
    if (i >= side) visit(i - side)
    if (i < size - side) visit(i + side)
  }
  for (let s = 0; s < size; s++) {
    if (!strong[s] || mark[s]) continue
    const id = found.length + 1
    let head = 0
    let tail = 0
    queue[tail++] = s
    mark[s] = id
    const box = { x0: side, y0: side, x1: 0, y1: 0 }
    while (head < tail) {
      const i = queue[head++]
      const k = i % side
      const j = (i - k) / side
      if (k < box.x0) box.x0 = k
      if (k > box.x1) box.x1 = k
      if (j < box.y0) box.y0 = j
      if (j > box.y1) box.y1 = j
      around(i, (m) => { if (strong[m] && !mark[m]) { mark[m] = id; queue[tail++] = m } })
    }
    found.push({ id, cells: tail, ...box })
  }
  const kept = found.filter((p) => p.cells / size >= PART_LEAST).sort((a, b) => b.cells - a.cells).slice(0, 8)
  const renamed = new Uint8Array(found.length + 1)
  kept.forEach((p, i) => { renamed[p.id] = i + 1 })
  // Everything soft, and every crumb, goes to the part nearest it.
  const labels = new Uint8Array(size)
  let head = 0
  let tail = 0
  for (let i = 0; i < size; i++) if (mark[i] && renamed[mark[i]]) { labels[i] = renamed[mark[i]]; queue[tail++] = i }
  while (head < tail) {
    const i = queue[head++]
    around(i, (m) => { if (!labels[m] && (tail < size)) { labels[m] = labels[i]; queue[tail++] = m } })
  }
  for (let i = 0; i < size; i++) if (!soft[i]) labels[i] = 0
  return {
    side,
    labels,
    parts: kept.map((p, i) => ({ id: i + 1, share: p.cells / size, x: p.x0 / side, y: p.y0 / side, w: (p.x1 - p.x0 + 1) / side, h: (p.y1 - p.y0 + 1) / side })),
  }
}

/** How much of the picture an n x n map keeps, 0 to 1. */
export function share(map) {
  let sum = 0
  for (const v of map) sum += v
  return map.length ? sum / map.length : 0
}
