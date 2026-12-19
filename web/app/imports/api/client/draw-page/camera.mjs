// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Moving around the picture on /draw (paint.mjs), as the engine's view-only canvas does (its core/PanZoom.ts): a drag pans,
// with a mouse or a finger; a wheel or two fingers on a trackpad pan; Ctrl or Command with the wheel, and a pinch, zoom at
// the pointer. Framed at first on the whole drawing, never past 100%, and again when the page's width changes.

const PADDING = 50
const ZOOM = [0.1, 10]
// px a press may wander and still be a press (the engine: 4 with a mouse, 6 with a finger)
const STILL = { mouse: 4, touch: 6, pen: 6 }
const PRESS = 5

/** The view that frames a picture's notes in a window of w x h px. */
export function frame(notes, w, h) {
  const left = Math.min(...notes.map((n) => n.x))
  const top = Math.min(...notes.map((n) => n.y))
  const right = Math.max(...notes.map((n) => n.x + n.width))
  const bottom = Math.max(...notes.map((n) => n.y + n.height))
  const scale = Math.min(1, w / (right - left + PADDING * 2), h / (bottom - top + PADDING * 2))
  return { x: (left + right) / 2 - w / scale / 2, y: (top + bottom) / 2 - h / scale / 2, scale }
}

/** The view after a zoom by `factor` that keeps the point px, py (from the window's corner) where it is. */
export function zoomAt({ x, y, scale }, factor, px, py) {
  const next = Math.min(ZOOM[1], Math.max(ZOOM[0], scale * factor))
  return { x: x + px / scale - px / next, y: y + py / scale - py / next, scale: next }
}

/** Follows `box` (the drawing's element). show(svg, notes) puts a drawing in it, framed; onPress: a note was pressed, not dragged. */
export function camera(box, { onPress }) {
  const win = box.ownerDocument.defaultView
  let svg = null
  let notes = []
  let view = null
  let size = null
  const pointers = new Map()
  let moved = 0
  let panning = false
  const put = () => { if (svg && size?.w && size?.h) svg.setAttribute('viewBox', [view.x, view.y, size.w / view.scale, size.h / view.scale].join(' ')) }
  const measure = () => ({ w: box.clientWidth, h: box.clientHeight })
  const fit = () => { size = measure(); if (size.w && size.h && notes.length) { view = frame(notes, size.w, size.h); put() } }
  const at = (event) => { const rect = box.getBoundingClientRect(); return [event.clientX - rect.left, event.clientY - rect.top] }
  const pan = (dx, dy) => { view = { ...view, x: view.x - dx / view.scale, y: view.y - dy / view.scale }; put() }

  box.addEventListener('pointerdown', (event) => {
    if (!view || (event.pointerType === 'mouse' && event.button !== 0)) return
    if (!pointers.size) { moved = 0; panning = false }
    const [x, y] = at(event)
    pointers.set(event.pointerId, { x, y, fromX: x, fromY: y })
    if (pointers.size > 1) moved = Infinity
  })
  const move = (event) => {
    const last = pointers.get(event.pointerId)
    if (!last) return
    const [x, y] = at(event)
    if (pointers.size === 1) {
      moved = Math.max(moved, Math.hypot(x - last.fromX, y - last.fromY))
      if (!panning && moved < (STILL[event.pointerType] ?? 4)) return
      panning = true
      pan(x - last.x, y - last.y)
    } else if (pointers.size === 2) {
      const other = [...pointers].find(([id]) => id !== event.pointerId)[1]
      const before = Math.hypot(last.x - other.x, last.y - other.y)
      const now = Math.hypot(x - other.x, y - other.y)
      // the middle of the two fingers moves the view, and their distance zooms at it
      pan((x - last.x) / 2, (y - last.y) / 2)
      if (before > 1 && now > 1) { view = zoomAt(view, now / before, (x + other.x) / 2, (y + other.y) / 2); put() }
    }
    last.x = x
    last.y = y
  }
  const up = (event) => {
    if (!pointers.delete(event.pointerId) || pointers.size || event.type !== 'pointerup' || moved > PRESS) return
    if (box.ownerDocument.elementsFromPoint(event.clientX, event.clientY).some((node) => box.contains(node) && node.closest('[data-node-id]'))) onPress()
  }
  win.addEventListener('pointermove', move)
  win.addEventListener('pointerup', up)
  win.addEventListener('pointercancel', up)
  const wheel = (event) => {
    if (!view) return
    event.preventDefault()
    if (event.ctrlKey || event.metaKey) { view = zoomAt(view, Math.exp(-event.deltaY * 0.0025), ...at(event)); put() } else pan(-event.deltaX, -event.deltaY)
  }
  box.addEventListener('wheel', wheel, { passive: false })
  // On paper, the whole drawing: the sheet has another shape than the window, whose view would be cut to it.
  const paper = () => { if (svg && size?.w) { const all = frame(notes, size.w, size.h); svg.setAttribute('preserveAspectRatio', 'xMidYMid meet'); svg.setAttribute('viewBox', [all.x, all.y, size.w / all.scale, size.h / all.scale].join(' ')) } }
  const screen = () => { if (svg) { svg.setAttribute('preserveAspectRatio', 'xMidYMid slice'); put() } }
  win.addEventListener('beforeprint', paper)
  win.addEventListener('afterprint', screen)
  const watch = new win.ResizeObserver(() => {
    if (!view) return
    const now = measure()
    if (Math.abs(now.w - size.w) >= 2) { fit(); return }
    if (now.h === size.h) return
    // only the height changed (a phone's address bar): the same scale, around the same middle
    view = { ...view, y: view.y + (size.h - now.h) / view.scale / 2 }
    size = now
    put()
  })
  watch.observe(box)
  return {
    /** The viewBox a picture is framed with: its words are measured at that size (paint.mjs). */
    framed(on) { const { w, h } = measure(); const { x, y, scale } = frame(on, w || 1, h || 1); return [x, y, (w || 1) / scale, (h || 1) / scale].join(' ') },
    show(drawn, on) { svg = drawn; notes = on; fit() },
    stop() {
      watch.disconnect()
      win.removeEventListener('pointermove', move)
      win.removeEventListener('pointerup', up)
      win.removeEventListener('pointercancel', up)
      win.removeEventListener('beforeprint', paper)
      win.removeEventListener('afterprint', screen)
    },
  }
}
