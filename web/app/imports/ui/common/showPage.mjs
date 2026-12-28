import { over } from '../../api/client/canvas-reserve.mjs'

// around a page on the screen: room for a bar above it, or below (bar-place.mjs offPage); less on a phone's short strip
const SIDE = 22, ENDS = 60
// on a phone the zoom buttons stand over the canvas's right edge and Undo over its left (42 wide, 12 from the edge): a page stands in
// the middle, as wide as it can be without going under either, and in the strip over a conversation a little nearer its ends
const PHONE = 600, NEAR = 12, CLEAR = 60, STRIP = 420, STRIP_ENDS = 18
const CONTROLS = over('zoom', 'undo')
/** What stands over the canvas's lower corners, as boxes inside the canvas. */
function controlsOn(el) {
  const at = el.getBoundingClientRect?.()
  return at ? [...(el.ownerDocument?.querySelectorAll?.(CONTROLS) ?? [])].map((one) => one.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ left: r.left - at.left, top: r.top - at.top, right: r.right - at.left, bottom: r.bottom - at.top })) : []
}
const under = (box, controls, room = 4) => controls.some((c) => box.left < c.right + room && box.right > c.left - room && box.top < c.bottom + room && box.bottom > c.top - room)
/**
 * Shows a whole box of the slate (a page), as large as the canvas holds it, never past `max`. engine: slate.v2; pad: around it, on the slate.
 * foot: how much of the canvas's foot something lies over (a phone's sheet), on the screen: the box is shown above it.
 */
export function showPage(engine, box, { pad, max = 1, foot = 0 } = {}) {
  const el = engine?.element
  if (!el?.clientWidth || !el.clientHeight || typeof engine.fitToWidth !== 'function') return
  const { clientWidth: wide } = el, all = el.clientHeight, high = Math.max(all / 5, all - foot)
  const controls = pad === undefined && wide < PHONE ? controlsOn(el) : [], phone = controls.length > 0
  const ends = phone && high < STRIP ? STRIP_ENDS : Math.min(ENDS, high * 0.09)
  const zoomFor = (side) => Math.min(max, (wide - 2 * side) / box.width, (high - 2 * ends) / box.height)
  const clear = (side) => {
    const w = box.width * zoomFor(side), h = box.height * zoomFor(side), left = (wide - w) / 2, top = foot > 0 ? ends : (all - h) / 2
    return !under({ left, right: left + w, top, bottom: top + h }, controls)
  }
  let side = phone ? NEAR : SIDE
  while (phone && side < CLEAR && !clear(side)) side += 4
  const zoom = zoomFor(side)
  const y = pad ?? ends / zoom, tall = foot > 0 ? all / zoom : box.height + 2 * y, width = Math.max(box.width + (pad === undefined ? 2 * side / zoom : 2 * pad), tall * (wide / all))
  engine.fitToWidth({ x: box.x + box.width / 2 - width / 2, y: box.y - y, width, height: tall }, 0, max)
  // a view somebody asked for: a panel that shows up later does not fit everything over it (useFitClear.js)
  const seen = viewOf(engine)
  if (seen) engine.pageView = seen // eslint-disable-line no-param-reassign
}
/** What the canvas shows of the slate now: { x, y, width, height }, or null. */
export const viewOf = (engine) => { const v = engine?.canvas?.viewbox?.(); return v ? { x: v.x, y: v.y, width: v.width, height: v.height } : null }

const boxOf = (o) => ({ x: Number(o.x ?? o.xPos), y: Number(o.y ?? o.yPos), width: Number(o.width), height: Number(o.height) })
/** On a phone a sheet covers the lower part of the canvas: what it is about (`options`, a page or something on one) is shown above it. top: the sheet's top edge on the screen. */
export function showAbove(engine, options, top) {
  const canvas = engine?.element?.getBoundingClientRect?.()
  if (!canvas || !options) return
  const box = boxOf(options), low = engine.worldToClient({ x: box.x, y: box.y + box.height }).y
  if (options.page) { if (low > top - 8) showPage(engine, box, { foot: canvas.bottom - top }) } else if (low + 16 > top) engine.panBy({ x: 0, y: (low + 16 - top) / (engine.getZoom?.() || 1) })
}
/** Whether all of a box of the slate is in the canvas on the screen. */
export const inSight = (engine, { x, y, width, height }) => {
  const from = engine?.worldToClient?.({ x, y }), to = engine?.worldToClient?.({ x: x + width, y: y + height }), box = engine?.element?.getBoundingClientRect?.()
  return Boolean(!from || !box || (from.x >= box.left - 1 && from.y >= box.top - 1 && to.x <= box.right + 1 && to.y <= box.bottom + 1))
}
/** Whether all of it is in sight, and on a phone clear of Undo and the zoom buttons too. */
export const inClear = (engine, box) => {
  if (!inSight(engine, box)) return false
  const el = engine?.element
  if (!(el?.clientWidth < PHONE)) return true
  const at = el.getBoundingClientRect(), from = engine.worldToClient({ x: box.x, y: box.y }), to = engine.worldToClient({ x: box.x + box.width, y: box.y + box.height })
  return !under({ left: from.x - at.left, top: from.y - at.top, right: to.x - at.left, bottom: to.y - at.top }, controlsOn(el), 0)
}
