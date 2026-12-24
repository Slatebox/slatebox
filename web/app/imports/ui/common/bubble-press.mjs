// One press, a tap or Enter on a comment bubble opens its comments, for whoever may read them. The engine opens a note's
// text pane for editors only, by a double click; this listens beside it and leaves its own gestures as they are: a drag
// moves the bubble (or pans the view), a press selects it. Pure DOM: no React, no Meteor, no engine.

// how far a finger or a mouse may slip and still have pressed
const SLIP = 6
// a finger held this long asked for something else
const HELD_MS = 700
// after the press's own mouseup and click have reached the engine
const AFTER_MS = 60

/**
 * container: the canvas's element. bubbleOf(id) → the bubble with that id, or null for any other note.
 * may() → whether a bubble opens here now. selected() → the bubble that alone is selected, or null.
 * open(bubble). → stops listening
 */
export function watchBubbles(container, { bubbleOf, may, selected = () => null, open, doc = container.ownerDocument }) {
  let press = null
  let timer = null
  const at = (target) => {
    const el = target?.closest?.('[data-node-id]')
    const bubble = el && container.contains(el) && !target.closest('[role="link"]') ? bubbleOf(el.getAttribute('data-node-id')) : null
    return bubble ? { el, bubble } : null
  }
  const down = (event) => {
    // a second finger, another button or a key held with it is another gesture
    const plain = !press && (event.button ?? 0) === 0 && event.isPrimary !== false && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey
    const found = plain && may() ? at(event.target) : null
    press = found && { ...found, id: event.pointerId, x: event.clientX, y: event.clientY, since: event.timeStamp, touch: event.pointerType === 'touch' }
  }
  const slipped = (event) => Math.hypot(event.clientX - press.x, event.clientY - press.y) > SLIP
  const move = (event) => { if (press && event.pointerId === press.id && slipped(event)) press = null }
  const cancel = () => { press = null }
  const up = (event) => {
    const was = press
    if (!was || event.pointerId !== was.id) return
    const moved = slipped(event)
    press = null
    if (moved || (was.touch && event.timeStamp - was.since > HELD_MS)) return
    clearTimeout(timer)
    timer = setTimeout(() => { if (may()) open(was.bubble) }, AFTER_MS)
  }
  const key = (event) => {
    if (!['Enter', ' '].includes(event.key) || event.repeat || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey || event.isComposing || !may()) return
    const focused = at(event.target)?.bubble
    // nothing else has the keyboard: the one selected
    const canvasHas = event.target === doc.body || event.target === container || (container.contains(event.target) && event.target.matches?.('svg'))
    const bubble = focused || (event.key === 'Enter' && canvasHas ? selected() : null)
    if (!bubble) return
    // (the engine would open its text editor on the bubble's own mark)
    event.preventDefault()
    event.stopPropagation()
    open(bubble)
  }
  const show = (event) => {
    const found = may() ? at(event.target) : null
    if (!found) return
    found.el.style.cursor = 'pointer'
    found.el.setAttribute('aria-label', 'Open comments')
  }
  const win = doc.defaultView
  const all = [[container, 'pointerdown', down], [win, 'pointermove', move], [win, 'pointerup', up], [win, 'pointercancel', cancel],
    [doc, 'keydown', key], [container, 'pointerover', show], [container, 'focusin', show]]
  for (const [on, type, handler] of all) on.addEventListener(type, handler, true)
  return () => {
    clearTimeout(timer)
    for (const [on, type, handler] of all) on.removeEventListener(type, handler, true)
  }
}

/** Where the comment being written will stand: the bubble, dashed and faint, on the canvas alone. → takes it away */
export function showDraftBubble(canvas, { x, y, path, color }) {
  const mark = canvas?.path?.(path)
  if (!mark) return () => {}
  mark.attr({ transform: `translate(${x} ${y})`, fill: color, 'fill-opacity': 0.55, stroke: '#000', 'stroke-width': 1, 'stroke-dasharray': '4 3', 'pointer-events': 'none', 'data-comment-draft': '', 'aria-hidden': 'true' })
  return () => { mark.remove() }
}
