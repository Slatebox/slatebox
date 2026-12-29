// The camera of a conversation preview (useConversationPreview.js): it brings what the agent drew into view, stays with it
// while the canvas changes size (Ask Slatebox closing, the sheet under a phone's canvas growing), and either gives the
// person their view back when the preview goes (Discard) or stays where it is (Keep: what they made is what they see). A
// Keep holds it to the pixel (kept-view.mjs), or, kept too small to be read, lets it grow with the canvas (`keep`).
// The view is moved at once, never glided, so reduced motion needs nothing of its own. A person who moves the view
// themselves has it from then on.
import { canvasReserve, over } from '../../api/client/canvas-reserve.mjs'
import { shownBox } from '../../api/client/shown-box.mjs'

/** On the canvas's element while a preview, or a drawing just kept, has the view: a board leaves it alone (useWorkshopOnCanvas.js). */
export const VIEW_HELD = 'data-view-held'

// What floats over the canvas: the corner's rows, Undo and Redo, the zoom control, the minimap, Add, and Keep while Ask
// Slatebox is closed. (A panel beside or under the canvas takes its room from the canvas itself.)
const OVER_CANVAS = over('chrome', 'undo', 'zoom', 'map', 'add', 'preview')

/** The view now: its box, the zoom (from the canvas's width in pixels) and its centre, or null before it is laid out. */
export function viewOf(engine) {
  const view = engine.canvas?.viewbox?.()
  const rect = engine.element?.getBoundingClientRect?.()
  if (!view || !rect || !(rect.width > 0) || !(rect.height > 0) || !(view.width > 0)) return null
  const zoom = rect.width / view.width
  const cx = view.x + view.width / 2, cy = view.y + view.height / 2
  const height = rect.height / zoom
  return { x: view.x, y: cy - height / 2, width: view.width, height, zoom, cx, cy, rect }
}

// The corner's row of people and agents is narrower while an agent's cursor is on the canvas, as after each Keep, and grows
// back by itself: it counts at the width it comes back to, so that nothing has to move then.
const ROW_WIDTH = 176

/** The boxes that lie over the canvas now and can be seen, in its own pixels. */
export function overCanvas(rect) {
  const boxes = [...document.querySelectorAll(OVER_CANVAS)].map((el) => [el, shownBox(el)]).filter(([, box]) => box)
    .map(([el, { left, top, width, height }]) => ({ left, top, height, width: el.hasAttribute('data-corner-presence') ? Math.max(width, ROW_WIDTH) : width })).concat(canvasReserve.boxes())
  return boxes.filter((r) => r.width > 0 && r.height > 0).map((r) => ({ x: r.left - rect.left, y: r.top - rect.top, width: r.width, height: r.height }))
}

const holders = new WeakMap()
// After Keep: the end of listening for the Undo that takes back what was kept, per canvas.
const undone = new WeakMap()
const forget = (engine) => { undone.get(engine)?.(); undone.delete(engine) }

/**
 * `find(view, { again, kept, zoom })` answers the view box that shows the preview, or null when it is in view already:
 * `again` when the canvas changed size under a view set here, `zoom` the one the person had. `hold`: stay with it; without
 * it the preview is shown once and the view always given back (a board's own proposal, which its board frames too).
 * `made()`: whether what was drawn is on the slate, for an Undo of what was kept.
 */
