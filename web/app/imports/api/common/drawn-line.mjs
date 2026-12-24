// Whether a note is a line shape (the + menu's Line, or a note given that shape): an outline that encloses nothing, so
// its border is all there is of it. Read from the outline itself, not from the shape's name: a note's older name
// (shapeHint) stays with it when it is given another shape. Pure, and imports nothing.

/** The points of an outline made of straight stretches only, or null for any other. */
function corners(path) {
  const out = []
  let at = [0, 0]
  let start = at
  for (const [, letter, rest] of path.matchAll(/([a-df-z])([^a-df-z]*)/gi)) {
    const command = letter.toUpperCase()
    if (command === 'Z') { at = start; continue }
    const step = { M: 2, L: 2, H: 1, V: 1 }[command]
    const n = (rest.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number)
    if (!step || !n.length || n.length % step) return null
    for (let i = 0; i < n.length; i += step) {
      const [x, y] = letter === command ? [0, 0] : at // a small letter counts from the last point
      if (command === 'H') at = [x + n[i], at[1]]
      else if (command === 'V') at = [at[0], y + n[i]]
      else at = [x + n[i], y + n[i + 1]]
      if (command === 'M' && !i) start = at
      out.push(at)
    }
  }
  return out
}

export function isLineShape(options = {}) {
  // (the canvas draws the vectorPath where there is one, then the shape)
  const path = [options?.vectorPath, options?.shape].find((value) => typeof value === 'string' && value.trim())
  if (!path || path.length > 400 || !/^\s*m/i.test(path)) return false
  const points = corners(path)
  if (!points?.length) return false
  const from = points[0]
  const off = (p) => [p[0] - from[0], p[1] - from[1]]
  const far = points.map(off).reduce((best, p) => (Math.hypot(...p) > Math.hypot(...best) ? p : best))
  const length = Math.hypot(...far)
  // every point on the one stretch, to a thousandth of its length
  return length > 0 && points.map(off).every(([x, y]) => Math.abs(x * far[1] - y * far[0]) <= length * length * 0.001)
}

const shows = (options) => Number(options?.borderWidth ?? 1) > 0 && Number(options?.borderOpacity ?? 1) > 0

/**
 * What a change of a note leaves out where it would make a line vanish: `now` is a line shape without a border that can be
 * seen, and `was` (the note before, if there was one) was not such a line already. → the border to give it back, or null.
 */
export function lineBorderKept(now, was = null) {
  if (!now || shows(now) || !isLineShape(now)) return null
  const line = isLineShape(was ?? {})
  if (line && !shows(was)) return null
  return line ? { borderWidth: was.borderWidth ?? 1, borderOpacity: was.borderOpacity ?? 1 } : { borderWidth: Number(now.borderWidth) > 0 ? now.borderWidth : 3, borderOpacity: 1 }
}
