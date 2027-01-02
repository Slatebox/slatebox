// Answering a knowledge check by keyboard (Slatebox Learn), inside the check strip: a toolbar of the shown question's
// answer chips. Tab reaches it (it shows itself while it has focus, and stays out of the way of the pointer otherwise);
// arrow keys choose a chip, Enter or Space picks it up, arrow keys choose a column, Enter or Space puts it there, Escape
// cancels. Every step is said through a polite live region. A placement is the same answer a drag makes (useComponentTaking
// onMove → learn.answer), so the canvas redraws the chip where it went. Rules: check-keyboard.mjs.
import React from 'react'
import Box from '@mui/material/Box'
import { useRowFocus } from './useRowFocus.mjs'
import { againWord } from '../../../api/common/learn/assessment.mjs'
import { KEYBOARD_WORDS as W, drawnAfterKeyboard, keyboardStage, rovingIndex } from '../../../api/common/learn/check-keyboard.mjs'
import { KEY_GAP, keyHint, keyItem as item, keySaid, tucked } from './keyRow.mjs'

export default function CheckKeys({ check }) {
  const { board, attempt, qid, busy } = check
  const stage = board && attempt ? keyboardStage(board, { placements: attempt.placements ?? [], qid }) : null
  const [picked, setPicked] = React.useState(null) // the chip id picked up, or null
  const [chipAt, setChipAt] = React.useState(0)
  const [laneAt, setLaneAt] = React.useState(0)
  const [said, setSaid] = React.useState('')
  const [refused, setRefused] = React.useState('') // why the last key did nothing
  const { buttons, focusAt, row } = useRowFocus(qid)

  // another question: nothing is picked up
  React.useEffect(() => { setPicked(null); setChipAt(0); setRefused('') }, [qid])
  // the last answer is checked: nothing to wait for any more (and nothing said again)
  React.useEffect(() => { if (!busy && refused === W.busy) { setRefused(''); setSaid('') } }, [busy, refused])
  if (!stage || !stage.chips.length || !check.check?.onMove) return null

  const chips = stage.chips
  const lanes = stage.lanes
  const chip = chips.find((c) => c.id === picked) ?? null
  const at = Math.min(chipAt, chips.length - 1)
  const say = (words) => { setRefused(''); setSaid(words) }
  // busy: the last answer is being checked. The buttons stay focusable (a disabled button drops the keyboard user's focus).
  const open = () => {
    const words = busy ? W.busy : attempt?.state !== 'open' && !check.retry ? (check.refusal || W.submitted(againWord(check.assessment, attempt?.correct))) : ''
    setRefused(words)
    return !words
  }

  async function place(lane) {
    if (!open()) {
      // graded while the chip was held: nothing to choose a column for any more
      if (!busy) { setPicked(null); focusAt(at) }
      return
    }
    const drawn = drawnAfterKeyboard(board, { placements: attempt.placements ?? [], qid: stage.qid, cardId: chip.id, laneId: lane.id })
    setPicked(null)
    focusAt(at)
    if (!drawn) return
    const ok = await check.check.onMove(drawn)
    if (ok !== false) setSaid(W.placed(chip, lane))
  }

  function onChipKey(event, index) {
    const next = rovingIndex(index, event.key, chips.length)
    if (next !== null) {
      event.preventDefault()
      setChipAt(next)
      focusAt(next)
      say(W.chip(chips[next]))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!open()) return
      const target = chips[index]
      const lane = Math.max(0, lanes.findIndex(({ id }) => id === target.laneId))
      setChipAt(index)
      setPicked(target.id)
      setLaneAt(lane)
      focusAt(lane)
      say(W.picked(target))
    }
  }
  function onLaneKey(event, index) {
    const next = rovingIndex(index, event.key, lanes.length)
    if (next !== null) {
      event.preventDefault()
      setLaneAt(next)
      focusAt(next)
      say(W.lane(lanes[next]))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      place(lanes[index])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setPicked(null)
      focusAt(at)
      say(W.cancelled(chip))
    }
  }

  return (
    <>
      <Box {...row} data-check-keys={picked ? 'lanes' : 'chips'} sx={{ flexBasis: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: KEY_GAP, px: 0.5, pb: 0.25, '&:not(:focus-within)': tucked }}>
        <Box component="span" id="check-keys-hint" sx={keyHint}>{W.hint}</Box>
        {chip ? (
          <Box role="toolbar" aria-label={`Columns for ${chip.label}`} aria-describedby="check-keys-hint" sx={{ display: 'flex', flexWrap: 'wrap', gap: KEY_GAP }}>
            {lanes.map((lane, index) => (
              <Box component="button" type="button" key={lane.id} ref={(el) => { buttons.current[index] = el }} tabIndex={index === laneAt ? 0 : -1}
                aria-disabled={busy || undefined} data-check-key-lane={lane.id} sx={item(lane.id === chip.laneId)}
                onKeyDown={(event) => onLaneKey(event, index)} onClick={() => place(lane)} onFocus={() => setLaneAt(index)}>
                {lane.label}
              </Box>
            ))}
          </Box>
        ) : (
          <Box role="toolbar" aria-label="Answer chips" aria-describedby="check-keys-hint" sx={{ display: 'flex', flexWrap: 'wrap', gap: KEY_GAP }}>
            {chips.map((c, index) => (
              <Box component="button" type="button" key={c.id} ref={(el) => { buttons.current[index] = el }} tabIndex={index === at ? 0 : -1}
                aria-disabled={busy || undefined} aria-label={W.chip(c)} data-check-key-chip={c.id} sx={item(c.placed)}
                onKeyDown={(event) => onChipKey(event, index)} onFocus={() => setChipAt(index)}
                onClick={() => onChipKey({ key: 'Enter', preventDefault: () => {} }, index)}>
                {c.label}
              </Box>
            ))}
          </Box>
        )}
      </Box>
      <Box component="span" role="status" aria-live="polite" data-check-keys-said="" sx={keySaid(refused)}>{refused || said}</Box>
    </>
  )
}
