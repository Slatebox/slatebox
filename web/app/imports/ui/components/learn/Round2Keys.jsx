// Answering a round 2 board by keyboard (Slatebox Learn), inside the check strip, as CheckKeys.jsx does for a board of
// columns: Tab reaches it (it shows itself while it has focus and stays out of the pointer's way otherwise). A timeline,
// an estimate or a spectrum: arrow keys choose a marker, Enter picks it up, Left and Right move it along the line, Enter
// puts it there (a range: the whole range, its low end and its high end are three sliders). A tree: arrow keys choose a
// card, Enter picks it up, arrow keys choose the card it goes under, Enter puts it there. Escape cancels. Every step is
// said through a polite live region. A placement is the same answer a drag makes (useComponentTaking onMove), so the
// canvas redraws the board as the keyboard left it and the answer goes to the server the same way. Rules:
// round2-keyboard.mjs.
import React from 'react'
import Box from '@mui/material/Box'
import { rovingIndex } from '../../../api/common/learn/check-keyboard.mjs'
import {
  ROUND2_KEY_WORDS as W, axisDrawnAfter, axisKeyMove, axisKeyStage, axisPickUp, drawnOf, heldWords, round2KeyMode, treeDrawnAfter, treeKeyStage, treeTargets,
} from '../../../api/common/learn/round2-keyboard.mjs'
import { sliderName } from '../../../api/common/learn/key-focus.mjs'

// Hidden from sight (never from a screen reader) until something inside has focus.
const tucked = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }
const item = (on) => ({
  font: 'inherit', fontSize: 13, lineHeight: '20px', px: 1, py: 0.25, borderRadius: 1, cursor: 'pointer',
  border: '1px solid', borderColor: on ? 'primary.main' : 'rgba(0,0,0,0.23)', bgcolor: on ? 'rgba(45,108,223,0.10)' : '#fff', color: 'text.primary',
  // the ring stands out 3:1 against the ground it is drawn on: the era's panel sets its color (key-focus.mjs
  // focusRingColor, the --sb-focus-ring property), else the theme's own (a white strip)
  '&:focus-visible': { outline: '3px solid', outlineColor: (theme) => `var(--sb-focus-ring, ${theme.palette.primary.main})`, outlineOffset: 2 },
})
const PARTS = [['move', 'Whole range'], ['lo', 'Low end'], ['hi', 'High end']]

