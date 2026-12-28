import React from 'react'
import ButtonBase from '@mui/material/ButtonBase'
import useMediaQuery from '@mui/material/useMediaQuery'
import EditIcon from '@mui/icons-material/Edit'
import BarTip from './BarTip'
import { NARROW_QUERY, PHONE_BAR } from './presenterBar.mjs'

export const EDIT_STEP = 'Edit step'

/**
 * In the presenter's bar, for who may edit: the words, time and place of the step on screen, and taking it out. It stands before
 * 2D | 3D, so that nothing moves under a hand when Angle & light comes. The words on it stay the same from step to step (the bar
 * keeps its width); a screen reader hears which step. place: the number the bar counts (0 is the opening), null where the whole
 * slate shows and no step does. tight: only the pen.
 */
export default function StepEditButton({ place, open = false, disabled = false, tight: beside = false, onOpen }) {
  const narrow = useMediaQuery(NARROW_QUERY, { noSsr: true })
  const tight = beside || narrow
  const none = place === null
  const title = none ? 'Go to a step to edit it' : tight ? EDIT_STEP : ''
  return (
    <BarTip title={title}>
      <ButtonBase data-step-edit aria-haspopup="dialog" aria-expanded={open} aria-disabled={none || disabled || undefined}
        aria-label={none ? EDIT_STEP : place ? `${EDIT_STEP} ${place}` : `${EDIT_STEP}: the opening`}
        onClick={(event) => { if (!none && !disabled) onOpen(event.currentTarget) }}
        sx={{ height: 32, px: tight ? 0 : 1.25, minWidth: 32, gap: '6px', borderRadius: '16px', flexShrink: 0, whiteSpace: 'nowrap', font: '700 13px/1 Manrope, system-ui, sans-serif', color: 'var(--sb-bar-ink, #fff)',
          opacity: none || disabled ? 0.55 : 1, bgcolor: open ? 'rgba(127,127,127,.5)' : 'transparent', '&:hover': { bgcolor: 'rgba(127,127,127,.38)' },
          '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: '2px' }, [PHONE_BAR]: { height: 48, minWidth: 48, borderRadius: '24px' } }}>
        <EditIcon sx={{ fontSize: 18 }} />{!tight && EDIT_STEP}
      </ButtonBase>
    </BarTip>
  )
}
