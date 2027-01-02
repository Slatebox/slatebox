// A value an admin copies into another console (a redirect URI, a DNS record), with a Copy button.
import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CopyButton from '../../../common/CopyButton'

export default function CopyValue({ label, value }) {
  const words = React.useRef(null)
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '180px minmax(0, 1fr) auto' }, gap: { xs: 0.25, sm: 1 }, alignItems: 'center', minWidth: 0 }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography variant="body2" component="code" ref={words} sx={{ fontFamily: '"IBM Plex Mono", ui-monospace, monospace', fontSize: 13, overflowWrap: 'anywhere', userSelect: 'all' }}>{value}</Typography>
      <CopyButton value={value} target={words} aria-label={`Copy ${label}`} sx={{ justifySelf: 'start' }} />
    </Box>
  )
}
