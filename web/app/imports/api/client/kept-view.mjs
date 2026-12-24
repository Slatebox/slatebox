// Where the canvas looks once a preview is kept (useConversationPreview.js): where it looked at the preview. Discard gives
// the person's earlier view back; Keep leaves the view alone, so what was kept is where its preview was, to the pixel.
//
// The canvas may change size right after a Keep (the sheet under it grows back on a phone, the chat closes beside it). The
// engine then keeps its center, which would shift what was kept: the view is held by its top-left corner instead, and
// moves only as far as it takes to show the kept box whole (keptView). The hold ends when anything else moves the view.
import { keptView } from '../common/conversation-preview.mjs'

/** Said on the canvas's element once a preview has gone and the view is settled: detail { kept }. */
export const PREVIEW_GONE = 'slatebox:preview-gone'
/** Said there once a preview is drawn and has been brought into view. */
export const PREVIEW_SHOWN = 'slatebox:preview-shown'

const shown = new WeakMap() // engine → the box of the preview on show
const staying = new WeakSet() // engines whose preview is being kept
const holds = new WeakMap() // engine → { box, base, last, place, end }

/** Ask Slatebox under the canvas, not beside it (ConversationPanel: narrower than 1000px). */
export function sheetUnderCanvas() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width:999.98px)').matches)
}

/**
 * The view now: the box, the zoom and its center, or null. Read from the canvas's own size in pixels, so a view box not yet
 * fitted to a canvas that grew taller or shorter still gives the person's zoom. After a change of width, only once the
 * engine has taken the new size.
 */
export function viewNow(engine) {
  const view = engine?.canvas?.viewbox?.()
  const rect = engine?.element?.getBoundingClientRect?.()
  if (!view || !rect || !(rect.width > 0) || !(rect.height > 0) || !(view.width > 0)) return null
  const zoom = rect.width / view.width
  const cx = view.x + view.width / 2, cy = view.y + view.height / 2
  const height = rect.height / zoom
  return { x: view.x, y: cy - height / 2, width: view.width, height, zoom, cx, cy, rect }
}

// The same place, whatever size the canvas is: a resize alone changes neither (the engine keeps both).
const samePlace = (a, b) => Math.abs(a.cx - b.cx) < 1 && Math.abs(a.cy - b.cy) < 1 && Math.abs(a.zoom - b.zoom) < 0.01

/** A preview is on show at `box` (null: none is). */
export function previewOnShow(engine, box) {
  if (box) { shown.set(engine, box); staying.delete(engine); letGo(engine) } else shown.delete(engine)
}

/** The preview on show is being kept: when it goes, the view stays (keptHere). */
export function stayAtPreview(engine) {
  if (engine && shown.has(engine)) staying.add(engine)
}

/** Whether the preview now going was kept; asked once, as it goes. */
export function keptHere(engine) {
  const kept = staying.has(engine)
  staying.delete(engine)
  return kept
}

export function letGo(engine) {
  holds.get(engine)?.end()
  holds.delete(engine)
}

/** Whether the view is still where a Keep left it. */
export function viewHeld(engine) {
  const hold = holds.get(engine)
  const at = hold && viewNow(engine)
  return Boolean(at && hold.last && samePlace(at, hold.last))
}

/**
 * Hold the view at `base` (now, unless given: { x, y, zoom }), or as near it as shows `box` whole, until something else moves
 * it. `placed(view)` hears where it stands each time it is placed, `ended()` when the hold ends.
 */
export function holdView(engine, box, base = viewNow(engine), { placed, ended } = {}) {
  if (!engine || !box || !base) return false
  letGo(engine)
  const hold = { last: null, watch: null, end() { hold.watch?.disconnect(); ended?.() } }
  const place = () => {
    const at = viewNow(engine)
    if (!at) return
    if (hold.last && !samePlace(at, hold.last)) { letGo(engine); return }
    const from = { x: base.x, y: base.y, width: at.rect.width / base.zoom, height: at.rect.height / base.zoom, zoom: base.zoom }
    const next = keptView(box, from, { sheetUnder: sheetUnderCanvas() }) ?? from
    engine.canvas.viewbox(next.x, next.y, next.width, next.height)
    engine.frameViewChanged?.()
    // Moved by the Keep itself, to show all of it: that is where it is held from now on. (A later change of size that cuts
    // the box off moves the view too, and gives that back when the room does.)
    const now = viewNow(engine)
    if (!hold.last && now) base = { x: next.x, y: next.y, zoom: now.zoom }
    hold.last = now
    placed?.(now)
  }
  holds.set(engine, hold)
  place()
  // Made after the engine's own observer, so it runs after it: the engine has already taken the new size.
  if (typeof ResizeObserver === 'function' && engine.element) {
    hold.watch = new ResizeObserver(() => { try { place() } catch { letGo(engine) } })
    hold.watch.observe(engine.element)
  }
  return true
}

// A Keep that opens the page again (notes kept beside boards, WorkshopConversation.jsx): the view goes with it, in this tab.
const KEY = 'slatebox:kept-view'
const FRESH_MS = 60 * 1000

/** Remember the view and the box of the preview on show, for the reload about to come. */
export function rememberView(engine, shareId, now = Date.now()) {
  const view = viewNow(engine), box = shown.get(engine)
  if (!view || !box) return
  try { sessionStorage.setItem(KEY, JSON.stringify({ shareId, at: now, box, view: { x: view.x, y: view.y, zoom: view.zoom } })) } catch { /* The board's own fit, then. */ }
}

/** The view remembered for this slate a moment ago ({ box, view }), once; or null. */
export function takeRememberedView(shareId, now = Date.now()) {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) || 'null')
    if (kept?.shareId !== shareId) return null
    sessionStorage.removeItem(KEY)
    const { box, view, at } = kept
    const sound = [box?.x, box?.y, box?.width, box?.height, view?.x, view?.y, view?.zoom].every(Number.isFinite) && view.zoom > 0
    return sound && now - at < FRESH_MS ? { box, view } : null
  } catch { return null }
}
