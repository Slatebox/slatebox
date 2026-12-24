import React from 'react'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import { GROUPS } from '../../../api/common/make/list.mjs'

/** The filters over the choices: All, Boards, Designs, Talks, Courses (a filter with nothing on this server is left out). */
export default function MakeGroups({ group, onGroup, has, big = false }) {
  return <Box role="group" aria-label="Show" sx={{ display: 'flex', flexWrap: 'nowrap', gap: big ? .75 : .5 }}>
    {GROUPS.filter(({ id }) => has(id)).map(({ id, label }) => <Chip key={id} label={label} clickable size={big ? 'medium' : 'small'} data-make-group={id} aria-pressed={group === id}
      color={group === id ? 'primary' : 'default'} variant={group === id ? 'filled' : 'outlined'} onClick={() => onGroup(id)}
      sx={{ '& .MuiChip-label': { px: big ? 1.5 : 1 }, '@media (pointer: coarse)': { minHeight: big ? 44 : 40, borderRadius: 6 } }} />)}
  </Box>
}
