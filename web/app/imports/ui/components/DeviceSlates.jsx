// With no connection, My slates lists the slates kept on this device (docs/offline.md): each opens
// from its copy, and one with changes not yet saved says so.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink } from 'react-router-dom'
import Box from '@mui/material/Box'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import Typography from '@mui/material/Typography'
import { deviceSlates, deviceUserId } from '../../api/client/offlineDevice'

// A page that starts up is not connected for a moment: the list waits this long.
const SHOW_AFTER_MS = 2500

export default function DeviceSlates() {
  const connected = useTracker(() => Meteor.status().connected)
  const [offline, setOffline] = React.useState(false)
  const [slates, setSlates] = React.useState([])

  React.useEffect(() => {
    if (connected) { setOffline(false); return undefined }
    const timer = setTimeout(() => setOffline(true), navigator.onLine === false ? 0 : SHOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [connected])

  React.useEffect(() => {
    if (!offline) return
    const userId = deviceUserId()
    if (userId) deviceSlates.recent(userId).then(setSlates).catch(() => setSlates([]))
  }, [offline])

  if (!offline) return null
  return (
    <Box data-device-slates sx={{ maxWidth: 640, mx: 'auto', my: 3, px: 2 }}>
      <Typography variant="h6" component="h2">On this device</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {slates.length
          ? 'You are offline. These slates open from this device; your changes are saved when you are back online.'
          : 'You are offline. Slates you open while online are kept here, so they open without a connection.'}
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
