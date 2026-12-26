// An agent moved, added or took away cards on a board this person has open: one quiet line at the foot of the screen
// ("Claude moved 'Book the hill' to Done", several in a row as one: "Claude moved 4 cards"), with Undo for those who
// may edit. It takes its turn at the one bottom place (bottom-popups.mjs), goes by itself, never moves (so reduced
// motion has nothing to calm) and is read out by screen readers. Undo takes back the agent's own receipt, and only
// while nothing on the board has changed since: the server says plainly when it can't (agent-board-moves.js).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Paper from '@mui/material/Paper'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { SlateOperationRuns } from '../../../api/common/models'
import { useBottomTurn } from '../../../api/client/bottom-popups.mjs'
import { movesToTell } from '../../../api/common/agent-board-moves.mjs'

/** How long a line stays when nobody touches it. */
export const SHOWN_MS = 8000

/** The day's agent changes to this slate's boards, as the server sends them to someone who may edit it. */
export function useAgentBoardMoves(shareId, canEdit) {
  return useTracker(() => {
    if (!shareId || !canEdit) return []
    Meteor.subscribe('agentBoardMoves', shareId)
    return SlateOperationRuns.find({ $or: [{ agent: { $exists: true } }, { undoes: { $exists: true } }] }, { sort: { createdAt: 1 } }).fetch()
  }, [shareId, canEdit])
}

const reason = (error) => error?.reason || 'That could not be undone. Move the card back yourself.'

/** Undo, newest change first; a refusal stops there and is said as it is. */
export async function undoMoves(shareId, receiptIds, call = (...args) => Meteor.callAsync(...args)) {
  for (const receiptId of receiptIds) await call('agentBoardMoves.undo', shareId, receiptId)
}

export default function AgentBoardMoves({ slate, canEdit = false, phone = false }) {
  const shareId = slate?.shareId
  const receipts = useAgentBoardMoves(shareId, canEdit)
  // Only what happens while the slate is open is told: what came before is in the slate's activity.
  const [since] = React.useState(() => Date.now())
  const [gone, setGone] = React.useState(() => new Set())
  const [said, setSaid] = React.useState(null) // { key, text, alert }
  const [busy, setBusy] = React.useState(false)
  const lines = movesToTell(receipts, since)
  const line = lines.filter((item) => !gone.has(item.key)).at(-1) ?? null
  const shown = said ?? line
  const up = Boolean(shown)
  const turn = useBottomTurn('agentMove', up)
  const hovered = React.useRef(false)
  const close = React.useCallback(() => {
    setSaid(null)
    if (line) setGone((was) => new Set([...was, line.key]))
  }, [line])
  // Gone by itself, unless the person is reading it or is about to press Undo.
  React.useEffect(() => {
    if (!up || !turn || busy) return undefined
    const timer = setTimeout(() => { if (!hovered.current) close() }, SHOWN_MS)
    return () => clearTimeout(timer)
  }, [up, turn, busy, shown?.key, shown?.text, close])
  const press = async () => {
    if (!line) return
    setBusy(true)
    try {
      await undoMoves(shareId, line.receiptIds)
      setGone((was) => new Set([...was, line.key]))
      setSaid({ key: `${line.key}:undone`, text: 'Undone.' })
    } catch (error) {
      setGone((was) => new Set([...was, line.key]))
      setSaid({ key: `${line.key}:refused`, text: reason(error), alert: true })
    }
    setBusy(false)
  }
  if (!shown || !turn) return null
  const place = { position: 'fixed', left: '50%', transform: 'translateX(-50%)', zIndex: 1300, ...(phone ? { top: 12 } : { bottom: 76 }) }
  return (
    <Paper
      elevation={3}
      role={shown.alert ? 'alert' : 'status'}
      aria-live={shown.alert ? 'assertive' : 'polite'}
      data-agent-move=""
      onMouseEnter={() => { hovered.current = true }}
      onMouseLeave={() => { hovered.current = false }}
      onFocus={() => { hovered.current = true }}
      onBlur={() => { hovered.current = false }}
      sx={{ ...place, width: 'min(460px, calc(100% - 24px))', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', alignItems: 'center', columnGap: 0.5, pl: 2, pr: 0.5, py: 0.5, fontSize: 14, lineHeight: 1.4, borderRadius: 2 }}
    >
      <Box sx={{ py: 0.75, overflowWrap: 'anywhere' }} data-agent-move-text="">{shown.text}</Box>
      {!said && canEdit ? (
        <Button size="small" disabled={busy} onClick={press} sx={{ minHeight: 44, textTransform: 'none' }} data-agent-move-undo="">Undo</Button>
      ) : <span />}
      <IconButton aria-label="Close" sx={{ width: 44, height: 44 }} onClick={close} data-agent-move-close=""><CloseIcon fontSize="small" /></IconButton>
    </Paper>
  )
}
