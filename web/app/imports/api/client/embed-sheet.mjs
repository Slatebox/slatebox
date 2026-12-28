// An embed's drawing, put in place (common/embed-frame.mjs says where): before a slate of notes is drawn, so it is seen
// as it is drawn and never moves (createSlate.js), and again by ui/common/useEmbedFrame.js once it stands.
import { embedSheet, readableZoom } from '../common/embed-frame.mjs'

/** The longest a slate with boards stays out of sight while its boards are drawn: the way out, should one never come. */
export const BOARDS_WAIT_MS = 4000

/** What the engine gives a stored note that names none (an agent's, an import's): its size and its words'. scripts/embed-stored-notes.test.mjs holds them to it. */
const UNNAMED = Object.freeze({ width: 100, height: 60, fontSize: 14 })
const asDrawn = (o = {}) => ({ ...o, ...Object.fromEntries(Object.entries(UNNAMED).filter(([key]) => !(Number(o[key]) > 0))) })
const boxOf = (o) => ({ x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width ?? 0, height: o.height ?? 0 })

/** The box round everything on the slate at `zoom`: its notes (their options), the words on its lines, its boards' titles; null for none. */
export function contentAt(engine, zoom, notes = notesOf(engine)) {
  const boxes = [...notes.map(boxOf), ...(engine.lineWords?.() ?? []), ...[...(engine.boardChromes ?? [])].map((title) => { try { return title.box?.(zoom) } catch { return null } })]
    .filter((b) => b && [b.x, b.y, b.width, b.height].every(Number.isFinite))
  if (!boxes.length) return null
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const b of boxes) { left = Math.min(left, b.x); top = Math.min(top, b.y); right = Math.max(right, b.x + b.width); bottom = Math.max(bottom, b.y + b.height) }
  return { x: left, y: top, width: right - left, height: bottom - top }
}
const notesOf = (engine) => (engine.nodes?.allNodes ?? []).map((node) => node.options)

/** The frame's size (px). */
export const frameOf = (engine) => ({ w: engine.element?.clientWidth ?? 0, h: engine.element?.clientHeight ?? 0 })

/** The sheet for what is on the slate, or for `notes`, not drawn yet; null for none. */
export function sheetFor(engine, notes = notesOf(engine)) {
  const frame = frameOf(engine)
  if (!(frame.w > 0 && frame.h > 0)) return null
  return embedSheet((zoom) => contentAt(engine, zoom, notes), frame, readableZoom(notes.filter((o) => String(o.text ?? '').trim()).map((o) => o.fontSize)))
}

/** Draws on `sheet`, the frame at `left`, `top` of it. One larger than the frame is scrolled by the browser: a finger or the wheel goes on to the page at its edge. */
export function laySheet(engine, sheet, left = 0, top = 0) {
  const { element } = engine, frame = frameOf(engine), scrolls = sheet.w > frame.w || sheet.h > frame.h
  Object.assign(element.style, { overflow: scrolls ? 'auto' : 'hidden', scrollbarWidth: 'none', cursor: scrolls ? 'grab' : '' })
  Object.assign(engine.canvas.node.style, { display: 'block', width: `${sheet.w}px`, height: `${sheet.h}px`, touchAction: 'auto' })
  engine.canvas.viewbox(sheet.x, sheet.y, sheet.w / sheet.zoom, sheet.h / sheet.zoom)
  element.scrollLeft = left
  element.scrollTop = top
  engine.frameViewChanged?.()
}

/**
 * Before an embed's slate is drawn: its notes' sheet, or, with boards, out of sight until they stand (showEmbed). The
 * engine's own fits are off from here on. A slate not placed here (it names the page it opens on) is not placed later either,
 * nor is one with a page of its own over the canvas (a creative slate that is no board).
 */
export function placeEmbed(engine, stored) {
  const kind = stored?.creative?.model?.kind
  if (kind && kind !== 'workshop') return
  engine.embedPlaced = true
  engine.disablePanZoom?.()
  // The engine takes the frame's size now. Its size watcher, called first after this, would shape the view for the frame,
  // and a sheet taller than the frame was drawn far too large until the slate stood.
  engine.resizePanZoom?.()
  if (kind) {
    engine.element.style.visibility = 'hidden'
    setTimeout(() => { if (!engine._destroyed) showEmbed(engine) }, BOARDS_WAIT_MS)
    return
  }
  const sheet = sheetFor(engine, (stored?.nodes ?? []).map((node) => asDrawn(node.options)))
  if (sheet) laySheet(engine, sheet)
}
export const showEmbed = (engine) => { if (engine.element) engine.element.style.visibility = '' }
