// The camera's fit, clear of what is docked over the canvas (a slate's recipe chips, Listen to a call):
// when the engine's fit leaves part of the diagram under one, the view is fitted again into the largest
// free part of the canvas beside, above or below them. No DOM here (ui/common/useFitClear.js measures).
//
// Units: `content` and view boxes are slate units; `size` and `reserved` are canvas pixels, measured from
// the canvas's top-left corner.

/** A box in slate units, as canvas pixels under a view box. */
export function toScreen(box, view, size) {
  const zoom = size.w / view.width
  return { x: (box.x - view.x) * zoom, y: (box.y - view.y) * zoom, width: box.width * zoom, height: box.height * zoom }
}

/** Whether two boxes share any area. */
export function overlaps(a, b) {
  return Boolean(a && b) && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

/** The boxes inside the canvas, taken together (null when none shows on it). */
export function coverOf(reserved, size) {
  const live = (reserved || []).map((r) => {
    const x = Math.max(0, r.x)
    const y = Math.max(0, r.y)
    return { x, y, width: Math.min(size.w, r.x + r.width) - x, height: Math.min(size.h, r.y + r.height) - y }
  }).filter((r) => r.width > 0 && r.height > 0)
  if (!live.length) return null
  const x = Math.min(...live.map((r) => r.x))
  const y = Math.min(...live.map((r) => r.y))
  return { x, y, width: Math.max(...live.map((r) => r.x + r.width)) - x, height: Math.max(...live.map((r) => r.y + r.height)) - y }
}

/** The bounds of the slate's notes (slate units), as the engine's fit takes them; null with none. */
export function contentOf(nodes) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const n of nodes || []) {
    const o = n?.options || n || {}
    const x = Number(o.x) || 0
    const y = Number(o.y) || 0
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x + (Number(o.width) || 100))
    maxY = Math.max(maxY, y + (Number(o.height) || 60))
  }
  return Number.isFinite(minX) ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : null
}

/**
 * The view box that shows `content` whole and clear of the docked boxes, or null when the current view
 * already does (or none does better). As the engine's fit: `padding` slate units of room all round, and
 * never closer than `maxZoom` (100%).
 * @param {{content: object, view: object, size: {w: number, h: number}, reserved: object[], padding?: number, maxZoom?: number, gap?: number}} input
 */
export function clearView({ content, view, size, reserved, padding = 50, maxZoom = 1, gap = 12 }) {
  if (!content || !view || !(size?.w > 0) || !(size?.h > 0) || !(view.width > 0)) return null
  const cover = coverOf(reserved, size)
  if (!cover || !overlaps(toScreen(content, view, size), cover)) return null
  const right = cover.x + cover.width + gap
  const below = cover.y + cover.height + gap
  const regions = [
    { x: right, y: 0, width: size.w - right, height: size.h },
    { x: 0, y: 0, width: cover.x - gap, height: size.h },
    { x: 0, y: 0, width: size.w, height: cover.y - gap },
    { x: 0, y: below, width: size.w, height: size.h - below },
  ].filter((r) => r.width > 40 && r.height > 40)
  let best = null
  for (const region of regions) {
    const zoom = Math.min(region.width / (content.width + 2 * padding), region.height / (content.height + 2 * padding), maxZoom)
    if (zoom > 0 && (!best || zoom > best.zoom + 1e-9)) best = { zoom, region }
  }
  if (!best) return null
  const { zoom, region } = best
  const cx = content.x + content.width / 2
  const cy = content.y + content.height / 2
  return {
    x: cx - (region.x + region.width / 2) / zoom,
    y: cy - (region.y + region.height / 2) / zoom,
    width: size.w / zoom,
    height: size.h / zoom,
  }
}

/** Whether two view boxes are the same view (to a fraction of a unit). */
export function sameView(a, b, within = 0.5) {
  if (!a || !b) return false
  return ['x', 'y', 'width', 'height'].every((k) => Math.abs((Number(a[k]) || 0) - (Number(b[k]) || 0)) <= within)
}