export function previewCamera(engine, find, { hold = true, made = () => true } = {}) {
  const element = engine.element
  let before = null
  let ours = null
  let last = null // ours, still known once the person has the view
  let kept = false
  let size = ''
  let watch = null
  let stop = () => {}
  const sizeNow = () => `${element.clientWidth}x${element.clientHeight}`
  // Theirs: panned by more than a pixel or two, or zoomed.
  const unmoved = (from = ours) => {
    const view = from && viewOf(engine)
    return Boolean(view) && Math.hypot(view.cx - from.cx, view.cy - from.cy) * view.zoom <= 2 && Math.abs(view.zoom / from.zoom - 1) <= 0.01
  }
  const go = (box) => { engine.canvas.viewbox(box.x, box.y, box.width, box.height); engine.frameViewChanged?.() }
  function look(again) {
    const view = viewOf(engine)
    if (!view) return
    const next = find(view, { again: again && Boolean(before), kept, zoom: (before ?? view).zoom })
    if (next) { before ??= { cx: view.cx, cy: view.cy, zoom: view.zoom }; go(next) }
    ours = viewOf(engine)
    last = ours
  }
  function release() {
    ours = null
    watch?.disconnect()
    stop()
    if (holders.get(engine) === release) { holders.delete(engine); element.removeAttribute?.(VIEW_HELD) }
  }
  /** The canvas looks at a view again (its centre and zoom), whatever size it has now. */
  function back({ cx, cy, zoom }) {
    const { rect } = viewOf(engine)
    const width = rect.width / zoom, height = rect.height / zoom
    go({ x: cx - width / 2, y: cy - height / 2, width, height })
  }
  // Undo of what was kept, while nobody has moved the view since: there is nothing left to look at here, so the person has
  // the view they came from. Redo brings both back.
  function followUndo() {
    let away = null
    const stopHearing = engine.onUndoRedo?.((_, outcome) => {
      if (!outcome?.done || !(before && last)) return
      const here = made()
      if (!here && !away && unmoved(last)) { away = last; back(before); last = viewOf(engine) }
      else if (here && away) {
        if (unmoved(last)) { back(away); last = viewOf(engine) }
        away = null
      }
    })
    if (stopHearing) undone.set(engine, stopHearing)
  }
  function follow(resized) {
    if (!ours) return
    if (resized) {
      if (sizeNow() === size) return
      size = sizeNow()
      // the engine takes the new size first (it keeps the centre and the zoom); a second call of the same size does nothing
      engine.resizePanZoom?.()
    }
    if (unmoved()) look(resized)
    else release()
  }
  return {
    /** The preview is drawn: into view. */
    show() {
      holders.get(engine)?.()
      forget(engine)
      if (hold) {
        holders.set(engine, release)
        element.setAttribute?.(VIEW_HELD, '')
        size = sizeNow()
        if (typeof ResizeObserver === 'function') { watch = new ResizeObserver(() => follow(true)); watch.observe(element) }
        const docked = () => follow(false)
        window.addEventListener('sb-corner-dock-resized', docked)
        const off = canvasReserve.subscribe(docked)
        stop = () => { window.removeEventListener('sb-corner-dock-resized', docked); off() }
      }
      look(false)
    },
    /** Kept: the view stays, and what was made is wholly in it, until the person takes the canvas. */
    keep() {
      if (!hold || !unmoved()) return release()
      kept = true
      const theirs = () => release()
      const events = ['pointerdown', 'wheel', 'keydown']
      for (const event of events) element.addEventListener(event, theirs, { capture: true, passive: true })
      const off = stop
      stop = () => { off(); for (const event of events) element.removeEventListener(event, theirs, true) }
      look(false)
      return followUndo()
    },
    /**
     * Kept at a size that can be read: the view stays to the pixel. `stay(placed)` holds it (kept-view.mjs holdView), and says
     * where it stands each time it is placed; `letGo` runs once, when the hold ends. An Undo still gives theirs back.
     */
    rest(stay) {
      const mine = hold && unmoved()
      release()
      const letGo = () => { if (holders.get(engine) === letGo) { holders.delete(engine); element.removeAttribute?.(VIEW_HELD) } }
      holders.set(engine, letGo)
      element.setAttribute?.(VIEW_HELD, '')
      if (stay({ placed: (view) => { last = view }, ended: letGo }) === false) letGo()
      return mine ? followUndo() : undefined
    },
    /** Kept, and there is nothing of its own to stay with: the view is left as it is. */
    leave: release,
    /** Gone without being kept: the person's view back, unless they have moved it since. */
    end() {
      if (before && (!hold || unmoved()) && viewOf(engine)) back(before)
      release()
    },
  }
}

/** Lets go of the view, whoever has it (the page is leaving this slate). */
export const releaseView = (engine) => { holders.get(engine)?.(); forget(engine) }
