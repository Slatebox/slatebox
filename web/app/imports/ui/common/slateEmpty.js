// Whether the slate on the page holds nothing yet: its start card shows then (SlateWelcome), and the card about the people
// who worked on it together waits (TogetherCardDock).
import { useEffect, useState } from 'react'

/** No note in its data and none drawn (a board's lanes are drawn as notes). slate: the engine's own. */
export function slateIsEmpty(slate, canvas) {
  const notes = slate?.v2?.getAllNodes?.() ?? slate?.nodes?.allNodes ?? []
  return notes.length === 0 && !canvas?.querySelector('g[data-node-id]')
}

/**
 * The open slate is empty, or not here yet. slate: the page's copy of it (currentSlate); a drawing keeps no notes and is
 * never empty. watching: only then the canvas is looked at, as its drawing changes. No slate on the page: false.
 */
export default function useSlateEmpty({ shareId, slate, watching }) {
  const [filled, setFilled] = useState(null) // the slate that was seen with a note on it
  const here = Boolean(shareId && slate?.shareId === shareId)
  const drawing = here && Boolean(slate.creativeKind) && slate.creativeKind !== 'workshop'
  const look = Boolean(watching && here && !drawing)
  useEffect(() => {
    if (!look) return undefined
    const canvas = document.getElementById('slateCanvas')
    let frame = 0
    const check = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setFilled(slateIsEmpty(window.slate, canvas) ? null : shareId)) }
    check()
    const observer = typeof MutationObserver === 'function' && canvas ? new MutationObserver(check) : null
    observer?.observe(canvas, { childList: true, subtree: true })
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); setFilled(null) }
  }, [look, shareId])
  return Boolean(slate) && !drawing && !(here && filled === shareId)
}
