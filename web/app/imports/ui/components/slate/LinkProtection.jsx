// Share > Unlisted > Link safety (server/link-protection), free for everyone.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { secretInputAttrs } from '/imports/ui/common/secretInput.mjs'

// A local date (yyyy-mm-dd) for a date field, and the end of that day as the moment a link stops working.
const dateField = (when) => {
  if (!when) return ''
  const d = new Date(when)
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
// A field with its buttons beside it: they stand level with the field (40 px), not with the field and the line under it.
const FIELD_ROW = { display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'flex-start', '& > .MuiButton-root': { minHeight: 44, my: '-2px' } }
const endOfDay = (day) => new Date(`${day}T23:59:59`).toISOString()

// Link safety, free for everyone: a password people enter before the slate opens, and a day after which
// the link stops working (invites.protect, server/link-protection). Only on an unlisted link.
// draft: where the Share window finds what is typed here and not set yet ({ apply, discard }, null when nothing is), and
// onDraft(true or false) tells it: leaving the window applies it or says so (share-choice.mjs).
export default function LinkProtection({ shareId, grant, busy, note: always = '', draft, onDraft }) {
  const guard = grant?.guard || null
  const [password, setPassword] = useState('')
  const [day, setDay] = useState(dateField(guard?.expiresAt))
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => { setDay(dateField(guard?.expiresAt)) }, [guard?.expiresAt ? new Date(guard.expiresAt).getTime() : null])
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
  const storedDay = dateField(guard?.expiresAt)
  const dayOpen = Boolean(day) && day !== storedDay // (an emptied field takes no end date off: that has its own button)
  const typed = Boolean(password) || dayOpen
  if (draft) {
    draft.current = !typed ? null : {
      // → '' once all of it is set, else why not
      apply: async () => {
        if (password && password.length < 6) return 'The password needs at least 6 characters.'
        if (dayOpen && (day < today || day > latest)) return 'Choose an end date from today up to two years from today.'
        try {
          await Meteor.callAsync('invites.protect', { shareId, ...(password && { password }), ...(dayOpen && { expiresAt: endOfDay(day) }) })
          setPassword('')
          return ''
        } catch (error) {
          return error.reason || error.message || 'Could not save. Try again.'
        }
      },
      discard: () => { setPassword(''); setDay(storedDay); setNote('') },
    }
  }
  useEffect(() => { onDraft?.(typed) }, [typed])
  useEffect(() => () => { if (draft) draft.current = null; onDraft?.(false) }, [])
  // Folded: what is on is said in the row itself, and who can open the link stays in sight above it (link-who.mjs).
  const on = [guard?.password && 'password on', guard?.expiresAt && 'end date set'].filter(Boolean).join(', ')
  return <Box component="details" data-link-protection="" sx={{ width: '100%' }}>
    <Box component="summary" sx={{ cursor: 'pointer', py: .75, borderRadius: 1, typography: 'body2', fontWeight: 600, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}>
      {on ? `Password and end date (${on})` : 'Add a password or an end date'}
    </Box>
    <Box sx={{ display: 'grid', gap: 1.25, pt: 1 }}>
    <Box sx={FIELD_ROW}>
      <TextField size="small" type="password" label={guard?.password ? 'New password' : 'Password'} value={password}
        onChange={event => setPassword(event.target.value)} helperText="At least 6 characters"
        slotProps={{ htmlInput: { minLength: 6, maxLength: 128, ...secretInputAttrs('link guard'), 'data-link-password': '' } }} />
      <Button variant="outlined" disabled={off || password.length < 6} onClick={async () => {
        if (await save({ password }, 'Password set. People with the link enter it first.')) setPassword('')
      }}>Set password</Button>
      {guard?.password && <Button disabled={off} onClick={() => save({ password: null }, 'Password removed.')}>Remove password</Button>}
    </Box>
    <Box sx={FIELD_ROW}>
      <TextField size="small" type="date" label="Link works until" value={day} onChange={event => setDay(event.target.value)}
        helperText="Up to two years from today"
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: today, max: latest, 'data-link-ends': '' } }} />
      <Button variant="outlined" disabled={off || !day || day < today || day > latest} onClick={() => save({ expiresAt: endOfDay(day) }, `The link stops working after ${day}.`)}>Set end date</Button>
      {guard?.expiresAt && <Button disabled={off} onClick={() => save({ expiresAt: null }, 'End date removed.')}>Remove end date</Button>}
    </Box>
    {guard && always && <Typography variant="body2" color="text.secondary">{always}</Typography>}
    {note && <Typography role="status" variant="body2">{note}</Typography>}
    </Box>
  </Box>
}
