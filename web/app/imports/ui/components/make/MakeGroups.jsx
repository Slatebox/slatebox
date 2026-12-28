import React from 'react'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import { GROUPS } from '../../../api/common/make/list.mjs'

// On a 320px phone keep all five choices above the starter gallery. Larger
// type can wrap onto a second row without pushing a filter off screen.
const gallery = {
  display: 'flex', flexWrap: 'wrap', gap: .75,
  '& .MuiChip-root': { minWidth: 44 },
  '& .MuiChip-label': { px: 1.5 },
  '@media (max-width:379px)': { gap: .5, '& .MuiChip-label': { px: .625 } },
}
// (larger text makes a chip taller and may take a second row)
const compact = { display: 'flex', flexWrap: 'wrap', gap: .5, '& .MuiChip-root': { height: 'auto', minHeight: 24 }, '& .MuiChip-label': { px: 1 } }

/** The filters over the choices: All, Boards, Designs, Slides, Courses (a filter with nothing on this server is left out). */
export default function MakeGroups({ group, onGroup, has, big = false }) {
  return <Box role="group" aria-label="Show" sx={big ? gallery : compact}>
    {GROUPS.filter(({ id }) => has(id)).map(({ id, label }) => <Chip key={id} label={label} clickable size={big ? 'medium' : 'small'} data-make-group={id} aria-pressed={group === id}
      color={group === id ? 'primary' : 'default'} variant={group === id ? 'filled' : 'outlined'} onClick={() => onGroup(id)}
      sx={{ '@media (pointer: coarse)': { minHeight: big ? 44 : 40, borderRadius: 6 } }} />)}
  </Box>
}
