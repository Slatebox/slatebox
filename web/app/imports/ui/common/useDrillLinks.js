// Drill links (drill-links.mjs): a click or tap on a note's "… ›" line that links to another slate of this
// app opens that slate here, in view and edit modes, with a mouse or a finger. The press is taken before
// the engine sees it (listeners on the canvas, capturing): otherwise the engine selects the note, and with
// it every note of its group (the legend card's seven notes, a part and its icon), and nothing opens. The
// rest of the note, and every other note, selects as before; a press that moves is not a click (and a
// drag is started from the note's other parts). On a slate only viewed, a press anywhere on such a note
// opens the slate here (the engine would open it in a new tab). The engine's "↗" badge on such a note opens the slate in
// this tab too. Cmd/Ctrl opens it in a new tab; Shift leaves the press to the engine (add to selection).
import { useEffect } from 'react'
import { drillTarget, isClick } from '/imports/api/common/drill-links.mjs'

const HOVER = 'sb-drill-hover'

function hoverStyle() {
  if (typeof document === 'undefined' || document.getElementById('sb-drill-hover-style')) return
  const style = document.createElement('style')
  style.id = 'sb-drill-hover-style'
  style.textContent = `.${HOVER}, .${HOVER} * { cursor: pointer !important; }`
  document.head.appendChild(style)
}

/**
 * @param {object|null} slate the canvas's slate (null: off)
 * @param {string} canvasId the canvas element's id
 * @param {(path: string) => void} navigate the router's navigate
 * @param {boolean} [sheet] a phone: a press on the rest of a linked note goes to the engine, and the host's
 *   sheet (drillTarget's `sheet`)
 */
export default function useDrillLinks(slate, canvasId, navigate, sheet = false) {
  useEffect(() => {
    const canvas = slate?.v2 && document.getElementById(canvasId)
    if (!canvas) return undefined
    const { v2 } = slate
    hoverStyle()
    let press = null
    let doneAt = 0
    const swallow = (event) => {
      event.stopPropagation()
      if (event.cancelable) event.preventDefault()
    }
    const at = (event) => ({ x: event.clientX, y: event.clientY })
    const onDown = (event) => {
      if (event.isPrimary === false) { press = null; return }
      if (event.button > 0 || event.shiftKey) { press = null; return }
      const path = drillTarget(v2, event.target, at(event), { touch: event.pointerType === 'touch', readOnly: Boolean(v2.isReadOnly?.()), sheet })
      press = path ? { path, from: at(event), pointerId: event.pointerId, newTab: event.metaKey || event.ctrlKey } : null
      if (press) swallow(event)
    }
    const onUp = (event) => {
      if (!press || event.pointerId !== press.pointerId) return
      const { path, from, newTab } = press
      press = null
      doneAt = Date.now()
      swallow(event)
      if (!isClick(from, at(event))) return
      canvas.classList.remove(HOVER)
      if (newTab) window.open(path, '_blank', 'noopener')
      else navigate(path)
    }
    // The mouse and touch events of the same press, and its click, never reach the engine either.
    const onFollower = (event) => { if (press || Date.now() - doneAt < 700) swallow(event) }
    const onCancel = () => { press = null }
    const onMove = (event) => {
      if (event.buttons || event.pointerType === 'touch') return
      canvas.classList.toggle(HOVER, Boolean(drillTarget(v2, event.target, at(event), { readOnly: Boolean(v2.isReadOnly?.()), sheet })))
    }
    const listen = [
      ['pointerdown', onDown], ['pointerup', onUp], ['pointercancel', onCancel], ['pointermove', onMove],
      ['mousedown', onFollower], ['mouseup', onFollower], ['touchstart', onFollower], ['touchend', onFollower],
      ['click', onFollower], ['dblclick', onFollower],
    ]
    for (const [name, handler] of listen) canvas.addEventListener(name, handler, { capture: true, passive: false })
    return () => {
      for (const [name, handler] of listen) canvas.removeEventListener(name, handler, { capture: true })
      canvas.classList.remove(HOVER)
    }
  }, [slate, canvasId, navigate, sheet])
}
