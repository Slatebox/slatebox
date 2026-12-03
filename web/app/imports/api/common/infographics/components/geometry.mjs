// Infographic geometry (owner AppA, A1): the outlines section kinds draw as custom note shapes,
// and the exact numbers behind them. Pure: no engine import.
//
// The engine stores a custom outline normalized to its own bounds and stretches it over the note
// (slateboxjs shapes normalizeShapePath), so every outline here is built in local coordinates whose
// bounds start at 0,0, and the note that carries it is placed at exactly those bounds. Then what the
// canvas draws is the outline as computed, with no stretch: a ring's sweep stays share x 360.
//
// Engine limits an outline must keep (slateboxjs shapes SHAPE_LIMITS): a side at least 5% of the
// other, the fill at least 8% of the bounds, closed sub-paths. A note is at least 20 x 20.

/** The engine's smallest note side (operations keys/node.ts width and height). */
export const MIN_NOTE = 20
/** The engine's smallest side ratio for a custom outline (SHAPE_LIMITS.minSideRatio), with room. */
export const MIN_SIDE_RATIO = 0.06

const num = (n) => {
  const r = Math.round(n * 100) / 100
  return Object.is(r, -0) ? '0' : String(r)
}
const rad = (deg) => (deg * Math.PI) / 180

/** A point on a circle; angle in degrees clockwise from twelve o'clock. */
export function polar(cx, cy, radius, angle) {
  return [cx + radius * Math.sin(rad(angle)), cy - radius * Math.cos(rad(angle))]
}

/**
 * A rectangle w x h with corner radius r on the corners flagged [topLeft, topRight, bottomRight,
 * bottomLeft]; local coordinates, bounds 0,0,w,h.
 */
export function roundedRectPath(w, h, r, corners = [true, true, true, true]) {
  const R = Math.max(0, Math.min(r, w / 2, h / 2))
  const [tl, tr, br, bl] = corners.map((c) => (c ? R : 0))
  const arc = (rr, x, y) => (rr ? ` A ${num(rr)} ${num(rr)} 0 0 1 ${num(x)} ${num(y)}` : ` L ${num(x)} ${num(y)}`)
  return [
    `M ${num(tl)} 0`,
    ` H ${num(w - tr)}`,
    arc(tr, w, tr),
    ` V ${num(h - br)}`,
    arc(br, w - br, h),
    ` H ${num(bl)}`,
    arc(bl, 0, h - bl),
    ` V ${num(tl)}`,
    arc(tl, tl, 0),
    ' Z',
  ].join('')
}

/** A full ring (two circles, evenodd), local coordinates, bounds 0,0,2R,2R. */
export function annulusPath(R, r) {
  const circle = (radius) => {
    const c = R
    return `M ${num(c)} ${num(c - radius)} A ${num(radius)} ${num(radius)} 0 1 1 ${num(c)} ${num(c + radius)} A ${num(radius)} ${num(radius)} 0 1 1 ${num(c)} ${num(c - radius)} Z`
  }
  return `${circle(R)} ${circle(r)}`
}

/**
 * A ring's arc: the share of the ring from twelve o'clock, clockwise, with round ends that stay
 * inside the sweep (the cap angle is taken off each end of the band and given back as the cap), so
 * the drawn arc covers exactly `sweep` degrees along the ring's middle line.
 * → { d, box: { x, y, w, h } in the ring's coordinates (centre R,R), sweep, capped }
 */
