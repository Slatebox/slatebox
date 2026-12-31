// Versions › Changes, on a slate with boards: who changed what, and when, newest first (server/board-changes, read through
// versions.list). Pressing one closes the window and shows the card; a card that is off the board by now is only read.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import { byDay, keptSince } from '../../../api/common/board-change-words.mjs'

const PAGE = 50

/** The first page for the window: { changes, total, since }, or null for who may not read them (or a slate that keeps none). */
export async function readBoardChanges(shareId, skip = 0) {
  const out = await Meteor.callAsync('versions.list', { shareId, skip, limit: PAGE })
  return Array.isArray(out?.changes) ? { changes: out.changes, total: out.changeCount ?? out.changes.length, since: out.changesSince } : null
}

const clock = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
// A change made without a connection stands at the time it was made; when it reached everybody is said beside it.
const savedAt = ({ at, arrived }) => (at === arrived ? 'then' : new Date(at).toDateString() === new Date(arrived).toDateString() ? clock(arrived)
  : `${new Date(arrived).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${clock(arrived)}`)
const row = { display: 'flex', width: '100%', gap: 2, alignItems: 'baseline', justifyContent: 'space-between', textAlign: 'left', px: 1.5, py: 1, borderRadius: 1.5 }

export default function BoardChanges({ shareId, first, onRefused, onShow }) {
  const [list, setList] = useState(first)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const box = useRef(null)
  const shown = useRef(first.changes.length)
  // (the last page takes Show more with it: the keyboard goes to the list, so Escape and Tab go on from there, unless it went elsewhere)
  useEffect(() => {
    if (list.changes.length > shown.current && list.changes.length >= list.total && (document.activeElement ?? document.body) === document.body) box.current?.focus({ preventScroll: true })
    shown.current = list.changes.length
  }, [list])

  async function more() {
    if (busy) return
    setBusy(true)
    setFailed('')
    try {
      const next = await readBoardChanges(shareId, list.changes.length)
      if (!next) { onRefused(); return }
      const had = new Set(list.changes.map((one) => one.changeId))
      const fresh = next.changes.filter((one) => !had.has(one.changeId))
      setList({ since: list.since, changes: [...list.changes, ...fresh], total: fresh.length ? next.total : 0 })
    } catch (error) {
      // (no longer theirs to read, as after leaving the team: nothing of it stays)
      if (['forbidden', 'workshop_slate', 'not_found'].includes(error.error)) { onRefused(); return }
      setFailed(error.reason || error.message)
    } finally {
      setBusy(false)
    }
  }

  if (!list.changes.length) return <Box sx={{ py: { xs: 2, sm: 3 } }} data-testid="board-changes-none">No changes yet. {keptSince(list.since)}</Box>
  return (
    <Box ref={box} tabIndex={-1} sx={{ py: { xs: 1, sm: 2 }, mx: -1.5, maxHeight: '60vh', overflowY: 'auto', outline: 'none' }} data-testid="board-changes">
      {byDay(list.changes).map(({ day, changes }) => (
        <Box key={day} component="section" sx={{ mb: 2 }}>
          <Typography component="h3" variant="subtitle2" color="text.secondary" sx={{ px: 1.5, mb: 0.5 }}>{day}</Typography>
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {changes.map((one) => {
              const words = (
                <>
                  <Typography variant="body2" component="span" sx={{ overflowWrap: 'anywhere' }}>
                    <Box component="span" sx={{ fontWeight: 650 }}>{one.who}</Box>{one.text.slice(one.who.length)}
                  </Typography>
                  <Typography variant="caption" component="time" dateTime={one.at} color="text.secondary" sx={{ flexShrink: 0 }}>{clock(one.at)}{one.arrived ? ` · saved ${savedAt(one)}` : ''}</Typography>
                </>
              )
              return (
                <li key={one.changeId}>
                  {one.here
                    ? <ButtonBase sx={{ ...row, '&:hover, &:focus-visible': { bgcolor: 'action.hover' } }} onClick={() => onShow(one.noteId)} data-board-change={one.noteId}>{words}</ButtonBase>
                    : <Box sx={row} data-board-change="">{words}</Box>}
                </li>
              )
            })}
          </Box>
        </Box>
      ))}
      <Typography variant="caption" component="p" color="text.secondary" sx={{ px: 1.5, m: 0 }}>{keptSince(list.since)}</Typography>
      {failed && <Alert severity="error" sx={{ mb: 1 }}>{failed}</Alert>}
      {list.changes.length < list.total && <Box sx={{ px: 1.5 }}><Button size="small" aria-disabled={busy || undefined} onClick={more}>Show more</Button></Box>}
    </Box>
  )
}
