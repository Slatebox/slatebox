import React from 'react'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import { GROUPS } from '../../../api/common/make/list.mjs'
import { FOCUS } from './MakeTile'

// All of them always in sight. Six stand three to a row where they do not fit in one (a phone, the pane), in columns as wide
// as their names need; fewer share the row they are on, three and the rest on the narrowest phones. The served page lays them out the same (new-shell.mjs DOOR_STYLE).
const three = { display: 'grid', gridTemplateColumns: 'repeat(3, auto)' }
const one = { display: 'flex', flexWrap: 'wrap', '& .MuiChip-root': { flex: 'none' } }
const page = (six) => ({
  gap: '6px', width: '100%', ...(six ? three : { ...one, '& .MuiChip-root': { flex: '1 0 auto' } }), '@media (min-width:600px)': { ...one, width: 'auto' },
  '& .MuiChip-label': { px: { xs: .5, sm: 1.5 } }, '@media (max-width:379.95px)': { gap: '4px', ...(!six && { '& .MuiChip-root': { minWidth: '28%' } }) },
})
const pane = (six) => ({ gap: .5, ...(six ? three : { ...one, '& .MuiChip-root': { flex: '1 0 auto' } }), '& .MuiChip-label': { px: .75 } })

/** The filters over the choices, in plain words (a filter with nothing on this server is left out). */
export default function MakeGroups({ group, onGroup, has, big = false }) {
  const here = GROUPS.filter(({ id }) => has(id)), six = here.length === 6
  return <Box role="group" aria-label="Show" sx={big ? page(six) : pane(six)}>
    {here.map(({ id, label }) => <Chip key={id} label={label} clickable size={big ? 'medium' : 'small'} data-make-group={id} aria-pressed={group === id}
      color={group === id ? 'primary' : 'default'} variant={group === id ? 'filled' : 'outlined'} onClick={() => onGroup(id)}
      sx={{ minWidth: 0, '&:focus-visible': FOCUS, '@media (pointer: coarse)': { minHeight: big ? 44 : 40, borderRadius: 6 } }} />)}
  </Box>
}
