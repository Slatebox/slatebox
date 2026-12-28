// The way on for an account whose email is not confirmed yet (team-verify.mjs): what waits for the confirmation, Resend
// verification email (users.sendVerification, rate limited), and I've verified, which reads the account again. The
// account's verified flag is reactive, so the panel goes away by itself once the link is opened in another tab.
// onConfirmed (optional): called when I've verified (or Resend) finds the address confirmed, so a caller waiting on it
// (the pay sheet's VerifyStep) goes on at once.
// back (optional): where the mail's link leads once the address is confirmed, when it opens in this browser.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import { rememberLoginReturn } from '../../../api/common/login-return.mjs'
import { VERIFY_WORDS } from './team-verify.mjs'

export default function VerifyEmailPanel({ lead = VERIFY_WORDS.team, sx = {}, onConfirmed = null, back = '' }) {
  const user = useTracker(() => Meteor.user(), [])
  const address = user?.emails?.[0]?.address || ''
  const verified = user?.emails?.[0]?.verified === true
  const [said, setSaid] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  if (!user || user.isAnonymous || verified) return null

  const resend = async () => {
    setBusy(true)
    try {
      const result = await Meteor.callAsync(CONSTANTS.methods.users.sendVerification)
      if (back && result?.sent) rememberLoginReturn(globalThis.localStorage, back, Date.now(), result.address || address)
      if (result?.alreadyConfirmed) { setSaid(VERIFY_WORDS.done); onConfirmed?.() } else setSaid(result?.sent ? VERIFY_WORDS.sent(result.address || address) : VERIFY_WORDS.noMail)
    } catch (err) {
      setSaid(err?.reason || err?.message || VERIFY_WORDS.noMail)
    } finally {
      setBusy(false)
    }
  }
  // A round trip first, so a confirmation made in another tab has reached this page.
  const recheck = async () => {
    setBusy(true)
    try { await Meteor.callAsync(CONSTANTS.methods.users.verificationMailAvailable) } catch { /* the account below still answers */ }
    setBusy(false)
    const confirmed = Meteor.user()?.emails?.[0]?.verified === true
    setSaid(confirmed ? VERIFY_WORDS.done : VERIFY_WORDS.notYet(address))
    if (confirmed) onConfirmed?.()
  }

  return (
    <Box data-verify-email-panel="" role="region" aria-label="Confirm your email"
      sx={(theme) => ({ bgcolor: 'shell.surface', border: '1px solid', borderColor: 'shell.border', borderRadius: '14px', p: 2,
        ...theme.applyStyles('dark', { bgcolor: 'background.paper' }), ...sx })}>
      <Typography variant="body2" sx={{ mb: 1.5 }}>{lead}</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', '& .MuiButton-root': { minHeight: 44 } }}>
        <Button variant="contained" disableElevation onClick={resend} disabled={busy} data-verify-resend="">{VERIFY_WORDS.resend}</Button>
        <Button variant="outlined" onClick={recheck} disabled={busy} data-verify-recheck="">{VERIFY_WORDS.recheck}</Button>
      </Box>
      {said && <Typography variant="body2" role="status" sx={{ mt: 1.25, color: 'text.secondary' }}>{said}</Typography>}
    </Box>
  )
}
