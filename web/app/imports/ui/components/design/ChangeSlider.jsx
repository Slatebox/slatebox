import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Slider from '@mui/material/Slider'
import Typography from '@mui/material/Typography'

/** How much of a change just made: let go of it and the same change is made again with the new amount, still one step to undo. */
export default function ChangeSlider({ slider, disabled = false, onChange }) {
  const { label: [less, more], from, to, step, value } = slider
  const [now, setNow] = useState(value)
  useEffect(() => { setNow(value) }, [value])
  return <Box data-design-slider="" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flex: 1, minWidth: 0 }}>
    <Typography variant="body2" color="text.secondary" aria-hidden>{less}</Typography>
    <Slider size="small" min={from} max={to} step={step} value={now} disabled={disabled} aria-label={`${less} or ${more.toLowerCase()}`} onChange={(_, next) => setNow(next)} onChangeCommitted={(_, next) => { if (next !== value) onChange(next) }} />
    <Typography variant="body2" color="text.secondary" aria-hidden>{more}</Typography>
  </Box>
}
