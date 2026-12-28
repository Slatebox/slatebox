import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import { resolveWorkshopSignals } from 'slateboxjs/workshops/model'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import WarningAmberOutlined from '@mui/icons-material/WarningAmberOutlined'
import { heldNotice, noticeKeeper, savingWatch, standingLines } from '../../../api/common/workshop-notice.mjs'
import { BOARD_STATUS_PLACE } from '../../../api/common/corner-dock.mjs'
import { CornerDockItem, DOCK_ORDER } from '../CanvasCornerDock'

// Kept in the page for screen readers, drawn nowhere.
const visuallyHidden = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }
// A line that may hold a long card name or reason: its words break anywhere and it holds two lines.
const twoLines = { overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minWidth: 0 }
const shownFor = 6000
// A refusal or failure holds three lines; a tap or the keyboard (it can take focus) shows all of it,
// so the part that says what to do is never out of reach on a phone, where there is no hover.
const reasonLines = { ...twoLines, WebkitLineClamp: 3, cursor: 'pointer', borderRadius: 1,
  '&:focus': { display: 'block', overflow: 'visible', WebkitLineClamp: 'none' }, '&:focus-visible': { outline: '2px solid currentColor' } }

/** The save under way as the strip says it: only once it takes a moment, or at once without a connection. */
function useSavingSaid(saving, offline) {
  const [slow, setSlow] = useState(false)
  const watch = useRef(null)
  if (!watch.current) watch.current = savingWatch(setSlow)
  useEffect(() => { watch.current.saving(Boolean(saving)) }, [saving])
  useEffect(() => () => watch.current.stop(), [])
  return Boolean(saving && (slow || offline))
}

// What went wrong or needs care says so in words, with a sign before them; the words keep the ordinary text color
// (4.5:1 on the strip), and only the sign is red (a refusal, a failure) or orange (a warning).
const signed = { display: 'flex', alignItems: 'flex-start', gap: .5, minWidth: 0 }
const sign = { fontSize: 18, mt: '1px', flex: 'none' }

/**
 * What a person may do with the workshop on this slate. Their changes are taken back with the canvas's
 * own Undo and Redo (UndoRedoControls), with the rest of their steps.
 * A small strip in the lower left corner, in that corner's one stack (CanvasCornerDock.jsx: it once placed itself, and
 * lay under Listen to a call), or in the same place where the stack is away (`dock` false: a narrow window's chat);
 * `docked` gives it a row of its own under the canvas instead (a phone, where it would cover a card).
 */
export function WorkshopStatus({ board, docked = false, dock = true, conversationOpen = false, onReview, viewing = false, barSays = false }) {
  const { editable: canEdit, canJoin: mayJoin, joining, saving, offline, error, failure } = board
  const saidSaving = useSavingSaid(saving, offline)
  // while a quick save is under way the line before it stands
  const last = useRef(null)
  last.current = heldNotice(last.current, { saving, notice: board.notice })
  const notice = saidSaving || error ? null : last.current
  // `viewing`: a phone, where slates are only viewed (phoneView.mjs): no Join to edit, and it says View only.
  const editable = canEdit && !viewing
  const canJoin = mayJoin && !viewing && !(docked && joining)
  // An embed is always read-only and says nothing about it.
  // `barSays`: a phone's bar under this strip has Edit, Join to edit or Done, so a "View only" row above it says nothing more.
  const viewOnly = board.ready && !editable && !canJoin && !board.embedded && !barSays
  // A proposal holds the board still until it is answered. With the conversation closed, say so and offer the way back;
  // with it open, its own line says what the preview is: one notice, not two (and no strip with nothing in it).
  const previewing = board.previewing && !conversationOpen
  if (!failure && !canJoin && !viewOnly && !saidSaving && !error && !previewing && !notice) return null
  // Docked, it is drawn over the collaborator names pinned near the bottom of the page, so a
  // name never covers "Join to edit" or another of its buttons.
  const place = docked
    ? { flexShrink: 0, minWidth: 0, borderRadius: 0, borderTop: 1, borderColor: 'divider', position: 'relative', zIndex: 2 }
    : { maxWidth: 'min(420px, 100%)', borderRadius: 2 }
  const strip = <Paper elevation={docked ? 0 : 2} role="group" aria-label="Workshop" sx={{ ...place,
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, px: 1.5, py: .75 }}>
    {canJoin && <>
      <Button variant="contained" size="small" disabled={joining} onClick={board.join}>{joining ? 'Joining…' : 'Join to edit'}</Button>
      <Typography variant="body2">Join as a guest to save changes to this shared slate.</Typography>
    </>}
    {viewOnly && <Typography variant="body2">View only</Typography>}
    {previewing && <Typography variant="body2" role="status">Preview: a proposed change is on the canvas. Cards stay where they are until you keep or discard it.</Typography>}
    {previewing && onReview && <Button variant="contained" size="small" onClick={onReview}>Review proposal</Button>}
    {saidSaving && <Typography variant="body2" role="status">{offline ? 'Offline. Your changes will be saved when the connection is back.' : 'Saving…'}</Typography>}
    {failure && <Box sx={signed}><ErrorOutlineIcon color="error" aria-hidden="true" sx={sign} /><Typography variant="body2" role="alert" tabIndex={0} title={failure} sx={reasonLines}>{failure}</Typography></Box>}
    {failure && board.retryBoard && <Button size="small" onClick={board.retryBoard}>Try again</Button>}
    {error && <Box sx={signed}><ErrorOutlineIcon color="error" aria-hidden="true" sx={sign} /><Typography variant="body2" role="alert" tabIndex={0} title={error} sx={reasonLines}>{error}</Typography></Box>}
    {notice && (notice.rule
      ? <Typography variant="body2" role="status">{notice.text}</Typography>
      : <Box sx={signed}><WarningAmberOutlined color="warning" aria-hidden="true" sx={sign} /><Typography variant="body2" role="status">{notice.text}</Typography></Box>)}
  </Paper>
  if (docked) return strip
  // the item is no wider than the strip it paints (420px): no unseen part beside the strip takes presses meant for the canvas
  return dock ? <CornerDockItem order={DOCK_ORDER.board} fallback={BOARD_STATUS_PLACE} maxWidth="420px">{strip}</CornerDockItem> : <Box sx={BOARD_STATUS_PLACE}>{strip}</Box>
}


