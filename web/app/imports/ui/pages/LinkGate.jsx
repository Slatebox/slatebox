// /link/:key — the gate of a protected invitation link (server/link-protection). The canvas sends a
// visitor here when the link needs a password or has ended; nothing of the slate is on this page.
// Entering the password needs an account, so someone without one becomes a guest first (as a project
// link does), then the slate opens at /canvas/<key>.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useNavigate, useParams } from 'react-router-dom'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import EmptyState from '../components/EmptyState'
import CONSTANTS from '../../api/common/constants'
import createAnonymousUser from '../../api/client/createAnonymousUser'

export default function LinkGate() {
  const { key } = useParams()
  const history = useNavigate()
  const [gate, setGate] = useState(undefined)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    Meteor.callAsync(CONSTANTS.methods.slateAccess.linkGate, key)
      .then((answer) => { if (live) setGate(answer?.gate ?? null) })
      .catch(() => { if (live) setGate(null) })
    return () => { live = false }
  }, [key])
  // Nothing stands at this link (any more): the canvas decides.
  useEffect(() => { if (gate === null) history(`/canvas/${encodeURIComponent(key)}`, { replace: true }) }, [gate, key])

  async function enter(event) {
    event.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError('')
    try {
      if (!Meteor.userId()) await createAnonymousUser()
      await Meteor.callAsync(CONSTANTS.methods.slateAccess.unlockLink, { key, password })
      history(`/canvas/${encodeURIComponent(key)}`, { replace: true })
    } catch (failure) {
      if (failure?.error === 'link_expired') setGate('expired')
      else if (failure?.error === 'too-many-requests') setError('Too many tries. Wait a minute and try again.')
      else setError(failure?.reason || 'That password is not right.')
    } finally {
      setBusy(false)
    }
  }

  if (gate === 'expired') {
    return <AppPage><EmptyState variant="lost" title="This link has ended" body="The person who shared it set an end date. Ask them for a new link." action={{ label: 'Open My slates', to: '/' }} /></AppPage>
  }
  if (gate !== 'password') {
    return <AppPage><Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress aria-label="Opening the link" /></Box></AppPage>
  }
  return (
    <AppPage>
      <Box component="form" onSubmit={enter} data-link-gate="" sx={{ maxWidth: 420, mx: 'auto', py: { xs: 5, md: 8 }, display: 'grid', gap: 2 }}>
        <Typography component="h1" sx={{ fontWeight: 750, fontSize: { xs: 24, md: 28 }, letterSpacing: '-.02em' }}>This slate needs a password</Typography>
        <Typography color="text.secondary">Enter the password the person who shared the link gave you.</Typography>
        <TextField type="password" label="Password" value={password} autoFocus onChange={(e) => setPassword(e.target.value)}
          error={Boolean(error)} helperText={error || ' '} slotProps={{ htmlInput: { maxLength: 128, autoComplete: 'off', 'data-gate-password': '' } }} />
        <Button type="submit" variant="contained" disableElevation size="large" disabled={!password || busy}>Open slate</Button>
      </Box>
    </AppPage>
  )
}
