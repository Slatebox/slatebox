// Drag and drop on the project page (native HTML5, no library): what is being dragged (slates or a
// folder) while it is, so a drop target can say whether it takes it before the drop (a drag's data
// cannot be read until then), the drop target's handlers and its highlight, and the edge scroll that
// keeps every folder reachable while dragging (the list and the tree scroll when the pointer nears
// their top or bottom edge). Every drop also has a keyboard way: Move to… (MoveToFolderDialog).
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { alpha } from '@mui/material/styles'
import { edgeScrollSpeed, ghostWords } from './projectsModel.mjs'

export const DRAG_TYPE = 'application/x-slatebox-project-item'
let current = null
// Whoever shows something only while a drag is on (every drop target lights up or dims, the drop
// strip, the screen-reader line) subscribes here.
const listeners = new Set()
const notify = () => { for (const fn of listeners) fn() }
export const subscribeDrag = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
/** The drag in progress (what startDrag was given), or null; re-renders when one starts or ends. */
export const useCurrentDrag = () => useSyncExternalStore(subscribeDrag, () => current, () => null)

/** what: { kind: 'slates', slates: [{ shareId, userId, projectId, name }] } or { kind: 'folder', folder } */
export function startDrag(event, what) {
  current = what
  // after the browser has taken the drag picture: lighting the targets up first would change it
  setTimeout(notify, 0)
  try {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(DRAG_TYPE, '1')
    // Firefox starts a drag only with some data set
    event.dataTransfer.setData('text/plain', what.kind === 'folder' ? what.folder.name : what.slates.map((s) => s.name).join('\n'))
    if (typeof document !== 'undefined') {
      // the picture under the pointer: the slate's name, or how many go (never a blurry copy of the card)
      const ghost = document.createElement('div')
      ghost.setAttribute('data-drag-ghost', '')
      ghost.textContent = ghostWords(what)
      Object.assign(ghost.style, { position: 'fixed', top: '-100px', left: '-100px', maxWidth: '320px', padding: '8px 14px', borderRadius: '18px', background: '#1f5f8b', color: '#fff', font: '600 14px system-ui, sans-serif', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', boxShadow: '0 6px 18px rgba(0,0,0,.25)' })
      document.body.appendChild(ghost)
      event.dataTransfer.setDragImage(ghost, 10, 10)
      setTimeout(() => ghost.remove(), 0)
    }
  } catch {
    // a browser without dataTransfer: the drag still carries `current`
  }
}
export const endDrag = () => {
  if (!current) return
  current = null
  notify()
}
export const currentDrag = () => current

/**
 * A drop target: judge(what) → { ok, reason } says whether it takes what is being dragged; onDrop(what)
 * does the move; onHold() runs after the pointer rests on it a while (a tree item opens).
 * → [props for the element, { over, ok }]
 */
export function useDropTarget({ judge, onDrop, onHold = null, holdMs = 600 }) {
  const [state, setState] = useState({ over: false, ok: false })
  // while any drag is on, every target says at once whether it takes it (armed: 'ok' or 'no')
  const dragging = useCurrentDrag()
  const armed = dragging ? (judge(dragging).ok ? 'ok' : 'no') : null
  const depth = useRef(0)
  const timer = useRef(null)
  const clear = () => {
    depth.current = 0
    clearTimeout(timer.current)
    setState({ over: false, ok: false })
  }
  const props = {
    onDragEnter(event) {
      const what = currentDrag()
      if (!what) return
      depth.current += 1
      const verdict = judge(what)
      setState({ over: true, ok: verdict.ok })
      if (verdict.ok) event.preventDefault()
      if (onHold && depth.current === 1) {
        clearTimeout(timer.current)
        timer.current = setTimeout(() => onHold(), holdMs)
      }
    },
    onDragOver(event) {
      const what = currentDrag()
      if (!what) return
      const verdict = judge(what)
      if (verdict.ok) {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
      } else event.dataTransfer.dropEffect = 'none'
    },
    onDragLeave() {
      depth.current = Math.max(0, depth.current - 1)
      if (!depth.current) clear()
    },
    onDrop(event) {
      const what = currentDrag()
      clear()
      if (!what) return
      event.preventDefault()
      event.stopPropagation()
      if (judge(what).ok) onDrop(what)
      endDrag()
    },
  }
  return [props, { ...state, armed }]
}

/**
 * The look of a drop target. While a drag is on, every place that takes it shows a dashed outline
 * (armed 'ok') and every place that does not is dimmed (armed 'no': the slate's own folder, a folder
 * the person may not move into); under the pointer a place that takes it is tinted with a solid
 * outline and says "Drop here" (DropHere), one that does not shows not-allowed. One look for tree
 * rows, crumbs, folder tiles and the drop strip.
 */
export function dropSx(drop, rest = {}) {
  if (drop.over && drop.ok) {
    return {
      ...rest,
      outline: '2px solid',
      outlineColor: 'primary.main',
      outlineOffset: '1px',
      bgcolor: (theme) => alpha(theme.palette.primary.main, 0.16),
      boxShadow: (theme) => `0 0 0 4px ${alpha(theme.palette.primary.main, 0.12)}`,
    }
  }
  if (drop.over) return { outline: 'none', ...rest, cursor: 'not-allowed', opacity: 0.45 }
  if (drop.armed === 'ok') return { ...rest, outline: '1.5px dashed', outlineColor: 'primary.main', outlineOffset: '-1px' }
  if (drop.armed === 'no') return { outline: 'none', ...rest, opacity: 0.4 }
  return { outline: 'none', ...rest }
}

/**
 * While slates or a folder are dragged (startDrag), scroll the element in ref when the pointer nears
 * its top or bottom edge (edgeScrollSpeed), so a slate far down the list reaches a folder at the top
 * and a folder far down the tree comes into view. pinned: a selector for what is stuck over the
 * element's top (the breadcrumbs and the drop strip); while they are, the top edge starts under them. Mouse and
 * touchpad drags alike (both are the browser's drag events); a phone never drags here.
 */
export function useEdgeAutoScroll(ref, { pinned = null, enabled = true } = {}) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined
    let y = null
    let x = null
    let frame = 0
    let last = 0
    const stop = () => { cancelAnimationFrame(frame); frame = 0; y = null }
    const tick = () => {
      frame = 0
      const el = ref.current
      // the pointer left the window, or the drag ended without a drop event here
      if (!el || y === null || !current || Date.now() - last > 250) { stop(); return }
      const box = el.getBoundingClientRect()
      if (x < box.left || x > box.right) return
      let { top } = box
      // what is pinned over the top (the crumbs, the drop strip under them), in document order: each
      // that starts at or above the edge so far pushes the edge down to its bottom
      for (const stuck of pinned ? document.querySelectorAll(pinned) : []) {
        const p = stuck.getBoundingClientRect()
        if (p.height && p.top <= top + 1 && p.bottom > top) top = p.bottom
      }
      const speed = edgeScrollSpeed({ y, top, bottom: box.bottom })
      if (!speed) return
      const before = el.scrollTop
      el.scrollTop = before + speed
      if (el.scrollTop !== before) frame = requestAnimationFrame(tick)
    }
    const onOver = (event) => {
      if (!current) return
      x = event.clientX
      y = event.clientY
      last = Date.now()
      if (!frame) frame = requestAnimationFrame(tick)
    }
    document.addEventListener('dragover', onOver, true)
    document.addEventListener('drop', stop, true)
    document.addEventListener('dragend', stop, true)
    return () => {
      document.removeEventListener('dragover', onOver, true)
      document.removeEventListener('drop', stop, true)
      document.removeEventListener('dragend', stop, true)
      stop()
    }
  }, [ref, pinned, enabled])
}
