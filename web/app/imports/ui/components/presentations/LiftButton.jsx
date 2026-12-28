import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import CircularProgress from '@mui/material/CircularProgress'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import CloseIcon from '@mui/icons-material/Close'
import TuneIcon from '@mui/icons-material/Tune'
import { liftedStep, liftedSteps } from '../../../api/common/presentation-lift.mjs'
import BarTip from './BarTip'
import { DARK_SWITCH, NARROW_QUERY, PHONE_BAR } from './presenterBar.mjs'

/** What the presenter's 3D controls know: which steps play in 3D, whether this one does, and calm motion. (On the live canvas -1 is the opening too.) */
export function liftState(viewpoints, currentView) {
  const on = liftedSteps(viewpoints), step = Math.max(0, currentView)
  return { on: on.length > 0, count: on.length, step, here: on.includes(step), calm: on.length > 0 && on.every((index) => liftedStep(viewpoints[index]).calm) }
}

const meets = (a, b) => Boolean(a && b) && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/** The steps that show a board (boxes: where boards lie). They play in 2D. */
export const boardSteps = (steps, boxes) => new Set(boxes.length ? steps.flatMap((one, k) => (boxes.some((box) => meets(box, one.box)) ? [k] : [])) : [])
export const BOARD_2D = 'A board plays in 2D, so its cards stay easy to read.'
/** Why a talk that is not played on the live canvas has no step in 3D: on a board (`boards`), of a slate with no notes (`empty`), or while it has no look. */
export const simple2D = (boards, empty) => (boards ? 'This presentation plays on a board, in 2D, so its cards stay easy to read.' : empty ? 'This slate has no notes to show yet. Add some, then refresh the presentation.' : 'This presentation has no look yet, so it plays in 2D. Refresh it to give it one.')
export const WHOLE_TALK = 'Choose 3D steps for the whole presentation'
/** What the refine boxes say of 3D: words lift-ask.mjs reads itself. */
export const REFINE_3D = 'Done at once, without the agent: “this step in 3D”, “step 3 in 2D”, “camera from the left”, “warmer light”, “pull the layers apart in step 3”.'
/** The editor of a step's angle, light, space and move (SceneEditor.jsx), wherever it is opened. */
export const ANGLE_AND_LIGHT = 'Angle & light'

const ring = { outline: '2px solid currentColor', outlineOffset: '2px' }
// On a phone these stand in a row of their own under the others, each a finger's size.
const TALL = 44

/** What 2D | 3D says while no step is on the screen, as Edit step does (StepEditButton.jsx). */
export const NO_STEP = 'Go to a step to choose 2D or 3D'

/**
 * 2D | 3D in the presenter's bar, as on the canvas (SolidButton.jsx): how the step on screen plays, and a press changes
 * that step only. busy: its 3D is on its way. why: what keeps it in 2D (it shows a board); 3D can be pressed, and the answer says so.
 * none: no step is on the screen (a room's join card): neither side is chosen, and a press changes nothing.
 */
export function StepSwitch({ state, busy = false, why: board = '', none = false, disabled = false, onAsk }) {
  const why = none ? NO_STEP : board
  const side = (to, on) => {
    const stays = none || (to === '3d' && Boolean(why))
    // (nothing over the side it is on: there the offer for the whole talk stands)
    const title = stays ? why : on ? '' : to === '3d' ? 'Play this step in 3D (Shift+3)' : 'Play this step in 2D (Shift+2)'
    return (
      <BarTip title={title}>
        <ButtonBase
          aria-label={to === '3d' ? '3D' : '2D'}
          aria-pressed={on}
          aria-busy={(to === '3d' && busy) || undefined}
          aria-disabled={stays || disabled || undefined}
          aria-description={stays ? why : undefined}
          aria-keyshortcuts={to === '3d' ? 'Shift+3' : 'Shift+2'}
          data-present-side={to}
          onClick={() => { if (!on && !none && !disabled) onAsk({ want: to === '3d' ? 'on' : 'off', step: state.step, quiet: true }) }}
          sx={{ minWidth: 38, height: 28, px: 1, borderRadius: '14px', font: '700 13px/1 Manrope, system-ui, sans-serif', opacity: stays || disabled ? 0.6 : 1,
            color: on ? 'var(--sb-bar-on-ink, #111)' : 'var(--sb-bar-ink, #fff)', bgcolor: on ? 'var(--sb-bar-ink, #fff)' : 'transparent', boxShadow: on ? '0 1px 2px rgba(0,0,0,.24)' : 'none',
            '&:hover': { bgcolor: on ? 'var(--sb-bar-ink, #fff)' : 'rgba(127,127,127,.3)' }, '&:focus-visible': { ...ring, outlineColor: 'var(--sb-bar-ink, #fff)' },
            [PHONE_BAR]: { minWidth: 56, height: TALL, borderRadius: `${TALL / 2}px`, fontSize: 15 } }}
        >
          {to === '3d' && busy ? <CircularProgress size={14} thickness={5} color="inherit" /> : to.toUpperCase()}
        </ButtonBase>
      </BarTip>
    )
  }
  return (
    <Box role="group" aria-label="How this step plays" data-present-lift={none ? 'none' : state.here ? '3d' : '2d'}
      sx={{ display: 'inline-flex', gap: '2px', p: '2px', borderRadius: '16px', bgcolor: 'rgba(127,127,127,.34)', flexShrink: 0, [PHONE_BAR]: { borderRadius: `${TALL / 2 + 2}px` } }}>
      {side('2d', !none && !state.here)}{side('3d', !none && state.here)}
    </Box>
  )
}

