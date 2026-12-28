// Whether a question to a new account may come on this page (found-us.mjs foundUsWaits). On a slate: once the person has made
// something on it (a change of theirs, an agent's work kept, or what they saved as a guest), has paused, and no other
// card is up in the canvas's corner. On every other page: at once.
import { useEffect, useState } from 'react'
import { FOUND_US_PAUSE_MS, foundUsSlate, foundUsWaits } from '../../api/common/found-us.mjs'
import { nudgeSeenKey } from '../../api/common/guest-save.mjs'
import { TEAMMATE_KEPT_EVENT, teammateKeptKey } from '../../api/common/teammate-nudge.mjs'
import { useGrowthUp } from '../components/CanvasCornerDock'
import { onOwnChange } from './ownChange.mjs'

const marked = (key) => { try { return Boolean(localStorage.getItem(key)) } catch { return false } }

export default function useQuestionTurn(pathname) {
  const shareId = foundUsSlate(pathname)
  const [madeOn, setMadeOn] = useState(null)
  const cards = useGrowthUp()
  useEffect(() => {
    if (!shareId) return undefined
    let timer = null
    // each change starts the pause again: never in the middle of their work
    const made = () => { clearTimeout(timer); timer = setTimeout(() => setMadeOn(shareId), FOUND_US_PAUSE_MS) }
    const kept = (event) => { if (event?.detail?.shareId === shareId) made() }
    if (marked(nudgeSeenKey(shareId)) || marked(teammateKeptKey(shareId))) made()
    const stop = onOwnChange(shareId, made)
    window.addEventListener(TEAMMATE_KEPT_EVENT, kept)
    return () => { clearTimeout(timer); stop(); window.removeEventListener(TEAMMATE_KEPT_EVENT, kept) }
  }, [shareId])
  return !foundUsWaits({ pathname, madeOn, cards })
}
