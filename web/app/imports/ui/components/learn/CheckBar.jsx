// A knowledge check on the canvas (Slatebox Learn): a small strip like the course bar, never over the notes. The
// question itself is the board on the canvas (its title, its columns and the learner's own chips, which they drag);
// the strip says which question it is and how many are answered, turns the questions (‹ ›), submits the attempt, and
// once graded says the score and the question's sentence (right or not quite, and why) with Try again.
// `check` is useComponentTaking's answer. `palette` ({ bg, bg2, ink, accent }, a course slate's era): the strip wears
// it, so it reads on a dark course slate as the board does. `docked` (a course slate): the strip is a band edge to edge
// under the course bar, its words centered, the same height whatever it says (its sentence row is always kept), and it
// tells the host its height (onHeight) so the camera frames the stop below it: it never covers the board or a note
// beside it.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import VolumeUpIcon from '@mui/icons-material/VolumeUp'
import VolumeOffIcon from '@mui/icons-material/VolumeOff'
import { onSoundsChange, setSoundsOn, soundsOn } from '../../delight/sounds'
import { checkStripWords, questionSentence } from '../../../api/common/learn/check-taking.mjs'
import CheckKeys from './CheckKeys'
import Round2Keys from './Round2Keys'
import { round2KeyMode } from '../../../api/common/learn/round2-keyboard.mjs'

// Sounds for the check (and every component that celebrates): off until the person turns them on, one setting for all.
function SoundsToggle() {
  const [on, setOn] = React.useState(soundsOn)
  React.useEffect(() => onSoundsChange(setOn), [])
  const label = on ? 'Turn sounds off' : 'Turn sounds on'
  return (
    <Tooltip title={label}>
      <IconButton size="small" aria-label={label} aria-pressed={on} data-check-sounds={on ? 'on' : 'off'} onClick={() => setSoundsOn(!on)} sx={{ p: 0.5 }}>
        {on ? <VolumeUpIcon fontSize="small" /> : <VolumeOffIcon fontSize="small" />}
      </IconButton>
    </Tooltip>
  )
}

// The era's colors on the strip: its second ground, its ink, its accent for the edge and the buttons.
const worn = (p) => ({
  bgcolor: p.bg2, color: p.ink, borderColor: p.accent, boxShadow: '0 2px 10px rgba(0,0,0,0.35)',
  '& .MuiButton-root': { color: p.ink }, '& .MuiButton-contained': { bgcolor: p.accent, color: p.bg }, '& .MuiButton-outlined': { borderColor: p.accent },
  '& .MuiIconButton-root': { color: p.ink }, '& [data-check-said]': { color: p.ink }, '& [data-check-wait]': { color: p.ink, opacity: 0.8 },
  // a turned-off arrow or button stays visible on a dark ground (the theme's grey would vanish into it)
  '& .MuiButton-root.Mui-disabled, & .MuiIconButton-root.Mui-disabled': { color: p.ink, opacity: 0.38 },
})

export default function CheckBar({ check, top = 12, palette = null, docked = false, onHeight = null }) {
  const self = React.useRef(null)
  React.useEffect(() => {
    if (!onHeight || !self.current) return undefined
    const report = () => onHeight(Math.ceil(self.current.getBoundingClientRect().height))
    report()
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(report)
    watch.observe(self.current)
    return () => watch.disconnect()
  }, [onHeight, check?.taking])
  if (!check?.taking) return null
  const { attempt, index, count, qid, answered, busy, said } = check
  const submitted = attempt?.state === 'submitted'
  // Graded: the question's sentence. Before the first chip moves: how to answer.
  const sentence = questionSentence(attempt, qid) || (attempt?.state === 'open' && answered === 0 ? check.hint || 'Drag each answer chip into the column you choose, then Submit.' : '')
  const control = { size: 'small', disabled: busy || !attempt, sx: { minWidth: 0, px: 1, height: 28, textTransform: 'none' } }
  const place = docked
    // docked: a band edge to edge under the course bar (its words centered), so nothing beside the stop shows around it
    ? { top, left: 0, right: 0, minHeight: 56, px: 2, py: 0.75, justifyContent: 'center', borderRadius: 0, borderStyle: 'solid', borderWidth: '1.5px 0' }
    : { top, left: 12, minHeight: 32, px: 1, py: 0.25, borderRadius: 1.5, maxWidth: 'calc(100% - 24px)', border: '1px solid rgba(45,108,223,0.35)' }
  return (
    <Box ref={self} role="group" aria-label="Knowledge check" data-check-bar={qid || ''} data-check-docked={docked ? '' : undefined}
      sx={{ position: 'absolute', zIndex: 6, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.5,
        bgcolor: 'rgba(255,255,255,0.96)', boxShadow: '0 1px 3px rgba(0,0,0,0.08)', ...place,
        ...(palette?.bg2 && worn(palette)) }}>
      {count > 1 && <Button {...control} disabled={busy || index === 0} aria-label="Previous question" data-check-prev="" onClick={() => check.turn(-1)}>‹</Button>}
      <Box component="span" aria-live="polite" sx={{ fontSize: docked ? 15 : 13, fontWeight: docked ? 600 : 400, mx: 0.5 }} data-check-status="">
        {checkStripWords({ index, count, attempt, answered })}
      </Box>
      {count > 1 && <Button {...control} disabled={busy || index >= count - 1} aria-label="Next question" data-check-next="" onClick={() => check.turn(1)}>›</Button>}
      {attempt && !submitted && (
        <Button {...control} variant="contained" disableElevation data-check-submit="" onClick={check.submit}>Submit</Button>
      )}
      {submitted && <Button {...control} variant="outlined" data-check-again="" onClick={check.again}>Try again</Button>}
      <SoundsToggle />
      {(said || sentence || docked) && (
        <Box component="span" sx={{ fontSize: docked ? 14 : 13, color: said ? 'error.main' : 'text.secondary', flexBasis: '100%', px: 0.5, pb: 0.25, textAlign: docked ? 'center' : 'left', minHeight: docked ? 20 : 0 }} data-check-said="">
          {said || sentence}
        </Box>
      )}
      {!attempt && !said && <Box component="span" sx={{ fontSize: 13, color: 'text.secondary' }} data-check-wait="">Opening your attempt…</Box>}
      {/* answering by keyboard: shows itself while it has focus (CheckKeys.jsx; a timeline, an estimate, a spectrum or a
          tree: Round2Keys.jsx, its markers along the line or its cards under the card they belong to) */}
      {round2KeyMode(check.board) ? <Round2Keys check={check} /> : <CheckKeys check={check} />}
    </Box>
  )
}
