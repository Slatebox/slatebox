// The camera's fit, clear of what is docked over the canvas (a slate's recipe chips, Listen to a call):
// when the engine's fit leaves part of the diagram under one of them, the view is fitted again into the
// free part of the canvas that shows it largest. Each panel counts on its own, never merged into one box.
// No DOM here (ui/common/useFitClear.js measures).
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

/** The boxes clipped to the canvas, each kept apart (those with no area on it are dropped). */
export function panelsOn(reserved, size) {
  return (reserved || []).map((r) => {
    const x = Math.max(0, r.x)
    const y = Math.max(0, r.y)
    return { x, y, width: Math.min(size.w, r.x + r.width) - x, height: Math.min(size.h, r.y + r.height) - y }
  }).filter((r) => r.width > 0 && r.height > 0)
}

/**
 * The free parts of the canvas: every rectangle bounded by the canvas's edges and the panels' edges
 * (`gap` pixels off each panel) that touches no panel. Each panel is its own obstacle: a trail bar at the
 * top left and chips at the bottom left leave the band between them free, never one box spanning both.
 */
export function freeRegions(panels, size, gap = 12, min = 40) {
  const clamp = (v, hi) => Math.min(hi, Math.max(0, v))
  const xs = [...new Set([0, size.w, ...panels.flatMap((p) => [clamp(p.x - gap, size.w), clamp(p.x + p.width + gap, size.w)])])].sort((a, b) => a - b)
  const ys = [...new Set([0, size.h, ...panels.flatMap((p) => [clamp(p.y - gap, size.h), clamp(p.y + p.height + gap, size.h)])])].sort((a, b) => a - b)
  const out = []
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      if (xs[j] - xs[i] <= min) continue
      for (let k = 0; k < ys.length; k++) {
        for (let l = k + 1; l < ys.length; l++) {
          if (ys[l] - ys[k] <= min) continue
          const r = { x: xs[i], y: ys[k], width: xs[j] - xs[i], height: ys[l] - ys[k] }
          if (!panels.some((p) => overlaps(r, p))) out.push(r)
        }
      }
    }
  }
  return out
}

// A note's number as the engine's fit reads it (`??`): a missing value takes the default, a zero stays zero.
const num = (v, d) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? d : Number(v))

/** The bounds of the slate's notes (slate units), as the engine's fit takes them; null with none. */
export function contentOf(nodes) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const n of nodes || []) {
    const o = n?.options || n || {}
    const x = num(o.x, 0)
    const y = num(o.y, 0)
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x + num(o.width, 100))
    maxY = Math.max(maxY, y + num(o.height, 60))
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
  const panels = panelsOn(reserved, size)
  // Each panel on its own: the view stays as it is unless the diagram really lies under one of them.
  if (!panels.some((p) => overlaps(toScreen(content, view, size), p))) return null
  return largest({ content, size, regions: freeRegions(panels, size, gap), zoomIn: (region) => Math.min(region.width / (content.width + 2 * padding), region.height / (content.height + 2 * padding), maxZoom) })
}

/**
 * The view box that has `content` wholly in it, clear of everything over the canvas, as large as that allows and never past
 * `maxZoom`; null when it is so already (`again`: place it anew all the same, the canvas having changed size). `margin`:
 * pixels round it. Where the panels leave no room at all, the whole canvas is taken.
 */
export function wholeView({ content, view, size, reserved, margin = 16, maxZoom = 1, gap = 8, again = false }) {
  if (!content || !view || !(size?.w > 0) || !(size?.h > 0) || !(view.width > 0)) return null
  const panels = panelsOn(reserved, size)
  const on = toScreen(content, view, size)
  const whole = on.x >= -0.5 && on.y >= -0.5 && on.x + on.width <= size.w + 0.5 && on.y + on.height <= size.h + 0.5
  if (!again && whole && !panels.some((p) => overlaps(on, p))) return null
  const zoomIn = (region) => Math.min((region.width - 2 * margin) / content.width, (region.height - 2 * margin) / content.height, maxZoom)
  return largest({ content, size, regions: freeRegions(panels, size, gap), zoomIn }) ?? largest({ content, size, regions: [{ x: 0, y: 0, width: size.w, height: size.h }], zoomIn })
}

/** `view`, moved aside so that `content` is wholly in it and clear of everything over the canvas: at the same size only, else null. */
export function movedClear({ content, view, size, reserved }) {
  if (!(view?.width > 0)) return null
  const clear = wholeView({ content, view, size, reserved, maxZoom: size.w / view.width })
  return clear && clear.width <= view.width * 1.001 ? clear : null
}

/** The view box with `content` in the middle of the region that shows it largest, or null when none shows it. */
function largest({ content, size, regions, zoomIn }) {
  const off = (r) => Math.hypot(r.x + r.width / 2 - size.w / 2, r.y + r.height / 2 - size.h / 2)
  const area = (r) => r.width * r.height
  let best = null
  for (const region of regions) {
    const zoom = zoomIn(region)
    if (!(zoom > 0)) continue
    // The largest zoom wins; at the same zoom, the region nearest the canvas's middle (the diagram stays
    // centred), then the larger one.
    const better = !best || zoom > best.zoom + 1e-9 || (zoom > best.zoom - 1e-9 && (off(region) < off(best.region) - 1e-6
      || (off(region) <= off(best.region) + 1e-6 && area(region) > area(best.region))))
    if (better) best = { zoom, region }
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
