import { useCallback, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../../api/common/constants'

const AGAIN_MS = 1500
const MOST_ASKS = 60

/**
 * The tags of a list of slates, each with how many it has: [{ tags, total, left } | null, ask]. Slates saved before they
 * had a kind are worked out as the list is asked for, some at a time: until none is left it is asked again, and onSorted()
 * is called once they all are. A failure leaves the tags as they were: the list works without them.
 */
export function useSlateTags({ type, projectId = null, linkKey = null, nested = false, waitingHere = async () => [], onSorted }) {
  const [answer, setAnswer] = useState(null)
  const turn = useRef(0)
  const timer = useRef(null)
  const sorted = useRef(onSorted)
  sorted.current = onSorted
  // slates with words that wait on this device: the server does not know of those (unsaved-here.mjs)
  const here = useRef(waitingHere)
  here.current = waitingHere
  const ask = useCallback(() => {
    const mine = ++turn.current
    clearTimeout(timer.current)
    const once = async (asks) => {
      let got = null
      try {
        const unsaved = await here.current()
        got = await Meteor.callAsync(CONSTANTS.methods.slates.kinds, { type, ...(type === 'project' && { projectId, nested, ...(linkKey && { linkKey }) }), ...(unsaved.length && { unsaved }) })
      } catch { /* the tags stay as they were */ }
      if (mine !== turn.current) return
      if (!Array.isArray(got?.tags)) got = null
      setAnswer((had) => got ?? had ?? { tags: [], total: 0, left: 0 })
      if (got?.left && asks < MOST_ASKS) timer.current = setTimeout(() => once(asks + 1), AGAIN_MS)
      else if (asks > 1) sorted.current?.()
    }
    if (Meteor.userId()) once(1)
  }, [type, projectId, linkKey, nested])
  useEffect(() => () => { turn.current += 1; clearTimeout(timer.current) }, [])
  return [answer, ask]
}
