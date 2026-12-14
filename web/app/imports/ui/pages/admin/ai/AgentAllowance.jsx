import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../../api/common/constants'
import { AGENT_ALLOWANCE_FIELDS, agentAllowanceInput, agentAllowanceForm } from './agent-allowance-view.mjs'

const usd = (micros) => `$${(micros / 1_000_000).toFixed(2)}`
const failure = (err, fallback) => err?.reason || err?.message || fallback

// Admin › AI control › Free agent allowance (Slatebox Cloud, where the meter runs): how many agent requests a day
// Slatebox pays for, for a guest, a member who has not confirmed their email and a member who has, and per network
// address; what one person's and all of Cloud's free agent requests may cost a day; and today's spend and uses.
// Calls meter.agentAllowanceAdmin and meter.setAgentAllowance (the server checks the administrator). What is saved
// here wins over the deploy settings (metering.agentAllowance); Reset goes back to them.
export default function AgentAllowance() {
  const [data, setData] = useState(null)
  const [form, setForm] = useState({})
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try {
      const next = await Meteor.callAsync(CONSTANTS.methods.meter.agentAllowanceAdmin)
      setData(next)
      if (next?.metered) setForm(agentAllowanceForm(next.allowance))
    } catch (err) {
      setNote({ severity: 'error', text: failure(err, 'The free agent allowance could not be read.') })
    }
  }
  useEffect(() => { load() }, [])

  if (!data) return null
  if (!data.metered) return <Typography>This server has no meter, so there is no free agent allowance to set: the agent runs on this server's own AI with no limits.</Typography>

  const save = async (reset = false) => {
    setBusy(true)
    setNote(null)
    try {
      const input = reset ? Object.fromEntries(Object.keys(data.stored || {}).map((key) => [key, null])) : agentAllowanceInput(form, data.allowance)
      if (!Object.keys(input).length) { setNote({ severity: 'info', text: 'Nothing changed.' }); return }
      await Meteor.callAsync(CONSTANTS.methods.meter.setAgentAllowance, input)
      setNote({ severity: 'success', text: reset ? 'Back to the deploy settings.' : 'Saved. New requests use it within 15 seconds.' })
      await load()
    } catch (err) {
      setNote({ severity: 'error', text: failure(err, 'That did not save.') })
    } finally {
      setBusy(false)
    }
  }

  const today = data.today || {}
  return (
    <Box sx={{ display: 'grid', gap: 2, maxWidth: 760 }} data-admin-agent-allowance="">
      <Typography>
        Everyone without Pro credits gets a few agent requests a day on Slatebox's own models, paid by Slatebox: asking the agent on a slate,
        drawing on the canvas, board drafts and their conversations, and custom shapes. Not voice, images, presentations or Slatebox Live.
        Past it, people get Pro, add a balance or use their own key. Days are UTC. 0 turns a part off.
      </Typography>
      <Box data-admin-agent-today="">
        <Typography variant="subtitle1">Today ({today.day})</Typography>
        <Typography>
          Free agent requests: {today.uses ?? 0} (guests {today.usesBy?.guest ?? 0}, unconfirmed {today.usesBy?.unconfirmed ?? 0}, members {today.usesBy?.member ?? 0}).
        </Typography>
        <Typography>
          Spent {usd(today.spentMicros || 0)}{today.heldMicros ? ` (and ${usd(today.heldMicros)} held by requests running now)` : ''} of the {usd(today.capMicros || 0)} daily cap for all of Cloud.
        </Typography>
        <Typography>
          Guests and unconfirmed members: {usd(today.guestSpentMicros || 0)}{today.guestHeldMicros ? ` (and ${usd(today.guestHeldMicros)} held)` : ''} of their {usd(today.guestCapMicros || 0)} part of it.
        </Typography>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
        {AGENT_ALLOWANCE_FIELDS.map((field) => (
          <TextField key={field.key} size="small" label={field.label} value={form[field.key] ?? ''} helperText={field.help}
            onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
            slotProps={{
              htmlInput: { inputMode: field.dollars ? 'decimal' : 'numeric', 'data-agent-allowance-field': field.key }
            }} />
        ))}
      </Box>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button variant="contained" disableElevation disabled={busy} onClick={() => save(false)}>Save</Button>
        {Object.keys(data.stored || {}).length > 0 && <Button disabled={busy} onClick={() => save(true)}>Reset to the deploy settings</Button>}
      </Box>
      {note && <Alert severity={note.severity}>{note.text}</Alert>}
    </Box>
  );
}