/**
 * What the workshop says as it stands: where each token of a map is and what happens there,
 * and each placement outcome. Read aloud when a move changes it, so a move made from the
 * keyboard has an announced result. The board shows where every card is and each stop's outcome,
 * so no line under it repeats them. Placement outcomes are drawn nowhere on the board: a small
 * "Outcomes" button at its top corner lists them at any time. What a change adds (a stop's
 * outcome, a placement's outcome) shows for a moment beside it.
 */
export function WorkshopOutcomes({ workshop }) {
  const map = Boolean(workshop.lanes[0].station)
  const signals = workshop.signals?.length ? resolveWorkshopSignals(workshop) : []
  const lines = standingLines(workshop, signals)
  const said = lines.map(line => line.said).join('\n')
  const before = useRef(null)
  const [notice, setNotice] = useState(null)
  const [listed, setListed] = useState(false)
  const keeper = useRef(null)
  if (!keeper.current) keeper.current = noticeKeeper(setNotice, shownFor)
  useEffect(() => () => keeper.current.stop(), [])
  useEffect(() => {
    const was = before.current
    before.current = lines
    if (was) keeper.current.change(was, lines)
  }, [said])
  if (!map && !signals.length) return null
  const corner = { position: 'absolute', left: 12, zIndex: 5, maxWidth: 'min(420px, calc(100% - 24px))', boxSizing: 'border-box', borderRadius: 2 }
  return <>
    <Box sx={visuallyHidden}>
      {map && <section aria-label="Where things stand" aria-live="polite">
        {lines.filter(line => line.key.startsWith('card:')).map(line => <p key={line.key}>{line.said}</p>)}
      </section>}
      {signals.length > 0 && <section aria-label="Placement outcomes" aria-live="polite">
        {lines.filter(line => line.key.startsWith('signal:')).map(line => <p key={line.key}>{line.said}</p>)}
      </section>}
    </Box>
    {signals.length > 0 && <Paper elevation={2} className="sb-workshop-outcomes" sx={{ ...corner, top: 12, overflow: 'hidden' }}>
      <Button size="small" aria-expanded={listed} aria-controls="sb-workshop-outcome-list" onClick={() => setListed(open => !open)}
        sx={{ px: 1.5, textTransform: 'none' }}>{`Outcomes (${signals.length})`}</Button>
      {listed && <Box component="ul" id="sb-workshop-outcome-list" aria-label="Outcomes on this board"
        sx={{ m: 0, px: 1.5, pb: 1, pt: 0, listStyle: 'none', maxHeight: '40vh', overflowY: 'auto' }}>
        {signals.map(signal => <Typography component="li" key={signal.id} variant="body2" sx={{ overflowWrap: 'anywhere', py: .25 }}>
          <strong>{signal.label}</strong> — {signal.text}</Typography>)}
      </Box>}
    </Paper>}
    {/* Already read aloud above: drawn for the eye only, at the board's top corner (under the Outcomes button). */}
    {notice && !listed && <Paper elevation={2} aria-hidden="true" className="sb-workshop-notice" title={`${notice.place}: ${notice.text}`}
      sx={{ ...corner, top: signals.length ? 56 : 12, px: 1.5, py: .75, pointerEvents: 'none' }}>
      <Typography variant="body2" sx={twoLines}><strong>{notice.place}</strong> — {notice.text}</Typography>
    </Paper>}
  </>
}
