// Whether a question to a new account may come on this page (found-us.mjs foundUsWaits). On a slate: once the person has made
// something on it (a change of theirs, a Keep, a second ask, Share or a download; also as a guest, before the
// account), has paused, and no other card is up in the canvas's corner. What an agent made for them alone, saved by itself on
// their empty slate (landed.mjs) or built from the start talk (Canvas.jsx startBuilt), is nothing they made. On every other page: at once. Never while a dialog is open: it would hide the card.
import { useEffect, useState } from 'react'
import { useAtomValue } from 'jotai'
import { FOUND_US_PAUSE_MS, foundUsSlate, foundUsWaits } from '../../api/common/found-us.mjs'
import { handsBusy } from '../../api/client/hands.mjs'
import { useGrowthUp } from '../components/CanvasCornerDock'
import { openRoom, presentersOnScreen } from '../jotai/atoms'
import { OWN_USE_EVENT, onOwnChange } from './ownChange.mjs'
import useDialogOpen from './useDialogOpen'

const marked = (key) => { try { return Boolean(sessionStorage.getItem(key)) } catch { return false } }
// said in the tab, for the page that comes back from Google, GitHub or Microsoft with the account
const madeKey = (shareId) => 'slatebox:made-something:' + shareId
// the slate the pause was over on, kept for the page: the tips card and the question take turns in one place, and the
// second to come must not wait for another change
let last = null

/** Whether others look at this screen now: somebody presents on it, or people join its room by phone. */
export function useOnStage() {
  const presenters = useAtomValue(presentersOnScreen)
  const room = useAtomValue(openRoom)
  return presenters > 0 || Boolean(room)
}

/** asking: whether there is something to ask at all (a dialog is only looked for then). */
export default function useQuestionTurn(pathname, asking) {
  const shareId = foundUsSlate(pathname)
  const [madeOn, setMadeOn] = useState(last)
  const cards = useGrowthUp()
  const onStage = useOnStage()
  useEffect(() => {
    if (!shareId) return undefined
    if (last === shareId) { setMadeOn(shareId); return undefined }
    let timer = null
    // each change starts the pause again, and so does each key (they may be writing to Ask Slatebox) and a press held
    const made = () => {
      try { sessionStorage.setItem(madeKey(shareId), '1') } catch { /* private mode: this page still knows */ }
      clearTimeout(timer)
      timer = setTimeout(() => { if (handsBusy()) made(); else { last = shareId; setMadeOn(shareId) } }, FOUND_US_PAUSE_MS)
    }
    const used = (event) => { if (event?.detail?.shareId === shareId) made() }
    const typed = () => { if (timer) made() }
    if (marked(madeKey(shareId))) made()
    const stop = onOwnChange(shareId, made)
    window.addEventListener(OWN_USE_EVENT, used)
    window.addEventListener('keydown', typed, true)
    return () => { clearTimeout(timer); stop(); window.removeEventListener(OWN_USE_EVENT, used); window.removeEventListener('keydown', typed, true) }
  }, [shareId])
  const waits = foundUsWaits({ pathname, madeOn, cards, onStage })
  const dialog = useDialogOpen(Boolean(asking) && !waits)
  return !waits && !dialog
}
