import React from 'react'
import MenuItem from '@mui/material/MenuItem'
import Select from '@mui/material/Select'

/** How many slates a page of the list shows. */
export default function PerPage({ value, least, onChange }) {
  return (
    <Select size="small" id="rpp-select" value={value} onChange={onChange} inputProps={{ 'aria-label': 'Slates per page' }}
      renderValue={(n) => `${n} / page`} sx={{ minWidth: 96, fontSize: 14, '& .MuiSelect-select': { py: 0.75 } }}>
      {[...new Set([least, 8, 12, 24, 50])].map((n) => <MenuItem key={n} value={n}>{n}</MenuItem>)}
    </Select>
  )
}
