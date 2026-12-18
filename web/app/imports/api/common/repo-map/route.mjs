// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The lines of a map, laid like a wiring plan: up and down and across, through the gaps between boxes, never over one.
// Lines that leave the same box, or reach the same one, may share a stretch (they read as one trunk); lines that have
// nothing to do with each other, or say another thing, keep a track apart, so no line can be taken for another. The shortest way with the
// fewest corners and crossings wins. Pure and deterministic. (On the slate the canvas lays its own lines, live.)

const COST = Object.freeze({ bend: 34, cross: 26, shared: 90, sharedLength: 4, port: 10, taken: 70, title: 200, strip: 60, edge: 2 })
const CLEAR = 9
const STUB = 17
const PORTS = [0.5, 0.36, 0.64, 0.22, 0.78]
const TRACKS = [STUB, 27, 38]
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]

const uniq = (list, gap, keep) => {
  const sorted = [...new Set(list.map((v) => Math.round(v)))].sort((a, b) => a - b)
  const out = []
  for (const v of sorted) {
    if (out.length && v - out[out.length - 1] < gap && !keep.has(v)) continue
    if (out.length && v - out[out.length - 1] < gap && !keep.has(out[out.length - 1])) out.pop()
    out.push(v)
  }
  return out
}

function heap() {
  const a = []
  return {
    get size() { return a.length },
    push(v) {
      let i = a.push(v) - 1
      while (i) {
        const p = (i - 1) >> 1
        if (a[p][0] <= a[i][0]) break
        ;[a[p], a[i]] = [a[i], a[p]]
        i = p
      }
    },
    pop() {
      const top = a[0]
      const last = a.pop()
      if (a.length) {
        a[0] = last
        for (let i = 0; ;) {
          const l = 2 * i + 1
          const m = l + 1 < a.length && a[l + 1][0] < a[l][0] ? l + 1 : l
          if (l >= a.length || a[i][0] <= a[m][0]) break
          ;[a[m], a[i]] = [a[i], a[m]]
          i = m
        }
      }
      return top
    },
  }
}

