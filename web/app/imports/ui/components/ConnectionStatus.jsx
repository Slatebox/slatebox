import { Meteor } from 'meteor/meteor'
import React, { useEffect } from 'react'
import { useTracker } from 'meteor/react-meteor-data'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'

// A page that starts up is not connected for a moment: the notice waits this long.
const SHOW_AFTER_MS = 2500

// With no connection the page keeps working (docs/offline.md): edits wait on this device and are
// saved when the connection is back. The page is never reloaded for it, which would lose what waits.
export default function ConnectionStatus() {
  const connected = useTracker(() => Meteor.status().connected)
  const [show, setShow] = React.useState(false)

  useEffect(() => {
    if (connected) {
      setShow(false)
      return undefined
    }
    const timer = setTimeout(() => setShow(true), SHOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [connected])

  // The browser says the network is back: try now rather than at the next retry.
  useEffect(() => {
    const retry = () => { if (!Meteor.status().connected) Meteor.reconnect() }
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [])

  return (
    <Snackbar anchorOrigin={{ vertical: 'top', horizontal: 'center' }} open={show && !connected}>
      <Alert severity="warning" data-offline-status
        action={<Button color="inherit" size="small" onClick={() => Meteor.reconnect()}>Try now</Button>}>
        You are offline. Keep working: your changes are saved when you are back online.
      </Alert>
    </Snackbar>
  )
}
