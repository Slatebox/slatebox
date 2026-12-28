import React, { useState } from 'react'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import Switch from '@mui/material/Switch'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { liftedStep, liftedSteps } from '../../../api/common/presentation-lift.mjs'
import { toolColor } from './presenterBar.mjs'

/** What the presenter's 3D controls know: which steps go into 3D, whether this one does, and calm motion. */
export function liftState(viewpoints, currentView) {
  const on = liftedSteps(viewpoints)
  return { on: on.length > 0, here: on.includes(currentView), calm: on.length > 0 && on.every((step) => liftedStep(viewpoints[step]).calm) }
}

/** The presenter bar's 3D button: this step rises, or settles, right where it is; the first press chooses the talk's steps too. */
export function LiftButton({ state, busy = false, disabled = false, color = 'common.white', onAsk }) {
  const title = state.here ? 'Present flat' : 'Present in 3D'
  return (
    <Tooltip title={title} disableTouchListener disableFocusListener>
      <span>
        <IconButton
          aria-label={title}
          aria-pressed={state.here}
          aria-busy={busy || undefined}
          data-present-lift
          disabled={disabled}
          onClick={() => onAsk(state.here ? { want: 'off', here: true } : { want: 'on', here: true })}
          sx={{ ...toolColor(color), width: 40, height: 40, borderRadius: '50%', bgcolor: state.here ? 'rgba(127,127,127,.38)' : 'transparent', boxShadow: state.on && !state.here ? 'inset 0 0 0 1.5px currentColor' : 'none' }}
        >
          {busy ? <CircularProgress size={18} color="inherit" /> : <Box component="span" aria-hidden sx={{ font: '700 14px/1 system-ui, sans-serif' }}>3D</Box>}
        </IconButton>
      </span>
    </Tooltip>
  )
}

/** Why a presentation that is not played on the live canvas has no step in 3D: on a board (`boards`), of a slate with no notes (`empty`), or while it has no look. */
export const simple2D = (boards, empty) => (boards ? 'This presentation plays on a board, in 2D, so its cards stay easy to read.' : empty ? 'This slate has no notes to show yet. Add some, then refresh the presentation.' : 'This presentation has no look yet, so it plays in 2D. Refresh it to give it one.')

/** The same for the whole talk, in the presenter's options: on a phone the only place for it. */
export function LiftOptions({ state, disabled = false, onAsk }) {
  const [busy, setBusy] = useState(false)
  const ask = async (what) => { setBusy(true); try { await onAsk(what) } finally { setBusy(false) } }
  const row = { m: 0, width: '100%', justifyContent: 'space-between', gap: 2, '& .MuiFormControlLabel-label.Mui-disabled': { color: 'inherit', opacity: 0.75 } }
  const words = (label, hint) => <Box><Typography variant="body2">{label}</Typography><Typography variant="caption" sx={{ opacity: 0.75 }}>{hint}</Typography></Box>
  return (
    <Box data-present-lift-options sx={{ display: 'grid', gap: 0.5, mt: 1, pt: 1, mx: 0.5, borderTop: '1px solid rgba(255,255,255,.16)' }}>
      <FormControlLabel labelPlacement="start" sx={row} label={words('Present in 3D', 'Opens flat, rises where depth helps, ends flat')}
        control={<Switch checked={state.on} disabled={disabled || busy} onChange={(_event, on) => ask({ want: on ? 'on' : 'off' })} />} />
      {state.on && <FormControlLabel labelPlacement="start" sx={row} label={words('Calm motion', 'Fades to 3D instead of moving')}
        control={<Switch checked={state.calm} disabled={disabled || busy} onChange={(_event, on) => ask({ want: 'calm', on })} />} />}
    </Box>
  )
}
