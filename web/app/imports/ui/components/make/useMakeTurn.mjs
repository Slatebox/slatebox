import { useEffect, useState } from 'react'
import { useAtom } from 'jotai'
import { handsOver, makeAtom, typesNext } from '../../jotai/make.mjs'
import { makeOf } from '../../../api/common/make/list.mjs'
import { makeMessage } from '../../../api/common/make/message.mjs'
import { BOARD_ENTRY, firstAsk, paneGoal } from '../../../api/common/make/pane.mjs'

/**
 * What the start page or the empty slate's card handed over, done once in Ask Slatebox as if it had been picked or typed there:
 * words are sent, a pick with none is asked its question, a board is shown to keep, a picture opens its reader.
 * → { all }: the card's See everything was pressed.
 */
export default function useMakeTurn({ ready, askGoal, addEntry, openPicture, send, toBox }) {
  const [make, setMake] = useAtom(makeAtom)
  const [all, setAll] = useState(false)
  useEffect(() => {
    if (!make || !ready) return
    setMake(null)
    if (typesNext(make)) { toBox?.(); return }
    if (!handsOver(make)) return
    const row = makeOf(make.make), words = String(make.text ?? '').trim()
    if (make.all) setAll(true)
    else if (row?.opens === 'picture') openPicture()
    else if (words) {
      // the page has asked already; the card has not
      const missing = make.via === 'card' ? firstAsk(words, { on: true }) : null
      if (missing) askGoal(missing)
      else send(makeMessage(row, words))
    } else if (row && BOARD_ENTRY[row.id]) addEntry(BOARD_ENTRY[row.id])
    else if (row) askGoal(paneGoal(row))
  }, [make?.at, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  return { all }
}
