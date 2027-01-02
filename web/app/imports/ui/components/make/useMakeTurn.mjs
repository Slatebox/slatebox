import { useEffect, useState } from 'react'
import { useAtom } from 'jotai'
import { handsOver, makeAtom, typesNext } from '../../jotai/make.mjs'
import { pasteIn } from '../../../api/common/chat-intents/pasted-import.mjs'
import { makeOf } from '../../../api/common/make/list.mjs'
import { designHere } from '../../../api/common/design/flag.mjs'
import { makeMessage } from '../../../api/common/make/message.mjs'
import { lookAsk } from '../../../api/common/make/ready-look.mjs'
import { BOARD_ENTRY, firstAsk, paneGoal } from '../../../api/common/make/pane.mjs'

/**
 * What the start page or the empty slate's card handed over, done once in Ask Slatebox as if it had been picked or typed there:
 * words are sent (with their files), a pick with none is asked its question, a board is shown to keep, a picture opens its reader.
 * → { all }: the card's See everything was pressed.
 */
export default function useMakeTurn({ ready, askGoal, addEntry, openPicture, send, ask, toBox }) {
  const [make, setMake] = useAtom(makeAtom)
  const [all, setAll] = useState(false)
  useEffect(() => {
    if (!make || !ready) return
    setMake(null)
    if (typesNext(make)) { toBox?.(); return }
    if (!handsOver(make)) return
    // what was typed there goes on here: the message box has focus (a finger would bring up a phone's keyboard)
    if ((make.files || String(make.text ?? '').trim()) && !globalThis.matchMedia?.('(pointer: coarse)')?.matches) toBox?.()
    const row = makeOf(make.make), words = String(make.text ?? '').trim()
    if (make.all) setAll(true)
    // a diagram they pasted: drawn by its importer, whatever its notes name
    else if (pasteIn(words, make.files)) ask(words, make.files ?? null)
    // files, or words nobody read as a kind: sent as they are, as from the message box
    else if (make.files && !(row && words)) ask(words, make.files)
    else if (row?.opens === 'picture') openPicture()
    else if (lookAsk(words)) send(words) // "Show me your newsletters": to look, not to make one
    else if (words) {
      // the page has asked already; the card has not, nor could the page before the app was here (asks: "A party for Mia" sent with
      // Invitation pressed names no invitation by itself)
      const asks = make.files ? null : firstAsk(words, { on: true, tag: make.asks ? row?.id : null }), missing = make.via === 'card' || (asks?.need === 'story' && designHere()) ? asks : null
      if (missing) askGoal(missing)
      else send(makeMessage(row, words), words, make.files ?? null)
    } else if (row && BOARD_ENTRY[row.id]) addEntry(BOARD_ENTRY[row.id])
    else if (row) askGoal(paneGoal(row))
  }, [make?.at, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  return { all }
}