/** What frames the tools of the step on the screen as one control: Edit step, 2D | 3D, Angle & light. */
export const ONE_STEP = { display: 'inline-flex', alignItems: 'center', gap: '4px', p: '2px', borderRadius: '20px', boxShadow: 'inset 0 0 0 1px rgba(127,127,127,.7)', bgcolor: 'rgba(127,127,127,.16)', [PHONE_BAR]: { gap: '6px', borderRadius: `${TALL / 2 + 4}px` } }

/**
 * Beside it once a step is in 3D: the camera and the light of the step on screen. It stays for the whole talk, so that Next
 * never moves under a hand; on a step in 2D the panel says to choose 3D. tight: no room for the words (the panel is open
 * beside the bar, or the bar is wider than its page).
 */
export function AngleButton({ open, tight: beside = false, onToggle }) {
  const narrow = useMediaQuery(`(min-width: 600px) and ${NARROW_QUERY}`, { noSsr: true })
  const tight = beside || narrow
  return (
    <BarTip title={tight ? ANGLE_AND_LIGHT : ''}>
      <ButtonBase aria-label={ANGLE_AND_LIGHT} aria-pressed={open} data-present-scenes onClick={onToggle}
        sx={{ height: 32, px: tight ? 0 : 1.25, minWidth: 32, gap: '6px', borderRadius: '16px', flexShrink: 0, whiteSpace: 'nowrap', font: '700 13px/1 Manrope, system-ui, sans-serif', color: 'var(--sb-bar-ink, #fff)',
          bgcolor: open ? 'rgba(127,127,127,.5)' : 'transparent', '&:hover': { bgcolor: 'rgba(127,127,127,.38)' }, '&:focus-visible': ring,
          [PHONE_BAR]: { height: TALL + 4, px: 2, borderRadius: `${TALL / 2 + 2}px`, fontSize: 15 } }}>
        <TuneIcon sx={{ fontSize: 18 }} />{!tight && ANGLE_AND_LIGHT}
      </ButtonBase>
    </BarTip>
  )
}

/** Over the switch, once the first step of a talk was put in 3D: the other steps are left alone, and this is how they are chosen too. */
export function WholeTalkOffer({ onTake, onClose }) {
  return (
    <Box data-present-whole role="group" aria-label={WHOLE_TALK} sx={{ position: 'absolute', bottom: 'calc(100% + 22px + var(--sb-words-high, 0px))', [PHONE_BAR]: { bottom: 'calc(100% + 8px + var(--sb-words-high, 0px))' }, left: '50%', transform: 'translateX(-50%)', zIndex: 1, display: 'flex', alignItems: 'center', whiteSpace: 'nowrap',
      borderRadius: '24px', bgcolor: 'background.paper', color: 'text.primary', boxShadow: '0 2px 12px rgba(0,0,0,.28)' }}>
      <Button color="inherit" onClick={onTake} sx={{ minHeight: TALL, pl: 2, pr: 1, borderRadius: '24px 0 0 24px', textTransform: 'none', fontWeight: 700, fontSize: 14 }}>{WHOLE_TALK}</Button>
      <Box component="span" sx={{ display: 'contents', '& .MuiIconButton-root.MuiIconButton-root': { color: 'inherit', width: TALL, height: TALL, p: 0 } }}>
        <IconButton aria-label="Not now" onClick={onClose}><CloseIcon sx={{ fontSize: 18 }} /></IconButton>
      </Box>
    </Box>
  )
}

/** For the whole talk, in the presenter's options. more: Slatebox would put other steps in 3D too. onSteps: opens the steps, each with its own 2D or 3D. */
export function LiftOptions({ state, more = false, disabled = false, onAsk, onSteps = null }) {
  const [busy, setBusy] = useState(false)
  const ask = async (what) => { setBusy(true); try { await onAsk(what) } finally { setBusy(false) } }
  const row = { m: 0, width: '100%', justifyContent: 'space-between', gap: 2, '& .MuiFormControlLabel-label.Mui-disabled': { color: 'inherit', opacity: 0.75 } }
  const words = (label, hint) => <Box><Typography variant="body2">{label}</Typography><Typography variant="caption" sx={{ opacity: 0.75 }}>{hint}</Typography></Box>
  const button = { minHeight: 44, borderRadius: '10px', border: '1px solid rgba(255,255,255,.28)', textTransform: 'none', flex: '1 1 220px' }
  return (
    <Box data-present-lift-options sx={{ display: 'grid', gap: 0.5, mt: 1, pt: 1, mx: 0.5, borderTop: '1px solid rgba(255,255,255,.16)' }}>
      <FormControlLabel labelPlacement="start" sx={row} label={words('Present in 3D', state.on ? 'Off plays every step in 2D' : 'Opens in 2D, rises where depth helps, ends in 2D')}
        control={<Switch sx={DARK_SWITCH} checked={state.on} disabled={disabled || busy} onChange={(_event, on) => ask({ want: on ? 'on' : 'off' })} />} />
      {state.on && <FormControlLabel labelPlacement="start" sx={row} label={words('Calm motion', 'Fades to 3D instead of moving')}
        control={<Switch sx={DARK_SWITCH} checked={state.calm} disabled={disabled || busy} onChange={(_event, on) => ask({ want: 'calm', on })} />} />}
      {((state.on && more) || onSteps) && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, my: 0.5 }}>
          {onSteps && <Button color="inherit" size="small" startIcon={<TuneIcon />} disabled={disabled} data-present-scenes-options onClick={onSteps} sx={button}>2D or 3D, step by step</Button>}
          {state.on && more && <Button color="inherit" size="small" disabled={disabled || busy} data-present-whole-options onClick={() => ask({ want: 'on', whole: true })} sx={button}>{WHOLE_TALK}</Button>}
        </Box>
      )}
    </Box>
  )
}
