import React, { useEffect, useState, useSyncExternalStore } from 'react'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import { WORDS } from '../../api/common/connection-notice.mjs'
import { useReleaseOnTop } from '../../api/client/release-on-top.mjs'
import {
  connectionSnapshot, reconnectNow, retryFailed, startConnectionWatch, subscribeConnection,
} from '../../api/client/connectionWatch'

// What the page says about its connection (imports/api/common/connection-notice.mjs): "You are offline"
// only when the browser has no network, "Can't reach Slatebox" when nothing answers, and a calm
// "Reconnecting…" (after a quiet few seconds) while the server comes back, as on every deploy.
// With no connection the page keeps working (docs/offline.md): edits wait on this device and are
// saved when the connection is back; "All changes saved" says when they are. The page is never
// reloaded for it, which would lose what waits.
export function useConnectionNotice() {
  useEffect(() => { startConnectionWatch() }, [])
  return useSyncExternalStore(subscribeConnection, connectionSnapshot, connectionSnapshot)
}

const top = { vertical: 'top', horizontal: 'center' }
// a small, quiet pill: nothing is wrong, the page is on its way back
const calm = {
  display: 'flex', alignItems: 'center', px: 1.5, py: 0.5, borderRadius: 4, fontSize: 13,
  bgcolor: 'background.paper', color: 'text.secondary', border: 1, borderColor: 'divider', boxShadow: 1,
}

export default function ConnectionStatus() {
  const { kind, tryNow, after, notLive } = useConnectionNotice()
  // a newer release waits: its line has this place, and says that the page is not live too
  const release = useReleaseOnTop()
  // read once, it is a small mark for as long as it is true; the next time starts with the whole line
  const [read, setRead] = useState(false)
  useEffect(() => { if (!notLive) setRead(false) }, [notLive])

  if (kind === 'offline' || kind === 'unreachable') {
    return (
      <Snackbar anchorOrigin={top} open>
        <Alert severity="info" data-offline-status data-connection-status={kind} role="status"
          action={<Button color="inherit" size="small" onClick={reconnectNow}>Try now</Button>}>
          {WORDS[kind]}
        </Alert>
      </Snackbar>
    )
  }
  if (kind === 'reconnecting') {
    return (
      <Snackbar anchorOrigin={top} open>
        <Box data-connection-status="reconnecting" role="status" sx={calm}>
          {WORDS.reconnecting}
          {tryNow && <Button size="small" onClick={reconnectNow} sx={{ ml: 1, minWidth: 0, py: 0 }}>Try now</Button>}
        </Box>
      </Snackbar>
    )
  }
  if (after === 'failed') {
    return (
      <Snackbar anchorOrigin={top} open>
        <Alert severity="error" data-connection-status="failed" role="alert"
          action={<Button color="inherit" size="small" onClick={retryFailed}>Retry</Button>}>
          {WORDS.failed}
        </Alert>
      </Snackbar>
    )
  }
  if (after === 'saving' || after === 'saved') {
    return (
      <Snackbar anchorOrigin={top} open>
        <Box data-connection-status={after} role="status" sx={calm}>{WORDS[after]}</Box>
      </Snackbar>
    )
  }
  if (notLive && !release) {
    return (
      <Snackbar anchorOrigin={top} open sx={{ top: { xs: 68, sm: 76 } }}>
        <Box data-connection-status="not-live" role="status" sx={calm}>
          {read
            ? <Button size="small" color="inherit" aria-label={`${WORDS.notLiveShort}. ${WORDS.notLive}`} onClick={() => setRead(false)} sx={{ minWidth: 0, py: 0 }}>{WORDS.notLiveShort}</Button>
            : <>{WORDS.notLive}<Button size="small" onClick={() => setRead(true)} sx={{ ml: 1, minWidth: 0, py: 0 }}>OK</Button></>}
        </Box>
      </Snackbar>
    )
  }
  return null
}
