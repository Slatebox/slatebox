import { useEffect } from 'react'
import { useAtom } from 'jotai'
import { handsOver, makeAtom, typesNext } from '../../jotai/make.mjs'
import { pasteIn } from '../../../api/common/chat-intents/pasted-import.mjs'

/**
 * What stands for useMakeTurn.mjs where the design studio is off (NativeCanvasConversation.jsx NO_ASK): the start page hands words over
 * there too, a drawing's file that was pasted or what stood beside a pasted diagram, and they are said here once.
 */
export default function useHanded({ ready, send, ask, toBox }) {
  const [make, setMake] = useAtom(makeAtom)
  useEffect(() => {
    if (!make || !ready) return
    setMake(null)
    if (typesNext(make)) { toBox?.(); return }
    const words = String(make.text ?? '').trim()
    if (!handsOver(make) || !(words || make.files)) return
    // (what was typed there goes on here: the box has focus, except where a finger would bring up a keyboard)
    if (!globalThis.matchMedia?.('(pointer: coarse)')?.matches) toBox?.()
    if (make.files || pasteIn(words)) ask(words, make.files ?? null)
    else send(words, words)
  }, [make?.at, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  return { all: false }
}
