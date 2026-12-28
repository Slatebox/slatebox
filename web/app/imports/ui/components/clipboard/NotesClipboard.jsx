// Copy and Paste of notes on the canvas (its own chunk): Ctrl or Cmd+C and V, and a phone's Copy and Paste buttons.
// What it does is copyLayer.mjs; here it hears whether this person may copy or paste, and says its sentences.
import React from 'react'
import { useSetAtom } from 'jotai'
import { globalMessage } from '../../jotai/atoms'
import { createNotesClipboard } from './copyLayer.mjs'
import { knowsFonts } from '../../../api/client/planFonts.mjs'
import { loadDesign, loadPages } from 'slateboxjs'

const designParts = () => Promise.all([loadDesign(), loadPages()])

export default function NotesClipboard({ slate, mayCopy = false, mayPaste = false }) {
  const engine = slate?.v2
  const setMessage = useSetAtom(globalMessage)
  const may = React.useRef({})
  may.current = { copy: mayCopy, paste: mayPaste }
  React.useEffect(() => {
    if (!engine) return undefined
    const layer = createNotesClipboard({
      engine, may: () => may.current, designParts, knowsFonts,
      say: (text, severity = 'info') => setMessage({ visible: true, text, severity, autoHide: 5000 }),
    })
    return layer.stop
  }, [engine, setMessage])
  return null
}
