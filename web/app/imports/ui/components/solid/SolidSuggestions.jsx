// What agents suggest, for 3D to show (SolidOffer). A part of its own, so the 3D view knows nothing of where suggestions are kept.
import { useEffect } from 'react'
import { decideSuggestions, useAgentSuggestions } from '../AgentPresenceListener'
import { useAsksToKeep } from '../suggestions/otherKeep.mjs'

export default function SolidSuggestions({ shareId, onList, decide }) {
  const { actions } = useAgentSuggestions(shareId)
  useAsksToKeep() // 3D has a Keep of its own (SolidOffer)
  const print = JSON.stringify(actions)
  useEffect(() => { onList(actions) }, [print, onList]) // eslint-disable-line react-hooks/exhaustive-deps
  // drawn: the list the picture on screen was made from, not the newest one: that may not be drawn yet.
  decide.current = (actionId, answer, drawn) => decideSuggestions(shareId, { decision: answer === 'keep' ? 'keep' : 'discard', actionId }, drawn)
  return null
}
