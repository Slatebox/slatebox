import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../../api/common/constants'

const usd = (micros) => `$${(micros / 1_000_000).toFixed(2)}`
const failure = (err, fallback) => err?.reason || err?.message || fallback

// Admin › AI control › Slatebox staff (Slatebox Cloud, where the meter runs): the email domains whose accounts are
// Slatebox staff (a verified primary email at exactly one of them), and the monthly safety cap for all staff together.
// Staff agent requests are never refused for Pro credits or the allowances and never count in them; they are recorded
// as staff, alert at 80% of the cap and stop at 100%. Calls meter.staffAdmin and meter.setStaff (the server checks
// the administrator and audits each change). What is saved here wins over the deploy settings; Reset goes back to them.
export default function StaffMetering() {
  const [data, setData] = useState(null)
  const [domains, setDomains] = useState('')
  const [cap, setCap] = useState('')
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try {
      const next = await Meteor.callAsync(CONSTANTS.methods.meter.staffAdmin)
      setData(next)
      if (next?.metered) {
        setDomains((next.staffDomains || []).join(', '))
        setCap(String((next.staffMonthlyCapMicros || 0) / 1_000_000))
      }
    } catch (err) {
      setNote({ severity: 'error', text: failure(err, 'Slatebox staff metering could not be read.') })
    }
  }
  useEffect(() => { load() }, [])

  if (!data) return null
  if (!data.metered) return <Typography>This server has no meter, so nobody is metered and there is no staff setting.</Typography>

  const save = async (reset = false) => {
    setBusy(true)
    setNote(null)
    try {
      const dollars = Number(cap)
      if (!reset && (!Number.isFinite(dollars) || dollars < 0)) { setNote({ severity: 'error', text: 'Enter the monthly cap in dollars.' }); return }
      const input = reset
        ? Object.fromEntries(Object.keys(data.stored || {}).map((key) => [key, null]))
        : { staffDomains: domains.split(/[\s,]+/).filter(Boolean), staffMonthlyCapMicros: Math.round(dollars * 1_000_000) }
      if (!Object.keys(input).length) { setNote({ severity: 'info', text: 'Nothing changed.' }); return }
      await Meteor.callAsync(CONSTANTS.methods.meter.setStaff, input)
      setNote({ severity: 'success', text: reset ? 'Back to the deploy settings.' : 'Saved. New requests use it within 15 seconds.' })
      await load()
    } catch (err) {
      setNote({ severity: 'error', text: failure(err, 'That did not save.') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Box sx={{ display: 'grid', gap: 2, maxWidth: 760 }} data-admin-staff-metering="">
      <Typography>
        Accounts whose primary email is a confirmed address at one of these domains are Slatebox staff. Their agent requests are
        never stopped by Pro credits or the free allowances and never count in them or in customer numbers. They are recorded as
        staff, and all staff together stop at the monthly cap below (an alert goes out at 80%). Leave the domains empty for no staff.
      </Typography>
      <Typography data-admin-staff-month="">
        This month ({data.month}): {usd(data.spentMicros || 0)}{data.heldMicros ? ` (and ${usd(data.heldMicros)} held by requests running now)` : ''} of {usd(data.staffMonthlyCapMicros || 0)}.
      </Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
        <TextField size="small" label="Staff email domains" value={domains} helperText="Exact domains, such as slatebox.com. No subdomains."
          onChange={(e) => setDomains(e.target.value)} slotProps={{
          htmlInput: { 'data-staff-field': 'staffDomains' }
        }} />
        <TextField size="small" label="Monthly cap for all staff (dollars)" value={cap} helperText="Staff agent requests stop here until the 1st."
          onChange={(e) => setCap(e.target.value)} slotProps={{
          htmlInput: { inputMode: 'decimal', 'data-staff-field': 'staffMonthlyCapMicros' }
        }} />
      </Box>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button variant="contained" disableElevation disabled={busy} onClick={() => save(false)}>Save</Button>
        {Object.keys(data.stored || {}).length > 0 && <Button disabled={busy} onClick={() => save(true)}>Reset to the deploy settings</Button>}
      </Box>
      {note && <Alert severity={note.severity}>{note.text}</Alert>}
    </Box>
  );
}
