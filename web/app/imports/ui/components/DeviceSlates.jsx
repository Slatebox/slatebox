// With no connection, My slates lists the slates kept on this device (docs/offline.md): each opens
// from its copy, and one with changes not yet saved says so.
import React from 'react'
import { useConnectionNotice } from './ConnectionStatus'
import { Link as RouterLink } from '../router'
import Box from '@mui/material/Box'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import Typography from '@mui/material/Typography'
import { deviceSlates, deviceUserId, offlineOn } from '../../api/client/offlineDevice'

// Shown when the page says "You are offline" or "Can't reach Slatebox" (connection-notice.mjs), not while
// a server restarts: then the page is back in a moment and the list would only flash.
export default function DeviceSlates() {
  const { kind } = useConnectionNotice()
  const offline = kind === 'offline' || kind === 'unreachable'
  const [slates, setSlates] = React.useState([])

  React.useEffect(() => {
    if (!offline) return
    const userId = deviceUserId()
    if (userId) deviceSlates.recent(userId).then(setSlates).catch(() => setSlates([]))
  }, [offline])

  if (!offline) return null
  const lead = kind === 'offline' ? 'You are offline.' : "Can't reach Slatebox right now."
  return (
    <Box data-device-slates sx={{ maxWidth: 640, mx: 'auto', my: 3, px: 2 }}>
      <Typography variant="h6" component="h2">On this device</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {slates.length
          ? `${lead} These slates open from this device; your changes are saved when you are back online.`
          : offlineOn()
            ? `${lead} Slates you open while online are kept here, so they open without a connection.`
            : `${lead} Your slates open again once you are connected.`}
      </Typography>
      {slates.length > 0 && (
        <List dense>
          {slates.map(slate => (
            <ListItemButton key={slate.key} component={RouterLink} to={`/canvas/${slate.key}`}>
              <ListItemText primary={slate.name}
                secondary={[slate.access === 'edit' ? null : 'View only', slate.unsent ? 'Changes not saved yet' : null].filter(Boolean).join(' · ') || null} />
            </ListItemButton>
          ))}
        </List>
      )}
    </Box>
  )
}
