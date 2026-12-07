// The project's color dot (sidebar and /projects). A project whose recipes keep it up to date by
// themselves gets a soft green pulse around the dot, stronger while a run is under way; with reduced
// motion the ring stays still. The tooltip and the screen-reader words say "Updates automatically" and
// when it last ran (projectsModel.mjs liveDotLabel); LiveWords goes after the project's name, so a
// screen reader says the name first.
import React from 'react'
import Box from '@mui/material/Box'
import Tooltip from '@mui/material/Tooltip'
import { keyframes } from '@mui/material/styles'
import { liveDotLabel } from './projectsModel.mjs'

export const LIVE_GREEN = '#2e9d5b'
const pulse = keyframes`0% { transform: scale(1); opacity: .85 } 70% { transform: scale(2.1); opacity: 0 } 100% { transform: scale(2.1); opacity: 0 }`
const hidden = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }

export default function ProjectDot({ color, size = 8, state = null, live = null, sx }) {
  const dot = { width: size, height: size, borderRadius: '50%', flex: 'none', bgcolor: color, position: 'relative' }
  if (!state) return <Box component="span" aria-hidden="true" data-project-dot="" sx={{ ...dot, display: 'inline-block', ...sx }} />
  const running = state === 'running'
  return (
    <Tooltip title={liveDotLabel(live)} placement="top-start" arrow>
      <Box component="span" aria-hidden="true" data-project-dot="" data-project-live={state}
        sx={{ ...dot, display: 'inline-block', boxShadow: `0 0 0 2px ${LIVE_GREEN}`, ...sx,
          '&::after': { content: '""', position: 'absolute', inset: -2, borderRadius: '50%', border: `${running ? 2 : 1.5}px solid ${LIVE_GREEN}`, pointerEvents: 'none',
            animation: `${pulse} ${running ? '1.1s' : '2.6s'} ease-out infinite` },
          '@media (prefers-reduced-motion: reduce)': { '&::after': { animation: 'none', opacity: 0 } } }} />
    </Tooltip>
  )
}

/** The dot's words for a screen reader, after the project's name (nothing where the project is not live). */
export function LiveWords({ state, live }) {
  if (!state) return null
  return <Box component="span" sx={hidden} data-project-live-words="">{`, ${liveDotLabel(live)}`}</Box>
}
