// A new note made on the canvas itself: the welcome's Add a note and a double-click on empty
// canvas make the same note, in the slate's new-note look (common/noteStyle.mjs), open for typing.
import { useEffect } from 'react'
import { noteAt } from './noteStyle.mjs'

/** A note centred on a point of the slate (slate coordinates), selected, with its words being typed. */
export function addNoteAt(slate, at) {
  const v2 = slate?.v2
  if (!v2?.addNode) return null
  const node = v2.addNode(noteAt(slate.noteStyle, at))
  Promise.resolve(node?.ready).then(() => {
    v2.selectNodes?.([node])
    node?.editor?.startInline?.({ fresh: true })
  })
  return node
}

// What the engine asks for when a line is dropped on empty canvas: a place and a size, and no look of its own.
const PLAIN = ['x', 'y', 'width', 'height', 'text']

/**
 * A note the engine makes by itself (a line dropped on empty canvas makes one at its end) is the slate's new note too,
 * centred where the engine put it. Any note that names a look, a shape or an id is left exactly as it is asked for.
 */
export function wearNoteStyle(slate) {
  const v2 = slate?.v2
  if (typeof v2?.addNode !== 'function') return
  const add = v2.addNode.bind(v2)
  v2.addNode = (options = {}) => {
    const bare = options.text === '' && [options.x, options.y, options.width, options.height].every(Number.isFinite)
      && Object.keys(options).every((key) => PLAIN.includes(key))
    return add(bare ? noteAt(slate.noteStyle, { x: options.x + options.width / 2, y: options.y + options.height / 2 }) : options)
  }
}

/** A note in the middle of what the canvas shows, or, while a call is on, of the room the call leaves (huddle/useWordsInSight.js). */
export function addNoteInView(slate, canvasId) {
  const v2 = slate?.v2
  const canvas = document.getElementById(canvasId)
  if (!v2 || !canvas) return null
  const box = canvas.getBoundingClientRect()
  const on = slate.duringCall?.spot(noteAt(slate.noteStyle, { x: 0, y: 0 })) ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  const at = v2.canvas?.point?.(on.x, on.y) ?? { x: 10000, y: 10000 }
  return addNoteAt(slate, at)
}

/** Whether a double-click landed on the slate's empty canvas (its drawing surface), not on a note or anything over it. */
function onEmptyCanvas(target, surface) {
  if (!surface || !target || String(target.tagName).toLowerCase() !== 'svg') return false
  return target === surface || target.contains(surface) || surface.contains(target)
}

/**
 * A double-click on empty canvas makes the slate's new note where it landed, ready to write in.
 * It is taken before the engine sees it (whose own note is grey Arial, and only selected).
 */
export function useNoteOnDoubleClick(slate, canvasId) {
  useEffect(() => {
    const canvas = slate?.v2 && document.getElementById(canvasId)
    if (!canvas) return undefined
    const onDoubleClick = (event) => {
      const { v2 } = slate
      if (!onEmptyCanvas(event.target, v2?.canvas?.node) || v2.isReadOnly?.()) return
      event.stopPropagation()
      event.preventDefault()
      addNoteAt(slate, v2.canvas.point(event.clientX, event.clientY))
    }
    canvas.addEventListener('dblclick', onDoubleClick, true)
    return () => canvas.removeEventListener('dblclick', onDoubleClick, true)
  }, [slate, canvasId])
}
