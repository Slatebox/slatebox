// Under a person in Admin's search: their account is turned off, and "Turn on" where this server's administrator can turn
// it on (server/teams/turn-on-account.mjs writes the words and checks everything again). Self-hosted servers only.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Typography from '@mui/material/Typography'

export default function TurnedOffAccount({ userId, name, turnedOff, onDone }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = () => { if (!busy) { setOpen(false); setError('') } }
  const turnOn = async () => {
    setBusy(true)
    setError('')
    try {
      await Meteor.callAsync('accounts.turnOn', { userId })
      setBusy(false)
      setOpen(false)
      await onDone()
    } catch (err) {
      setBusy(false)
      setError(err?.reason || 'That did not work. Try again.')
    }
  }
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }} data-turned-off={turnedOff.canTurnOn ? 'can-turn-on' : 'stays'}>
      <Typography variant="body2" color="text.secondary">{turnedOff.canTurnOn ? 'Turned off.' : turnedOff.words}</Typography>
      {turnedOff.canTurnOn && <Button size="small" onClick={() => setOpen(true)} aria-label={`Turn on the account of ${name}`}>Turn on</Button>}
      {open && (
        <Dialog open onClose={close} fullWidth maxWidth="xs" aria-labelledby="turn-on-title" aria-describedby="turn-on-body">
          <DialogTitle id="turn-on-title" sx={{ overflowWrap: 'anywhere' }}>Turn on the account of {name}?</DialogTitle>
          <DialogContent id="turn-on-body">
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{turnedOff.words}</Typography>
            {error && <Typography role="alert" variant="body2" color="error" sx={{ mt: 1.5 }}>{error}</Typography>}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={close} disabled={busy}>Cancel</Button>
            <Button variant="contained" onClick={turnOn} disabled={busy} data-turn-on-confirm="">{busy ? 'Turning on…' : 'Turn on'}</Button>
          </DialogActions>
        </Dialog>
      )}
    </Box>
  )
}
