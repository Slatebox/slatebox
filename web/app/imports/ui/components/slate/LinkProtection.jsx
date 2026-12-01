// Share > Unlisted > Link safety (server/link-protection), free for everyone.
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'

// A local date (yyyy-mm-dd) for a date field, and the end of that day as the moment a link stops working.
const dateField = (when) => {
  if (!when) return ''
  const d = new Date(when)
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const endOfDay = (day) => new Date(`${day}T23:59:59`).toISOString()

// Link safety, free for everyone: a password people enter before the slate opens, and a day after which
// the link stops working (invites.protect, server/link-protection). Only on an unlisted link.
export default function LinkProtection({ shareId, grant, busy }) {
  const guard = grant?.guard || null
  const [password, setPassword] = useState('')
  const [day, setDay] = useState(dateField(guard?.expiresAt))
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => { setDay(dateField(guard?.expiresAt)) }, [guard?.expiresAt ? new Date(guard.expiresAt).getTime() : null])
  const ended = Boolean(guard?.expiresAt && new Date(guard.expiresAt).getTime() <= Date.now())
  const today = dateField(new Date())
  // The furthest end date the server takes: two years from today (EXPIRY_MAX_MS, guard.mjs).
  const latest = dateField(new Date(Date.now() + 2 * 365 * 86400000))
  async function save(change, done) {
    setSaving(true)
    setNote('')
    try {
      await Meteor.callAsync('invites.protect', { shareId, ...change })
      setNote(done)
      return true
    } catch (error) {
      setNote(error.reason || error.message || 'Could not save. Try again.')
      return false
    } finally {
      setSaving(false)
    }
  }
  const off = busy || saving || !shareId
  return <Box data-link-protection="" sx={{ display: 'grid', gap: 1.25, width: '100%', mt: 1 }}>
    <Typography variant="subtitle2" component="h3">Link safety</Typography>
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
      <TextField size="small" type="password" label={guard?.password ? 'New password' : 'Password'} value={password}
        onChange={event => setPassword(event.target.value)} helperText="At least 6 characters"
        slotProps={{ htmlInput: { minLength: 6, maxLength: 128, autoComplete: 'new-password', 'data-link-password': '' } }} />
      <Button variant="outlined" disabled={off || password.length < 6} onClick={async () => {
        if (await save({ password }, 'Password set. People with the link enter it first.')) setPassword('')
      }}>Set password</Button>
      {guard?.password && <Button disabled={off} onClick={() => save({ password: null }, 'Password removed.')}>Remove password</Button>}
    </Box>
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
      <TextField size="small" type="date" label="Link works until" value={day} onChange={event => setDay(event.target.value)}
        helperText="Up to two years from today"
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: today, max: latest, 'data-link-ends': '' } }} />
      <Button variant="outlined" disabled={off || !day || day < today || day > latest} onClick={() => save({ expiresAt: endOfDay(day) }, `The link stops working after ${day}.`)}>Set end date</Button>
      {guard?.expiresAt && <Button disabled={off} onClick={() => save({ expiresAt: null }, 'End date removed.')}>Remove end date</Button>}
    </Box>
    <Typography variant="body2" color="text.secondary">
      {guard?.password ? 'People with the link enter the password first. ' : ''}
      {ended ? 'This link has ended: it opens for nobody until you set a new date or remove it.'
        : guard?.expiresAt ? `The link stops working after ${dateField(guard.expiresAt)}.` : ''}
      {!guard ? 'Anyone with the link can open this slate.' : ' Teammates you named still open it.'}
    </Typography>
    {note && <Typography role="status" variant="body2">{note}</Typography>}
  </Box>
}

LinkProtection.propTypes = {
  shareId: PropTypes.string,
  grant: PropTypes.shape({ guard: PropTypes.shape({ password: PropTypes.bool, expiresAt: PropTypes.oneOfType([PropTypes.instanceOf(Date), PropTypes.string]) }) }),
  busy: PropTypes.bool,
}
