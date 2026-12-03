// Lines as drawn (2026-12-03): what a slate's connectors look like on the canvas, read from the rendered SVG,
// not from the stored note positions. arch-proof's old "lines through boxes" drew a straight segment from
// centre to centre, so it could not see the orthogonal router (vendor utils/orthoRoute.js) at all: a routed
// line that goes around a box counted as crossing it, and a routed line that cut a box was never seen.
//
// collectRouted runs in the page (page.evaluate(collectRouted)): every connector path ([data-connection-id],
// with its two notes' ids) sampled along its length into a polyline, every note's box, and every line label's
// box, all in screen pixels (each element's own getScreenCTM, so pan, zoom and nesting cannot skew it).
// routedReport (plain data, also in node) counts:
//  - lineThroughBox: a line's drawn path entering a note that is not one of its two ends (nor a frame around
//    an end, nor a picture inside an end). Inset `inset` px, so running along an edge is not a crossing;
//  - labelOverBox: a label's chip over any note;
//  - labelOverPort: a label's chip over a line's end (where it meets its note), its own or another's;
//  - labelOverLabel: two labels' chips over each other;
//  - endsOff: a line whose ends are not on its notes' boxes, give or take an arrowhead (24 slate units): the
//    reading is off, and nothing else can be trusted.
// A straight line (lineType "straight", or a path of one straight segment; never a curve) is kept apart: the router draws one only
// where elbows would cut a box, so it is an allowed fallback when it cuts one too. MIT.

/** In the page: the drawn lines, the notes and the labels (screen px). Needs window.slate.v2 (the engine). */
export function collectRouted() {
  const v2 = window.slate?.v2
  const toScreen = (el, x, y) => {
    const m = el.getScreenCTM()
    const p = new DOMPoint(x, y).matrixTransform(m)
    return { x: p.x, y: p.y }
  }
  const rectOf = (el, b) => {
    const a = toScreen(el, b.x, b.y)
    const c = toScreen(el, b.x + b.width, b.y + b.height)
    return { x: Math.min(a.x, c.x), y: Math.min(a.y, c.y), width: Math.abs(c.x - a.x), height: Math.abs(c.y - a.y) }
  }
  const nodes = v2?.getAllNodes?.() ?? v2?.nodes?.allNodes ?? []
  const boxes = []
  for (const n of nodes) {
    const g = n.svgGroup?.node
    const o = n.options || {}
    if (!g || !(o.width > 0) || !(o.height > 0)) continue
    // the note's box: its options rectangle in the coordinates of the group the notes are drawn in
    const parent = g.parentNode
    const r = parent?.getScreenCTM ? rectOf(parent, { x: o.x, y: o.y, width: o.width, height: o.height }) : null
    if (!r) continue
    boxes.push({ id: o.id, ...r, area: o.width * o.height, text: String(o.text || '').split('\n')[0].slice(0, 40), image: Boolean(o.image) })
  }
  const lines = []
  const labels = []
  const seen = new Set()
  for (const path of document.querySelectorAll('path[data-connection-id]')) {
    const id = path.getAttribute('data-connection-id')
    if (seen.has(id)) continue
    seen.add(id)
    let total = 0
    try { total = path.getTotalLength() } catch { total = 0 }
    if (!(total > 0)) continue
    const steps = Math.max(2, Math.ceil(total / 3))
    const points = []
    for (let i = 0; i <= steps; i++) {
      const p = path.getPointAtLength((total * i) / steps)
      points.push(toScreen(path, p.x, p.y))
    }
    const d = path.getAttribute('d') || ''
    const commands = (d.match(/[a-zA-Z]/g) || []).length
    lines.push({ id, source: path.getAttribute('data-source-node-id'), target: path.getAttribute('data-target-node-id'), d: d.slice(0, 400), commands, points })
  }
  // labels: the engine's connection objects (the chip behind the words, else the words); a connection is
  // listed by both its notes, so each once
  const labelled = new Set()
  for (const n of nodes) {
    for (const c of n.getConnections?.() ?? []) {
      if (labelled.has(c.id)) continue
      labelled.add(c.id)
      const con = c.connectable
      const el = (con?.labelBg ?? con?.label)?.node
      if (!el || !con?.labelText) continue
      const lineType = c.lineType ?? con?.options?.lineType ?? null
      const line = lines.find((l) => l.id === c.id)
      if (line && lineType) line.lineType = lineType
      try {
        const r = rectOf(el, el.getBBox())
        if (r.width > 0) labels.push({ lineId: c.id, text: String(con.labelText).slice(0, 40), ...r })
      } catch { /* not drawn */ }
    }
  }
  // the line type for lines whose label pass did not set it
  for (const n of nodes) for (const c of n.getConnections?.() ?? []) {
    const line = lines.find((l) => l.id === c.id)
    if (line && !line.lineType) line.lineType = c.lineType ?? c.connectable?.options?.lineType ?? null
  }
  // slate units to screen px (an arrowhead's length is in slate units: a line ends that far short of its note)
  const any = nodes.find((n) => n.svgGroup?.node?.parentNode?.getScreenCTM)
  const m = any?.svgGroup.node.parentNode.getScreenCTM()
  const scale = m ? Math.hypot(m.a, m.b) : 1
  return { lines, boxes, labels, scale, at: location.pathname }
}

