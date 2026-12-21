// The button that sends the confirmation email again (users.sendVerification, rate limited), with what happened under it:
// Credits, the pay sheet's Welcome and Listen to a call. onConfirmed: the address turned out to be confirmed already.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'

export default function SendConfirmation({ label = 'Send the confirmation email', variant = 'outlined', size = 'medium', onConfirmed = null }) {
  const [state, setState] = useState(null)
  const send = async () => {
    setState({ busy: true })
    try {
      const result = await Meteor.callAsync(CONSTANTS.methods.users.sendVerification)
      if (result?.alreadyConfirmed) { setState({ text: 'Your email address is confirmed.' }); onConfirmed?.(); return }
      setState({ text: result?.sent ? `We sent a confirmation link to ${result.address}. Open it, then come back here.` : 'This server cannot send email. Ask its administrator to confirm your address.' })
    } catch (err) {
      setState({ text: err.reason || 'We could not send the email. Try again in a minute.' })
    }
  }
  return (
    <Box data-send-confirmation="">
      <Button size={size} variant={variant} disabled={Boolean(state?.busy)} onClick={send}>{label}</Button>
      {state?.text && <Typography variant="body2" role="status" sx={{ mt: 1, color: 'text.secondary' }}>{state.text}</Typography>}
    </Box>
  )
}
