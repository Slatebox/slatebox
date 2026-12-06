// Answering a knowledge check by keyboard (Slatebox Learn), inside the check strip: a toolbar of the shown question's
// answer chips. Tab reaches it (it shows itself while it has focus, and stays out of the way of the pointer otherwise);
// arrow keys choose a chip, Enter or Space picks it up, arrow keys choose a column, Enter or Space puts it there, Escape
// cancels. Every step is said through a polite live region. A placement is the same answer a drag makes (useComponentTaking
// onMove → learn.answer), so the canvas redraws the chip where it went. Rules: check-keyboard.mjs.
import React from 'react'
import Box from '@mui/material/Box'
import { KEYBOARD_WORDS as W, drawnAfterKeyboard, keyboardStage, rovingIndex } from '../../../api/common/learn/check-keyboard.mjs'

// Hidden from sight (never from a screen reader) until something inside has focus.
const tucked = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }
const item = (on) => ({
  font: 'inherit', fontSize: 13, lineHeight: '20px', px: 1, py: 0.25, borderRadius: 1, cursor: 'pointer',
  border: '1px solid', borderColor: on ? 'primary.main' : 'rgba(0,0,0,0.23)', bgcolor: on ? 'rgba(45,108,223,0.10)' : '#fff', color: 'text.primary',
  // the ring stands out 3:1 against the ground it is drawn on: the era's panel sets its color (key-focus.mjs
  // focusRingColor, the --sb-focus-ring property), else the theme's own (a white strip)
  '&:focus-visible': { outline: '3px solid', outlineColor: (theme) => `var(--sb-focus-ring, ${theme.palette.primary.main})`, outlineOffset: 2 },
})

export default function CheckKeys({ check }) {
  const { board, attempt, qid, busy } = check
  const stage = board && attempt ? keyboardStage(board, { placements: attempt.placements ?? [], qid }) : null
  const [picked, setPicked] = React.useState(null) // the chip id picked up, or null
  const [chipAt, setChipAt] = React.useState(0)
  const [laneAt, setLaneAt] = React.useState(0)
  const [said, setSaid] = React.useState('')
  const refs = React.useRef([])
  const focusNext = React.useRef(false)

  // another question: nothing is picked up
  React.useEffect(() => { setPicked(null); setChipAt(0) }, [qid])
  React.useEffect(() => {
    if (!focusNext.current) return
    focusNext.current = false
    refs.current[picked ? laneAt : chipAt]?.focus()
  })
  if (!stage || !stage.chips.length || !check.check?.onMove) return null

  const chips = stage.chips
  const lanes = stage.lanes
  const chip = chips.find((c) => c.id === picked) ?? null
  const at = Math.min(chipAt, chips.length - 1)
  const move = (index) => { focusNext.current = true; return index }

  // busy: the last answer is saving. The buttons stay focusable (a disabled button drops the keyboard user's focus).
  async function place(lane) {
    if (busy) return
    if (attempt?.state !== 'open' && !check.retry) { setSaid(W.submitted); setPicked(null); return }
    const drawn = drawnAfterKeyboard(board, { placements: attempt.placements ?? [], qid: stage.qid, cardId: chip.id, laneId: lane.id })
    setPicked(null)
    focusNext.current = true
    if (!drawn) return
    const ok = await check.check.onMove(drawn)
    if (ok !== false) setSaid(W.placed(chip, lane))
  }

  function onChipKey(event, index) {
    const next = rovingIndex(index, event.key, chips.length)
    if (next !== null) {
      event.preventDefault()
      setChipAt(move(next))
      setSaid(W.chip(chips[next]))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (busy) return
      if (attempt?.state !== 'open' && !check.retry) { setSaid(W.submitted); return }
      const target = chips[index]
      setChipAt(index)
      setPicked(target.id)
      setLaneAt(move(Math.max(0, lanes.findIndex((lane) => lane.id === target.laneId))))
      setSaid(W.picked(target))
    }
  }
  function onLaneKey(event, index) {
    const next = rovingIndex(index, event.key, lanes.length)
    if (next !== null) {
      event.preventDefault()
      setLaneAt(move(next))
      setSaid(W.lane(lanes[next]))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      place(lanes[index])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setPicked(null)
      focusNext.current = true
      setSaid(W.cancelled(chip))
    }
  }

  return (
    <Box data-check-keys={picked ? 'lanes' : 'chips'} sx={{ flexBasis: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5, px: 0.5, pb: 0.25, '&:not(:focus-within)': tucked }}>
      <Box component="span" id="check-keys-hint" sx={{ fontSize: 12, color: 'text.secondary', flexBasis: '100%' }}>{W.hint}</Box>
      {chip ? (
        <Box role="toolbar" aria-label={`Columns for ${chip.label}`} aria-describedby="check-keys-hint" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {lanes.map((lane, index) => (
            <Box component="button" type="button" key={lane.id} ref={(el) => { refs.current[index] = el }} tabIndex={index === laneAt ? 0 : -1}
              aria-disabled={busy || undefined} data-check-key-lane={lane.id} sx={item(lane.id === chip.laneId)}
              onKeyDown={(event) => onLaneKey(event, index)} onClick={() => place(lane)} onFocus={() => setLaneAt(index)}>
              {lane.label}
            </Box>
          ))}
        </Box>
      ) : (
        <Box role="toolbar" aria-label="Answer chips" aria-describedby="check-keys-hint" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {chips.map((c, index) => (
            <Box component="button" type="button" key={c.id} ref={(el) => { refs.current[index] = el }} tabIndex={index === at ? 0 : -1}
              aria-disabled={busy || undefined} aria-label={W.chip(c)} data-check-key-chip={c.id} sx={item(c.placed)}
              onKeyDown={(event) => onChipKey(event, index)} onFocus={() => setChipAt(index)}
              onClick={() => onChipKey({ key: 'Enter', preventDefault: () => {} }, index)}>
              {c.label}
            </Box>
          ))}
        </Box>
      )}
      <Box component="span" role="status" aria-live="polite" data-check-keys-said="" sx={tucked}>{said}</Box>
    </Box>
  )
}
