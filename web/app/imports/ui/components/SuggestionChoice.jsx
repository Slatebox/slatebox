// Keep and Discard for a suggestion placed from the conversation (suggestion-view.mjs), beside its reply: the same
// decision as the canvas frame's Keep all / Discard all (decideSuggestions), read from the same published action,
// so deciding in either place resolves both. "Show it" brings it into view again after the person moved away.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { decideSuggestions, revealSuggestion, useAgentSuggestions } from './AgentPresenceListener'
import { CHOICE_WORDS, actionChoice } from '../../api/common/suggestion-view.mjs'

export default function SuggestionChoice({ shareId, actionId }) {
  const { actions } = useAgentSuggestions(shareId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const state = actionChoice(actions.find((action) => action.actionId === actionId))
  // What keeping it also does to the slate's real size, in the server's words.
  const alsoSets = actions.find((action) => action.actionId === actionId)?.alsoSets
  if (!state) return null
  if (state !== 'pending') return <Typography variant="body2" color="text.secondary" data-suggestion-choice={state}>{CHOICE_WORDS[state]}</Typography>
  const choose = async (decision) => {
    setBusy(true)
    setError('')
    try {
      await decideSuggestions(shareId, { decision, actionId })
    } catch (e) {
      setError(e?.reason || e?.message || 'That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Box data-suggestion-choice="pending" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
      <Button size="small" variant="contained" disabled={busy} data-suggestion-keep="" onClick={() => choose('keep')}>Keep</Button>
      <Button size="small" disabled={busy} data-suggestion-discard="" onClick={() => choose('discard')}>Discard</Button>
      <Button size="small" disabled={busy} data-suggestion-show="" onClick={() => revealSuggestion(shareId, actionId)}>Show it</Button>
      {alsoSets && <Typography variant="body2" color="text.secondary" sx={{ width: '100%' }} data-suggestion-also-sets="">{alsoSets}</Typography>}
      {error && <Typography variant="body2" color="error" role="alert">{error}</Typography>}
    </Box>
  )
}
