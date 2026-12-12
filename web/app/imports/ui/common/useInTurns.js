import { startTransition, useEffect, useState } from 'react'
import { browserPause } from '../../api/client/boot-slices.mjs'
import { IN_TURNS, shownNow, nextShown } from '../../api/client/in-turns.mjs'

const pause = typeof window !== 'undefined' ? browserPause(window) : null

/**
 * How many of a list's `total` items to draw now (imports/api/client/in-turns.mjs): `first` at once, then `step` more a
 * turn, each turn a render of its own after the browser has had the thread back, until all are drawn. A new list (a new
 * `key`: a filter, a search) starts again. With no way to pause, all at once.
 */
export default function useInTurns(total, key = '', { first = IN_TURNS.first, step = IN_TURNS.step } = {}) {
  const [turns, setTurns] = useState({ key, shown: 0 })
  const shown = pause ? shownNow(turns.key === key ? turns.shown : 0, total, { first }) : total
  useEffect(() => {
    if (shown >= total) return undefined
    let gone = false
    pause().then(() => {
      if (!gone) startTransition(() => setTurns({ key, shown: nextShown(shown, total, step) }))
    })
    return () => { gone = true }
  }, [shown, total, key, step])
  return shown
}