export default function Round2Keys({ check }) {
  const { board, attempt, busy } = check
  const mode = round2KeyMode(board)
  const drawn = board && attempt ? drawnOf(board, attempt) : null
  const stage = !drawn ? null : mode === 'axis' ? axisKeyStage(drawn) : mode === 'tree' ? treeKeyStage(drawn) : null
  const [picked, setPicked] = React.useState(null) // the chip id picked up, or null
  const [held, setHeld] = React.useState(null) // axis: the picked marker where the keys have it ({ at, range? })
  const [chipAt, setChipAt] = React.useState(0)
  const [targetAt, setTargetAt] = React.useState(0)
  const [said, setSaid] = React.useState('')
  const refs = React.useRef([])
  const focusNext = React.useRef(null) // the index to focus after the next render

  // another board: nothing is picked up
  React.useEffect(() => { setPicked(null); setHeld(null); setChipAt(0) }, [board])
  React.useEffect(() => {
    if (focusNext.current === null) return
    const at = focusNext.current
    focusNext.current = null
    refs.current[at]?.focus()
  })
  if (!stage || !stage.chips.length || !check.check?.onMove) return null

  const chips = stage.chips
  const at = Math.min(chipAt, chips.length - 1)
  const chip = chips.find((c) => c.id === picked) ?? null
  const targets = mode === 'tree' && chip ? treeTargets(drawn, chip.id) : []
  const open = () => {
    if (busy) return false
    // a not-quite answer is answered again by a move, as a drag does (check.retry); an estimate answered once says so
    if (attempt?.state !== 'open' && !check.retry) { setSaid(check.once ? W.once : W.submitted); return false }
    return true
  }
  const back = (index = at) => { setPicked(null); setHeld(null); focusNext.current = index }

  async function commit(next, words) {
    const label = chip.label
    back(at)
    if (!next) return
    const ok = await check.check.onMove(next, { cardId: chip.id })
    if (ok !== false) setSaid(words(label))
  }

  function pick(index) {
    if (!open()) return
    const target = chips[index]
    setChipAt(index)
    setPicked(target.id)
    if (mode === 'axis') {
      const start = axisPickUp(drawn, target.id)
      setHeld(start)
      focusNext.current = 0
      setSaid(W.pickedAxis(target.label, heldWords(drawn, start), Boolean(start?.range)))
    } else {
      const options = treeTargets(drawn, target.id)
      const now = Math.max(0, options.findIndex((t) => !t.tray && t.label === target.under))
      setTargetAt(now)
      focusNext.current = now
      setSaid(W.pickedTree(target.label))
    }
  }

  function onChipKey(event, index) {
    const next = rovingIndex(index, event.key, chips.length)
    if (next !== null) {
      event.preventDefault()
      setChipAt(next)
      focusNext.current = next
      setSaid(W.chip(chips[next]))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      pick(index)
    }
  }

  // a marker held on the line (one slider, or a range's three)
  function onSliderKey(event, part, index) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!open()) return
      commit(axisDrawnAfter(drawn, chip.id, held), (label) => W.placedAxis(label, heldWords(drawn, held)))
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      const label = chip.label
      back(at)
      setSaid(W.cancelled(label))
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      if (!open()) return
      commit(axisDrawnAfter(drawn, chip.id, null), (label) => W.taken(label))
    } else {
      const moved = axisKeyMove(drawn, held, { key: event.key, shiftKey: event.shiftKey, part })
      if (!moved) return
      event.preventDefault()
      setHeld(moved.held)
      focusNext.current = index
      const words = part === 'lo' ? heldWords(drawn, { at: moved.held.range[0] }) : part === 'hi' ? heldWords(drawn, { at: moved.held.range[1] }) : heldWords(drawn, moved.held)
      setSaid(moved.said ? `${W.at(words)} ${moved.said}` : W.at(words))
    }
  }

  function onTargetKey(event, index) {
    const next = rovingIndex(index, event.key, targets.length)
    if (next !== null) {
      event.preventDefault()
      setTargetAt(next)
      focusNext.current = next
      setSaid(W.at(targets[next].label))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!open()) return
      const target = targets[index]
      commit(treeDrawnAfter(drawn, chip.id, target.id), (label) => W.placedTree(label, target))
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      const label = chip.label
      back(at)
      setSaid(W.cancelled(label))
    }
  }

  const hint = mode === 'tree' ? W.treeHint : stage.range ? W.rangeHint : W.axisHint
  const axis = drawn.axis
  const slider = (part, label, index) => {
    const value = part === 'hi' ? held.range[1] : held.at
    const words = part === 'lo' ? heldWords(drawn, { at: held.range[0] }) : part === 'hi' ? heldWords(drawn, { at: held.range[1] }) : heldWords(drawn, held)
    return (
      <Box component="button" type="button" role="slider" key={part} ref={(el) => { refs.current[index] = el }}
        aria-label={sliderName(chip.label, stage.range ? label : null)} aria-valuemin={axis.min} aria-valuemax={axis.max} aria-valuenow={value} aria-valuetext={words}
        aria-describedby="round2-keys-hint" aria-disabled={busy || undefined} data-round2-key-slider={part} sx={item(true)}
        onKeyDown={(event) => onSliderKey(event, part, index)}>
        {stage.range ? `${label}: ${words}` : `${chip.label}: ${words}`}
      </Box>
    )
  }

  return (
    <Box data-round2-keys={picked ? (mode === 'axis' ? 'slider' : 'targets') : 'chips'} sx={{ flexBasis: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5, px: 0.5, pb: 0.25, '&:not(:focus-within)': tucked }}>
      <Box component="span" id="round2-keys-hint" sx={{ fontSize: 12, color: 'text.secondary', flexBasis: '100%' }}>{hint}</Box>
      {chip && mode === 'axis' && held ? (
        <Box role="group" aria-label={`Move ${chip.label} along the line, from ${stage.ends[0]} to ${stage.ends[1]}`} sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {stage.range ? PARTS.map(([part, label], index) => slider(part, label, index)) : slider('move', null, 0)}
        </Box>
      ) : chip && mode === 'tree' ? (
        <Box role="toolbar" aria-label={`Where ${chip.label} goes`} aria-describedby="round2-keys-hint" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {targets.map((target, index) => (
            <Box component="button" type="button" key={target.id} ref={(el) => { refs.current[index] = el }} tabIndex={index === targetAt ? 0 : -1}
              aria-disabled={busy || undefined} data-round2-key-target={target.id} sx={item(!target.tray && target.label === chip.under)}
              onKeyDown={(event) => onTargetKey(event, index)} onFocus={() => setTargetAt(index)}
              onClick={() => onTargetKey({ key: 'Enter', preventDefault: () => {}, stopPropagation: () => {} }, index)}>
              {target.tray ? target.label : `Under ${target.label}`}
            </Box>
          ))}
        </Box>
      ) : (
        <Box role="toolbar" aria-label={mode === 'tree' ? 'Cards to place' : 'Markers'} aria-describedby="round2-keys-hint" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
          {chips.map((c, index) => (
            <Box component="button" type="button" key={c.id} ref={(el) => { refs.current[index] = el }} tabIndex={index === at ? 0 : -1}
              aria-disabled={busy || undefined} aria-label={W.chip(c)} data-round2-key-chip={c.id} sx={item(c.placed)}
              onKeyDown={(event) => onChipKey(event, index)} onFocus={() => setChipAt(index)}
              onClick={() => onChipKey({ key: 'Enter', preventDefault: () => {} }, index)}>
              {c.label}
            </Box>
          ))}
        </Box>
      )}
      <Box component="span" role="status" aria-live="polite" data-round2-keys-said="" sx={tucked}>{said}</Box>
    </Box>
  )
}
