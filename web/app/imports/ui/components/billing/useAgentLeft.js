import { useCallback, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { agentCountNote } from './agent-count.mjs'
import CONSTANTS from '../../../api/common/constants'

// The free agent allowance's line in a conversation (server/metering/agent-allowance.mjs): after an agent
// request, "You have N free agent requests left today." once few are left (summary.low), or the words for
// none left or paused. Only where the meter runs; nothing for anyone with Pro credits (the method answers null).
// shareId: the slate they are on, whose team may pay past the free ones.
// → [words or null, check()]: call check() after a request the agent answered.
export default function useAgentLeft(shareId) {
  const [words, setWords] = useState(null)
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])
  const check = useCallback(() => {
    if (Meteor.settings.public?.metered !== true) return
    Meteor.callAsync(CONSTANTS.methods.meter.agentAllowance, shareId)
      .then(summary => { if (alive.current) setWords(summary?.low ? [summary.words, agentCountNote(summary)].filter(Boolean).join(' ') : null) })
      .catch(() => {})
  }, [shareId])
  return [words, check]
}
