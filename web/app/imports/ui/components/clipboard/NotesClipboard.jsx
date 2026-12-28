// Copy and Paste of notes on the canvas (its own chunk): Ctrl or Cmd+C and V, and a phone's Copy and Paste buttons.
// What it does is copyLayer.mjs; here it hears whether this person may copy or paste, and says its sentences.
import React from 'react'
import { useSetAtom } from 'jotai'
import { globalMessage } from '../../jotai/atoms'
import { WAITING, createNotesClipboard } from './copyLayer.mjs'
import { knowsFonts } from '../../../api/client/planFonts.mjs'
import { loadDesign, loadPages } from 'slateboxjs'

const designParts = () => Promise.all([loadDesign(), loadPages()])

/** arrive(from): tells the server that notes of that slate (its id) are about to come onto this one. */
export default function NotesClipboard({ slate, mayCopy = false, mayPaste = false, arrive }) {
  const engine = slate?.v2
  const setMessage = useSetAtom(globalMessage)
  const may = React.useRef({})
  may.current = { copy: mayCopy, paste: mayPaste, arrive }
  React.useEffect(() => {
    if (!engine) return undefined
    const layer = createNotesClipboard({
      engine, may: () => may.current, slateId: slate.options?.id, arrive: async (from) => may.current.arrive?.(from), designParts, knowsFonts,
      // (one with a button holds until the wait it speaks of is over or called off: closed by a click beside it, the paste would go on unseen)
      say: (text, severity = 'info', action = null) => setMessage({ visible: true, text, severity, autoHide: 5000, ...(action && { action, holds: true }) }),
      hush: () => setMessage((now) => (now.action?.label === 'Cancel' && now.text === WAITING ? { ...now, visible: false } : now)),
    })
    return layer.stop
  }, [engine, slate, setMessage])
  return null
}