export function arcBand(R, r, sweep, start = 0) {
  const s = Math.max(0, Math.min(360, sweep))
  const mid = (R + r) / 2
  const cap = (R - r) / 2
  // The cap's centre sits this far in from each end, so its edge just reaches the end angle.
  const capAngle = Math.asin(Math.min(1, cap / mid)) * (180 / Math.PI)
  const c = R
  const points = []
  const sample = (radius, from, to) => {
    const n = Math.max(2, Math.ceil(Math.abs(to - from)))
    for (let i = 0; i <= n; i += 1) points.push(polar(c, c, radius, from + ((to - from) * i) / n))
  }
  let d
  let capped = false
  if (s >= 359.999) {
    return { d: annulusPath(R, r), box: { x: 0, y: 0, w: 2 * R, h: 2 * R }, sweep: 360, capped: false, full: true }
  }
  if (s > 2 * capAngle + 0.5) {
    capped = true
    const a0 = start + capAngle
    const a1 = start + s - capAngle
    const large = a1 - a0 > 180 ? 1 : 0
    const [ox0, oy0] = polar(c, c, R, a0)
    const [ox1, oy1] = polar(c, c, R, a1)
    const [ix1, iy1] = polar(c, c, r, a1)
    const [ix0, iy0] = polar(c, c, r, a0)
    d = `M ${num(ox0)} ${num(oy0)} A ${num(R)} ${num(R)} 0 ${large} 1 ${num(ox1)} ${num(oy1)} A ${num(cap)} ${num(cap)} 0 0 1 ${num(ix1)} ${num(iy1)} A ${num(r)} ${num(r)} 0 ${large} 0 ${num(ix0)} ${num(iy0)} A ${num(cap)} ${num(cap)} 0 0 1 ${num(ox0)} ${num(oy0)} Z`
    sample(R, a0, a1)
    sample(r, a0, a1)
    // The caps: half circles round each end's middle point.
    for (const [a, from] of [[a1, a1], [a0, a0 + 180]]) {
      const [mx, my] = polar(c, c, mid, a)
      for (let k = 0; k <= 180; k += 2) {
        const t = from + k
        points.push([mx + cap * Math.sin(rad(t)), my - cap * Math.cos(rad(t))])
      }
    }
  } else if (s > 0) {
    // Too short for round ends: a dot as wide as the band, at the start.
    const [mx, my] = polar(c, c, mid, start + s / 2)
    d = `M ${num(mx)} ${num(my - cap)} A ${num(cap)} ${num(cap)} 0 1 1 ${num(mx)} ${num(my + cap)} A ${num(cap)} ${num(cap)} 0 1 1 ${num(mx)} ${num(my - cap)} Z`
    points.push([mx - cap, my - cap], [mx + cap, my + cap])
  } else {
    return null
  }
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
  return { d: shiftPath(d, -box.x, -box.y), box, sweep: s, capped, full: false }
}

/** A path with every absolute coordinate moved by dx, dy (M, L, H, V, A and Z only, as built here). */
export function shiftPath(d, dx, dy) {
  const tokens = d.trim().split(/\s+/)
  const out = []
  let i = 0
  while (i < tokens.length) {
    const cmd = tokens[i]
    out.push(cmd)
    i += 1
    if (cmd === 'M' || cmd === 'L') {
      out.push(num(Number(tokens[i]) + dx), num(Number(tokens[i + 1]) + dy))
      i += 2
    } else if (cmd === 'H') {
      out.push(num(Number(tokens[i]) + dx))
      i += 1
    } else if (cmd === 'V') {
      out.push(num(Number(tokens[i]) + dy))
      i += 1
    } else if (cmd === 'A') {
      out.push(tokens[i], tokens[i + 1], tokens[i + 2], tokens[i + 3], tokens[i + 4], num(Number(tokens[i + 5]) + dx), num(Number(tokens[i + 6]) + dy))
      i += 7
    }
  }
  return out.join(' ')
}

/** A trapezoid, top width `top`, bottom width `bottom`, both centred in a box as wide as the wider. */
export function trapezoidPath(top, bottom, h) {
  const w = Math.max(top, bottom)
  const t0 = (w - top) / 2
  const b0 = (w - bottom) / 2
  return `M ${num(t0)} 0 L ${num(t0 + top)} 0 L ${num(b0 + bottom)} ${num(h)} L ${num(b0)} ${num(h)} Z`
}

/** A right-pointing chevron arrow w x h (the step-to-step arrow of a process). */
export function chevronPath(w, h) {
  const t = Math.min(w, h) * 0.32
  return `M 0 0 L ${num(t)} 0 L ${num(w)} ${num(h / 2)} L ${num(t)} ${num(h)} L 0 ${num(h)} L ${num(w - t)} ${num(h / 2)} Z`
}

/** A down-pointing chevron (vertical flows). */
export function chevronDownPath(w, h) {
  const t = Math.min(w, h) * 0.32
  return `M 0 0 L ${num(w / 2)} ${num(h - t)} L ${num(w)} 0 L ${num(w)} ${num(t)} L ${num(w / 2)} ${num(h)} L 0 ${num(t)} Z`
}

/** Whether a custom outline of w x h keeps the engine's side ratio. */
export const outlineFits = (w, h) => w >= MIN_NOTE && h >= MIN_NOTE && Math.min(w, h) >= MIN_SIDE_RATIO * Math.max(w, h)

/** Union of boxes ({x,y,w,h}). */
export function unionBox(boxes) {
  const list = boxes.filter((b) => b && Number.isFinite(b.x) && b.w >= 0)
  if (!list.length) return null
  const x = Math.min(...list.map((b) => b.x))
  const y = Math.min(...list.map((b) => b.y))
  return { x, y, w: Math.max(...list.map((b) => b.x + b.w)) - x, h: Math.max(...list.map((b) => b.y + b.h)) - y }
}

/** Whether two boxes overlap by more than `slack` on both axes. */
export const overlaps = (a, b, slack = 0.5) =>
  a.x < b.x + b.w - slack && b.x < a.x + a.w - slack && a.y < b.y + b.h - slack && b.y < a.y + a.h - slack
