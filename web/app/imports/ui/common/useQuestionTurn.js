// Whether a question to a new account may come on this page (found-us.mjs foundUsWaits). On a slate: once the person has made
// something on it (a change of theirs, an agent's work kept, or what they saved as a guest), has paused, and no other
// card is up in the canvas's corner. On every other page: at once. Never while a dialog is open: it would hide the card.
import { useEffect, useState } from 'react'
import { FOUND_US_PAUSE_MS, foundUsSlate, foundUsWaits } from '../../api/common/found-us.mjs'
import { nudgeSeenKey } from '../../api/common/guest-save.mjs'
import { TEAMMATE_KEPT_EVENT, teammateKeptKey } from '../../api/common/teammate-nudge.mjs'
import { handsBusy } from '../../api/client/hands.mjs'
import { useGrowthUp } from '../components/CanvasCornerDock'
import { onOwnChange } from './ownChange.mjs'
import useDialogOpen from './useDialogOpen'

const marked = (key) => { try { return Boolean(localStorage.getItem(key)) } catch { return false } }
// the slate the pause was over on, kept for the page: the tips card and the question take turns in one place, and the
// second to come must not wait for another change
let last = null

/** asking: whether there is something to ask at all (a dialog is only looked for then). */
export default function useQuestionTurn(pathname, asking) {
  const shareId = foundUsSlate(pathname)
  const [madeOn, setMadeOn] = useState(last)
  const cards = useGrowthUp()
  useEffect(() => {
    if (!shareId) return undefined
    if (last === shareId) { setMadeOn(shareId); return undefined }
    let timer = null
    // each change starts the pause again, and so does each key (they may be writing to Ask Slatebox) and a press held
    const made = () => {
      clearTimeout(timer)
      timer = setTimeout(() => { if (handsBusy()) made(); else { last = shareId; setMadeOn(shareId) } }, FOUND_US_PAUSE_MS)
    }
    const kept = (event) => { if (event?.detail?.shareId === shareId) made() }
    const typed = () => { if (timer) made() }
    if (marked(nudgeSeenKey(shareId)) || marked(teammateKeptKey(shareId))) made()
    const stop = onOwnChange(shareId, made)
    window.addEventListener(TEAMMATE_KEPT_EVENT, kept)
    window.addEventListener('keydown', typed, true)
    return () => { clearTimeout(timer); stop(); window.removeEventListener(TEAMMATE_KEPT_EVENT, kept); window.removeEventListener('keydown', typed, true) }
  }, [shareId])
  const waits = foundUsWaits({ pathname, madeOn, cards })
  const dialog = useDialogOpen(Boolean(asking) && !waits)
  return !waits && !dialog
}