/** lines: [{ from, to, kind }], boxes: Map id → box, strips and titles: boxes a line passes only when it must, frames: their edges. → a list of points for each line */
export function routeAll(lines, boxes, { strips = [], titles = [], frames = [] } = {}) {
  const all = [...boxes.values()]
  const used = new Set(lines.flatMap((l) => [l.from, l.to]))
  const keepX = new Set()
  const keepY = new Set()
  const xs = []
  const ys = []
  for (const [id, b] of boxes) {
    for (const o of TRACKS) {
      xs.push(b.x - o, b.x + b.width + o)
      ys.push(b.y - o, b.y + b.height + o)
    }
    for (const v of [b.x - STUB, b.x + b.width + STUB]) keepX.add(Math.round(v))
    for (const v of [b.y - STUB, b.y + b.height + STUB]) keepY.add(Math.round(v))
    if (!used.has(id)) continue
    for (const p of PORTS) {
      keepX.add(Math.round(b.x + b.width * p))
      keepY.add(Math.round(b.y + b.height * p))
    }
  }
  const X = uniq([...xs, ...keepX], 8, keepX)
  const Y = uniq([...ys, ...keepY], 8, keepY)
  const W = X.length
  const H = Y.length
  const ix = new Map(X.map((v, i) => [v, i]))
  const iy = new Map(Y.map((v, i) => [v, i]))
  const blocked = new Uint8Array(W * H)
  const slow = new Uint16Array(W * H)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const at = j * W + i
    if (all.some((b) => X[i] > b.x - CLEAR && X[i] < b.x + b.width + CLEAR && Y[j] > b.y - CLEAR && Y[j] < b.y + b.height + CLEAR)) blocked[at] = 1
    if (titles.some((b) => X[i] > b.x && X[i] < b.x + b.width && Y[j] > b.y && Y[j] < b.y + b.height)) slow[at] += COST.title
    if (strips.some((b) => X[i] > b.x && X[i] < b.x + b.width && Y[j] > b.y && Y[j] < b.y + b.height)) slow[at] += COST.strip
  }
  // a step between neighbors may jump a box thinner than the grid there: checked by its middle too
  const over = (x1, y1, x2, y2) => all.some((b) => Math.max(x1, x2) > b.x - CLEAR + 1 && Math.min(x1, x2) < b.x + b.width + CLEAR - 1 && Math.max(y1, y2) > b.y - CLEAR + 1 && Math.min(y1, y2) < b.y + b.height + CLEAR - 1)
  const hugs = (x1, y1, x2, y2) => frames.some((f) => (x1 === x2 ? (Math.abs(x1 - f.x) < 6 || Math.abs(x1 - f.x - f.width) < 6) && Math.max(y1, y2) > f.y && Math.min(y1, y2) < f.y + f.height : (Math.abs(y1 - f.y) < 6 || Math.abs(y1 - f.y - f.height) < 6) && Math.max(x1, x2) > f.x && Math.min(x1, x2) < f.x + f.width))
  const taken = new Map()
  const note = (key, l) => (taken.get(key) || taken.set(key, []).get(key)).push(l)
  const strange = (key, l) => (taken.get(key) || []).some((o) => (o.from !== l.from && o.to !== l.to) || o.kind !== l.kind)
  const portsOf = (id, l, start) => {
    const b = boxes.get(id)
    const out = []
    PORTS.forEach((p, rank) => {
      const px = Math.round(b.x + b.width * p)
      const py = Math.round(b.y + b.height * p)
      for (const [dir, x, y, gx, gy] of [[0, px, b.y, px, b.y - STUB], [2, px, b.y + b.height, px, b.y + b.height + STUB], [1, b.x + b.width, py, b.x + b.width + STUB, py], [3, b.x, py, b.x - STUB, py]]) {
        const i = ix.get(Math.round(gx))
        const j = iy.get(Math.round(gy))
        if (i === undefined || j === undefined || blocked[j * W + i]) continue
        const key = `p${id}|${dir}|${rank}`
        // a side's port is for lines going out or for lines coming in, not both
        const bad = (taken.get(key) || []).some((o) => (start ? o.from !== l.from : o.to !== l.to))
        out.push({ key, dir, at: j * W + i, edge: [x, y], cost: rank * COST.port + (bad ? COST.taken : 0) })
      }
    })
    return out
  }
  const out = new Map()
  const size = (l) => {
    const a = boxes.get(l.from)
    const b = boxes.get(l.to)
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
  }
  for (const l of [...lines].sort((a, b) => size(a) - size(b) || (a.from + a.to < b.from + b.to ? -1 : 1))) {
    const goals = new Map()
    for (const p of portsOf(l.to, l, false)) if (!goals.has(p.at) || goals.get(p.at).cost > p.cost) goals.set(p.at, p)
    const t = boxes.get(l.to)
    const guess = (at) => {
      const x = X[at % W]
      const y = Y[(at / W) | 0]
      return Math.max(0, t.x - STUB - x, x - t.x - t.width - STUB) + Math.max(0, t.y - STUB - y, y - t.y - t.height - STUB)
    }
    const best = new Float64Array(W * H * 4).fill(Infinity)
    const from = new Int32Array(W * H * 4).fill(-1)
    const first = new Map()
    const open = heap()
    for (const p of portsOf(l.from, l, true)) {
      const s = p.at * 4 + p.dir
      if (p.cost < best[s]) {
        best[s] = p.cost
        first.set(s, p)
        open.push([p.cost + guess(p.at), s, p.cost])
      }
    }
    let end = null
    let endCost = Infinity
    while (open.size) {
      const [f, s, g] = open.pop()
      if (f >= endCost) break
      if (g > best[s]) continue
      const at = (s / 4) | 0
      const dir = s % 4
      const goal = goals.get(at)
      if (goal) {
        const total = g + goal.cost + ((goal.dir + 2) % 4 === dir ? 0 : goal.dir === dir ? 400 : COST.bend)
        if (total < endCost) {
          endCost = total
          end = { s, goal }
        }
      }
      const i = at % W
      const j = (at / W) | 0
      for (let d = 0; d < 4; d++) {
        if (d === (dir + 2) % 4) continue
        const ni = i + DIRS[d][0]
        const nj = j + DIRS[d][1]
        if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue
        const n = nj * W + ni
        if (blocked[n] || over(X[i], Y[j], X[ni], Y[nj])) continue
        const len = Math.abs(X[ni] - X[i]) + Math.abs(Y[nj] - Y[j])
        const key = at < n ? `${at}|${n}` : `${n}|${at}`
        let c = g + len + (d === dir ? 0 : COST.bend) + slow[n]
        if (strange(key, l)) c += COST.shared + len * COST.sharedLength
        if (d === dir && strange(`x${at}|${(d + 1) % 2}`, l)) c += COST.cross
        if (frames.length && hugs(X[i], Y[j], X[ni], Y[nj])) c += len * COST.edge
        const ns = n * 4 + d
        if (c < best[ns] - 1e-9) {
          best[ns] = c
          from[ns] = s
          open.push([c + guess(n), ns, c])
        }
      }
    }
    if (!end) continue
    const chain = []
    for (let s = end.s; s >= 0; s = from[s]) chain.push(s)
    chain.reverse()
    const start = first.get(chain[0])
    note(start.key, l)
    note(end.goal.key, l)
    const nodes = chain.map((s) => (s / 4) | 0)
    nodes.forEach((n, i) => {
      if (!i) return
      const p = nodes[i - 1]
      note(p < n ? `${p}|${n}` : `${n}|${p}`, l)
      const way = Math.abs(p - n) === 1 ? 1 : 0
      note(`x${p}|${way}`, l)
      note(`x${n}|${way}`, l)
    })
    const points = [start.edge, ...nodes.map((n) => [X[n % W], Y[(n / W) | 0]]), end.goal.edge]
    // corners only
    out.set(l, points.filter((p, i) => !i || i === points.length - 1 || !((points[i - 1][0] === p[0] && p[0] === points[i + 1][0]) || (points[i - 1][1] === p[1] && p[1] === points[i + 1][1]))))
  }
  return lines.map((l) => out.get(l) || null)
}
