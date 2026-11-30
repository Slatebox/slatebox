// Drag and drop on the project page (native HTML5, no library): what is being dragged (slates or a
// folder) while it is, so a drop target can say whether it takes it before the drop (a drag's data
// cannot be read until then), and the drop target's handlers. Every drop also has a keyboard way:
// Move to… (MoveToFolderDialog).
import { useRef, useState } from 'react'
import { dragWords } from './projectsModel.mjs'

export const DRAG_TYPE = 'application/x-slatebox-project-item'
let current = null

/** what: { kind: 'slates', slates: [{ shareId, userId, projectId, name }] } or { kind: 'folder', folder } */
export function startDrag(event, what) {
  current = what
  try {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(DRAG_TYPE, '1')
    // Firefox starts a drag only with some data set
    event.dataTransfer.setData('text/plain', what.kind === 'folder' ? what.folder.name : what.slates.map((s) => s.name).join('\n'))
    if (what.kind === 'slates' && what.slates.length > 1 && typeof document !== 'undefined') {
      // the picture under the pointer says how many go
      const ghost = document.createElement('div')
      ghost.textContent = dragWords(what.slates.length)
      Object.assign(ghost.style, { position: 'fixed', top: '-100px', left: '-100px', padding: '6px 12px', borderRadius: '16px', background: '#1f5f8b', color: '#fff', font: '600 14px system-ui, sans-serif' })
      document.body.appendChild(ghost)
      event.dataTransfer.setDragImage(ghost, 10, 10)
      setTimeout(() => ghost.remove(), 0)
    }
  } catch {
    // a browser without dataTransfer: the drag still carries `current`
  }
}
export const endDrag = () => { current = null }
export const currentDrag = () => current

/**
 * A drop target: judge(what) → { ok, reason } says whether it takes what is being dragged; onDrop(what)
 * does the move; onHold() runs after the pointer rests on it a while (a tree item opens).
 * → [props for the element, { over, ok }]
 */
export function useDropTarget({ judge, onDrop, onHold = null, holdMs = 600 }) {
  const [state, setState] = useState({ over: false, ok: false })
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
  return [props, state]
}
