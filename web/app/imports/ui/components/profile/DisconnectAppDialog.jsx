// "Disconnect Claude?" (Profile › Developer access › Connected apps): what goes with the app and what stays, before
// anything ends. The words are api/common/disconnect-app.mjs. app: the connection being asked about, or null (closed).
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'
import { DISCONNECT_APP } from '../../../api/common/disconnect-app.mjs'

function Points({ id, title, items }) {
  return (
    <Box sx={{ mt: 2 }}>
      <Typography id={id} component="h3" variant="subtitle2">{title}</Typography>
      <Box component="ul" aria-labelledby={id} sx={{ m: 0, mt: 0.5, pl: 2.5, display: 'grid', gap: 0.75 }}>
        {items.map((item) => <Typography key={item} component="li" variant="body2">{item}</Typography>)}
      </Box>
    </Box>
  )
}

export default function DisconnectAppDialog({ app, busy = false, onCancel, onDisconnect }) {
  // the name stays while the dialog fades out
  const [name, setName] = React.useState(app?.name || '')
  React.useEffect(() => { if (app) setName(app.name) }, [app])
  return (
    <Dialog open={Boolean(app)} onClose={() => { if (!busy) onCancel() }} fullWidth maxWidth="sm" aria-labelledby="disconnect-app-title" aria-describedby="disconnect-app-lede" data-disconnect-app-dialog="">
      <DialogTitle id="disconnect-app-title" sx={{ overflowWrap: 'anywhere' }}>{DISCONNECT_APP.title(app?.name || name)}</DialogTitle>
      <DialogContent>
        <DialogContentText id="disconnect-app-lede">{DISCONNECT_APP.lede}</DialogContentText>
        <Points id="disconnect-app-goes" title={DISCONNECT_APP.goesTitle} items={DISCONNECT_APP.goes} />
        <Points id="disconnect-app-stays" title={DISCONNECT_APP.staysTitle} items={DISCONNECT_APP.stays} />
        <DialogContentText variant="body2" sx={{ mt: 2 }}>{DISCONNECT_APP.after}</DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onCancel} disabled={busy} autoFocus>{DISCONNECT_APP.cancel}</Button>
        <Button variant="contained" color="error" onClick={onDisconnect} disabled={busy}>{DISCONNECT_APP.confirm}</Button>
      </DialogActions>
    </Dialog>
  )
}
