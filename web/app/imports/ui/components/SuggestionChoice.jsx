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
  if (!state) return null
  if (state !== 'pending') return (
    <Typography variant="body2" data-suggestion-choice={state} sx={{
      color: "text.secondary"
    }}>{CHOICE_WORDS[state]}</Typography>
  );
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
      {error && <Typography variant="body2" color="error" role="alert">{error}</Typography>}
    </Box>
  )
}