const ONE_SEGMENT = /^\s*M[^A-Za-z]*L[^A-Za-z]*$/i
const inside = (p, b, inset = 0) => p.x > b.x + inset && p.x < b.x + b.width - inset && p.y > b.y + inset && p.y < b.y + b.height - inset
const overlap = (a, b, inset = 0) => a.x + inset < b.x + b.width && b.x + inset < a.x + a.width && a.y + inset < b.y + b.height && b.y + inset < a.y + a.height
const contains = (outer, inner) => outer.x <= inner.x + 0.5 && outer.y <= inner.y + 0.5 && outer.x + outer.width >= inner.x + inner.width - 0.5 && outer.y + outer.height >= inner.y + inner.height - 0.5
const distToBox = (p, b) => {
  const dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.width))
  const dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.height))
  return Math.hypot(dx, dy)
}

/** Whether segment a→b passes through the inside of box (inset px in from each edge). */
export function segmentThroughBox(a, b, box, inset = 2) {
  const x0 = box.x + inset
  const y0 = box.y + inset
  const x1 = box.x + box.width - inset
  const y1 = box.y + box.height - inset
  if (x1 <= x0 || y1 <= y0) return false
  // Liang-Barsky clip: any part of the segment strictly inside the inset box
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  for (const [p, q] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dy, a.y - y0], [dy, y1 - a.y]]) {
    if (p === 0) { if (q <= 0) return false; continue }
    const t = q / p
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t } else { if (t < t0) return false; if (t < t1) t1 = t }
  }
  return t1 - t0 > 1e-6
}

/**
 * The counts for one slate's reading (collectRouted's answer). `bigArea`: a note at least this large (its
 * own size, `area`, in slate units; else its box in px²) is a frame or a background, never an obstacle (the
 * old harness's rule, kept so the numbers compare).
 */
export function routedReport({ lines = [], boxes = [], labels = [], scale = 1 } = {}, { inset = 2, portRadius = 6, endSlack = 4 + 24 * scale, bigArea = Infinity } = {}) {
  const byId = new Map(boxes.map((b) => [b.id, b]))
  const lineThroughBox = []
  const fallbackThroughBox = []
  const endsOff = []
  for (const line of lines) {
    const pts = line.points || []
    if (pts.length < 2) continue
    const s = byId.get(line.source)
    const t = byId.get(line.target)
    const first = pts[0]
    const last = pts[pts.length - 1]
    // each end on one of its notes (the engine may draw a line either way round)
    const onEnds = s && t && ((distToBox(first, s) <= endSlack && distToBox(last, t) <= endSlack) || (distToBox(first, t) <= endSlack && distToBox(last, s) <= endSlack))
    if (!onEnds) endsOff.push({ line: line.id, source: line.source, target: line.target })
    // a fallback is a straight line: drawn straight on purpose, or one straight segment (M then one L). A curve
    // is never one, though its path is two commands too (M, C): a curve through a note is a line through it.
    const curved = line.lineType === 'curved' || line.lineType === 'bezier'
    const straight = line.lineType === 'straight' || line.lineType === 'linear' ||
      (!curved && (line.d != null ? ONE_SEGMENT.test(line.d) : (line.commands ?? 3) <= 2))
    for (const box of boxes) {
      if (box.id === line.source || box.id === line.target) continue
      if ((box.area ?? box.width * box.height) >= bigArea) continue
      // a frame around an end, or a picture or badge inside one, is part of that end
      if ((s && (contains(box, s) || contains(s, box))) || (t && (contains(box, t) || contains(t, box)))) continue
      let hit = false
      for (let i = 1; i < pts.length && !hit; i++) hit = segmentThroughBox(pts[i - 1], pts[i], box, inset)
      if (hit) (straight ? fallbackThroughBox : lineThroughBox).push({ line: line.id, box: box.id, boxText: box.text, lineType: line.lineType ?? null })
    }
  }
  const ports = lines.flatMap((l) => (l.points?.length ? [{ line: l.id, ...l.points[0] }, { line: l.id, ...l.points[l.points.length - 1] }] : []))
  const labelOverBox = []
  const labelOverPort = []
  const labelOverLabel = []
  for (const label of labels) {
    for (const box of boxes) {
      if ((box.area ?? box.width * box.height) >= bigArea) continue
      if (overlap(label, box, 1)) labelOverBox.push({ label: label.text, line: label.lineId, box: box.id, boxText: box.text })
    }
    for (const p of ports) {
      if (distToBox(p, label) <= portRadius) labelOverPort.push({ label: label.text, line: label.lineId, portOf: p.line })
    }
  }
  for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
    if (overlap(labels[i], labels[j], 1)) labelOverLabel.push({ a: labels[i].text, b: labels[j].text })
  }
  return {
    lines: lines.length,
    boxes: boxes.length,
    labels: labels.length,
    endsOff: endsOff.length,
    lineThroughBox: lineThroughBox.length,
    fallbackThroughBox: fallbackThroughBox.length,
    labelOverBox: labelOverBox.length,
    labelOverPort: labelOverPort.length,
    labelOverLabel: labelOverLabel.length,
    details: { lineThroughBox, fallbackThroughBox, labelOverBox, labelOverPort, labelOverLabel, endsOff },
  }
}
