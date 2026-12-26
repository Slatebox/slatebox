// Beside a board Slatebox made for this person: where its cards come from (tool-boards.mjs). A tool's board says what was
// read, or plainly why it is empty, with the one press that helps; example cards are called examples, with one press that
// clears them. Its owner only: the slate sends boardSource to nobody else. Loaded only with a slate that has one.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Button from '@mui/material/Button'
import CONSTANTS from '../../../api/common/constants'
import { EXAMPLE_WORDS, sourceWords } from '../../../api/common/tool-boards.mjs'
import useCanvasReserve from '../../common/useCanvasReserve'
import BalancedCard from '../cards/BalancedCard'
import { CornerDockItem, DOCK_ORDER } from '../CanvasCornerDock'

const M = CONSTANTS.methods.boardSource
const act = { textTransform: 'none', fontWeight: 600, minHeight: 36 }

function SourceCard({ label, busy, error, onClose, actions, children }) {
  const reserve = useCanvasReserve()
  return (
    <BalancedCard ref={reserve} kind="board-source" dense role="region" aria-label={label} data-board-source="" aria-busy={busy || undefined}
      onClose={onClose} closeLabel="Put this away" title={label} actions={actions} sx={{ width: 320, maxWidth: 'min(100%, calc(100vw - 32px))' }}>
      <span role="status" aria-live="polite">{children}</span>
      {error && <span role="alert" data-board-source-error=""> {error}</span>}
    </BalancedCard>
  )
}

/** shareId: the slate. sources: its options.boardSource. */
export default function BoardSourceCard({ shareId, sources }) {
  const [now, setNow] = useState(sources || {})
  const [away, setAway] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const entries = Object.entries(now).filter(([boardId, source]) => source && !away[boardId])
  const examples = entries.filter(([, source]) => source.from === 'examples')
  const tools = entries.filter(([, source]) => source.from === 'tool')
  if (!examples.length && !tools.length) return null

  const answerExamples = async (keep) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await Meteor.callAsync(M.examples, { shareId, keep })
      setNow((held) => Object.fromEntries(Object.entries(held).filter(([, source]) => source?.from !== 'examples')))
    } catch {
      setError('That could not be done just now. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <CornerDockItem order={DOCK_ORDER.source}>
      {tools.map(([boardId, source]) => (
        <SourceCard key={boardId} label={`From ${source.name}`} onClose={() => setAway((held) => ({ ...held, [boardId]: true }))}>
          {sourceWords(source).text}
        </SourceCard>
      ))}
      {!tools.length && examples.length > 0 && (
        <SourceCard label="Example cards" busy={busy} error={error} onClose={() => setAway((held) => ({ ...held, ...Object.fromEntries(examples.map(([boardId]) => [boardId, true])) }))}
          actions={<>
            <Button size="small" variant="contained" sx={act} aria-disabled={busy || undefined} data-examples-clear="" onClick={() => answerExamples(false)}>{EXAMPLE_WORDS.clear}</Button>
            <Button size="small" sx={act} aria-disabled={busy || undefined} data-examples-keep="" onClick={() => answerExamples(true)}>{EXAMPLE_WORDS.keep}</Button>
          </>}>
          {EXAMPLE_WORDS.text}
        </SourceCard>
      )}
    </CornerDockItem>
  )
}
