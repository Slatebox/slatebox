// What agents suggest, for 3D to show (SolidOffer). A part of its own, so the 3D view knows nothing of where suggestions are kept.
import { useEffect } from 'react'
import { decideSuggestions, useAgentSuggestions } from '../AgentPresenceListener'

export default function SolidSuggestions({ shareId, onList, decide }) {
  const { actions } = useAgentSuggestions(shareId)
  const print = JSON.stringify(actions)
  useEffect(() => { onList(actions) }, [print, onList]) // eslint-disable-line react-hooks/exhaustive-deps
  decide.current = (actionId, answer) => decideSuggestions(shareId, { decision: answer === 'keep' ? 'keep' : 'discard', actionId }, actions)
  return null
}
