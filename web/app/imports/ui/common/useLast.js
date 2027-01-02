import { useEffect, useRef } from 'react'
import { LEAVING } from '../../api/common/leave-save.mjs'

/** A choice that is made of many small steps: keep(value) once they have been quiet, and at the latest when what offers it goes. */
export function useLast(keep, quiet) {
  const last = useRef({})
  last.current.keep = keep
  const flush = () => { const { timer, value } = last.current; clearTimeout(timer); if (!('value' in last.current)) return; delete last.current.value; last.current.keep(value) }
  useEffect(() => flush, [])
  return { flush, put(value, { held = false } = {}) { clearTimeout(last.current.timer); last.current.value = value; if (!held) last.current.timer = setTimeout(flush, quiet) } }
}

/** Runs `end` as the page is hidden or goes, before the page's own last save is made (leave-save.mjs). */
export function useBeforeLeaving(end) {
  const now = useRef(end)
  now.current = end
  useEffect(() => {
    const going = () => now.current()
    const hidden = () => { if (document.visibilityState === 'hidden') now.current() }
    window.addEventListener(LEAVING, going)
    window.addEventListener('visibilitychange', hidden, true) // (on its way down: the save listens on the document)
    return () => { window.removeEventListener(LEAVING, going); window.removeEventListener('visibilitychange', hidden, true) }
  }, [])
}
