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

/**
 * Whether this person may start listening to a call right now, for the Welcome's "Listen to a call": asked again once the
 * payment is on their account (asked: true), so it is the server's answer for the plan they just bought, with their team's
 * and their own switches: live.status, or null until it answers.
 */
export function useLiveAnswer(asked) {
  const [answer, setAnswer] = useState(null)
  useEffect(() => {
    if (!asked || !paymentsHere()) { setAnswer(null); return undefined }
    let mounted = true
    Promise.resolve().then(() => Meteor.callAsync('live.status', {})).then(next => { if (mounted) setAnswer(next || null) }).catch(() => {})
    return () => { mounted = false }
  }, [asked])
  return answer
}
/** Whether they may start listening now. false until the server says yes. */
export const useLiveReady = (asked) => useLiveAnswer(asked)?.available === true
