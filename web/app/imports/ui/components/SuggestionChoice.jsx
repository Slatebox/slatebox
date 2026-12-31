// Keep and Discard for a suggestion placed from the conversation (suggestion-view.mjs), beside its reply: the same
// decision as the canvas frame's Keep all / Discard all (decideSuggestions), read from the same published action,
// so deciding in either place resolves both. "Show it" brings it into view again after the person moved away.
// What a Keep left out, because someone had newer words, another place or other colors in the note, stands here with a button
// that uses the agent's after all: Undo brings the newer ones back.
import React, { useEffect, useRef, useState } from 'react'
import { useAtomValue } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { NOTE_NOT_THERE, agentControlsAtom, decideSuggestions, putAgentWords, revealSuggestion, useAgentSuggestions } from './AgentPresenceListener'
import { USE_WORDS, actionChoice, leftWords, useWords, wordsLeftOut } from '../../api/common/suggestion-view.mjs'
import { keepWord, notesGone, removeSays } from '../../api/common/note-suggestions.mjs'

function AgentWords({ shareId, words }) {
  const canEdit = useAtomValue(agentControlsAtom)
  const [said, setSaid] = useState('')
  const label = useWords(words), done = label === USE_WORDS ? 'The agent’s words are in the note now. Undo brings the other words back.' : 'The agent’s version is on the slate now. Undo brings the other one back.'
  const use = async () => {
    try {
      setSaid((await putAgentWords(shareId, words)) ? done : NOTE_NOT_THERE)
    } catch (error) { setSaid(error?.reason || error?.message || 'That did not work. Try again.') }
  }
  return (
    <Box data-agent-words="" sx={{ mt: 0.5 }}>
      {label === USE_WORDS && <Typography variant="body2" color="text.secondary">The agent’s version:</Typography>}
      {words.filter(({ text }) => text !== undefined).map(({ nodeId, text }) => <Typography key={nodeId} variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 160, overflow: 'auto' }}>“{text}”</Typography>)}
      {said ? <Typography variant="body2" color="text.secondary" role="status">{said}</Typography>
        : canEdit && <Button size="small" sx={{ ml: -0.5 }} data-agent-words-use="" onClick={use}>{label}</Button>}
    </Box>
  )
}

export default function SuggestionChoice({ shareId, actionId }) {
  const { actions } = useAgentSuggestions(shareId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const state = actionChoice(actions.find((action) => action.actionId === actionId))
  const left = wordsLeftOut(actions.filter((action) => action.actionId === actionId))
  // What keeping it also does (a board it deletes, the slate's real size), in the server's words.
  const alsoSets = actions.find((action) => action.actionId === actionId)?.alsoSets
  // Keep and Discard are in sight as soon as they are there, and stay so while the panel around them settles (on a phone
  // the question alone fills it). Someone who scrolls up, or says something after it, is left where they are.
  const row = useRef(null)
  const waiting = state === 'pending'
  useEffect(() => {
    const area = waiting ? row.current?.closest('[data-conversation-history]') : null
    if (!area || row.current.closest('li')?.nextElementSibling) return undefined
    const toFoot = () => { area.scrollTop = area.scrollHeight }
    toFoot()
    if (typeof ResizeObserver === 'undefined') return undefined
    let height = area.clientHeight
    const watch = new ResizeObserver(() => {
      const atFoot = area.scrollHeight - area.scrollTop - height < 8
      height = area.clientHeight
      if (atFoot) toFoot()
    })
    watch.observe(area)
    return () => watch.disconnect()
  }, [waiting])
  if (!state) return null
  if (state !== 'pending') return (
    <Box data-suggestion-choice={state}>
      <Typography variant="body2" color="text.secondary">{leftWords(actions.find((action) => action.actionId === actionId))}</Typography>
      {left.length > 0 && <AgentWords shareId={shareId} words={left} />}
    </Box>
  )
  const action = actions.find((one) => one.actionId === actionId), items = action.items.filter((item) => item.state === 'pending' && !item.card)
  const yes = keepWord(items), gone = yes === 'Keep' ? notesGone([action]).replace(', ', 'Also ') : ''
  const choose = async (decision) => {
    setBusy(true)
    setError('')
    try {
      await decideSuggestions(shareId, { decision, actionId }, actions)
    } catch (e) {
      setError(e?.reason || e?.message || 'That did not work. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Box ref={row} data-suggestion-choice="pending" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
      <Button size="small" variant="contained" disabled={busy} data-suggestion-keep="" aria-label={removeSays(items, action.label || 'the agent')} onClick={() => choose('keep')}>{yes}</Button>
      <Button size="small" disabled={busy} data-suggestion-discard="" onClick={() => choose('discard')}>Discard</Button>
      <Button size="small" disabled={busy} data-suggestion-show="" onClick={() => revealSuggestion(shareId, actionId)}>Show it</Button>
      {gone && <Typography variant="body2" color="text.secondary" sx={{ width: '100%' }} data-suggestion-removes="">{gone}.</Typography>}
      {alsoSets && <Typography variant="body2" color="text.secondary" sx={{ width: '100%' }} data-suggestion-also-sets="">{alsoSets}</Typography>}
      {error && <Typography variant="body2" color="error" role="alert">{error}</Typography>}
    </Box>
  )
}
