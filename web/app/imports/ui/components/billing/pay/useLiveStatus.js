import { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { paymentsHere } from './pay-env'

// live.status for this person (enterprise/server/live: whether listening to calls is on here, and their plan), for the
// pay sheet's "what you get" rows (pay-copy.mjs liveIncluded). Asked once a page where payments are taken; where Live
// is not on this server the method is missing, the ask fails and the rows leave Slatebox Live out.
let liveStatusAsk = null
export default function useLiveStatus(needed = true) {
  const [status, setStatus] = useState(null)
  useEffect(() => {
    if (!needed || !paymentsHere()) return undefined
    let mounted = true
    liveStatusAsk ||= Promise.resolve().then(() => Meteor.callAsync('live.status', {})).catch(() => { liveStatusAsk = null; return null })
    liveStatusAsk.then(next => { if (mounted) setStatus(next || null) })
    return () => { mounted = false }
  }, [needed])
  return status
}
